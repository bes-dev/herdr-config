// System notifications for when Herdr isn't in front: the chat, its project and the
// last thing said. On macOS through a helper app built here with what macOS ships (see
// notifier.applescript): a click on one goes to its chat. Elsewhere through
// `notify-send`, where the desktop has it: told, with no way back to the chat.

import { appHome, exec, readTextFile, writeTextFile, window } from "herdr";

const here = (file) => `${appHome()}/mods/session-sidebar/${file}`;
const made = (file) => `${appHome()}/notifier/${file}`;
const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

// The helper, built on first use and again when its source changes.
async function helper() {
  const [source, built] = await Promise.all([readTextFile(here("notifier.applescript")), readTextFile(made("built.applescript"))]);
  if (source !== built) await exec("sh", [here("build-notifier.sh"), made("Herdr Chats.app"), here("notifier.applescript")]);
  return made("Herdr Chats.app");
}

export async function post({ title, subtitle, body, terminal }) {
  if (window()?.platform !== "macos") return exec("notify-send", ["-a", "Herdr", [title, subtitle].filter(Boolean).map(oneLine).join(" · "), oneLine(body)]);
  const app = await helper();
  // What a click runs; it has no PATH of ours, so herdr-app goes by its full path.
  const herdr = (await exec("which", ["herdr-app"])).stdout.trim();
  const go = `'${herdr}' do agent.focus --terminal ${terminal}; open -a Herdr`;
  await writeTextFile(made(`post-${Date.now()}`), `${[title, subtitle, body, go].map(oneLine).join("\n")}\n`, null);
  await exec("open", ["-n", "-g", app]);
}
