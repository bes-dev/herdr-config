// An agent on another machine keeps its session log there; it is read here from a copy
// that tools/mirror brings up to date (what the log grew by, in one round to that
// machine). Everything that reads a log reads the copy and knows nothing of this.

import { exec, appHome } from "herdr";

const EVERY = 3000; // ms between rounds for a working agent's log

// Where the copy of `source` on machine `on` is kept here.
export const copyOf = (on, source) => `${appHome()}/data/remote-logs/${on}/${source.replace(/[^\w.-]+/g, "_")}`;

// Throws away the copies nothing was added to for a month: their sessions are over.
export const prune = () => exec("find", [`${appHome()}/data/remote-logs`, "-type", "f", "-mtime", "+30", "-delete"]).catch(() => {});

// Brings that copy up to date.
export const sync = (on, source) => exec(`${appHome()}/tools/mirror`, [on, source, copyOf(on, source)], { timeout: 60000 });

export class Mirror {
  constructor() {
    this.synced = new Map(); // a copy -> when it was last brought up to date
    this.busy = false;
  }

  // Follows the logs of the agents on other machines that are at work: a log grows only then.
  refresh(cx, chats, now) {
    const due = chats.map((c) => c.agent && c.status === "working" && c.sessions[c.sessions.length - 1])
      .filter((session) => session?.on && now - (this.synced.get(session.log) ?? 0) > EVERY);
    if (this.busy || !due.length) return;
    this.busy = true;
    cx.spawn(async () => {
      await Promise.all(due.map((session) => sync(session.on, session.source).catch(() => {}).then(() => this.synced.set(session.log, Date.now()))));
      this.busy = false;
    });
  }
}
