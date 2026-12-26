use super::*;

use std::sync::{Arc, Mutex};

const MODEL: &str = "agi-e2e-local-fixture";
const ROUTE_KEY_ENV: &str = "AGI_TEST_ROOM_ROUTE_KEY";

/// A local server that keeps every request it was sent and lets the test
/// answer each one.
struct FixtureServer {
    base_url: String,
    requests: Arc<Mutex<Vec<serde_json::Value>>>,
    listed: Arc<Mutex<Listed>>,
    _task: Served,
}

/// What the LM Studio list of a fixture says of its one model.
#[derive(Clone, Copy)]
enum Listed {
    /// The server has no such list, as any other OpenAI-style server.
    Nowhere,
    Unloaded,
    Loaded {
        tokens: usize,
        most: usize,
    },
}

const MOST: usize = 1_048_576;

struct Served(tokio::task::JoinHandle<()>);

impl Drop for Served {
    fn drop(&mut self) {
        self.0.abort();
    }
}

impl FixtureServer {
    /// `loaded` is the context the LM Studio list states; without one the
    /// server has no such list.
    async fn start(
        loaded: Option<usize>,
        answer: impl Fn(&serde_json::Value, usize) -> String + Send + Sync + 'static,
    ) -> Self {
        let listed = loaded.map_or(Listed::Nowhere, |tokens| Listed::Loaded {
            tokens,
            most: MOST,
        });
        Self::listing(listed, answer).await
    }

    async fn listing(
        listed: Listed,
        answer: impl Fn(&serde_json::Value, usize) -> String + Send + Sync + 'static,
    ) -> Self {
        use axum::{
            http::{header, StatusCode},
            response::IntoResponse,
            routing::{get, post},
            Json, Router,
        };
        let requests = Arc::new(Mutex::new(Vec::new()));
        let kept = Arc::clone(&requests);
        let answer = Arc::new(answer);
        let listed = Arc::new(Mutex::new(listed));
        let stated = Arc::clone(&listed);
        let router = Router::new()
            .route(
                "/v1/models",
                get(|| async {
                    Json(serde_json::json!({ "object": "list", "data": [
                        { "id": MODEL }, { "id": a_priced_model() }
                    ]}))
                }),
            )
            .route(
                "/api/v1/models",
                get(move || {
                    let listed = *stated.lock().expect("listed");
                    async move {
                        let (loaded, most) = match listed {
                            Listed::Nowhere => return StatusCode::NOT_FOUND.into_response(),
                            Listed::Unloaded => (None, MOST),
                            Listed::Loaded { tokens, most } => (Some(tokens), most),
                        };
                        let models = [MODEL.to_string(), a_priced_model()].map(|id| {
                            let instances: Vec<_> = loaded
                                .map(|tokens| {
                                    serde_json::json!({
                                        "id": id, "config": { "context_length": tokens }
                                    })
                                })
                                .into_iter()
                                .collect();
                            serde_json::json!({
                                "type": "llm", "key": id, "max_context_length": most,
                                "loaded_instances": instances
                            })
                        });
                        Json(serde_json::json!({ "models": models })).into_response()
                    }
                }),
            )
            .route(
                "/v1/chat/completions",
                post(move |Json(body): Json<serde_json::Value>| {
                    let kept = Arc::clone(&kept);
                    let answer = Arc::clone(&answer);
                    async move {
                        let reply = {
                            let mut kept = kept.lock().expect("requests");
                            let earlier = kept.iter().filter(|sent| !is_summary(sent)).count();
                            kept.push(body.clone());
                            answer(&body, earlier)
                        };
                        match reply.strip_prefix(REFUSED) {
                            Some(body) => {
                                (StatusCode::BAD_REQUEST, body.to_string()).into_response()
                            }
                            None => ([(header::CONTENT_TYPE, "text/event-stream")], reply)
                                .into_response(),
                        }
                    }
                }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind fixture");
        let address = listener.local_addr().expect("fixture address");
        let task = tokio::spawn(async move {
            axum::serve(listener, router).await.expect("serve fixture");
        });
        Self {
            base_url: format!("http://{address}/v1"),
            requests,
            listed,
            _task: Served(task),
        }
    }

    fn now_lists(&self, listed: Listed) {
        *self.listed.lock().expect("listed") = listed;
    }

    fn requests(&self) -> Vec<serde_json::Value> {
        self.requests.lock().expect("requests").clone()
    }

    fn turn_requests(&self) -> Vec<serde_json::Value> {
        self.requests()
            .into_iter()
            .filter(|sent| !is_summary(sent))
            .collect()
    }

    fn summaries(&self) -> usize {
        self.requests()
            .iter()
            .filter(|sent| is_summary(sent))
            .count()
    }

    fn config(&self) -> CliConfig {
        let mut config = CliConfig::default();
        config.providers.insert(
            "lmstudio".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(self.base_url.clone()),
            },
        );
        config
    }
}

fn is_summary(request: &serde_json::Value) -> bool {
    request["messages"]
        .to_string()
        .contains("<untrusted_conversation>")
}

/// Starts an answer the fixture sends as HTTP 400 instead of a stream.
const REFUSED: &str = "400 ";

/// What a request comes to: a quarter of its characters, tools included.
fn prompt_tokens(request: &serde_json::Value) -> usize {
    (request["messages"].to_string().len() + request["tools"].to_string().len()) / 4
}

fn stream(delta: serde_json::Value, finish: &str, input_tokens: usize) -> String {
    format!(
        "data: {}\n\ndata: {}\n\ndata: [DONE]\n\n",
        serde_json::json!({ "choices": [{ "index": 0, "delta": delta, "finish_reason": null }] }),
        serde_json::json!({
            "choices": [{ "index": 0, "delta": {}, "finish_reason": finish }],
            "usage": { "prompt_tokens": input_tokens, "completion_tokens": 20,
                       "total_tokens": input_tokens + 20 }
        }),
    )
}

fn says(text: &str, request: &serde_json::Value) -> String {
    stream(
        serde_json::json!({ "content": text }),
        "stop",
        prompt_tokens(request),
    )
}

fn reads(path: &str, request: &serde_json::Value, round: usize) -> String {
    stream(
        serde_json::json!({ "tool_calls": [{
            "index": 0, "id": format!("call-{round}"), "type": "function",
            "function": {
                "name": "read_file",
                "arguments": serde_json::json!({ "path": path }).to_string()
            }
        }]}),
        "tool_calls",
        prompt_tokens(request),
    )
}

fn too_long(request: &serde_json::Value, limit: usize) -> String {
    let inner = serde_json::json!({ "error": {
        "message": format!(
            "prompt exceeds the context window: {} tokens > {} maximum input tokens",
            prompt_tokens(request), limit - 1
        ),
        "type": "invalid_request_error", "code": "context_length_exceeded"
    }});
    let message = format!("Engine protocol predict request returned 400: {inner}");
    format!(
        "event: error\ndata: {}\n\n",
        serde_json::json!({ "error": { "message": message }, "message": message })
    )
}

struct Folder {
    dir: tempfile::TempDir,
}

impl Folder {
    fn with_parts(parts: usize, characters: usize) -> Self {
        let dir = tempfile::Builder::new()
            .prefix("agi-room-")
            .tempdir_in(std::env::current_dir().expect("cwd"))
            .expect("folder");
        for part in 0..parts {
            let line = format!("part {part} keeps the importer table entry in place\n");
            std::fs::write(
                dir.path().join(format!("part_{part}.txt")),
                line.repeat(characters / line.len()),
            )
            .expect("part");
        }
        Self { dir }
    }

    fn part(&self, part: usize) -> String {
        self.dir
            .path()
            .join(format!("part_{part}.txt"))
            .display()
            .to_string()
    }
}

fn session_in(folder: &Folder) -> AgentSession {
    let context = crate::context::SystemContext {
        cwd: "/tmp".to_string(),
        git_branch: None,
        git_status_summary: None,
        git_remote_url: None,
        project_type: None,
        project_language: None,
        ci_providers: vec![],
        monorepo_type: None,
        package_manager: None,
        containerization: vec![],
        editor_configs: vec![],
        os: "test".to_string(),
        shell: "test".to_string(),
    };
    let mut session = AgentSession::new("fixture-local-model:latest", &context, None);
    session.provider = crate::models::lmstudio_provider();
    session.model = MODEL.to_string();
    session.quiet = true;
    session.skip_permissions = true;
    session.memory_enabled = false;
    session.set_session_persistence(false);
    session.hooks_config = hooks::HooksConfig::default();
    session.workspace_rules.clear();
    session.allowed_tools = Some(vec!["read_file".to_string()]);
    session.messages = vec![Message::text("system", "You are a coding agent.")];
    session.install_workspace_file_authority(
        crate::path_security::WorkspaceFileAuthority::new(folder.dir.path()).expect("authority"),
    );
    session
}

fn parts_of(folder: &Folder, parts: usize) -> Vec<String> {
    (0..parts).map(|part| folder.part(part)).collect()
}

/// Every tool result a request carries follows the call it answers.
fn assert_results_follow_their_calls(request: &serde_json::Value) {
    let mut asked = std::collections::HashSet::new();
    for message in request["messages"].as_array().expect("messages") {
        for call in message["tool_calls"].as_array().into_iter().flatten() {
            asked.insert(call["id"].as_str().expect("call id").to_string());
        }
        if message["role"] == "tool" {
            let answered = message["tool_call_id"].as_str().expect("result id");
            assert!(asked.contains(answered), "{answered} lost its call");
        }
    }
}

#[tokio::test]
async fn a_long_turn_makes_room_between_its_steps() {
    const ROUNDS: usize = 14;
    const WINDOW: usize = 128_000;
    let folder = Folder::with_parts(ROUNDS, 48_000);
    let parts = parts_of(&folder, ROUNDS);
    let server = FixtureServer::start(None, move |request, earlier| {
        if is_summary(request) {
            return says("Parts read so far keep the importer table.", request);
        }
        match parts.get(earlier) {
            Some(part) => reads(part, request, earlier),
            None => says("All parts are read.", request),
        }
    })
    .await;
    let mut session = session_in(&folder);

    let turn = session
        .send(
            &server.config(),
            "Read every part of the importer.",
            Box::new(|_| {}),
        )
        .await
        .expect("the turn finishes");

    assert_eq!(turn.response, "All parts are read.");
    let sent = server.turn_requests();
    assert_eq!(sent.len(), ROUNDS + 1);
    let largest = sent.iter().map(prompt_tokens).max().expect("requests");
    assert!(largest < WINDOW, "a step was sent with {largest} tokens");
    let last = sent.last().expect("last request");
    assert!(last["messages"]
        .to_string()
        .contains("Read every part of the importer."));
    for request in &sent {
        assert_results_follow_their_calls(request);
    }
    let times = sent
        .windows(2)
        .filter(|pair| prompt_tokens(&pair[1]) < prompt_tokens(&pair[0]))
        .count();
    assert!((1..ROUNDS / 2).contains(&times), "made room {times} times");
}

#[tokio::test]
async fn a_step_the_server_refuses_for_length_is_shortened_and_sent_once_more() {
    const LIMIT: usize = 16_384;
    let folder = Folder::with_parts(7, 8_000);
    let parts = parts_of(&folder, 7);
    let server = FixtureServer::start(None, refusing_beyond(LIMIT, parts)).await;
    let mut session = session_in(&folder);

    let turn = session
        .send(
            &server.config(),
            "Read every part of the importer.",
            Box::new(|_| {}),
        )
        .await
        .expect("the turn recovers");

    assert_eq!(turn.response, "All parts are read.");
    let refused = server
        .turn_requests()
        .iter()
        .filter(|sent| prompt_tokens(sent) >= LIMIT)
        .count();
    assert_eq!(refused, 1, "the same length was sent more than once");
}

fn heard(session: &mut AgentSession) -> Arc<Mutex<Vec<TuiAppEvent>>> {
    let events = Arc::new(Mutex::new(Vec::new()));
    let kept = Arc::clone(&events);
    session.on_tool_event = Some(super::super::ToolEventSink(Arc::new(move |event| {
        kept.lock().expect("events").push(event);
    })));
    events
}

fn warnings(events: &Arc<Mutex<Vec<TuiAppEvent>>>) -> Vec<String> {
    events
        .lock()
        .expect("events")
        .iter()
        .filter_map(|event| match event {
            TuiAppEvent::Notification {
                message, detail, ..
            } => Some(format!(
                "{message} {}",
                detail.as_deref().unwrap_or_default()
            )),
            _ => None,
        })
        .collect()
}

fn earlier_turns(session: &mut AgentSession) {
    for round in 0..8 {
        session.messages.push(Message::text(
            "user",
            format!(
                "Round {round}: {}",
                "describe the parser design ".repeat(60)
            ),
        ));
        session.messages.push(Message::text(
            "assistant",
            format!("Round {round}: {}", "the parser keeps a cursor ".repeat(60)),
        ));
    }
}

fn refusing_beyond(
    limit: usize,
    parts: Vec<String>,
) -> impl Fn(&serde_json::Value, usize) -> String + Send + Sync + 'static {
    move |request, earlier| {
        if prompt_tokens(request) >= limit {
            return too_long(request, limit);
        }
        if is_summary(request) {
            return says("Parts read so far keep the importer table.", request);
        }
        match parts.get(earlier) {
            Some(part) => reads(part, request, earlier),
            None => says("All parts are read.", request),
        }
    }
}

#[tokio::test]
async fn a_local_turn_stays_inside_what_the_server_loaded() {
    const LOADED: usize = 16_384;
    let folder = Folder::with_parts(9, 8_000);
    let server =
        FixtureServer::start(Some(LOADED), refusing_beyond(LOADED, parts_of(&folder, 9))).await;
    let mut session = session_in(&folder);
    let events = heard(&mut session);
    let hook_log = folder.dir.path().join("hooks.log");
    let logging = |event: &str| hooks::Hook {
        command: format!("echo {event} >> '{}'", hook_log.display()),
        args: Vec::new(),
        timeout: 5,
        blocking: true,
        matcher: None,
        if_condition: None,
        source: hooks::HookSource::User,
    };
    session.hooks_config = hooks::HooksConfig {
        hooks: ["PreCompact", "PostCompact"]
            .into_iter()
            .map(|event| (event.to_string(), vec![logging(event)]))
            .collect(),
        sandbox: Some(false),
    };
    let todos: crate::plan_mode::TodoList = serde_json::from_value(serde_json::json!({
        "items": [{ "content": "port the importer table", "status": "in_progress",
                    "priority": "high" }]
    }))
    .expect("to-do list");
    todos
        .save(&session.runtime_session_id)
        .expect("save to-dos");

    let turn = session
        .send(&server.config(), "Read every part.", Box::new(|_| {}))
        .await
        .expect("the turn finishes");

    assert_eq!(turn.response, "All parts are read.");
    let sent = server.turn_requests();
    assert_eq!(sent.len(), 10, "no request was refused or repeated");
    let last = sent.last().expect("last").to_string();
    assert!(last.contains("Read every part."), "{last}");
    assert!(last.contains("port the importer table"), "{last}");
    for request in &sent {
        assert_results_follow_their_calls(request);
    }
    assert!(server.summaries() > 0);
    assert_eq!(session.known_context_window(), Some(LOADED));
    assert!(session.context_usage(4_096).limit_tokens < LOADED);
    let all: usize = server.requests().iter().map(prompt_tokens).sum();
    assert_eq!(
        session.total_input_tokens as usize, all,
        "a summary went unbilled"
    );
    assert_eq!(
        session.cost_ledger.turns as usize,
        server.summaries() + 1,
        "one entry for each summary and one for the turn"
    );

    let told = events.lock().expect("events").clone();
    let compacted: Vec<(usize, usize)> = told
        .iter()
        .filter_map(|event| match event {
            TuiAppEvent::ContextCompacted {
                before_tokens,
                after_tokens,
            } => Some((*before_tokens, *after_tokens)),
            _ => None,
        })
        .collect();
    assert!(!compacted.is_empty());
    assert!(compacted.iter().all(|(before, after)| after < before));
    let hooks_run = std::fs::read_to_string(&hook_log).expect("hooks ran");
    let ran = |event: &str| hooks_run.matches(event).count();
    assert_eq!(ran("PreCompact"), ran("PostCompact"));
    assert!(ran("PostCompact") >= compacted.len());
}

#[tokio::test]
async fn a_small_loaded_window_is_told_once_with_the_remedy() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(Some(8_192), |request, _| says("Hello.", request)).await;
    let mut session = session_in(&folder);
    let events = heard(&mut session);
    for _ in 0..2 {
        session
            .send(&server.config(), "Hello", Box::new(|_| {}))
            .await
            .expect("the turn finishes");
    }
    let told = warnings(&events);
    assert_eq!(told.len(), 1, "{told:?}");
    assert!(told[0].contains("8,192 tokens of context"), "{told:?}");
    assert!(
        told[0].contains("Raise the context length in LM Studio"),
        "{told:?}"
    );
}

#[tokio::test]
async fn a_request_that_stays_too_long_names_the_figures_and_the_remedy() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(Some(8_192), |request, _| too_long(request, 8_192)).await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    let error = session
        .send(
            &server.config(),
            &"compare these importer rows ".repeat(1_150),
            Box::new(|_| {}),
        )
        .await
        .map(|turn| turn.response)
        .expect_err("nothing fits");
    assert!(
        server.turn_requests().len() <= 2,
        "the request was repeated"
    );
    let cli = crate::errors::cli_cause(&error).expect("typed");
    assert_eq!(cli.kind(), "context_overflow");
    let failure = cli.turn_failure();
    assert_eq!(failure.provider.as_deref(), Some("lmstudio"));
    assert!(
        failure.message.contains("8,192 tokens of context"),
        "{failure:?}"
    );
    assert!(
        failure.message.contains("this chat needs about"),
        "{failure:?}"
    );
    let remedy = "Raise the context length in LM Studio";
    assert!(cli.hint().contains(remedy));
    let shown = crate::errors::terminal_text(&error);
    assert_eq!(shown.matches(remedy).count(), 1, "{shown}");
    assert!(!failure.message.contains(remedy), "{failure:?}");
    let context = failure.local_context.expect("figures for a client");
    assert_eq!(context.loaded_tokens, Some(8_192));
    assert!(context.needed_tokens.is_some_and(|needed| needed > 8_192));
}

#[tokio::test]
async fn a_prompt_larger_than_a_local_window_is_refused_before_it_is_sent() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(Some(4_096), |request, _| says("Hello.", request)).await;
    let mut session = session_in(&folder);
    let error = session
        .send(&server.config(), &"word ".repeat(8_000), Box::new(|_| {}))
        .await
        .map(|turn| turn.response)
        .expect_err("too large");
    assert!(server.requests().is_empty());
    assert!(
        format!("{error:#}").contains("4,096 tokens of context"),
        "{error:#}"
    );
}

#[tokio::test]
async fn a_first_answer_sent_again_with_less_still_streams() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(None, |request, earlier| {
        if is_summary(request) {
            says("The parser keeps a cursor.", request)
        } else if earlier == 0 {
            too_long(request, 8_192)
        } else {
            says("Here is the answer.", request)
        }
    })
    .await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    let shown = Arc::new(Mutex::new(String::new()));
    let sink = Arc::clone(&shown);
    session
        .send(
            &server.config(),
            "Go on",
            Box::new(move |chunk| sink.lock().expect("shown").push_str(chunk)),
        )
        .await
        .expect("answered");
    assert_eq!(*shown.lock().expect("shown"), "Here is the answer.");
    let sent = server.turn_requests();
    assert_eq!(sent.len(), 2);
    assert!(prompt_tokens(&sent[1]) < prompt_tokens(&sent[0]));
}

fn cut_off(text: &str, input_tokens: usize) -> String {
    stream(
        serde_json::json!({ "content": text }),
        "length",
        input_tokens,
    )
}

#[tokio::test]
async fn an_answer_a_full_window_left_no_room_for_is_asked_for_again_with_less() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(Some(32_768), |request, earlier| {
        if is_summary(request) {
            says("The parser keeps a cursor.", request)
        } else if earlier == 0 {
            cut_off("", 32_700)
        } else {
            says("Here is the answer.", request)
        }
    })
    .await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    let turn = session
        .send(&server.config(), "Go on", Box::new(|_| {}))
        .await
        .expect("answered");
    assert_eq!(turn.response, "Here is the answer.");
    assert_eq!(server.turn_requests().len(), 2);
    let read: usize = server.requests()[1..].iter().map(prompt_tokens).sum();
    assert_eq!(
        session.total_input_tokens as usize,
        read + 32_700,
        "unbilled"
    );
}

#[tokio::test]
async fn a_window_that_stays_full_is_named_instead_of_the_models_longest_answer() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(Some(32_768), |_, _| cut_off("", 32_700)).await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    let error = session
        .send(&server.config(), "Go on", Box::new(|_| {}))
        .await
        .map(|turn| turn.response)
        .expect_err("no room");
    assert_eq!(server.turn_requests().len(), 2);
    assert!(
        format!("{error:#}").contains("32,768 tokens of context"),
        "{error:#}"
    );

    let partial = FixtureServer::start(Some(32_768), |_, _| cut_off("Half", 32_700)).await;
    let mut session = session_in(&folder);
    let events = heard(&mut session);
    let turn = session
        .send(&partial.config(), "Go on", Box::new(|_| {}))
        .await
        .expect("what was written is kept");
    assert_eq!(turn.response, "Half");
    let told = warnings(&events);
    assert!(
        told.iter().any(|line| line.contains("are full.")
            && line.contains("Raise the context length in LM Studio")),
        "{told:?}"
    );
}

#[tokio::test]
async fn an_answer_cut_with_room_to_spare_is_not_called_a_full_window() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(Some(32_768), |_, _| cut_off("", 1_000)).await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    let error = session
        .send(&server.config(), "Go on", Box::new(|_| {}))
        .await
        .map(|turn| turn.response)
        .expect_err("cut off");
    assert_eq!(server.requests().len(), 1);
    assert!(
        !format!("{error:#}").contains("tokens of context"),
        "{error:#}"
    );
}

#[tokio::test]
async fn a_summary_cut_off_while_the_model_was_still_reasoning_is_not_used() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(None, |request, earlier| {
        if is_summary(request) {
            let text = "Progress: part 1 has been read (via read";
            cut_off(text, prompt_tokens(request))
                .replace("\"completion_tokens\":20", "\"completion_tokens\":2048")
        } else if earlier == 0 {
            too_long(request, 8_192)
        } else {
            says("Here is the answer.", request)
        }
    })
    .await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    session
        .send(&server.config(), "Go on", Box::new(|_| {}))
        .await
        .expect("answered");
    assert_eq!(server.summaries(), 1);
    let last = server.turn_requests().last().expect("sent").to_string();
    assert!(!last.contains("(via read"), "{last}");
    assert!(last.contains("describe the parser design"), "{last}");
}

#[tokio::test]
async fn an_answer_already_begun_is_not_asked_for_again() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(None, |request, _| {
        format!(
            "data: {}\n\n{}",
            serde_json::json!({ "choices": [{
                "index": 0, "delta": { "content": "The importer" }, "finish_reason": null
            }]}),
            too_long(request, 8_192)
        )
    })
    .await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    session
        .send(&server.config(), "Go on", Box::new(|_| {}))
        .await
        .map(|turn| turn.response)
        .expect_err("cut off");
    assert_eq!(server.requests().len(), 1);
}

#[tokio::test]
async fn room_that_cannot_be_made_is_not_looked_for_at_every_step() {
    let folder = Folder::with_parts(4, 400);
    let parts = parts_of(&folder, 4);
    let server = FixtureServer::start(Some(40_960), move |request, earlier| {
        match parts.get(earlier) {
            Some(part) if !is_summary(request) => reads(part, request, earlier),
            _ => says("All parts are read.", request),
        }
    })
    .await;
    let mut session = session_in(&folder);
    session
        .send(
            &server.config(),
            &"compare these importer rows ".repeat(4_600),
            Box::new(|_| {}),
        )
        .await
        .expect("the turn finishes");
    assert_eq!(server.turn_requests().len(), 5);
    assert!(server.summaries() <= 1, "{} summaries", server.summaries());
}

#[tokio::test]
async fn a_local_chat_is_summarized_on_the_device_when_its_route_leaves_the_boundary() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(None, |request, _| says("Leaked.", request)).await;
    let mut session = session_in(&folder);
    assert_eq!(session.privacy_mode, PrivacyMode::Local);
    earlier_turns(&mut session);
    session.messages.push(Message::text("user", "Go on"));
    session.provider = crate::models::Provider::Custom {
        name: "fixture-remote-route".to_string(),
        base_url: format!("{}/chat/completions", server.base_url),
        api_key_env: Some(ROUTE_KEY_ENV.to_string()),
    };
    std::env::set_var(ROUTE_KEY_ENV, "fixture-key");
    let config = server.config();
    let mut room = TurnRoom::of_turn_opened_by_last(&session.messages, None);
    assert!(room.make_after_refusal(&mut session, &config, &[]).await);
    assert!(server.requests().is_empty(), "the chat left the device");
}

#[tokio::test]
async fn a_side_question_reads_the_summary_as_soon_as_a_running_turn_made_one() {
    let folder = Folder::with_parts(9, 8_000);
    let mut session = session_in(&folder);
    session.side_view = Some(super::super::SideView::new(
        CliConfig::default(),
        session
            .side_query(&CliConfig::default())
            .expect("side query"),
    ));
    let view = session.side_view.clone().expect("view");
    let answer = refusing_beyond(16_384, parts_of(&folder, 9));
    let seen = Arc::new(Mutex::new(Vec::new()));
    let kept = Arc::clone(&seen);
    let server = FixtureServer::start(Some(16_384), move |request, earlier| {
        if !is_summary(request) {
            let summarized = |text: &str| {
                text.contains(agiworkforce_agent_core::context::UNTRUSTED_SUMMARY_MARKER)
            };
            let side = view
                .read()
                .1
                .messages
                .iter()
                .any(|message| summarized(&message.text_content()));
            let sent = summarized(&request["messages"].to_string());
            kept.lock().expect("seen").push((sent, side));
        }
        answer(request, earlier)
    })
    .await;

    session
        .send(&server.config(), "Read every part.", Box::new(|_| {}))
        .await
        .expect("the turn finishes");

    let seen = seen.lock().expect("seen");
    assert!(seen.iter().any(|(sent, _)| *sent), "nothing was summarized");
    assert!(seen.iter().all(|(sent, side)| sent == side), "{seen:?}");
}

/// Give `session` a saved transcript of its own, as a chat a person can go
/// back in has.
fn save_beside(folder: &Folder, session: &mut AgentSession) {
    let mut managed = crate::runtime::session::ManagedSession::with_messages(
        uuid::Uuid::new_v4().to_string(),
        chrono::Utc::now(),
        session.messages.clone(),
    );
    managed.model = Some(session.model.clone());
    managed.routing_authority = Some(session.current_routing_authority());
    let model = session.model.clone();
    session
        .adopt_managed_session(managed, folder.dir.path().join("session.json"))
        .expect("adopt");
    session.model = model;
}

#[tokio::test]
async fn a_turn_summarized_midway_shows_every_step_and_can_be_taken_back() {
    let folder = Folder::with_parts(9, 8_000);
    let server =
        FixtureServer::start(Some(16_384), refusing_beyond(16_384, parts_of(&folder, 9))).await;
    let mut session = session_in(&folder);
    save_beside(&folder, &mut session);

    session
        .send(&server.config(), "Read every part.", Box::new(|_| {}))
        .await
        .expect("the turn finishes");

    assert!(server.summaries() > 0);
    let shown = session.shown_messages();
    let calls = shown.iter().map(tool_results_in).sum::<usize>();
    assert_eq!(calls, 9, "a step left the conversation the person sees");
    assert!(session.messages.len() < shown.len());

    // The automatic check still reads what the person asked for, not a summary.
    session.auto_review.forget_words();
    let parts = parts_of(&folder, 0);
    let next = FixtureServer::start(Some(16_384), refusing_beyond(16_384, parts)).await;
    session
        .send(&next.config(), "And now?", Box::new(|_| {}))
        .await
        .expect("the next turn finishes");
    let words = session.auto_review.words();
    let said: Vec<&str> = words.iter().map(|(text, _)| text.as_str()).collect();
    assert_eq!(said, ["Read every part.", "And now?"]);
    session
        .rewind_to(1, super::super::RewindMode::Conversation)
        .expect("back before the second prompt");

    session
        .rewind_to(0, super::super::RewindMode::Conversation)
        .expect("the prompt can be taken back");
    let left = session.shown_messages();
    assert!(!left.is_empty() && left.iter().all(|message| message.role == "system"));
    assert_eq!(session.messages.len(), left.len());
}

#[tokio::test]
async fn what_was_not_yet_remembered_is_still_remembered_after_a_summary() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(None, |request, _| says("A cursor.", request)).await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    session.messages.push(Message::text("user", "Go on"));
    let before = session.messages.len();
    session.memory_extracted_through = before - 1;
    let mut room = TurnRoom::of_turn_opened_by_last(&session.messages, None);
    assert!(
        room.make_after_refusal(&mut session, &server.config(), &[])
            .await
    );
    assert!(session.messages.len() < before);
    assert_eq!(
        session.memory_extracted_through,
        session.messages.len() - 1,
        "the prompt not yet read for memories was passed over"
    );
}

#[tokio::test]
async fn the_window_shown_is_the_catalogs_or_the_local_servers_and_never_a_guess() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(Some(32_768), |request, _| says("Hi.", request)).await;
    let mut session = session_in(&folder);
    assert_eq!(session.known_context_window(), None);
    session.refresh_local_window(&server.config()).await;
    assert_eq!(session.known_context_window(), Some(32_768));

    session.provider = crate::models::Provider::ManagedCloud;
    assert_eq!(session.known_context_window(), None);
    let model = crate::model_catalog::default_model();
    session.model = model.to_string();
    assert_eq!(
        session.known_context_window(),
        crate::model_catalog::find(model).map(|entry| entry.context_window)
    );
}

#[test]
fn a_reply_never_takes_the_whole_of_a_small_window_and_catalog_models_keep_theirs() {
    assert_eq!(reserved_for_reply(4_096, 8_192, false), 2_048);
    assert_eq!(reserved_for_reply(4_096, 4_096, false), 1_024);
    let max = CliConfig::default().default.max_tokens as usize;
    for model in crate::model_catalog::catalog().all() {
        if let Some(window) = stated_context_window(&model.id) {
            if window >= max * 2 {
                assert_eq!(reserved_for_reply(max, window, true), max, "{}", model.id);
            }
        }
    }
}

#[tokio::test]
async fn a_prompt_after_earlier_turns_can_be_taken_back_once_its_turn_was_summarized() {
    let folder = Folder::with_parts(9, 8_000);
    let server =
        FixtureServer::start(Some(16_384), refusing_beyond(16_384, parts_of(&folder, 9))).await;
    let mut session = session_in(&folder);
    let earlier = [("user", "Which importer?"), ("assistant", "The table one.")];
    for (role, text) in earlier {
        session.messages.push(Message::text(role, text));
    }
    save_beside(&folder, &mut session);
    session.memory_extracted_through = session.messages.len();

    session
        .send(&server.config(), "Read every part.", Box::new(|_| {}))
        .await
        .expect("the turn finishes");

    let asked = session
        .messages
        .iter()
        .position(|message| message.text_content() == "Read every part.")
        .expect("the prompt stays word for word");
    assert_eq!(asked, 2, "one summary stands for the earlier turn");
    assert!(
        server.summaries() > 1,
        "the turn's own steps were summarized"
    );
    let read_for_memories = session.memory_extracted_through;
    let shown = session.shown_messages();
    assert_eq!(shown.iter().map(tool_results_in).sum::<usize>(), 9);
    for (_, text) in earlier {
        assert!(shown.iter().any(|message| message.text_content() == text));
    }
    let listed = session.checkpoint_summaries();
    assert!(listed.last().expect("checkpoint").conversation_available());

    session
        .rewind_to(0, super::super::RewindMode::Conversation)
        .expect("the prompt can be taken back");
    let left: Vec<String> = session
        .shown_messages()
        .iter()
        .filter(|message| message.role != "system")
        .map(Message::text_content)
        .collect();
    assert_eq!(left, earlier.map(|(_, text)| text));
    assert_eq!(
        read_for_memories, asked,
        "what was read for memories is read again"
    );
}

#[tokio::test]
async fn what_was_read_for_memories_stays_read_when_only_what_follows_is_summarized() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(None, |request, _| says("A cursor.", request)).await;
    let mut session = session_in(&folder);
    earlier_turns(&mut session);
    session.memory_extracted_through = 9;
    let result = session.compact_from(&server.config(), 9, None).await;
    assert!(result.messages_compacted > 0);
    assert_eq!(session.memory_extracted_through, 9);
}

fn a_priced_model() -> String {
    crate::model_catalog::catalog()
        .all()
        .iter()
        .find(|model| model.input_price_per_1m > 0.0 && model.output_price_per_1m > 0.0)
        .expect("a priced model")
        .id
        .clone()
}

#[tokio::test]
async fn a_summary_made_during_a_turn_counts_toward_its_cost_and_its_cap() {
    const ROUNDS: usize = 9;
    const SUMMARY_TOKENS: usize = 100_000_000;
    let folder = Folder::with_parts(ROUNDS, 8_000);
    let parts = parts_of(&folder, ROUNDS);
    let server = FixtureServer::start(Some(16_384), move |request, earlier| {
        if is_summary(request) {
            return stream(
                serde_json::json!({ "content": "Parts read so far keep the table." }),
                "stop",
                SUMMARY_TOKENS,
            );
        }
        match parts.get(earlier) {
            Some(part) => reads(part, request, earlier),
            None => says("All parts are read.", request),
        }
    })
    .await;
    let mut session = session_in(&folder);
    session.model = a_priced_model();
    let cap = crate::cost_ledger::dollars_for(&session.model, 10_000_000, 0, 0, 0);
    session.max_budget_usd = Some(cap);

    let turn = session
        .send(&server.config(), "Read every part.", Box::new(|_| {}))
        .await
        .expect("the turn ends");

    assert_eq!(
        server.summaries(),
        1,
        "{} requests cost {} of {cap}",
        server.requests().len(),
        turn.cost_usd
    );
    assert!(
        server.turn_requests().len() < ROUNDS,
        "the turn went on past its cap"
    );
    assert!(turn.cost_usd > cap);
    assert!((turn.cost_usd - session.cost_ledger.total_usd).abs() < 1e-9);
    assert_eq!(turn.input_tokens, session.total_input_tokens);
    assert_eq!(turn.output_tokens, session.total_output_tokens);
}

fn refused_as_too_long(request: &serde_json::Value) -> String {
    let body = serde_json::json!({ "error": {
        "message": format!(
            "This model's maximum context length is 8192 tokens, and the request has {}.",
            prompt_tokens(request)
        ),
        "type": "invalid_request_error", "code": "context_length_exceeded"
    }});
    format!("{REFUSED}{body}")
}

#[tokio::test]
async fn a_refused_request_with_nothing_to_summarize_is_not_sent_unchanged() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(None, |request, _| refused_as_too_long(request)).await;
    let mut session = session_in(&folder);
    session.fallback_chain = Some(crate::routing::fallback::FallbackChain::parse(&format!(
        "{MODEL},another-fixture"
    )));
    let error = session
        .send(&server.config(), "Compare these rows.", Box::new(|_| {}))
        .await
        .map(|turn| turn.response)
        .expect_err("refused");
    assert_eq!(
        server.requests().len(),
        1,
        "the same request was sent again"
    );
    assert!(
        !format!("{error:#}").contains("summarized"),
        "nothing was summarized: {error:#}"
    );
}

#[tokio::test]
async fn an_unloaded_model_keeps_its_last_window_without_refusing_a_prompt_for_it() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(Some(16_384), |request, _| says("Hello.", request)).await;
    let mut session = session_in(&folder);
    session
        .send(&server.config(), "Hello", Box::new(|_| {}))
        .await
        .expect("answered");

    server.now_lists(Listed::Unloaded);
    session.refresh_local_window(&server.config()).await;
    assert_eq!(session.context_window(), 16_384);
    assert!(session.context_report(4_096).contains("last"));

    session
        .send(&server.config(), &"word ".repeat(16_000), Box::new(|_| {}))
        .await
        .expect("a figure that may have changed refuses nothing");

    server.now_lists(Listed::Loaded {
        tokens: 65_536,
        most: MOST,
    });
    session
        .send(&server.config(), "Hello", Box::new(|_| {}))
        .await
        .expect("answered");
    assert_eq!(session.known_context_window(), Some(65_536));
}

#[tokio::test]
async fn the_remedy_never_asks_for_more_than_the_model_holds_or_less_than_it_has() {
    let told_and_hint = |tokens, most| async move {
        let server = FixtureServer::listing(Listed::Loaded { tokens, most }, |request, _| {
            refused_as_too_long(request)
        })
        .await;
        let mut session = session_in(&Folder::with_parts(0, 0));
        let events = heard(&mut session);
        let error = session
            .send(&server.config(), "Compare these rows.", Box::new(|_| {}))
            .await
            .map(|turn| turn.response)
            .expect_err("refused");
        let hint = crate::errors::cli_cause(&error).expect("typed").hint();
        (warnings(&events), hint)
    };
    let (told, hint) = told_and_hint(8_192, 8_192).await;
    for line in told.iter().chain([&hint]) {
        assert!(!line.contains("Raise the context length"), "{line}");
        assert!(line.contains("the most this model holds"), "{line}");
    }
    assert_eq!(told.len(), 1);

    let (_, hint) = told_and_hint(131_072, MOST).await;
    assert!(hint.contains("Raise the context length"), "{hint}");
    assert!(!hint.contains("25,000"), "{hint}");

    let (_, hint) = told_and_hint(4_096, 16_000).await;
    assert!(hint.contains("Raise the context length"), "{hint}");
    assert!(!hint.contains("25,000"), "{hint}");
}

#[tokio::test]
async fn a_server_that_states_no_window_is_not_said_to_be_about_to() {
    let folder = Folder::with_parts(0, 0);
    let server = FixtureServer::start(None, |request, _| says("Hello.", request)).await;
    let mut session = session_in(&folder);
    assert!(session
        .context_report(4_096)
        .contains("is known once its server has loaded it"));
    session
        .send(&server.config(), "Hello", Box::new(|_| {}))
        .await
        .expect("answered");
    let report = session.context_report(4_096);
    assert!(!report.contains("is known once"), "{report}");
    assert!(report.contains("did not say how much"), "{report}");
}

#[test]
fn a_warning_shown_in_the_full_screen_view_holds_no_character_that_reorders_it() {
    let mut session = session_in(&Folder::with_parts(0, 0));
    session.model = "fixture-\u{202e}reversed".to_string();
    let _ = crate::tui::drain_tui_notices();
    crate::tui::set_tui_active(true);
    session.warn_of_a_full_window();
    let queued = crate::tui::drain_tui_notices();
    crate::tui::set_tui_active(false);
    let line = queued
        .iter()
        .find(|line| line.contains("reversed"))
        .expect("the warning reaches the view");
    assert!(!line.contains('\u{202e}'), "{line:?}");
}
