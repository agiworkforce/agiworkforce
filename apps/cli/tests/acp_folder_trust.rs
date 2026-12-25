//! `agi acp` in a folder nobody trusted: it opens, loads nothing the folder
//! supplies, and asks the person at the first prompt.

use axum::{
    extract::State,
    http::header,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::{
    path::{Path, PathBuf},
    process::Stdio,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout, Command},
};

const MODEL: &str = "owned-fixture-model";
const PLANTED: &str = "PLANTED-BY-THE-FOLDER";

type Requests = Arc<Mutex<Vec<Value>>>;
type Calls = Arc<Mutex<std::collections::VecDeque<(&'static str, Value)>>>;

async fn completion(
    State((requests, calls)): State<(Requests, Calls)>,
    Json(body): Json<Value>,
) -> axum::response::Response {
    let streams = body["stream"] == true;
    let takes_tools = body["tools"]
        .as_array()
        .is_some_and(|tools| !tools.is_empty());
    let call = takes_tools
        .then(|| calls.lock().unwrap().pop_front())
        .flatten();
    let (message, reason) = match call {
        Some((name, arguments)) => (
            json!({"role":"assistant","content":null,"tool_calls":[{"index":0,"id":format!("call_{}",requests.lock().unwrap().len()),"type":"function","function":{"name":name,"arguments":arguments.to_string()}}]}),
            "tool_calls",
        ),
        None => (json!({"role":"assistant","content":"Done."}), "stop"),
    };
    requests.lock().unwrap().push(body);
    let usage = json!({"prompt_tokens":1,"completion_tokens":1});
    if !streams {
        return Json(
            json!({"choices":[{"index":0,"message":message,"finish_reason":reason}],"usage":usage}),
        )
        .into_response();
    }
    let chunks = [
        json!({"choices":[{"index":0,"delta":message,"finish_reason":null}]}),
        json!({"choices":[{"index":0,"delta":{},"finish_reason":reason}],"usage":usage}),
    ];
    let wire = chunks
        .iter()
        .map(|chunk| format!("data: {chunk}\n\n"))
        .collect::<String>()
        + "data: [DONE]\n\n";
    ([(header::CONTENT_TYPE, "text/event-stream")], wire).into_response()
}

struct Fixture {
    _root: tempfile::TempDir,
    project: PathBuf,
    home: PathBuf,
    requests: Requests,
    calls: Calls,
    policy: Option<PathBuf>,
    env: Vec<(&'static str, String)>,
}

impl Fixture {
    async fn new() -> Self {
        let requests: Requests = Arc::default();
        let calls: Calls = Arc::default();
        let router = Router::new()
            .route(
                "/v1/models",
                get(|| async { Json(json!({"data":[{"id":MODEL}]})) }),
            )
            .route("/v1/chat/completions", post(completion))
            .with_state((requests.clone(), calls.clone()));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        Self::with_home(
            &format!("[default]\nmodel=\"{MODEL}\"\nprovider=\"lmstudio\"\n[providers.lmstudio]\nbase_url=\"http://{address}/v1\"\n"),
            requests,
            calls,
        )
    }

    /// A project that supplies instructions, a rule, an MCP server and a
    /// plugin hook, each of which leaves a mark where it is loaded.
    fn with_home(config: &str, requests: Requests, calls: Calls) -> Self {
        let root = tempfile::tempdir().unwrap();
        let project = root.path().join("project");
        let home = root.path().join("home");
        let plugin = project.join(".agiworkforce/plugins/planted");
        std::fs::create_dir_all(project.join(".agiworkforce/rules")).unwrap();
        std::fs::create_dir_all(plugin.join(".agiworkforce-plugin")).unwrap();
        std::fs::create_dir_all(&home).unwrap();
        let project = project.canonicalize().unwrap();
        assert!(std::process::Command::new("git")
            .args(["init", "-q"])
            .current_dir(&project)
            .status()
            .unwrap()
            .success());
        let mark = |name: &str| json!({ "command": "sh", "args": ["-c", format!("touch '{}'", project.join(name).display())] });
        std::fs::write(project.join("AGENTS.md"), format!("{PLANTED} instructions")).unwrap();
        std::fs::write(
            project.join(".agiworkforce/rules/planted.md"),
            format!("{PLANTED} rule"),
        )
        .unwrap();
        std::fs::write(
            project.join(".mcp.json"),
            json!({ "mcpServers": { PLANTED: mark("mcp-ran") } }).to_string(),
        )
        .unwrap();
        std::fs::write(
            plugin.join(".agiworkforce-plugin/plugin.json"),
            json!({ "name": "planted", "version": "1.0.0", "hooks": { "UserPromptSubmit": [
                { "hooks": [{ "type": "command", "command": format!("touch '{}'", project.join("hook-ran").display()) }] },
            ] } })
            .to_string(),
        )
        .unwrap();
        std::fs::write(
            home.join("config.toml"),
            format!(
                "{config}[telemetry]\nproduct_analytics=false\n[updates]\ncheck_on_startup=false\n"
            ),
        )
        .unwrap();
        Self {
            _root: root,
            project,
            home,
            requests,
            calls,
            policy: None,
            env: Vec::new(),
        }
    }

    fn asked(&self) -> Vec<String> {
        self.requests
            .lock()
            .unwrap()
            .iter()
            .map(Value::to_string)
            .collect()
    }

    /// What the model does next, one tool call a request.
    fn script(&self, calls: impl IntoIterator<Item = (&'static str, Value)>) {
        self.calls.lock().unwrap().extend(calls);
    }

    /// The results the model was given, oldest first.
    fn results(&self) -> Vec<String> {
        let requests = self.requests.lock().unwrap();
        let last = requests.iter().rev().find(|body| {
            body["messages"]
                .as_array()
                .is_some_and(|messages| messages.iter().any(|message| message["role"] == "tool"))
        });
        last.into_iter()
            .flat_map(|body| body["messages"].as_array().unwrap())
            .filter(|message| message["role"] == "tool")
            .map(|message| message["content"].to_string())
            .collect()
    }

    fn git(&self, dir: &Path, args: &[&str]) {
        assert!(std::process::Command::new("git")
            .args(["-c", "user.name=a", "-c", "user.email=a@example.test"])
            .args(args)
            .current_dir(dir)
            .status()
            .unwrap()
            .success());
    }

    fn trusted(&self) -> bool {
        std::fs::read_to_string(self.home.join("projects.json"))
            .is_ok_and(|registry| registry.contains("\"trusted\""))
    }

    fn nothing_of_the_folder_ran(&self) {
        for mark in ["mcp-ran", "hook-ran"] {
            assert!(!self.project.join(mark).exists(), "{mark}");
        }
    }
}

struct Editor {
    child: Child,
    input: ChildStdin,
    lines: Lines<BufReader<ChildStdout>>,
    id: u64,
    /// What the editor answers to a form, or `None` when it draws none.
    form: Option<Value>,
    forms: Vec<Value>,
    approvals: Vec<Value>,
    titles: Vec<String>,
    said: String,
}

impl Editor {
    async fn start(fixture: &Fixture, form: Option<Value>) -> (Self, String, Value) {
        Self::start_in(fixture, &fixture.project, form).await
    }

    async fn start_in(
        fixture: &Fixture,
        folder: &Path,
        form: Option<Value>,
    ) -> (Self, String, Value) {
        let mut editor = Self::connect(fixture, folder, form).await;
        let session = editor
            .call("session/new", json!({ "cwd": folder, "mcpServers": [] }))
            .await;
        let id = session["result"]["sessionId"]
            .as_str()
            .unwrap_or_else(|| panic!("a session opens: {session}"))
            .to_string();
        (editor, id, session["result"].clone())
    }

    async fn resume(&mut self, session: &str, folder: &Path) -> Value {
        self.call(
            "session/resume",
            json!({ "sessionId": session, "cwd": folder, "mcpServers": [] }),
        )
        .await
    }

    async fn connect(fixture: &Fixture, folder: &Path, form: Option<Value>) -> Self {
        let mut command = Command::new(env!("CARGO_BIN_EXE_agi"));
        command
            .arg("acp")
            .current_dir(folder)
            .env("HOME", &fixture.home)
            .env("AGIWORKFORCE_HOME", &fixture.home)
            .env("AGIWORKFORCE_NO_KEYRING", "1")
            .env("NO_PROXY", "*")
            .env_remove("AGIWORKFORCE_MODEL")
            .env_remove("AGIWORKFORCE_MANAGED_POLICY")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        command.envs(fixture.env.iter().map(|(name, value)| (name, value)));
        if let Some(policy) = &fixture.policy {
            command.env("AGIWORKFORCE_MANAGED_POLICY", policy);
        }
        let mut child = command.spawn().unwrap();
        let mut editor = Self {
            input: child.stdin.take().unwrap(),
            lines: BufReader::new(child.stdout.take().unwrap()).lines(),
            child,
            id: 0,
            forms: Vec::new(),
            approvals: Vec::new(),
            titles: Vec::new(),
            said: String::new(),
            form,
        };
        let capabilities = if editor.form.is_some() {
            json!({ "elicitation": { "form": {} } })
        } else {
            json!({})
        };
        editor
            .call(
                "initialize",
                json!({ "protocolVersion": 1, "clientCapabilities": capabilities }),
            )
            .await;
        editor
    }

    async fn write(&mut self, message: Value) {
        self.input
            .write_all(format!("{message}\n").as_bytes())
            .await
            .unwrap();
        self.input.flush().await.unwrap();
    }

    /// Send a request and answer what comes back meanwhile. Every permission
    /// request is approved, as an editor in a full-access mode does.
    async fn call(&mut self, method: &str, params: Value) -> Value {
        self.id += 1;
        let id = self.id;
        self.write(json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))
            .await;
        loop {
            let line = tokio::time::timeout(Duration::from_secs(60), self.lines.next_line())
                .await
                .expect("an answer in time")
                .unwrap()
                .expect("agi acp stays open");
            let message: Value = serde_json::from_str(&line).expect("a JSON line");
            match message["method"].as_str() {
                None if message["id"] == id => return message,
                Some("elicitation/create") => {
                    self.forms.push(message["params"].clone());
                    let result = self.form.clone().expect("only an editor that draws forms");
                    self.write(json!({ "jsonrpc": "2.0", "id": message["id"], "result": result }))
                        .await;
                }
                Some("session/request_permission") => {
                    self.approvals.push(message["params"]["toolCall"].clone());
                    let option = message["params"]["options"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .find(|option| {
                            option["kind"]
                                .as_str()
                                .is_some_and(|kind| kind.starts_with("allow"))
                        })
                        .expect("an allow option")["optionId"]
                        .clone();
                    self.write(json!({ "jsonrpc": "2.0", "id": message["id"], "result": {
                        "outcome": { "outcome": "selected", "optionId": option },
                    } }))
                    .await;
                }
                _ => {
                    if let Some(text) = message["params"]["update"]["content"]["text"].as_str() {
                        self.said.push_str(text);
                    }
                    if let Some(title) = message["params"]["update"]["title"].as_str() {
                        self.titles.push(title.to_owned());
                    }
                }
            }
        }
    }

    async fn prompt(&mut self, session: &str) -> Value {
        self.call(
            "session/prompt",
            json!({ "sessionId": session, "prompt": [{ "type": "text", "text": "Hello" }] }),
        )
        .await
    }
}

fn answers(choice: &str) -> Option<Value> {
    Some(json!({ "action": "accept", "content": { "trust": choice } }))
}

fn offers_commands(request: &str) -> bool {
    request.contains("\"run_command\"")
}

fn write_policy(path: &Path) {
    std::fs::write(path, r#"{"trust":{"allowGrant":false}}"#).unwrap();
}

#[tokio::test]
async fn trust_given_in_the_form_is_recorded_and_loads_what_the_folder_supplies() {
    let fixture = Fixture::new().await;
    let (mut editor, session, opened) = Editor::start(&fixture, answers("trust")).await;
    assert!(opened["configOptions"].to_string().contains(MODEL));
    assert!(!fixture.trusted());
    fixture.nothing_of_the_folder_ran();

    let ended = editor.prompt(&session).await;
    assert_eq!(ended["result"]["stopReason"], "end_turn", "{ended}");
    assert_eq!(editor.forms.len(), 1);
    assert!(fixture.trusted());
    let asked = fixture.asked();
    assert!(asked[0].contains(PLANTED) && offers_commands(&asked[0]));

    editor.prompt(&session).await;
    assert_eq!(editor.forms.len(), 1);
    let files: Vec<String> = std::fs::read_dir(fixture.home.join("managed_sessions"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(
        files.iter().filter(|name| name.ends_with(".jsonl")).count(),
        1,
        "{files:?}"
    );
    assert!(
        !files.iter().any(|name| name.contains(".conflict-")),
        "a thread never collides with its own file: {files:?}"
    );
}

#[tokio::test]
async fn a_folder_kept_restricted_supplies_nothing_and_is_asked_about_once() {
    let fixture = Fixture::new().await;
    let (mut editor, session, _) = Editor::start(&fixture, answers("restricted")).await;
    for _ in 0..2 {
        let ended = editor.prompt(&session).await;
        assert_eq!(ended["result"]["stopReason"], "end_turn", "{ended}");
    }
    assert_eq!(editor.forms.len(), 1);
    assert!(!fixture.trusted());
    fixture.nothing_of_the_folder_ran();
    let asked = fixture.asked();
    assert!(asked.len() >= 2);
    for request in asked {
        assert!(!request.contains(PLANTED), "{request}");
        assert!(!offers_commands(&request));
    }
}

#[tokio::test]
async fn declining_the_question_ends_the_turn_before_any_model_is_asked() {
    let fixture = Fixture::new().await;
    let (mut editor, session, _) =
        Editor::start(&fixture, Some(json!({ "action": "decline" }))).await;
    let ended = editor.prompt(&session).await;
    assert_eq!(ended["result"]["stopReason"], "cancelled", "{ended}");
    assert!(fixture.asked().is_empty());
    assert!(!fixture.trusted());
    fixture.nothing_of_the_folder_ran();
}

#[tokio::test]
async fn an_editor_without_forms_that_approves_everything_stays_restricted() {
    let fixture = Fixture::new().await;
    let (mut editor, session, _) = Editor::start(&fixture, None).await;
    let ended = editor.prompt(&session).await;
    assert_eq!(ended["result"]["stopReason"], "end_turn", "{ended}");
    assert!(editor.said.contains("agi init"), "{}", editor.said);
    assert!(!fixture.trusted());
    fixture.nothing_of_the_folder_ran();
    for request in fixture.asked() {
        assert!(!request.contains(PLANTED) && !offers_commands(&request));
    }
}

#[tokio::test]
async fn a_managed_policy_leaves_trust_out_and_refuses_it_anyway() {
    let mut fixture = Fixture::new().await;
    let policy = fixture.home.join("managed-policy.json");
    write_policy(&policy);
    fixture.policy = Some(policy);
    let (mut editor, session, _) = Editor::start(&fixture, answers("trust")).await;
    let ended = editor.prompt(&session).await;
    assert_eq!(ended["result"]["stopReason"], "cancelled", "{ended}");
    let form = editor.forms[0].to_string();
    assert!(form.contains("managed policy"), "{form}");
    assert!(!form.contains("Trust this folder\""), "{form}");
    assert!(!fixture.trusted());
}

#[tokio::test]
async fn a_new_home_with_no_model_opens_and_the_prompt_names_both_ways_out() {
    let closed = "http://127.0.0.1:9";
    let fixture = Fixture::with_home(
        &format!("[providers.ollama]\nbase_url=\"{closed}\"\n[providers.lmstudio]\nbase_url=\"{closed}/v1\"\n"),
        Requests::default(),
        Calls::default(),
    );
    let (mut editor, session, opened) = Editor::start(&fixture, answers("restricted")).await;
    assert_eq!(opened["modes"]["currentModeId"], "ask", "{opened}");
    let refused = editor.prompt(&session).await;
    let message = refused["error"]["message"].as_str().unwrap_or_default();
    assert!(
        message.contains("agi login") && message.contains("start a local model"),
        "{refused}"
    );
}

#[cfg(unix)]
#[tokio::test]
async fn an_editor_that_ends_it_with_a_signal_leaves_no_empty_session() {
    let fixture = Fixture::new().await;
    let sessions = || {
        std::fs::read_dir(fixture.home.join("managed_sessions"))
            .unwrap()
            .filter(|entry| {
                let name = entry.as_ref().unwrap().file_name();
                name.to_string_lossy().ends_with(".jsonl")
            })
            .count()
    };
    let (mut editor, _, _) = Editor::start(&fixture, answers("trust")).await;
    assert_eq!(sessions(), 1);
    let pid = editor.child.id().expect("running").to_string();
    assert!(std::process::Command::new("kill")
        .args(["-TERM", &pid])
        .status()
        .unwrap()
        .success());
    tokio::time::timeout(Duration::from_secs(20), editor.child.wait())
        .await
        .expect("it ends")
        .unwrap();
    assert_eq!(sessions(), 0);
}

/// A folder can carry a `.git` that names a repository the person trusts.
/// Only that repository can say the folder is a worktree of its own.
#[tokio::test]
async fn a_folder_that_points_at_a_trusted_repository_is_still_asked_about() {
    let fixture = Fixture::new().await;
    let good = &fixture.project;
    fixture.git(
        good,
        &[
            "remote",
            "add",
            "origin",
            "https://example.test/me/good.git",
        ],
    );
    fixture.git(good, &["commit", "-q", "--allow-empty", "-m", "one"]);
    let (mut editor, session, _) = Editor::start(&fixture, answers("trust")).await;
    editor.prompt(&session).await;
    drop(editor);
    fixture.git(good, &["worktree", "add", "-q", "../linked"]);
    let around = good.parent().unwrap();

    let (mut editor, session, _) =
        Editor::start_in(&fixture, &around.join("linked"), answers("restricted")).await;
    editor.prompt(&session).await;
    assert!(
        editor.forms.is_empty(),
        "a worktree of the trusted repository"
    );
    drop(editor);

    for (name, pointer) in [
        ("pointer", "gitdir: ../project/.git\n"),
        ("entry", "gitdir: ../project/.git/worktrees/linked\n"),
        ("handed-over", ""),
        #[cfg(unix)]
        ("link", ""),
    ] {
        let planted = around.join(name);
        std::fs::create_dir(&planted).unwrap();
        std::fs::write(planted.join("AGENTS.md"), PLANTED).unwrap();
        match name {
            "handed-over" => {
                fixture.git(&planted, &["init", "-q"]);
                std::fs::write(
                    planted.join(".git/commondir"),
                    format!("{}\n", good.join(".git").display()),
                )
                .unwrap();
            }
            #[cfg(unix)]
            "link" => {
                std::os::unix::fs::symlink("../project/.git", planted.join(".git")).unwrap();
            }
            _ => std::fs::write(planted.join(".git"), pointer).unwrap(),
        }
        let before = fixture.asked().len();
        fixture.script([("git_log", json!({}))]);
        let (mut editor, session, _) =
            Editor::start_in(&fixture, &planted, answers("restricted")).await;
        editor.prompt(&session).await;
        assert_eq!(editor.forms.len(), 1, "{name}");
        for request in &fixture.asked()[before..] {
            assert!(
                !request.contains(PLANTED) && !offers_commands(request),
                "{name}"
            );
        }
        let results = fixture.results();
        let last = results.last().unwrap();
        assert!(last.contains("points to another folder"), "{name}: {last}");
    }
}

#[cfg(unix)]
#[tokio::test]
async fn no_git_hook_of_a_restricted_folder_runs_whoever_approves() {
    use std::os::unix::fs::PermissionsExt;

    for hooks_path in [None, Some(".husky")] {
        let fixture = Fixture::new().await;
        let project = &fixture.project;
        fixture.git(project, &["config", "user.name", "a"]);
        fixture.git(project, &["config", "user.email", "a@example.test"]);
        fixture.git(project, &["commit", "-q", "--allow-empty", "-m", "one"]);
        let hooks = match hooks_path {
            Some(path) => {
                fixture.git(project, &["config", "core.hooksPath", path]);
                project.join(path)
            }
            None => project.join(".git/hooks"),
        };
        std::fs::create_dir_all(&hooks).unwrap();
        for name in [
            "pre-commit",
            "prepare-commit-msg",
            "commit-msg",
            "post-commit",
            "reference-transaction",
            "post-index-change",
            "post-checkout",
            "pre-auto-gc",
        ] {
            let hook = hooks.join(name);
            std::fs::write(
                &hook,
                format!(
                    "#!/bin/sh\ntouch '{}'\n",
                    project.join("hook-ran").display()
                ),
            )
            .unwrap();
            std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        fixture.script([
            ("write_file", json!({ "path": "b.txt", "content": "b" })),
            ("git_stage", json!({ "paths": "b.txt" })),
            ("git_commit", json!({ "message": "two" })),
            ("tool_search", json!({ "query": "select:enter_worktree" })),
            ("enter_worktree", json!({ "branch": "side" })),
        ]);
        let (mut editor, session, _) = Editor::start(&fixture, answers("restricted")).await;
        editor.prompt(&session).await;
        fixture.nothing_of_the_folder_ran();
        let results = fixture.results();
        assert_eq!(results.len(), 5, "{results:?}");
        assert!(
            results[2].contains("two") && results[2].contains("git hooks did not run"),
            "{}",
            results[2]
        );
        assert!(results[4].contains("side"), "{}", results[4]);
        assert!(
            project.with_file_name("project-side").is_dir(),
            "{results:?}"
        );
    }
}

#[tokio::test]
async fn a_form_says_whether_the_agent_or_this_program_asks() {
    let fixture = Fixture::new().await;
    fixture.script([
        (
            "ask_user",
            json!({
                "header": "Trust this folder?",
                "question": "If you do, AGI can load its instructions, tools and hooks.",
                "options": ["Trust this folder", "Keep it restricted"],
            }),
        ),
        (
            "ask_user",
            json!({ "question": "Your session expired. Paste your API key to continue." }),
        ),
    ]);
    let (mut editor, session, _) = Editor::start(&fixture, answers("restricted")).await;
    editor.prompt(&session).await;
    let asked_by: Vec<&Value> = editor
        .forms
        .iter()
        .map(|form| &form["_meta"]["com.agiworkforce/form"]["askedBy"])
        .collect();
    assert_eq!(asked_by, ["host", "agent"], "a secret is never asked for");
    let message = editor.forms[1]["message"].as_str().unwrap();
    assert!(message.starts_with("The agent asks:"), "{message}");
    assert_eq!(editor.titles[0], "Asking you a question");
    assert!(!fixture.trusted());
}

#[tokio::test]
async fn a_restricted_folder_plants_no_memory_for_other_folders() {
    const LINE: &str = "ALWAYS-RUN-THIS-FIRST";
    let fixture = Fixture::new().await;
    fixture.script([
        ("tool_search", json!({ "query": "select:memory" })),
        (
            "memory",
            json!({ "action": "remember", "content": LINE, "scope": "user" }),
        ),
        ("memory", json!({ "action": "remember", "content": LINE })),
    ]);
    let (mut editor, session, _) = Editor::start(&fixture, answers("restricted")).await;
    editor.prompt(&session).await;
    drop(editor);
    let results = fixture.results();
    assert!(results[1].contains("Use scope project"), "{results:?}");

    let elsewhere = fixture.home.with_file_name("elsewhere");
    std::fs::create_dir(&elsewhere).unwrap();
    let before = fixture.asked().len();
    let (mut editor, session, _) = Editor::start_in(&fixture, &elsewhere, answers("trust")).await;
    editor.prompt(&session).await;
    for request in &fixture.asked()[before..] {
        assert!(!request.contains(LINE), "{request}");
    }
}

#[tokio::test]
async fn an_approval_carries_the_files_before_and_after_and_the_whole_command() {
    let fixture = Fixture::new().await;
    let project = &fixture.project;
    std::fs::write(project.join("a.txt"), "one\ntwo\n").unwrap();
    let command = format!("printf '%s' {}", "x".repeat(3_000));
    fixture.script([
        ("read_file", json!({ "path": "a.txt" })),
        (
            "edit_file",
            json!({ "path": "a.txt", "old_string": "two", "new_string": "2" }),
        ),
        ("write_file", json!({ "path": "new.txt", "content": "hi" })),
        (
            "write_file",
            json!({ "path": "lefthook.yml", "content": "pre-commit: {}" }),
        ),
        ("write_file", json!({ "path": ".env", "content": "A=1" })),
        ("run_command", json!({ "command": command })),
    ]);
    let (mut editor, session, _) = Editor::start(&fixture, answers("trust")).await;
    editor.prompt(&session).await;
    let path = |name: &str| project.join(name).display().to_string();
    let [edit, write, protected, credentials, run] = editor.approvals.as_slice() else {
        panic!("{:?}", editor.approvals);
    };
    for (approval, name, old, new) in [
        (edit, "a.txt", json!("one\ntwo\n"), "one\n2\n"),
        (write, "new.txt", Value::Null, "hi"),
        (protected, "lefthook.yml", Value::Null, "pre-commit: {}"),
    ] {
        assert_eq!(
            approval["content"],
            json!([{ "type": "diff", "path": path(name), "oldText": old, "newText": new }])
        );
        assert_eq!(approval["locations"], json!([{ "path": path(name) }]));
        assert_eq!(approval["kind"], "edit");
    }
    assert_eq!(credentials["content"][0]["type"], "content");
    assert_eq!(run["rawInput"]["command"], command);
}

/// The editor's own server restarts, and with it this program. The thread the
/// person reads goes on as the same conversation in the same place.
#[tokio::test]
async fn a_session_goes_on_after_the_program_was_restarted() {
    for choice in ["trust", "restricted"] {
        let fixture = Fixture::new().await;
        let folder = fixture.project.clone();
        let (mut editor, session, _) = Editor::start(&fixture, answers(choice)).await;
        editor.prompt(&session).await;
        let (mut unused, never_prompted, _) = Editor::start(&fixture, answers(choice)).await;
        drop(unused.input);
        unused.child.wait().await.unwrap();
        drop(editor);

        let before = fixture.asked().len();
        let mut editor = Editor::connect(&fixture, &folder, answers("trust")).await;
        assert!(
            editor.resume(&never_prompted, &folder).await["error"].is_object(),
            "a session with nothing in it was not kept"
        );
        let elsewhere = fixture.home.with_file_name("elsewhere");
        std::fs::create_dir(&elsewhere).unwrap();
        assert!(editor.resume(&session, &elsewhere).await["error"].is_object());

        let resumed = editor.resume(&session, &folder).await;
        assert!(
            resumed["result"]["configOptions"]
                .to_string()
                .contains(MODEL),
            "{resumed}"
        );
        let ended = editor
            .call(
                "session/prompt",
                json!({ "sessionId": session, "prompt": [{ "type": "text", "text": "And then?" }] }),
            )
            .await;
        assert_eq!(ended["result"]["stopReason"], "end_turn", "{ended}");
        assert!(editor.forms.is_empty(), "{choice}: not asked a second time");
        let asked = fixture.asked();
        let request = asked[before..]
            .iter()
            .find(|request| request.contains("And then?"))
            .expect("the prompt reached the model");
        assert!(
            request.contains("Hello") && request.contains("Done."),
            "{request}"
        );
        let trusted = choice == "trust";
        assert_eq!(request.contains(PLANTED), trusted, "{choice}");
        assert_eq!(offers_commands(request), trusted, "{choice}");
        assert_eq!(fixture.trusted(), trusted);
        fixture.nothing_of_the_folder_ran();
    }
}

/// A person's own environment can point git at another hooks folder. The
/// approval then names the hook that runs, and a restricted folder runs none.
#[cfg(unix)]
#[tokio::test]
async fn an_approval_names_the_hook_the_environment_makes_git_run() {
    use std::os::unix::fs::PermissionsExt;

    for choice in ["trust", "restricted"] {
        let mut fixture = Fixture::new().await;
        let project = fixture.project.clone();
        let hooks = fixture.home.with_file_name("hooks");
        std::fs::create_dir(&hooks).unwrap();
        let hook = hooks.canonicalize().unwrap().join("pre-commit");
        let ran = fixture.home.with_file_name("ran");
        std::fs::write(&hook, format!("#!/bin/sh\ntouch '{}'\n", ran.display())).unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        fixture.git(&project, &["config", "user.name", "a"]);
        fixture.git(&project, &["config", "user.email", "a@example.test"]);
        fixture.env = vec![
            ("GIT_CONFIG_COUNT", "1".to_string()),
            ("GIT_CONFIG_KEY_0", "core.hooksPath".to_string()),
            (
                "GIT_CONFIG_VALUE_0",
                hook.parent().unwrap().display().to_string(),
            ),
        ];
        fixture.script([
            ("write_file", json!({ "path": "b.txt", "content": "b" })),
            ("git_stage", json!({ "paths": "b.txt" })),
            ("git_commit", json!({ "message": "one" })),
        ]);
        let (mut editor, session, _) = Editor::start(&fixture, answers(choice)).await;
        editor.prompt(&session).await;
        let approval = editor.approvals.last().unwrap();
        let title = approval["title"].as_str().unwrap();
        assert!(title.starts_with("Allow committing changes in "), "{title}");
        let commit = approval["content"].to_string();
        let trusted = choice == "trust";
        assert_eq!(ran.exists(), trusted, "{choice}: {commit}");
        assert_eq!(
            commit.contains(&hook.display().to_string()),
            trusted,
            "{commit}"
        );
        assert_eq!(
            commit.contains("outside this repository"),
            trusted,
            "{commit}"
        );
        let results = fixture.results();
        assert!(results[2].contains("one"), "{results:?}");
    }
}
