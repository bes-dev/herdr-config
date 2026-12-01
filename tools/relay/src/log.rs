//! A session log as the messages in it, each with the tool calls made before it.

use crate::entry::{self, Who};
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::time::UNIX_EPOCH;

pub struct Message {
    pub who: Who,
    pub text: String,
    pub at: Option<i64>,
    /// Tool calls since the message before it.
    pub steps: u32,
    /// The files those calls changed, and the ones they read.
    pub files: Vec<String>,
    pub seen: Vec<String>,
    /// How much each written file changed: path, lines put in, lines taken out.
    pub delta: Vec<(String, u32, u32)>,
}

pub struct Reading {
    pub messages: Vec<Message>,
    /// How far the log was read, in bytes: the end of its last whole line.
    pub size: u64,
    /// When the log was last written, in ms.
    pub mtime: i64,
    /// Tool calls after the last message, the files they changed and the ones they read.
    pub steps: u32,
    pub files: Vec<String>,
    pub seen: Vec<String>,
    pub delta: Vec<(String, u32, u32)>,
}

/// Reads `path` from byte `from` (none: its last `tail` bytes) to its last whole line.
pub fn read(path: &str, from: Option<u64>, tail: u64) -> io::Result<Reading> {
    let mut file = File::open(path)?;
    let meta = file.metadata()?;
    let mtime = meta.modified()?.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
    let start = from.unwrap_or(meta.len().saturating_sub(tail)).min(meta.len());
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes)?;
    let whole = bytes.iter().rposition(|b| *b == b'\n').map_or(0, |at| at + 1);
    // A tail starts inside a line: that one is passed over.
    let skip = if from.is_none() && start > 0 {
        bytes.iter().position(|b| *b == b'\n').map_or(whole, |at| at + 1)
    } else {
        0
    };
    let mut reading = Reading {
        messages: Vec::new(),
        size: start + whole as u64,
        mtime,
        steps: 0,
        files: Vec::new(),
        seen: Vec::new(),
        delta: Vec::new(),
    };
    for line in String::from_utf8_lossy(&bytes[skip.min(whole)..whole]).lines() {
        let Some(said) = entry::parse(line) else { continue };
        reading.steps += said.tools;
        reading.files.extend(said.files);
        reading.seen.extend(said.seen);
        reading.delta.extend(said.delta);
        if let (Some(who), false) = (said.who, said.text.is_empty()) {
            let (steps, files, seen, delta) = (
                std::mem::take(&mut reading.steps),
                std::mem::take(&mut reading.files),
                std::mem::take(&mut reading.seen),
                std::mem::take(&mut reading.delta),
            );
            reading.messages.push(Message {
                who,
                text: said.text,
                at: said.at,
                steps: if who == Who::Agent { steps } else { 0 },
                files,
                seen,
                delta,
            });
        }
    }
    Ok(reading)
}

/// The start of `text`, `chars` characters of it at most, and whether it was cut.
pub fn clip(text: &str, chars: usize) -> (&str, bool) {
    match text.char_indices().nth(chars) {
        Some((at, _)) => (&text[..at], true),
        None => (text, false),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn grows_by_whole_lines() {
        let path = std::env::temp_dir().join(format!("relay-test-{}.jsonl", std::process::id()));
        let path = path.to_str().unwrap();
        let user = r#"{"type":"user","message":{"role":"user","content":"go"}}"#;
        let tool = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"Write","input":{"file_path":"a"}}]}}"#;
        let done = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"done"}]}}"#;
        std::fs::write(path, format!("{user}\n{tool}\n{tool}\n")).unwrap();
        let first = read(path, None, 1 << 20).unwrap();
        assert_eq!((first.messages.len(), first.steps), (1, 2));
        // A line half written is left for the next read.
        std::fs::OpenOptions::new()
            .append(true)
            .open(path)
            .unwrap()
            .write_all(format!("{done}\n{}", &user[..20]).as_bytes())
            .unwrap();
        let next = read(path, Some(first.size), 0).unwrap();
        assert_eq!(
            (next.messages.len(), next.messages[0].text.as_str(), next.messages[0].steps),
            (1, "done", 0)
        );
        assert_eq!(next.size, first.size + done.len() as u64 + 1);
        // A tail starts at the first whole line in it.
        let tail = read(path, None, done.len() as u64 + 25).unwrap();
        assert_eq!(tail.messages.len(), 1);
        std::fs::remove_file(path).unwrap();
        assert_eq!(clip("привет", 3), ("при", true));
        assert_eq!(clip("hi", 3), ("hi", false));
    }
}
