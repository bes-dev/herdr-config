// Which git checkout each space is in, so a repo's worktrees (Herdr makes each one a
// space) are shown inside the project they belong to. Asked of git once per folder.

import { exec } from "herdr";

// The repo a folder belongs to, and whether the folder is a linked worktree of it.
async function look(cwd) {
  const [top, common] = await Promise.all(["--show-toplevel", "--git-common-dir"]
    .map((what) => exec("git", ["rev-parse", "--path-format=absolute", what], { cwd })));
  if (top.code !== 0 || common.code !== 0) return null;
  const repo = common.stdout.trim();
  return { repo, linked: repo !== `${top.stdout.trim()}/.git` };
}

// Where a space is now: its first terminal's live folder, else where it was made.
const place = (space, panes) => panes.find((p) => p.cwd && space.tabs.some((tab) => tab.id === p.tab))?.cwd || space.folder;

export class Repos {
  constructor() {
    this.known = new Map(); // folder -> { repo, linked }, null outside a repo
    this.asked = new Set();
  }

  of(space, panes) {
    return this.known.get(place(space, panes)) ?? null;
  }

  refresh(cx, spaces, panes) {
    for (const folder of new Set(spaces.map((space) => place(space, panes)))) {
      if (!folder || this.asked.has(folder)) continue;
      this.asked.add(folder);
      cx.spawn(async (cx) => {
        this.known.set(folder, await look(folder).catch(() => null));
        cx.notify();
      });
    }
  }
}
