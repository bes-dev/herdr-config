// Groups: sets of chats talked to as one conversation, whatever their projects (the
// chat-group mod shows it). A group is a view, not a container: its chats stay in
// their projects. It stays in the sidebar until it is deleted or has one chat left.
// A project has a group of its own without being asked: all its agents, whoever comes
// and goes. It is stored under the project's id once it is opened.

import { shared, setShared, machines } from "herdr";
import { map } from "./state.js";
import { COLORS } from "./agents.js";

export const GROUPS = "chats.groups"; // id -> { chats: [tab ids], name, pinned, project (it is one's own), muted: { tab id: since when } }
export const SHOWN = "chats.group"; // the id of the group on screen
export const TALK = "chats.talk"; // an agent's own chat is shown as a conversation too, not as its terminal
const VIEW = "chats.groupview"; // what the chat-group mod shows: { id, solo, members } (solo: one agent's own chat)
const UNREAD = "chats.groupunread"; // chat -> what a muted member of the shown group said since, counted by the chat-group mod

export const shownGroup = () => map(GROUPS)[shared(SHOWN)] ?? null;

const save = (id, group) => setShared(GROUPS, { ...map(GROUPS), [id]: group });

function start(chats) {
  const id = `s${Date.now()}`;
  save(id, { chats });
  setShared(SHOWN, id);
}

// A project's own group: the agents among its chats that aren't archived.
export const crew = (chats) => chats.filter((c) => c.member && !c.archived);

// Shows a project's group (`p`: the project as the model has it), or puts it away.
export function showProject(p) {
  const id = p.space.id;
  if (!map(GROUPS)[id]) save(id, { project: true, chats: crew(p.chats).map((c) => c.id) });
  show(id);
}

// Cmd-click: in or out of the shown group; without one, a new group with the chat on
// screen. Who is in a project's group isn't the person's to say.
export function toggle(c, current) {
  const group = shownGroup();
  if (group?.project) return;
  if (!group) return start([current?.id, c.id].filter((id, i, all) => id && all.indexOf(id) === i));
  save(shared(SHOWN), { ...group, chats: group.chats.includes(c.id) ? group.chats.filter((id) => id !== c.id) : [...group.chats, c.id] });
}

export const gather = (chats) => start(chats.map((c) => c.id));

export const show = (id) => setShared(SHOWN, shared(SHOWN) === id ? null : id);

export const remove = (id) => save(id, null);

export const rename = (id, name) => save(id, { ...map(GROUPS)[id], name });

// Whether the work area shows a conversation (a group's, or one agent's) in the tab's place.
export const viewing = () => Boolean(shared(VIEW));

// The shown group's members as its view has them: { id, name, handle, color, muted, ... },
// each with what it said unheard.
export const shownMembers = () => (shared(VIEW)?.members ?? []).map((m) => ({ ...m, unread: (shared(UNREAD) ?? {})[m.id] ?? 0 }));

// What a group is called: the name it was given, else whose chats it holds.
export function groupTitle(group, members) {
  const owners = [...new Map(members.map((c) => [c.space.id, c.space.name])).values()];
  return group.name || (group.project ? members[0].home.name : owners.length > 1 ? owners.join(" + ") : `${owners[0]} · ${members.length} chats`);
}

// How a group's members are doing, in a line: "3 members · 1 working".
export function groupDoing(group, members) {
  const count = (n, word) => (n ? `${n} ${word}` : null);
  return [`${members.length} members`, count(members.filter((c) => c.status === "working").length, "working"),
    count(members.filter((c) => c.status === "blocked").length, "waiting"), count(members.filter((c) => c.stopped).length, "asleep"),
    count(Object.keys(group.muted ?? {}).length, "muted")].filter(Boolean).join(" · ");
}

// Keeps the stored groups true to the live chats and describes the shown one for
// its view. A group left with one chat dissolves. Gives the groups, pinned ones first.
export function settle(chats, current) {
  // Until every machine's chats are known, a missing chat isn't a closed one.
  if (!chats.length || machines().some((m) => m.layout === "loading")) return {};
  const live = new Map(chats.map((c) => [c.id, c]));
  const stored = map(GROUPS), shown = shared(SHOWN), groups = {};
  for (const [id, group] of Object.entries(stored)) {
    const members = group?.project ? crew(chats.filter((c) => c.home.id === id)).map((c) => c.id) : (group?.chats ?? []).filter((chat) => live.get(chat)?.terminal);
    if (members.length > 1) groups[id] = { ...group, chats: members };
  }
  if (JSON.stringify(groups) !== JSON.stringify(stored)) setShared(GROUPS, groups);
  if (shown && !groups[shown]) setShared(SHOWN, null);
  // With no group on screen an agent's own chat can be read as a conversation: a view of one.
  const solo = !groups[shown] && shared(TALK) && current?.member ? current : null;
  const members = solo ? [solo] : (groups[shown]?.chats ?? []).map((id) => live.get(id));
  // A member goes by its agent's name and color (a chat that is no agent's: by its
  // program's name, in a color by its place); `handle` is how it is tagged: the name in
  // one lowercase word. `title`: its chat's, what it works on. `folder`: where it works (none on another machine: `machine` names that one). `sessions`: the logs it
  // has lived in; `resume`: what wakes it, when it is stopped.
  const view = members.length ? {
    id: solo ? `chat ${solo.id}` : shown, solo: Boolean(solo),
    members: members.map((c) => [c, c.name ?? c.program?.name ?? "Terminal"]).map(([c, name], i) => ({ id: c.id, terminal: c.terminal,
      sessions: c.sessions.map(({ log, harness }) => ({ log, harness })), resume: c.stopped?.resume ?? null,
      name, handle: name.replace(/\s+/g, "").toLowerCase(), color: c.color ?? COLORS[i % COLORS.length], title: c.title, project: c.home.name, folder: c.folder, machine: c.machine, quiet: c.quiet, muted: groups[shown]?.muted?.[c.id] ?? null,
      program: { key: c.program?.key, icon: c.program?.icon, tint: c.program?.tint } })),
  } : null;
  if (JSON.stringify(view) !== JSON.stringify(shared(VIEW) ?? null)) setShared(VIEW, view);
  return Object.fromEntries(Object.entries(groups).sort(([, a], [, b]) => Boolean(b.pinned) - Boolean(a.pinned)));
}
