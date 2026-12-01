// The right-click menus of a chat, a group and a project, shown by the chat-menu mod.

import { openOverlay, panes, home, shared } from "herdr";
import { PINS, ARCHIVED, UNREAD, SNOOZED, SEEN } from "./state.js";
import { AGENTS } from "./agents.js";
import { GROUPS, SHOWN, crew } from "./groups.js";
import { MOVES } from "./handoff.js";
import { HARNESSES } from "./feed.js";

const newChat = (space) => ({ mod: "chat-new", kind: "dialog", width: 520, props: { space: space.id } });
const HOUR = 3600 * 1000;
// Herdr's worktree dialog: a worktree is a space, which the sidebar lists inside its repo's project.
const worktree = (space, action) => ({ mod: "worktree", kind: "dialog", width: 460, height: 280, props: { space: space.id, action } });

// As tall as its items: 31 px each, 9 more for a divider.
function show(all) {
  const items = all.filter(Boolean);
  openOverlay({ mod: "chat-menu", kind: "popup", width: 240, height: 10 + items.reduce((h, item) => h + (item.divider ? 40 : 31), 0), props: { items } });
}
function tomorrow() {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  day.setHours(9, 0, 0, 0);
  return day.getTime();
}

export const startChat = (space) => openOverlay(newChat(space));

// A group member's card (the chat-card mod) at `at`, there until closed; gives its id.
// A window: it takes neither the keyboard nor a click elsewhere. `name`: the agent's.
export function memberCard(c, name, at) {
  const folder = panes().find((p) => p.terminal === c.terminal)?.cwd?.replace(home(), "~");
  const facts = [["Agent", c.program?.name], ["Project", c.home.name], ["Machine", c.machine], ["Branch", c.branch ?? c.space.branch], ["Folder", folder], ["Said", c.preview]];
  return openOverlay({ mod: "chat-card", kind: "window", width: 300, at, props: {
    name, color: c.color, title: c.title, status: c.agent ? c.status : null,
    program: { icon: c.program?.icon, tint: c.program?.tint }, facts: facts.filter(([, value]) => value),
  } });
}

export function chatMenu(c) {
  const snooze = (label, until) => ({ label, icon: "clock", steps: [["set", SNOOZED, c.id, { until, at: c.at }]] });
  // Back from the archive counts as opened, or a quiet chat would go straight back.
  const archive = [["toggle", ARCHIVED, c.id], ...(c.archived ? [["set", SEEN, c.id, Date.now()]] : [])];
  // A member of the group on screen: muted there (what it says is hidden and counted
  // from now on) or heard again, taken out unless the group is its project's own.
  const id = shared(SHOWN), group = c.mark === "in" && shared(GROUPS)?.[id];
  const { [c.id]: muted, ...heard } = group?.muted ?? {};
  show([
    // To its own chat, out of the group.
    group && { label: "Open chat", icon: "panel-right", steps: [["put", SHOWN, null], ["run", "tab.select", { id: c.id }]] },
    c.agent && { label: "Peek at its terminal", icon: "terminal", steps: [["run", "terminal.peek", { terminal: c.agent.address }]] },
    group && { label: muted ? "Unmute in this group" : "Mute in this group", icon: "minus", steps: [["set", GROUPS, id, { ...group, muted: muted ? heard : { ...heard, [c.id]: Date.now() } }]] },
    group && !group.project && { label: "Take out of the group", icon: "x", steps: [["set", GROUPS, id, { ...group, chats: group.chats.filter((chat) => chat !== c.id) }]] },
    { label: "Rename chat", icon: "square-pen", divider: Boolean(group), steps: [["run", "tab.rename", { id: c.id }]] },
    // The agent's own name, typed in its row.
    c.name && { label: "Rename agent", icon: "square-pen", steps: [["run", `session-sidebar.rename-${c.id}`]] },
    c.status !== "done" && { label: c.unread ? "Mark as read" : "Mark as unread", icon: "circle-check", steps: [["toggle", UNREAD, c.id]] },
    ...(c.snoozed ? [snooze("Wake", 0)] : c.attention ? [snooze("Snooze for an hour", Date.now() + HOUR), snooze("Snooze until tomorrow", tomorrow())] : []),
    !c.parked && { label: c.archived ? "Unarchive" : "Archive", icon: "archive", steps: archive },
    // An agent with a history can go on in another harness whose sessions we read, under its name and in its chat.
    // Not one on another machine: the record of its work would have to be put there.
    ...(c.sessions.length && !c.space.machine ? (shared("new-menu.agents")?.[""] ?? []).filter((a) => a.installed && a.key !== c.program?.key && HARNESSES.includes(a.key)) : [])
      .map((a, i) => ({ label: `Continue in ${a.name}`, icon: "git-compare", divider: !i, steps: [["set", MOVES, c.id, { key: a.key, name: a.name, run: a.run, at: Date.now() }]] })),
    c.stopped && { label: "Forget the stopped agent", icon: "terminal", steps: [["set", AGENTS, c.id, null]] },
    c.branch && { label: "Remove its worktree…", icon: "git-branch", steps: [["open", worktree(c.space, "remove")]] },
    { label: "Close chat", icon: "x", divider: true, steps: [["run", "tab.close", { id: c.id }]] },
  ]);
}

// `group`: as stored. Renaming is the sidebar's: the name is typed in the group's row.
export function groupMenu(id, group) {
  show([
    { label: group.pinned ? "Unpin" : "Pin", icon: group.pinned ? "pin-off" : "pin", steps: [["set", GROUPS, id, { ...group, pinned: !group.pinned }]] },
    { label: "Rename", icon: "square-pen", steps: [["run", `session-sidebar.rename-${id}`]] },
    // Of the group on screen: what is read there.
    shared(SHOWN) === id && { label: "Export as Markdown", icon: "file-text", steps: [["run", "chat-group.export"]] },
    { label: "Delete group", icon: "x", divider: true, steps: [["set", GROUPS, id, null]] },
  ]);
}

export function projectMenu(p) {
  const id = p.space.id, agents = crew(p.chats);
  show([
    { label: "New chat…", icon: "plus", steps: [["open", newChat(p.space)]] },
    // Its agents as one group, whoever they are by then.
    agents.length > 1 && { label: "Open project chat", icon: "layers", steps: [["set", GROUPS, id, shared(GROUPS)?.[id] ?? { project: true, chats: agents.map((c) => c.id) }], ["put", SHOWN, id]] },
    // A checkout of its own, so agents working side by side don't edit the same files.
    { label: "New chat in a worktree…", icon: "git-branch", steps: [["open", worktree(p.space, "new")]] },
    { label: "Rename", icon: "square-pen", steps: [["run", "space.rename", { id }]] },
    { label: p.pinned ? "Unpin" : "Pin", icon: p.pinned ? "pin-off" : "pin", steps: [["toggle", PINS, id]] },
    { label: p.parked ? "Unarchive" : "Archive", icon: "archive", steps: [["toggle", ARCHIVED, id]] },
    { label: "Close project", icon: "x", divider: true, steps: [["run", "space.close", { id }]] },
  ]);
}
