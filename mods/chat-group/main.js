// A conversation: the chats of a group as one, or one agent's own chat read the same
// way (the sidebar says which, in shared `chats.groupview`). Each agent's messages stand
// under its name, read from its session log; one field writes to any of them: the
// members lit under it, the author of the message being replied to, or the ones
// tagged (@name, @all). The session-sidebar mod shows this in place of the tab and
// lists the members, under the names and colors they have here, in the sidebar.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, InputState, Input } from "gpui-base";
import { agents, terminals, hc, notify, theme, window, checking, nextCommand, openOverlay, closeOverlay, shared, setShared, pickFiles, pickFolder, exec, appHome, writeTextFile } from "herdr";
import { Conversation } from "./conversation.js";
import { Place } from "./place.js";
import { draft, keep } from "./draft.js";
import { Files } from "./files.js";
import { next } from "./events.js";
import { tagged, untagged, completions, completed, quoting, quoted, attaching, detached } from "./address.js";
import { Replies } from "./replies.js";
import { ask, choose, press } from "./question.js";
import { shown, members, unmute, countUnread, mail } from "./state.js";
import { iconButton, attaching as attachedNow, finder, previewed, textButton, dayOf, daySeparator, unreadLine, answer, mine, attachments, question, attention, mutedMember, replying, recipient, tagChoice, jump, activity, moved } from "./look.js";

const POLL = 4000; // ms between looks at the logs by the clock: herdr-core's events say at once when to look
const PAGE = 30; // messages on screen: the latest ones, and as many more each time earlier ones are asked for
const RUN = 5 * 60000; // ms of silence after which one sender's next message starts a new run
const SAVE = 400; // ms after the last key that what is written is kept as the group's draft
const FLASH = 1500; // ms a message jumped to stays lit, and "Copied" stays said
const SCROLLBAR = 18; // px at the feed's right edge where its scrollbar is
const TWICE = 50; // ms within which the same key reported again is the same press
const SELECTED = 500; // ms a selection still counts after the click on Reply cleared it
const LINE = "unread"; // the unread line's key among the feed's places
const WAKING = 120000; // ms a woken agent has to come up and take its message
const FIND = "chats.find"; // shared: { chat, words }: the words a chat was found by in the sidebar, to go to here
const SOUGHT = 2; // characters before a conversation is looked through
const ATTACHED = 10; // files and folders attached to one message, at most
const UNREAD_SCREEN = { about: "", text: [], options: [], cursor: -1 }; // a question whose screen hasn't been read yet

// Why the feed is empty while tools/relay, which reads the logs, can't be run.
const EMPTY = { building: "Building the log reader (tools/relay), once…", broken: "The log reader can't be built: tools/bin/relay.log says why." };

// The program the system opens a file or a folder with, as exec takes it.
const mac = () => window()?.platform === "macos";
const opener = (file) => (mac() ? ["open", [file]] : window()?.platform === "windows" ? ["cmd", ["/c", "start", "", file]] : ["xdg-open", [file]]);

// What the view keeps of one group, across leaving it and coming back.
const kept = (replies) => ({
  talk: new Conversation(replies),
  following: true, kept: 0, fromEnd: null, // its feed's place (place.js)
  pages: 1, // how many pages of the latest messages are on screen
  known: null, // the agents' messages seen so far, by key; null until the conversation was first read
  since: 0, // when that was: what was said before is history, never new
  marker: null, // the unread line: { key: the message it stands before, count: unread from there (0 once read), shown: the feed went to it }
  whole: new Set(), // the long messages shown whole: each member's last one, the ones that came in sight, the ones unfolded and not folded again
});

export default class ChatGroup extends View {
  init(_props, cx) {
    this.place = new Place();
    this.input = TextareaState.new({ placeholder: "Message" });
    this.input.set_auto_grow(1, 10); // rows: the field grows with what is typed, then scrolls
    this.input.on("change", (_e, cx) => this.typing(cx));
    this.input.on("submit", (e, cx) => { this.enter(e.shift, cx); cx.notify(); });
    // A paste that is no text: the picture on the clipboard is kept as a file and attached.
    this.input.on("paste_other", (_e, cx) => cx.spawn(async (cx) => {
      const file = `${appHome()}/data/chat-pasted/${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
      const kept = await exec(`${appHome()}/tools/clipboard-image`, [file]).catch(() => ({ code: 1 }));
      if (kept.code) notify({ title: "Nothing to paste", body: "The clipboard holds neither text nor a picture that can be read here.", level: "warning" });
      else this.attach([file], cx);
    }));
    this.changed = this.entered = this.picked = 0; // when the field's text last changed, Enter was last reported, a tag was last taken
    this.groups = new Map(); // group -> what is kept of it
    this.replies = new Replies(); // what replies answered, where their logs don't say: one memory for every conversation
    this.files = new Files(); // what the messages come with
    this.seek = InputState.new({ placeholder: "Find in the conversation" });
    this.seek.on("change", (_e, cx) => this.sought(cx));
    this.finding = false; // the field for it is up
    this.hits = []; // the keys of the messages that have what is sought, oldest first
    this.hit = -1; // the one of them on screen
    this.unfolded = new Set(); // the messages whose many files are all shown
    this.terminals = new Map(); // a member's terminal -> the window showing it
    this.seeing = new Set(); // the chats whose finished turn is being marked seen
    this.waking = new Map(); // chat -> when its stopped agent was woken
    this.behind = true; // what the logs say now may have been said out of sight
    this.open(null);
    if (checking()) return;
    cx.timer.every(POLL, (cx) => this.read(cx) && cx.notify());
    // A member reported something (it went to work, took a step, finished, asks): its log
    // has grown, or its screen changed. Listened for only while a conversation is in sight.
    cx.spawn(async (cx) => {
      for (;;) {
        const changes = shown() && window()?.visible ? await next() : null;
        if (!changes) { await new Promise((resume) => cx.timer.after(POLL, resume)); continue; }
        const mine = new Set(members().map((m) => m.terminal));
        if (changes.some((change) => mine.has(change.terminal)) && this.read(cx)) cx.notify();
      }
    });
    // "member-<n>" (the sidebar, on a click on a member): to the last thing the group's nth member said.
    // "find" (its key, Cmd-F): the field to look through the conversation.
    // "export" (the palette, a group's menu): the conversation as a Markdown file.
    // "jump" (Cmd-J): to the new messages, then to the end. "reply" (Cmd-R): answer the last thing an agent said.
    cx.spawn(async (cx) => {
      for (;;) {
        const name = await nextCommand(), member = /member-(\d+)$/.exec(name);
        if (member) this.last(this.members()[member[1]], cx);
        if (/(^|\.)find$/.test(name)) this.find(this.seek.value(), cx);
        if (/(^|\.)export$/.test(name)) this.export(cx);
        if (/(^|\.)jump$/.test(name) && shown()) this.down(cx);
        if (/(^|\.)reply$/.test(name) && shown()) this.answerLast(cx);
      }
    });
  }

  // Turns to a group: its conversation and its feed's place as they were left, and what was being written to it.
  open(group, cx) {
    this.keep();
    this.group = group;
    if (!this.groups.has(group)) this.groups.set(group, kept(this.replies));
    this.g = this.groups.get(group);
    this.place.use(this.g);
    const written = group ? draft(group) : {};
    this.to = new Set(written.to ?? []); // the chats the next message goes to
    this.reply = written.reply ?? null; // the message being answered, or sent on to others: { member, name, text, forward }
    this.attached = written.files ?? []; // the files and folders attached to what is being written: their paths
    this.suggest = []; // the tags that complete what is being typed
    this.choice = 0; // the one of them Enter takes
    this.end = null; // what the feed ended with when it was last drawn
    this.present = false; // the feed is to be put in its place
    this.unread = {}; // chat -> what a muted member said since it was muted
    this.asked = new Map(); // chat -> what its blocked agent asks, as question.js reads it
    this.finding = false;
    this.hits = [];
    this.answering = null; // the chat whose question is being answered
    cx?.timer.after(1, () => this.write(written.text ?? "", ""));
  }

  // The field's text changed: it is kept as the draft once the keys rest, and tags are
  // offered for the one being typed. The chat is redrawn only when that changes who is
  // offered or who gets the message.
  typing(cx) {
    const now = Date.now(), before = this.before();
    // The line the field adds for the Enter that took a tag isn't one.
    if (now - this.picked < TWICE && before.endsWith("\n")) {
      this.picked = 0;
      return this.write(before.slice(0, -1), this.input.value().slice(before.length));
    }
    this.changed = now;
    const typed = this.typed = (this.typed ?? 0) + 1;
    cx.timer.after(SAVE, () => { if (typed === this.typed) this.keep(); });
    const ms = this.members(), found = completions(this.speakers(ms), before);
    if (`${found}` !== `${this.suggest}`) this.choice = 0;
    this.suggest = found;
    const drawn = `${found} ${this.recipients(ms, this.input.value()).map((m) => m.id)}`;
    if (drawn !== this.drawn) { this.drawn = drawn; cx.notify(); }
  }

  // Keeps what is being written as the group's draft.
  keep() {
    if (this.group) keep(this.group, { text: this.input.value(), reply: this.reply, to: [...this.to], files: this.attached });
  }

  // The conversation as it is read here, as a Markdown file kept under data/chat-exports
  // and shown in the viewer, from where it can be opened or revealed.
  export(cx) {
    const said = (this.said ?? []).filter((m) => m.who !== "note"), title = shared("chats.current")?.title ?? "Conversation";
    if (!said.length) return notify({ title: "Nothing to export", body: "This conversation has no messages yet.", level: "warning" });
    const when = (at) => new Date(at).toISOString().slice(0, 16).replace("T", " ");
    const text = [`# ${title}`, "", ...said.flatMap((m) => {
      const own = m.who === "you" && detached(m.body), files = own ? own.paths : m.files ?? [];
      return [`**${m.who === "you" ? `You → ${m.to.map((x) => x.name).join(", ")}` : m.member.name}** · ${when(m.at)} UTC`, "",
        ...(m.quote ? [m.quote.split("\n").map((line) => `> ${line}`).join("\n"), ""] : []),
        own ? own.text : m.body, "", ...(files.length ? [...files.map((file) => `- \`${file}\``), ""] : [])];
    })].join("\n");
    const file = `${appHome()}/data/chat-exports/${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "conversation"}-${new Date().toISOString().slice(0, 10)}.md`;
    cx.spawn(async () => {
      await exec("mkdir", ["-p", `${appHome()}/data/chat-exports`]);
      await writeTextFile(file, text, null);
      const exported = { file, line: null };
      this.view([exported], exported);
    });
  }

  // Looks through the conversation: the field comes up with `words` in it.
  find(words, cx) {
    this.finding = true;
    this.seek.set_value(words);
    this.seek.focus();
    this.sought(cx);
  }

  // What is sought changed: the messages that have it, and to the latest of them.
  sought(cx) {
    const words = this.words();
    this.hits = words ? (this.said ?? []).filter((m) => m.who !== "note" && m.body.toLowerCase().includes(words)).map((m) => m.key) : [];
    this.hit = this.hits.length;
    this.step(-1, cx);
  }

  words() {
    const words = this.seek.value().trim().toLowerCase();
    return this.finding && words.length >= SOUGHT ? words : "";
  }

  // To the message before or after among the ones that have what is sought.
  step(by, cx) {
    const count = this.hits.length, said = this.said ?? [];
    this.hit = count ? (this.hit + by + count) % count : -1;
    const at = said.findIndex((m) => m.key === this.hits[this.hit]);
    if (at >= 0) this.show(said[at].key, said.length - at, cx);
    else cx.notify();
  }

  // Attaches files or folders to what is being written, each once.
  attach(paths, cx) {
    this.attached = [...new Set([...this.attached, ...paths])].slice(0, ATTACHED);
    this.keep();
    this.input.focus();
    cx.notify();
  }

  // The system's picker: files (several), or a folder.
  browse(folder, cx) {
    cx.spawn(async (cx) => {
      const picked = await (folder ? pickFolder({ prompt: "Attach" }) : pickFiles({ prompt: "Attach", multiple: true })).catch(() => null);
      if (picked) this.attach([picked].flat(), cx);
    });
  }

  // The field's text up to the cursor.
  before() {
    return this.input.value().slice(0, this.input.selected_range().start);
  }

  // Puts `before` and `after` in the field, the cursor between them.
  write(before, after) {
    this.input.set_value(before + after);
    this.input.set_selected_range({ start: before.length, end: before.length });
    this.input.focus();
  }

  // The members with how their agents are doing: `status` (none without a running
  // agent), `doing` (what a working one says it is at), `asleep` (stopped, and a
  // message would wake it), `waking` (woken, not up yet). And with what tells them
  // apart where name and color don't: `tag` (what each works on, with its project where
  // those differ and it isn't the name), `badge` (its harness is shown: they differ).
  members() {
    const live = agents(), all = terminals(), now = Date.now(), list = members();
    const several = (of) => new Set(list.map(of)).size > 1, apart = several((m) => m.project), badge = several((m) => m.program.key);
    return list.map((m) => {
      const agent = live.find((a) => a.address === m.terminal);
      if (agent || now - this.waking.get(m.id) > WAKING) this.waking.delete(m.id);
      return { ...m, badge, tag: [m.machine && `on ${m.machine}`, apart && m.project !== m.name && m.project, m.title].filter(Boolean).join(" · "), status: agent?.status ?? null, seq: agent?.seq, doing: all.find((x) => x.address === m.terminal)?.report?.msg,
        asleep: !agent && Boolean(m.resume), waking: this.waking.has(m.id) };
    });
  }

  // The members a message can go to: the ones whose agent runs or can be woken, not the muted.
  heard(ms) {
    return ms.filter((m) => (m.status || m.asleep) && !m.muted);
  }

  // Those members, the one heard from last first.
  speakers(ms) {
    const spoke = (m) => this.g.talk.spoke(m.id);
    return this.heard(ms).sort((a, b) => spoke(b) - spoke(a));
  }

  // Whether the person is reading the feed's end as it grows.
  reading() {
    return shown() === this.group && Boolean(window()?.active) && this.g.following && !this.behind;
  }

  read(cx) {
    if (!shown()) return this.away();
    // With the window out of sight nothing is polled; a conversation not read yet is, so it is there on coming back.
    const g = this.g, ms = this.members(), visible = window()?.visible;
    if (!visible) this.behind = true;
    if (!visible && !g.talk.unread(ms)) return;
    const reading = g.talk.read(ms, Date.now());
    // What a round begun in sight finds may have been said out of sight; after it nothing is behind.
    if (reading) cx.spawn(async (cx) => { const said = await reading; this.caught = visible; if (said || this.behind) cx.notify(); });
    else if (visible && !g.talk.reading) this.caught = true;
    this.look(ms, cx);
    return this.see(ms, cx);
  }

  // Out of the group: coming back is noticed even to the same one, and what is said meanwhile is new.
  away() {
    this.present = false;
    this.behind = true;
  }

  // What is read here, with the feed at its end and the window in front, is read: the
  // unread line stops counting, and a member's finished turn is marked seen the way
  // Herdr marks it when its terminal is looked at (the label `herdr.seen`), so its chat
  // isn't unread any more. Not a muted member's: that one keeps counting. True when the
  // unread line went: the caller redraws, unless it is drawing (a redraw asked for while
  // drawing is refused).
  see(ms, cx) {
    if (!this.reading()) return false;
    const unread = Boolean(this.g.marker?.count);
    if (unread) this.g.marker.count = 0;
    for (const m of ms.filter((m) => m.status === "done" && !m.muted && !this.seeing.has(m.id))) {
      this.seeing.add(m.id);
      cx.spawn(async () => {
        try {
          const turn = JSON.parse((await hc(["get", m.terminal, "--json"])).stdout).turn;
          await hc(["label", m.terminal, `herdr.seen=${turn}`]);
        } finally { this.seeing.delete(m.id); }
      });
    }
    return unread;
  }

  // Keeps the questions of the blocked members as their screens show them now.
  look(ms, cx) {
    const blocked = ms.filter((m) => m.status === "blocked");
    for (const id of this.asked.keys()) if (!blocked.some((m) => m.id === id)) this.asked.delete(id);
    if (!blocked.length || this.looking) return;
    this.looking = true;
    const asked = this.asked;
    cx.spawn(async (cx) => {
      const seen = await Promise.all(blocked.map((m) => ask(m.terminal).catch(() => null)));
      this.looking = false;
      let changed = false;
      blocked.forEach((m, i) => {
        if (!seen[i] || JSON.stringify(seen[i]) === JSON.stringify(asked.get(m.id))) return;
        asked.set(m.id, seen[i]);
        changed = true;
      });
      if (changed) cx.notify();
    });
  }

  // Answers a member's question with `act`, which resolves false when it couldn't.
  answer(m, act, cx) {
    this.answering = m.id;
    cx.notify();
    cx.spawn(async (cx) => {
      const done = await act().then((result) => result !== false, () => false);
      this.answering = null;
      if (!done) notify({ title: `Couldn't answer ${m.name}`, body: "Its question changed. Answer in its terminal.", level: "error" });
      cx.notify();
    });
  }

  // Stops what a working member is doing, as its stop key would.
  stop(m, cx) {
    cx.spawn(async () => {
      const stopped = await hc(["interrupt", m.terminal]).catch((error) => ({ code: 1, stderr: String(error.message ?? error) }));
      if (stopped.code) notify({ title: `Couldn't stop ${m.name}`, body: stopped.stderr.trim(), level: "error" });
    });
  }

  // A member's terminal in a window beside the conversation, which stays: under Herdr's
  // bar for a terminal looked at (the shipped peek mod: who it is, the way to its own
  // tab, close). Asked for again, the window goes.
  visit(m) {
    const open = this.terminals.get(m.terminal);
    this.terminals.delete(m.terminal);
    if (open) return closeOverlay(open);
    this.terminals.set(m.terminal, openOverlay({ kind: "window", key: `terminal ${m.terminal}`, width: 0.55, height: 0.7, layout: { type: "column", children: [
      { type: "block", size: { px: 32 }, content: { mod: "peek", props: { terminal: m.terminal } } },
      { type: "block", content: { terminal: m.terminal } },
    ] } }));
  }

  // Who `text` would go to: the tagged, else the author of the message replied to,
  // else the lit ones, else the one heard from last.
  recipients(ms, text) {
    const live = this.heard(ms);
    // A message sent on goes to the ones lit, never back to its author.
    const author = this.reply?.forward ? [] : live.filter((m) => m.id === this.reply?.member), lit = live.filter((m) => this.to.has(m.id));
    return tagged(live, text) ?? (author.length ? author : lit.length ? lit : this.speakers(ms).slice(0, 1));
  }

  send(cx) {
    const g = this.g, ms = this.members(), raw = this.input.value(), to = this.recipients(ms, raw), body = attaching(untagged(ms, raw), this.attached), reply = this.reply;
    // A message sent on needs no word of the person's own.
    if ((!body && !reply?.forward) || !to.length) return;
    // An agent whose screen holds a menu takes no message before its answer: typed in,
    // it would answer the question. One that waits with no choice to make (for a limit
    // to pass, for anything typed) is written to like any other: that is what it waits for.
    const asking = (m) => m.status === "blocked" && this.asked.get(m.id)?.options.length > 0;
    const refuse = (m) => notify({ title: `${m.name} is waiting for an answer`, body: "Answer its question first (or press Esc on it): it is over the message field.", level: "error" });
    // Nobody can take it: what was written stays in the field.
    if (to.every(asking)) return to.forEach(refuse);
    const talk = g.talk, sent = talk.post(body, reply && `${reply.name}: ${reply.text}`, to, Date.now());
    for (const m of to) {
      if (asking(m)) {
        talk.moved(sent, m.id, "failed");
        refuse(m);
        continue;
      }
            // An agent knows what it said last: an answer to that goes without it, and what it
      // answered is kept here (replies.js). Anything else is sent along, whole: an earlier
      // message, what was picked out of one, another agent's.
      const own = reply?.member === m.id && talk.lastAnswer(m.id) === reply.text;
      const text = ((reply && !own ? quoting(reply.text, reply.member !== m.id && reply.name) : "") + body).trim();
      const failed = (why) => {
        talk.moved(sent, m.id, "failed");
        notify({ title: `${m.name} didn't get the message`, body: why, level: "error" });
      };
      // A stopped agent is woken first, once: the message waits until it is up, on its way all the while.
      const wake = m.asleep && !m.waking;
      if (m.asleep) {
        mail(m, text);
        this.waking.set(m.id, this.waking.get(m.id) ?? Date.now());
        cx.timer.after(WAKING, (cx) => { if (sent.to.get(m.id) === "sending") { failed("Its agent didn't come up. Look at its terminal."); cx.notify(); } });
      }
      if (m.asleep && !wake) continue;
      cx.spawn(async (cx) => {
        // Its screen as it is now: a menu may have come up, or not been read yet. A waiting
        // agent with none (one past its usage limit, say) is typed to all the same: herdr-core
        // refuses to type to a waiting terminal unless told, which is what --force does.
        const waiting = m.status === "blocked" && !wake;
        if (waiting && (await ask(m.terminal).catch(() => null))?.options.length !== 0) {
          talk.moved(sent, m.id, "failed");
          refuse(m);
          return cx.notify();
        }
        const typed = await hc(["send", ...(waiting ? ["--force"] : []), m.terminal, ...(wake ? [m.resume] : ["--", text])]).catch((error) => ({ code: 1, stderr: String(error.message ?? error) }));
        if (typed.code) failed(typed.stderr.trim());
        else if (!wake) talk.moved(sent, m.id, "sent");
        cx.notify();
      });
    }
    this.to = new Set(to.map((m) => m.id));
    this.reply = null;
    this.attached = [];
    g.marker = null; // answering, the person has read what there was
    this.place.toEnd(cx); // what was just sent is at the end
    this.input.set_value("");
    this.keep();
  }

  // Enter takes the tag offered, else sends; with Shift it starts a new line. The field
  // (its submit) and the view's key handler both report the key: the second report of a
  // press does nothing, and neither does a new line the field has just added itself.
  enter(shift, cx) {
    const now = Date.now(), again = now - this.entered < TWICE;
    this.entered = now;
    if (shift) {
      if (!again && !(now - this.changed < TWICE && this.before().endsWith("\n"))) this.input.replace("\n");
      return;
    }
    if (!again && this.suggest.length) this.pick(this.suggest[this.choice]);
    else if (!again) this.send(cx);
    if (!this.input.value().trim()) this.input.set_value(""); // the line the field added for the key
  }

  // Completes the tag being typed.
  pick(handle) {
    const before = this.before();
    this.picked = Date.now();
    this.write(completed(before, handle), this.input.value().slice(before.length));
  }

  // The person moved the feed. Near its start earlier messages are added; at its end what is there is read.
  moved(cx) {
    this.place.moved(cx, (cx) => {
      if (this.more && this.place.atStart()) return this.earlier(cx);
      if (this.see(this.members(), cx) || this.g.following !== this.followed) cx.notify();
    });
  }

  // A page of earlier messages, over what is seen, which stays where it is.
  earlier(cx) {
    this.place.growing();
    this.g.pages += 1;
    this.place.hold(cx);
    cx.notify();
  }

  // Opens a file of the feed in the viewer (the chat-file mod), which goes through
  // `files`, all the feed shows: each with whose message it came with.
  view(files, f) {
    setShared("chats.file", { files: files.map(({ file, line, note, by, color }) => ({ file, line, note, by, color })), at: files.indexOf(f) });
    openOverlay({ mod: "chat-file", kind: "window", key: "chat-file", width: 0.62, height: 0.86 });
  }

  // Brings a message of the feed to the top and lights it for a moment. `back`: how far from the end it is.
  show(key, back, cx) {
    this.g.pages = Math.max(this.g.pages, Math.ceil(back / PAGE));
    this.lit = key;
    cx.timer.after(FLASH, (cx) => { if (this.lit === key) { this.lit = null; cx.notify(); } });
    this.place.hold(cx, key);
    cx.notify();
  }

  // To the last message of a member, when it has said anything that is shown.
  last(m, cx) {
    const said = this.said ?? [];
    for (let i = said.length - 1; m && i >= 0; i--) {
      if (said[i].who === "agent" && said[i].member.id === m.id) return this.show(said[i].key, said.length - i, cx);
    }
  }

  // To the message a reply quotes: the latest one of its author before the reply that has the quote's first line.
  origin(reply, quote, cx) {
    const said = this.said, line = quote.text.split("\n").find((part) => part.trim()) ?? "";
    for (let i = said.findIndex((m) => m.key === reply.key) - 1; i >= 0; i--) {
      if (said[i].who === "agent" && said[i].member.id === quote.author?.id && said[i].body.includes(line)) return this.show(said[i].key, said.length - i, cx);
    }
  }

  // Sets the reply to the last message an agent said, as a click on its Reply would.
  answerLast(cx) {
    const last = [...(this.said ?? [])].reverse().find((m) => m.who === "agent");
    if (!last) return;
    this.reply = { member: last.member.id, name: last.member.name, text: last.body };
    this.keep();
    this.input.focus();
    cx.notify();
  }

  // The jump button: to the first unread message, and from there (or with nothing unread) to the end.
  down(cx) {
    const marker = this.g.marker;
    if (marker?.count && !marker.shown) {
      marker.shown = true;
      this.place.hold(cx, LINE);
    } else this.place.toEnd(cx);
    cx.notify();
  }

  // Tells what arrived since the last look from what was there. What comes while the
  // person isn't reading the feed's end is unread: the line stands before the first of
  // it. True when the line was just put there with the feed at its end, which then
  // goes to the line instead of on to the end.
  news(ms, said) {
    const g = this.g, heard = said.filter((m) => m.who === "agent");
    if (!g.known) {
      if (g.talk.unread(ms)) return false;
      g.since = Date.now();
      // Each member's last word is read whole.
      for (const key of new Map(heard.map((m) => [m.member.id, m.key])).values()) g.whole.add(key);
    }
    const fresh = g.known ? heard.filter((m) => !g.known.has(m.key) && m.at > g.since) : [];
    g.known = new Set(heard.map((m) => m.key));
    for (const m of fresh) g.whole.add(m.key);
    const unread = fresh.length > 0 && !this.reading(), starts = unread && !g.marker?.count;
    if (starts) g.marker = { key: fresh[0].key, count: 0, shown: g.following };
    if (unread) g.marker.count += fresh.length;
    if (this.caught) this.behind = this.caught = false;
    return starts && g.following;
  }

  // The messages on screen, oldest first, with a line between days and one before the
  // unread, then what the blocked members ask. Muted members' are left out and counted instead.
  feed(ms, t, cx) {
    const g = this.g, place = this.place;
    const muted = new Map(ms.filter((m) => m.muted).map((m) => [m.id, m.muted])), hidden = (member) => muted.has(member.id);
    const all = g.talk.timeline(ms), said = this.said = all.filter((m) => !(m.who === "you" ? m.to.every(hidden) : hidden(m.member)));
    this.unread = Object.fromEntries([...muted].map(([id, since]) => [id, all.filter((m) => m.who === "agent" && m.member.id === id && m.at > since).length]));
    const aim = this.news(ms, said);
    // The unread line is on screen, however far back.
    const marked = g.marker ? said.findIndex((m) => m.key === g.marker.key) : -1;
    if (marked >= 0) g.pages = Math.max(g.pages, Math.ceil((said.length - marked) / PAGE));
    const messages = said.slice(-PAGE * g.pages), now = Date.now();
    const items = [], at = place.at = new Map(), shown = [], sought = this.words();
    // The files a message comes with, drawn under it; they join the ones the viewer goes through.
    const attached = (m, member) => {
      const files = this.files.of(m, member?.folder, now).map((f) => ({ ...f, by: m.who === "you" ? "you" : member.name, color: m.who === "you" ? null : member.color }));
      shown.push(...files.filter(previewed));
      return files.length ? attachments(files, m.key, t, this.unfolded.has(m.key), {
        open: (f) => this.view(shown, f),
        system: (f) => exec(...opener(f.file)).catch(() => {}),
        // Here, there, where it is, and its path.
        menu: (f) => {
          const items = [
            previewed(f) && { label: "Preview here", icon: "file-text", steps: [["put", "chats.file", { files: [{ file: f.file, line: f.line, note: f.note, by: f.by, color: f.color }], at: 0 }], ["open", { mod: "chat-file", kind: "window", key: "chat-file", width: 0.62, height: 0.86 }]] },
            { label: f.dir ? "Open the folder" : "Open in its own program", icon: "monitor", steps: [["exec", ...opener(f.file)]] },
            mac() && { label: "Reveal in Finder", icon: "folder", steps: [["exec", "open", ["-R", f.file]]] },
            { label: "Copy path", icon: "files", steps: [["copy", f.file]] },
          ].filter(Boolean);
          openOverlay({ mod: "chat-menu", kind: "popup", width: 230, height: 10 + items.length * 31, props: { items } });
        },
        more: (cx) => { if (!this.unfolded.delete(m.key)) this.unfolded.add(m.key); cx.notify(); },
      }) : null;
    };
    this.more = said.length > messages.length;
    if (this.more) items.push(h_flex().justify_center().mt(10).child(textButton("group-earlier", "Show earlier", t, (cx) => this.earlier(cx))));
    messages.forEach((m, i) => {
      const before = messages[i - 1], day = !before || dayOf(before.at) !== dayOf(m.at), line = m.key === g.marker?.key;
      // A run: one sender's messages in a row, the person's to the same members, with no long silence in it.
      const first = day || line || before.who !== m.who || m.at - before.at > RUN
        || (m.who === "agent" ? before.member.id !== m.member.id : `${before.to.map((x) => x.id)}` !== `${m.to.map((x) => x.id)}`);
      if (day) items.push(daySeparator(m.at, now, t));
      if (m.who === "note") return items.push(moved(m, t));
      if (line) {
        at.set(LINE, items.length);
        items.push(unreadLine(g.marker.count, t));
      }
      at.set(m.key, items.length);
      const quote = m.who === "you" && m.quote && quoted(ms, m.quote, m.to[0]);
      // What the person attached is drawn as files, not as the paths that were sent.
      const own = m.who === "you" && detached(m.body);
      items.push(m.who === "you" ? mine({ ...m, body: own.text }, t, first, quote, (_e, cx) => this.origin(m, quote, cx), () => this.visit(m.to[0]),
        attached({ key: m.key, who: "you", body: own.text, files: own.paths }, m.to[0]), sought,
        // One that didn't get through goes back into the field, with its files and who it was for.
        m.state === "failed" && ((_e, cx) => {
          this.write(own.text, "");
          this.attached = own.paths;
          this.to = new Set(m.to.map((x) => x.id));
          g.talk.drop(m.key);
          this.keep();
          cx.notify();
        }))
        : answer(m, t, { first, whole: g.whole.has(m.key), lit: this.lit === m.key, copied: this.copied === m.key, files: attached(m, m.member), sought }, {
          // The answer quotes what of the message is selected, else all of it.
          reply: (cx) => {
            const part = this.selected?.key === m.key && !(Date.now() - this.selected.gone > SELECTED) ? this.selected.text : m.body;
            this.reply = { member: m.member.id, name: m.member.name, text: part };
            this.keep();
            this.input.focus();
            cx.notify();
          },
          visit: () => this.visit(m.member),
          // To the other members, quoted: the one to write to can then be picked.
          forward: ms.length > 1 && ((cx) => {
            this.reply = { member: m.member.id, name: m.member.name, text: m.body, forward: true };
            this.to = new Set(this.heard(ms).filter((x) => x.id !== m.member.id).slice(0, 1).map((x) => x.id));
            this.keep();
            this.input.focus();
            cx.notify();
          }),
          copy: (cx) => {
            cx.write_to_clipboard(m.body);
            this.copied = m.key;
            cx.timer.after(FLASH, (cx) => { if (this.copied === m.key) { this.copied = null; cx.notify(); } });
            cx.notify();
          },
          // Cut short, its start is brought into view: its end, where the click was, is gone.
          fold: (cx) => {
            if (!g.whole.delete(m.key)) g.whole.add(m.key);
            else place.hold(cx, m.key);
            cx.notify();
          },
          // A click on Reply clears the selection first: it still counts for a moment.
          select: (selection) => {
            if (selection) this.selected = { key: m.key, text: selection.text };
            else if (this.selected?.key === m.key) this.selected.gone ??= Date.now();
          },
        }));
    });
    // An agent's names are looked for among the files it wrote or read, too.
    // What the sidebar found this chat by is looked for once there is something to look through.
    const found = shared(FIND);
    if (found && this.group === `chat ${found.chat}` && g.known) {
      setShared(FIND, null);
      cx.timer.after(1, (cx) => this.find(found.words, cx));
    }
    this.touched = (folder) => [...new Set(all.filter((m) => m.who === "agent" && m.member.folder === folder).flatMap((m) => [...m.files, ...m.seen]))];
    this.files.look(cx, this.touched);
    // A question is asked now, whatever was said before it: last, and shown of a muted member too.
    const blocked = ms.filter((m) => m.status === "blocked");
    for (const m of blocked) {
      at.set(`ask-${m.id}`, items.length);
      items.push(question(m, this.asked.get(m.id) ?? UNREAD_SCREEN, t, this.answering === m.id, {
        choose: (label, cx) => this.answer(m, () => choose(m.terminal, label), cx),
        press: (key, cx) => this.answer(m, () => press(m.terminal, key), cx),
        peek: () => this.visit(m),
      }));
    }
    if (!items.length) items.push(div().m_auto().text_size(12.5).text_color(t.muted).child(EMPTY[g.talk.state] ?? (g.talk.unread(ms) ? "Reading the conversation…" : "Nothing said yet. Write to the group below.")));
    items.push(div().h(14).flex_none()); // the end, to scroll to
    place.end = items.length - 1;
    // Where the person left the feed, as a child the height of what is seen: revealing it puts the feed back there.
    items.push(g.following ? div() : div().absolute().top(g.kept).left(0).w(1).h(place.seen()));
    const end = `${messages.length ? messages[messages.length - 1].key : ""} ${blocked.map((m) => m.id)}`;
    if (aim) place.hold(cx, LINE);
    else if (end !== this.end && g.following) place.hold(cx);
    this.end = end;
    this.followed = g.following;
    return v_flex().relative().flex_1().min_h(0)
      .child(v_flex().id("group-feed").relative().flex_1().min_h(0).px(14).overflow_y_scrollbar().track_scroll(place.scroll)
        .on_scroll_wheel((_e, cx) => this.moved(cx))
        // The scrollbar, dragged or clicked.
        .on_window_mouse_up("left", (e, cx) => {
          const at = e.local_position, box = e.bounds;
          if (at && box && at.x >= box.width - SCROLLBAR && at.x <= box.width && at.y >= 0 && at.y <= box.height) this.moved(cx);
        })
        .children(items))
      .when(this.finding, (el) => el.child(finder(Input.new(this.seek), this.hit, this.hits.length, Boolean(sought), t, {
        step: (by, cx) => this.step(by, cx),
        close: (cx) => { this.finding = false; this.hits = []; this.input.focus(); cx.notify(); },
      })))
      .when(!g.following, (el) => el.child(jump(g.marker?.count ?? 0, t, (_e, cx) => this.down(cx))));
  }

  // Who is waiting for an answer (a click shows the question), then who is at work.
  status(ms, t) {
    const working = ms.filter((m) => m.status === "working" && !m.muted), waking = ms.filter((m) => m.waking);
    return [
      ...ms.filter((m) => m.status === "blocked").map((m) => attention(m, this.asked.get(m.id), t, (_e, cx) => this.show(`ask-${m.id}`, 0, cx))),
      activity(working, waking, t, (cx) => this.stop(working[0], cx)),
    ];
  }

  // The field with, over it, the message being answered, the tags offered and who the message goes to.
  composer(ms, t, cx) {
    const to = this.recipients(ms, this.input.value()), offered = this.suggest.length;
    // A click writes to that member alone; with Cmd it joins or leaves the ones written to.
    const pick = (m) => (e, cx) => {
      const next = new Set(e.modifiers.platform ? to.map((x) => x.id) : []);
      if (!next.delete(m.id) || !next.size) next.add(m.id);
      this.to = next;
      this.reply = null;
      this.keep();
      this.input.focus();
      cx.notify();
    };
    const drop = (cx) => { this.reply = null; this.keep(); cx.notify(); };
    const pending = this.attached.length ? this.files.of({ key: `attaching ${this.attached.join("\n")}`, who: "you", body: "", files: this.attached }, "/", Date.now()) : [];
    this.files.look(cx, this.touched);
    return v_flex().id("group-composer").flex_none().px(10).pb(10).gap(8)
      // Enter takes the tag offered or sends, Shift-Enter starts a new line; the arrows and
      // Tab choose among the tags; Escape puts the tags away, then drops the reply.
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.enter(e.modifiers.shift, cx);
        else if (offered && (e.key === "down" || e.key === "up")) this.choice = (this.choice + (e.key === "down" ? 1 : offered - 1)) % offered;
        else if (offered && e.key === "tab") this.pick(this.suggest[this.choice]);
        else if (offered && e.key === "escape") this.suggest = [];
        else if (e.key === "escape" && this.reply) drop(cx);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      // Files and folders dropped on the field are attached.
      .on_drop((e, cx) => this.attach(e.paths, cx))
      .when(Boolean(this.reply), (el) => el.child(replying({ author: ms.find((m) => m.id === this.reply.member), text: this.reply.text }, t, drop, this.reply.forward)))
      .when(offered > 0, (el) => el.child(h_flex().gap(6).items_center().text_size(12).text_color(t.dim)
        .children(this.suggest.map((handle, i) => tagChoice(handle, ms.find((m) => m.handle === handle), i === this.choice, t, (_e, cx) => { this.pick(handle); cx.notify(); })))
        .child("↑ ↓ · Enter")))
      // Who it goes to: with one member there is nothing to choose.
      .when(ms.length > 1, (el) => el.child(h_flex().gap(6).items_center().flex_wrap()
        .child(div().text_size(12).text_color(t.dim).child("To"))
        .children(this.heard(ms).map((m) => recipient(m, to.includes(m), t, pick(m))))
        .child(div().flex_1())
        .children(ms.filter((m) => m.muted).map((m) => mutedMember(m, this.unread[m.id] ?? 0, t, () => unmute(m.id))))))
      // What is attached, as it will be drawn in the message; each can be taken off.
      .when(pending.length > 0, (el) => el.child(attachedNow(pending, t, (f, cx) => { this.attached = this.attached.filter((path) => path !== f.path); this.keep(); cx.notify(); })))
      .child(h_flex().gap(4).items_end()
        .child(h_flex().pb(6).gap(2)
          .child(iconButton("attach-files", "plus", "Attach files", t, (cx) => this.browse(false, cx)))
          .child(iconButton("attach-folder", "folder-plus", "Attach a folder", t, (cx) => this.browse(true, cx)))
          .child(iconButton("find", "search", "Find in the conversation (Cmd-F)", t, (cx) => this.find(this.seek.value(), cx))))
        .child(Textarea.new(this.input).flex_1().px(10).py(8).rounded(9).border_1().border_color(t.input).bg(t.surface).text_size(13.5).text_color(t.foreground)));
  }

  // Away from the group its last picture stays as it was, so the feed is where it was
  // left on coming back: at its end, or where the person had scrolled to.
  render(cx) {
    const group = shown();
    if (group && group !== this.group) this.open(group, cx);
    if (group) {
      this.read(cx);
      this.pictured = this.members();
      if (!this.present) this.place.hold(cx); // back in the group: at the end, or where it was left
      this.present = true;
    } else this.away();
    if (!this.pictured) return div();
    const t = theme(), ms = this.pictured;
    const picture = this.picture(ms, t, cx);
    if (group) countUnread(this.unread);
    return picture;
  }

  // The group's name and how its members are doing are in the bar over the work area (the chat-header mod).
  picture(ms, t, cx) {
    return v_flex().id("group").size_full().min_h(0).rounded(10).border_1().border_color(t.border).bg(t.background).overflow_hidden().text_color(t.foreground)
      .child(this.feed(ms, t, cx))
      .children(this.status(ms, t))
      .child(this.composer(ms, t, cx));
  }
}
