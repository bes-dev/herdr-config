// A group's conversation: its members' transcripts put together in the order things
// were said, with what was sent from here shown until each recipient's log has it.
// Members are { id, name, color, tag, badge, sessions: [{ log, harness }], status, seq } (sessions: the
// logs of the harnesses the agent has lived in, oldest first; seq: changes with its state).

import { Transcript } from "./transcript.js";
import { unquoted } from "./address.js";

const SETTLE = 8000; // ms a log is watched after its agent changes state or is written to
const SAME = 20000; // ms within which one text in several logs is one message to several agents
const NEAR = 20; // how many messages back such a twin is looked for
const EARLY = 5000; // ms a log's clock may be behind ours when a sent message is looked for in it
const PENDING = 50; // sent messages kept waiting for their logs
const PROGRESS = ["failed", "sending", "sent"]; // a sent message is as far as its slowest recipient

const TOLD = 2000; // characters a message is told apart by: a long one is cut short in its log's copy
const plain = (text) => text.replace(/\s+/g, " ").trim().slice(0, TOLD);
const byTime = (a, b) => a.at - b.at;

export class Conversation {
  // `replies`: what sent messages answered, kept where their logs don't say (replies.js).
  constructor(replies) {
    this.replies = replies;
    this.logs = new Map(); // chat -> { files: Map(log -> { transcript, serial }), seq, until }: until when its log is read regardless
    this.opened = 0; // transcripts opened so far: the next one's serial, part of its messages' keys
    this.pending = []; // { n, body, quote, at, to: Map(chat -> "sending" | "sent" | "failed") }
    this.claimed = new Set(); // keys of the log messages that confirmed a pending one
    this.changes = 0; // grows with every post and every step of one
  }

  // The logs that may have grown: unread ones, a working agent's, and for a while one
  // whose agent changed state. Only the log of the session an agent is in grows.
  // Forgets the logs of chats that left the group.
  due(members, now) {
    for (const id of this.logs.keys()) if (!members.some((m) => m.id === id)) this.logs.delete(id);
    return members.flatMap((m) => {
      if (!this.logs.has(m.id)) this.logs.set(m.id, { files: new Map() });
      const known = this.logs.get(m.id);
      if (m.seq !== known.seq) { known.seq = m.seq; known.until = now + SETTLE; }
      return m.sessions.map(({ log }, i) => {
        if (!known.files.has(log)) known.files.set(log, { transcript: new Transcript(log), serial: this.opened++ });
        const { transcript } = known.files.get(log), current = i === m.sessions.length - 1;
        return (transcript.at == null || (current && (m.status === "working" || now < known.until))) && transcript;
      }).filter(Boolean);
    });
  }

  // A member's transcripts, oldest session first: [{ transcript, serial, harness }].
  of(m) {
    const files = this.logs.get(m.id)?.files;
    return m.sessions.map(({ log, harness }) => ({ ...files?.get(log), harness })).filter((session) => session.transcript);
  }

  // Everything said in a chat's sessions, oldest first.
  spoken(chat) {
    return [...this.logs.get(chat)?.files.values() ?? []].flatMap(({ transcript }) => transcript.messages);
  }

  // Why nothing can be read: "building" while tools/relay is being built, "broken" when it can't be.
  get state() {
    const states = [...this.logs.values()].flatMap(({ files }) => [...files.values()].map(({ transcript }) => transcript.state));
    return states.find((state) => state === "broken") ?? states.find(Boolean) ?? null;
  }

  // Reads the due logs, one round at a time. Resolves with whether anything was said;
  // null when there is nothing to read or a round is under way.
  read(members, now) {
    const due = this.reading ? [] : this.due(members, now);
    if (!due.length) return null;
    this.reading = true;
    return Promise.all(due.map((transcript) => transcript.read().catch(() => false)))
      .then((changed) => { this.reading = false; return changed.some(Boolean); });
  }

  // Whether a member's log is still to be read for the first time.
  unread(members) {
    return members.some((m) => m.sessions.some(({ log }) => this.logs.get(m.id)?.files.get(log)?.transcript.at == null));
  }

  // A message sent from here to `to`, shown at once.
  post(body, quote, to, now) {
    const sent = { n: this.changes++, body, quote, at: now, to: new Map(to.map((m) => [m.id, "sending"])) };
    this.pending.push(sent);
    for (const m of to) if (this.logs.has(m.id)) this.logs.get(m.id).until = now + SETTLE;
    return sent;
  }

  // Takes back a message that waits for its logs (its timeline key): it was written again.
  drop(key) {
    this.pending = this.pending.filter((sent) => `sent-${sent.n}` !== key);
    this.changes++;
  }

  // How far `sent` got with one recipient; its log may have it already.
  moved(sent, chat, state) {
    if (sent.to.has(chat)) sent.to.set(chat, state);
    this.changes++;
  }

  // When something was last said in the member's chat.
  spoke(chat) {
    const messages = this.spoken(chat);
    return messages.length ? messages[messages.length - 1].at : 0;
  }

  // The last thing the member's agent said.
  lastAnswer(chat) {
    const messages = this.spoken(chat);
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].who === "agent") return messages[i].text;
  }

  // A pending message is delivered to a recipient once that one's log has its text,
  // each log message confirming one pending message.
  confirm(members, said) {
    for (const sent of this.pending) {
      for (const id of sent.to.keys()) if (!members.some((m) => m.id === id)) sent.to.delete(id);
      for (const m of said) {
        if (m.who !== "you" || !sent.to.has(m.member.id) || m.at < sent.at - EARLY || this.claimed.has(m.key) || m.flat !== plain(sent.body)) continue;
        this.claimed.add(m.key);
        sent.to.delete(m.member.id);
        // Sent without its quote (an answer to the agent's last word): what it answered is kept.
        if (sent.quote && !m.quote && m.stamped) this.replies.remember(m.member.id, m.at, sent.quote);
      }
    }
    this.pending = this.pending.filter((sent) => sent.to.size).slice(-PENDING);
    const keys = new Set(said.map((m) => m.key));
    for (const key of this.claimed) if (!keys.has(key)) this.claimed.delete(key);
  }

  // Everything said, oldest first: { key, who: "agent", member, body, at, steps, files, seen, delta },
  // { key, who: "you", to: [members], body, quote, at, state } (state: how far a pending
  // one got; none once it is in the logs) and, where an agent's next session begins,
  // { key, who: "note", member, harness, at }. Put together again only when something changed.
  timeline(members) {
    const stamp = `${this.changes} ${members.map((m) => `${m.id} ${m.name} ${m.color} ${m.tag} ${m.badge} ${this.of(m).map(({ transcript }) => transcript.version)}`)}`;
    if (stamp === this.stamp) return this.said;
    this.stamp = stamp;
    const said = members.flatMap((member) => this.of(member).flatMap(({ transcript, serial, harness }, i) => [
      ...(i && transcript.messages.length ? [{ key: `note-${member.id}-${serial}`, who: "note", member, harness, at: transcript.messages[0].at - 1 }] : []),
      ...transcript.messages.map((m) => ({ key: `${member.id}-${serial}-${m.n}`, who: m.who, member, at: m.at, stamped: m.stamped, steps: m.steps, files: m.files, seen: m.seen, delta: m.delta, ...(m.who === "you" ? unquoted(m.text) : { body: m.text }) })),
    ])).sort(byTime);
    for (const m of said) if (m.who === "you") m.flat = plain(m.body); // what it is told apart by, worked out once
    this.confirm(members, said);
    for (const m of said) if (m.who === "you" && !m.quote) m.quote = this.replies.of(m.member.id, m.at);
    const out = [];
    for (const { member, ...m } of said) {
      // What the person sent to several agents is one message.
      let twin = null;
      for (let i = out.length - 1; m.who === "you" && !twin && i >= 0 && i >= out.length - NEAR; i--) {
        const o = out[i];
        if (o.who === "you" && o.flat === m.flat && Math.abs(o.at - m.at) < SAME && !o.to.includes(member)) twin = o;
      }
      if (twin) twin.to.push(member);
      else out.push(m.who === "you" ? { ...m, to: [member] } : { ...m, member });
    }
    for (const sent of this.pending) {
      const to = members.filter((m) => sent.to.has(m.id));
      out.push({ key: `sent-${sent.n}`, who: "you", to, body: sent.body, quote: sent.quote, at: sent.at, state: PROGRESS.find((state) => to.some((m) => sent.to.get(m.id) === state)) });
    }
    return (this.said = out.sort(byTime));
  }
}
