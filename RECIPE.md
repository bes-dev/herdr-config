# Messenger for agents

Herdr as a messenger: projects hold chats, each chat is an agent with a name and a
color, and several agents can be talked to as one conversation. The sidebar says what
each one last said and which ones wait for you; a conversation shows the files an
agent wrote or named as cards and opens them in a viewer.

![Messenger for agents](preview.png)

## What you see

A 268px sidebar on the left, a 42px bar over the work area, the work area, a 28px
status bar. No title bar. Colors come from the theme throughout (`paper` in the
picture); text is Geist 13px, 12px for second lines.

- **Sidebar.** A search field (28px high, rounded 8) with a `+` for a new project.
  Under it a "Needs you" strip: one 30px line per chat that waits or was not read,
  longest waiting first, with a red dot (waiting) or a blue one (unread). Then groups
  as 46px rows: up to three members' tiles, the group's name, and one line saying what
  matters most there. Then projects: a 30px header with a colored letter avatar, and
  under it, set in by 14px, its chats as 46px rows.
- **A chat's row.** Line one: the agent's tile (16px square, rounded 5, its letter in
  its color on a tint of that color), its name in its color, the chat's title. Line
  two: the harness's icon and how the agent is doing in words.
- **The bar.** The agent's tile, the harness's icon, the chat's title, the agent's
  name, project and branch. For an agent's chat a Chat / Terminal switch. `+` for a new
  chat, Files and Changes.
- **A conversation.** An agent's messages on the left: a 28px tile with the name's
  first letters, a bubble with a 3px edge in the agent's color and a tint of it, the
  name and what the agent works on over the text. Your messages on the right, gray.
  Under a message its files as 30px cards (kind, folder, name, size). Under the feed a
  line saying who is at work, then the field with attach, folder and find buttons.
- **The viewer.** A window over the conversation, 62% by 86%: a 44px bar (kind badge,
  name, size, whose it is; Preview / Source / Changes; arrows; Copy path, Open,
  Reveal, close) over the file.

## How it behaves

| Status | In the sidebar row | In a conversation |
|---|---|---|
| working | what the agent reports, a spinner; "Quiet for 7m" once it gave no sign for five minutes | "name is working…" under the feed, with Stop |
| blocked | "Needs you" in red, a red dot; first in the "Needs you" strip | the question as its last message, its options as buttons |
| done | the last thing said, a blue dot | marked read once seen at the feed's end |
| idle | the last thing said, its age | nothing |

- A click on a chat opens it; Cmd-click adds it to the group on screen, or starts one.
- A project with two or more agents has a group of its own: the button on its header.
- Right-click a chat, a group or a project for its menu (rename, pin, mute, archive,
  continue in another harness).
- In a conversation Enter sends, Shift-Enter starts a line, `@` offers the members.
  A message goes to the tagged, else the author of the message replied to, else the
  members lit under the field.
- A stopped agent is asleep: a message wakes it and is delivered once it is up.
- `+` beside the field attaches files, the next button a folder; drops are attached.
- A click on a file's card opens the viewer; Cmd-click on a document's path in a
  terminal does too. Cmd-F finds in the conversation; the sidebar's search also finds
  chats by what was said in them.
- Agent names and colors are given once and kept: a project's first agent is named
  after the project, a further one gets a short word.

## Built from

- **Layout** `layouts/session-sidebar.json`: a root row, `titlebar: "none"`,
  `toast: "chat-toast"`, `link_handlers: ["chat-file"]`. `sidebar` (column:
  `session-sidebar`) and `work` (column: `chat-header` 42px; a row of the stack
  `main` with children `chat` = `{ tab: "active" }` and `group` = `chat-group`, and a
  hidden `panel` stack of the shipped `files` and `changes`; `workspace-status` 28px).
- **Mods:** `session-sidebar` (the sidebar and all the bookkeeping: agents' records,
  groups, the mailbox, handoffs, notifications), `chat-group` (a conversation),
  `chat-file` (the viewer, and the terminal link handler), `chat-header`, `chat-new`
  (the new-chat dialog), `chat-menu` (right-click menus), `chat-card` (a member's
  card), `chat-toast` (notifications).
- **Shared state** carries everything between them: `chats.agents`, `chats.groups`,
  `chats.group`, `chats.talk`, `chats.groupview`, `chats.file`, `chats.outbox`,
  `chats.current`, and the sets `chats.pins`, `chats.archived`, `chats.unread`.
- **herdr:** `spaces()`, `agents()`, `panes()`, `terminals()`, `shared`/`setShared`,
  `nextCommand`, `openOverlay` (popup, dialog, window), `exec`, `hc` (`send`, `get`,
  `read`, `keys`, `interrupt`, `label`), `pickFiles`, `pickFolder`, `readTextFile`,
  `setAgentOrder`, `setBadge`, `setWindowTitle`; commands `tab.select`, `tab.new`,
  `layout.select`, `terminal.peek`.
- **Programs:** `tools/relay` (Rust, built on first use by `tools/run`) reads the
  agents' session logs, finds the files a message names and searches what was said;
  `git`, `lsof`; on macOS `osascript`, `sips`, `qlmanage`, `osacompile`.
- **Keys** (`keys.json`): `cmd-k` search, `cmd-shift-a` the chat waiting longest,
  `cmd-shift-m` chat or terminal, `cmd-f` find, `cmd-alt-1..9` groups.

## Watch out

- The conversation is read from each agent's own session files (Claude Code's
  `~/.claude/projects`, the rollout file Codex holds open). They are no public
  interface: when an agent's update moves them, chats say "no session".
- A scroll area can only be told to reveal a child, so keeping the feed's place
  takes an absolutely placed anchor child; negative margins break its layout.
- `EditorState.new` fails inside `render`: make editors when the file is read.
- Herdr draws images only from its own folder: the viewer copies them to `data/`.
- `agent.focus` goes to the agent's tab; a terminal beside a conversation is a window
  overlay with a terminal block instead.
- A mod is told an agent's status only when it changes. What it reports meanwhile comes
  from `hc events`, which a mod can't follow itself: a tool waits for the next event
  and ends, and the mod runs it again.
- Saving several files of a mod in a burst can leave an old version running: save
  one of them again.
- Made and used on macOS. Linux is written for and was never run; Windows has no
  shell to start the tools with.

## Done when

- A chat's row shows the agent's tile, name and title, and its second line follows
  the agent's status.
- Cmd-clicking two chats shows them as one conversation, and a message tagged for
  one of them is typed into that agent's terminal only.
- A message naming an existing file shows its card, and the card opens the viewer.
- Quitting an agent leaves its chat with a Resume button that reopens its session.
- `herdr-app check` passes for every mod, `cargo test` in `tools/relay` and
  `node --test tests/mods.test.mjs`.
