// What a blocked agent asks, read off its terminal's screen: the dialog's text and,
// where it is a menu walked with the arrow keys, its options. Answering presses the
// keys a person would, and checks the screen before confirming.

import { hc } from "herdr";

const RULE = /^\s*[─━═▔▁]{10,}\s*$/; // a line across the screen: a dialog's edge
const CURSOR = /^\s*[❯›>]\s+(?=\S)/; // the mark on the option Enter would take
const PROMPT = /^\s*[❯›>]\s*$/; // the same mark alone: an empty prompt, waiting to be typed to
const TEXT = 14; // lines of a dialog's text shown: its end, where the question is
const TRIES = 6; // looks at the screen for the cursor to arrive

// { text: [lines], options: [{ label, note }], cursor: the marked option's index, -1 without a menu }
export function parse(screen) {
  const lines = screen.split("\n").map((line) => line.trimEnd());
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  let at = lines.length - 1;
  while (at >= 0 && !CURSOR.test(lines[at])) at--;
  // The prompt's own mark is no menu: a message sent earlier, over an empty prompt (an
  // agent stopped by its usage limit says so and waits there), or one in the prompt's box.
  const box = at >= 0 && RULE.test(lines[at - 1] ?? "") && RULE.test(lines[at + 1] ?? "");
  if (at < 0 || box || lines.slice(at + 1).some((line) => PROMPT.test(line))) return { text: lines.filter(Boolean).slice(-TEXT), options: [], cursor: -1 };
  // The menu: the lines around the mark, up to an empty line or an edge. An option
  // starts in the marked one's column; a line further in belongs to the option over it.
  const inside = (i) => i >= 0 && i < lines.length && lines[i] && !RULE.test(lines[i]);
  let top = at, bottom = at;
  while (inside(top - 1)) top--;
  while (inside(bottom + 1)) bottom++;
  const column = CURSOR.exec(lines[at])[0].length, options = [];
  let cursor = -1;
  for (let i = top; i <= bottom; i++) {
    const indent = (i === at ? column : lines[i].search(/\S/)), said = lines[i].slice(indent).trim();
    if (indent === column) {
      if (i === at) cursor = options.length;
      options.push({ label: said, note: "" });
    } else if (indent > column && options.length) options[options.length - 1].note += `${said} `;
    else if (i < at) { options.length = 0; top = i + 1; } // text over the menu
    else break;
  }
  let start = top;
  while (start > 0 && !RULE.test(lines[start - 1])) start--;
  const text = lines.slice(start, top);
  while (text.length && !text[0]) text.shift();
  while (text.length && !text[text.length - 1]) text.pop();
  return { text: text.slice(-TEXT), options, cursor };
}

// The question on `terminal`'s screen, with what the agent says it is about.
export async function ask(terminal) {
  const [got, screen] = await Promise.all([hc(["get", terminal, "--json"]), hc(["read", terminal])]);
  return { about: JSON.parse(got.stdout).status?.msg ?? "", ...parse(screen.stdout) };
}

// Takes the option called `label`: walks the mark to it, and confirms only once the
// screen shows the mark there. False when the menu isn't what it was.
export async function choose(terminal, label) {
  const look = async () => parse((await hc(["read", terminal])).stdout);
  let menu = await look();
  const want = menu.options.findIndex((option) => option.label === label);
  if (want < 0) return false;
  const steps = want - menu.cursor;
  if (steps) await hc(["keys", terminal, ...Array(Math.abs(steps)).fill(steps > 0 ? "down" : "up")]);
  for (let i = 0; i < TRIES && menu.options[menu.cursor]?.label !== label; i++) menu = await look();
  if (menu.options[menu.cursor]?.label !== label) return false;
  await hc(["keys", terminal, "enter"]);
  return true;
}

export const press = (terminal, key) => hc(["keys", terminal, key]);
