// Who a message is for and what of it is sent: tags (@name, @all), the quote a
// reply carries and the files attached to it. Members are { name, handle }; a handle is a name in one lowercase word.

const TAG = /(?:^|[^\w@])@([^\s@,.:;!?()]+)/g; // not the @ inside a word (an address)
const LEADING = /^@([^\s@,.:;!?()]+)[,:]?\s*/;
const TYPING = /(?:^|[^\w@])@([^\s@]*)\n?$/; // a tag being typed, up to the cursor
const EVERYONE = "all";
const OTHER = " (another agent): "; // after the name of the one quoted, when that isn't the recipient
const QUOTE = 2000; // characters of a quoted message an agent is sent

// The members `text` tags, or null when it tags none of them.
export function tagged(members, text) {
  const named = [...text.matchAll(TAG)].map((tag) => tag[1].toLowerCase());
  const found = named.includes(EVERYONE) ? members : members.filter((m) => named.includes(m.handle));
  return found.length ? found : null;
}

// `text` without the tags in front of it: those only address it, while one inside a
// sentence is part of what is said.
export function untagged(members, text) {
  const known = (tag) => tag === EVERYONE || members.some((m) => m.handle === tag);
  let rest = text.trim();
  for (let tag; (tag = LEADING.exec(rest)) && known(tag[1].toLowerCase());) rest = rest.slice(tag[0].length);
  return rest;
}

// The tags that complete the one being typed at the end of `before`, the field's text
// up to the cursor. `members` in the order they are offered.
export function completions(members, before) {
  const typing = TYPING.exec(before);
  return typing ? [...members.map((m) => m.handle), EVERYONE].filter((handle) => handle.startsWith(typing[1].toLowerCase())) : [];
}

export const completed = (before, handle) => before.replace(/@[^\s@]*\n?$/, `@${handle} `);

// A message as quote lines, to send in front of the reply to it.
// An agent's own words are quoted as they are: it knows them, and not the name it goes
// by here. Another's are said to be another agent's, by that name (`from`).
export const quoting = (text, from) => `${`${from ? `${from}${OTHER}` : ""}${text.slice(0, QUOTE)}`.split("\n").map((line) => `> ${line}`).join("\n")}\n\n`;

// A sent message's leading quote ("name: text") and the rest of it.
export function unquoted(text) {
  // A message that is its quote alone was sent on with no word added.
  const lines = text.split("\n"), first = lines.findIndex((line) => !line.startsWith(">")), end = first < 0 ? lines.length : first;
  if (end < 1) return { body: text };
  return { quote: lines.slice(0, end).map((line) => line.replace(/^> ?/, "")).join("\n"), body: lines.slice(end).join("\n").trim() };
}

// Whose message `quote` repeats, and that message: another agent's by its name; with no
// name the recipient's own (`own`); `name` instead of `author` for one that isn't among `members`. "name: " is how the view itself notes a quote, and
// how messages sent before had it.
export function quoted(members, quote, own) {
  for (const mark of [OTHER, ": "]) {
    const author = members.find((m) => quote.startsWith(`${m.name}${mark}`));
    if (author) return { author, text: quote.slice(author.name.length + mark.length) };
  }
  // Of an agent that is no member here (the recipient's own chat, a group it has left): by its name alone.
  const other = quote.indexOf(OTHER);
  if (other > 0 && !quote.slice(0, other).includes("\n")) return { author: null, name: quote.slice(0, other), text: quote.slice(other + OTHER.length) };
  return { author: own, text: quote };
}

// What is sent of a message with files attached: their paths after its text, one to a
// line. An agent reads them as what they are; here they are drawn as the files.
const ATTACHED = /(?:^|\n+)Attached:\n((?:- `[^`\n]+`(?:\n|$))+)$/;
export const attaching = (text, paths) => (paths.length ? `${text}${text ? "\n\n" : ""}Attached:\n${paths.map((path) => `- \`${path}\``).join("\n")}` : text);

// A sent message's own text and the paths attached to it.
export function detached(body) {
  const found = ATTACHED.exec(body);
  return found ? { text: body.slice(0, found.index).trimEnd(), paths: [...found[1].matchAll(/`([^`\n]+)`/g)].map((path) => path[1]) } : { text: body, paths: [] };
}
