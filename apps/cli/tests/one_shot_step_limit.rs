//! A one-shot run that stops at its step limit prints what it has and still
//! exits with a failure, so a script does not read half the work as all of it.

mod support;

use std::process::{Output, Stdio};

use support::{reply_to, Gateway, Outside, Request};

const MODEL: &str = "nvidia/vendor/model-x";

fn asks_for_a_listing() -> (&'static str, String) {
    let chunk = |delta: serde_json::Value, finish: Option<&str>| {
        serde_json::json!({
            "id": "t", "object": "chat.completion.chunk",
            "choices": [{ "index": 0, "delta": delta, "finish_reason": finish }],
        })
    };
    let call = chunk(
        serde_json::json!({ "tool_calls": [{
            "index": 0, "id": "call_1", "type": "function",
            "function": { "name": "list_directory", "arguments": "{\"path\":\".\"}" },
        }] }),
        None,
    );
    let end = chunk(serde_json::json!({}), Some("tool_calls"));
    (
        "text/event-stream",
        format!("data: {call}\n\ndata: {end}\n\ndata: [DONE]\n\n"),
    )
}

fn run(gateway: &Gateway, args: &[&str]) -> Output {
    let dir = tempfile::tempdir().expect("home");
    let home = dir.path().join(".agiworkforce");
    let work = dir.path().join("work");
    std::fs::create_dir_all(&home).expect("config folder");
    std::fs::create_dir(&work).expect("work folder");
    std::fs::write(
        home.join("config.toml"),
        format!(
            "[providers.nvidia]\nbase_url = \"http://{}\"\n",
            gateway.host
        ),
    )
    .expect("config");
    let outside = Outside::closed();
    let agi = |args: &[&str]| {
        let mut command = support::agi();
        outside.hold(&mut command);
        command
            .current_dir(&work)
            .stdin(Stdio::null())
            .env("HOME", dir.path())
            .env("AGIWORKFORCE_HOME", &home)
            .env("NVIDIA_API_KEY", "qa-made-up-key")
            .args(args)
            .output()
            .expect("run agi")
    };
    assert!(agi(&["init"]).status.success());
    agi(args)
}

fn said(output: &Output) -> String {
    format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}

#[test]
fn a_run_out_of_steps_exits_with_a_failure_and_says_so() {
    let gateway = Gateway::replying(|_: &Request| (200, asks_for_a_listing()));
    let ran = run(&gateway, &["--model", MODEL, "--max-turns", "2", "look"]);
    assert_eq!(ran.status.code(), Some(1), "{}", said(&ran));
    assert!(said(&ran).contains("step limit"), "{}", said(&ran));
}

#[test]
fn a_run_that_finishes_within_its_steps_exits_cleanly() {
    let gateway = Gateway::replying(|request: &Request| {
        let answered = request.body.contains("\"role\":\"tool\"");
        let reply = if answered {
            reply_to(request, "one folder")
        } else {
            asks_for_a_listing()
        };
        (200, reply)
    });
    let ran = run(&gateway, &["--model", MODEL, "--max-turns", "2", "look"]);
    assert_eq!(ran.status.code(), Some(0), "{}", said(&ran));
    assert!(said(&ran).contains("one folder"), "{}", said(&ran));
}
