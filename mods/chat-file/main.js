// The viewer: a file an agent wrote or named, shown beside the conversation. Markdown
// as it reads (or its source), a table of values as a table, code with its syntax and
// the line that was named, an image, a PDF's pages, what changed in it since the last
// commit; of anything else what Quick Look shows. It is a window: it stays while the
// person goes on talking, and follows the file as the agent writes it.
//
// What to show is shared "chats.file": { files: [{ file, line, by, color, note }], at }
// (`file`: where it is; `by`, `color`: whose message it came with; `note`: what the
// agent did to it). The arrows go through `files`.

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, TextView, Editor, EditorState } from "gpui-base";
import { props, exec, appHome, readTextFile, closeOverlay, theme, settings, window, shared, setShared, home, checking } from "herdr";
import { ext, kindOf, language, table } from "./kinds.js";
import { prune, picture, pages, glance, shapes } from "./pages.js";

const STATE = "chats.file";
const WATCH = 2000; // ms between looks at whether the file changed
const READ = 2000000; // bytes of a file read as text
const SHOWN = 400000; // characters of it shown
const PAGES = 8; // a PDF's pages drawn at a time
const SHEET = 880; // px a page is wide at the most: wider, its text is larger than it reads well
const VIEWS = { view: "Preview", source: "Source", diff: "Changes" };
const TILE = { markdown: "ansi4", table: "ansi6", image: "ansi2", pdf: "ansi1", text: "ansi5" }; // a kind's color: theme colors

const stop = (_e, cx) => cx.stop_propagation();
const sized = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

export default class ChatFile extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.editors = {}; // view -> the editor showing it; made as the file is read: none can be made while drawing
    this.shown = null; // the file on screen: `${file} ${line}`
    if (checking()) return;
    prune();
    cx.timer.every(WATCH, (cx) => this.watch(cx));
  }

  close() {
    this.release();
  }

  release() {
    for (const editor of Object.values(this.editors)) editor.release();
    this.editors = {};
  }

  list() {
    return shared(STATE)?.files ?? [];
  }

  current() {
    return this.list()[shared(STATE)?.at ?? 0] ?? null;
  }

  // To the next file of the list, or the one before.
  go(by) {
    const { files, at } = shared(STATE) ?? { files: [], at: 0 };
    if (files.length > 1) setShared(STATE, { files, at: (at + by + files.length) % files.length });
  }

  // The file as it is on disk: { size, mtime }, or null when it is gone.
  async stat(file) {
    const done = await exec(`${appHome()}/tools/run`, ["relay", "stat", file]);
    const found = done.code ? null : JSON.parse(done.stdout.trim().split("\n")[0]);
    return found?.file ? found : null;
  }

  // Turns to a file: what it is, what there is to see of it.
  load(entry, cx) {
    const shown = this.shown = `${entry.file} ${entry.line}`, kind = kindOf(entry.file);
    this.release();
    Object.assign(this, { entry, kind, info: null, ready: false, text: null, diff: null, pics: [], tall: [], total: null, error: null, view: entry.line && kind !== "image" && kind !== "pdf" ? "source" : "view" });
    cx.spawn(async (cx) => {
      const info = await this.stat(entry.file).catch(() => null);
      if (this.shown !== shown) return;
      this.info = info;
      if (info) await this.read(shown, cx).catch((error) => { if (this.shown === shown) this.error = String(error.message ?? error); });
      if (this.shown !== shown) return;
      this.ready = true;
      cx.notify();
    });
  }

  // Reads what the file's kind shows; a file that doesn't read as text is shown as Quick Look has it.
  async read(shown, cx) {
    const { entry: { file }, info, kind } = this;
    const ours = () => this.shown === shown;
    if (kind === "image") {
      const drawn = [await picture(file, info.mtime)], tall = await shapes(drawn);
      if (ours()) Object.assign(this, { pics: drawn, tall });
      return;
    }
    if (kind === "pdf") return this.more(PAGES, shown);
    const text = info.size > READ ? null : await readTextFile(file).catch(() => null);
    if (text == null || text.includes("\0")) {
      Object.assign(this, { kind: "other", view: "view", ready: true });
      cx.notify();
      const seen = await glance(file, info.mtime);
      const tall = seen ? await shapes([seen]) : [];
      if (ours() && seen) Object.assign(this, { pics: [seen], tall });
      return;
    }
    const folder = file.slice(0, file.lastIndexOf("/"));
    const changed = await exec("git", ["-C", folder, "diff", "--no-color", "HEAD", "--", file]).catch(() => null);
    if (!ours()) return;
    this.release();
    this.text = text.length > SHOWN ? `${text.slice(0, SHOWN)}\n… (the rest is in the file)` : text;
    this.diff = changed && !changed.code && changed.stdout.trim() ? changed.stdout : null;
    if (this.view === "diff" && !this.diff) this.view = "view";
    this.editors = { source: this.editor("source", cx), ...(this.diff ? { diff: this.editor("diff", cx) } : {}) };
  }

  // A PDF's pages up to `upto`.
  async more(upto, shown = this.shown) {
    const drawn = await pages(this.entry.file, this.info.mtime, upto), tall = await shapes(drawn.paths);
    if (this.shown === shown) Object.assign(this, { pics: drawn.paths, tall, total: drawn.total });
  }

  // The file was written again, or is gone: what is shown follows it.
  watch(cx) {
    if (!this.entry || !this.ready || this.watching || !window()?.visible) return;
    this.watching = true;
    const shown = this.shown, was = this.info;
    cx.spawn(async (cx) => {
      const info = await this.stat(this.entry.file).catch(() => was);
      this.watching = false;
      if (this.shown !== shown || (info?.mtime === was?.mtime && info?.size === was?.size)) return;
      this.info = info;
      this.error = null;
      if (info) await this.read(shown, cx).catch((error) => { this.error = String(error.message ?? error); });
      cx.notify();
    });
  }

  // The views a file has: text kinds their source, a changed file its changes.
  views() {
    if (this.text == null) return [];
    return [this.kind !== "text" && "view", "source", this.diff && "diff"].filter(Boolean);
  }

  // The editor of a view; in the source the named line is selected.
  editor(view, cx) {
    const t = theme(), source = view === "source", text = source ? this.text : this.diff;
    const editor = EditorState.new({
      language: source ? language(this.entry.file) : "diff", value: text, readonly: true, soft_wrap: source && this.kind === "markdown",
      font_family: settings().font_family,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6,
        heading: t.ansi4, strong: t.ansi3, emphasis: t.ansi5, code: t.ansi2, quote: t.dim, list: t.ansi6, link: t.ansi4 },
    });
    const line = source ? this.entry.line : null;
    if (line) cx.timer.after(100, () => {
      const lines = text.split("\n"), start = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
      if (this.editors[view] === editor && line <= lines.length) editor.set_selected_range({ start, end: start + lines[line - 1].length });
    });
    return editor;
  }

  body(t) {
    const note = (text) => div().m_auto().px(24).text_size(12.5).text_color(t.muted).child(text);
    if (!this.entry) return note("No file to show. Click a file under a message, or Cmd-click a document's path in a terminal.");
    if (!this.ready) return note("Reading…");
    if (!this.info) return note("This file is gone: it was moved or deleted after the message.");
    if (this.error) return note(this.error);
    const scroll = (id) => v_flex().id(id).size_full().min_h(0).overflow_y_scrollbar();
    // A picture at the width there is for it (`most` at the most), as tall as its shape
    // makes it. A page is white where it is empty, and stands on the canvas as a sheet.
    const room = Math.max(200, (this.size?.width ?? 900) / settings().zoom - 32);
    const fit = (path, i, most) => { const wide = Math.min(room, most); return image(path).w(wide).h(Math.round(wide * (this.tall[i] ?? 1))).flex_none(); };
    const drawn = (path, i) => fit(path, i, SHEET).rounded(3).border_1().border_color(t.border).bg("#ffffff").shadow_sm();
    if (this.kind === "pdf") {
      const rest = this.total == null ? this.pics.length % PAGES === 0 && this.pics.length > 0 : this.pics.length < this.total;
      return scroll("pages").p(16).gap(14).items_center().bg(t.canvas).children(this.pics.map(drawn))
        .when(rest, (el) => el.child(h_flex().justify_center().child(button("more-pages", this.total ? `Show more pages (${this.pics.length} of ${this.total})` : "Show more pages", t,
          (cx) => cx.spawn(async (cx) => { await this.more(this.pics.length + PAGES).catch((error) => { this.error = String(error.message ?? error); }); cx.notify(); })))));
    }
    if (this.kind === "image") return scroll("picture").p(16).items_center().bg(t.canvas).children(this.pics.map((path, i) => fit(path, i, Infinity)));
    if (this.kind === "other") {
      return this.pics.length ? scroll("glance").p(16).items_center().bg(t.canvas).children(this.pics.map(drawn))
        : note(this.info.size > READ ? `${sized(this.info.size)}: too large to show here. Open it in its own program.` : "Nothing here can show this kind of file. Open it in its own program.");
    }
    if (this.view !== "view") return div().size_full().min_h(0).child(Editor.new(this.editors[this.view]).size_full());
    const text = this.kind === "table" ? table(this.text, this.entry.file) : this.text;
    return scroll("reading").px(28).py(20).child(TextView.markdown(`file-${this.shown}-${this.info.mtime}`, text).raw_html(false).selectable(true).text_size(14).text_color(t.foreground));
  }

  render(cx) {
    const t = theme(), entry = this.current(), files = this.list(), at = shared(STATE)?.at ?? 0;
    if (entry && `${entry.file} ${entry.line}` !== this.shown) this.load(entry, cx);
    const file = entry?.file ?? "", name = file.slice(file.lastIndexOf("/") + 1), folder = file.slice(0, file.lastIndexOf("/")).replace(home(), "~");
    const run = (program, args) => () => exec(program, args).catch(() => {});
    const platform = window()?.platform, mac = platform === "macos", color = t[TILE[this.kind]] ?? t.muted, views = this.views();
    return v_flex().id("chat-file").track_focus(this.handle).size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(12.5)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (e.key === "left" || e.key === "right") this.go(e.key === "left" ? -1 : 1);
        else return;
        cx.stop_propagation();
      })
      // The bar: the window is moved by it.
      .child(h_flex().h(44).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border).bg(t.chrome)
        .when(Boolean(entry), (el) => el
          .child(h_flex().h(22).px(5).flex_none().items_center().rounded(5).bg(/^#[0-9a-f]{6}$/i.test(color) ? `${color}33` : t.raised)
            .text_size(10).font_bold().text_color(color).child((ext(file) || "file").slice(0, 4).toUpperCase()))
          .child(v_flex().flex_1().min_w(0)
            .child(h_flex().gap(8).items_center()
              .child(div().min_w(0).truncate().text_size(13).font_semibold().child(name))
              .when(Boolean(this.info), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child([sized(this.info.size), this.kind === "pdf" && this.total && `${this.total} ${this.total === 1 ? "page" : "pages"}`].filter(Boolean).join(" · "))))
              .when(Boolean(entry.by), (el) => el.child(div().flex_none().text_size(11).text_color(t[entry.color] ?? t.muted).child(`${entry.note ?? "from"} ${entry.note ? "by " : ""}${entry.by}`))))
            .child(div().truncate().text_size(11).text_color(t.dim).child(`${folder}${entry.line ? ` · line ${entry.line}` : ""}`)))
          .when(views.length > 1, (el) => el.child(h_flex().flex_none().p(2).gap(2).rounded(7).bg(t.hover).on_mouse_down("left", stop)
            .children(views.map((view) => div().id(`view-${view}`).px(8).h(22).flex().items_center().rounded(5).cursor_pointer()
              .text_color(view === this.view ? t.foreground : t.muted).when(view === this.view, (tab) => tab.bg(t.background))
              .on_click((_e, cx) => { this.view = view; cx.notify(); }).child(view === "view" && this.kind === "table" ? "Table" : VIEWS[view])))))
          .when(files.length > 1, (el) => el.child(h_flex().flex_none().gap(2).items_center().text_color(t.muted)
            .child(button("file-before", "‹", t, () => this.go(-1)).tooltip("The file before (←)"))
            .child(div().text_size(11).child(`${at + 1} of ${files.length}`))
            .child(button("file-next", "›", t, () => this.go(1)).tooltip("The next file (→)"))))
          .child(button("file-copy", this.copied === this.shown ? "Copied" : "Copy path", t, (cx) => {
            cx.write_to_clipboard(file);
            const copied = this.copied = this.shown;
            cx.timer.after(1500, (cx) => { if (this.copied === copied) { this.copied = null; cx.notify(); } });
            cx.notify();
          }))
          .when(Boolean(this.info), (el) => el
            .child(button("file-open", "Open", t, run(...(mac ? ["open", [file]] : platform === "windows" ? ["cmd", ["/c", "start", "", file]] : ["xdg-open", [file]]))).tooltip("In the program that opens such files"))
            .when(mac, (el) => el.child(button("file-reveal", "Reveal", t, run("open", ["-R", file])).tooltip("In Finder")))))
        .when(!entry, (el) => el.child(div().flex_1()))
        .child(button("file-close", "✕", t, () => closeOverlay(props().overlay)).tooltip("Close (Esc)")))
      // What is selected or scrolled in it isn't a pull on the window.
      .child(v_flex().id("file-body").on_size_change((size, cx) => { this.size = size; cx.notify(); }).flex_1().min_h(0).on_mouse_down("left", stop).child(this.body(t)));
  }
}

// A word in the bar that acts on a click.
function button(id, label, t, action) {
  return div().id(id).flex_none().px(7).h(24).flex().items_center().rounded(6).cursor_pointer().text_color(t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_mouse_down("left", stop)
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(label);
}
