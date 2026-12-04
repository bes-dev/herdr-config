# This setup

The window is a messenger for agents. The shown layout is `session-sidebar`.

- A project is a space; a chat is a tab with one agent. Several chats per project.
- `mods/session-sidebar` draws the sidebar: search, a "Needs you" strip (blocked or
  unread chats from every project, longest waiting first), projects with their chats
  (title, last message, time), an Archive shelf at the bottom.
- `mods/chat-menu` is the right-click menu of chats, groups and projects; its items come in props.
- `mods/chat-toast` draws notifications (the layout's root `toast`). Herdr posts
  "<Agent> finished" / "<Agent> needs you" with an `agent.focus` action and
  "space / tab" as the body; the toast shows the chat instead: its title, project
  and last message, from shared `chats.info` (terminal -> { title, project, preview }),
  which the sidebar writes. The toast's size is Herdr's (about 300x62); a mod.json
  overlay size is ignored for it.
- `mods/chat-header` is the bar over the work area (in place of the shipped tab bar):
  the chat on screen, its project and branch, new chat, Files/Changes. It reads the
  chat's name from shared `chats.current`, which the sidebar writes.
- The person's choices live in shared state: sets `chats.pins`, `chats.archived`,
  `chats.unread`, `chats.folded`; maps `chats.snoozed` (id -> { until, at }) and
  `chats.seen` (id -> when last opened).
- Archive: by hand, or by itself for an idle chat nobody opened for 7 days (not in
  pinned projects). An archived chat comes back when its agent is blocked or done.
- The last message comes from the agent's session log: Claude Code through
  `~/.claude/sessions/<pid>.json`, Codex through the rollout file its process holds
  open (`lsof`). Other agents are read from the screen (`hc read`): elmee marks an
  answer's first line with `●` at the start of the line. Looked up only when an
  agent's state changes, the window shown or not. A chat whose agent should have a
  session we can't find says "no session": that agent's files changed.
- Quick reply is the shipped `terminal.peek` (chat menu: Peek).
- Keys: `cmd-k` search, `cmd-shift-a` the chat waiting longest, `cmd-1..9` agents in
  sidebar order, `cmd-e` the Files/Changes panel.
- Agents on other machines are read through copies of their logs (see Agents on other machines).

## New chats, worktrees, the narrow sidebar

- `mods/chat-new` is the new-chat dialog (a project's +, its menu, the header's +):
  pick the agent, type the first message. The message waits in shared
  `chats.outbox` and `session-sidebar/outbox.js` types it (`hc send`) once the new
  agent reports idle. It isn't passed as `tab.new`'s `task`: that becomes an
  argument, and elmee given a prompt answers it headless and exits.
- A repo's worktrees are spaces in Herdr; `session-sidebar/repos.js` asks git which
  checkout each space is in and the model lists a worktree space's chats inside
  the project of the repo's own checkout, each with its branch. The project menu
  opens Herdr's worktree dialog ("New chat in a worktree"); a worktree chat's menu
  removes its worktree.
- Narrower than 160px the sidebar is a rail: each project's avatar, then its chats
  as their agents' icons, and a button on top that widens it again.

## System notifications

Herdr's own notification (`chat-toast`) is inside its window. When Herdr isn't in
front, `session-sidebar/notify.js` also posts a system notification for an agent
that finished or needs a reply. What follows is macOS; elsewhere it runs
`notify-send` (no click back to the chat), and where that is missing, nothing.

- The helper is `~/.config/herdr-app/notifier/Herdr Chats.app`, built on first use
  by `build-notifier.sh` from `notifier.applescript` with `osacompile` and
  `codesign` (both ship with macOS), and rebuilt when the source changes. It has to
  be an app: macOS shows a notification under the posting app's name and icon and
  starts that app again on a click. `notifier/` is ignored by git.
- Posting: a `post-<time>` file beside the app (title, subtitle, body, a shell
  command) and `open -n -g` on the app. Started with nothing pending, which is what
  a click does, the app runs the command kept from the last post: `herdr-app do
  agent.focus` for that chat, then `open -a Herdr`.
- The first notification makes macOS ask to allow them for "Herdr Chats".

## Agents

A chat is an agent's. An agent has a name and a color, belongs to its chat's project and outlives
the harness it runs in: it can be stopped and woken, and moved to another harness,
and stays the same member of its groups. After a reboot (or logout, or a core crash)
Herdr gives each terminal a shell in its folder and never runs its command again;
quitting a harness leaves a shell too.

- The record is shared `chats.agents` (tab -> { name, color, title, program, sessions }),
  kept by `session-sidebar/agents.js`. A tab's id survives a reboot, so it is the
  agent's id. `sessions` are the harness sessions it has lived in, oldest first:
  { key, harness, log, resume }. `resume` is the harness's own command line with that
  session: `claude ... --resume <id>` (from `~/.claude/sessions/<pid>.json`),
  `codex ... resume <id>` (the rollout file the process holds open), `elmee ...
  --session <file>` (its open session file). Sessions are looked up with the rest of
  the feed: when an agent's state changes. Closing the chat ends the agent: its record goes.
- The name is the project's for the project's first agent: what the person knows it
  by. A further one gets one short word from a list in `agents.js` (trees and birds:
  `alder`, `wren`; no person's name, program's or color's), the first nobody goes by,
  numbered once all are taken. Given once and kept, whoever comes and goes; never
  "herdr 2". It says nothing of what the agent does: the chat's title says that, and
  stands beside the name. "Rename agent" in its chat's menu (typed in its row) renames it everywhere
  ("": named as a new agent would be). Names given here in an earlier way (numbered, or
  a bare word for a first agent) are given again once, kept track of in shared
  `chats.naming`; the person's own are left alone.
- An agent looks the same everywhere, so a group's member is recognized as its chat:
  its tile (its name's first letter, in its color) and its name in its color are on its
  chat's row in the sidebar (the harness's icon under the tile), in the bar over its
  chat (`chats.current` carries `name` and `color`), on its card and on what it says in
  a group. A chat that is no agent's shows its program's icon.
- The color is a theme color (`ansi1..6`) given once and kept: the one fewest agents
  have, counting the agents of its own project first, so those differ while there are
  colors left. Never worked out from the name or the place in a group: both would
  change it, or make two alike, as agents come and go.
- Stopped: a chat with a record and no running harness is shown as the chat it was,
  with a Resume button that types its last session's command into the shell
  (`hc send`). Several at once get a "Resume all" line on top. Nothing is woken by
  itself after a reboot: that would start every agent, with whatever permissions its
  command line carries, unasked. The right-click menu forgets the agent, leaving a plain terminal.
- The mailbox is shared `chats.outbox` (`session-sidebar/outbox.js`): a message for an
  agent that isn't up yet, typed once that agent reports idle; given up after two
  minutes. A new chat's first message, a message to a sleeping group member, and the
  note for a harness taking an agent over all go through it. It is carried by the
  sidebar's 2 s timer, not by drawing: Herdr may be out of sight by then.
- Another harness (`session-sidebar/handoff.js`; the chat menu's "Continue in ...",
  offered for the harnesses whose sessions we read): `relay brief` condenses the agent's
  sessions into `handoffs/<tab>-<time>.md`, the running harness is ended (`kill` of the
  terminal's foreground process: the shell under it stays), the other one is typed into
  the shell once the shell has the terminal again (a harness on its way out swallows
  keys), and the mailbox tells it to read the brief. The note is in a `<handoff>` tag,
  so it isn't the person's message in the chat. The new session follows the old ones in
  the record; a group shows "<name> continued in <harness>" where it begins. The state
  of a move is shared `chats.moves`; one that hasn't got there in a minute is given up.
  Sessions aren't converted: their formats are private to each harness, and the brief
  carries the conversation, not the tool output.
- `programs.json` gives elmee a `run`, so the new-chat menu offers it.
- A harness may greet a start with a dialog of its own (Claude Code's tips) while
  reporting idle: a message typed then is lost. Nothing here can tell.

## Platforms

This is made and used on macOS, and nothing of it was run elsewhere. What only macOS
has stays optional: a program of macOS (`osascript`, `sips`, `qlmanage`, `open -R`,
`osacompile`) is called only behind `window()?.platform === "macos"`, with what
another system has in its place where there is something (`notify-send`, `pdftoppm`,
`xdg-open`), and a failure of either is caught and said in words, never a broken view.
A new part that needs macOS goes into README's Platforms table.

## Tools

`tools/<name>` is a Rust crate of this setup; `tools/run <name> <args>` runs it. It is
built on first use, and again when its source changes, into `tools/bin` (ignored by
git), in the background: `run` exits 75 meanwhile and 76 when the build failed
(`tools/bin/<name>.log`), and the mods say so. Cargo works in a temporary directory
removed after the build, so no `target/` grows here; a crate keeps to few dependencies,
since each build is a full one. For work on a crate, give cargo a target directory
outside this folder (`CARGO_TARGET_DIR`).

- `relay` reads session logs (Claude Code, Codex, elmee, told apart by a line's
  shape). `relay read <log> [--from BYTES]` prints the messages as JSON lines
  ({ who, text, at, steps, files, cut }) and a last line about the read ({ size, mtime,
  steps, files }); `files`: what the tool calls before a message wrote; `--from` gives
  only what the log has grown by; `seen` (beside `files`): what the tool calls read.
  `relay stat [--cwd DIR] <path>...` says of each path whether it is a file, where and
  how big ({ path, file, size, mtime }, else { path }). `relay attach --cwd DIR
  [--touched FILE]... <message>...` gives the files each message ({ text, files } as
  JSON) is about: see Files. `relay grep <words> <log>...` finds the logs that say the
  words. `relay events` waits for herdr-core's next events: see Events. `relay brief <log>...`
  condenses an agent's sessions: the person's requests and the agent's closing answer
  to each, the latest three whole, older ones cut short while they fit, then the files
  the agent changed. Both mods read logs through it: the group view (`transcript.js`)
  and the sidebar's last message (`feed.js`). Its tests: `cargo test` in `tools/relay`.

## Files

A message's files are cards under it in a group; a click opens the viewer.

- `chat-group/files.js` asks `relay attach` for them, per member and for the messages
  on screen, again every 20 s: the files the agent wrote before the message (`files`
  of the transcript, from the log's Edit/Write calls and Codex patches) and the paths
  its text names. A written file that is gone stays, struck out. A written one says
  how much the agent changed (`delta` of the transcript: lines the Edit/Write calls
  put in and took out, a patch's `+` and `-` lines); over several, their sum.
- The person attaches files and folders to a message: the `+` and folder buttons beside
  the field (`pickFiles`, `pickFolder`), or a drop on it; ten at most. They wait over
  the field as cards with an ✕ and are part of the group's draft. Sent, they are their
  paths after the text (`address.js`: `attaching`, `detached`):
  `Attached:` and one `` - `path` `` to a line. That is what an agent reads and what is
  in its log; the feed cuts it from the text and draws the files. `relay attach` keeps
  what was named in `files` also when it is gone, and says of a folder that it is one
  (`dir`). A folder, and a file the viewer has nothing to show of (archives, sound and
  film, programs, databases: `CLOSED` in `look.js`), is a card that opens nothing.
- A picture pasted into the field (the textarea's `paste_other`: a paste with no text)
  is written to `data/chat-pasted/<time>.png` by `tools/clipboard-image` and attached.
- A message that failed (`state: "failed"` of a pending one) offers to be written again:
  its text, files and recipients go back into the field and the pending one is dropped
  (`Conversation.drop`). "Forward" sets the reply to that message with `forward: true`:
  it goes to the members lit, not to its author, quoted as a reply is, and needs no text
  (`unquoted` reads a message that is its quote alone).
- `chat-group.export` (the palette, a group's menu) writes the conversation as read
  here to `data/chat-exports/<title>-<date>.md` and opens it in the viewer.
- A card opens here or in the system's program: a click previews (`chats.file` and the
  viewer), Cmd-click or the arrow at its end runs `open` (`xdg-open`, `start`), and a
  click on what the viewer has nothing to show of does that too. A right-click opens
  `chat-menu` with both, Reveal (macOS) and Copy path; for those the menu mod has two
  more steps, `["exec", program, args]` and `["copy", text]`. Herdr's calls take plain
  data only and throw when given anything more: the view's context goes to `copy`
  alone (a test in `tests/` holds this; in v1.4.0 every command of the menu failed).
- What counts as a name and which file it is, is `tools/relay/src/attach.rs`, with its
  tests. A name is a word with an extension or a slash, or a known plain name
  (Makefile), outside fenced code; in backticks, quotes or a link's target it may hold
  spaces; `:12`, `:12:3`, `:12-40` and `#L12` name a line; addresses, versions,
  patterns (`*.rs`) and placeholders are none. It is looked for, in order: as a full
  path or from `~`; from the member's folder (`folder` of the view's member: its
  terminal's cwd, none on another machine) and its repository's root; as the end of
  the path of a file the agent wrote or read (`files` and `seen` of its messages,
  passed as `--touched`); as the end of a path in the project (`git ls-files` with
  untracked files, without ignored ones; outside a repository a bounded walk): the
  only one, else the one strictly nearest the folder, else none; last, beside a file
  the agent touched. Only what is a file is one.
- `mods/chat-file` is the viewer, opened as a window (`key: "chat-file"`): it stays
  while the person talks and is moved by its bar. What it shows is shared `chats.file`
  ({ files: [{ file, line, by, color, note }], at }): the feed puts all its files
  there, so the arrows go through the conversation's. By kind (`kinds.js`): Markdown
  rendered or as source, CSV/TSV as a Markdown table, text in the editor with its
  syntax and the named line selected, images, a PDF's pages, a `git diff HEAD` of the
  file when there is one; a file that isn't text shows what Quick Look gives.
  It looks at the file every 2 s and follows it.
- Herdr draws images only from its own folder, so `chat-file/pages.js` keeps copies in
  `data/chat-files/<file and mtime>/` (ignored by git), thrown away after three days:
  the image, a PDF's pages eight at a time (`tools/pdf-pages.js`: PDFKit through
  `osascript`; `pdftoppm` off macOS), a Quick Look thumbnail (`qlmanage`).
- An editor can't be made while drawing (`EditorState.new` fails in `render`): the
  viewer makes its editors when the file is read.
- An image is given the room of its own pixels unless told a size: `image(path).w_full()`
  draws it at the width there is and leaves the rest of that room empty under it (a
  PDF's pages stood a screen apart). So the viewer asks `file` for each picture's shape
  (`shapes()` in `pages.js`) and sets width and height itself, from the width it has
  (`on_size_change`). A page is 880 px wide at the most, centered, 14 px from the next.
- `chat-file/link.js` handles Cmd-clicks on documents in terminals (the layout's root
  `link_handlers`, the mod's rules in `mod.json`: Markdown, PDF, images, CSV); code
  files are left to the editor Herdr would open. `mod.open chat-file` (the palette's
  "Show the last file viewed") shows what `chats.file` last held.

## One chat as a conversation, finding, a quiet agent

- Shared `chats.talk` (the bar's Chat / Terminal switch, `session-sidebar.talk`): with
  no group on screen and an agent's chat current, `settle()` describes a view of one
  (`chats.groupview`: { id: "chat <tab>", solo: true, members: [that chat] }) and the
  `main` stack shows `group`. The chat-group mod goes by the view's `id` (a group's, or
  a chat's), so drafts, the read state and the feed's place are per chat too. With one
  member the "To" row is left out.
- "Terminal" under a message opens that member's terminal in a window overlay (a
  layout of the shipped `peek` mod as its bar over a terminal block), beside the
  conversation; asked for again it closes. Not `agent.focus`: that goes to the tab.
- Finding: `relay grep <words> <log>...` looks through session logs. The sidebar runs it
  over every chat's logs once the typing rests (three characters or more) and lists
  the chats that said the words, with the place; opening one sets `chats.talk` and
  hands the words on in shared `chats.find` ({ chat, words }). In a conversation `chat-group.find`
  (`cmd-f`, the button beside the field) brings up a field over the feed: the messages
  that have the words, Enter to the one before, `TextView.highlight_range` on them.
- Events: herdr-core says what changes about a terminal as it happens (`hc events`: a
  state, what the agent reports it is at, a turn), for local terminals and for those on
  other machines. A mod can only run a program and wait for it to end, so `relay
  events` waits for the next change, gives it with what else changes in the 200 ms
  after, and ends; `events.js` (one in each mod that listens) calls it again. The
  sidebar follows an agent's change at once this way (its last word, the copy of a
  remote log, the message that waited for it), and the conversation reads a member's
  log when that member reports. What changes between two waits is missed, so both also
  look by the clock, slowly (10 s and 4 s): events make it prompt, the clock keeps it
  right. A mod's own `agents()` tells a state's change but not what is reported
  meanwhile; that is what the events add.
- Quiet: `session-sidebar/pulse.js` keeps when each working agent last gave a sign, from
  those events. Five minutes without one: the row says "Quiet for Nm", and so does the
  line under a conversation. It says how long, not why.
- Unread: a chat that isn't read shows how many of its agent's messages came since it
  was last opened (`news`: the times of the log's last 40 messages, which the feed
  reads with the last word, against `chats.seen`), when that is more than one.
- Do not disturb: shared `chats.hush` (the bell beside the search field). The sidebar
  posts no system notification and `chat-toast` closes a notification about an agent
  at once. Herdr plays its sound itself; no mod can stop that.
- Keys in a conversation are commands the view listens for: `chat-group.jump` (Cmd-J,
  what the jump button does) and `chat-group.reply` (Cmd-R: the reply is set to the last
  thing an agent said). Both are in the palette too.
- The bar over the chat (`chat-header`) knows its width (`on_size_change`, divided by
  the zoom): under 760 px the panels are icons and the agent's name is left out, so the
  title stays. Found at 160% zoom, where the title had gone.
- Tests of what needs neither Herdr nor a window are in `tests/mods.test.mjs`
  (`node --test tests/mods.test.mjs`): tags, quotes, attached paths, a question read
  off a screen, a file's kind. A module is loaded with its Herdr imports cut out.

## Agents on other machines

A space on another machine (`spaces()[i].machine`) is a project like any other; its
agents' addresses name the machine ("vps/t7"). `hc` reaches them as it reaches local
ones, so status, sending, questions and the terminal need nothing. What is read from a
file does:

- `session-sidebar/feed.js` looks a session up where the agent runs: `readTextFile` and
  `exec("lsof")` with `on`, that machine's home asked for once. So a process there is
  never matched with a session here.
- Its log is read from a copy: `data/remote-logs/<machine>/<path>` (ignored by git; one not added to for a month is
  thrown away),
  brought up to date by `tools/mirror <machine> <file there> <copy here>`: `hc exec
  --on` with `tail -c +N`, appended to the copy, so bytes arrive as they are; the first
  time the file's last 4 MB, with where the copy begins noted in `<copy>.from`. The
  session's record keeps `log` (the copy), `on` and `source`; everything that reads a
  log reads the copy and knows nothing of this.
- `session-sidebar/mirror.js` runs it: when the agent's state changes (with the rest
  of the feed), and while it works whenever it reports (herdr-core's events reach here
  for terminals on other machines too), three seconds apart at the least.
- A chat on another machine carries `machine`: shown on its row, in the bar ("on box")
  and in a conversation's tag. `folder` is none for it: no file cards, no viewer.
  "Continue in …" isn't offered: the brief would have to be written there.
- To try it: `demo/shoot --keep && demo/remote` (Docker). The container runs an sshd
  and is added with `hc machine add --via 'ssh -p 2222 -i <a key made for it> …'`:
  real ssh, nothing of `~/.ssh` touched. Its agent is `demo/agent … talk`, which
  answers what is typed to it. `demo/remote slow <ms>` delays every packet (`tc
  netem`), `cut` and `back` freeze the container and let it go on, `off` removes it.
- Two things learned there. A hidden Herdr window doesn't draw, so nothing a mod does
  in `render` happens: to watch the demo from a script, ask it for a frame (`herdr-app
  shot`) as you go. And a status report with `msg` after the state (`state=working:
  app=…:msg=…`) is taken as the first report of a terminal but not as a later change:
  the stand-in reports the bare state when it turns to work.

## Groups

Several chats as one conversation, from any projects. A group is a view: its chats
stay in their projects. It stays as a row on top of the sidebar until its x deletes
it or it has one chat left.

- Cmd-click a chat adds it to (or takes it out of) the shown group; without one it
  starts a group with the chat on screen. Right-click a group's row for its menu:
  pin (`pinned` on the stored group; pinned groups come first, and `cmd-alt-1..9` follow
  that order), rename (typed in the row; the menu asks with `session-sidebar.rename-<group>`), delete.
- `mods/chat-group` is the conversation, the `group` child of the layout's `main`
  stack; the sidebar switches the stack with `layout.select` (a click, not a file edit).
  Its files: `transcript.js` (one log as messages), `conversation.js` (the members'
  transcripts as one timeline, with what was sent from here until the logs have it),
  `address.js` (tags and quotes: who a message is for, what of it is sent), `look.js`
  (how a message looks), `state.js` (the shared state it reads), `place.js` (where the
  feed is scrolled to), `draft.js` (what was being written, per group), `main.js` (the view).
  The first three have no UI and run under node with `exec` stubbed.
- A project's own group is stored under the project's id with `project: true` once it
  is opened (the button on the project's header, "Open project chat" in its menu). Its
  `chats` are worked out on every render (`crew()`: the project's agents, running or
  stopped, not archived, with its worktrees'), so it follows the project; it goes when
  fewer than two are left. It has no row on top: its members are listed under the
  project's header, lit while it is on screen. Cmd-click and the x don't change it.
- Who is who: a member has its agent's name and color (a chat that is no agent's: its
  program's name, a color by its place): on its name, the edge and tint of its messages,
  its tile (square, the name's first letters), its name on messages sent to it and on
  quotes of it. Color is never the only sign. Beside the name is `tag`: the chat's
  title, with the project where the members' projects differ; the harness's icon is on
  the tile and the chips only where the members' harnesses differ. The same tag is in
  the `@` suggestions and the chips' tooltips.
- One row for a chat everywhere (`chatRow` in `session-sidebar/rows.js`): under its
  project, and under the group on screen as its member (its project's header, in the
  project's own group). Line one: the agent's tile and its name in its color (who
  the messages and the field's "To" name), then the chat's title, which says what it
  works on; line two: the harness's icon and how it is doing in words (what a working agent reports, "Needs you", else the last thing
  said). Chats are set in from their header, so a project and its chats aren't one
  level. A member differs only in what a click does, in being dim with a crossed bell
  when muted, and in counting what it said unheard. In the feed nothing turns for the
  agents at work but the line under it. One sender's messages
  in a row stand close together under one name; days are parted by a line.
- Messages come from the logs of each member's sessions (`sessions`, from its agent's
  record), read by `tools/relay`. `chat-group/transcript.js` reads what a log has grown
  by (a working agent's every 1.5s, any other for 8s after its state changes or it is
  written to; only the session an agent is in grows) and adds every text as a message
  of its own, with the tool calls made before it counted as steps; a message is never
  changed once shown.
  elmee's log has no times: what is there on the first read is as old as the file.
  An agent without a readable log is a member that shows no messages.
- A stopped member is asleep: its history is there, it is offered as a recipient, and
  a message to it wakes it (its `resume` typed into its shell) and waits in the mailbox
  until it is up; the message stays `…` meanwhile and fails after two minutes.
- What the person says is read from the logs too, so what was typed in a terminal
  shows as well; one text in several logs within 20s is one message to several.
- Sending is `hc send`. It goes to the tagged members (`@name`, `@all`; tags in front
  are cut from the text; an `@` inside a word, as in an address, is no tag), else the
  author of the message replied to, else the members lit under the field (the ones
  written to last; before any, the member heard from last). A click on one writes to it alone;
  a Cmd-click adds it to, or takes it from, the ones lit. A reply to an agent's
  last message goes without a quote: the agent knows what it just said, and a quote
  would only cost it tokens. Any other reply is sent with what it answers quoted whole
  (2000 characters at the most): an earlier message, what the person picked out of one,
  another agent's. The agent's own words are quoted bare (`> text`): it knows them, and
  not the name it goes by here, which would read as somebody else's. Another agent's
  are quoted as `> name (another agent): text`. Read back, a bare quote is the
  recipient's own message and a named one that member's (or, of one that is no member
  of this conversation, shown by the name alone); `name: text` is how the view notes a
  quote itself and how messages sent before had it. A leading quote in a sent message
  is drawn as the reply's bar; a click on it goes to the message it is of.
- A sent message is read back from the log, so a reply sent without its quote would
  lose its bar once it is there. `chat-group/replies.js` keeps what it answered, by the
  recipient and the time the log gives the message (localStorage, the latest 2000, one
  memory for every conversation, so the bar is there in a group, in the project's chat
  and in the agent's own): put there when the log confirms the message, looked up for every
  message of the person's that has no quote of its own. A log without times (elmee)
  gives nothing to keep it by: there the bar is gone after a restart.
- The sidebar lists the shown group's members under its row (a chevron on the row says
  whether it is open): a click goes to the last thing the member said in the group
  (`chat-group.member-<n>`, a command the view listens for), the pointer resting on it
  shows its card beside the sidebar (`mods/chat-card`, a window overlay: it takes
  neither the keyboard nor clicks elsewhere, and closes when the pointer leaves),
  right-click is the chat's menu, which for a member also mutes it in the group, takes
  it out and names the agent (`session-sidebar.rename-<chat>`: typed in its row). A
  group's row shows its first members' tiles and one line: who waits for the person,
  else who is at work, else the last thing said and by whom.
- A group on screen is a chat of its own: the bar over the work area (`chat-header`)
  names it and says how its members are doing, with the way back to one chat, in place
  of the tab under it. The sidebar tells the bar through shared `chats.current`
  ({ title, project, group }); the view has no header.
- The field is a textarea growing to 10 rows. The view's own key handler sends on Enter
  and adds a line on Shift-Enter. A tag being typed at the cursor (`@`, `@na`) is
  completed from the row over the field, the members heard from last first: the arrows
  choose, Enter or Tab takes, Escape puts the row away (once more: drops the reply).
  Files dropped on the field are named in it.
- A draft per group (`draft.js`, the mod's `localStorage`): the text, the message being
  answered and who it goes to, kept 400 ms after the last key and restored on coming
  back to the group or starting the app.
- Reply quotes the message, or the part of it that is selected. A click on the quote
  in a sent reply goes to the message it answers and lights it for a moment.
- A member's name is its agent's (see Agents); its tag is the name in one lowercase
  word. The sidebar hands the names to the view.
- A `TextView` keeps what it first drew under its id: give one id one text, always.
- The view reads logs only while the window is visible. A read is one run of `relay`:
  the log's new bytes (the first time its last 60 MB), tool output passed over. About
  20 ms for a 17 MB log. Claude Code's log also has typed lines that repeat messages
  without a time (`api-request-blob`): only `user` and `assistant` lines are messages.
- Kept cheap: a log keeps its latest 400 messages, a message shows 20,000 characters,
  the feed draws the latest 30 (as many more on "Show earlier", or on scrolling to its
  start; what is seen stays in place), is put together again only when
  a log grew or a send moved on, and typing redraws it only when the tags change.
- A message over 1,800 characters is shown cut ("Show all") unless it is a member's
  last one, came in while the group was open, or was unfolded: history can be scanned,
  and what is new is read whole. "Show less" cuts a whole one again and brings its start into view. One sender's messages are a run until five minutes pass.
- A message sent from the field shows at once and is marked `…` until `hc send` returns,
  `✓` once typed into the terminal, `✓✓` once the agent's log has it (then the log's
  message takes its place), `!` if `hc send` failed. A member without a log stays at `✓`.
- A blocked agent's question is its last message in the feed (`chat-group/question.js`),
  with a line over the field that scrolls to it: the dialog read off its screen (`hc read`, each poll while it is blocked), what the agent
  says it is about (`hc get`'s `status.msg`), and its answers. A menu is the block of
  lines around the cursor mark (`❯`), an option a line starting in the marked one's
  column; choosing one presses the arrows (`hc keys`), reads the screen again and
  presses Enter only when the mark is on that option. Without a menu: Enter and Esc.
  Anything typed (a reply, a password) goes through its terminal, one click from the
  card. A message isn't sent to an agent whose screen holds a menu: typed in, it would
  answer the question; when none of its recipients can take it, it stays in the field.
  A blocked agent with no menu on its screen (waiting for a usage limit to pass, for
  anything typed) is written to like any other: the chat is never a dead end. herdr-core
  refuses to type to a terminal that reports blocked ("typing would answer its
  dialog"), so the view reads its screen first and, with no menu there, sends with
  `hc send --force`. Keys (`hc keys`) and Stop (`hc interrupt`) are not refused.
  Claude Code past its limit first shows a menu (Stop and wait / Wait here, then
  continue automatically / usage credits / upgrade), edged on top with `▔`. Once
  it is answered the agent reports the state `error`, which mods see as `blocked`,
  until its next turn; its screen then has the message sent, `❯ <text>`, in the
  history over an empty prompt. `question.js` must not take that mark for a menu's
  cursor (it did until v1.4.3, and every message was refused): a mark with an empty
  prompt below it, or one inside the prompt's box between two rules, is no menu.
  `cx.notify()` while `render` runs throws and kills the view ("could not be
  re-rendered"): `read`/`see` run from render too, so they return whether to redraw.
- Every message has Terminal: to the chat's own tab, out of the group.
- The feed's place is `place.js`. It keeps its end in view (`following`) until the
  person scrolls away from it (wheel, or the scrollbar: a left release in the feed's
  last 18 px), and again once they scroll back or send something. Where they left the
  feed is kept (`kept`, its offset). `hold()` puts the feed where it belongs, the end
  or `kept`, and holds it there for two seconds: Markdown heights are guesses until
  measured, and a feed coming back on screen may have lost its place. It runs after new
  messages while following and on every return to the group.
  A scroll area can only be told to reveal a child, with the least movement. So `kept`
  is a child: the feed's last, absolute, at `top: kept`, as tall as what is seen;
  revealing it puts the offset exactly there. A child is brought to the top by going
  to the end first: revealed from below, it lands at the top (the unread line, a quoted
  message, a question). Earlier messages added over what is seen keep it in place by
  its distance from the end (`fromEnd`). Negative margins break a scroll area's layout.
  `offset()` and the sizes are host objects: `JSON.stringify` of one gives zeros.
- Unread: what agents say while the person isn't reading the feed's end (scrolled away,
  Herdr not in front, the group not shown) is unread. A line ("3 new messages") stands
  before the first of it and stays there, without its count once read, until the person
  sends something or the next unread comes. If the feed was at its end it goes to the
  line instead of on to the end. A round button over the feed's corner, shown whenever
  the end is out of view, carries the count: a click goes to the line, the next to the end.
- Under the feed one line is always there, so the feed doesn't move: who is working (one
  alone: with what it says it is doing, `terminals()[i].report.msg`, and Stop, which is
  `hc interrupt`), else how the field is used.
- Away from the group the view keeps drawing its last members, and each group's
  conversation is kept: coming back reads no log again.
- Saving a file of the mod restarts it: the feed is empty until the logs are read
  again (it says "Reading the conversation…"). That is what editing it looks like, not
  what switching chats does.
- The view reads a conversation it hasn't read even with the window out of sight; the
  polling after that waits for the window.
- Muting (`muted` in the group: chat -> since when; the bell on a member's row in the
  sidebar, or the member's chip at the right of the To row to unmute): the member's
  messages, and the person's to muted members only, are left out of the feed; it isn't
  offered as a recipient or in "is working"; its question still shows. What it said
  since is counted by the view into shared `chats.groupunread` and shown on its row and chip.
- A paste is logged by Claude Code inside `<pasted_content>` tags: unwrapped, or the
  message would pass for the harness's.
- What a member finished saying counts as read once it is shown with the feed at its
  end and Herdr in front: the view marks its turn seen as Herdr does when a terminal is
  looked at (`hc label <t> herdr.seen=<turn>`), so its chat isn't unread. Until then it
  counts as unread in the sidebar, the Dock badge included. A muted member's turn isn't marked.
- What the person writes to a working Claude Code agent is no `user` line in its log:
  it is an `attachment` of type `queued_command` with a human `origin`. `relay` takes
  it as the person's message.
- Shared state: `chats.groups` (id -> { chats: tab ids, name, muted }), `chats.group`
  (the shown one's id), `chats.groupview` (the shown one's members, written
  by the sidebar for the view).
- Keys: `cmd-alt-1..9` show a group (again: back to one chat).
- Mods can't import each other's files: what both need of a log is in `tools/relay`.

## The demo

`demo/shoot` takes the README's screenshots (`docs/`) without anything of the person's:
a second Herdr on a copy of the tracked files, with `HERDR_APP_HOME`, `HOME` and
`HC_SESSION` (a herdr-core of its own) under `/tmp/herdr-demo`. Its agents are
`demo/agent`: a script that reports a status as agents do (`OSC 7501`,
`state=working:app=claude-code:msg=...`), names its terminal and holds a session log
open where the harness it plays would. The logs are written by `shoot` in each
harness's format, so the sidebar and `relay` find and read them as they do real ones.
A group is shared state: `shoot` writes it while the demo app is down. `--keep` leaves
the demo running, `--dark` takes the pictures in the dark appearance (into a folder
of your choice: the README's are light). It is also the way to see a change on a clean setup: the first run
found a crash that the person's own window, with its recipients picked, never reached.

Two things keep its pictures whole. The demo's window is behind the person's and a
window that isn't seen doesn't draw, so before each picture `shoot` asks for frames
for some seconds (`settle()`): the mods find the sessions, name the agents and read
the logs as they draw. And Herdr's own notice of an update would be in a corner of
every picture: the demo is given `HERDR_RELEASES_URL` to nowhere, so none is offered.
