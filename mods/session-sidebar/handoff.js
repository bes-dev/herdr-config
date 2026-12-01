// Moving an agent to another harness, in its chat: its sessions are condensed into a
// brief (tools/relay), its harness is ended, the other one is started in the shell
// left under it, and its first message tells it to read the brief. The agent keeps
// its name, its chat and its groups; its new session follows the old ones.

import { exec, hc, appHome, notify } from "herdr";
import { map, set } from "./state.js";
import { post } from "./outbox.js";

// tab -> { key, name, run, at, brief, ended }: the harness asked for (the chat menu
// asks), when, and how far the move got: the brief's file, the old harness ended.
export const MOVES = "chats.moves";
const BUILDING = 75; // tools/run: relay is being built
const WAIT = 60000; // a move that hasn't got there by then is given up

// In a tag, as the harness's own notes are: it isn't the person's message in the chat.
const told = (name, from, brief) => `<handoff>You are taking over the work of the agent "${name}" in this project from another coding agent (${from}). `
  + `Read ${brief}: the condensed record of its conversation with the person. Then say in a sentence or two where things stand, and wait for instructions.</handoff>`;

export const moving = () => Object.values(map(MOVES)).some(Boolean);

export class Handoffs {
  constructor() {
    this.busy = new Set(); // the chats whose move is taking a step
  }

  // Takes each move one step on. Called whenever the chats change, and on a timer.
  advance(chats, cx) {
    for (const [tab, move] of Object.entries(map(MOVES))) {
      const c = chats.find((chat) => chat.id === tab);
      if (!move || this.busy.has(tab)) continue;
      if (!c || Date.now() - move.at > WAIT) {
        if (c) notify({ title: `${c.name} didn't move to ${move.name}`, body: "Its chat is as it was left: look at its terminal.", level: "error" });
        set(MOVES, tab, null);
        continue;
      }
      this.busy.add(tab);
      cx.spawn(async (cx) => {
        try {
          await this.step(c, move);
        } catch (error) {
          notify({ title: `${c.name} didn't move to ${move.name}`, body: String(error.message ?? error), level: "error" });
          set(MOVES, tab, null);
        } finally {
          this.busy.delete(tab);
          cx.notify();
        }
      });
    }
  }

  async step(c, move) {
    if (!move.brief) {
      const brief = `${appHome()}/handoffs/${c.id}-${move.at}.md`;
      const made = await exec(`${appHome()}/tools/run`, ["relay", "brief", "--name", c.name, "--out", brief, ...c.sessions.map((session) => session.log)]);
      if (made.code && made.code !== BUILDING) throw new Error(made.stderr.trim());
      if (!made.code) set(MOVES, c.id, { ...move, brief });
    } else if (c.agent && !move.ended) {
      // Its harness is ended, not its terminal: the shell it was started in stays.
      const pid = JSON.parse((await hc(["get", c.terminal, "--json"])).stdout).foreground?.pid;
      if (pid) await exec("kill", [String(pid)]);
      set(MOVES, c.id, { ...move, ended: true });
    } else if (!c.agent) {
      // Typed only once the shell has the terminal again: a harness on its way out swallows the keys.
      const got = JSON.parse((await hc(["get", c.terminal, "--json"])).stdout);
      if (got.foreground?.pid !== got.pid) return;
      await hc(["send", c.terminal, move.run.join(" ")]);
      post({ tab: c.id, key: move.key, text: told(c.name, c.program?.name ?? "another harness", move.brief), at: Date.now() });
      set(MOVES, c.id, null);
    }
  }
}
