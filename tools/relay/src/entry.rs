//! One line of a session log as what was said in it. Three harnesses, told apart by
//! the line's shape: Claude Code (`{ type: "user" | "assistant", message }`, and what
//! the person wrote while the agent worked as a queued command), Codex
//! (`{ type: "response_item", payload }`) and elmee (`{ message }`).

use serde_json::Value;

#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Who {
    You,
    Agent,
}

impl Who {
    pub fn word(self) -> &'static str {
        match self {
            Who::You => "you",
            Who::Agent => "agent",
        }
    }
}

/// What a line holds: text someone said (none: `who` is `None` or `text` is empty),
/// how many tools it calls, the files those change and the ones they only read.
#[derive(Debug, Default)]
pub struct Entry {
    pub who: Option<Who>,
    pub text: String,
    pub tools: u32,
    pub at: Option<i64>,
    pub files: Vec<String>,
    pub seen: Vec<String>,
    /// How much of each written file changed: its path, lines added, lines taken out.
    pub delta: Vec<(String, u32, u32)>,
}

/// Lines that hold a tool's output: most of a log and none of the conversation.
const OUTPUT: [&str; 4] = [
    "\"type\":\"tool_result\"",
    "\"tool_call_id\"",
    "\"role\":\"tool\"",
    "\"role\": \"tool\"",
];

/// Text the harness wrote, not the person: in tags, the summary a compaction leaves,
/// the note of an interruption.
const HARNESS: [&str; 3] = ["<", "This session is being continued", "[Request interrupted"];

/// What Claude Code once put around a message sent while the agent worked.
const MIDTURN_HEAD: &str = "The user sent a new message while you were working:";
const MIDTURN_TAIL: &str = "This is how Claude Code surfaces messages";

/// The tools whose `file_path` or `path` names a file they write, and the ones that read it.
const WRITERS: [&str; 6] = ["Edit", "Write", "MultiEdit", "NotebookEdit", "write", "edit"];
const READERS: [&str; 3] = ["Read", "NotebookRead", "read"];

pub fn parse(line: &str) -> Option<Entry> {
    if OUTPUT.iter().any(|mark| line.contains(mark)) {
        return None;
    }
    let e: Value = serde_json::from_str(line).ok()?;
    let kind = e["type"].as_str();
    let queued = kind == Some("attachment") && e["attachment"]["type"] == "queued_command" && e["attachment"]["origin"]["kind"] == "human";
    let (role, content, m) = if queued {
        (Some("user"), &e["attachment"]["prompt"], &Value::Null)
    } else {
        let m = match kind {
            Some("response_item") => &e["payload"],
            None | Some("user") | Some("assistant") => &e["message"],
            _ => return None,
        };
        (m["role"].as_str(), &m["content"], m)
    };
    // A sub-agent's line, a note of the harness, or what elmee marks as told by it.
    if (!queued && !m.is_object()) || e["isSidechain"] == true || e["isMeta"] == true || !m["origin"].is_null() {
        return None;
    }
    let parts = content.as_array().map(Vec::as_slice).unwrap_or(&[]);
    let texts: Vec<&str> = match content.as_str() {
        Some(text) => vec![text],
        None => parts
            .iter()
            .filter(|p| p["type"].as_str().is_some_and(|t| t.ends_with("text")))
            .filter_map(|p| p["text"].as_str())
            .collect(),
    };
    let said: Vec<String> = texts
        .iter()
        .map(|text| unpasted(text))
        .filter(|text| !HARNESS.iter().any(|mark| text.trim_start().starts_with(mark)))
        .collect();
    let calls = m["tool_calls"].as_array().map(Vec::as_slice).unwrap_or(&[]);
    let uses = parts.iter().filter(|p| p["type"] == "tool_use");
    let own = m["type"].as_str().is_some_and(|t| t.ends_with("call"));
    let (mut files, mut seen, mut delta) = (Vec::new(), Vec::new(), Vec::new());
    for part in uses.clone() {
        named(part["name"].as_str(), &part["input"], &mut files, &mut seen, &mut delta);
    }
    for call in calls {
        let input = call["function"]["arguments"]
            .as_str()
            .and_then(|text| serde_json::from_str(text).ok())
            .unwrap_or(Value::Null);
        named(call["function"]["name"].as_str(), &input, &mut files, &mut seen, &mut delta);
    }
    if own {
        patched(
            m["arguments"].as_str().or(m["input"].as_str()).unwrap_or(""),
            &mut files,
            &mut delta,
        );
    }
    Some(Entry {
        who: match role {
            Some("user") => Some(Who::You),
            Some("assistant") => Some(Who::Agent),
            _ => None,
        },
        text: midturn(&said.join("\n\n")).trim().to_string(),
        tools: own as u32 + calls.len() as u32 + uses.count() as u32,
        at: e["timestamp"].as_str().and_then(crate::time::parse),
        files,
        seen,
        delta,
    })
}

/// The lines of a text a tool was given.
fn lines(text: &Value) -> u32 {
    text.as_str().map_or(0, |text| text.lines().count() as u32)
}

/// The file a tool call names, among the written or the read ones; of a written one,
/// how many lines the call puts in and takes out.
fn named(tool: Option<&str>, input: &Value, files: &mut Vec<String>, seen: &mut Vec<String>, delta: &mut Vec<(String, u32, u32)>) {
    let Some(file) = input["file_path"].as_str().or(input["path"].as_str()).map(String::from) else {
        return;
    };
    match tool {
        Some(name) if WRITERS.contains(&name) => {
            let edits = input["edits"].as_array().map(Vec::as_slice).unwrap_or(std::slice::from_ref(input));
            let put: u32 = edits
                .iter()
                .map(|e| lines(&e["new_string"]) + lines(&e["content"]) + lines(&e["new"]))
                .sum();
            let taken: u32 = edits.iter().map(|e| lines(&e["old_string"]) + lines(&e["old"])).sum();
            delta.push((file.clone(), put, taken));
            files.push(file);
        }
        Some(name) if READERS.contains(&name) => seen.push(file),
        _ => {}
    }
}

/// The files a Codex patch names, each with the lines it adds and removes.
fn patched(patch: &str, files: &mut Vec<String>, delta: &mut Vec<(String, u32, u32)>) {
    for line in patch.split("\\n").flat_map(str::lines) {
        let named = ["*** Update File: ", "*** Add File: ", "*** Delete File: "]
            .iter()
            .find_map(|mark| line.trim_start().strip_prefix(mark));
        if let Some(file) = named {
            let file = file.trim().trim_end_matches('"').to_string();
            delta.push((file.clone(), 0, 0));
            files.push(file);
        } else if let Some(last) = delta.last_mut() {
            last.1 += line.starts_with('+') as u32;
            last.2 += line.starts_with('-') as u32;
        }
    }
}

/// `text` without the tags Claude Code puts around what the person pasted: theirs all the same.
fn unpasted(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = ["<pasted_content", "</pasted_content"]
        .iter()
        .filter_map(|tag| rest.find(tag))
        .min()
    {
        let Some(end) = rest[at..].find('>') else { break };
        out.push_str(&rest[..at]);
        rest = &rest[at + end + 1..];
        rest = rest.strip_prefix('\n').unwrap_or(rest);
    }
    out + rest
}

fn midturn(text: &str) -> &str {
    let text = text.strip_prefix(MIDTURN_HEAD).map(str::trim_start).unwrap_or(text);
    text.find(MIDTURN_TAIL).map(|at| text[..at].trim_end()).unwrap_or(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(line: &str) -> (Option<Who>, String, u32) {
        let e = parse(line).unwrap();
        (e.who, e.text, e.tools)
    }

    #[test]
    fn claude_code() {
        assert_eq!(
            said(r#"{"type":"user","timestamp":"2026-12-01T09:26:00.000Z","message":{"role":"user","content":"hello"}}"#),
            (Some(Who::You), "hello".into(), 0)
        );
        let line = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"done"},{"type":"tool_use","name":"Edit","input":{"file_path":"/a.rs"}}]}}"#;
        assert_eq!(said(line), (Some(Who::Agent), "done".into(), 1));
        assert_eq!(parse(line).unwrap().files, ["/a.rs"]);
        let edit = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"Edit","input":{"file_path":"/a.rs","old_string":"a\nb","new_string":"a\nb\nc"}}]}}"#;
        assert_eq!(parse(edit).unwrap().delta, [("/a.rs".to_string(), 3, 2)]);
        let read = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","name":"Read","input":{"file_path":"/b.rs"}}]}}"#;
        assert_eq!(parse(read).unwrap().seen, ["/b.rs"]);
        assert!(parse(r#"{"type":"api-request-blob","message":{"role":"user","content":"again"}}"#).is_none());
        assert!(parse(r#"{"type":"user","isSidechain":true,"message":{"role":"user","content":"sub"}}"#).is_none());
        assert!(parse(r#"{"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":"out"}]}}"#).is_none());
    }

    #[test]
    fn written_while_the_agent_worked() {
        let human = r#"{"type":"attachment","timestamp":"2026-12-01T09:29:23.124Z","attachment":{"type":"queued_command","prompt":"and this","origin":{"kind":"human"}}}"#;
        assert_eq!(said(human), (Some(Who::You), "and this".into(), 0));
        assert_eq!(parse(human).unwrap().at, Some(1796117363124));
        assert!(parse(r#"{"type":"attachment","attachment":{"type":"queued_command","prompt":"<task-notification>","origin":{"kind":"task-notification"}}}"#).is_none());
        assert_eq!(
            midturn("The user sent a new message while you were working:\nhi\n\nThis is how Claude Code surfaces messages the user sends"),
            "hi"
        );
    }

    #[test]
    fn the_harness_is_not_the_person() {
        assert_eq!(
            said(r#"{"type":"user","message":{"role":"user","content":"<system-reminder>x</system-reminder>"}}"#).1,
            ""
        );
        assert_eq!(said(r#"{"type":"user","message":{"role":"user","content":[{"type":"text","text":"<pasted_content id=\"1\">\nmine\n</pasted_content>\n"},{"type":"text","text":"too"}]}}"#).1, "mine\n\n\ntoo");
    }

    #[test]
    fn codex() {
        assert_eq!(
            said(r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"go"}]}}"#),
            (Some(Who::You), "go".into(), 0)
        );
        assert_eq!(
            said(
                r#"{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}}"#
            ),
            (Some(Who::Agent), "ok".into(), 0)
        );
        let call = r#"{"type":"response_item","payload":{"type":"custom_tool_call","name":"apply_patch","input":"*** Begin Patch\n*** Update File: src/x.rs\n@@"}}"#;
        assert_eq!(said(call), (None, String::new(), 1));
        assert_eq!(parse(call).unwrap().files, ["src/x.rs"]);
        let patch = r#"{"type":"response_item","payload":{"type":"custom_tool_call","name":"apply_patch","input":"*** Update File: a.rs\n@@\n-old\n+new\n+more\n*** Add File: b.rs\n+x"}}"#;
        assert_eq!(
            parse(patch).unwrap().delta,
            [("a.rs".to_string(), 2, 1), ("b.rs".to_string(), 1, 0)]
        );
        assert!(parse(r#"{"type":"event_msg","payload":{"type":"user_message","message":"go"}}"#).is_none());
    }

    #[test]
    fn elmee() {
        assert_eq!(
            said(r#"{"id":2,"parent":1,"message":{"role":"user","content":"what"}}"#),
            (Some(Who::You), "what".into(), 0)
        );
        assert!(parse(r#"{"id":3,"message":{"role":"user","origin":"harness","content":"note"}}"#).is_none());
        let call = r#"{"id":4,"message":{"role":"assistant","content":"","tool_calls":[{"function":{"name":"write","arguments":"{\"path\":\"a.md\"}"}}]}}"#;
        assert_eq!(said(call), (Some(Who::Agent), String::new(), 1));
        assert_eq!(parse(call).unwrap().files, ["a.md"]);
        assert_eq!(said(r#"{"id":1,"message":{"role":"system","content":"You are"}}"#).0, None);
    }
}
