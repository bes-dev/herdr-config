// The sidebar as a messenger: search, a strip of the chats that need you, groups,
// projects (spaces) with their chats (tabs), an archive at the bottom.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, InputState, Input } from "gpui-base";
import { run, spaces, panes, theme, layout, window, checking, shared, setShared, nextCommand, setAgentOrder, setBadge, setWindowTitle, closeOverlay, exec, appHome } from "herdr";
import { Feed } from "./feed.js";
import { Repos } from "./repos.js";
import { projects } from "./model.js";
import { put, set, ARCHIVED, UNREAD, FOLDED, SEEN } from "./state.js";
import { settle, toggle, gather, show, showProject, crew, remove, rename, groupTitle, groupDoing, shownGroup, shownMembers, viewing, SHOWN, TALK } from "./groups.js";
import { chatRow, waitingRow, groupRow, projectHeader, archiveShelf, railProject, railChat, railButton, pill } from "./rows.js";
import { startChat, memberCard, groupMenu } from "./menus.js";
import { Pulse } from "./pulse.js";
import { next } from "./events.js";
import { Mirror, prune } from "./mirror.js";
import { remember, resume, rename as nameAgent } from "./agents.js";
import { Handoffs, moving } from "./handoff.js";
import { deliver, waiting } from "./outbox.js";
import { post } from "./notify.js";

const CURRENT = "chats.current"; // what is on screen, for the bar over the work area: { title, project, name, color } (its agent's), a group's with `group`
const FIND = "chats.find"; // { chat, words }: the words a chat was found by, for its conversation to go to
const MIN_WORDS = 3; // characters before what was said is looked through
const TYPED = 350; // ms the typing rests before that
const HUSH = "chats.hush"; // do not disturb: no notifications, here or from the system
const SLOWLY = 10000; // ms between looks by the clock at what the events tell at once
const HOVER = 350; // ms the pointer rests on a group's member before its card shows
const INFO = "chats.info"; // terminal -> { title, project, preview }

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class Chats extends View {
  init(_props, cx) {
    this.feed = new Feed((agent) => this.announce(agent));
    this.repos = new Repos();
    this.handoffs = new Handoffs();
    this.scroll = ScrollHandle.new();
    this.pressed = null; // the project being dragged
    this.over = null; // the project it would land on
    this.archiveOpen = false;
    this.chats = [];
    this.groups = {};
    this.pulse = new Pulse(); // how long the working agents have been quiet
    this.mirror = new Mirror(); // the logs of agents on other machines, copied here
    this.titles = new Map(); // a group -> what it is called, as last drawn
    this.waiting = [];
    this.found = [];
    this.query = "";
    this.search = InputState.new({ placeholder: "Search" });
    this.search.on("change", (_e, cx) => { this.query = this.search.value().trim().toLowerCase(); this.seek(cx); cx.notify(); });
    this.said = { words: "", logs: new Map() }; // what the search found said: a session log -> { count, text }
    this.search.on("submit", () => this.open(this.found[0]));
    this.renaming = null; // the group, or the shown group's member (an agent's chat), whose name is being typed
    this.name = InputState.new({ placeholder: "Name" });
    this.name.on("submit", (_e, cx) => {
      (this.groups[this.renaming] ? rename : nameAgent)(this.renaming, this.name.value().trim());
      this.renaming = null;
      cx.notify();
    });
    this.name.on("blur", (_e, cx) => { this.renaming = null; cx.notify(); });
    this.group = false; // whether the work area shows a group
    if (checking()) return;
    this.group = null; // unknown: the first render says
    this.feed.refresh(cx);
    // What follows an agent's change of state: its last word, a copy of its log, the
    // message that waited for it. Told by herdr-core's events as they happen; by the
    // clock too, slowly, for what is missed between two waits.
    prune();
    const follow = (cx) => { this.feed.refresh(cx); this.mirror.refresh(cx, this.chats, Date.now()); this.carry(cx); };
    cx.timer.every(SLOWLY, follow);
    cx.spawn(async (cx) => {
      for (;;) {
        const changes = await next();
        // The tool that follows the events is being built, or can't be: asked again in a while.
        if (!changes) { await new Promise((resume) => cx.timer.after(SLOWLY, resume)); continue; }
        for (const change of changes) this.pulse.hear(change.terminal, change.at);
        follow(cx);
        if (changes.length) cx.notify();
      }
    });
    cx.timer.every(60000, (cx) => { if (window()?.visible) cx.notify(); });
    // A command that fails must not end the keys: the next one still gets through.
    cx.spawn(async (cx) => {
      for (;;) {
        const name = await nextCommand();
        try { this.command(name); } catch (error) { console.log(`${name}: ${error}`); }
        cx.notify();
      }
    });
  }

  // Keys: search, talk, group-1..9, next. The menus: rename-<group>, rename-<an agent's chat>.
  command(name) {
    const key = name.split(".").pop(), group = /^group-(\d)$/.exec(key), renamed = /^rename-(.+)$/.exec(key);
    if (key === "search") this.search.focus();
    else if (key === "talk") setShared(TALK, !shared(TALK)); // an agent's chat as a conversation, or as its terminal
    else if (renamed) this.retitle(renamed[1], this.titles.get(renamed[1]) ?? this.chats.find((c) => c.id === renamed[1])?.name ?? "");
    else if (group) show(Object.keys(this.groups).filter((id) => !this.groups[id].project)[group[1] - 1] ?? shared(SHOWN));
    else this.open(this.waiting.find((c) => c.mark !== "on")); // the one that has waited longest
  }

  // The name of a group, or of the shown group's member, is typed in its row.
  retitle(id, name) {
    this.renaming = id;
    this.name.set_value(name);
    this.name.focus();
  }

  // With Herdr not in front its own notification goes unseen: the system shows one.
  announce(agent) {
    if (window()?.active || shared(HUSH)) return;
    const c = this.chats.find((chat) => chat.terminal === agent.address), said = this.feed.get(agent.address);
    post({
      title: c?.title ?? agent.title, terminal: agent.address, body: said?.text ?? "",
      subtitle: [c?.home.name ?? agent.space_name, agent.status === "blocked" ? "needs reply" : null].filter(Boolean).join(" · "),
    }).catch(() => {});
  }

  // Looks through what was said in every chat for the words searched for, once the
  // typing rests: tools/relay reads the agents' session logs.
  seek(cx) {
    const words = this.query;
    if (words.length < MIN_WORDS) return;
    cx.timer.after(TYPED, (cx) => {
      if (words !== this.query) return;
      cx.spawn(async (cx) => {
        const logs = [...new Set(this.chats.flatMap((c) => c.sessions.map((session) => session.log)))];
        const done = await exec(`${appHome()}/tools/run`, ["relay", "grep", words, ...logs]).catch(() => ({ code: 1 }));
        if (done.code || words !== this.query) return;
        this.said = { words, logs: new Map(done.stdout.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)).map((hit) => [hit.log, hit])) };
        cx.notify();
      });
    });
  }

  // To a chat alone, out of the group on screen. `sought`: the words it was found by in
  // what was said: it opens as a conversation, at them.
  open(c, sought) {
    if (!c) return;
    if (sought) { setShared(FIND, { chat: c.id, words: sought }); setShared(TALK, true); }
    this.search.set_value("");
    this.search.blur();
    if (shownGroup()) setShared(SHOWN, null);
    run("tab.select", { id: c.id });
  }

  click(c) {
    return (e) => (e.modifiers.platform ? toggle(c, this.chats.find((chat) => chat.current)) : this.open(c));
  }

  // The pointer came to rest on a member of the shown group (`c`), or left it (none):
  // its card shows beside the sidebar, level with the pointer, until the pointer leaves.
  hover(c, id, name, cx) {
    if (!c && this.hovered !== id) return;
    this.hovered = c?.id;
    if (this.card) closeOverlay(this.card);
    this.card = null;
    if (c) cx.timer.after(HOVER, () => {
      if (this.hovered !== id || this.card) return;
      this.card = memberCard(c, name, { x: (find(layout(), "sidebar")?.size?.px ?? 268) + 6, y: (this.pointer?.y ?? 80) - 24 });
    });
  }

  // A message waiting for its agent, and an agent on its way to another harness, go
  // on with nothing drawn: Herdr may be out of sight by then.
  carry(cx) {
    if (!waiting() && !moving()) return;
    const chats = projects(this.feed, this.repos, Date.now()).flatMap((p) => p.chats);
    deliver(chats, Date.now());
    this.handoffs.advance(chats, cx);
  }

  // What follows from the chats' state, outside the picture.
  sync(chats) {
    for (const c of chats) {
      // An archived chat that needs you comes back; a quiet one nobody opens goes there.
      if (c.archived && (c.status === "blocked" || c.status === "done")) {
        put(ARCHIVED, c.id, false);
        put(ARCHIVED, c.home.id, false);
      } else if (c.stale) put(ARCHIVED, c.id, true);
    }
    const current = chats.find((c) => c.current);
    if (current?.id !== this.current) {
      // Going to a chat (a key, a notification) leaves the group on screen.
      if (this.current && current && shownGroup()) setShared(SHOWN, null);
      this.current = current?.id;
      if (current) {
        put(UNREAD, current.id, false);
        set(SEEN, current.id, Date.now());
      }
    }
    // A conversation (the shown group's, or the chat's own) takes the tab's place in the work area.
    const group = viewing();
    if (group !== this.group) run("layout.select", { stack: "main", child: (this.group = group) ? "group" : "chat" });
    remember(chats);
    deliver(chats, Date.now());
    // On screen: the group, in the tab's place, else the chat.
    const talk = this.groups[shared(SHOWN)], talking = talk?.chats.map((id) => chats.find((c) => c.id === id)).filter(Boolean);
    const shown = talk ? { title: groupTitle(talk, talking), project: groupDoing(talk, talking), group: true }
      : current ? { title: current.title, project: current.home.name, name: current.name, color: current.color, agent: current.member, machine: current.machine } : null;
    if (JSON.stringify(shown) !== JSON.stringify(shared(CURRENT) ?? null)) setShared(CURRENT, shown);
    const named = shown && (shown.group ? shown.title : `${shown.title} — ${shown.project}`);
    if (named !== this.named) setWindowTitle(this.named = named);
    // Each agent's chat by terminal, for the notifications.
    const info = Object.fromEntries(chats.filter((c) => c.agent).map((c) => [c.terminal, { title: c.title, project: c.home.name, preview: c.preview }]));
    if (JSON.stringify(info) !== JSON.stringify(shared(INFO) ?? {})) setShared(INFO, info);
    const badge = this.waiting.length ? String(this.waiting.length) : null;
    if (badge !== this.badge) setBadge(this.badge = badge);
    setAgentOrder(chats.filter((c) => !c.archived && c.agent).map((c) => c.agent.address));
  }

  // Click folds; a drag onto another project of the same kind (pinned or not) moves it there.
  header(p, t) {
    const id = p.space.id;
    const lands = () => this.pressed && this.pressed.space.id !== id && this.pressed.pinned === p.pinned && this.pressed.parked === p.parked;
    return projectHeader(p, t, () => startChat(p.space), crew(p.chats).length > 1 && { on: shared(SHOWN) === id, show: () => showProject(p) })
      .when(this.over === id, (el) => el.child(div().absolute().left(0).right(0).top(0).h(2).bg(t.accent)))
      .on_mouse_down("left", () => { this.pressed = p; })
      .on_mouse_move((_e, cx) => {
        const over = lands() ? id : null;
        if (this.over !== over) { this.over = over; cx.notify(); }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        if (lands()) run("space.move", { id: from.space.id, index: spaces().findIndex((s) => s.id === id) + 1 });
        else if (from?.space.id === id) put(FOLDED, id, !p.folded);
        this.pressed = this.over = null;
        cx.notify();
      });
  }

  render(cx) {
    const t = theme(), now = Date.now();
    this.feed.refresh(cx); // at once when an agent's state changes; the timer covers the rest
    this.repos.refresh(cx, spaces(), panes());
    const all = projects(this.feed, this.repos, now);
    const chats = this.chats = all.flatMap((p) => p.chats);
    for (const c of chats) c.quiet = this.pulse.quiet(c, now);
    this.waiting = chats.filter((c) => c.attention && !c.snoozed).sort((a, b) => a.at - b.at);
    const stored = this.groups = settle(chats, chats.find((c) => c.current));
    this.sync(chats);
    this.handoffs.advance(chats, cx);

    if ((find(layout(), "sidebar")?.size?.px ?? Infinity) < 160) {
      // Narrow: the same chats as icons, and the way back to the full list.
      return v_flex().size_full().min_h(0).bg(t.chrome).items_center().gap(2).py(6).overflow_y_scrollbar()
        .child(railButton("rail-expand", "sidebar", "Show the chat list", t, () => run("layout.resize", { id: "sidebar", px: shared("sidebar.width") ?? 268 })))
        .children(all.filter((p) => !p.parked).flatMap((p) => [railProject(p, t),
          ...p.chats.filter((c) => !c.archived).map((c) => railChat(c, t, this.click(c)))]));
    }

    const q = this.query, stopped = chats.filter((c) => c.stopped && !c.archived);
    // A project's own group isn't listed: its header leads to it.
    const groups = Object.entries(stored).filter(([, group]) => !group.project).map(([id, group]) => {
      const members = group.chats.map((chat) => chats.find((c) => c.id === chat));
      return { id, group, members, title: groupTitle(group, members) };
    });
    this.titles = new Map(groups.map(({ id, title }) => [id, title]));
    const field = () => Input.new(this.name).flex_1().text_size(13).text_color(t.foreground);
    // A chat's row, the same everywhere. An agent's new name is typed into it: where it is
    // listed as a member of the group on screen, else under its project.
    const talk = stored[shared(SHOWN)], heard = shownMembers(), listed = talk?.chats ?? [];
    const row = (c, open, m = {}) => chatRow(c, t, now, open, () => resume(c),
      { ...m, field: c.id === this.renaming && Boolean(m.member) === listed.includes(c.id) ? field() : null });
    // As a member of the group on screen. A click goes to the last thing it said there;
    // its card shows while the pointer rests on it.
    const member = (c) => {
      const m = heard.find((x) => x.id === c.id) ?? {};
      return row(c, () => run(`chat-group.member-${talk.chats.indexOf(c.id)}`), { member: true, muted: m.muted, unread: m.unread })
        .on_mouse_move((e) => { this.pointer = e.position; })
        .on_hover((over, cx) => this.hover(over ? c : null, c.id, c.name ?? c.title, cx));
    };
    // The group on screen lists its members under its row.
    const groupRows = (pick) => groups.filter(pick).flatMap(({ id, group, members, title }) => [
      groupRow(id, id === this.renaming ? field() : title, members, id === shared(SHOWN), Boolean(group.pinned), t, now, () => show(id), () => groupMenu(id, group), () => remove(id)),
      ...(id === shared(SHOWN) ? members.map(member) : []),
    ]);
    const items = groupRows(() => true);
    let currentAt = -1;
    // A project's chats that `pick` takes, under its header.
    const section = (pick, folds) => (p) => {
      const mine = p.chats.filter(pick);
      if (!mine.length) return;
      items.push(this.header(p, t).mt(items.length ? 8 : 0));
      if (folds && p.folded && !(talk?.project && p.space.id === shared(SHOWN))) return; // its own group on screen: its members are seen
      for (const c of mine) {
        if (c.mark === "on") currentAt = items.length;
        // With the project's own group on screen its agents are listed as the group's members.
        items.push(talk?.project && c.mark === "in" && c.home.id === shared(SHOWN) ? member(c) : row(c, this.click(c)));
      }
    };
    if (q) {
      // By its title, project, branch and last word, or by anything said in it.
      const said = (c) => (this.said.words === q ? c.sessions.map((session) => this.said.logs.get(session.log)).find(Boolean) : null);
      const match = (c) => [c.title, c.name ?? "", c.home.name, c.branch ?? "", c.preview].some((text) => text.toLowerCase().includes(q)) || Boolean(said(c));
      this.found = chats.filter(match);
      items.length = 0;
      items.push(...groupRows((group) => group.title.toLowerCase().includes(q)));
      // A chat found by what was said shows that, and opens at it.
      for (const p of all) {
        const mine = p.chats.filter(match);
        if (!mine.length) continue;
        items.push(this.header(p, t).mt(items.length ? 8 : 0));
        for (const c of mine) {
          const hit = said(c);
          items.push(hit ? row({ ...c, status: null, doing: `${hit.count > 1 ? `${hit.count}× ` : ""}… ${hit.text} …` }, () => this.open(c, q)) : row(c, this.click(c)));
        }
      }
      if (!items.length) items.push(div().px(8).py(8).text_size(12).text_color(t.muted).child("No chats found"));
    } else {
      all.forEach(section((c) => !c.archived, true));
      const archived = chats.filter((c) => c.archived).length;
      if (archived) {
        items.push(archiveShelf(archived, this.archiveOpen, t).on_click((_e, cx) => { this.archiveOpen = !this.archiveOpen; cx.notify(); }));
        if (this.archiveOpen) all.forEach(section((c) => c.archived, true));
      }
      // Bring the chat on screen into view when it, or its place in the list, changes.
      const lit = chats.find((c) => c.mark === "on")?.id;
      if (lit !== this.revealed || currentAt !== this.revealedAt) {
        this.revealed = lit;
        this.revealedAt = currentAt;
        if (currentAt >= 0) this.scroll.scroll_to_item(currentAt);
      }
    }

    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().h(40).px(8).gap(6).flex_none().items_center()
        .child(h_flex().id("search").flex_1().min_w(0).h(28).px(8).gap(7).items_center().rounded(8).bg(t.hover).text_color(t.dim)
          .on_key_down((e) => { if (e.key === "escape") { this.search.set_value(""); this.search.blur(); } })
          .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none())
          .child(Input.new(this.search).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
        // Do not disturb: agents that finish or ask are still marked in the list.
        .child(div().id("hush").size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(shared(HUSH) ? t.blocked : t.muted)
          .tooltip(shared(HUSH) ? "Notifications are off. Click to turn them on (Herdr's sound is in its Settings → Alerts)" : "Turn notifications off")
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => setShared(HUSH, !shared(HUSH)))
          .child(svg(`mods/session-sidebar/${shared(HUSH) ? "bell-off" : "bell"}.svg`).size(14)))
        .child(div().id("project-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted).tooltip("New project")
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => run("space.new"))
          .child(svg("mods/workspace-chrome/plus.svg").size(14))))
      // After a reboot every agent is gone at once: one click brings them all back.
      .when(!q && stopped.length > 1, (el) => el.child(h_flex().h(30).mx(8).mb(6).px(8).gap(8).flex_none().items_center().rounded(8).bg(t.hover).text_size(12).text_color(t.muted)
        .child(div().flex_1().child(`${stopped.length} chats stopped`))
        .child(pill("resume-all", "Resume all", t, () => stopped.forEach(resume)))))
      .when(!q && this.waiting.length > 0, (el) => el.child(v_flex().flex_none().px(8).pb(8).mb(6).border_b(1).border_color(t.border)
        .child(h_flex().h(22).px(8).text_size(11).text_color(t.dim)
          .child(div().flex_1().font_semibold().child("Needs you"))
          .when(this.waiting.length > 1, (row) => row.child(div().id("waiting-group").px(5).rounded(4).cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Talk to them in one chat")
            .on_click(() => gather(this.waiting)).child("Group"))))
        .child(v_flex().id("waiting").h(30 * Math.min(this.waiting.length, 4)).overflow_y_scrollbar()
          .children(this.waiting.map((c) => waitingRow(c, t, now, this.click(c)))))))
      .child(v_flex().id("chats").flex_1().min_h(0).px(8).pb(14).overflow_y_scrollbar().track_scroll(this.scroll)
        .on_mouse_up("left", (_e, cx) => { this.pressed = this.over = null; cx.notify(); })
        .children(items));
  }
}
