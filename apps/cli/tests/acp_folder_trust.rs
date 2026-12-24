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

async fn completion(
    State(requests): State<Requests>,
    Json(body): Json<Value>,
) -> axum::response::Response {
    let streams = body["stream"] == true;
    requests.lock().unwrap().push(body);
    let usage = json!({"prompt_tokens":1,"completion_tokens":1});
    if !streams {
        return Json(json!({"choices":[{"index":0,"message":{"role":"assistant","content":"Done."},"finish_reason":"stop"}],"usage":usage})).into_response();
    }
    let chunks = [
        json!({"choices":[{"index":0,"delta":{"role":"assistant","content":"Done."},"finish_reason":null}]}),
        json!({"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":usage}),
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
    policy: Option<PathBuf>,
}

impl Fixture {
    async fn new() -> Self {
        let requests: Requests = Arc::default();
        let router = Router::new()
            .route(
                "/v1/models",
                get(|| async { Json(json!({"data":[{"id":MODEL}]})) }),
            )
            .route("/v1/chat/completions", post(completion))
            .with_state(requests.clone());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        Self::with_home(
            &format!("[default]\nmodel=\"{MODEL}\"\nprovider=\"lmstudio\"\n[providers.lmstudio]\nbase_url=\"http://{address}/v1\"\n"),
            requests,
        )
    }

    /// A project that supplies instructions, a rule, an MCP server and a
    /// plugin hook, each of which leaves a mark where it is loaded.
    fn with_home(config: &str, requests: Requests) -> Self {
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
            policy: None,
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
    said: String,
}

impl Editor {
    async fn start(fixture: &Fixture, form: Option<Value>) -> (Self, String, Value) {
        let mut command = Command::new(env!("CARGO_BIN_EXE_agi"));
        command
            .arg("acp")
            .current_dir(&fixture.project)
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
        let session = editor
            .call(
                "session/new",
                json!({ "cwd": fixture.project, "mcpServers": [] }),
            )
            .await;
        let id = session["result"]["sessionId"]
            .as_str()
            .unwrap_or_else(|| panic!("a session opens: {session}"))
            .to_string();
        (editor, id, session["result"].clone())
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
