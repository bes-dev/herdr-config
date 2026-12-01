// The files a message comes with: the ones its agent wrote before saying it (from the
// tool calls in its log), the ones the person attached, and the ones its text names. tools/relay finds them: it knows a
// path given in full, from the member's folder or its repository's root, beside a file
// the agent wrote or read, or by its end alone ("main.js"), and counts only what is a
// file. A file that was written and is gone since stays, marked so.

import { exec, appHome } from "herdr";

const STALE = 20000; // ms after which the files of a message on screen are looked for again
const BATCH = 12; // messages asked about at once
const TEXT = 8000; // characters of a message looked through
const TOUCHED = 200; // files an agent wrote or read that are told to relay, the latest

export class Files {
  constructor() {
    this.known = new Map(); // a message's key -> { files, at }
    this.wanted = new Map(); // a member's folder -> the messages to look at
    this.busy = false;
  }

  // The files of message `m` ({ key, who, body, files }: `files` the ones written or
  // attached), said from `folder`, those first, each once:
  // { path (as it was named), file, name, in (the folder it is in, by name), size, line, note ("edited" for one an agent wrote),
  // change ([lines put in, lines taken out] by that), dir (a folder), gone }.
  // None until they are looked for; looked for again once that is old.
  of(m, folder, now) {
    if (!folder) return [];
    const found = this.known.get(m.key);
    if (!found || now - found.at > STALE) this.wanted.set(folder, (this.wanted.get(folder) ?? new Map()).set(m.key, m));
    return found?.files ?? [];
  }

  // Looks for the files of the messages asked about, and draws again when that told
  // something new or more was asked for meanwhile. `touched(folder)`: the files the agent there wrote or read.
  look(cx, touched) {
    if (this.busy || !this.wanted.size) return;
    this.busy = true;
    const wanted = [...this.wanted].map(([folder, messages]) => [folder, [...messages.values()].slice(-BATCH)]);
    this.wanted = new Map();
    cx.spawn(async (cx) => {
      let news = false;
      for (const [folder, messages] of wanted) {
        const known = touched(folder).slice(-TOUCHED).flatMap((file) => ["--touched", file]);
        const asked = messages.map((m) => JSON.stringify({ text: m.body.slice(0, TEXT), files: m.files ?? [] }));
        const done = await exec(`${appHome()}/tools/run`, ["relay", "attach", "--cwd", folder, ...known, ...asked]).catch(() => ({ code: 1 }));
        if (done.code) continue; // relay is being built: asked again at the next look
        const now = Date.now();
        done.stdout.trim().split("\n").forEach((line, i) => {
          const m = messages[i], wrote = new Set(m.files ?? []);
          const files = JSON.parse(line).map(({ path, file, line, size, dir }) => {
            const parts = (file ?? path).replace(/\/+$/, "").split("/");
            return { path, file: file ?? path, name: parts[parts.length - 1], in: parts[parts.length - 2] ?? "", size, line: line ?? null,
              note: m.who === "agent" && wrote.has(path) ? "edited" : null, change: m.delta?.[path] ?? null, dir: Boolean(dir), gone: !file };
          });
          news ||= JSON.stringify(files) !== JSON.stringify(this.known.get(m.key)?.files);
          this.known.set(m.key, { files, at: now });
        });
      }
      this.busy = false;
      if (news || this.wanted.size) cx.notify(); // what was asked for meanwhile is looked at next
    });
  }
}
