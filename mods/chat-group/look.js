// How the group chat's pieces look. Who is who: every member has a name and a color
// (its agent's, the same in every group), on its name, on the edge and in the tint of
// what it says, and on its name wherever the person writes to it. Color is never the
// only sign: its tile carries the name's first letters, and beside the name stands what
// tells it from the others (`tag`: its chat's title, with its project where the members'
// differ). Messages of one sender in a row stand close together under one name; the
// person's own are on the right, in no member's color.

import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { settings } from "herdr";

export const icon = (name) => `mods/workspace-chrome/${name}.svg`;

const WIDE = 760; // px a message is at most
const MARK = { sending: "…", sent: "✓", failed: "!" }; // on its way, typed into the terminal; in the agent's log:
const GOT = "✓✓";
const FOLD = 1800; // characters over which a message that isn't new is shown cut
const CUT = 900; // about how many of them are shown then
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A color at `alpha` (two hex digits), where the theme gives it as #rrggbb.
const tint = (color, alpha, otherwise) => (/^#[0-9a-f]{6}$/i.test(color) ? color + alpha : otherwise);

export function programIcon(program, t, size = 14) {
  if (!program?.icon) return svg(icon("terminal")).size(size).flex_none().text_color(t.muted);
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(t.muted) : image(program.icon).size(size).flex_none();
}

export const iconButton = (id, name, label, t, action) => h_flex().id(id).size(24).flex_none().items_center().justify_center().rounded(6)
  .cursor_pointer().text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(label)
  .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(svg(icon(name)).size(12));

export const textButton = (id, label, t, action) => div().id(id).flex_none().px(7).h(22).flex().items_center().rounded(6).text_size(11.5)
  .cursor_pointer().text_color(t.muted).bg(t.hover).hover((s) => s.bg(t.selected).text_color(t.foreground))
  .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(label);

const two = (n) => String(n).padStart(2, "0");
const time = (at) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

// The day `at` is in, as a number to compare and as words.
export const dayOf = (at) => new Date(at).setHours(0, 0, 0, 0);
function dayName(at, now) {
  const days = Math.round((dayOf(now) - dayOf(at)) / 86400000), d = new Date(at);
  if (days < 2) return days === 0 ? "Today" : "Yesterday";
  if (days < 7) return DAYS[d.getDay()];
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === new Date(now).getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}

// Between the messages of two days.
export const daySeparator = (at, now, t) => h_flex().w_full().mt(14).justify_center()
  .child(div().px(9).h(20).flex().items_center().rounded_full().bg(t.hover).text_size(11).text_color(t.muted).child(dayName(at, now)));

// Where an agent's next session begins: it went on in another harness.
export const moved = (m, t) => h_flex().w_full().mt(14).gap(5).justify_center().text_size(11).text_color(t.dim)
  .child(name(m.member, t)).child(`continued in ${m.harness}`);

// Before the first message the person hasn't read. `count`: how many there are; none once they are read.
export const unreadLine = (count, t) => h_flex().w_full().mt(14).gap(10).items_center().text_size(11).font_semibold().text_color(t.accent)
  .child(div().flex_1().h(1).bg(t.accent))
  .child(count ? `${count} new ${count === 1 ? "message" : "messages"}` : "New messages")
  .child(div().flex_1().h(1).bg(t.accent));

export const long = (body) => body.length > FOLD;

// The start of a long message, up to the end of a paragraph, with a code block left open closed.
function cut(body) {
  const stop = body.lastIndexOf("\n\n", CUT), part = body.slice(0, stop > CUT / 2 ? stop : CUT);
  return `${part}${(part.match(/^\s*```/gm) ?? []).length % 2 ? "\n```" : ""}\n\n…`;
}

// One id, one text: a text view keeps what it first drew under its id. `whole`: a long
// one isn't cut. `select(selection)`: told what of it the person selected. `sought`:
// the words being looked for, lit wherever the text has them.
function text(m, t, whole = true, select = () => {}, sought = "") {
  const folded = !whole && long(m.body), said = folded ? cut(m.body) : m.body, low = said.toLowerCase(), found = [];
  for (let at = sought ? low.indexOf(sought) : -1; at >= 0 && found.length < 50; at = low.indexOf(sought, at + sought.length)) found.push(at);
  return found.reduce((view, at) => view.highlight_range(at, at + sought.length, tint(t.accent, "55", t.selected)),
    TextView.markdown(`text-${m.key}${folded ? "-cut" : ""}${found.length ? `-${sought}` : ""}`, said).raw_html(false).selectable(true)
      .on_selection_change(select).text_size(13.5).text_color(t.foreground));
}

const name = (member, t) => div().flex_none().font_semibold().text_color(t[member.color]).child(member.name);

// What tells a member from the others, beside its name.
const tag = (member, t) => div().min_w(0).max_w(320).truncate().text_size(11.5).text_color(t.dim).child(member.tag ?? "");

// A dot for a member whose agent is at work (or coming up) or asks; nothing for a quiet one.
const state = (m, t) => (m.status === "blocked" ? t.blocked : m.status === "working" || m.waking ? t.working : null);
const stateDot = (m, t) => div().size(6).rounded_full().flex_none().bg(state(m, t));

// Under a message: when it was said and what comes with that.
const foot = (t) => h_flex().gap(8).justify_end().items_center().text_size(11).text_color(t.dim);

// What a message's foot offers: a word that acts on a click.
const act = (id, label, t, action) => div().id(id).cursor_pointer().hover((s) => s.text_color(t.foreground))
  .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(label);

// A name's first letters: of its first and last word (parted by a space, a hyphen, a dot), of one word its first two.
function initials(text) {
  const words = text.split(/[\s._-]+/).filter(Boolean).map((word) => [...word]), last = words[words.length - 1];
  return words.length > 1 ? (words[0][0] + last[0]).toUpperCase() : words[0].slice(0, 2).join("").replace(/^./u, (letter) => letter.toUpperCase());
}

// A member's tile: its letters in its color, square (a round one is a person's). Its
// harness's icon is on the corner where the members' harnesses differ (`badge`).
const avatar = (member, t) => h_flex().relative().size(28).flex_none().items_center().justify_center().rounded(8)
  .bg(tint(t[member.color], "33", t.raised)).text_size(12).font_bold().text_color(t[member.color]).child(initials(member.name))
  .when(Boolean(member.badge), (el) => el.child(h_flex().absolute().right(-4).bottom(-4).size(15).items_center().justify_center().rounded(5).bg(t.background)
    .child(programIcon(member.program, t, 11))));

// An agent's message, on the left in its color. `first`: of its run, so under its
// icon and name. `whole`: a long one is shown whole; `lit`: it was just jumped to;
// `copied`: its text was just copied. `on`: { reply, visit (to its chat's terminal),
// copy, fold (a long one: cut it, or show it whole again), select, forward } (select: what
// of its text is selected; forward: given where there is another member to send it to).
// `files`: what it comes with, as attachments() draws it; none without any. `sought`: the words looked for.
export function answer(m, t, { first, whole, lit, copied, files, sought }, on) {
  const color = t[m.member.color];
  return h_flex().w_full().gap(8).items_start().mt(first ? 14 : 3)
    .child(first ? avatar(m.member, t) : div().w(28).flex_none())
    .child(v_flex().min_w(0).max_w(WIDE).pl(11).pr(12).py(8).gap(4).rounded(10).border_l(3).border_color(color).bg(tint(color, lit ? "38" : "12", t.hover))
      .when(first, (el) => el.child(h_flex().min_w(0).gap(8).items_center().text_size(12.5).child(name(m.member, t)).child(tag(m.member, t))))
      .child(text(m, t, whole, on.select, sought))
      .when(Boolean(files), (el) => el.child(files))
      .child(foot(t)
        .when(long(m.body), (el) => el.child(act(`fold-${m.key}`, whole ? "Show less" : "Show all", t, on.fold).text_color(t.accent)).child(div().flex_1()))
        .when(m.steps > 0, (el) => el.child(`${m.steps} ${m.steps === 1 ? "step" : "steps"}`))
        .child(time(m.at))
        .child(act(`copy-${m.key}`, copied ? "Copied" : "Copy", t, on.copy))
        .child(act(`visit-${m.key}`, "Terminal", t, on.visit))
        .when(Boolean(on.forward), (el) => el.child(act(`forward-${m.key}`, "Forward", t, on.forward)))
        .child(act(`reply-${m.key}`, "Reply", t, on.reply))));
}

// A file's kind by its name's end, as a theme color: a document, values, a picture, a PDF; code and the rest.
const KIND = [[/\.(md|markdown|mdx|txt|rst)$/i, "ansi4"], [/\.(csv|tsv|json|ya?ml|toml)$/i, "ansi6"], [/\.(png|jpe?g|gif|webp|svg|bmp|heic)$/i, "ansi2"], [/\.pdf$/i, "ansi1"]];
const sized = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

// What the viewer has nothing to show of: archives, sound and film, programs, databases.
const CLOSED = /\.(zip|tar|gz|tgz|bz2|xz|7z|rar|dmg|pkg|iso|exe|dll|so|dylib|bin|o|a|class|jar|wasm|mp3|wav|flac|m4a|mp4|mov|avi|mkv|webm|sqlite|db)$/i;

// Whether the viewer has something to show of a file: not of a folder, nor of those.
export const previewed = (f) => !f.gone && !f.dir && !CLOSED.test(f.name);

// A file a message comes with (files.js): its kind, its name, its size; "edited" when
// the agent wrote it before saying this, struck out when it is gone since.
// `on`, for a file in a message: { preview(cx), system(cx), menu() }. A click shows it
// here, in the viewer; with Cmd, or on the arrow at its end, it opens in the program
// the system has for it, and so does a click on what the viewer can't show (a folder,
// an archive). A right-click offers both, and more. `drop`: given for a file not sent
// yet, takes it off.
function attached(f, id, t, on, drop) {
  const color = f.dir ? t.muted : t[KIND.find(([end]) => end.test(f.name))?.[1] ?? "ansi5"], end = f.dir ? "dir" : /\.([^.]+)$/.exec(f.name)?.[1] ?? "file";
  const there = Boolean(on) && !f.gone;
  return h_flex().id(id).h(30).pl(5).pr(drop || there ? 4 : 9).gap(7).flex_none().max_w(320).items_center().rounded(8).border_1().border_color(t.border).bg(t.background).text_size(12)
    .when(there, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((e, cx) => { cx.stop_propagation(); (previewed(f) && !e.modifiers.platform ? on.preview : on.system)(cx); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); on.menu(); }))
    .tooltip(f.gone ? `${f.file}: not there` : `${f.file}${f.line ? `, line ${f.line}` : ""}`)
    .child(h_flex().h(20).px(4).flex_none().items_center().rounded(5).bg(tint(color, "33", t.raised)).text_size(9.5).font_bold().text_color(color).child(end.slice(0, 4).toUpperCase()))
    .child(h_flex().min_w(0)
      .when(Boolean(f.in), (el) => el.child(div().flex_none().max_w(90).truncate().text_color(t.dim).child(`${f.in}/`)))
      .child(div().min_w(0).truncate().text_color(f.gone ? t.dim : t.foreground).when(f.gone, (el) => el.line_through()).child(f.name)))
    .child(div().flex_none().text_size(11).text_color(t.dim).child(f.gone ? "gone" : f.dir ? "folder" : [f.note, f.change && changed(f.change), f.line && `line ${f.line}`, sized(f.size)].filter(Boolean).join(" · ")))
    .when(there, (el) => el.child(h_flex().id(`${id}-system`).size(22).flex_none().items_center().justify_center().rounded(5).text_color(t.dim)
      .hover((s) => s.bg(t.selected).text_color(t.foreground)).tooltip(f.dir ? "Open the folder" : "Open in its own program (Cmd-click)")
      .on_click((_e, cx) => { cx.stop_propagation(); on.system(cx); }).child(svg("mods/chat-group/open.svg").size(11))))
    .when(Boolean(drop), (el) => el.child(iconButton(`${id}-drop`, "x", "Don't attach", t, drop)));
}

// The files attached to the message being written, over the field: each can be taken off.
export const attaching = (files, t, drop) => h_flex().gap(6).flex_wrap().items_center()
  .children(files.map((f, i) => attached(f, `attach-${i}`, t, null, (cx) => drop(f, cx))));

// How much a write changed: "+12 −3".
const changed = ([put, taken]) => [put && `+${put}`, taken && `−${taken}`].filter(Boolean).join(" ") || "±0";

// The files of a message, under its text; over several the agent wrote, what that came
// to. `all`: more than a few are all shown.
// `on`: { open(file) (in the viewer), system(file) (in its own program), menu(file), more(cx) }.
const FEW = 4;
export const attachments = (files, key, t, all, on) => h_flex().gap(6).flex_wrap().items_center()
  .when(files.filter((f) => f.change).length > 1, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.muted)
    .child(`${files.filter((f) => f.change).length} files changed ${changed(files.reduce(([put, taken], f) => [put + (f.change?.[0] ?? 0), taken + (f.change?.[1] ?? 0)], [0, 0]))}`)))
  .children((all ? files : files.slice(0, FEW)).map((f, i) => attached(f, `file-${key}-${i}`, t, { preview: () => on.open(f), system: () => on.system(f), menu: () => on.menu(f) })))
  .when(files.length > FEW, (el) => el.child(act(`files-${key}`, all ? "Show fewer" : `${files.length - FEW} more`, t, on.more).text_size(11.5).text_color(t.accent)));

// What a reply answers, in its author's color: one line of it.
const replied = ({ author, name: other, text: said }, t) => h_flex().min_w(0).gap(6).pl(8).border_l(2).border_color(author ? t[author.color] : t.accent).text_size(12)
  .when(Boolean(author), (el) => el.child(name(author, t)))
  .when(!author && Boolean(other), (el) => el.child(div().flex_none().font_semibold().text_color(t.muted).child(other)))
  .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(said.split("\n").find((line) => line.trim()) ?? ""));

// What the person said, on the right: who it went to, each in its color, and how far
// it got. `first`: of a run. `quote`: the message it answers, as quoted() gives it; a
// click on it goes to that message (`origin`). `visit`: go to the terminal of the one
// it went to, when that is one.
// `files`: the files attached to it and the ones it names, as attachments() draws them;
// none without any. `m.body`: its text without the attached paths. `sought`: the words looked for.
// `retry`: given for one that didn't get through: puts it back in the field.
export function mine(m, t, first, quote, origin, visit, files, sought, retry) {
  return h_flex().w_full().justify_end().mt(first ? 14 : 3)
    .child(v_flex().min_w(0).max_w(WIDE).px(12).py(8).gap(4).rounded(10).bg(t.selected)
      .child(h_flex().gap(5).flex_wrap().text_size(12).text_color(t.dim).child("To").children(m.to.map((member) => name(member, t))))
      .when(Boolean(quote), (el) => el.child(replied(quote, t).id(`quote-${m.key}`).cursor_pointer().tooltip("Show the message").on_click(origin)))
      .when(Boolean(m.body), (el) => el.child(text(m, t, true, undefined, sought)))
      .when(Boolean(files), (el) => el.child(files))
      .child(foot(t)
        .when(Boolean(retry), (el) => el.child(act(`retry-${m.key}`, "Didn't get through · Write again", t, retry).text_color(t.blocked)).child(div().flex_1()))
        .when(m.to.length === 1, (el) => el.child(act(`visit-${m.key}`, "Terminal", t, visit)))
        .child(time(m.at))
        .child(div().text_color(m.state === "failed" ? t.blocked : m.state ? t.dim : t.accent).child(m.state ? MARK[m.state] : GOT))));
}

// What a blocked agent asks (question.js), as its message at the end of the feed: the
// dialog on its screen and its answers. `answer`: { choose(label, cx), press(key, cx),
// peek() }; `busy`: an answer is on its way.
export function question(m, asked, t, busy, answer) {
  const color = t[m.color];
  const key = (id, label, action, lit) => div().id(`${id}-${m.id}`).flex_none().max_w(420).px(9).h(26).flex().items_center().rounded(7).text_size(12)
    .border_1().border_color(lit ? t.accent : t.border).bg(t.background).text_color(t.foreground)
    .when(busy, (el) => el.opacity(0.5)).when(!busy, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
    .on_click((_e, cx) => { cx.stop_propagation(); if (!busy) action(cx); }).child(div().truncate().child(label));
  return h_flex().w_full().gap(8).items_start().mt(14)
    .child(avatar(m, t))
    .child(v_flex().min_w(0).max_w(WIDE).pl(11).pr(12).py(8).gap(8).rounded(10).border_l(3).border_color(color).bg(tint(color, "12", t.hover))
      .child(h_flex().gap(8).items_center().text_size(12.5)
        .child(name(m, t))
        .child(div().size(8).rounded_full().flex_none().bg(t.blocked))
        .child(div().min_w(0).truncate().text_color(t.blocked).child(asked.about ? `asks: ${asked.about}` : asked.options.length ? "needs your answer" : "is waiting")))
      // The dialog as the terminal shows it.
      .when(asked.text.length > 0, (el) => el.child(v_flex().id(`ask-text-${m.id}`).max_h(220).overflow_y_scrollbar().px(8).py(6).rounded(6).bg(t.background)
        .font_family(settings().font_family ?? "JetBrains Mono").text_size(12).text_color(t.muted)
        .children(asked.text.map((line) => div().min_h(17).child(line)))))
      .child(h_flex().gap(6).flex_wrap().items_center()
        .children(asked.options.map((option, i) => key(`ask-${i}`, option.label, (cx) => answer.choose(option.label, cx), i === asked.cursor)
          .when(Boolean(option.note), (el) => el.tooltip(option.note.trim()))))
        .when(!asked.options.length, (el) => el.child(key("ask-enter", "Enter", (cx) => answer.press("enter", cx), true)))
        .child(key("ask-esc", "Esc", (cx) => answer.press("esc", cx), false))
        // A typed reply, a password, the arrows: in its terminal.
        .child(key("ask-peek", "Terminal", answer.peek, false))
        // No choice to make: what it waits for can be written to it.
        .when(!asked.options.length, (el) => el.child(div().text_size(11.5).text_color(t.dim).child("or write to it below")))));
}

// Over the field: a member is waiting for an answer. A click brings its question into view.
export const attention = (m, asked, t, show) => h_flex().id(`attention-${m.id}`).h(26).px(14).gap(8).flex_none().items_center().text_size(12)
  .cursor_pointer().hover((s) => s.bg(t.hover)).on_click(show)
  .child(div().size(8).rounded_full().flex_none().bg(t.blocked))
  .child(name(m, t))
  .child(div().flex_1().min_w(0).truncate().text_color(t.blocked).child(asked?.about ? `asks: ${asked.about}` : asked && !asked.options.length ? "is waiting: write to it below" : "needs your answer"));

// A muted member with what it said unheard. A click lets it be heard again.
export const mutedMember = (m, unread, t, unmute) => h_flex().id(`muted-${m.id}`).h(24).px(8).gap(5).flex_none().items_center().rounded_full().text_size(12)
  .cursor_pointer().text_color(t.dim).bg(t.hover).hover((s) => s.text_color(t.foreground)).tooltip(`Muted. Click to show what ${m.name} says again`).on_click(unmute)
  .child(m.name)
  .when(unread > 0, (el) => el.child(div().px(5).rounded_full().bg(t.done).text_size(10.5).font_semibold().text_color("#ffffff").child(String(unread))));

// The message being answered, or sent on to others (`forward`), over the field.
export const replying = (quote, t, drop, forward) => h_flex().gap(8).items_center()
  .when(Boolean(forward), (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child("Forward")))
  .child(div().flex_1().min_w(0).child(replied(quote, t)))
  .child(iconButton("reply-drop", "x", "Don't reply", t, drop));

// A member to write to, lit when the message goes to it.
export function recipient(m, on, t, pick) {
  const color = t[m.color];
  return h_flex().id(`to-${m.id}`).h(24).px(8).gap(5).flex_none().items_center().rounded_full().text_size(12).cursor_pointer()
    .border_1().border_color(on ? color : t.border).text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(tint(color, "22", t.selected)))
    .hover((s) => s.bg(t.hover)).tooltip([`@${m.handle}`, m.tag, m.asleep ? "asleep: a message wakes it" : "Cmd-click to write to several"].filter(Boolean).join(" · ")).on_click(pick)
    .when(Boolean(m.badge), (el) => el.child(programIcon(m.program, t, 12)))
    .child(div().when(on, (el) => el.text_color(color)).child(m.name))
    .when(Boolean(state(m, t)), (el) => el.child(stateDot(m, t)))
    .when(m.asleep && !m.waking, (el) => el.child(div().text_size(10.5).text_color(t.dim).child("asleep")));
}

// A tag offered for the one being typed, in its member's color, with what tells that
// member from the others and how it is doing; `on`: the one Enter takes.
export const tagChoice = (handle, member, on, t, pick) => h_flex().id(`tag-${handle}`).flex_none().max_w(260).px(7).h(22).gap(6).items_center().rounded(6).text_size(11.5)
  .cursor_pointer().border_1().border_color(on ? t.accent : t.border).bg(on ? t.selected : t.hover)
  .hover((s) => s.bg(t.selected)).on_click(pick)
  .child(div().flex_none().text_color(member ? t[member.color] : t.muted).child(`@${handle}`))
  .when(Boolean(member?.tag), (el) => el.child(tag(member, t)))
  .when(Boolean(member && state(member, t)), (el) => el.child(stateDot(member, t)));

// Over the feed's top while something is looked for: the field, which of how many
// messages have it is on screen, the ways to the one before and after, and out.
// `on`: { step(by, cx), close(cx) }.
export const finder = (field, at, count, typed, t, on) => h_flex().id("group-find").absolute().top(8).right(22).h(34).pl(10).pr(4).gap(4).items_center()
  .rounded(9).border_1().border_color(t.border).bg(t.popover).shadow_md().text_size(12)
  .on_key_down((e, cx) => {
    if (e.key === "enter") on.step(e.modifiers.shift ? 1 : -1, cx);
    else if (e.key === "escape") on.close(cx);
    else return;
    cx.stop_propagation();
  })
  .child(svg(icon("search")).size(12).flex_none().text_color(t.dim))
  .child(field.w(200).text_size(12.5).text_color(t.foreground))
  .child(div().flex_none().w(64).text_color(t.dim).child(count ? `${at + 1} of ${count}` : typed ? "nothing" : ""))
  .child(iconButton("find-before", "chevron-left", "The one before (Enter)", t, (cx) => on.step(-1, cx)))
  .child(iconButton("find-after", "chevron-right", "The one after (Shift-Enter)", t, (cx) => on.step(1, cx)))
  .child(iconButton("find-close", "x", "Done (Esc)", t, on.close));

// Over the feed's corner once its end is out of view: back to it, by way of the first
// unread message when there are `count` of them.
export const jump = (count, t, go) => v_flex().id("group-jump").absolute().right(22).bottom(12).gap(3).items_center().cursor_pointer()
  .tooltip(count ? "To the new messages" : "To the latest message").on_click(go)
  .when(count > 0, (el) => el.child(div().px(6).rounded_full().bg(t.accent).text_size(10.5).font_semibold().text_color(t.accent_foreground).child(count > 99 ? "99+" : String(count))))
  .child(h_flex().size(32).items_center().justify_center().rounded_full().border_1().border_color(t.border).bg(t.popover).shadow_md()
    .text_color(t.muted).hover((s) => s.text_color(t.foreground)).child(svg(icon("chevron-down")).size(15)));

// Under the feed, always there, so the feed doesn't move when it changes: who is at
// work (one alone: with what it says it is doing and a way to stop it), else how the
// field is used. `working`: members, each with `doing`; `waking`: the ones woken and not
// up yet, said when nobody works. The one thing that moves for the agents at work.
export function activity(working, waking, t, stop) {
  const row = h_flex().h(24).px(14).gap(8).flex_none().items_center().text_size(12).text_color(t.muted);
  const busy = working.length ? working : waking;
  if (!busy.length) return row.text_color(t.dim).child("Enter sends · Shift-Enter starts a new line · @ tags a member");
  const names = busy.map((m) => m.name), [one] = working;
  const who = names.length > 3 ? `${names[0]}, ${names[1]} and ${names.length - 2} others` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  if (!working.length) return row.child(`${who} ${names.length > 1 ? "are" : "is"} waking up`).child(div().w(16).frames(["", ".", "..", "..."], 400));
  return row
    .child(h_flex().flex_none().child(`${who} ${names.length > 1 ? "are" : "is"} working`).child(div().w(16).frames(["", ".", "..", "..."], 400)))
    // No sign of it for a while: said, since a spinner would turn all the same.
    .when(names.length === 1 && one.quiet > 0, (el) => el.child(div().flex_none().text_color(t.blocked).child(`quiet for ${one.quiet}m`)))
    .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(names.length === 1 ? one.doing ?? one.tag ?? "" : ""))
    .when(names.length === 1, (el) => el.child(act(`stop-${one.id}`, "Stop", t, stop).tooltip(`Interrupt what ${one.name} is doing`)));
}
