// When each agent last changed state, the last thing said in its chat and the command
// that would resume it, looked up only when the agent's state changes. The last word
// comes from the agent's session log where we can read one (Claude Code, Codex), else
// from its screen. An agent on another machine is looked up there, and its log read
// from the copy kept here (mirror.js).

import { agents, hc, exec, readTextFile, home, appHome } from "herdr";
import { copyOf, sync } from "./mirror.js";

const AT_ONCE = 6;
const HISTORY = "60"; // lines above the screen: a long answer starts there
const RECENT = "40"; // messages of a log's end looked at: the last one, and how many weren't read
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

// A file the process has open whose path matches. `on`: the machine it runs on (none: this one).
async function opened(pid, pattern, on) {
  const files = (await exec("lsof", ["-p", String(pid), "-Fn"], { on })).stdout.split("\n").map((line) => line.slice(1));
  return files.find((file) => pattern.test(file));
}

// The home folder on a machine, asked for once.
const HOMES = new Map();
async function homeOn(on) {
  if (!on) return home();
  if (!HOMES.has(on)) HOMES.set(on, (await exec("sh", ["-c", "echo $HOME"], { on })).stdout.trim());
  return HOMES.get(on);
}

// The session of the agent running as `pid` on machine `on` (none: this one): its log
// there, if we can read it, and what to add to the agent's command to open that
// session again.
const SESSION = {
  async claude(pid, on) {
    const root = await homeOn(on), session = JSON.parse(await readTextFile(`${root}/.claude/sessions/${pid}.json`, { on }));
    return {
      log: `${root}/.claude/projects/${session.cwd.replace(/[^A-Za-z0-9]/g, "-")}/${session.sessionId}.jsonl`,
      resume: ["--resume", session.sessionId],
    };
  },
  async codex(pid, on) {
    const log = await opened(pid, /\/rollout-[^/]*\.jsonl$/, on);
    return log && { log, resume: ["resume", /([0-9a-f-]{36})\.jsonl$/.exec(log)[1]] };
  },
  async elmee(pid, on) {
    const file = await opened(pid, /\/\.elmee\/sessions\/.*\.jsonl$/, on);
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

// The last thing said in a log, as tools/relay reads it, and when the agent's latest
// messages were said (`heard`: to count the ones not read yet).
async function fromLog(file) {
  const read = await exec(`${appHome()}/tools/run`, ["relay", "read", file, "--tail", TAIL, "--keep", RECENT, "--chars", "2000"]);
  const said = read.code ? [] : read.stdout.trim().split("\n").map((line) => JSON.parse(line)).filter((m) => m.who), last = said[said.length - 1];
  return last ? { who: last.who, text: firstLine(last.text), heard: said.filter((m) => m.who === "agent" && m.at).map((m) => m.at) } : null;
}

async function look(agent) {
  const got = JSON.parse((await hc(["get", agent.address, "--json"])).stdout);
  const key = agent.program.key, running = got.foreground;
  // An address on another machine names it: "vps/t7".
  const on = agent.address.includes("/") ? agent.address.split("/")[0] : null;
  const session = running && await SESSION[key]?.(running.pid, on).catch(() => null);
  // A log on another machine is read from its copy here, brought up to date first.
  if (on && session) {
    Object.assign(session, { on, source: session.log, log: copyOf(on, session.log) });
    await sync(on, session.source).catch(() => {});
  }
  const said = (session?.log && await fromLog(session.log).catch(() => null))
    ?? fromScreen((await hc(["read", agent.address, "--lines", HISTORY])).stdout, key);
  // `lost`: an agent whose session we should find and can't (its files changed with an update).
  return { at: got.status_ms, ...said, log: session?.log, on: session?.on, source: session?.source, lost: Boolean(SESSION[key]) && !session, ...(session && { resume: resumeCommand(running.argv, session.resume) }) };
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
