# Herdr Desktop as a messenger for agents

A configuration for [Herdr Desktop](https://herdr.dev) that makes working with
coding agents feel like a messenger. Projects hold chats, each chat is an agent
(Claude Code, Codex, ...), and the sidebar shows what each one last said and
which ones wait for you. Agents can be talked to together in a group, sleep and
wake, and move from one harness to another without losing who they are.

![A group of three agents as one conversation: one of them asks for permission](docs/group.png)

This repository is the directory Herdr reads, `~/.config/herdr-app`: edit files in
place and review with `git diff`. Herdr applies changes within a second.

The screenshots show made-up projects: `demo/shoot` takes them (see Working on it).

## What you get

**Chats in the sidebar.** A project is a Herdr space, a chat is a tab with one
agent. Each chat shows its title, the last message (yours start with "You:"), when
it last changed, a spinner while the agent works (and "Quiet for 7m" once it gave no sign for five
minutes) and a dot when it needs you, with the number of messages you haven't read
when there are several.

![Projects and their chats in the sidebar, one chat on screen](docs/chats.png)

**Needs you.** Chats where an agent waits for a reply or finished while you were
elsewhere are gathered in a strip on top, the one waiting longest first. Their
count is on the Dock icon.

**Notifications.** Inside Herdr a notification names the chat and quotes the last
message, or the question when the agent waits. With Herdr in the background the
same goes out as a system notification; on macOS a click on it opens the chat. The
bell beside the search field turns both off (do not disturb): agents that finish or
ask are still marked in the list. Herdr's own sound is not a mod's to silence: it is
in Herdr's Settings → Alerts.

**New chat.** A project's `+` opens a dialog: pick the agent, type the first
message, Enter. A project's menu can also start the chat in a git worktree, so
agents working side by side don't edit the same files; worktree chats stay in
their project, marked with their branch.

**Groups.** Cmd-click chats to talk to them as one conversation, from any projects.
A group on screen is a chat of its own: the bar on top names it and says how its
members are doing. Every member has a name and a color of its own, the same in every
group: on its name, on the edge of what it says, on its tile with the name's first
letters, and on its name wherever you write to it. Beside the name stands what the
agent works on (its chat's title; its project too, when the members come from several),
so three agents of one project in one program are still three you can tell apart.
Your own messages are on the right. One field writes to any
member: pick one under the field (Cmd-click for several), press Reply on a message, or tag (`@name`, `@all`).
A reply shows what it answers, as a line over it in its author's color; a click on
that line goes to the message, however far back it is. An answer to the last thing an
agent said is sent as it is; with an answer to anything earlier the agent is sent what
you answer, whole. A reply to one agent's message tagged for another sends that message along. Enter
sends, Shift-Enter starts a new line. A sent message shows at once and is marked `…`
on its way, `✓` once typed into the agent's terminal, `✓✓` once the agent has it.
An agent that asks something (a permission, a choice) shows its question as its
message, with the answers as buttons, and a line over the field takes you to it; a typed reply or a password goes through its own
terminal, one click away. An agent that only waits, with no choice to make (for a usage
limit to pass, say), can be written to as usual. Every message has a link to its chat's terminal.

The group reads like a messenger. What arrives while you are elsewhere, or scrolled
up, is marked with a "new messages" line; the feed waits there, and a button in its
corner takes you to the line and then to the end. Scrolling to the top loads earlier
messages without moving what you read. Long old messages are folded until you open
them. Typing `@` offers the members, the one heard from last first, each with what it works on (arrows, Enter). Reply quotes the text you
selected, and a click on a quote shows the message it answers. What you were writing
is kept per group, also across restarts. The line under the feed says who is working
and on what, with Stop for a single agent. Files dropped on the field are named in it.

A chat looks the same wherever it is listed, under its project or under a group as
its member: the agent's tile and name, as its messages carry them, and what it works
on; then its harness and how it is doing (what a working agent says it is at, "Needs you", else the last thing
said). The open group lists its members under its row: click one to see the last
thing it said, rest the pointer on it for a card about it. Right-click a member to
open its own chat, peek at its terminal, mute it in the group (its messages are hidden
and counted until you unmute it), take it out, or rename the agent. A group's row
shows its members' tiles and what matters most there: who waits for you, else who is
at work, else the last thing said and by whom. It stays in the sidebar until you
delete it; its chats stay in their projects. Right-click a group to pin it over the
others, rename it or delete it.

**Project chat.** A project with two or more agents has a group without being asked:
the button on its header (or "Open project chat" in its menu) puts all its agents in
one conversation. Who is in it follows the project: a new agent joins, a closed or
archived one leaves. Its members are listed under the project in the sidebar; one can
be muted, not taken out.

![A project's own chat: two agents of one project in one program, told apart by name, color and task](docs/project.png)

**A chat as a conversation.** An agent's own chat reads the same way as a group: the
switch in the bar over it (Chat / Terminal, `cmd-shift-m`) shows the conversation in
place of the terminal, with everything a group has: replies with a quote, files as
cards, attachments, the question of a waiting agent with its answers as buttons. The
terminal stays one click away, and "Terminal" under a message opens it in a window
beside the conversation.

![One agent's chat read as a conversation](docs/talk.png)

**Forwarding, writing again, exporting.** "Forward" under an agent's message sends it
on to another member, quoted, with or without a word of your own. A message that
didn't get through says so and goes back into the field on a click, with its files and
who it was for. "Export this conversation as Markdown" (the command palette, a group's
menu) writes what you read to a file and shows it in the viewer.

**Finding things.** The sidebar's search finds a chat by its title, its agent or its
project, and by anything said in it: such a chat shows the words where they were said
and opens as a conversation at them. `cmd-f` in a conversation looks through it: what
is found is lit, Enter goes to the one before.

**Files.** A message in a group comes with its files, as cards under its text: the
ones the agent wrote before saying it (taken from its session log, marked "edited" with
the lines put in and taken out, and over several what that came to) and
the ones it names, if they are there. A name is taken as the agent means it: a full
path, one from its folder or its repository's root (`docs/plan.md`, `src/a.ts:42`), a
bare file name (`plan.md`: looked for in the project, the files the agent wrote or read
first), a path with spaces in backticks or a link. A name that several files answer to
alike is left out rather than guessed. A card shows the file's kind, folder, name and
size; a file that is gone since stays, struck out.

You attach files the same way: `+` beside the field opens the system's picker (several
files at once), the button next to it picks a folder, whatever you drop on the field
is attached, and so is a picture pasted into it (a screenshot on the clipboard). What is attached waits over the field, each with an ✕, and is kept
with the draft. The agents are sent the paths; you see the files. Anything can be
attached: a folder, an archive or a film is named on its card and opens nothing.

A card opens two ways. A click shows the file here, in the viewer; the arrow at the
card's end, or Cmd-click, opens it in the program your system has for it. What the
viewer can't show (a folder, an archive) opens that way on a plain click. A right-click
offers both, with "Reveal in Finder" and "Copy path".

A click opens the file in a viewer beside the conversation, a window you can move and
keep open while you go on talking:

- Markdown as it reads (tables, code, checkboxes), or its source.
- A CSV or TSV as a table.
- Code with its syntax, at the line that was named.
- An image, and a PDF page by page.
- What changed in the file since the last commit, when it did.
- Of anything else, what Quick Look shows of it.

The viewer follows the file as the agent writes it, goes through all the files of the
conversation with the arrows, copies the path, opens the file in its own program or
shows it in Finder. Cmd-click on a document's path in any terminal opens it there too
(Markdown, PDF, images, CSV); "Show the last file viewed" is in the command palette.

![A Markdown file an agent named, open in the viewer over the group](docs/file.png)

**Agents.** A chat is an agent's: it has a name and a color, belongs to its project
and outlives the program it runs in. A project's first agent is named after the
project; a further one gets a short word of its own (`alder`, `wren`, `heron`: easy to
tag, nobody else's). The name is given once and kept until you rename it ("Rename agent" in
its chat's menu); what the agent does is its chat's title, not its name. The color is one
the other agents of its project don't have. An agent looks the same wherever it is: its
tile and its name in its color are on its chat in the sidebar, in the bar over its
chat and on what it says in a group. Agents don't survive a reboot: Herdr
leaves a shell where each was. The chat keeps its name and history and gets a Resume
button that reopens the same session; one line resumes them all, and in a group a
message to a sleeping agent wakes it and is delivered once it is up. A chat's menu
can continue the agent in another harness (Claude Code or Codex): the new one
starts in the same chat with a condensed record of the conversation so far, and the
agent stays who it was in its groups.

**Housekeeping.** Pin projects and groups, fold projects, archive chats or whole projects (an
archived chat comes back when its agent needs you), snooze a waiting chat, mark a
chat unread. A chat idle and unopened for a week archives itself.

## Keys

| Key | Does |
|---|---|
| `cmd-k` | search chats, groups, the archive and what was said |
| `cmd-shift-a` | go to the chat that has waited longest |
| `cmd-shift-m` | an agent's chat as a conversation, or as its terminal |
| `cmd-f` | find in the conversation (in a terminal: in the terminal) |
| `cmd-j` | in a conversation: to the new messages, then to the end |
| `cmd-r` | in a conversation: reply to the last thing an agent said |
| `cmd-1` … `cmd-9` | go to an agent, in sidebar order |
| `cmd-]` / `cmd-[` | next / previous agent |
| `cmd-alt-1` … `cmd-alt-9` | show a group (again: back to one chat) |
| `cmd-alt-arrows` | walk a tab's panes |
| `cmd-alt-shift-arrows` | move the pane |
| `cmd-ctrl-arrows` | resize the pane |
| `cmd-e` | the Changes / Files panel |
| `cmd-b` | hide or show the sidebar |

`keys.json` has the rest.

Mouse: right-click a chat, a group or a project for its menu, cmd-click a chat to add it to a group.

## Setting it up

You need [Herdr Desktop](https://herdr.dev) with at least one coding agent it knows
(Claude Code, Codex), and Rust (`cargo`). It is made and used on macOS; what of it
needs macOS, and what Linux gets instead, is listed under [Platforms](#platforms).

Install Herdr Desktop and start it once so it creates `~/.config/herdr-app`. Quit
it, then in that directory:

```sh
git init
git remote add origin <this repository>
git fetch origin
git checkout -f main
```

`-f` replaces the default `keys.json` and `settings.json` Herdr created; the
shipped files it needs are ignored and stay. Start Herdr and pick the
`session-sidebar` layout (`cmd-shift-l`).

Reading the agents' session logs needs Rust (`cargo`): the reader, `tools/relay`, is
built on first use, in a few seconds, and again when its source changes. Only the
binary is kept (`tools/bin`); the build directory is temporary.

If you use the elmee agent, there is nothing to set up: `programs.json` already gives
it its name, icon and command, so with `elmee` on your `PATH` the new-chat dialog
offers it, and its chats are read, resumed and handed over like the others. For
another agent of your own, add an entry with a `run` to `programs.json` the same way.
Without elmee installed nothing of it shows.

On macOS, notifications need one permission. The first one builds a small helper app,
`notifier/Herdr Chats.app`, with `osacompile` and `codesign`, which ship with
macOS. Allow it in System Settings → Notifications → Herdr Chats.

## Working on it

`AGENTS.local.md` says how everything is built; an agent started in this directory
reads it. After a change:

```sh
herdr-app check mods/<name>      # loads a mod once and says what is wrong
herdr-app status                 # errors of the running window
cd tools/relay && CARGO_TARGET_DIR=/tmp/relay-target cargo test
```

CI runs `cargo fmt --check`, `clippy` and the tests of `tools/relay`, and the tests of
the mods' plain logic (`node --test tests/mods.test.mjs`), on every push.

`demo/shoot` takes the screenshots above. It starts a second Herdr on a copy of the
tracked files, with a home folder and a herdr-core of its own under `/tmp/herdr-demo`,
fills it with made-up projects whose agents are stand-ins (`demo/agent`), saves
`docs/chats.png`, `docs/group.png`, `docs/project.png`, `docs/file.png` and
`docs/talk.png` and removes everything again. Nothing of yours
is shown or touched; a second Herdr window opens while it runs. `demo/shoot --keep`
leaves the demo running, to try a change on data that isn't yours. `demo/remote` adds
an agent on another machine to it: a Docker container with an sshd, reached over ssh
with a key made for it (`demo/remote slow 300`, `cut`, `back`, `off` slow the link,
freeze the machine, bring it back and remove it).

## What is here

| Path | What it is |
|---|---|
| `layouts/session-sidebar.json` | the window |
| `mods/session-sidebar/` | the sidebar and everything it keeps track of |
| `mods/chat-header/` | the bar over the work area |
| `mods/chat-new/` | the new-chat dialog |
| `mods/chat-group/` | a group's conversation |
| `mods/chat-card/` | a group member's card |
| `mods/chat-file/` | the file viewer |
| `mods/chat-toast/` | notifications inside Herdr |
| `mods/chat-menu/` | the right-click menu |
| `tools/relay/` | reads the agents' session logs, condenses them for a handoff, looks files up (Rust) |
| `tools/pdf-pages.js` | a PDF's pages as pictures, with what macOS has |
| `tools/run` | builds a tool on first use and runs it |
| `tools/mirror` | keeps a copy of a file on another machine up to date |
| `tools/clipboard-image` | the picture on the clipboard as a file |
| `tests/` | the mods' plain logic, run under node |
| `RECIPE.md`, `preview.png` | the brief and the picture for Herdr's catalog of layouts |
| `demo/` | takes the screenshots in `docs/` with made-up projects and stand-in agents |
| `.github/workflows/ci.yml` | checks `tools/relay` on every push |
| `keys.json` | key bindings |
| `settings.json` | zoom, sounds, appearance |
| `programs.json`, `icons/elmee.svg` | the name, icon and command of elmee, an optional agent (see Setting it up) |
| `AGENTS.local.md` | how it is built, for agents working on it |

Everything else in the directory is ignored: what Herdr ships and rewrites on start
(its layouts, mods, themes, icons, `AGENTS.md`, type files), this machine's live
state (`shared.json`, `view.json`, `window.json`, `layouts/.state/`, `data/`,
telemetry, the socket), `notifier/`, the helper app, `tools/bin/`, the built tools,
and `handoffs/`, the briefs written for agents that changed harness.

One tracked file changes while the app runs: `settings.json` is also written by
Herdr's settings screen and the zoom keys.

## Platforms

Made and used on macOS. Nothing here was run on Linux or Windows: what follows is how
the code is written, not what was seen working.

Everything is plain Herdr except the parts below. Each of them is optional: where
its program is missing the rest goes on, and the viewer says what it would need.

| | macOS | Linux | Windows |
|---|---|---|---|
| Chats, groups, agents, the sidebar | yes | yes | no: the tools are started by a shell script (`tools/run`) |
| Reading the agents' logs (`tools/relay`) | Rust (`cargo`) | Rust (`cargo`) | no |
| Finding a Codex or elmee session | `lsof` | `lsof` | no |
| System notifications | a helper app built with `osacompile`; a click opens the chat | `notify-send`, if installed; no click | none |
| The count on the app's icon | yes | none | none |
| Viewer: Markdown, code, tables, PNG/JPEG/GIF/WebP/SVG | yes | yes | no |
| Pasting a picture into the field | AppleScript, nothing to install | `wl-paste` or `xclip` | no |
| Viewer: PDF pages | PDFKit, nothing to install | `pdftoppm` (poppler) | no |
| Viewer: HEIC, TIFF and other images | `sips` | no: "Open" in its own program | no |
| Viewer: other documents (Office, …) | Quick Look | no: "Open" in its own program | no |
| "Reveal" in the viewer | Finder | none | none |
| `demo/shoot` | yes | set `HERDR_BIN` to the app's binary | no |

## Limits

**The conversations are read from the agents' own files, which are nobody's promise.**
Nothing here asks an agent what was said: `tools/relay` reads the files the agents
keep for themselves.

- Claude Code writes each session to `~/.claude/projects/<folder>/<session>.jsonl`, and
  which process is in which session to `~/.claude/sessions/<pid>.json`.
- Codex holds its session's `rollout-….jsonl` open; it is found among the files its
  process has open (`lsof`).

Neither format is documented or kept stable, and an update of an agent can change it
without notice. What depends on them then stops, with no error of its own:

| Depends on those files | Without them |
|---|---|
| The messages of a group, and of a chat read as a conversation | the feed stays empty for that agent |
| The last message in the sidebar | falls back to what is on the terminal's screen |
| Resume after a restart, and continuing in another harness | the chat says "no session" |
| Files as cards, the lines changed, search in what was said | nothing is shown or found |

What does not depend on them goes on working: the terminals, an agent's status, sending
a message to it, its questions with their answers as buttons.

Any other agent Herdr knows runs as a chat, but only Claude Code, Codex and elmee have
their sessions read: for the rest the same four things are missing.

**Agents on other machines work, without their files.** An agent on a machine added
to Herdr is a chat like any other, marked with that machine's name in the sidebar, in
the bar over its chat and beside its name in a conversation. Its session is looked up
on its own machine and its log is copied here as it grows (`tools/mirror`: what was
added, in one round to that machine), so its messages, the last one in the sidebar,
the search in what was said and Resume work as for a local agent. What doesn't:

- the files of its messages get no cards, and none can be opened in the viewer: they
  are on that machine;
- it can't be continued in another harness;
- the first copy of a long session takes its last 4 MB only, so what was said long ago
  isn't in the conversation;
- its conversation follows a few seconds behind.

This was tried over ssh against a Docker container standing for the machine, with a
stand-in for the agent that answers what is typed to it (`demo/remote`):

- the session is found on that machine, and the chat gets its Resume command;
- a message sent from here is typed there, the answer written there arrives here, and
  the conversation shows both;
- with 300 ms added to every packet each way the answer still arrives as it is written;
- with the machine frozen for twelve seconds in the middle of an answer nothing fails,
  and the copy is whole again a second after it is back.

It was not tried with a real coding agent on the other machine, nor over a real
network, and Resume there was not run.

**Other limits.**

- A file name that several files answer to alike gets no card.
- A conversation keeps the latest 400 messages of each session log.
- In a folder that is no git repository, files named without their folder are looked
  for eight levels down, no further.
- What each system gets is under [Platforms](#platforms): made and used on macOS,
  never run on Linux, no Windows.

## What it relies on

- [Herdr Desktop](https://herdr.dev) and at least one coding agent it knows.
- Rust (`cargo`), once: `tools/relay`, which reads the agents' files, is built on first use.
- The files named under [Limits](#limits).

## License

MIT, see [LICENSE](LICENSE). What Herdr itself ships into this directory is Herdr's and isn't part of this repository.
