//! herdr-core's events, for a caller that can only run a program and wait for it to end.
//!
//! `hc events` follows what changes about the terminals for as long as it runs. A mod
//! can't read a program as it goes, so this waits for the next change, gives it with
//! whatever else changes in the moment after, and ends: the mod calls it again. What
//! changes between two calls is missed, which is why the callers also look by the clock,
//! slowly.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

/// A line of `hc events --json` as what changed: a terminal's state and what it says
/// it is at. The first line, the state of everything, is no change.
pub fn change(line: &str) -> Option<Value> {
    let event: Value = serde_json::from_str(line).ok()?;
    let params = &event["params"];
    let terminal = params["terminal"].as_str()?;
    let status = &params["data"]["status"];
    Some(json!({
        "terminal": terminal,
        "type": params["type"],
        "state": status["state"],
        "msg": status["msg"],
        "at": params["data"]["status_ms"],
    }))
}

/// Waits up to `wait` for a change, then `settle` more for the ones that come with it.
pub fn next(wait: Duration, settle: Duration) -> Result<String, String> {
    let mut hc = Command::new("hc")
        .args(["events", "--json"])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("hc events: {e}"))?;
    let lines = BufReader::new(hc.stdout.take().ok_or("hc events: no output")?).lines();
    let (tell, told) = mpsc::channel();
    std::thread::spawn(move || {
        for line in lines.map_while(Result::ok) {
            if tell.send(line).is_err() {
                break;
            }
        }
    });
    let (mut out, mut until) = (String::new(), Instant::now() + wait);
    while let Ok(line) = told.recv_timeout(until.saturating_duration_since(Instant::now())) {
        if let Some(change) = change(&line) {
            if out.is_empty() {
                until = Instant::now() + settle;
            }
            out += &change.to_string();
            out.push('\n');
        }
    }
    let _ = hc.kill();
    let _ = hc.wait();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_change_and_what_is_none() {
        let line = r#"{"jsonrpc":"2.0","method":"event","params":{"data":{"reported":true,"status":{"app":"claude-code","msg":"Reading","state":"working"},"status_ms":1796155777504},"seq":36,"terminal":"t23","type":"status"}}"#;
        assert_eq!(
            change(line).unwrap(),
            json!({ "terminal": "t23", "type": "status", "state": "working", "msg": "Reading", "at": 1796155777504u64 })
        );
        assert!(change(r#"{"channel":null,"seq":35,"terminals":[]}"#).is_none());
        assert!(change("not json").is_none());
    }
}
