// The parts of the mods that are plain logic, run under node:  node --test tests/
//
// A mod's module imports "herdr" and "gpui-kit", which only Herdr has: here each is
// loaded with those imports cut out, so only what needs neither can be tested.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = (file) => import(`data:text/javascript,${encodeURIComponent(readFileSync(new URL(`../mods/${file}`, import.meta.url), "utf8").replace(/^import [^;]* from "(herdr|gpui-kit|gpui-base|fs\/promises)";$/gm, ""))}`);

const address = await load("chat-group/address.js"), question = await load("chat-group/question.js"), kinds = await load("chat-file/kinds.js");
const members = [{ name: "atlas-web", handle: "atlas-web" }, { name: "alder", handle: "alder" }];

test("who a message is for", () => {
  assert.deepEqual(address.tagged(members, "@alder look at this"), [members[1]]);
  assert.deepEqual(address.tagged(members, "both of you, @all"), members);
  assert.equal(address.tagged(members, "mail me at a@alder.dev"), null); // an @ inside a word is an address
  assert.equal(address.tagged(members, "nobody here"), null);
  assert.equal(address.untagged(members, "@alder, @atlas-web: run it"), "run it");
  assert.equal(address.untagged(members, "ask @alder about it"), "ask @alder about it"); // inside a sentence it is said
});

test("the tag being typed", () => {
  assert.deepEqual(address.completions(members, "hello @al"), ["alder", "all"]);
  assert.deepEqual(address.completions(members, "hello @"), ["atlas-web", "alder", "all"]);
  assert.deepEqual(address.completions(members, "hello"), []);
  assert.equal(address.completed("hello @al", "alder"), "hello @alder ");
});

test("a reply's quote", () => {
  // To its author a message is quoted bare; to another agent, as that one's.
  const own = `${address.quoting("first line\nsecond")}my answer`;
  assert.equal(own, "> first line\n> second\n\nmy answer");
  assert.deepEqual(address.unquoted(own), { quote: "first line\nsecond", body: "my answer" });
  assert.deepEqual(address.quoted(members, "first line\nsecond", members[1]), { author: members[1], text: "first line\nsecond" });
  const other = `${address.quoting("Done.", "alder")}check this`;
  assert.equal(other, "> alder (another agent): Done.\n\ncheck this");
  assert.deepEqual(address.quoted(members, address.unquoted(other).quote, members[0]), { author: members[1], text: "Done." });
  // As the view notes it, and as it was sent before.
  assert.deepEqual(address.quoted(members, "alder: first line", members[0]), { author: members[1], text: "first line" });
  assert.deepEqual(address.unquoted("no quote"), { body: "no quote" });
});

test("files attached to a message", () => {
  const sent = address.attaching("look at these", ["/a/b c.md", "/x/dir"]);
  assert.deepEqual(address.detached(sent), { text: "look at these", paths: ["/a/b c.md", "/x/dir"] });
  assert.deepEqual(address.detached(address.attaching("", ["/only.pdf"])), { text: "", paths: ["/only.pdf"] });
  assert.deepEqual(address.detached("Attached: nothing of the kind"), { text: "Attached: nothing of the kind", paths: [] });
  assert.equal(address.attaching("plain", []), "plain");
});

test("a question read off a screen", () => {
  const menu = question.parse(["some output", "──────────────────────", " Run this command?", "", "   ./migrate.sh --target staging", "",
    " ❯ Yes", "   Yes, and don't ask again", "   No, tell the agent what to do", "──────────────────────"].join("\n"));
  assert.deepEqual(menu.options.map((option) => option.label), ["Yes", "Yes, and don't ask again", "No, tell the agent what to do"]);
  assert.equal(menu.cursor, 0);
  assert.deepEqual(menu.text.filter(Boolean), [" Run this command?", "   ./migrate.sh --target staging"]);
  // An agent that only waits has no menu: it can be written to.
  const waiting = question.parse("  ⎿  You've hit your 5-hour limit · resets 3:20pm\n\n⏺ Usage limit reached · set to continue automatically at 3:20pm\n");
  assert.deepEqual(waiting.options, []);
  assert.equal(waiting.cursor, -1);
  // Claude Code past its limit, as its screen is: the message sent is in the history over an empty prompt.
  const rule = "─".repeat(40), stopped = question.parse(["❯ Go on with the migration.", "  ⎿  You've hit your Fable limit · resets Dec 6 at 2am (Europe/Budapest)",
    "     /upgrade or /usage-credits to finish what you’re working on.", rule, "❯ ", rule, "  ⏵⏵ auto mode on (shift+tab to cycle)"].join("\n"));
  assert.deepEqual(stopped.options, []);
  // Its prompt's box with a suggestion in it.
  assert.deepEqual(question.parse(["⏺ Done.", "", rule, '❯ Try "refactor <filepath>"', rule, "  ? for shortcuts"].join("\n")).options, []);
  // Its limit menu: edged with ▔, and a menu.
  const limit = question.parse(["❯ Go on with the migration.", "  ⎿  You've hit your Fable limit · resets Dec 6 at 2am (Europe/Budapest)", "▔".repeat(40),
    "  What do you want to do?", "  ❯ 1. Stop and wait for limit to reset", "    2. Wait here, then continue automatically at Dec 6 at 2am", "", "  Enter to confirm · Esc to cancel"].join("\n"));
  assert.deepEqual(limit.text, ["  What do you want to do?"]);
  assert.deepEqual(limit.options.map((option) => option.label), ["1. Stop and wait for limit to reset", "2. Wait here, then continue automatically at Dec 6 at 2am"]);
});

test("what a file is shown as", () => {
  assert.equal(kinds.kindOf("/a/Plan.MD"), "markdown");
  assert.equal(kinds.kindOf("/a/t.csv"), "table");
  assert.equal(kinds.kindOf("/a/p.heic"), "image");
  assert.equal(kinds.kindOf("/a/x.rs"), "text");
  assert.equal(kinds.kindOf("/a/Makefile"), "text");
  assert.equal(kinds.language("/a/x.tsx"), "js");
  assert.equal(kinds.table('name,note\nalder,"says ""ok"", twice"\nwren,a|b\n', "t.csv"), '| name | note |\n| --- | --- |\n| alder | says "ok", twice |\n| wren | a\\|b |');
  assert.equal(kinds.table("a\tb\n1\t2", "t.tsv"), "| a | b |\n| --- | --- |\n| 1 | 2 |");
});

test("a message sent on is its quote alone", () => {
  const sent = address.quoting("the answer", "alder").trim();
  assert.deepEqual(address.unquoted(sent), { quote: "alder (another agent): the answer", body: "" });
});

test("what a reply answered, where its log doesn't say", async () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  const { Replies } = await load("chat-group/replies.js");
  const replies = new Replies();
  replies.remember("tab1", 1700000000000, "alder: Done.");
  assert.equal(replies.of("tab1", 1700000000000), "alder: Done.");
  assert.equal(replies.of("tab1", 1700000000001), undefined);
  assert.equal(replies.of("tab2", 1700000000000), undefined);
  // Any other conversation that reads this agent's messages, and the next start, has it too.
  assert.equal(new Replies().of("tab1", 1700000000000), "alder: Done.");
});

test("a quote of an agent that is no member here", () => {
  assert.deepEqual(address.quoted([members[0]], "alder (another agent): Done.", members[0]), { author: null, name: "alder", text: "Done." });
});

test("a menu's items do what they say", async () => {
  // Herdr's own calls take plain data only and throw on anything more, as here.
  const calls = [];
  const host = (name) => (...args) => {
    if (args.some((arg) => typeof arg === "function" || (arg && typeof arg === "object" && "write_to_clipboard" in arg))) throw new Error("a host function cannot be passed a callback");
    calls.push([name, ...args]);
    return name === "exec" ? Promise.resolve({ code: 0 }) : null;
  };
  Object.assign(globalThis, { View: class {}, props: () => ({ overlay: "o1" }), shared: () => [], theme: () => ({}) });
  for (const name of ["run", "exec", "openOverlay", "closeOverlay", "setShared"]) globalThis[name] = host(name);
  const { default: ChatMenu } = await load("chat-menu/main.js");
  const menu = new ChatMenu(), copied = [], cx = { write_to_clipboard: (text) => copied.push(text) };
  menu.choose({ steps: [["run", "tab.close", { id: "tb1" }]] }, cx);
  menu.choose({ steps: [["put", "chats.group", null], ["run", "session-sidebar.rename-tb1"]] }, cx);
  menu.choose({ steps: [["exec", "open", ["-R", "/a.md"]], ["copy", "/a.md"]] }, cx);
  assert.deepEqual(calls.filter(([name]) => name !== "closeOverlay"), [
    ["run", "tab.close", { id: "tb1" }],
    ["setShared", "chats.group", null],
    ["run", "session-sidebar.rename-tb1"],
    ["exec", "open", ["-R", "/a.md"]],
  ]);
  assert.deepEqual(copied, ["/a.md"]);
});
