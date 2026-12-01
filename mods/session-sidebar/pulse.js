// How long a working agent has given no sign: the time since it last reported what it
// is at, as herdr-core's events tell (events.js). An agent in a long step is quiet too:
// this says how long, not why.

const QUIET = 5 * 60000; // ms without a sign before it is said

export class Pulse {
  constructor() {
    this.heard = new Map(); // a working agent's terminal -> when it last gave a sign
  }

  // An agent reported: it is heard from now.
  hear(terminal, at) {
    this.heard.set(terminal, at ?? Date.now());
  }

  // The minutes `c`'s agent has been quiet, once that is long; else 0. One first seen
  // at work is heard from then.
  quiet(c, now) {
    if (c.status !== "working") {
      this.heard.delete(c.terminal);
      return 0;
    }
    if (!this.heard.has(c.terminal)) this.heard.set(c.terminal, now);
    const since = now - this.heard.get(c.terminal);
    return since > QUIET ? Math.floor(since / 60000) : 0;
  }
}
