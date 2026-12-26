use super::*;

use std::sync::{Arc, Mutex};

const MODEL: &str = "agi-e2e-local-fixture";
const ROUTE_KEY_ENV: &str = "AGI_TEST_ROOM_ROUTE_KEY";

/// A local server that keeps every request it was sent and lets the test
/// answer each one.
struct FixtureServer {
    base_url: String,
    requests: Arc<Mutex<Vec<serde_json::Value>>>,
    _task: Served,
}

struct Served(tokio::task::JoinHandle<()>);

impl Drop for Served {
    fn drop(&mut self) {
        self.0.abort();
    }
}

impl FixtureServer {
    /// `loaded` is the context the LM Studio lists state; without one the
    /// server has no such list, as any other OpenAI-style server.
    async fn start(
        loaded: Option<usize>,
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
        let router = Router::new()
            .route(
                "/v1/models",
                get(|| async {
                    Json(serde_json::json!({ "object": "list", "data": [{ "id": MODEL }] }))
                }),
            )
            .route(
                "/api/v1/models",
                get(move || async move {
                    match loaded {
                        Some(tokens) => Json(serde_json::json!({ "models": [{
                            "type": "llm", "key": MODEL, "max_context_length": 1_048_576,
                            "loaded_instances": [{
                                "id": MODEL, "config": { "context_length": tokens }
                            }]
                        }]}))
                        .into_response(),
                        None => StatusCode::NOT_FOUND.into_response(),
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
                        ([(header::CONTENT_TYPE, "text/event-stream")], reply).into_response()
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
            _task: Served(task),
        }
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
    assert!(
        failure
            .message
            .contains("Raise the context length in LM Studio"),
        "{failure:?}"
    );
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
    let mut room = TurnRoom::of_turn_opened_by_last(&session.messages);
    assert!(room.make_after_refusal(&mut session, &config, &[]).await);
    assert!(server.requests().is_empty(), "the chat left the device");
}

#[tokio::test]
async fn a_turn_summarized_midway_shows_every_step_and_can_be_taken_back() {
    let folder = Folder::with_parts(9, 8_000);
    let server =
        FixtureServer::start(Some(16_384), refusing_beyond(16_384, parts_of(&folder, 9))).await;
    let mut session = session_in(&folder);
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

    session
        .send(&server.config(), "Read every part.", Box::new(|_| {}))
        .await
        .expect("the turn finishes");

    assert!(server.summaries() > 0);
    let shown = session.shown_messages();
    let calls = shown.iter().map(tool_results_in).sum::<usize>();
    assert_eq!(calls, 9, "a step left the conversation the person sees");
    assert!(session.messages.len() < shown.len());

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
    let mut room = TurnRoom::of_turn_opened_by_last(&session.messages);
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
