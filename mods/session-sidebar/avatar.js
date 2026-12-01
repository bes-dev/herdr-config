// A project's avatar: its leading emoji or letter on its color, the same color
// the picker gives it (shared "space.colors").

import { h_flex } from "gpui-base";
import { spaces, shared, setShared } from "herdr";

const PALETTE = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
const EMOJI = /^(?:[#*0-9]️?⃣|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=️)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))️?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:‍\p{Extended_Pictographic}️?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}‍])/u;

// A space seen without a color gets the one fewest spaces use, once.
function colors() {
  const all = spaces(), stored = shared("space.colors") ?? {};
  const kept = Object.fromEntries(Object.entries(stored).filter(([id]) => all.some((s) => s.id === id)));
  let changed = Object.keys(kept).length !== Object.keys(stored).length;
  for (const s of all) {
    if (kept[s.id] || s.name === "~") continue;
    const uses = (c) => Object.values(kept).filter((v) => v === c).length;
    kept[s.id] = PALETTE.reduce((best, c) => (uses(c) < uses(best) ? c : best));
    changed = true;
  }
  if (changed) setShared("space.colors", kept);
  return kept;
}

export function avatar(space, t, size = 18) {
  const color = colors()[space.id] ?? PALETTE[0];
  return h_flex().size(size).flex_none().rounded(5).items_center().justify_center()
    .bg(color.startsWith("#") ? color : (MARK[color] ?? t[color]))
    .text_size(size * 0.58).font_bold().text_color("#ffffff")
    .child(EMOJI.exec(space.name)?.[0] ?? ([...space.name][0]?.toUpperCase() ?? "?"));
}
