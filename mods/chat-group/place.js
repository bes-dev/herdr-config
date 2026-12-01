// Where the feed is scrolled to. It keeps its end in view (`following`) until the
// person scrolls away from it, then stays where they left it (`kept`, its offset);
// after earlier messages are added over what is seen it keeps its distance from the
// end (`fromEnd`). Those three belong to a group and are handed in with `use()`.
//
// A scroll area can only be told to reveal a child, with the least movement. So the
// end is the feed's last message child, the kept place a child of its own (absolute,
// at `top: kept`, as tall as what is seen: revealing it puts the offset exactly there),
// and a child is brought to the top by going to the end first: revealed from below,
// it lands at the top.

import { ScrollHandle } from "gpui-base";

const NEAR_END = 40; // px from the end that still count as the end
const NEAR_START = 300; // px from the start where earlier messages are wanted
const SETTLED = 80; // ms after a wheel or scrollbar move for the feed to be where it was moved to
const STEP = 30; // ms between the moves that bring a child to the top, and between the first looks of a hold
const QUICK = 3; // such first looks: what was just added is drawn by then
const MEASURE = 100; // ms between looks at whether the feed is still in its place
const HELD = 20; // such looks: Markdown heights are guesses until measured, so the place is held for two seconds

export class Place {
  constructor() {
    this.scroll = ScrollHandle.new();
    this.turn = 0; // grows with every move, the person's or ours: an older hold ends
    this.at = new Map(); // a message's key -> its child in the feed, as last drawn
    this.end = 0; // the feed's last child but one; the last is the kept place
    this.s = { following: true, kept: 0, fromEnd: null };
  }

  // Turns to a group's place.
  use(state) {
    this.s = state;
    this.turn++;
  }

  seen() {
    return this.scroll.viewport_size().height;
  }

  atEnd(slack = NEAR_END) {
    return this.scroll.offset().y + this.seen() >= this.scroll.content_size().height - slack;
  }

  atStart() {
    return this.scroll.offset().y < NEAR_START;
  }

  // The person moved the feed: it stops following at once, and follows again only if
  // it was left with its end in view. `settled(cx)`: called once it is where it was left.
  moved(cx, settled) {
    const s = this.s, turn = ++this.turn;
    s.following = false;
    s.fromEnd = null;
    cx.timer.after(SETTLED, (cx) => {
      if (turn !== this.turn || s !== this.s) return;
      s.following = this.atEnd();
      s.kept = this.scroll.offset().y;
      settled(cx);
    });
  }

  // Messages are about to be added over what is seen: it stays where it is, counted from the end.
  growing() {
    this.s.following = false;
    this.s.fromEnd = this.scroll.content_size().height - this.scroll.offset().y;
  }

  // Asks for the feed's place; true when it is there already.
  put() {
    const s = this.s, y = this.scroll.offset().y;
    if (s.fromEnd != null) s.kept = Math.max(0, this.scroll.content_size().height - s.fromEnd);
    const there = s.following ? this.atEnd(1) : Math.abs(y - s.kept) <= 1;
    if (!there) this.scroll.scroll_to_item(this.end + (s.following ? 0 : 1));
    return there;
  }

  // Puts the feed where it belongs and holds it there while its texts are measured.
  // `aim`: a message's key, to bring to the top first; the feed is then kept there.
  // The first look draws nothing: the caller is drawing, or about to.
  hold(cx, aim) {
    const s = this.s, turn = ++this.turn;
    const moves = aim == null ? [] : [
      () => this.scroll.scroll_to_item(this.end),
      () => this.at.has(aim) && this.scroll.scroll_to_item(this.at.get(aim)),
      () => { s.kept = this.scroll.offset().y; s.following = this.atEnd(); },
    ];
    if (moves.length) s.following = false;
    const look = (cx, left) => {
      if (turn !== this.turn || s !== this.s) return;
      const move = moves.shift(), there = move ? (move(), false) : this.put();
      if (left < HELD && !there) cx.notify();
      if (left) cx.timer.after(moves.length || left > HELD - QUICK ? STEP : MEASURE, (cx) => look(cx, left - 1));
      else {
        s.fromEnd = null;
        if (!s.following && this.atEnd(1)) { s.following = true; cx.notify(); } // held at the end: a short feed
      }
    };
    look(cx, HELD);
  }

  // To the end, and following again.
  toEnd(cx) {
    this.s.following = true;
    this.s.fromEnd = null;
    this.hold(cx);
  }
}
