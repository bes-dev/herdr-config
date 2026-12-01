// What the person decided about chats and projects: sets of ids in shared state,
// so the menu mod changes them and every copy redraws.

import { shared, setShared } from "herdr";

export const PINS = "chats.pins";
export const ARCHIVED = "chats.archived";
export const UNREAD = "chats.unread";
export const FOLDED = "chats.folded";

export const ids = (key) => new Set(shared(key) ?? []);

export function put(key, id, on) {
  const set = ids(key);
  if (set.has(id) === on) return;
  if (on) set.add(id);
  else set.delete(id);
  setShared(key, [...set]);
}

// Per-chat values: a snooze ({ until, at }: until then, unless its state changes) and when it was last opened.
export const SNOOZED = "chats.snoozed";
export const SEEN = "chats.seen";

export const map = (key) => shared(key) ?? {};

export function set(key, id, value) {
  setShared(key, { ...map(key), [id]: value });
}
