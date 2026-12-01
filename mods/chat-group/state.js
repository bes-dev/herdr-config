// The group chat on screen, as the session-sidebar mod describes it in shared state,
// and what this view writes there: a mute lifted, what muted members said unheard, and
// messages for members that are being woken.

import { shared, setShared } from "herdr";

const GROUPS = "chats.groups"; // id -> { chats, name, names, muted: { chat: since when } }
const VIEW = "chats.groupview"; // { id, solo (one agent's own chat, not a group), members: [{ id, terminal, sessions, resume, name, handle, color, title, project, folder, machine, muted, program }] }
const OUTBOX = "chats.outbox"; // what waits for an agent to come up: the session-sidebar mod types it then
const UNREAD = "chats.groupunread"; // chat -> how many messages

export const shown = () => shared(VIEW)?.id ?? null;
export const members = () => shared(VIEW)?.members ?? [];
export function unmute(chat) {
  const all = shared(GROUPS) ?? {}, group = all[shown()];
  if (!group) return;
  const { [chat]: _since, ...muted } = group.muted ?? {};
  setShared(GROUPS, { ...all, [shown()]: { ...group, muted } });
}

// Leaves `text` for a member that is being woken: typed once its agent is ready.
export const mail = (m, text) => setShared(OUTBOX, [...(shared(OUTBOX) ?? []), { tab: m.id, key: m.program.key, text, at: Date.now() }]);

// `counts`: chat -> messages, for the muted members only.
export function countUnread(counts) {
  if (JSON.stringify(counts) !== JSON.stringify(shared(UNREAD) ?? {})) setShared(UNREAD, counts);
}
