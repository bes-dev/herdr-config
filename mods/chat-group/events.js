// What herdr-core says changed about the terminals, as it happens: `next()` waits for
// the next changes ([{ terminal, type, state, msg, at }]; none when nothing came for a
// while). tools/relay follows `hc events` for it: a mod can only run a program and wait
// for it to end. A change between two waits is missed, so what listens here also looks
// by the clock, slowly.

import { exec, appHome } from "herdr";

export async function next() {
  const done = await exec(`${appHome()}/tools/run`, ["relay", "events"], { timeout: 60000 }).catch(() => null);
  return done && !done.code ? done.stdout.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : null;
}
