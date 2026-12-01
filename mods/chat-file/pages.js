// Pictures of a file for the viewer. Herdr draws images only from its own folder, so
// each is a copy under data/chat-files/<the file and when it was written>/, made once
// and thrown away after some days: an image itself, a PDF's pages, and for anything
// else what Quick Look shows of it.
//
// What macOS has is used there and asked of nobody else: PDF pages come from PDFKit on
// macOS and from `pdftoppm` (poppler) elsewhere; image formats Herdr doesn't draw are
// made PNG by `sips`, and Quick Look is asked, on macOS only.

import { exec, appHome, window } from "herdr";
import { mkdir, readdir } from "fs/promises";
import { ext } from "./kinds.js";

const CACHE = "data/chat-files";
const DRAWN = ["png", "jpg", "jpeg", "gif", "webp", "svg"]; // what Herdr draws as it is; others are made PNG
const DAYS = 3; // a copy older than this is thrown away
const WIDE = 1600; // px a page's or a glance's picture is wide

const mac = () => window()?.platform === "macos";

// A short name for one state of a file.
function key(file, mtime) {
  let hash = 5381;
  for (const c of `${file} ${mtime}`) hash = (hash * 33 + c.codePointAt(0)) >>> 0;
  return hash.toString(36);
}

// The folder of a file's pictures, as Herdr names it and as programs do; there from now on.
async function folder(file, mtime) {
  const dir = `${CACHE}/${key(file, mtime)}`;
  await mkdir(`${appHome()}/${dir}`, { recursive: true });
  return { dir, at: `${appHome()}/${dir}` };
}

const made = async (dir, at, start) => (await readdir(at)).filter((name) => name.startsWith(start)).sort().map((name) => `${dir}/${name}`);

// How tall each picture is for its width (1 where that can't be told: an SVG). Herdr
// gives an image the room of its own pixels unless told its size, so a picture drawn
// smaller would leave the rest of that room empty: the viewer sizes each by this.
export async function shapes(paths) {
  if (!paths.length) return [];
  const told = await exec("file", paths.map((path) => `${appHome()}/${path}`)).catch(() => null);
  const lines = told && !told.code ? told.stdout.trim().split("\n") : [];
  return paths.map((_path, i) => {
    const size = /(\d+) ?x ?(\d+)/.exec((lines[i] ?? "").replace(/^[^:]*:/, ""));
    return size ? Number(size[2]) / Number(size[1]) : 1;
  });
}

// Throws away the pictures of files not looked at for some days.
export const prune = () => exec("find", [`${appHome()}/${CACHE}`, "-mindepth", "1", "-maxdepth", "1", "-mtime", `+${DAYS}`, "-exec", "rm", "-rf", "{}", "+"]).catch(() => {});

// An image, as a path Herdr draws.
export async function picture(file, mtime) {
  const { dir, at } = await folder(file, mtime), kept = DRAWN.includes(ext(file)), name = `image.${kept ? ext(file) : "png"}`;
  if (!kept && !mac()) throw new Error(`A .${ext(file)} image is shown here on macOS only. Open it in its own program.`);
  if (!(await made(dir, at, "image.")).length) {
    const copied = kept ? await exec("cp", [file, `${at}/${name}`]) : await exec("sips", ["-s", "format", "png", file, "--out", `${at}/${name}`]);
    if (copied.code) throw new Error(copied.stderr.trim() || "This image can't be shown here");
  }
  return `${dir}/${name}`;
}

// A PDF's pages up to `upto`, as paths Herdr draws, and how many it has (unknown without PDFKit: null).
export async function pages(file, mtime, upto) {
  const { dir, at } = await folder(file, mtime), have = (await made(dir, at, "p-")).length;
  let total = null;
  if (mac()) {
    const done = await exec("osascript", ["-l", "JavaScript", `${appHome()}/tools/pdf-pages.js`, file, at, String(have + 1), String(Math.max(0, upto - have)), String(WIDE)], { timeout: 120000 });
    if (done.code) throw new Error(done.stderr.trim() || "This PDF can't be read");
    total = Number(done.stdout.trim());
  } else if (have < upto) {
    const none = () => { throw new Error("PDF pages need pdftoppm (poppler) on this system. Open the file in its own program."); };
    const done = await exec("pdftoppm", ["-r", "110", "-png", "-f", String(have + 1), "-l", String(upto), file, `${at}/p-${String(have + 1).padStart(6, "0")}`], { timeout: 120000 }).catch(none);
    if (done.code) throw new Error(done.stderr.trim() || "This PDF can't be read");
  }
  return { total, paths: await made(dir, at, "p-") };
}

// What Quick Look shows of a file it knows, as a path Herdr draws; none where it shows nothing.
export async function glance(file, mtime) {
  if (!mac()) return null;
  const { dir, at } = await folder(file, mtime);
  if (!(await made(dir, at, "")).length) await exec("qlmanage", ["-t", "-s", String(WIDE), "-o", at, file], { timeout: 10000 }).catch(() => {});
  return (await made(dir, at, ""))[0] ?? null;
}
