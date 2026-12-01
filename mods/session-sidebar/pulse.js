// How long a working agent has given no sign: the time since it last reported what it
// is at (`status_ms` of its terminal, which a mod is only told when the state changes,
// so it is asked for). An agent in a long step is quiet too: this says how long, not why.

import { hc } from "herdr";

const EVERY = 30000; // ms between rounds of asking
const QUIET = 5 * 60000; // ms without a sign before it is said

export class Pulse {
  constructor() {
    this.heard = new Map(); // a working agent's terminal -> when it last reported
    this.asked = 0;
    this.busy = false;
  }

  // Asks the working agents among `chats` when they last reported; `cx.notify()` when told.
  refresh(cx, chats, now) {
    const working = chats.filter((c) => c.agent && c.status === "working").map((c) => c.terminal);
    for (const terminal of this.heard.keys()) if (!working.includes(terminal)) this.heard.delete(terminal);
    if (this.busy || !working.length || now - this.asked < EVERY) return;
    this.busy = true;
    this.asked = now;
    cx.spawn(async (cx) => {
      for (const terminal of working) {
        const got = await hc(["get", terminal, "--json"]).catch(() => null);
        if (got && !got.code) this.heard.set(terminal, JSON.parse(got.stdout).status_ms ?? now);
      }
      this.busy = false;
      cx.notify();
    });
  }

  // The minutes `c`'s agent has been quiet, once that is long; else 0.
  quiet(c, now) {
    const since = now - (this.heard.get(c.terminal) ?? now);
    return c.status === "working" && since > QUIET ? Math.floor(since / 60000) : 0;
  }
}
