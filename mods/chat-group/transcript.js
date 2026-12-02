// One session log as messages: what the person said and everything the agent said,
// each with the number of tool calls made before it, the files those wrote and the ones they read. The log is read by tools/relay,
// which knows each harness's lines. Messages are only ever added, and a message's `n`
// is never given to another. Reads only what the log has grown by since the last
// read, and keeps only the latest messages, so a long session costs no more than a short one.

import { exec, appHome } from "herdr";

const KEEP = 400; // messages kept of one log
const BUILDING = 75; // tools/run: relay is being built; any other failure of it: it can't be

export class Transcript {
  constructor(file) {
    this.file = file;
    this.count = 0; // messages read so far: the next one's `n`
    this.version = 0; // grows with every change of the messages
    this.state = null; // "building" or "broken" while relay can't be run
    this.reset();
  }

  reset() {
    this.messages = []; // { n, who, text, at, steps, files, seen, delta } (delta: a written file's path -> [lines put in, lines taken out])
    this.steps = 0; // tool calls since the last message
    this.files = []; // the files they wrote
    this.seen = []; // the files they read
    this.delta = []; // [path, lines put in, lines taken out] of each write
    this.at = null; // how far the log has been read, in bytes
    this.version++;
  }

  // True when the messages changed.
  async read() {
    const done = await exec(`${appHome()}/tools/run`, ["relay", "read", this.file, ...(this.at == null ? [] : ["--from", String(this.at)])]);
    // relay itself fails (2) on a log that isn't there (yet).
    this.state = done.code === BUILDING ? "building" : done.code && done.code !== 2 ? "broken" : null;
    if (done.code) return false;
    const said = done.stdout.trim().split("\n").map((line) => JSON.parse(line)), read = said.pop();
    if (this.at != null && read.size < this.at) { // a new file in its place: read from its start next time
      this.reset();
      return true;
    }
    // A log without times (elmee): what was there is as old as the file, what comes is new.
    const now = this.at == null ? read.mtime : Date.now(), before = this.version;
    this.at = read.size;
    for (const m of said) this.add(m, now);
    this.steps += read.steps;
    this.files.push(...read.files);
    this.seen.push(...read.seen);
    this.delta.push(...read.delta);
    return before !== this.version;
  }

  add(said, now) {
    const text = said.cut ? `${said.text}\n\n… the rest is in its chat` : said.text;
    const mine = said.who === "agent";
    // `stamped`: the log gives its time, the same at every read.
    this.messages.push({ n: this.count++, who: said.who, text, at: said.at ?? now, stamped: said.at != null, steps: mine ? said.steps + this.steps : 0,
      files: mine ? [...new Set([...this.files, ...said.files])] : [], seen: mine ? [...new Set([...this.seen, ...said.seen])] : [],
      delta: [...this.delta, ...said.delta].reduce((all, [path, put, taken]) => ({ ...all, [path]: [(all[path]?.[0] ?? 0) + put, (all[path]?.[1] ?? 0) + taken] }), {}) });
    if (this.messages.length > KEEP) this.messages.shift();
    this.steps = 0;
    this.files = [];
    this.seen = [];
    this.delta = [];
    this.version++;
  }
}
