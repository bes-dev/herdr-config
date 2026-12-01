// Messages that wait for an agent to come up, typed once it is ready for input:
// the first message of a chat started from the new-chat dialog (the new agent of
// that kind in that space), and what is written to an agent being woken or moved to
// another harness (the agent of that kind in that chat).

import { hc, shared, setShared } from "herdr";

const OUTBOX = "chats.outbox"; // [{ key, text, at, tab } | { key, text, at, space, known: the space's agents before it started }]
const WAIT = 120000; // an agent that hasn't come up by then won't

export const waiting = () => (shared(OUTBOX) ?? []).length > 0;

export const post = (message) => setShared(OUTBOX, [...(shared(OUTBOX) ?? []), message]);

export function deliver(chats, now) {
  const queue = shared(OUTBOX) ?? [];
  const left = queue.filter((message) => {
    const c = chats.find((chat) => chat.agent && chat.status === "idle" && chat.program.key === message.key
      && (message.tab ? chat.id === message.tab : chat.space.id === message.space && !message.known.includes(chat.terminal)));
    if (c) hc(["send", c.terminal, message.text]);
    return !c && now - message.at < WAIT;
  });
  if (left.length !== queue.length) setShared(OUTBOX, left);
}
