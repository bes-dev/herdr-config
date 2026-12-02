// What the person's messages answered, where the message itself doesn't say. A reply to
// an agent's last message is sent without a quote: the agent knows what it just said.
// So the log, where a sent message is read back from, has no trace of it, and it is
// kept here: by the recipient and the time the log gives the message, for every
// conversation at once, so the reply shows what it answers wherever that agent's
// messages are read: in a group, in its project's chat, in its own. Kept across
// restarts; a log without times (elmee) gives none to keep it by.

const KEPT = 2000; // replies remembered, the latest
const KEY = "replies";

export class Replies {
  constructor() {
    try { this.known = new Map(JSON.parse(localStorage.getItem(KEY)) ?? []); } catch { this.known = new Map(); }
  }

  // What the message `chat` got at `at` answered, if it is remembered.
  of(chat, at) {
    return this.known.get(`${chat} ${at}`);
  }

  remember(chat, at, quote) {
    if (this.known.get(`${chat} ${at}`) === quote) return;
    this.known.set(`${chat} ${at}`, quote);
    localStorage.setItem(KEY, JSON.stringify([...this.known].slice(-KEPT)));
  }
}
