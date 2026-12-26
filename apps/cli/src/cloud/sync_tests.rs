//! Whole chats going up to an account that answers a push the way
//! `apps/web/app/api/chat/sync/route.ts` does.

use std::sync::{Arc, Mutex};

use agiworkforce_protocol::developer_session::ThreadAccountStanding;
use axum::extract::{DefaultBodyLimit, Path, State};
use axum::http::StatusCode;
use axum::routing::{delete, get, post};
use axum::Json;
use serde_json::{json, Value};

use super::chat::{self, SessionSnapshot, REMOVALS_PER_SYNC};
use super::client::{CloudClient, CloudError};
use super::state::SyncState;
use crate::models::Message;
use crate::platform::runtime::account_copy::{fingerprint, TakenBack};
use crate::platform::runtime::session::{
    ManagedSession, ManagedSessionRoutingAuthority, PrivacyMode,
};

const CHAT: &str = "3f1d2c4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
/// `MAX_SYNC_BODY_BYTES` of the account's route.
const BODY_MAX_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone)]
struct Row {
    id: String,
    role: String,
    content: String,
    version: u64,
}

#[derive(Default)]
struct Kept {
    /// The conversation's version, once it has one.
    conversation: Option<u64>,
    rows: Vec<Row>,
    clock: u64,
    /// Every request in order, as `METHOD last-path-part`.
    asked: Vec<String>,
    /// Answers a removal of the row that says this with this status.
    refuses: Option<(String, u16)>,
    /// Pushes to carry out and answer with a failure.
    lost_answers: usize,
    /// Pushes to carry out before that starts.
    good_answers: usize,
    /// The chat is in another workspace than the account's active one.
    hidden: bool,
    title: Option<String>,
    project: Option<String>,
    /// The projects this account may file a chat under. Its own deleted ones
    /// stay among them.
    projects: Vec<String>,
    deleted_projects: Vec<String>,
    archived_projects: Vec<String>,
    /// Answers for the account's projects with a failure.
    projects_unreadable: bool,
    /// The requests to the model, which it answers with "ok" or this status.
    completions: Vec<Value>,
    refuses_turns: Option<u16>,
    deleted: bool,
    /// The conversation's id belongs to someone else.
    anothers: bool,
    /// Takes nothing at all, as a workspace that turned chat sync off.
    blocked: bool,
}

#[derive(Clone, Default)]
struct Account(Arc<Mutex<Kept>>);

impl Account {
    /// An account that has the chat, with rows `row-0` and on.
    fn holding(said: &[(&str, &str)]) -> Self {
        let account = Self::default();
        {
            let mut kept = account.0.lock().unwrap();
            kept.conversation = Some(1);
            kept.clock = 1;
            kept.rows = said
                .iter()
                .enumerate()
                .map(|(index, (role, content))| Row {
                    id: format!("row-{index}"),
                    role: role.to_string(),
                    content: content.to_string(),
                    version: 1,
                })
                .collect();
        }
        account
    }

    fn set(&self, change: impl FnOnce(&mut Kept)) -> &Self {
        change(&mut self.0.lock().unwrap());
        self
    }

    /// Any change on the web gives the chat's row a new version.
    fn changed_on_the_web(&self, change: impl FnOnce(&mut Kept)) -> &Self {
        self.set(|kept| {
            change(kept);
            kept.clock += 1;
            kept.conversation = Some(kept.clock);
        })
    }

    /// As `releaseDeletedProjectContents` does for the owner's project.
    fn delete_project(&self, id: &str) {
        self.changed_on_the_web(|kept| {
            kept.deleted_projects.push(id.to_string());
            kept.project = kept.project.take().filter(|project| project != id);
        });
    }

    fn says(&self) -> Vec<String> {
        let kept = self.0.lock().unwrap();
        kept.rows.iter().map(|row| row.content.clone()).collect()
    }

    fn ids(&self) -> Vec<String> {
        let kept = self.0.lock().unwrap();
        kept.rows.iter().map(|row| row.id.clone()).collect()
    }

    fn asked(&self) -> Vec<String> {
        std::mem::take(&mut self.0.lock().unwrap().asked)
    }

    async fn serve(&self) -> (CloudClient, tokio::task::JoinHandle<()>) {
        let router = axum::Router::new()
            .route("/api/chat/conversations/{id}", get(read))
            .route(
                "/api/chat/conversations/{id}/messages/{row}",
                delete(remove),
            )
            .route("/api/chat/sync", post(push))
            .route("/api/projects/sync", get(list_projects))
            .route("/api/llm/v1/chat/completions", post(complete))
            .layer(DefaultBodyLimit::max(BODY_MAX_BYTES))
            .with_state(self.clone());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let client = CloudClient::for_test(&format!("http://{}", listener.local_addr().unwrap()));
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        (client, server)
    }
}

async fn read(
    State(Account(kept)): State<Account>,
    Path(id): Path<String>,
) -> (StatusCode, Json<Value>) {
    let mut kept = kept.lock().unwrap();
    kept.asked.push("GET".to_string());
    if kept.hidden || kept.conversation.is_none() {
        let missing = json!({ "error": "Conversation not found" });
        return (StatusCode::NOT_FOUND, Json(missing));
    }
    let rows: Vec<Value> = kept
        .rows
        .iter()
        .map(|row| json!({ "id": row.id, "role": row.role, "content": row.content }))
        .collect();
    let page = json!({
        "conversation": {
            "id": id, "title": "The chat", "updated_at": "2026-12-25T00:00:00Z",
            "archived": false, "pinned": false,
        },
        "messages": rows,
        "hasMore": false,
    });
    (StatusCode::OK, Json(page))
}

async fn remove(
    State(Account(kept)): State<Account>,
    Path((_, id)): Path<(String, String)>,
) -> (StatusCode, Json<Value>) {
    let mut kept = kept.lock().unwrap();
    let Some(row) = kept.rows.iter().find(|row| row.id == id).cloned() else {
        return (StatusCode::NOT_FOUND, Json(json!({ "error": "gone" })));
    };
    kept.asked.push(format!("DELETE {}", row.content));
    if let Some((_, status)) = kept
        .refuses
        .as_ref()
        .filter(|(said, _)| *said == row.content)
    {
        let status = StatusCode::from_u16(*status).unwrap();
        return (status, Json(json!({ "error": "refused here" })));
    }
    kept.rows.retain(|held| held.id != id);
    (StatusCode::OK, Json(json!({ "success": true })))
}

/// The model's side, which adds the project of the conversation a request names.
async fn complete(
    State(Account(kept)): State<Account>,
    Json(request): Json<Value>,
) -> axum::response::Response {
    use axum::response::IntoResponse;
    let mut kept = kept.lock().unwrap();
    let is_named = request.get("conversation_id").is_some();
    kept.completions.push(request);
    let refuse = |status: u16, message: &str| {
        let error = json!({ "error": { "message": message } });
        (StatusCode::from_u16(status).unwrap(), Json(error)).into_response()
    };
    if let Some(status) = kept.refuses_turns {
        return refuse(status, "refused here");
    }
    if is_named && (kept.hidden || kept.deleted || kept.conversation.is_none()) {
        return refuse(404, "Conversation not found");
    }
    let is_gone =
        |id: &String| kept.archived_projects.contains(id) || kept.deleted_projects.contains(id);
    if is_named && kept.project.as_ref().is_some_and(is_gone) {
        let why = "This project is archived, deleted, or unavailable. Restore it.";
        return refuse(409, why);
    }
    let chunk = json!({
        "choices": [{ "index": 0, "delta": { "content": "ok" }, "finish_reason": "stop" }],
    });
    let headers = [("content-type", "text/event-stream")];
    (headers, format!("data: {chunk}\n\ndata: [DONE]\n\n")).into_response()
}

async fn list_projects(State(Account(kept)): State<Account>) -> (StatusCode, Json<Value>) {
    let mut kept = kept.lock().unwrap();
    kept.asked.push("PROJECTS".to_string());
    if kept.projects_unreadable {
        return (StatusCode::BAD_GATEWAY, Json(json!({ "error": "lost" })));
    }
    let rows: Vec<Value> = kept
        .projects
        .iter()
        .map(|id| {
            let deleted = kept.deleted_projects.contains(id);
            json!({
                "id": id, "name": id, "updated_at": "2026-12-25T00:00:00Z",
                "deleted_at": deleted.then_some("2026-12-25T00:00:00Z"), "server_version": "1",
            })
        })
        .collect();
    let page = json!({ "projects": rows, "cursor": "1", "hasMore": false });
    (StatusCode::OK, Json(page))
}

async fn push(
    State(Account(kept)): State<Account>,
    Json(request): Json<Value>,
) -> (StatusCode, Json<Value>) {
    let text = |value: &Value| value.as_str().unwrap().to_string();
    let base = |value: &Value| {
        value["baseVersion"]
            .as_str()
            .unwrap()
            .parse::<u64>()
            .unwrap()
    };
    let mut kept = kept.lock().unwrap();
    if kept.blocked {
        let refused = json!({ "error": "Chat sync is turned off" });
        return (StatusCode::FORBIDDEN, Json(refused));
    }
    let (mut applied, mut conflicts) = (Vec::new(), Vec::new());
    let mut chats = (Vec::new(), Vec::new());
    for pushed in request["conversations"].as_array().unwrap() {
        let project = pushed.get("projectId").map(|id| id.as_str());
        if let Some(id) = project.flatten() {
            if !kept.projects.iter().any(|mine| mine == id) {
                let refused = json!({ "error": "projectId is not available" });
                return (StatusCode::BAD_REQUEST, Json(refused));
            }
        }
        kept.clock += 1;
        let shown = !kept.anothers && !kept.hidden;
        let takes = shown && !kept.deleted;
        if takes && kept.conversation.unwrap_or(0) == base(pushed) {
            kept.conversation = Some(kept.clock);
            kept.title = Some(text(&pushed["title"]));
            if let Some(project) = project {
                kept.project = project.map(str::to_string);
            }
            chats.0.push(pushed["id"].clone());
        } else {
            let known = kept.conversation.filter(|_| shown);
            let current = known.map(|version| {
                json!({
                    "id": pushed["id"], "title": kept.title.as_deref().unwrap_or("The chat"),
                    "project_id": kept.project, "updated_at": "2026-12-25T00:00:00Z",
                    "deleted_at": kept.deleted.then_some("2026-12-25T00:00:00Z"),
                    "server_version": version.to_string(),
                })
            });
            chats
                .1
                .push(json!({ "id": pushed["id"], "current": current }));
        }
    }
    let messages = request["messages"].as_array().unwrap();
    for pushed in messages {
        kept.clock += 1;
        let version = kept.clock;
        let id = text(&pushed["id"]);
        let shown = !kept.anothers && !kept.hidden;
        let exists = kept.conversation.is_some() && !kept.deleted && shown;
        let done = match kept.rows.iter_mut().find(|row| row.id == id) {
            Some(row) if row.version == base(pushed) && row.role == text(&pushed["role"]) => {
                row.content = text(&pushed["content"]);
                row.version = version;
                true
            }
            Some(row) => {
                conflicts.push(json!({ "id": id, "current": {
                    "id": row.id, "conversation_id": CHAT, "role": row.role,
                    "content": row.content, "server_version": row.version.to_string(),
                }}));
                false
            }
            None if exists && base(pushed) == 0 => {
                kept.rows.push(Row {
                    id: id.clone(),
                    role: text(&pushed["role"]),
                    content: text(&pushed["content"]),
                    version,
                });
                true
            }
            None => {
                conflicts.push(json!({ "id": id, "current": null }));
                false
            }
        };
        if done {
            kept.conversation = Some(version);
            applied.push(json!({ "id": id, "server_version": version.to_string() }));
        }
    }
    kept.asked.push(format!("PUSH {}", messages.len()));
    if kept.good_answers > 0 {
        kept.good_answers -= 1;
    } else if kept.lost_answers > 0 {
        kept.lost_answers -= 1;
        return (StatusCode::BAD_GATEWAY, Json(json!({ "error": "lost" })));
    }
    let version = kept.conversation.unwrap_or(0).to_string();
    let chats_applied: Vec<Value> = chats
        .0
        .iter()
        .map(|id| json!({ "id": id, "server_version": version }))
        .collect();
    let answer = json!({
        "applied": { "conversations": chats_applied, "messages": applied },
        "conflicts": { "conversations": chats.1, "messages": conflicts },
        "cursor": "1",
    });
    (StatusCode::OK, Json(answer))
}

/// One program with the chat open: what it shows and what it knows of the account.
struct Program {
    session: ManagedSession,
    state: SyncState,
    project: Option<String>,
}

impl Program {
    fn saying(said: &[(&str, &str)]) -> Self {
        let mut session = ManagedSession::new(CHAT, chrono::Utc::now());
        session.routing_authority = Some(ManagedSessionRoutingAuthority {
            privacy_mode: PrivacyMode::Managed,
            provider: "agiworkforce".to_string(),
        });
        session.title = Some("The chat".to_string());
        session.messages = vec![Message::text("system", "prompt")];
        let mut program = Self {
            session,
            state: SyncState::default(),
            project: None,
        };
        program.say(said);
        program
    }

    fn say(&mut self, said: &[(&str, &str)]) {
        self.session.messages.extend(
            said.iter()
                .map(|(role, words)| Message::text(*role, *words)),
        );
    }

    /// Take the chat back to its first `count` turns that follow the system prompt.
    fn rewind(&mut self, count: usize) {
        let context = self.session.messages.clone();
        self.session.taken_back_to(&context, count + 1);
        self.session.messages.truncate(count + 1);
    }

    /// Close the chat and open the file again, after `change` was made to it.
    fn reopened(&self, change: impl FnOnce(String) -> String) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("chat.jsonl");
        self.session.save_to_path(&path).unwrap();
        let written = std::fs::read_to_string(&path).unwrap();
        std::fs::write(&path, change(written)).unwrap();
        Self {
            session: ManagedSession::load_from_path(&path).unwrap(),
            state: self.state.clone(),
            project: self.project.clone(),
        }
    }

    /// The file as the first release wrote it: `hosted` are the ids of the
    /// account's messages if it opened the chat from there.
    fn of_first_release(&self, hosted: &[&str]) -> Self {
        self.reopened(|written| {
            let (header, rest) = written.split_once('\n').unwrap();
            let mut header: Value = serde_json::from_str(header).unwrap();
            let fields = header.as_object_mut().unwrap();
            assert!(fields.remove("account").is_some(), "the file's own record");
            fields.remove("hosted_message_ids");
            if !hosted.is_empty() {
                fields.insert("hosted_message_ids".to_string(), json!(hosted));
            }
            format!("{header}\n{rest}")
        })
    }

    async fn sync(&mut self, client: &CloudClient) -> Result<super::Synced, CloudError> {
        self.sync_and(client, true).await
    }

    async fn sync_and(
        &mut self,
        client: &CloudClient,
        removes: bool,
    ) -> Result<super::Synced, CloudError> {
        let snapshot = SessionSnapshot {
            session_id: self.session.session_id.clone(),
            title: "The chat".to_string(),
            model: None,
            provider: None,
            project_id: self.project.clone(),
            turns: self.session.account_turns(&self.session.messages),
            copy: self.session.account_copy.clone(),
        };
        let (synced, outcome) = super::sync_in(client, &mut self.state, snapshot, removes).await;
        self.session.account_copy = synced.copy.clone();
        outcome.map(|()| synced)
    }

    fn in_project(mut self, project: &str) -> Self {
        self.project = Some(project.to_string());
        self
    }

    fn standing(&self, client: &CloudClient) -> Option<ThreadAccountStanding> {
        self.session.account_copy.answer()?.standing(client.owner())
    }

    fn kept_under(&self, client: &CloudClient) -> Option<&str> {
        self.session.account_copy.project_kept_by(client.owner())
    }

    fn left(&self) -> usize {
        self.session.account_copy.pending().len()
    }
}

const TWO_TURNS: [(&str, &str); 4] = [
    ("user", "q1"),
    ("assistant", "a1"),
    ("user", "q2"),
    ("assistant", "a2"),
];

fn taken_back(id: &str, role: &str, words: &str) -> TakenBack {
    TakenBack {
        id: id.to_string(),
        fingerprint: fingerprint(role, words),
        pending: true,
    }
}

#[tokio::test]
async fn a_chat_goes_up_turn_by_turn_and_loses_what_is_taken_back() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");
    assert_eq!(account.asked(), ["PUSH 4"]);
    chat.sync(&client).await.expect("nothing new");
    assert_eq!(account.asked(), ["PUSH 0"], "only the chat's own row");

    chat.rewind(2);
    chat.say(&[("user", "q2, asked better")]);
    chat.sync(&client).await.expect("sent");
    server.abort();

    assert_eq!(account.asked(), ["GET", "DELETE a2", "DELETE q2", "PUSH 1"]);
    assert_eq!(account.says(), ["q1", "a1", "q2, asked better"]);
    assert_eq!(chat.left(), 0);
}

#[tokio::test]
async fn a_chat_rewound_before_it_was_ever_sent_still_reaches_the_account() {
    for again in ["q1", "asked better"] {
        let account = Account::default();
        let (client, server) = account.serve().await;
        let mut chat = Program::saying(&[("user", "q1")]);
        chat.rewind(0);
        chat.say(&[("user", again), ("assistant", "a1")]);

        chat.sync(&client).await.expect("sent");
        server.abort();

        assert_eq!(account.says(), [again, "a1"]);
    }
}

#[tokio::test]
async fn the_same_words_said_again_after_a_rewind_are_kept() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");
    let before = account.ids();

    for _ in 0..2 {
        chat.rewind(2);
        chat.say(&TWO_TURNS[2..]);
        chat.sync(&client).await.expect("sent");
        assert_eq!(account.says(), ["q1", "a1", "q2", "a2"]);
    }
    server.abort();
    assert_eq!(account.ids()[..2], before[..2]);
    assert_ne!(account.ids()[2..], before[2..]);
}

#[tokio::test]
async fn what_was_deleted_or_edited_in_the_account_is_left_as_it_is() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");
    account.set(|kept| {
        kept.rows.remove(1);
        kept.rows[1].content = "q2, edited on the web".to_string();
        kept.rows[1].version += 10;
    });

    for chat in [&mut chat.reopened(|file| file), &mut chat] {
        chat.say(&[("user", "q3")]);
        chat.sync(&client).await.expect("sent");
    }
    assert_eq!(
        account.says(),
        ["q1", "q2, edited on the web", "a2", "q3"],
        "nothing came back, was written over or was sent twice"
    );

    chat.rewind(2);
    let synced = chat.sync(&client).await.expect("synced");
    server.abort();
    assert_eq!(
        account.says(),
        ["q1", "q2, edited on the web"],
        "the person did not take back words they never saw here"
    );
    assert_eq!(synced.removal.unfinished(3), None);
    assert_eq!(chat.left(), 0);
}

#[tokio::test]
async fn a_push_whose_answer_was_lost_is_not_a_second_copy() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    account.set(|kept| kept.lost_answers = 1);
    chat.sync(&client).await.map(|_| ()).expect_err("no answer");
    chat.say(&[("user", "q3")]);

    chat.reopened(|file| file)
        .sync(&client)
        .await
        .expect("sent");
    server.abort();

    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3"]);
}

#[tokio::test]
async fn a_long_chat_goes_up_whole_although_an_answer_on_the_way_is_lost() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let said: Vec<String> = (0..4_003).map(|index| format!("said {index}")).collect();
    let turns: Vec<(&str, &str)> = said.iter().map(|words| ("user", words.as_str())).collect();
    let mut chat = Program::saying(&turns);
    account.set(|kept| (kept.good_answers, kept.lost_answers) = (1, 1));
    chat.sync(&client).await.map(|_| ()).expect_err("no answer");
    assert_eq!(account.asked(), ["PUSH 2000", "PUSH 2000"]);

    chat.sync(&client).await.expect("sent");
    server.abort();

    assert_eq!(account.asked(), ["PUSH 2000", "PUSH 3"]);
    assert_eq!(account.says(), said);
}

#[tokio::test]
async fn messages_too_large_for_one_push_go_up_in_several() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let plain = "x".repeat(990_000);
    let escaped = "\"\u{1}".repeat(495_000);
    let mut said = vec![("user", plain.as_str()); 9];
    said.insert(4, ("assistant", escaped.as_str()));
    let mut chat = Program::saying(&said);

    chat.sync(&client).await.expect("sent");
    server.abort();

    let there = account.says();
    assert_eq!(there.len(), said.len());
    assert!(there[4].len() > 700_000 && escaped.starts_with(&there[4]));
    assert_eq!(there[9], plain);
    assert!(chat
        .session
        .account_turns(&chat.session.messages)
        .iter()
        .all(|turn| turn.is_held()));
}

#[tokio::test]
async fn a_terminal_and_an_editor_that_go_on_at_once_lose_nothing() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut editor = Program::saying(&TWO_TURNS);
    editor.sync(&client).await.expect("sent");
    let mut terminal = editor.reopened(|file| file);

    editor.say(&[("user", "from the editor"), ("assistant", "same answer")]);
    terminal.say(&[("user", "from the terminal"), ("assistant", "same answer")]);
    editor.sync(&client).await.expect("sent");
    terminal.sync(&client).await.expect("sent");
    server.abort();

    assert_eq!(
        account.says()[4..],
        [
            "from the editor",
            "same answer",
            "from the terminal",
            "same answer"
        ]
    );
}

#[tokio::test]
async fn a_damaged_line_makes_no_turn_another_ones_row() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");

    let mut damaged = chat.reopened(|file| {
        let mut lines: Vec<&str> = file.lines().collect();
        let line = lines
            .iter()
            .position(|line| line.contains("\"a1\""))
            .unwrap();
        lines[line] = "{ not a record";
        lines.join("\n")
    });
    damaged.say(&[("user", "q3"), ("assistant", "a3")]);
    damaged.sync(&client).await.expect("sent");
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3", "a3"]);

    damaged.rewind(3);
    damaged.sync(&client).await.expect("removed");
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2"]);
}

#[tokio::test]
async fn a_chat_that_lost_its_beginning_takes_back_only_what_it_shows() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");
    chat.session.messages.drain(1..3);
    chat.session.transcript = None;

    chat.rewind(1);
    chat.sync(&client).await.expect("removed");
    server.abort();

    assert_eq!(account.says(), ["q1", "a1", "q2"]);
}

/// The first release sent every message of a chat it started under its place.
fn as_first_release_sent(said: &[(&str, &str)]) -> Account {
    let account = Account::holding(said);
    account.set(|kept| {
        for (index, row) in kept.rows.iter_mut().enumerate() {
            row.id = chat::first_release_id_for(CHAT, &[], index, index + 1);
        }
    });
    account
}

#[tokio::test]
async fn a_chat_the_first_release_sent_is_not_sent_again() {
    let account = as_first_release_sent(&TWO_TURNS);
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).of_first_release(&[]);
    for row in account.ids() {
        chat.state.messages.record(&row, "1");
    }
    chat.state.conversations.record(CHAT, "1");
    account.set(|kept| drop(kept.rows.remove(1)));

    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    assert_eq!(account.asked()[0], "GET", "its places may have shifted");
    assert_eq!(account.says(), ["q1", "q2", "a2", "q3"]);

    chat.rewind(3);
    chat.sync(&client).await.expect("removed");
    server.abort();
    assert_eq!(account.says(), ["q1", "q2"]);
}

#[tokio::test]
async fn a_web_chat_the_first_release_opened_keeps_the_rows_it_has() {
    // The first release counted a reply that was stopped before its first word.
    let web = [
        ("user", "draw"),
        ("assistant", ""),
        ("user", "again"),
        ("assistant", "done"),
    ];
    let shown = [web[0], web[2], web[3]];
    let hosted = ["row-0", "row-1", "row-2", "row-3"];

    let account = Account::holding(&web);
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&shown).of_first_release(&hosted);
    chat.say(&[("user", "thanks")]);
    chat.sync(&client).await.expect("sent");
    assert_eq!(account.says(), ["draw", "", "again", "done", "thanks"]);
    chat.rewind(2);
    chat.sync(&client).await.expect("removed");
    server.abort();
    assert_eq!(account.says(), ["draw", "", "again"]);

    let account = Account::holding(&web);
    let (client, server) = account.serve().await;
    let mut rewound_first = Program::saying(&shown).of_first_release(&hosted);
    rewound_first.rewind(1);
    rewound_first.sync(&client).await.expect("removed");
    server.abort();
    assert_eq!(account.says(), ["draw", ""], "found by what they said");
}

#[tokio::test]
async fn a_web_message_deleted_there_stays_deleted_although_nothing_follows_it() {
    let account = Account::holding(&TWO_TURNS);
    let (client, server) = account.serve().await;
    let hosted = ["row-0", "row-1", "row-2", "row-3"];
    let mut chat = Program::saying(&TWO_TURNS).of_first_release(&hosted);
    account.set(|kept| drop(kept.rows.pop()));

    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q2", "q3"]);
}

/// The first release kept the account's ids over a rewind, so what was said
/// after one stands in the places of what it replaced.
#[tokio::test]
async fn what_followed_a_rewind_in_the_first_release_is_sent() {
    let hosted = ["row-0", "row-1", "row-2", "row-3"];
    let account = Account::holding(&TWO_TURNS);
    let (client, server) = account.serve().await;
    let said = [
        TWO_TURNS[0],
        TWO_TURNS[1],
        ("user", "instead"),
        ("assistant", "fine"),
        ("user", "and"),
    ];
    let mut chat = Program::saying(&said).of_first_release(&hosted);
    chat.sync(&client).await.expect("sent");
    chat.sync(&client).await.expect("nothing more to send");
    server.abort();
    assert_eq!(
        account.says(),
        ["q1", "a1", "q2", "a2", "instead", "fine", "and"]
    );
}

#[tokio::test]
async fn an_answer_changed_in_the_account_is_not_followed_by_the_older_one() {
    let hosted = ["row-0", "row-1", "row-2", "row-3"];
    let account = Account::holding(&TWO_TURNS);
    account.set(|kept| kept.rows[3].content = "better".to_string());
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).of_first_release(&hosted);
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q2", "better", "q3"]);
}

/// Taking a folder out moved every later message up one place in the first
/// release, and it had named its rows after their places.
#[tokio::test]
async fn a_chat_whose_places_shifted_in_the_first_release_is_matched_by_its_words() {
    let account = Account::holding(&TWO_TURNS);
    account.set(|kept| {
        for (row, place) in kept.rows.iter_mut().zip([1, 2, 4, 5]) {
            row.id = chat::first_release_id_for(CHAT, &[], 0, place);
        }
    });
    let (client, server) = account.serve().await;

    let mut chat = Program::saying(&TWO_TURNS).of_first_release(&[]);
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3"]);

    let mut rewound = Program::saying(&TWO_TURNS).of_first_release(&[]);
    rewound.rewind(2);
    rewound.sync(&client).await.expect("removed");
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q3"]);
}

/// `/clear` emptied a chat of the first release and kept its id, so what was
/// said next got the places, and the ids, of what was there before.
#[tokio::test]
async fn nothing_is_written_over_what_a_cleared_chat_of_the_first_release_had() {
    let account = as_first_release_sent(&TWO_TURNS);
    let (client, server) = account.serve().await;
    let mut chat =
        Program::saying(&[("user", "new"), ("assistant", "other")]).of_first_release(&[]);
    for row in account.ids() {
        chat.state.messages.record(&row, "1");
    }
    chat.state.conversations.record(CHAT, "1");

    chat.sync(&client).await.expect("sent");
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "new", "other"]);
    chat.rewind(0);
    chat.sync(&client).await.expect("removed");
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2"]);
}

#[tokio::test]
async fn words_said_again_are_not_taken_for_an_older_row() {
    let web = [
        ("user", "fix it"),
        ("assistant", "Fixed."),
        ("user", "continue"),
        ("assistant", "Done."),
    ];
    let account = Account::holding(&web);
    let (client, server) = account.serve().await;
    let hosted = ["row-0", "row-1", "row-2", "row-3"];
    let mut chat = Program::saying(&web).of_first_release(&hosted);
    account.set(|kept| drop(kept.rows.remove(1)));

    chat.say(&web[2..]);
    chat.sync(&client).await.expect("sent");
    let once = ["fix it", "continue", "Done."];
    assert_eq!(account.says(), [&once[..], &once[1..]].concat());
    chat.rewind(4);
    chat.sync(&client).await.expect("removed");
    assert_eq!(account.says(), once);

    // The same in a chat of this release whose last line cannot be read.
    let account = Account::default();
    let (client, other_server) = account.serve().await;
    let mut chat = Program::saying(&web[2..]);
    chat.sync(&client).await.expect("sent");
    let mut chat = chat.reopened(|written| {
        let end = written.trim_end().rfind('\n').unwrap();
        written[..=end].to_string()
    });
    chat.say(&web[2..]);
    chat.sync(&client).await.expect("sent");
    assert_eq!(account.says(), ["continue", "Done.", "continue", "Done."]);
    chat.rewind(1);
    chat.sync(&client).await.expect("removed");
    server.abort();
    other_server.abort();
    assert_eq!(account.says(), ["continue", "Done."]);
}

/// The ids the first release sends a chat under, message by message.
fn sent_by_first_release(program: &Program) -> Vec<String> {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("chat.jsonl");
    program.session.save_to_path(&path).unwrap();
    let written = std::fs::read_to_string(&path).unwrap();
    let header: Value = serde_json::from_str(written.lines().next().unwrap()).unwrap();
    let hosted: Vec<String> =
        serde_json::from_value(header["hosted_message_ids"].clone()).unwrap_or_default();
    let mut ordinal = 0;
    let mut ids = Vec::new();
    for (index, message) in program.session.messages.iter().enumerate() {
        if message.role != "system" && !message.text_content().trim().is_empty() {
            ids.push(chat::first_release_id_for(CHAT, &hosted, ordinal, index));
            ordinal += 1;
        }
    }
    ids
}

#[tokio::test]
async fn the_first_release_goes_on_with_a_chat_under_the_rows_it_has() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    assert_eq!(
        sent_by_first_release(&chat)[0],
        chat::first_release_id_for(CHAT, &[], 0, 1),
        "a chat the account was never given goes up as it always did"
    );
    chat.sync(&client).await.expect("sent");
    assert_eq!(sent_by_first_release(&chat), account.ids());

    let before = chat.session.messages.clone();
    let summary = format!(
        "{} a summary",
        agiworkforce_agent_core::context::UNTRUSTED_SUMMARY_MARKER
    );
    let after = vec![
        before[0].clone(),
        Message::text("user", summary),
        before[3].clone(),
        before[4].clone(),
    ];
    chat.session.record_compaction(&before, &after);
    chat.session.messages = after;
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    server.abort();
    let (rows, sent) = (account.ids(), sent_by_first_release(&chat));
    assert!(
        !rows.contains(&sent[0]),
        "the summary is written over no turn"
    );
    assert_eq!(sent[1..], rows[2..]);
}

#[tokio::test]
async fn a_chat_the_first_release_summarized_is_read_before_it_is_sent() {
    let mut chat = Program::saying(&TWO_TURNS);
    let before = chat.session.messages.clone();
    let after = vec![
        before[0].clone(),
        Message::text("assistant", "a summary"),
        before[4].clone(),
    ];
    chat.session.record_compaction(&before, &after);
    chat.session.messages = after;
    chat.say(&[("user", "q3")]);

    // It named a turn after its place in the shortened context, so "a2" was
    // written over "a1", and "q3" over "q2".
    let account = as_first_release_sent(&TWO_TURNS);
    account.set(|kept| {
        kept.rows[1].content = "a2".to_string();
        kept.rows[2].content = "q3".to_string();
    });
    let (client, server) = account.serve().await;
    let mut chat = chat.of_first_release(&[]);
    chat.say(&[("assistant", "a3")]);

    chat.sync(&client).await.expect("sent");
    assert_eq!(account.asked()[0], "GET");
    assert_eq!(account.says(), ["q1", "a2", "q3", "a2", "a3"]);
    let turns = chat.session.account_turns(&chat.session.messages);
    let ids: std::collections::HashSet<&str> = turns.iter().map(|turn| turn.id.as_str()).collect();
    assert_eq!(ids.len(), turns.len(), "no two turns are one row");
    server.abort();
}

#[tokio::test]
async fn nothing_of_an_unread_chat_is_sent_while_the_account_cannot_be_read() {
    let account = Account::holding(&TWO_TURNS);
    let (_, server) = account.serve().await;
    server.abort();
    let nowhere = CloudClient::for_test("http://127.0.0.1:9");
    let mut chat = Program::saying(&TWO_TURNS).of_first_release(&["row-0"]);

    chat.sync(&nowhere).await.map(|_| ()).expect_err("offline");

    assert!(
        chat.session.account_copy.is_unread(),
        "it is read next time"
    );
}

#[tokio::test]
async fn rows_leave_the_account_newest_first_and_only_those_it_has() {
    let account = Account::holding(&[
        ("user", "kept"),
        ("user", "ask"),
        ("assistant", "answer"),
        ("user", "from the web"),
    ]);
    let (client, server) = account.serve().await;

    let removal = chat::remove_messages(
        &client,
        CHAT,
        &[
            taken_back("row-1", "user", "ask"),
            taken_back("row-2", "assistant", "answer"),
            taken_back("never sent", "user", "words"),
        ],
        REMOVALS_PER_SYNC,
    )
    .await;
    server.abort();

    assert_eq!(account.asked(), ["GET", "DELETE answer", "DELETE ask"]);
    assert_eq!(account.says(), ["kept", "from the web"]);
    assert_eq!(removal.settled, ["never sent", "row-2", "row-1"]);
    assert_eq!(removal.unfinished(3), None);
}

fn three_rows() -> (Account, [TakenBack; 3]) {
    let account = Account::holding(&[("user", "one"), ("user", "two"), ("user", "three")]);
    let rows = [
        taken_back("row-0", "user", "one"),
        taken_back("row-1", "user", "two"),
        taken_back("row-2", "user", "three"),
    ];
    (account, rows)
}

#[tokio::test]
async fn a_removal_that_is_stopped_leaves_the_rest_for_the_next_sync() {
    let (account, rows) = three_rows();
    account.set(|kept| kept.refuses = Some(("two".to_string(), 429)));
    let (client, server) = account.serve().await;

    let removal = chat::remove_messages(&client, CHAT, &rows, REMOVALS_PER_SYNC).await;
    server.abort();

    assert_eq!(removal.settled, ["row-2"]);
    assert_eq!(account.says(), ["one", "two"]);
    let notice = removal.unfinished(3).expect("a notice");
    assert!(notice.contains("still in your account: 2"), "{notice}");
    assert!(notice.contains("refused here"), "{notice}");
}

#[tokio::test]
async fn a_row_the_account_must_keep_is_said_once_and_not_asked_for_again() {
    let (account, rows) = three_rows();
    account.set(|kept| kept.refuses = Some(("two".to_string(), 403)));
    let (client, server) = account.serve().await;

    let removal = chat::remove_messages(&client, CHAT, &rows, REMOVALS_PER_SYNC).await;
    server.abort();

    assert_eq!(removal.settled, ["row-2", "row-1", "row-0"]);
    assert_eq!(account.says(), ["two"]);
    assert_eq!(removal.kept_because.as_deref(), Some("refused here"));
}

#[tokio::test]
async fn rows_of_a_chat_the_account_does_not_show_wait_without_a_word() {
    let (account, rows) = three_rows();
    account.set(|kept| kept.hidden = true);
    let (client, server) = account.serve().await;

    let removal = chat::remove_messages(&client, CHAT, &rows, REMOVALS_PER_SYNC).await;
    server.abort();

    assert_eq!(account.asked(), ["GET"]);
    assert!(removal.settled.is_empty());
    assert_eq!(removal.unfinished(3), None);
}

#[tokio::test]
async fn a_long_rewind_is_carried_out_over_a_few_syncs() {
    let said: Vec<String> = (0..REMOVALS_PER_SYNC + 2)
        .map(|index| format!("said {index}"))
        .collect();
    let turns: Vec<(&str, &str)> = said.iter().map(|words| ("user", words.as_str())).collect();
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&turns);
    chat.sync(&client).await.expect("sent");
    chat.rewind(0);

    let synced = chat.sync(&client).await.expect("synced");
    assert_eq!(account.says(), ["said 0", "said 1"]);
    assert_eq!(chat.left(), 2);
    assert!(synced.removal.unfinished(said.len()).is_some());

    chat.sync(&client).await.expect("synced");
    server.abort();
    assert!(account.says().is_empty());
    assert_eq!(chat.left(), 0);
}

#[tokio::test]
async fn a_removal_that_fails_does_not_hold_back_the_new_turns() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");
    account.set(|kept| kept.refuses = Some(("a2".to_string(), 500)));
    chat.rewind(2);
    chat.say(&[("user", "instead")]);

    let synced = chat.sync(&client).await.expect("the turn was sent");
    server.abort();

    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "instead"]);
    assert!(synced.removal.stopped_by.is_some());
    assert_eq!(chat.left(), 2, "asked for again next time");
}

/// While the program works through its list, or both would ask at once.
#[tokio::test]
async fn a_sync_can_leave_the_removals_to_the_list() {
    let account = Account::default();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");
    chat.rewind(2);
    chat.say(&[("user", "instead")]);

    let synced = chat.sync_and(&client, false).await.expect("sent");
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "instead"]);
    assert_eq!(synced.removal.unfinished(2), None, "nothing to say yet");
    assert_eq!(chat.left(), 2);
    assert_eq!(synced.to_list, [], "the rewind wrote them down itself");

    chat.sync(&client).await.expect("removed");
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "instead"]);
}

/// The rewind came before the account was read, so what it wrote down were ids
/// counted by place, and one message here is missing.
#[tokio::test]
async fn a_list_that_was_given_counted_ids_is_told_the_real_ones() {
    let account = Account::holding(&[
        ("user", "q1"),
        ("assistant", ""),
        ("assistant", "a1"),
        ("user", "q2"),
        ("assistant", "a2"),
    ]);
    let (client, server) = account.serve().await;
    let hosted = ["row-0", "row-1", "row-2", "row-3", "row-4"];
    let mut chat = Program::saying(&TWO_TURNS).of_first_release(&hosted);
    chat.rewind(2);
    let counted: Vec<String> = chat
        .session
        .account_copy
        .pending()
        .iter()
        .map(|row| row.id.clone())
        .collect();
    assert_eq!(counted, ["row-2", "row-3"]);

    let synced = chat.sync_and(&client, false).await.expect("read");
    let found: Vec<&str> = synced.to_list.iter().map(|row| row.id.as_str()).collect();
    assert_eq!(found, ["row-3", "row-4"]);
    assert_eq!(account.asked(), ["GET"], "the list removes them");

    let synced = chat.sync_and(&client, false).await.expect("nothing new");
    server.abort();
    assert_eq!(synced.to_list, [], "they are not listed again once removed");
}

#[tokio::test]
async fn a_removal_goes_on_in_the_next_program() {
    use super::removals::{note, round, waiting, Round};

    let (account, rows) = three_rows();
    let (client, server) = account.serve().await;
    let dir = tempfile::tempdir().unwrap();
    let nowhere = CloudClient::for_test("http://127.0.0.1:9");
    let owner = client.owner();
    note(dir.path(), owner, CHAT, rows[1..].to_vec()).unwrap();
    note(dir.path(), owner, CHAT, rows[1..].to_vec()).unwrap();
    note(dir.path(), "someone else", CHAT, rows.to_vec()).unwrap();

    assert_eq!(round(&nowhere, dir.path()).await.unwrap(), Round::Stopped);
    assert_eq!(waiting(dir.path(), owner)[CHAT], rows[1..]);

    assert_eq!(round(&client, dir.path()).await.unwrap(), Round::Done);
    server.abort();
    assert_eq!(account.says(), ["one"]);
    assert!(waiting(dir.path(), owner).is_empty());
    assert_eq!(waiting(dir.path(), "someone else")[CHAT].len(), 3);
}

#[tokio::test]
async fn a_long_removal_asks_for_no_more_at_once_than_the_account_allows() {
    use super::removals::{note, round, waiting, Round};

    let said: Vec<String> = (0..REMOVALS_PER_SYNC + 2)
        .map(|index| format!("said {index}"))
        .collect();
    let turns: Vec<(&str, &str)> = said.iter().map(|words| ("user", words.as_str())).collect();
    let account = Account::holding(&turns);
    let (client, server) = account.serve().await;
    let dir = tempfile::tempdir().unwrap();
    let rows = said
        .iter()
        .enumerate()
        .map(|(index, words)| taken_back(&format!("row-{index}"), "user", words))
        .collect();
    note(dir.path(), client.owner(), CHAT, rows).unwrap();

    assert_eq!(round(&client, dir.path()).await.unwrap(), Round::Moved);
    assert_eq!(account.says(), ["said 0", "said 1"]);
    assert_eq!(round(&client, dir.path()).await.unwrap(), Round::Done);
    server.abort();
    assert!(account.says().is_empty());
    assert!(waiting(dir.path(), client.owner()).is_empty());
}

fn account_with_projects() -> Account {
    let account = Account::default();
    account.set(|kept| kept.projects = vec!["work".to_string(), "home".to_string()]);
    account
}

#[tokio::test]
async fn a_chat_is_named_for_its_project_only_once_the_account_keeps_it_there() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    assert_eq!(chat.kept_under(&client), None);

    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(chat.kept_under(&client), Some("work"));
    assert_eq!(chat.standing(&client), None);

    let reopened = chat.reopened(|written| written);
    assert_eq!(reopened.kept_under(&client), Some("work"));
}

#[tokio::test]
async fn a_chat_renamed_on_the_web_is_filed_under_the_name_it_has_there() {
    let account = Account::holding(&TWO_TURNS);
    account.set(|kept| {
        kept.projects = vec!["work".to_string()];
        kept.title = Some("Named on the web".to_string());
    });
    let (client, server) = account.serve().await;
    let hosted = ["row-0", "row-1", "row-2", "row-3"];
    let mut chat = Program::saying(&TWO_TURNS)
        .of_first_release(&hosted)
        .in_project("work");

    for said in ["q3", "q4"] {
        chat.say(&[("user", said)]);
        chat.sync(&client).await.expect("sent");
        account.set(|kept| {
            assert_eq!(kept.project.as_deref(), Some("work"));
            assert_eq!(kept.title.as_deref(), Some("Named on the web"));
        });
        assert_eq!(chat.standing(&client), None);
    }
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3", "q4"]);
}

#[tokio::test]
async fn a_chat_moved_to_another_project_stays_there_and_says_so() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");
    let moved_to = |project: &str| {
        account.changed_on_the_web(|kept| kept.project = Some(project.to_string()));
    };

    moved_to("home");
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    account.set(|kept| assert_eq!(kept.project.as_deref(), Some("home")));
    let not_in_project = Some(ThreadAccountStanding::NotInProject {
        project_id: "work".to_string(),
    });
    assert_eq!(chat.standing(&client), not_in_project);
    assert_eq!(chat.kept_under(&client), Some("home"));

    moved_to("work");
    chat.sync(&client).await.expect("asked again");
    server.abort();
    assert_eq!(chat.standing(&client), None);
    assert_eq!(chat.kept_under(&client), Some("work"));
}

#[tokio::test]
async fn a_chat_taken_out_of_its_project_is_not_put_back() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");
    account.changed_on_the_web(|kept| kept.project = None);

    for said in ["q3", "q4"] {
        chat.say(&[("user", said)]);
        chat.sync(&client).await.expect("sent");
        account.set(|kept| assert_eq!(kept.project, None));
        assert_eq!(
            chat.standing(&client),
            Some(ThreadAccountStanding::NotInProject {
                project_id: "work".to_string(),
            })
        );
    }
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3", "q4"]);
}

#[tokio::test]
async fn a_device_without_a_project_leaves_the_chat_in_the_one_it_has() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");
    account.set(|kept| kept.project = Some("home".to_string()));

    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    account.set(|kept| assert_eq!(kept.project.as_deref(), Some("home")));
    assert_eq!(chat.standing(&client), None);

    let moved_to = |project: Option<&str>| {
        account.changed_on_the_web(|kept| kept.project = project.map(str::to_string));
    };
    for project in [Some("home"), None] {
        moved_to(project);
        chat.sync(&client).await.expect("answered");
        assert_eq!(chat.kept_under(&client), project);
    }
    server.abort();
}

#[tokio::test]
async fn a_chat_whose_project_is_not_this_accounts_is_saved_and_no_longer_named_for_it() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");
    account.set(|kept| kept.projects.clear());

    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent without it");
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3"]);
    assert_eq!(chat.kept_under(&client), None);
    let unavailable = Some(ThreadAccountStanding::ProjectUnavailable {
        project_id: "work".to_string(),
    });
    assert_eq!(chat.standing(&client), unavailable);
    account.asked();
    chat.sync(&client).await.expect("sent without it");
    assert_eq!(account.asked().len(), 1, "it is not asked for again");

    account.set(|kept| kept.projects.push("work".to_string()));
    chat.session.account_copy.was_opened_again();
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(chat.kept_under(&client), Some("work"));
    assert_eq!(chat.standing(&client), None);
}

/// The account's sync takes a chat into a deleted project of its owner, and only
/// the model's side refuses it.
#[tokio::test]
async fn a_chat_in_a_project_the_model_refuses_is_not_named_until_it_is_opened_again() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");
    let copy = &mut chat.session.account_copy;
    copy.has_no_project(client.owner(), "work");

    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    assert_eq!(chat.kept_under(&client), None);
    let unavailable = Some(ThreadAccountStanding::ProjectUnavailable {
        project_id: "work".to_string(),
    });
    assert_eq!(chat.standing(&client), unavailable);
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3"]);

    chat.session.account_copy.was_opened_again();
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(chat.kept_under(&client), Some("work"));
    assert_eq!(chat.standing(&client), None);
}

#[tokio::test]
async fn nothing_is_made_in_the_account_for_a_chat_nobody_wrote_in() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&[]).in_project("work");
    chat.sync(&client).await.expect("nothing to send");
    account.set(|kept| assert_eq!(kept.conversation, None));

    chat.say(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(chat.kept_under(&client), Some("work"));
}

#[tokio::test]
async fn a_chat_the_account_does_not_take_is_not_said_to_be_in_its_project() {
    let account = account_with_projects();
    account.set(|kept| kept.blocked = true);
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect_err("sync is turned off");
    let not_saved = Some(ThreadAccountStanding::NotSaved {
        project_id: "work".to_string(),
    });
    assert_eq!(chat.standing(&client), not_saved);
    assert_eq!(chat.kept_under(&client), None);
    let chat_again = chat.reopened(|written| written);
    assert_eq!(chat_again.standing(&client), not_saved);

    account.set(|kept| kept.blocked = false);
    chat.sync(&client).await.expect("sent");
    assert_eq!(chat.standing(&client), None);
    assert_eq!(chat.kept_under(&client), Some("work"));

    account.set(|kept| kept.blocked = true);
    chat.sync(&client).await.expect_err("sync is turned off");
    server.abort();
    assert_eq!(chat.standing(&client), None, "it is there already");
    assert_eq!(chat.kept_under(&client), Some("work"));
}

#[tokio::test]
async fn a_chat_that_never_reached_its_account_is_not_given_to_another() {
    let (mine, theirs) = (account_with_projects(), account_with_projects());
    mine.set(|kept| kept.blocked = true);
    let (my_client, my_server) = mine.serve().await;
    let (their_client, their_server) = theirs.serve().await;
    let their_client = their_client.signed_in_as("another-owner");
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&my_client).await.expect_err("sync is turned off");

    chat.sync(&their_client).await.expect("nothing is sent");
    assert_eq!(theirs.asked(), Vec::<String>::new());
    assert_eq!(
        chat.standing(&their_client),
        Some(ThreadAccountStanding::NotShown)
    );

    mine.set(|kept| kept.blocked = false);
    chat.sync(&my_client).await.expect("sent");
    my_server.abort();
    their_server.abort();
    assert_eq!(mine.says(), ["q1", "a1", "q2", "a2"]);
}

#[tokio::test]
async fn a_chat_someone_moved_is_not_moved_back_by_a_device_that_knows_its_version() {
    for (begun_in, moved_to) in [
        (Some("work"), Some("home")),
        (Some("work"), None),
        (None, Some("home")),
    ] {
        let account = account_with_projects();
        let (client, server) = account.serve().await;
        let mut chat = Program::saying(&TWO_TURNS);
        chat.project = begun_in.map(str::to_string);
        chat.sync(&client).await.expect("sent");
        account.changed_on_the_web(|kept| kept.project = moved_to.map(str::to_string));

        // From a directory without a project, which learns the row's version.
        chat.project = None;
        chat.sync(&client).await.expect("answered");
        chat = chat.in_project("work");
        for said in ["q3", "q4"] {
            chat.say(&[("user", said)]);
            chat.sync(&client).await.expect("sent");
            account.set(|kept| assert_eq!(kept.project.as_deref(), moved_to));
            assert_eq!(chat.kept_under(&client), moved_to);
            assert_eq!(
                chat.standing(&client),
                Some(ThreadAccountStanding::NotInProject {
                    project_id: "work".to_string(),
                })
            );
        }
        server.abort();
    }
}

#[tokio::test]
async fn a_chat_this_device_put_in_a_project_follows_it_to_the_next() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");

    let mut chat = chat.reopened(|written| written).in_project("home");
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    server.abort();
    account.set(|kept| assert_eq!(kept.project.as_deref(), Some("home")));
    assert_eq!(chat.kept_under(&client), Some("home"));
    assert_eq!(chat.standing(&client), None);
}

#[tokio::test]
async fn a_chat_from_the_web_that_is_gone_there_is_not_made_again() {
    let account = Account::holding(&TWO_TURNS);
    account.set(|kept| kept.projects = vec!["work".to_string()]);
    let (client, server) = account.serve().await;
    let opened = chat::fetch_conversation(&client, CHAT).await.unwrap();
    let opened = opened.expect("the account has it");
    let rows = chat::rows_of(&opened);
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.session.account_copy.adopt(rows);

    account.set(|kept| {
        kept.conversation = None;
        kept.rows.clear();
    });
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("answered");
    server.abort();
    account.set(|kept| assert_eq!(kept.conversation, None));
    assert_eq!(
        chat.standing(&client),
        Some(ThreadAccountStanding::NotShown)
    );
}

#[tokio::test]
async fn a_chat_deleted_in_the_account_is_not_made_again_and_comes_back_with_it() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");

    account.changed_on_the_web(|kept| kept.deleted = true);
    chat.sync(&client).await.expect("nothing new, and answered");
    assert_eq!(
        chat.standing(&client),
        Some(ThreadAccountStanding::NotShown)
    );
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("answered");
    account.set(|kept| assert!(kept.deleted));
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2"]);
    assert_eq!(
        chat.standing(&client),
        Some(ThreadAccountStanding::NotShown)
    );
    assert_eq!(chat.kept_under(&client), None);

    account.changed_on_the_web(|kept| kept.deleted = false);
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3"]);
    assert_eq!(chat.standing(&client), None);
}

#[tokio::test]
async fn nothing_of_one_accounts_chat_is_sent_to_another() {
    let (mine, theirs) = (account_with_projects(), account_with_projects());
    let (my_client, my_server) = mine.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&my_client).await.expect("sent");

    let (client, server) = theirs.serve().await;
    let client = client.signed_in_as("another-owner");
    chat.rewind(2);
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("nothing to do");
    server.abort();
    my_server.abort();
    assert_eq!(theirs.asked(), Vec::<String>::new());
    assert_eq!(
        chat.standing(&client),
        Some(ThreadAccountStanding::NotShown)
    );
    assert_eq!(chat.standing(&my_client), None, "it is still that one's");
    assert_eq!(chat.left(), 2, "and it is told when it is back");
}

#[tokio::test]
async fn an_account_that_never_had_the_chat_says_nothing_of_the_one_that_does() {
    let account = account_with_projects();
    account.set(|kept| {
        kept.conversation = Some(1);
        kept.anothers = true;
    });
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("answered");
    server.abort();
    assert_eq!(
        chat.standing(&client),
        Some(ThreadAccountStanding::NotShown)
    );
    assert_eq!(chat.standing(&client.signed_in_as("its-owner")), None);
}

fn not_in(project: &str) -> Option<ThreadAccountStanding> {
    Some(ThreadAccountStanding::NotInProject {
        project_id: project.to_string(),
    })
}

fn unavailable(project: &str) -> Option<ThreadAccountStanding> {
    Some(ThreadAccountStanding::ProjectUnavailable {
        project_id: project.to_string(),
    })
}

/// The account switches to another workspace, which has none of this one's
/// projects either, and back.
async fn while_in_another_workspace(account: &Account, chat: &mut Program, client: &CloudClient) {
    let projects = std::mem::take(&mut account.0.lock().unwrap().projects);
    account.set(|kept| kept.hidden = true);
    chat.sync(client).await.expect("answered");
    assert_eq!(chat.standing(client), Some(ThreadAccountStanding::NotShown));
    assert_eq!(chat.kept_under(client), None);
    account.set(|kept| {
        kept.hidden = false;
        kept.projects = projects;
    });
}

#[tokio::test]
async fn a_chat_is_still_in_its_project_after_a_message_from_another_workspace() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");

    chat.say(&[("user", "q3")]);
    while_in_another_workspace(&account, &mut chat, &client).await;
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2"]);
    chat.say(&[("user", "q4")]);
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(account.says(), ["q1", "a1", "q2", "a2", "q3", "q4"]);
    assert_eq!(chat.kept_under(&client), Some("work"));
    assert_eq!(chat.standing(&client), None);
}

#[tokio::test]
async fn a_chat_is_put_in_a_project_it_was_first_wanted_in_from_another_workspace() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS);
    chat.sync(&client).await.expect("sent");

    let mut chat = chat.in_project("work");
    while_in_another_workspace(&account, &mut chat, &client).await;
    chat.sync(&client).await.expect("sent");
    server.abort();
    account.set(|kept| assert_eq!(kept.project.as_deref(), Some("work")));
    assert_eq!(chat.kept_under(&client), Some("work"));
    assert_eq!(chat.standing(&client), None);
}

#[tokio::test]
async fn a_chat_taken_out_of_its_project_stays_out_after_a_message_from_another_workspace() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");
    account.changed_on_the_web(|kept| kept.project = None);
    chat.sync(&client).await.expect("answered");

    while_in_another_workspace(&account, &mut chat, &client).await;
    chat.sync(&client).await.expect("sent");
    server.abort();
    account.set(|kept| assert_eq!(kept.project, None));
    assert_eq!(chat.standing(&client), not_in("work"));
}

#[tokio::test]
async fn a_chat_this_device_filed_follows_its_folder_after_a_change_on_the_web() {
    for renamed in [Some("Named on the web"), None] {
        let account = account_with_projects();
        let (client, server) = account.serve().await;
        let mut chat = Program::saying(&TWO_TURNS).in_project("work");
        chat.sync(&client).await.expect("sent");
        account.changed_on_the_web(|kept| {
            kept.title = renamed.map(str::to_string).or(kept.title.take());
        });

        let mut chat = chat.in_project("home");
        for said in ["q3", "q4"] {
            chat.say(&[("user", said)]);
            chat.sync(&client).await.expect("sent");
            account.set(|kept| {
                assert_eq!(kept.project.as_deref(), Some("home"));
                assert_eq!(kept.title.as_deref(), renamed.or(Some("The chat")));
            });
            assert_eq!(chat.kept_under(&client), Some("home"));
            assert_eq!(chat.standing(&client), None);
        }
        server.abort();
    }
}

#[tokio::test]
async fn a_chat_whose_project_was_deleted_says_so_and_is_not_put_back_in_it() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");
    account.delete_project("work");

    // The projects could not be read at first, so what became of it is open.
    account.set(|kept| kept.projects_unreadable = true);
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent");
    assert_eq!(chat.standing(&client), not_in("work"));
    account.set(|kept| kept.projects_unreadable = false);

    for said in ["q4", "q5"] {
        chat.say(&[("user", said)]);
        chat.sync(&client).await.expect("sent");
        account.set(|kept| assert_eq!(kept.project, None));
        assert_eq!(chat.standing(&client), unavailable("work"));
        assert_eq!(chat.kept_under(&client), None);
        chat = chat.reopened(|written| written);
        chat.session.account_copy.was_opened_again();
    }
    let asked = account.asked();
    let looked = asked.iter().filter(|asked| *asked == "PROJECTS").count();
    assert_eq!(looked, 2, "a deleted project does not come back");

    let mut chat = chat.in_project("home");
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(chat.kept_under(&client), Some("home"));
    assert_eq!(chat.standing(&client), None);
}

#[tokio::test]
async fn a_chat_taken_out_of_a_project_the_model_refused_is_not_put_back() {
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut chat = Program::saying(&TWO_TURNS).in_project("work");
    chat.sync(&client).await.expect("sent");
    let copy = &mut chat.session.account_copy;
    copy.has_no_project(client.owner(), "work");
    account.changed_on_the_web(|kept| kept.project = None);

    for _ in 0..2 {
        chat.sync(&client).await.expect("answered");
        account.set(|kept| assert_eq!(kept.project, None));
        assert_eq!(chat.standing(&client), not_in("work"));
        chat.session.account_copy.was_opened_again();
    }
    server.abort();
}

#[tokio::test]
async fn a_chat_of_the_first_release_says_that_its_project_is_not_this_accounts() {
    let account = Account::holding(&TWO_TURNS);
    let (client, server) = account.serve().await;
    let hosted = ["row-0", "row-1", "row-2", "row-3"];
    let mut chat = Program::saying(&TWO_TURNS)
        .of_first_release(&hosted)
        .in_project("work");
    chat.say(&[("user", "q3")]);
    chat.sync(&client).await.expect("sent without it");
    assert_eq!(chat.standing(&client), unavailable("work"));

    account.set(|kept| kept.projects.push("work".to_string()));
    chat.session.account_copy.was_opened_again();
    chat.sync(&client).await.expect("sent");
    server.abort();
    assert_eq!(chat.kept_under(&client), Some("work"));
    assert_eq!(chat.standing(&client), None);
}

/// The first release did not say whose a chat is, and an account that only
/// refused its project has not said it is this one's.
#[tokio::test]
async fn a_chat_of_the_first_release_is_not_claimed_by_an_account_that_never_answered() {
    let account = Account::holding(&TWO_TURNS);
    account.set(|kept| kept.lost_answers = 1);
    let (client, server) = account.serve().await;
    let hosted = ["row-0", "row-1", "row-2", "row-3"];
    let mut chat = Program::saying(&TWO_TURNS)
        .of_first_release(&hosted)
        .in_project("work");
    chat.sync(&client).await.expect_err("the answer was lost");
    server.abort();
    assert_eq!(chat.standing(&client.signed_in_as("its-owner")), None);
}

/// A chat in the terminal or behind an editor, signed in to `account`. Only in
/// an isolated child.
fn signed_in_session(client: &CloudClient) -> crate::agent::AgentSession {
    std::env::set_var("AGIWORKFORCE_API_BASE", client.base());
    crate::tier_cache::test_fixture::sign_in_with_plan(&crate::tier_cache::UserTier::Premium);
    let workspace = std::env::temp_dir().display().to_string();
    let context = crate::context::SystemContext {
        cwd: workspace,
        git_branch: None,
        git_status_summary: None,
        git_remote_url: None,
        project_type: None,
        project_language: None,
        ci_providers: Vec::new(),
        monorepo_type: None,
        package_manager: None,
        containerization: Vec::new(),
        editor_configs: Vec::new(),
        os: "test".to_string(),
        shell: "test".to_string(),
    };
    let model = crate::model_catalog::default_model();
    let route = crate::models::Provider::ManagedCloud;
    let mut session = crate::agent::AgentSession::new_with_provider(model, &context, None, route);
    session.set_privacy_mode(PrivacyMode::Managed);
    session.quiet = true;
    session.memory_enabled = false;
    session.enable_managed_session().expect("a saved chat");
    session
}

async fn ask(session: &mut crate::agent::AgentSession, words: &str) -> anyhow::Result<()> {
    let config = crate::config::CliConfig::default();
    let answered = session.send(&config, words, Box::new(|_| {})).await;
    answered.map(|_| ())
}

fn saved(session: &crate::agent::AgentSession) -> ManagedSession {
    let path = session.managed_session_path.as_deref().expect("a file");
    ManagedSession::load_from_path(path).expect("the saved chat")
}

fn saved_standing(session: &crate::agent::AgentSession) -> Option<ThreadAccountStanding> {
    let owner = super::signed_in_owner().expect("signed in");
    saved(session).account_copy.answer()?.standing(&owner)
}

/// Whether each request since the last look named the chat, and whether it
/// carried the project's instructions.
fn named_and_told(account: &Account) -> Vec<(bool, bool)> {
    let asked = std::mem::take(&mut account.0.lock().unwrap().completions);
    asked
        .iter()
        .map(|body| {
            let is_named = body.get("conversation_id").is_some();
            (is_named, body.to_string().contains("Answer in French."))
        })
        .collect()
}

#[tokio::test]
async fn a_turn_of_an_older_editor_goes_on_in_a_chat_the_account_no_longer_shows() {
    if crate::tier_cache::test_fixture::rerun_in_isolated_home(
        "cloud::sync_tests::a_turn_of_an_older_editor_goes_on_in_a_chat_the_account_no_longer_shows",
    ) {
        return;
    }
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut session = signed_in_session(&client);
    session.cloud_project = Some("work".to_string());
    ask(&mut session, "q1").await.expect("answered");
    account.set(|kept| {
        kept.hidden = true;
        kept.completions.clear();
    });

    ask(&mut session, "q2").await.expect("answered");
    assert_eq!(named_and_told(&account), [(true, false), (false, false)]);
    ask(&mut session, "q3").await.expect("answered");
    assert_eq!(named_and_told(&account), [(false, false)]);
    server.abort();
}

#[tokio::test]
async fn a_first_message_that_fails_is_saved_as_the_accounts_it_was_said_in() {
    if crate::tier_cache::test_fixture::rerun_in_isolated_home(
        "cloud::sync_tests::a_first_message_that_fails_is_saved_as_the_accounts_it_was_said_in",
    ) {
        return;
    }
    let account = Account::default();
    account.set(|kept| kept.refuses_turns = Some(400));
    let (client, server) = account.serve().await;
    let mut session = signed_in_session(&client);
    ask(&mut session, "q1").await.expect_err("the turn failed");
    server.abort();

    let saved = saved(&session);
    assert_eq!(saved.messages.last().unwrap().text_content(), "q1");
    assert_eq!(
        saved.account_copy.seen_from("another-owner"),
        crate::platform::runtime::account_copy::Whereabouts::Anothers
    );
}

#[tokio::test]
async fn a_restored_project_is_used_again_without_opening_the_chat_again() {
    if crate::tier_cache::test_fixture::rerun_in_isolated_home(
        "cloud::sync_tests::a_restored_project_is_used_again_without_opening_the_chat_again",
    ) {
        return;
    }
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut session = signed_in_session(&client);
    session.cloud_project = Some("work".to_string());
    session.cloud_project_instructions = Some("Answer in French.".to_string());
    ask(&mut session, "q1").await.expect("answered");
    assert_eq!(named_and_told(&account), [(true, false)]);

    account.set(|kept| kept.archived_projects.push("work".to_string()));
    ask(&mut session, "q2").await.expect("answered without it");
    assert_eq!(named_and_told(&account), [(true, false), (false, true)]);
    assert_eq!(saved_standing(&session), unavailable("work"));
    ask(&mut session, "q3").await.expect("answered without it");
    assert_eq!(named_and_told(&account), [(false, true)], "not asked again");

    // The refusal is as old as one read from a file, which does not say when.
    let forget_when = |session: &mut crate::agent::AgentSession| {
        let copy = saved(session).account_copy;
        session.managed_session.as_mut().unwrap().account_copy = copy;
    };
    forget_when(&mut session);
    ask(&mut session, "q4").await.expect("answered without it");
    assert_eq!(named_and_told(&account), [(true, false), (false, true)]);
    assert_eq!(saved_standing(&session), unavailable("work"));

    account.set(|kept| kept.archived_projects.clear());
    forget_when(&mut session);
    ask(&mut session, "q5").await.expect("answered");
    server.abort();
    assert_eq!(named_and_told(&account), [(true, false)]);
    assert_eq!(saved_standing(&session), None);
}

/// An editor that sends no instructions field shows the project as applied
/// whatever the answer was given without.
#[tokio::test]
async fn a_turn_of_an_older_editor_fails_with_the_reason_its_project_is_refused() {
    if crate::tier_cache::test_fixture::rerun_in_isolated_home(
        "cloud::sync_tests::a_turn_of_an_older_editor_fails_with_the_reason_its_project_is_refused",
    ) {
        return;
    }
    let account = account_with_projects();
    let (client, server) = account.serve().await;
    let mut session = signed_in_session(&client);
    session.cloud_project = Some("work".to_string());
    ask(&mut session, "q1").await.expect("answered");
    account.set(|kept| {
        kept.completions.clear();
        kept.archived_projects.push("work".to_string());
    });

    for words in ["q2", "q3"] {
        let error = ask(&mut session, words).await.expect_err("refused");
        assert!(format!("{error:#}").contains("This project is archived"));
        assert_eq!(named_and_told(&account), [(true, false)]);
    }

    // One that says the project has no instructions knows what is left out.
    session.cloud_project_instructions = Some(String::new());
    ask(&mut session, "q4").await.expect("answered without it");
    assert_eq!(named_and_told(&account), [(true, false), (false, false)]);
    assert_eq!(saved_standing(&session), unavailable("work"));
    server.abort();
}
