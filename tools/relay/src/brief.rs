//! An agent's sessions condensed for whoever takes its work over: every request of
//! the person and the agent's closing answer to each, the latest ones whole, older
//! ones cut short, the oldest left out once the budget is spent.

use crate::entry::Who;
use crate::log::{clip, Message};
use crate::time;

const WHOLE: usize = 3; // the latest exchanges are given whole
const WHOLE_CHARS: usize = 6000; // characters of one text in those
const ASKED: usize = 800; // characters of an older request
const ANSWERED: usize = 600; // characters of an older answer
const FILES: usize = 60; // changed files named, the latest

/// What the person asked and how the agent answered it.
struct Exchange<'a> {
    asked: Option<&'a Message>,
    answer: Option<&'a Message>,
    steps: u32,
}

fn exchanges(messages: &[Message]) -> Vec<Exchange<'_>> {
    let mut all: Vec<Exchange> = Vec::new();
    for m in messages {
        match (m.who, all.last_mut()) {
            (Who::Agent, Some(last)) => {
                last.steps += m.steps;
                last.answer = Some(m);
            }
            (Who::Agent, None) => all.push(Exchange {
                asked: None,
                answer: Some(m),
                steps: m.steps,
            }),
            (Who::You, _) => all.push(Exchange {
                asked: Some(m),
                answer: None,
                steps: 0,
            }),
        }
    }
    all
}

fn cut(text: &str, chars: usize) -> String {
    let (start, was_cut) = clip(text, chars);
    if was_cut {
        format!("{} […]", start.trim_end())
    } else {
        start.to_string()
    }
}

fn written(n: usize, e: &Exchange, asked: usize, answered: usize) -> String {
    let when = e
        .asked
        .or(e.answer)
        .and_then(|m| m.at)
        .map(|at| format!(" · {}", time::words(at)))
        .unwrap_or_default();
    let mut out = format!("### {n}{when}\n\n");
    if let Some(m) = e.asked {
        out += &format!("**Person:** {}\n\n", cut(&m.text, asked));
    }
    match e.answer {
        Some(m) => out += &format!("**Agent** ({} tool calls): {}\n\n", e.steps, cut(&m.text, answered)),
        None => out += "**Agent:** (no answer yet)\n\n",
    }
    out
}

/// The brief: the latest exchanges whole, then older ones while they fit in `chars`
/// characters. `files`: every file the agent changed, in order.
pub fn brief(name: &str, messages: &[Message], files: &[String], chars: usize) -> String {
    let all = exchanges(messages);
    let mut kept = Vec::new();
    let mut spent = 0;
    for (i, e) in all.iter().enumerate().rev() {
        let recent = all.len() - i <= WHOLE;
        let text = written(
            i + 1,
            e,
            if recent { WHOLE_CHARS } else { ASKED },
            if recent { WHOLE_CHARS } else { ANSWERED },
        );
        spent += text.chars().count();
        if spent > chars && !recent {
            break;
        }
        kept.push(text);
    }
    let mut out = format!(
        "# Handoff: {name}\n\nYou are continuing work that another coding agent did under the name \"{name}\". \
         This is the condensed record of its conversation with the person: their requests and the agent's closing \
         answer to each, the latest ones whole. Tool output is left out; the files the agent changed are listed at \
         the end. Where this record and the repository differ, trust the repository.\n\n## Conversation\n\n"
    );
    if kept.len() < all.len() {
        out += &format!("({} earlier exchanges are left out.)\n\n", all.len() - kept.len());
    }
    out.extend(kept.into_iter().rev());
    let mut changed: Vec<&String> = Vec::new();
    for file in files.iter().rev() {
        if changed.len() < FILES && !changed.contains(&file) {
            changed.push(file);
        }
    }
    if !changed.is_empty() {
        out += "## Files the agent changed\n\n";
        out.extend(changed.iter().rev().map(|file| format!("- {file}\n")));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(who: Who, text: &str, steps: u32) -> Message {
        Message {
            who,
            text: text.into(),
            at: Some(0),
            steps,
            files: Vec::new(),
            seen: Vec::new(),
            delta: Vec::new(),
        }
    }

    #[test]
    fn latest_whole_older_short_oldest_out() {
        let long = "x".repeat(2000);
        let mut messages = Vec::new();
        for i in 0..10 {
            messages.push(said(Who::You, &format!("request {i} {long}"), 0));
            messages.push(said(Who::Agent, "looking", 2));
            messages.push(said(Who::Agent, &format!("answer {i} {long}"), 3));
        }
        let files = vec!["a.rs".to_string(), "b.rs".into(), "a.rs".into()];
        let out = brief("herdr", &messages, &files, 14000);
        assert!(out.contains(&format!("answer 9 {long}")), "the latest is whole");
        assert!(out.contains("(5 tool calls)"));
        assert!(
            out.contains("request 6 ") && !out.contains(&format!("request 6 {long}")),
            "an older one is cut"
        );
        assert!(!out.contains("request 0 "), "the oldest is out");
        assert!(out.contains("earlier exchanges are left out"));
        assert!(out.ends_with("- b.rs\n- a.rs\n"), "each file once, the latest last");
        assert!(!out.contains("looking"), "only the closing answer");
    }
}
