// Agents: who the chats are. An agent has a name and a color, belongs to its chat's
// project and outlives the harness it runs in: its record keeps every session it has lived in, so
// its history can be read and its work taken up again after a reboot (Herdr leaves a
// shell where the harness was and never runs its command again), after it was quit,
// or in another harness.

import { hc, machines, shared, setShared } from "herdr";
import { map, set } from "./state.js";

// tab -> { name, color, title, program, sessions: [{ key, harness, log, resume }] }: sessions
// oldest first; `resume`: the harness's own command line with that session.
export const AGENTS = "chats.agents";

const NAMING = "chats.naming"; // which way of naming the records were last put right for
const WAY = 2;

// What an agent is called until the person names it. Its project's name, as the person
// knows it: a project's first agent is that project. A further one gets a short word
// that is nobody else's and easy to tag, shown with its project where projects mix.
// Trees and birds; none is a person's name, a program's or a color's.
const NAMES = ["alder", "wren", "heron", "finch", "cedar", "lark", "kite", "maple", "dove", "plover", "sorrel", "yew", "tansy", "beech", "egret",
  "juniper", "osprey", "aspen", "crane", "willow", "linden", "pipit", "fir", "dunlin", "siskin", "shrike", "clover", "tern", "bracken",
  "thistle", "avocet", "sedge", "curlew", "larch", "godwit", "yarrow"];
export const COLORS = ["ansi4", "ansi2", "ansi5", "ansi3", "ansi6", "ansi1"]; // theme colors

// A name no agent goes by: the project's, else the first word free, numbered once all are taken.
function unused(project, taken) {
  if (!taken.has(project)) return project;
  for (let n = 1; ; n++) {
    const name = NAMES.map((word) => (n > 1 ? `${word} ${n}` : word)).find((word) => !taken.has(word));
    if (name) return name;
  }
}

// A name given here in an earlier way of naming, not by the person: the project's, numbered, or a bare word.
const given = (name, project) => NAMES.includes(name) || name === project || (name?.startsWith(`${project} `) && /^\d+$/.test(name.slice(project.length + 1)));

// Keeps the records true to the chats: a running agent's title and the session it is in
// now (a new one follows the ones before it); a stopped one's as they were; none for a
// chat that is gone. A name and a color are given once and kept, whoever comes and goes:
// the color fewest agents have, of its project first.
export function remember(chats) {
  // Until every machine's chats are known, a missing chat isn't a closed one.
  if (!chats.length || machines().some((m) => m.layout === "loading")) return;
  // Records named in an earlier way are named again, once.
  const known = map(AGENTS), renaming = shared(NAMING) !== WAY, next = {};
  const kept = (c) => (renaming && given(known[c.id]?.name, c.home.name) ? null : known[c.id]?.name);
  const taken = new Set(chats.map(kept));
  if (renaming) setShared(NAMING, WAY);
  for (const c of chats) {
    const was = known[c.id];
    if (!c.agent && !was) continue;
    const name = kept(c) ?? unused(c.home.name, taken);
    taken.add(name);
    // Agents of one project meet most: theirs differ first, then everybody's.
    const uses = (color) => chats.reduce((n, x) => n + ((next[x.id] ?? known[x.id])?.color === color ? (x.home.id === c.home.id ? chats.length + 1 : 1) : 0), 0);
    const color = was?.color ?? COLORS.reduce((best, x) => (uses(x) < uses(best) ? x : best));
    const sessions = was?.sessions ?? [], last = sessions[sessions.length - 1];
    // `on`, `source`: of an agent on another machine, that machine and its log there; `log` is the copy here.
    const now = c.agent && c.log && c.resume && { key: c.program.key, harness: c.program.name, log: c.log, resume: c.resume, on: c.on, source: c.source };
    next[c.id] = { ...(c.agent ? { title: c.title, program: c.program } : was), name, color,
      sessions: !now ? sessions : last?.log === now.log ? [...sessions.slice(0, -1), now] : [...sessions, now] };
  }
  if (JSON.stringify(next) !== JSON.stringify(known)) setShared(AGENTS, next);
}

// Gives an agent a name; with "" it is named as a new agent would be.
export function rename(chat, name) {
  const { name: _was, ...agent } = map(AGENTS)[chat] ?? {};
  set(AGENTS, chat, name ? { ...agent, name } : agent);
}

// Wakes a stopped agent: types its harness's command with its last session into the shell that took its place.
export const resume = (c) => hc(["send", c.terminal, c.stopped.resume]);
