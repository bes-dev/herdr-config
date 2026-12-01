// A Cmd-click (Ctrl-click) on a document's path in a terminal opens it in the viewer.

import { openOverlay, setShared } from "herdr";

export function handleLink({ link }) {
  if (!link.path) return "pass"; // on another machine, or not found
  setShared("chats.file", { files: [{ file: link.path, line: link.line ?? null }], at: 0 });
  openOverlay({ mod: "chat-file", kind: "window", key: "chat-file", width: 0.62, height: 0.86 });
  return "handled";
}
