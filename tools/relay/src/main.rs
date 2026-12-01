//! relay: coding agents' session logs (Claude Code, Codex, elmee) as one conversation.
//!
//!   relay read <log> [--from BYTES] [--tail BYTES] [--keep N] [--chars N]
//!       The messages in a log as JSON lines `{ who, text, at, steps, files, seen, cut }`,
//!       then one line about the read: `{ size, mtime, steps, files, seen }`. `files`: what
//!       the tool calls before a message wrote, `delta`: `[path, lines put in, lines taken
//!       out]` of each; `seen`: what they read. `--from`: only
//!       what the log has grown by since a read that reported that `size`.
//!
//!   relay grep <words> <log>...
//!       The logs that say `words` (letters' case aside), a JSON line each:
//!       `{ log, count, text, at }`: how many messages do, and around the words in the
//!       latest of them.
//!
//!   relay events [--for MS] [--settle MS]
//!       Waits for herdr-core to say that something changed about a terminal (up to
//!       `--for`, 25 s), then a moment more (`--settle`, 200 ms), and gives the changes
//!       as JSON lines `{ terminal, type, state, msg, at }`; nothing when none came.
//!
//!   relay attach --cwd DIR [--touched FILE]... <message>...
//!       The files each message is about, a JSON line `[{ path, file, line, size, mtime }]`
//!       per message. A message is JSON: `{ text, files }` (`files`: what its agent wrote
//!       before it, or what the person attached: kept as `{ path }` when gone, and as
//!       `{ path, file, dir }` when it is a folder). The paths the text names are looked
//!       for from `DIR`, its repository and the files the agent touched.
//!
//!   relay stat [--cwd DIR] <path>...
//!       Each path as a JSON line `{ path, file, size, mtime }` when it is a file (`file`:
//!       where it is, from `DIR` or the home folder for `~`), else `{ path }`.
//!
//!   relay brief [--name NAME] [--chars N] [--out FILE] <log>...
//!       An agent's sessions, oldest first, condensed for the one who takes its work over.

mod attach;
mod brief;
mod entry;
mod events;
mod log;
mod time;

use serde_json::json;
use std::io::Write;
use std::process::ExitCode;

const TAIL: u64 = 60_000_000; // bytes of a log's end read the first time
const KEEP: usize = 400; // messages given of one read, the latest
const CHARS: usize = 20_000; // characters given of one message
const BRIEF: usize = 24_000; // characters of a brief's conversation

/// The command's flags (`--name value`) and what is left.
struct Args {
    flags: Vec<(String, String)>,
    rest: Vec<String>,
}

impl Args {
    fn new(args: impl Iterator<Item = String>) -> Result<Args, String> {
        let (mut flags, mut rest, mut args) = (Vec::new(), Vec::new(), args);
        while let Some(arg) = args.next() {
            match arg.strip_prefix("--") {
                Some(flag) => flags.push((flag.to_string(), args.next().ok_or(format!("--{flag} needs a value"))?)),
                None => rest.push(arg),
            }
        }
        Ok(Args { flags, rest })
    }

    fn text<'a>(&'a self, flag: &'a str) -> Option<&'a str> {
        self.all(flag).next()
    }

    /// Every value a flag was given.
    fn all<'a>(&'a self, flag: &'a str) -> impl Iterator<Item = &'a str> {
        self.flags
            .iter()
            .filter(move |(name, _)| name == flag)
            .map(|(_, value)| value.as_str())
    }

    fn number<T: std::str::FromStr>(&self, flag: &str) -> Result<Option<T>, String> {
        self.text(flag)
            .map(|value| value.parse().map_err(|_| format!("--{flag} takes a number")))
            .transpose()
    }
}

fn read(args: &Args) -> Result<String, String> {
    let [path] = args.rest.as_slice() else {
        return Err("read takes one log".into());
    };
    let (keep, chars) = (args.number("keep")?.unwrap_or(KEEP), args.number("chars")?.unwrap_or(CHARS));
    let reading = log::read(path, args.number("from")?, args.number("tail")?.unwrap_or(TAIL)).map_err(|e| format!("{path}: {e}"))?;
    let mut out = String::new();
    for m in &reading.messages[reading.messages.len().saturating_sub(keep)..] {
        let (text, cut) = log::clip(&m.text, chars);
        out += &json!({ "who": m.who.word(), "text": text, "at": m.at, "steps": m.steps, "files": m.files, "seen": m.seen, "delta": m.delta, "cut": cut })
            .to_string();
        out.push('\n');
    }
    Ok(out
        + &json!({ "size": reading.size, "mtime": reading.mtime, "steps": reading.steps, "files": reading.files, "seen": reading.seen, "delta": reading.delta })
            .to_string()
        + "\n")
}

const AROUND: usize = 60; // characters shown before and after the words found

fn grep(args: &Args) -> Result<String, String> {
    let [words, logs @ ..] = args.rest.as_slice() else {
        return Err("grep takes the words and the logs".into());
    };
    let words = words.to_lowercase();
    let mut out = String::new();
    for path in logs {
        let Ok(reading) = log::read(path, None, TAIL) else { continue };
        let saying: Vec<_> = reading.messages.iter().filter(|m| m.text.to_lowercase().contains(&words)).collect();
        let Some(last) = saying.last() else { continue };
        // Around the words, by characters: the lowered text may differ in bytes.
        let chars: Vec<char> = last.text.chars().collect();
        let lowered: Vec<char> = chars.iter().flat_map(|c| c.to_lowercase().next()).collect();
        let sought: Vec<char> = words.chars().collect();
        let at = lowered
            .windows(sought.len().max(1))
            .position(|part| part == sought.as_slice())
            .unwrap_or(0);
        let (from, to) = (at.saturating_sub(AROUND), (at + sought.len() + AROUND).min(chars.len()));
        let text: String = chars[from..to].iter().map(|c| if c.is_whitespace() { ' ' } else { *c }).collect();
        out += &json!({ "log": path, "count": saying.len(), "text": text.trim(), "at": last.at }).to_string();
        out.push('\n');
    }
    Ok(out)
}

/// A file as it is on disk; `None` when it is no file any more.
fn on_disk(file: &std::path::Path) -> Option<(u64, u64)> {
    let meta = std::fs::metadata(file).ok().filter(|meta| meta.is_file())?;
    let mtime = meta.modified().ok().and_then(|at| at.duration_since(std::time::UNIX_EPOCH).ok());
    Some((meta.len(), mtime.map_or(0, |d| d.as_millis() as u64)))
}

fn attach(args: &Args) -> Result<String, String> {
    let touched: Vec<String> = args.all("touched").map(String::from).collect();
    let mut place = attach::Place::new(args.text("cwd").ok_or("attach needs --cwd")?, &touched);
    let mut out = String::new();
    for message in &args.rest {
        let message: serde_json::Value = serde_json::from_str(message).map_err(|e| format!("a message: {e}"))?;
        let wrote: Vec<String> = message["files"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|f| f.as_str().map(String::from))
            .collect();
        let files: Vec<_> = place
            .of(message["text"].as_str().unwrap_or(""), &wrote)
            .into_iter()
            .map(|(path, found)| match found.and_then(|f| on_disk(&f.file).map(|at| (f, at))) {
                Some((f, (size, mtime))) => json!({ "path": path, "file": f.file, "line": f.line, "size": size, "mtime": mtime }),
                // What was named in full may be a folder.
                None if std::path::Path::new(&path).is_dir() => json!({ "path": path, "file": path, "dir": true }),
                None => json!({ "path": path }),
            })
            .collect();
        out += &json!(files).to_string();
        out.push('\n');
    }
    Ok(out)
}

fn stat(args: &Args) -> Result<String, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let cwd = std::path::Path::new(args.text("cwd").unwrap_or("."));
    let mut out = String::new();
    for path in &args.rest {
        let file = match path.strip_prefix("~/") {
            Some(rest) => std::path::Path::new(&home).join(rest),
            None => cwd.join(path),
        };
        // Where it really is: one file named two ways is told to be one.
        let file = std::fs::canonicalize(&file).unwrap_or(file);
        let line = match on_disk(&file) {
            Some((size, mtime)) => json!({ "path": path, "file": file, "size": size, "mtime": mtime }),
            None => json!({ "path": path }),
        };
        out += &line.to_string();
        out.push('\n');
    }
    Ok(out)
}

fn brief(args: &Args) -> Result<String, String> {
    if args.rest.is_empty() {
        return Err("brief takes the agent's logs".into());
    }
    let (mut messages, mut files) = (Vec::new(), Vec::new());
    for path in &args.rest {
        let reading = log::read(path, None, TAIL).map_err(|e| format!("{path}: {e}"))?;
        files.extend(reading.messages.iter().flat_map(|m| m.files.iter().cloned()).chain(reading.files));
        messages.extend(reading.messages);
    }
    let text = brief::brief(
        args.text("name").unwrap_or("agent"),
        &messages,
        &files,
        args.number("chars")?.unwrap_or(BRIEF),
    );
    let Some(out) = args.text("out") else { return Ok(text) };
    let path = std::path::Path::new(out);
    path.parent()
        .map(std::fs::create_dir_all)
        .transpose()
        .and_then(|_| std::fs::write(path, text))
        .map_err(|e| format!("{out}: {e}"))?;
    Ok(String::new())
}

fn main() -> ExitCode {
    let mut args = std::env::args().skip(1);
    let done = match args.next().as_deref() {
        Some("read") => Args::new(args).and_then(|args| read(&args)),
        Some("brief") => Args::new(args).and_then(|args| brief(&args)),
        Some("stat") => Args::new(args).and_then(|args| stat(&args)),
        Some("attach") => Args::new(args).and_then(|args| attach(&args)),
        Some("grep") => Args::new(args).and_then(|args| grep(&args)),
        Some("events") => Args::new(args).and_then(|args| {
            let ms = |flag, otherwise| args.number(flag).map(|given| std::time::Duration::from_millis(given.unwrap_or(otherwise)));
            events::next(ms("for", 25_000)?, ms("settle", 200)?)
        }),
        _ => Err("usage: relay read <log> [--from BYTES] [--tail BYTES] [--keep N] [--chars N]\n       relay brief [--name NAME] [--chars N] [--out FILE] <log>...\n       relay stat [--cwd DIR] <path>...\n       relay attach --cwd DIR [--touched FILE]... <message>...\n       relay grep <words> <log>...\n       relay events [--for MS] [--settle MS]".into()),
    };
    match done {
        // A reader that went away (a closed pipe) is no failure.
        Ok(out) => {
            let _ = std::io::stdout().write_all(out.as_bytes());
            ExitCode::SUCCESS
        }
        Err(why) => {
            eprintln!("{why}");
            ExitCode::from(2)
        }
    }
}
