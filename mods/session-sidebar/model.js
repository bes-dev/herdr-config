// Projects (spaces) and their chats (tabs), with what the sidebar shows of each.

import { spaces, agents, panes, terminals } from "herdr";
import { ids, map, PINS, ARCHIVED, UNREAD, FOLDED, SNOOZED, SEEN } from "./state.js";
import { GROUPS, shownGroup } from "./groups.js";
import { AGENTS } from "./agents.js";

const STALE = 7 * 24 * 3600 * 1000; // a quiet chat nobody opened for this long goes to the archive

const strip = (text, keep = "") => (text ?? "").replace(new RegExp(`^[^\\p{L}\\p{N}\\p{Ps}\\p{Pi}${keep}]+`, "u"), "").trim();

// A name the person gave stays; otherwise the agent's live title when it says something.
function chatTitle(tab, lead, address) {
  const program = lead?.program;
  if (tab.named && tab.name !== program?.name) return tab.name;
  const live = strip(lead?.title), low = live.toLowerCase();
  const telling = program?.agent && live && !/^[~/]/.test(strip(lead.title, "~/")) && !live.includes("@")
    && !low.startsWith(program.key.toLowerCase()) && ![program.name, address].some((v) => v?.toLowerCase() === low);
  return telling ? live : program?.name ?? "Terminal";
}

// A repo's worktree spaces go into the project of its own checkout: their chats are
// listed there, each with its branch.
function gathered(list, repos, ps) {
  const checkout = new Map(list.map((p) => [p, repos.of(p.space, ps)]));
  const mains = new Map(list.filter((p) => checkout.get(p) && !checkout.get(p).linked).map((p) => [checkout.get(p).repo, p]).reverse());
  return list.filter((p) => {
    const main = checkout.get(p)?.linked && mains.get(checkout.get(p).repo);
    if (main) main.chats.push(...p.chats.map((c) => ({ ...c, home: main.space, parked: main.parked, archived: main.parked || c.shelved, branch: p.space.branch })));
    return !main;
  });
}

// Pinned projects first, otherwise the person's own order.
export function projects(feed, repos, now) {
  const pins = ids(PINS), archived = ids(ARCHIVED), unread = ids(UNREAD), folded = ids(FOLDED);
  const snoozed = map(SNOOZED), seen = map(SEEN), records = map(AGENTS);
  const all = agents(), ps = panes(), reports = new Map(terminals().map((x) => [x.address, x.report?.msg]));
  const talking = shownGroup()?.chats; // the chats of the group on screen
  const held = new Set(Object.values(map(GROUPS)).flatMap((group) => (group?.project ? [] : group?.chats ?? []))); // in a group the person made
  return gathered(spaces().map((space) => {
    const parked = archived.has(space.id), pinned = pins.has(space.id);
    return {
      space, parked, pinned, folded: folded.has(space.id),
      chats: space.tabs.map((tab) => {
        const agent = all.find((a) => a.tab === tab.id);
        const lead = agent ?? ps.find((p) => p.tab === tab.id && p.terminal);
        const fed = feed.get(agent?.address);
        const at = fed?.at ?? tab.changed_at ?? 0;
        const isUnread = tab.status === "done" || unread.has(tab.id);
        const current = space.active && tab.active;
        const snooze = snoozed[tab.id];
        const terminal = agent?.address ?? lead?.terminal;
        // Its harness is gone and a shell stands in its place: shown as the chat it was, to be woken.
        const record = records[tab.id], sessions = record?.sessions ?? [];
        const stopped = !agent && sessions.length ? { ...record, resume: sessions[sessions.length - 1].resume } : null;
        return {
          id: tab.id, name: record?.name, color: record?.color, sessions, space, home: space, agent, terminal, parked, shelved: archived.has(tab.id), current, at, stopped, resume: fed?.resume, log: fed?.log, on: fed?.on, source: fed?.source, lost: Boolean(agent && fed?.lost), status: tab.status,
          program: stopped?.program ?? lead?.program,
          machine: space.machine ?? null, // the other machine it runs on
          folder: space.machine ? null : ps.find((p) => p.terminal === terminal)?.cwd ?? space.folder, // where its agent works: its paths are from there; files are read on this machine only
          doing: agent && tab.status === "working" ? reports.get(agent.address) : null, // what it says it is at
          member: Boolean(agent || stopped), // an agent, running or to be woken: of its project's chat
          title: stopped?.title ?? chatTitle(tab, lead, agent?.address),
          preview: stopped ? "Stopped" : fed?.text ? (fed.who === "you" ? `You: ${fed.text}` : fed.text) : "",
          // How many of its agent's messages came since the chat was last opened.
          news: isUnread ? (fed?.heard ?? []).filter((at) => at > (seen[tab.id] ?? 0)).length : 0,
          unread: isUnread, attention: isUnread || tab.status === "blocked",
          snoozed: Boolean(snooze && snooze.until > now && snooze.at === at),
          archived: parked || archived.has(tab.id),
          // On screen: the chat shown ("on"), or with a group up its members ("in").
          mark: talking ? (talking.includes(tab.id) ? "in" : null) : current ? "on" : null,
          stale: !pinned && !held.has(tab.id) && Boolean(agent) && tab.status === "idle" && !isUnread && !current
            && at > 0 && now - Math.max(at, seen[tab.id] ?? 0) > STALE,
        };
      }),
    };
  }), repos, ps).sort((a, b) => b.pinned - a.pinned);
}
