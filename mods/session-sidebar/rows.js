// How a chat, a project and the shelves look. Handlers that need the view's
// state (folding, dragging) are added by the caller.

import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run } from "herdr";
import { avatar } from "./avatar.js";
import { chatMenu, projectMenu } from "./menus.js";

const icon = (name) => `mods/workspace-chrome/${name}.svg`;
const stop = (_e, cx) => cx.stop_propagation();

function age(at, now) {
  if (!at) return "";
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes === 0) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

// Needs a reply, or said something you haven't read; a clock while snoozed.
// Unread, it says how many messages when that is more than one.
const dot = (c, t) => c.snoozed
  ? svg(icon("clock")).size(11).flex_none().text_color(t.dim)
  : c.news > 1 && c.status !== "blocked"
    ? div().flex_none().px(5).rounded_full().bg(t.done).text_size(10.5).font_semibold().text_color("#ffffff").child(c.news > 99 ? "99+" : String(c.news))
    : div().size(8).rounded_full().flex_none().bg(c.status === "blocked" ? t.blocked : t.done);

const when = (c, t, now) => c.status === "working"
  ? svg(icon("spinner")).size(12).flex_none().text_color(t.working).spin(900)
  : div().flex_none().text_size(11).text_color(t.dim).child(age(c.at, now));

function programIcon(program, t, size = 14) {
  if (!program?.icon) return svg(icon("terminal")).size(size).flex_none().text_color(t.muted);
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(t.muted) : image(program.icon).size(size).flex_none();
}

// An agent's tile: its name's first letter in its color, as its messages in a group have it.
const tile = (name, color, t) => h_flex().size(16).flex_none().items_center().justify_center().rounded(5)
  .bg(/^#[0-9a-f]{6}$/i.test(color) ? `${color}33` : t.raised).text_size(10).font_bold().text_color(color).child(([...(name ?? "")][0] ?? "?").toUpperCase());

// A small text button inside a row.
export const pill = (id, label, t, action) => div().id(id).flex_none().px(6).rounded(5).text_size(11).text_color(t.muted).bg(t.hover)
  .cursor_pointer().hover((s) => s.bg(t.selected).text_color(t.foreground))
  .on_click((_e, cx) => { cx.stop_propagation(); action(); }).child(label);

const lit = (el, mark, t) => el.when(mark === "on", (e) => e.bg(t.selected)).when(mark === "in", (e) => e.bg(t.hover))
  .when(!mark, (e) => e.hover((s) => s.bg(t.hover)));

// How a chat's agent is doing, in words: that it waits for the person, what it says it
// is at (and for how long it has given no sign, once that is long); else the last thing said.
const doing = (c) => (c.status === "blocked" ? "Needs you" : `${c.quiet ? `Quiet for ${c.quiet}m · ` : ""}${c.doing || c.preview || c.program?.name || ""}`);

// A chat, the same wherever it is listed: under its project, and under the group on
// screen as its member. An agent's chat leads with the agent: its tile and its name in
// its color, then what it works on (the chat's title); under that the harness and how
// it is doing. Any other chat shows its program. `resume` is given for a chat whose agent is gone.
// `m`, for a member of the group on screen: { member: true, muted, unread (what it said
// unheard) }; muted, it is dim. `m.field`: the field its agent's new name is typed into.
export function chatRow(c, t, now, open, resume, m = {}) {
  const color = m.muted ? t.dim : t[c.color];
  return lit(v_flex().id(`${m.member ? "member" : "chat"}-${c.id}`).h(46).ml(14).px(8).gap(2).flex_none().justify_center().rounded(8).cursor_pointer(), m.member ? null : c.mark, t)
    .when(c.archived, (el) => el.opacity(0.6))
    .when(Boolean(c.preview) && !m.member, (el) => el.tooltip(c.preview))
    .on_click(open).on_mouse_down("right", () => chatMenu(c))
    .child(h_flex().gap(8).items_center()
      .child(c.name ? tile(c.name, color, t) : programIcon(c.program, t))
      // Who it is, as its messages and the field's "To" name it; then what it works on.
      .when(Boolean(c.name), (el) => el.child(m.field ?? div().flex_none().max_w(120).truncate().font_semibold().text_color(color).child(c.name)))
      .child(div().flex_1().min_w(0).truncate().text_color(m.muted ? t.dim : c.name ? t.muted : t.foreground).when(c.unread, (el) => el.font_semibold().text_color(t.foreground)).child(c.title))
      // A chat in a worktree of the project: its branch.
      .when(Boolean(c.branch), (el) => el.child(h_flex().flex_none().max_w(90).gap(3).items_center().text_size(11).text_color(t.dim)
        .child(svg(icon("git-branch")).size(10).flex_none()).child(div().truncate().child(c.branch))))
      // An agent on another machine: which one.
      .when(Boolean(c.machine), (el) => el.child(h_flex().flex_none().max_w(80).gap(3).items_center().text_size(11).text_color(t.dim).tooltip(`Runs on ${c.machine}`)
        .child(svg(icon("server")).size(10).flex_none()).child(div().truncate().child(c.machine))))
      .when(Boolean(m.muted), (el) => el.child(svg("mods/session-sidebar/bell-off.svg").size(11).flex_none().text_color(t.dim)))
      .child(when(c, t, now)))
    .child(h_flex().gap(8).items_center().when(!c.name, (el) => el.pl(22))
      .when(Boolean(c.name), (el) => el.child(h_flex().w(16).flex_none().justify_center().child(programIcon(c.program, t, 12))))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(c.status === "blocked" && !m.muted ? t.blocked : m.muted ? t.dim : t.muted).child(doing(c)))
      .when(c.lost, (el) => el.child(div().id(`lost-${c.id}`).flex_none().text_size(10.5).text_color(t.dim)
        .tooltip("Can't find this agent's session: it can't be resumed after a restart. The agent's files may have changed with an update.").child("no session")))
      // What a muted member said unheard.
      .when(m.unread > 0, (el) => el.child(div().flex_none().px(5).rounded_full().bg(t.done).text_size(10.5).font_semibold().text_color("#ffffff").child(String(m.unread))))
      .when(c.attention, (el) => el.child(dot(c, t)))
      .when(Boolean(c.stopped), (el) => el.child(pill(`resume-${m.member ? "member-" : ""}${c.id}`, "Resume", t, resume))));
}

// One line of the "Needs you" strip: the chat and whose it is.
export function waitingRow(c, t, now, open) {
  return h_flex().id(`waiting-${c.id}`).h(30).px(8).gap(8).flex_none().items_center().rounded(8).cursor_pointer()
    .hover((s) => s.bg(t.hover)).on_click(open).on_mouse_down("right", () => chatMenu(c))
    .child(dot(c, t))
    .child(div().flex_1().min_w(0).truncate().font_semibold().text_color(t.foreground).child(c.title))
    .child(div().flex_none().max_w(84).truncate().text_size(11).text_color(t.muted).child(c.home.name))
    // A blocked agent is standing still: say for how long.
    .child(c.status === "blocked"
      ? div().flex_none().text_size(11).text_color(t.blocked).child(`waiting ${age(c.at, now)}`.trim())
      : when(c, t, now));
}

// A group: who is in it (its first members' tiles) and what matters most there: who
// waits for the person, else who is at work, else the last thing said and who said it.
// `title`: its name, or the field to type a new one into. `menu`: what a right-click does.
export function groupRow(id, title, members, shown, pinned, t, now, open, menu, remove) {
  const called = (c) => c.name ?? c.title, names = (list) => list.map(called).join(", ");
  const asking = members.filter((c) => c.status === "blocked"), working = members.filter((c) => c.status === "working");
  const latest = members.reduce((a, b) => (b.at > a.at ? b : a));
  const loud = members.find((c) => c.attention && !c.snoozed);
  const word = asking.length ? `${names(asking)} ${asking.length > 1 ? "need" : "needs"} you`
    : working.length ? `${names(working)} ${working.length > 1 ? "are" : "is"} working`
    : latest.preview ? `${called(latest)}: ${latest.preview}` : `${members.length} members`;
  return lit(v_flex().id(`group-${id}`).h(46).px(8).gap(2).flex_none().justify_center().rounded(8).cursor_pointer(), shown ? "on" : null, t)
    .on_click(open).on_mouse_down("right", menu)
    .child(h_flex().gap(8).items_center()
      .child(h_flex().flex_none().gap(2).children(members.slice(0, 3).map((c) => (c.name ? tile(c.name, t[c.color], t) : programIcon(c.program, t)))))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).when(Boolean(loud), (el) => el.font_semibold()).child(title))
      .when(pinned, (el) => el.child(svg(icon("pin")).size(11).flex_none().text_color(t.dim)))
      .child(when(working[0] ?? latest, t, now)))
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(asking.length ? t.blocked : t.muted).child(word))
      .when(Boolean(loud), (el) => el.child(dot(loud, t)))
      // Open, its members are listed under it.
      .child(svg(icon(shown ? "chevron-down" : "chevron-right")).size(11).flex_none().text_color(t.dim))
      .child(h_flex().id(`group-remove-${id}`).size(18).flex_none().items_center().justify_center().rounded(5)
        .text_color(t.dim).hover((s) => s.bg(t.selected).text_color(t.foreground)).tooltip("Delete this group (its chats stay)")
        .on_click((_e, cx) => { cx.stop_propagation(); remove(); })
        .child(svg(icon("x")).size(11))));
}

// `talk`: given when the project has agents to talk to as one group: { on (it is on screen), show }.
export function projectHeader(p, t, onNewChat, talk) {
  const button = (id, glyph, label, action) => h_flex().id(`project-${id}-${p.space.id}`).size(20).flex_none().items_center().justify_center().rounded(5)
    .text_color(t.dim).hover((s) => s.bg(t.selected).text_color(t.foreground)).tooltip(label)
    .on_mouse_down("left", stop).on_mouse_up("left", stop).on_click(action).child(svg(glyph).size(12));
  const waiting = p.chats.filter((c) => c.attention && !c.snoozed && !c.archived).length;
  return h_flex().id(`project-${p.space.id}`).relative().h(30).px(8).gap(8).flex_none().items_center().rounded(8)
    .text_size(12).text_color(t.muted).when(Boolean(talk?.on), (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
    .when(p.parked, (el) => el.opacity(0.6))
    .on_mouse_down("right", () => projectMenu(p))
    .child(avatar(p.space, t))
    .child(div().flex_1().min_w(0).truncate().font_semibold().child(p.space.name))
    .when(p.pinned, (el) => el.child(svg(icon("pin")).size(11).flex_none().text_color(t.dim)))
    .when(p.folded && waiting > 0, (el) => el.child(div().flex_none().px(5).rounded_full().bg(t.done).text_size(10.5).font_semibold().text_color("#ffffff").child(String(waiting))))
    .when(p.folded, (el) => el.child(svg(icon("chevron-right")).size(11).flex_none().text_color(t.dim)))
    .when(Boolean(talk), (el) => el.child(button("talk", "mods/session-sidebar/group.svg", talk.on ? "Back to one chat" : "Talk to all its agents in one chat", talk.show)))
    .child(button("new", icon("plus"), "New chat", onNewChat));
}

export function archiveShelf(count, opened, t) {
  return h_flex().id("archive").h(30).mt(12).px(8).gap(8).flex_none().items_center().rounded(8).cursor_pointer()
    .text_size(12).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
    .child(svg(icon("archive")).size(14).flex_none())
    .child(div().flex_1().child("Archive"))
    .child(div().child(String(count)))
    .child(svg(icon(opened ? "chevron-down" : "chevron-right")).size(11).flex_none());
}

// The narrow rail: a project's avatar, then its chats as their agents' icons, marked
// when one needs you.
const railBox = (id, on, t) => h_flex().id(id).relative().size(32).flex_none().items_center().justify_center().rounded(8).cursor_pointer()
  .when(on, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover));

export function railProject(p, t) {
  return railBox(`rail-${p.space.id}`, false, t).mt(6).tooltip(p.space.name)
    .on_click(() => run("space.select", { id: p.space.id })).child(avatar(p.space, t, 20));
}

export function railChat(c, t, open) {
  return railBox(`rail-chat-${c.id}`, c.mark === "on", t).tooltip([c.title, c.preview].filter(Boolean).join(" — "))
    .on_click(open).on_mouse_down("right", () => chatMenu(c))
    .child(c.status === "working" ? svg(icon("spinner")).size(14).text_color(t.working).spin(900) : programIcon(c.program, t))
    .when(c.attention && !c.snoozed, (el) => el.child(div().absolute().top(3).right(3).child(dot(c, t))));
}

export function railButton(id, name, label, t, action) {
  return railBox(id, false, t).text_color(t.muted).tooltip(label).on_click(action).child(svg(icon(name)).size(15));
}
