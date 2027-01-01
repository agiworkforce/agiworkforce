//! `agi council` as a person runs it, against an account server on this machine.

mod support;

use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::process::{Command, Output, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};

use base64::Engine;
use serde_json::{json, Value};
use support::{Gateway, Request};
use tempfile::TempDir;

const RUN_ID: &str = "00000000-0000-4000-8000-000000000001";

fn fixture(name: &str) -> Value {
    let all: Value = serde_json::from_str(include_str!("../src/cloud/council/fixtures.json"))
        .expect("the council fixtures");
    all[name].clone()
}

fn working(revision: u64) -> Value {
    let mut run = fixture("run");
    run["revision"] = json!(revision);
    run["outcome"] = Value::Null;
    run["answer"] = Value::Null;
    run["stage"] = json!("respond");
    run["agents"][1]["status"] = json!("working");
    run
}

fn held(reason: &str, message: &str) -> Value {
    let mut run = working(3);
    run["hold"] = json!({ "reason": reason, "message": message });
    run
}

/// An account whose council is as `follow` gives it, look by look; the last stays.
fn account(overview: Value, follow: Vec<Value>) -> Gateway {
    let looks = AtomicUsize::new(0);
    Gateway::replying(move |request| {
        let path = request.path.split('?').next().unwrap_or_default();
        let posted: Value = serde_json::from_str(&request.body).unwrap_or(Value::Null);
        let reply = match path {
            "/api/council" => overview.clone(),
            "/api/council/estimate" => fixture("estimate"),
            "/api/chat/conversations" => json!({ "conversation": {
                "id": posted["id"], "title": "New chat", "archived": false, "pinned": false,
                "updated_at": "2026-12-26T09:00:00.000Z",
            } }),
            "/api/council/runs" => json!({ "run": working(1) }),
            path if path.ends_with("/actions") => {
                let mut run = working(4);
                if posted["action"] == "cancel" {
                    run["outcome"] = json!("cancelled");
                }
                json!({ "run": run })
            }
            path if path == format!("/api/council/runs/{RUN_ID}") => {
                let look = looks.fetch_add(1, Ordering::SeqCst).min(follow.len() - 1);
                json!({ "changed": true, "run": follow[look] })
            }
            _ => json!({}),
        };
        (200, ("application/json", reply.to_string()))
    })
}

struct Person {
    home: TempDir,
}

impl Person {
    fn new() -> Self {
        Self {
            home: TempDir::new().expect("a home"),
        }
    }

    fn council(&self, account: &Gateway, args: &[&str]) -> Command {
        let claims =
            base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(br#"{"sub":"person"}"#);
        let mut command = support::agi();
        command
            .arg("council")
            .args(args)
            .current_dir(self.home.path())
            .env("HOME", self.home.path())
            .env("AGIWORKFORCE_HOME", self.home.path().join(".agiworkforce"))
            .env("AGIWORKFORCE_API_BASE", format!("http://{}", account.host))
            .env("AGIWORKFORCE_JWT", format!("e30.{claims}.fixture"))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        command
    }

    fn run(&self, account: &Gateway, args: &[&str]) -> Output {
        self.council(account, args).output().expect("agi council")
    }
}

fn stdout(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

fn sent<'a>(requests: &'a [Request], path: &str) -> Vec<&'a Request> {
    requests
        .iter()
        .filter(|request| {
            request.head.starts_with("POST") && request.path.split('?').next() == Some(path)
        })
        .collect()
}

#[test]
fn a_council_is_shown_started_followed_and_reported() {
    let account = account(fixture("overview"), vec![working(2), fixture("run")]);

    let output = Person::new().run(&account, &["Which database should we use?", "--yes"]);

    let (said, told) = (stdout(&output), stderr(&output));
    assert_eq!(output.status.code(), Some(0), "{told}");
    for expected in [
        "Default Council",
        "Architect    Model one",
        "Very high cost",
        "Usually: 12% of your week",
        "At most, then it stops: 30% of your week",
        &format!("Started council {RUN_ID}"),
        "Answering independently (step 4 of 8)",
        "Responder 1 (Model one): working",
    ] {
        assert!(told.contains(expected), "{expected}: {told}");
    }
    let answer = said
        .find("Use the **relational** one.")
        .expect("the answer");
    let report = said.find("Council: Finished with gaps").expect("a report");
    assert!(answer < report, "{said}");
    for expected in [
        "One critic could not answer.",
        "How much the load will grow",
        "The report covers 90 days",
        "Used: 14% of your week",
    ] {
        assert!(said.contains(expected), "{expected}: {said}");
    }
    assert!(!format!("{said}{told}").contains('$'), "{said}{told}");

    let requests = account.requests();
    let estimated: Value =
        serde_json::from_str(&sent(&requests, "/api/council/estimate")[0].body).expect("json");
    assert_eq!(estimated, json!({ "objectiveChars": 29, "denseChars": 0 }));
    let opened: Value =
        serde_json::from_str(&sent(&requests, "/api/chat/conversations")[0].body).expect("json");
    let started: Value =
        serde_json::from_str(&sent(&requests, "/api/council/runs")[0].body).expect("json");
    assert_eq!(started["conversationId"], opened["id"]);
    assert_eq!(started["objective"], "Which database should we use?");
    assert!(started.get("attached").is_none());
    assert_eq!(
        started["limit"],
        fixture("estimate")["estimate"]["suggestedLimit"]
    );
    assert!(sent(&requests, "/api/council/runs")[0]
        .head
        .to_lowercase()
        .contains("x-agi-surface: cli"));
}

#[test]
fn without_a_terminal_or_yes_nothing_starts() {
    let account = account(fixture("overview"), vec![fixture("run")]);

    let output = Person::new().run(&account, &["Which database?"]);

    assert_eq!(output.status.code(), Some(1));
    let told = stderr(&output);
    assert!(told.contains("Usually: 12% of your week"), "{told}");
    assert!(
        told.contains("Nothing was started") && told.contains("--yes"),
        "{told}"
    );
    let requests = account.requests();
    assert!(sent(&requests, "/api/council/runs").is_empty());
    assert!(sent(&requests, "/api/chat/conversations").is_empty());
}

#[test]
fn an_unavailable_council_gives_the_servers_reason() {
    let mut overview = fixture("overview");
    overview["available"] = json!(false);
    overview["unavailable"] = json!({ "reason": "plan", "message": "Council is in other plans." });
    let account = account(overview, vec![fixture("run")]);

    let output = Person::new().run(&account, &["Which database?", "--yes"]);

    assert_eq!(output.status.code(), Some(1));
    assert!(
        stderr(&output).contains("Council is in other plans."),
        "{}",
        stderr(&output)
    );
    assert_eq!(account.requests().len(), 1);
}

#[test]
fn a_piped_question_and_a_saved_council_are_sent() {
    let account = account(fixture("overview"), vec![fixture("run")]);
    let person = Person::new();
    let mut command = person.council(&account, &["--saved", "contracts", "--yes"]);
    let mut child = command.stdin(Stdio::piped()).spawn().expect("agi council");
    child
        .stdin
        .take()
        .expect("stdin")
        .write_all(b"Which database?\n")
        .expect("a question");

    let output = child.wait_with_output().expect("agi council");

    let told = stderr(&output);
    assert_eq!(output.status.code(), Some(0), "{told}");
    assert!(told.starts_with("Contracts\n"), "{told}");
    let requests = account.requests();
    let started: Value =
        serde_json::from_str(&sent(&requests, "/api/council/runs")[0].body).expect("json");
    assert_eq!(started["objective"], "Which database?");
    assert_eq!(
        started["config"],
        fixture("overview")["presets"][0]["config"]
    );
}

/// Runs `agi council` with `input` on standard input, and says what is left of it after.
fn with_input(account: &Gateway, args: &[&str], input: &[u8]) -> (Output, usize) {
    let person = Person::new();
    let mut held = tempfile::tempfile().expect("a file");
    held.write_all(input).expect("input");
    held.seek(SeekFrom::Start(0)).expect("the start");
    let output = person
        .council(account, args)
        .stdin(held.try_clone().expect("standard input"))
        .output()
        .expect("agi council");
    let mut left = Vec::new();
    held.read_to_end(&mut left).expect("the rest");
    (output, left.len())
}

#[test]
fn a_question_leaves_standard_input_to_the_loop_around_it() {
    let account = account(fixture("overview"), vec![fixture("run")]);
    let rest = b"Second question?\nThird question?\n";

    let (output, left) = with_input(&account, &["First question?", "--yes"], rest);

    assert_eq!(output.status.code(), Some(0), "{}", stderr(&output));
    assert_eq!(left, rest.len());
    let requests = account.requests();
    let started: Value =
        serde_json::from_str(&sent(&requests, "/api/council/runs")[0].body).expect("json");
    assert!(started.get("attached").is_none(), "{started}");
}

#[test]
fn a_question_does_not_wait_for_a_standard_input_left_open() {
    let account = account(fixture("overview"), vec![fixture("run")]);
    let person = Person::new();
    let mut command = person.council(&account, &["Which database?", "--yes"]);
    let mut child = command.stdin(Stdio::piped()).spawn().expect("agi council");
    let open = child.stdin.take().expect("stdin");
    let started = std::time::Instant::now();
    while child.try_wait().expect("a status").is_none() {
        if started.elapsed() > std::time::Duration::from_secs(20) {
            child.kill().expect("killed");
            panic!("it waited for standard input");
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    drop(open);
    assert_eq!(sent(&account.requests(), "/api/council/runs").len(), 1);
}

#[test]
fn bytes_that_are_not_text_are_refused_in_plain_words() {
    let account = account(fixture("overview"), vec![fixture("run")]);

    let (output, _) = with_input(&account, &["Review", "--stdin", "--yes"], &[0xff, 0xfe, 0]);

    assert_eq!(output.status.code(), Some(1));
    assert!(
        stderr(&output).contains("reads UTF-8 text only"),
        "{}",
        stderr(&output)
    );
    assert!(account.requests().is_empty());
}

#[test]
fn standard_input_goes_along_with_a_question_when_it_is_asked_for() {
    let account = account(fixture("overview"), vec![fixture("run")]);
    let person = Person::new();
    let mut command = person.council(&account, &["Review this", "--stdin", "--yes"]);
    let mut child = command.stdin(Stdio::piped()).spawn().expect("agi council");
    child
        .stdin
        .take()
        .expect("stdin")
        .write_all("- ledger\n+ 帳簿\n".as_bytes())
        .expect("a diff");

    let output = child.wait_with_output().expect("agi council");

    let told = stderr(&output);
    assert_eq!(output.status.code(), Some(0), "{told}");
    assert!(told.contains("13 characters from standard input"), "{told}");
    let requests = account.requests();
    let body =
        |path| -> Value { serde_json::from_str(&sent(&requests, path)[0].body).expect("json") };
    assert_eq!(
        body("/api/council/estimate"),
        json!({ "objectiveChars": 24, "denseChars": 2 })
    );
    let started = body("/api/council/runs");
    assert_eq!(started["objective"], "Review this");
    assert_eq!(
        started["attached"],
        json!([{ "title": "Standard input", "text": "- ledger\n+ 帳簿" }])
    );
}

#[test]
fn json_is_the_only_thing_on_standard_output() {
    let account = account(fixture("overview"), vec![fixture("run")]);

    let output = Person::new().run(&account, &["Which database?", "--yes", "--json"]);

    assert_eq!(output.status.code(), Some(0), "{}", stderr(&output));
    let value: Value = serde_json::from_slice(&output.stdout).expect("one JSON value");
    assert_eq!(value["ok"], json!(true));
    assert_eq!(value["run"], fixture("run"));
    assert!(value["url"]
        .as_str()
        .is_some_and(|url| url.contains("/chat/00000000-0000-4000-8000-000000000002")));
}

#[test]
fn a_council_that_waits_prints_what_for_and_how_to_go_on() {
    let account = account(
        fixture("overview"),
        vec![held("plan_approval", "The plan is ready.")],
    );

    let output = Person::new().run(&account, &["follow", RUN_ID]);

    assert_eq!(output.status.code(), Some(75), "{}", stderr(&output));
    let said = stdout(&output);
    assert!(said.contains("The plan is ready."), "{said}");
    assert!(
        said.contains(&format!("agi council approve {RUN_ID}")),
        "{said}"
    );
}

#[test]
fn approving_sends_the_action_and_follows() {
    let account = account(fixture("overview"), vec![fixture("run")]);

    let output = Person::new().run(&account, &["approve", RUN_ID]);

    assert_eq!(output.status.code(), Some(0), "{}", stderr(&output));
    let requests = account.requests();
    let actions = sent(&requests, &format!("/api/council/runs/{RUN_ID}/actions"));
    let action: Value = serde_json::from_str(&actions[0].body).expect("json");
    assert_eq!(action, json!({ "action": "approve_plan" }));
    assert!(stdout(&output).contains("Finished with gaps"));
}

#[test]
fn stopping_needs_a_yes_and_says_what_stays_unfinished() {
    let account = account(fixture("overview"), vec![fixture("run")]);
    let person = Person::new();

    let refused = person.run(&account, &["stop", RUN_ID]);
    assert_eq!(refused.status.code(), Some(1));
    assert!(
        stderr(&refused).contains("would stay unfinished"),
        "{}",
        stderr(&refused)
    );
    assert!(account.requests().is_empty());

    let stopped = person.run(&account, &["stop", RUN_ID, "--yes"]);
    assert_eq!(stopped.status.code(), Some(0), "{}", stderr(&stopped));
    assert!(stdout(&stopped).contains("Stopped the council."));
    let action: Value = serde_json::from_str(&account.requests()[0].body).expect("json");
    assert_eq!(action, json!({ "action": "cancel" }));
}

#[cfg(unix)]
#[test]
fn ctrl_c_leaves_the_council_running_and_says_how_to_come_back() {
    let account = account(fixture("overview"), vec![working(2)]);
    let person = Person::new();
    let mut child = person
        .council(&account, &["Which database?", "--yes"])
        .spawn()
        .expect("agi council");
    let mut told = BufReader::new(child.stderr.take().expect("stderr"));
    let mut seen = String::new();
    while !seen.contains("(step 4 of 8)") {
        assert_ne!(told.read_line(&mut seen).expect("stderr"), 0, "{seen}");
    }

    let interrupt = Command::new("kill")
        .args(["-INT", &child.id().to_string()])
        .status()
        .expect("kill");
    assert!(interrupt.success());
    while told.read_line(&mut seen).expect("stderr") != 0 {}

    assert_eq!(child.wait().expect("exit").code(), Some(130), "{seen}");
    for expected in [
        "The council keeps running in your account.",
        &format!("agi council follow {RUN_ID}"),
        &format!("agi council stop {RUN_ID}"),
    ] {
        assert!(seen.contains(expected), "{expected}: {seen}");
    }
    assert!(account
        .requests()
        .iter()
        .all(|request| !request.path.ends_with("/actions")));
}
