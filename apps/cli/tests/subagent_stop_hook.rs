//! A SubagentStop hook hears of a subagent once it has stopped, can send it
//! back to work, and hears of one that ended without an answer. What an agent
//! answered before a hook sent it back outlives a failure after that.

mod support;

use std::process::{Output, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};

use serde_json::{json, Value};
use support::{reply_to, Gateway, Outside, Request};

const MODEL: &str = "nvidia/vendor/model-x";
const CHILD: &str = "write-the-tax-page";
const ASKED: &str = "delegate-the-docs";
const ANSWER: &str = "the page is written";
const BLOCK_ONCE: &str =
    r#"case "$input" in *'"stop_hook_active":true'*) ;; *) echo run-the-tests >&2; exit 2;; esac"#;

fn calls(calls: &[(&str, Value)]) -> (&'static str, String) {
    let chunk = |delta: Value, finish: Option<&str>| {
        json!({
            "id": "t", "object": "chat.completion.chunk",
            "choices": [{ "index": 0, "delta": delta, "finish_reason": finish }],
        })
    };
    let calls: Vec<Value> = calls
        .iter()
        .enumerate()
        .map(|(index, (name, arguments))| {
            json!({
                "index": index, "id": format!("call_{index}"), "type": "function",
                "function": { "name": name, "arguments": arguments.to_string() },
            })
        })
        .collect();
    let call = chunk(json!({ "tool_calls": calls }), None);
    let end = chunk(json!({}), Some("tool_calls"));
    (
        "text/event-stream",
        format!("data: {call}\n\ndata: {end}\n\ndata: [DONE]\n\n"),
    )
}

fn delegate(count: usize) -> (&'static str, String) {
    let tasks: Vec<_> = (0..count)
        .map(|page| {
            let prompt = format!("{CHILD} {page}");
            (
                "task",
                json!({ "description": "Write docs/tax.md", "prompt": prompt }),
            )
        })
        .collect();
    calls(&tasks)
}

fn answered_a_call(request: &Request) -> bool {
    request.body.contains("\"role\":\"tool\"")
}

struct Run {
    output: Output,
    told: Vec<Value>,
    home: tempfile::TempDir,
}

impl Run {
    fn said(&self) -> String {
        format!(
            "{}{}",
            String::from_utf8_lossy(&self.output.stdout),
            String::from_utf8_lossy(&self.output.stderr)
        )
    }

    fn saved(&self, folder: &str) -> String {
        let folder = self.home.path().join(".agiworkforce").join(folder);
        std::fs::read_dir(folder)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|entry| std::fs::read_to_string(entry.path()).ok())
            .collect()
    }
}

fn run(gateway: &Gateway, decision: &str) -> Run {
    run_with(gateway, "SubagentStop", decision)
}

/// Runs `agi` with a hook on `event` that notes what it is told, then does
/// `decision`.
fn run_with(gateway: &Gateway, event: &str, decision: &str) -> Run {
    let home = tempfile::tempdir().expect("home");
    let config = home.path().join(".agiworkforce");
    let work = home.path().join("work");
    std::fs::create_dir_all(&config).expect("config folder");
    std::fs::create_dir(&work).expect("work folder");
    std::fs::write(
        config.join("config.toml"),
        format!(
            "[providers.nvidia]\nbase_url = \"http://{}\"\n",
            gateway.host
        ),
    )
    .expect("config");
    let told = home.path().join("told.jsonl");
    let hook = format!(
        "input=$(cat); printf '%s\\n' \"$input\" >> '{}'; {decision}",
        told.display()
    );
    let hooks = config.join("hooks.json");
    std::fs::write(
        &hooks,
        json!({ "sandbox": false, "hooks": { event: [{ "command": hook }] } }).to_string(),
    )
    .expect("hooks");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&hooks, std::fs::Permissions::from_mode(0o600)).expect("chmod");
    }
    let outside = Outside::closed();
    let agi = |args: &[&str]| {
        let mut command = support::agi();
        outside.hold(&mut command);
        command
            .current_dir(&work)
            .stdin(Stdio::null())
            .env("HOME", home.path())
            .env("AGIWORKFORCE_HOME", &config)
            .env("NVIDIA_API_KEY", "qa-made-up-key")
            .args(args)
            .output()
            .expect("run agi")
    };
    assert!(agi(&["init"]).status.success());
    let output = agi(&["--model", MODEL, "--dangerously-skip-permissions", ASKED]);
    let told = std::fs::read_to_string(&told)
        .unwrap_or_default()
        .lines()
        .map(|line| serde_json::from_str(line).expect("the hook reads JSON"))
        .collect();
    Run { output, told, home }
}

#[test]
fn a_subagent_stop_hook_hears_the_result_and_can_send_the_subagent_back() {
    let gateway = Gateway::replying(|request| {
        let reply = if request.body.contains(ASKED) {
            if answered_a_call(request) {
                reply_to(request, "all done")
            } else {
                delegate(1)
            }
        } else if request.body.contains("run-the-tests") {
            reply_to(request, "the tests pass")
        } else if answered_a_call(request) {
            reply_to(request, ANSWER)
        } else {
            calls(&[(
                "todo_write",
                json!({ "todos": [{ "content": "write", "status": "pending" }] }),
            )])
        };
        (200, reply)
    });
    let ran = run(&gateway, BLOCK_ONCE);

    let told: Vec<_> = ran
        .told
        .iter()
        .map(|input| {
            (
                input["event"].as_str().unwrap_or_default(),
                input["stop_hook_active"].as_bool().unwrap_or_default(),
                input["last_assistant_message"].as_str().unwrap_or_default(),
                input["agent_type"].as_str().unwrap_or_default(),
                input["tool_name"].as_str().unwrap_or_default(),
            )
        })
        .collect();
    let stopped = |active, message| ("SubagentStop", active, message, "general-purpose", "task");
    assert_eq!(
        told,
        [stopped(false, ANSWER), stopped(true, "the tests pass")],
        "{}",
        ran.said()
    );
    assert_eq!(ran.told[0]["agent_id"], ran.told[1]["agent_id"]);
    let parent = ran.told[0]["session_id"].as_str().expect("a session");
    assert!(ran.saved("managed_sessions").contains(parent));

    let last = gateway.chats().pop().expect("the parent's last request");
    assert!(last.body.contains("the tests pass"), "{}", last.body);
    assert!(!last.body.contains("host_note"), "{}", last.body);
    assert_eq!(ran.saved("plans"), "", "its to-do list went with it");
}

#[test]
fn a_subagent_out_of_steps_is_told_to_its_hooks_and_its_parent_only() {
    let steps = AtomicUsize::new(0);
    let gateway = Gateway::replying(move |request| {
        let reply = if !request.body.contains(ASKED) {
            let step = steps.fetch_add(1, Ordering::SeqCst);
            calls(&[(
                "read_file",
                json!({ "path": format!("missing-{step}.txt") }),
            )])
        } else if answered_a_call(request) {
            reply_to(request, "all done")
        } else {
            delegate(1)
        };
        (200, reply)
    });
    let ran = run(&gateway, "echo more >&2; exit 2");

    assert_eq!(ran.told.len(), 1, "{}", ran.said());
    let why = ran.told[0]["message"].as_str().expect("why it stopped");
    assert!(why.contains("step limit"), "{why}");
    let last = gateway.chats().pop().expect("the parent's last request");
    assert!(last.body.contains("Incomplete answer"), "{}", last.body);
    assert!(
        !ran.said().contains("step limit"),
        "it is not the person's turn that stopped: {}",
        ran.said()
    );
}

#[test]
fn a_subagent_that_failed_or_never_started_is_told_once_and_says_why() {
    let gateway = Gateway::replying(|request| {
        if !request.body.contains(ASKED) {
            std::thread::sleep(std::time::Duration::from_millis(200));
            return (
                400,
                ("application/json", r#"{"error":"no such page"}"#.into()),
            );
        }
        let reply = if answered_a_call(request) {
            reply_to(request, "all done")
        } else {
            delegate(8)
        };
        (200, reply)
    });
    let ran = run(&gateway, "echo more >&2; exit 2");

    let agents: std::collections::HashSet<_> = ran
        .told
        .iter()
        .map(|input| input["agent_id"].as_str().unwrap_or_default())
        .collect();
    assert_eq!((ran.told.len(), agents.len()), (8, 8), "{}", ran.said());
    let reasons: Vec<_> = ran
        .told
        .iter()
        .map(|input| input["message"].as_str().unwrap_or_default())
        .collect();
    assert!(reasons.iter().all(|why| !why.is_empty()), "{reasons:?}");
    let refused = "Maximum concurrent subagents reached";
    assert!(
        reasons.iter().any(|why| why.contains(refused)),
        "{reasons:?}"
    );
    let saved = ran.saved("managed_sessions");
    assert!(saved.contains(&format!("Stopped: {refused}")), "{saved}");
}

type Reply = (u16, (&'static str, String));

fn no_such_page() -> Reply {
    (
        400,
        ("application/json", r#"{"error":"no such page"}"#.into()),
    )
}

/// The main agent delegates once and finishes; its subagent answers, and
/// `after_the_hook` is what it gets once the hook has sent it back.
fn answers_then(after_the_hook: impl Fn(&Request) -> Reply + Send + 'static) -> Gateway {
    Gateway::replying(move |request| {
        if !request.body.contains(ASKED) {
            if request.body.contains("run-the-tests") {
                return after_the_hook(request);
            }
            return (200, reply_to(request, ANSWER));
        }
        let reply = if answered_a_call(request) {
            reply_to(request, "all done")
        } else {
            delegate(1)
        };
        (200, reply)
    })
}

fn assert_the_parent_reads_the_answer_and(reason: &str, gateway: &Gateway, ran: &Run) {
    let last = gateway.chats().pop().expect("the parent's last request");
    assert!(last.body.contains(ASKED), "{}", last.body);
    let answer = last.body.find(ANSWER);
    let line = last.body.find("Incomplete answer: ");
    assert!(answer.is_some() && answer < line, "{}", last.body);
    assert!(last.body.contains(reason), "{}", last.body);
    assert!(!last.body.contains("finished with status"), "{}", last.body);
    let ended = ran.told.last().expect("the hook hears how it ended");
    assert_eq!(ended["last_assistant_message"], ANSWER);
}

#[test]
fn a_subagent_answer_outlives_empty_replies_after_the_hook() {
    let gateway = answers_then(|request| (200, reply_to(request, "")));
    let ran = run(&gateway, BLOCK_ONCE);

    let sent_back = |request: &&Request| {
        !request.body.contains(ASKED) && request.body.contains("run-the-tests")
    };
    assert_eq!(gateway.chats().iter().filter(sent_back).count(), 2);
    assert_the_parent_reads_the_answer_and("returned no response", &gateway, &ran);
    assert!(
        ran.said().contains("returned no response"),
        "{}",
        ran.said()
    );
    let saved = ran.saved("managed_sessions");
    assert!(saved.contains("Stopped: "), "{saved}");
}

#[test]
fn a_subagent_answer_outlives_a_refused_request_after_the_hook() {
    let gateway = answers_then(|_| no_such_page());
    let ran = run(&gateway, BLOCK_ONCE);

    assert_the_parent_reads_the_answer_and("no such page", &gateway, &ran);
}

#[test]
fn a_subagent_answer_outlives_the_step_limit_after_the_hook() {
    let steps = AtomicUsize::new(0);
    let gateway = answers_then(move |_| {
        let step = steps.fetch_add(1, Ordering::SeqCst);
        let path = format!("missing-{step}.txt");
        (200, calls(&[("read_file", json!({ "path": path }))]))
    });
    let ran = run(&gateway, BLOCK_ONCE);

    let last = gateway.chats().pop().expect("the parent's last request");
    assert!(last.body.contains(ANSWER), "{}", last.body);
    assert!(last.body.contains("step limit"), "{}", last.body);
    assert_eq!(ran.told.len(), 2, "{}", ran.said());
}

#[test]
fn an_answer_shown_before_a_stop_hook_is_saved_when_the_turn_then_fails() {
    let gateway = Gateway::replying(|request| {
        if request.body.contains("run-the-tests") {
            return no_such_page();
        }
        (200, reply_to(request, ANSWER))
    });
    let ran = run_with(&gateway, "Stop", BLOCK_ONCE);

    assert_eq!(ran.output.status.code(), Some(1), "{}", ran.said());
    assert!(ran.said().contains(ANSWER), "{}", ran.said());
    assert!(ran.said().contains("no such page"), "{}", ran.said());
    let saved = ran.saved("managed_sessions");
    assert_eq!(saved.matches(ANSWER).count(), 1, "{saved}");
}
