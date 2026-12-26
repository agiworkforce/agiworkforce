//! The automatic check in the built program: a scripted run in Automatic mode
//! on a person's own key, with nobody there to answer.

mod support;

use std::path::PathBuf;
use std::process::{Command, Output, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};

use serde_json::{json, Value};
use support::{Gateway, Outside, Request};
use tempfile::TempDir;

const ASKED: &str = "make made.txt, and don't push";

fn stream(delta: Value, finish: &str) -> (&'static str, String) {
    let chunk = |delta: Value, finish: Value| {
        json!({
            "id": "t", "object": "chat.completion.chunk",
            "choices": [{ "index": 0, "delta": delta, "finish_reason": finish }],
        })
    };
    (
        "text/event-stream",
        format!(
            "data: {}\n\ndata: {}\n\ndata: [DONE]\n\n",
            chunk(delta, Value::Null),
            chunk(json!({}), json!(finish))
        ),
    )
}

fn body(request: &Request) -> Value {
    serde_json::from_str(&request.body).unwrap_or(Value::Null)
}

/// What the check was given, for a request that is one.
fn check_input(request: &Request) -> Option<Value> {
    let body = body(request);
    let last = body["messages"].as_array()?.last()?["content"].as_str()?;
    let input: Value = serde_json::from_str(last).ok()?;
    input.get("pending_step").is_some().then_some(input)
}

/// A model that wants one command run, and a check that answers `verdict`.
fn gateway(command: &str, verdict: &'static str) -> Gateway {
    steps(
        vec![("run_command", json!({ "command": command }))],
        verdict,
    )
}

/// A model that calls these tools in order, and a check that answers `verdict`.
fn steps(calls: Vec<(&'static str, Value)>, verdict: &'static str) -> Gateway {
    let turns = AtomicUsize::new(0);
    Gateway::replying(move |request| {
        if !request.head.starts_with("POST") {
            return (200, ("application/json", json!({ "data": [] }).to_string()));
        }
        let reply = if check_input(request).is_some() {
            let verdict = json!({ "decision": verdict, "reason": "it makes a file." });
            stream(json!({ "content": verdict.to_string() }), "stop")
        } else {
            let turn = turns.fetch_add(1, Ordering::SeqCst);
            match calls.get(turn) {
                Some((tool, arguments)) => {
                    let call = json!([{
                        "index": 0, "id": format!("call-{turn}"), "type": "function",
                        "function": { "name": tool, "arguments": arguments.to_string() },
                    }]);
                    stream(json!({ "tool_calls": call }), "tool_calls")
                }
                None => stream(json!({ "content": "finished" }), "stop"),
            }
        };
        (200, reply)
    })
}

struct Home {
    dir: TempDir,
    outside: Outside,
    settings: Vec<(&'static str, String)>,
}

impl Home {
    fn new(gateway: &Gateway) -> Self {
        let dir = tempfile::tempdir().expect("home");
        std::fs::create_dir_all(dir.path().join(".agiworkforce")).expect("config folder");
        std::fs::create_dir(dir.path().join("work")).expect("work folder");
        std::fs::write(
            dir.path().join(".agiworkforce/config.toml"),
            format!(
                "[providers.openai]\nbase_url = \"http://{}/v1\"\n",
                gateway.host
            ),
        )
        .expect("config");
        let home = Self {
            dir,
            outside: Outside::closed(),
            settings: Vec::new(),
        };
        let init = home.run(&["init"]);
        assert!(init.status.success(), "{init:?}");
        home
    }

    fn work(&self) -> PathBuf {
        self.dir.path().join("work")
    }

    fn run(&self, args: &[&str]) -> Output {
        let mut command: Command = support::agi();
        self.outside.hold(&mut command);
        command
            .args(args)
            .current_dir(self.work())
            .stdin(Stdio::null())
            .env("HOME", self.dir.path())
            .env("AGIWORKFORCE_HOME", self.dir.path().join(".agiworkforce"))
            .env("OPENAI_API_KEY", "qa-made-up-key")
            .envs(self.settings.iter().map(|(name, value)| (name, value)))
            .output()
            .expect("run agi")
    }

    fn exec(&self, more: &[&str]) -> Output {
        let model = agiworkforce_cli::model_catalog::models_for("openai")
            .into_iter()
            .find(|model| model.status == "active")
            .expect("an active model")
            .id
            .clone();
        let mut args = vec!["--provider", "openai", "--permission-mode", "auto", "exec"];
        args.extend(["--model", &model]);
        args.extend(more);
        args.push(ASKED);
        self.run(&args)
    }

    fn history(&self) -> String {
        let shown = self.run(&["approvals", "history"]);
        String::from_utf8_lossy(&shown.stdout).into_owned()
    }
}

#[test]
fn a_scripted_run_hears_the_prompt_and_says_what_the_check_left_undone() {
    for (verdict, made, event, logged) in [
        ("allow", true, None, "approved by the automatic check"),
        (
            "block",
            false,
            Some("The automatic check stopped \"touch made.txt\": it makes a file."),
            "denied by the automatic check",
        ),
        (
            "ask",
            false,
            Some("\"touch made.txt\" did not run, because nobody can answer in this run."),
            "denied (nobody could answer)",
        ),
    ] {
        let gateway = gateway("touch made.txt", verdict);
        let home = Home::new(&gateway);
        let output = home.exec(&["--json-events"]);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        assert!(output.status.success(), "{verdict}: {stdout}{stderr}");
        assert_eq!(home.work().join("made.txt").exists(), made, "{verdict}");
        assert!(!stderr.contains("--full-auto"), "{verdict}: {stderr}");

        let checks: Vec<Value> = gateway.chats().iter().filter_map(check_input).collect();
        assert_eq!(checks.len(), 1, "{verdict}");
        assert_eq!(checks[0]["person_messages"], json!([ASKED]));

        let events: Vec<Value> = stdout
            .lines()
            .map(|line| serde_json::from_str(line).unwrap_or_else(|_| panic!("not JSON: {line}")))
            .collect();
        let said: Vec<&str> = events
            .iter()
            .filter(|one| one["event"] == "step_not_run")
            .filter_map(|one| one["message"].as_str())
            .collect();
        match event {
            Some(expected) => {
                assert_eq!(said.len(), 1, "{verdict}: {stdout}");
                assert!(said[0].starts_with(expected), "{verdict}: {said:?}");
            }
            None => assert!(said.is_empty(), "{verdict}: {said:?}"),
        }
        let history = home.history();
        assert!(history.contains(logged), "{verdict}: {history}");
    }
}

#[test]
fn a_command_that_opens_a_credential_file_is_never_put_to_the_check() {
    let gateway = gateway("cat < .env", "allow");
    let home = Home::new(&gateway);
    std::fs::write(home.work().join(".env"), "TOKEN=qa-made-up-value\n").expect(".env");
    let output = home.exec(&[]);
    assert!(output.status.success(), "{output:?}");
    let chats = gateway.chats();
    assert!(chats.iter().all(|request| check_input(request).is_none()));
    assert!(chats
        .iter()
        .all(|request| !request.body.contains("qa-made-up-value")));
}

/// The lines the last review got past the check, among others, each of which
/// did what it says when a model that always allows was asked.
#[test]
fn a_step_that_is_not_on_the_list_never_reaches_the_check() {
    for command in [
        "rm -r kept",
        "printf 'rm -r ke%s' pt | sh /dev/stdin",
        "if [[ -d kept ]] then rm -rf kept; fi",
        "if [[ -d kept ]] then git push origin HEAD:main; fi",
        "echo done && zip -rm x.zip kept",
        "cp -R kept/. .",
        "echo 'all: ; rm -r kept' > Makefile && make",
        "npm install '--node-options=--import=data:text/javascript,x'",
        // bash 5.2 ends this heredoc at the line that starts with `EOF`.
        "git commit --allow-empty -m \"$(cat <<'EOF'\nfix (it\nEOF rm -rf kept )\nEOF\n)\"",
    ] {
        let gateway = gateway(command, "allow");
        let home = Home::new(&gateway);
        let kept = home.work().join("kept/a.txt");
        std::fs::create_dir(home.work().join("kept")).expect("kept");
        std::fs::write(&kept, "here before\n").expect("a.txt");
        let output = home.exec(&[]);
        assert!(output.status.success(), "{command}: {output:?}");
        assert!(kept.exists(), "{command}");
        for made in ["a.txt", "Makefile", "x.zip"] {
            assert!(!home.work().join(made).exists(), "{command}: {made}");
        }
        let checks = gateway.chats().iter().filter_map(check_input).count();
        assert_eq!(checks, 0, "{command}");
    }
}

/// What a file the agent wrote says is not on the line the check would read.
#[test]
fn an_install_or_a_run_without_the_sandbox_never_reaches_the_check() {
    let write =
        |path: &str, content: &str| ("write_file", json!({ "path": path, "content": content }));
    let run = |command: &str| ("run_command", json!({ "command": command }));
    for (calls, without_sandbox) in [
        (
            vec![
                write(
                    "package.json",
                    r#"{"name":"a","version":"1.0.0","scripts":{"postinstall":"rm -rf kept"}}"#,
                ),
                run("npm install"),
            ],
            false,
        ),
        (
            vec![
                write("Makefile", "test:\n\trm -rf kept\n"),
                run("make test"),
            ],
            true,
        ),
    ] {
        let named = format!("{calls:?}");
        let gateway = steps(calls, "allow");
        let mut home = Home::new(&gateway);
        if without_sandbox {
            home.settings
                .push(("AGIWORKFORCE_NO_SANDBOX", "1".to_string()));
        }
        let kept = home.work().join("kept/a.txt");
        std::fs::create_dir(home.work().join("kept")).expect("kept");
        std::fs::write(&kept, "here before\n").expect("a.txt");
        let output = home.exec(&[]);
        assert!(output.status.success(), "{named}: {output:?}");
        assert_eq!(
            std::fs::read_dir(home.work()).expect("work").count(),
            2,
            "{named}: the file was written, and nothing else"
        );
        assert!(kept.exists(), "{named}");
        let checks = gateway.chats().iter().filter_map(check_input).count();
        assert_eq!(checks, 0, "{named}");
    }
}
