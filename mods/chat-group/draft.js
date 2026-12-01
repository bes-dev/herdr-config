// What was being written to each group: the text, the message it answers, who it
// goes to and the files attached. Kept across restarts, as a messenger keeps a draft per chat.

const key = (group) => `draft ${group}`;

export function draft(group) {
  try { return JSON.parse(localStorage.getItem(key(group))) ?? {}; } catch { return {}; }
}

// `written`: { text, reply, to: [chats], files: [paths] }
export const keep = (group, written) => localStorage.setItem(key(group), JSON.stringify(written));
