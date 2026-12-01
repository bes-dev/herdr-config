// What a file is shown as, told by its name: "markdown", "table" (rows of values),
// "image", "pdf", else "text" (anything that reads as text). And a table's text as Markdown.

const KINDS = {
  markdown: ["md", "markdown", "mdx"],
  table: ["csv", "tsv"],
  image: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "tif", "tiff", "heic", "avif"],
  pdf: ["pdf"],
};
// Names the editor's highlighting doesn't know by their extension.
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html", markdown: "md", mdx: "md", patch: "diff" };
const ROWS = 500; // rows of a table shown as one

export const ext = (file) => (/\.([^./]+)$/.exec(file)?.[1] ?? "").toLowerCase();
export const kindOf = (file) => Object.keys(KINDS).find((kind) => KINDS[kind].includes(ext(file))) ?? "text";
export const language = (file) => LANG[ext(file)] ?? (ext(file) || "txt");

// One line of comma (or tab) separated values, quotes and all.
function cells(line, by) {
  const out = [];
  let cell = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted && c === '"' && line[i + 1] === '"') { cell += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === by && !quoted) { out.push(cell); cell = ""; }
    else cell += c;
  }
  return [...out, cell];
}

// A table's text as a Markdown table: its first row heads it.
export function table(text, file) {
  const lines = text.split(/\r?\n/).filter(Boolean), by = ext(file) === "tsv" ? "\t" : ",";
  const rows = lines.slice(0, ROWS + 1).map((line) => cells(line, by).map((cell) => cell.replace(/\|/g, "\\|").trim() || " "));
  if (!rows.length) return "";
  const width = Math.max(...rows.map((row) => row.length)), row = (list) => `| ${Array.from({ length: width }, (_, i) => list[i] ?? " ").join(" | ")} |`;
  return [row(rows[0]), row(Array(width).fill("---")), ...rows.slice(1).map(row),
    ...(lines.length > ROWS + 1 ? ["", `… ${lines.length - ROWS - 1} more rows: see the source`] : [])].join("\n");
}
