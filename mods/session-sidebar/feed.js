// When each agent last changed state, the last thing said in its chat and the command
// that would resume it, looked up only when the agent's state changes. The last word
// comes from the agent's session log where we can read one (Claude Code, Codex), else
// from its screen.

import { agents, hc, exec, readTextFile, home, appHome } from "herdr";

const AT_ONCE = 6;
const HISTORY = "60"; // lines above the screen: a long answer starts there
const TAIL = "400000"; // bytes of a log's end: the last message, whatever the tool output after it

// On screen an answer's first line carries a mark at the start of the line.
// Claude Code and Codex mark tool calls the same way; elmee doesn't.
const TOOL = /^(?:\w+\(|(?:Ran|Edited|Explored|Read|Updated|Searched|Called|Wrote|How is Claude doing)\b)/;
const BULLETS = [/^[⏺•][ \t]+(\S.*)$/u, TOOL];
const MARKS = { elmee: [/^●[ \t]+(\S.*)$/u] };

// The first line with text, without its Markdown.
const firstLine = (text) => (text ?? "").split("\n")
  .map((line) => line.replace(/^[#>*`\-\s]+/, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*`]/g, "").trim()).find(Boolean);

function fromScreen(screen, key) {
  const [mark, skip] = MARKS[key] ?? BULLETS;
  const said = screen.split("\n").map((line) => mark.exec(line)?.[1].trim()).filter(Boolean).reverse();
  const text = said.find((line) => !skip?.test(line)) ?? said[0];
  return text ? { who: "agent", text } : null;
}

// A file the process has open whose path matches.
async function opened(pid, pattern) {
  const files = (await exec("lsof", ["-p", String(pid), "-Fn"])).stdout.split("\n").map((line) => line.slice(1));
  return files.find((file) => pattern.test(file));
}

// The session of the agent running as `pid`: its log, if we can read it, and what
// to add to the agent's command to open that session again.
const SESSION = {
  async claude(pid) {
    const session = JSON.parse(await readTextFile(`${home()}/.claude/sessions/${pid}.json`));
    return {
      log: `${home()}/.claude/projects/${session.cwd.replace(/[^A-Za-z0-9]/g, "-")}/${session.sessionId}.jsonl`,
      resume: ["--resume", session.sessionId],
    };
  },
  async codex(pid) {
    const log = await opened(pid, /\/rollout-[^/]*\.jsonl$/);
    return log && { log, resume: ["resume", /([0-9a-f-]{36})\.jsonl$/.exec(log)[1]] };
  },
  async elmee(pid) {
    const file = await opened(pid, /\/\.elmee\/sessions\/.*\.jsonl$/);
    return file && { log: file, resume: ["--session", file] };
  },
};

// The harnesses whose sessions we can find, read and resume.
export const HARNESSES = Object.keys(SESSION);

const quoted = (arg) => (/^[\w@%+=:,.\/-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, "'\\''")}'`);

// The agent's own command with `resume` in place of an earlier one of the same kind.
function resumeCommand(argv, resume) {
  const at = argv.indexOf(resume[0]);
  return [...(at < 0 ? argv : [...argv.slice(0, at), ...argv.slice(at + 2)]), ...resume].map(quoted).join(" ");
}

// The last thing said in a log, as tools/relay reads it: its first line is the last
// message, or what it says of the read when there is none.
async function fromLog(file) {
  const read = await exec(`${appHome()}/tools/run`, ["relay", "read", file, "--tail", TAIL, "--keep", "1", "--chars", "2000"]);
  const said = read.code ? null : JSON.parse(read.stdout.split("\n")[0]);
  return said?.who ? { who: said.who, text: firstLine(said.text) } : null;
}

async function look(agent) {
  const got = JSON.parse((await hc(["get", agent.address, "--json"])).stdout);
  const key = agent.program.key, running = got.foreground;
  const session = running && await SESSION[key]?.(running.pid).catch(() => null);
  const said = (session?.log && await fromLog(session.log).catch(() => null))
    ?? fromScreen((await hc(["read", agent.address, "--lines", HISTORY])).stdout, key);
  // `lost`: an agent whose session we should find and can't (its files changed with an update).
  return { at: got.status_ms, ...said, log: session?.log, lost: Boolean(SESSION[key]) && !session, ...(session && { resume: resumeCommand(running.argv, session.resume) }) };
}

export class Feed {
  // `heard(agent)`: called when an agent turns to needing the person, with its entry fresh.
  constructor(heard) {
    this.heard = heard;
    this.entries = new Map(); // address -> { seq, settled, at, who, text, log, resume, lost }
  }

  get(address) {
    return this.entries.get(address);
  }

  // A log is written a moment after the state changes: each change is looked at twice.
  refresh(cx) {
    if (this.busy) return;
    const all = agents();
    for (const address of this.entries.keys()) if (!all.some((a) => a.address === address)) this.entries.delete(address);
    const due = all.filter((a) => {
      const entry = this.entries.get(a.address);
      return entry?.seq !== a.seq || !entry.settled;
    }).slice(0, AT_ONCE);
    if (!due.length) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      await Promise.all(due.map(async (agent) => {
        const old = this.entries.get(agent.address);
        const seen = await look(agent).catch(() => ({}));
        this.entries.set(agent.address, { ...old, ...seen, seq: agent.seq, settled: old?.seq === agent.seq });
        if (old && old.seq !== agent.seq && (agent.status === "blocked" || agent.status === "done")) this.heard(agent);
      }));
      this.busy = false;
      cx.notify();
    });
  }
}
