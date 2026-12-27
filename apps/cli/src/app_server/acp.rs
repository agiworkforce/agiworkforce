//! Agent Client Protocol (ACP) over stdio, for editors such as Zed and
//! JetBrains IDEs that launch an agent as a subprocess.
//!
//! The adapter speaks ACP major version [`ACP_PROTOCOL_VERSION`] and maps it
//! onto the same [`DeveloperSessionHost`] the stdio app-server drives: an ACP
//! session is a developer thread, a prompt is a turn, `session/cancel`
//! interrupts it, and every approval the host asks for goes back to the editor
//! as `session/request_permission`. A question the agent asks goes back as an
//! `elicitation/create` form when the editor says it draws forms, and otherwise
//! as a permission request whose options are the answers. The host keeps
//! deciding what needs an approval, which folder a thread may touch and which
//! route it runs on. The model, its reasoning effort and the permission mode
//! are session config options, sent to the host with the next turn.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex};

use agiworkforce_app_server::{
    DeveloperConnectionTrust, DeveloperSessionHost, DeveloperSessionHostError, TurnClient,
};
use agiworkforce_protocol::agent_events::{
    AgentEvent, AgentEventEnvelope, AgentEventStopReason, AgentEventToolCategory,
};
use agiworkforce_protocol::approvals::ExecPolicyAmendment;
use agiworkforce_protocol::developer_session::{
    AccountStatusParams, AppServerClientInfo, AppServerNotification, ApprovalFileChange,
    ApprovalResponseParams, DeveloperSessionTrustMode, DeveloperStepStatus, ModelListParams,
    ThreadDeleteParams, ThreadIdParams, ThreadPlanNotification, ThreadStartParams, ThreadStatus,
    ThreadSummary, TurnEndedNotification, TurnFailure, TurnFailureCode, TurnInterruptParams,
    TurnStartParams, TurnStatus, UserInputQuestion, UserInputRequestedParams,
    UserInputResponseParams,
};
use agiworkforce_protocol::protocol::ReviewDecision;
use agiworkforce_protocol::request_user_input::RequestUserInputAnswer;
use anyhow::Result;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::sync::{broadcast, mpsc, oneshot};

use super::acp_options::{self, SessionOptions};
use super::acp_trust::{self, FolderTrust, TrustAnswer};
use crate::errors::IncompleteTurnCause;

const SIGN_IN_NEEDED: &str = "sign_in_needed";
pub const ACP_PROTOCOL_VERSION: u16 = 1;

const OUTBOUND_QUEUE: usize = 4096;
const PARSE_ERROR: i64 = -32700;
const INVALID_REQUEST: i64 = -32600;
const METHOD_NOT_FOUND: i64 = -32601;
const INVALID_PARAMS: i64 = -32602;
const INTERNAL_ERROR: i64 = -32603;
const RESOURCE_NOT_FOUND: i64 = -32002;
const HOST_NOT_FOUND: i32 = -32004;
/// Suffix of the text field beside a question with options. Clients that know
/// the convention fold the pair into one question that also takes typed text.
const OWN_ANSWER_FIELD: &str = "__other";
/// Key of the approval facts ACP has no field for, under the request's `_meta`.
const APPROVAL_META: &str = "agiworkforce/approval";

#[derive(Debug, Clone, PartialEq)]
struct RpcError {
    code: i64,
    message: String,
    data: Option<Value>,
}

impl RpcError {
    fn new(code: i64, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            data: None,
        }
    }

    fn to_json(&self) -> Value {
        let mut error = json!({ "code": self.code, "message": self.message });
        if let Some(data) = &self.data {
            error["data"] = data.clone();
        }
        error
    }
}

impl From<DeveloperSessionHostError> for RpcError {
    fn from(error: DeveloperSessionHostError) -> Self {
        let code = if error.code() == HOST_NOT_FOUND {
            RESOURCE_NOT_FOUND
        } else {
            i64::from(error.code())
        };
        Self {
            code,
            message: error.message().to_string(),
            data: error.data().cloned(),
        }
    }
}

#[derive(Debug)]
enum TurnEnd {
    Ended(Box<TurnEndedNotification>),
    Cancelled,
    OutcomeLost(String),
}

impl TurnEnd {
    fn concerns(&self, active_turn_id: Option<&str>) -> bool {
        match self {
            TurnEnd::Ended(ended) => active_turn_id.is_none_or(|id| id == ended.turn_id),
            TurnEnd::Cancelled => true,
            TurnEnd::OutcomeLost(turn_id) => active_turn_id == Some(turn_id.as_str()),
        }
    }
}

struct ActiveTurn {
    turn_id: Option<String>,
    stop: Option<AgentEventStopReason>,
    out_of_steps: bool,
    cancelled: bool,
    interrupt_sent: bool,
    done: oneshot::Sender<Result<Value, RpcError>>,
    /// Ends the trust question, which is asked before there is a turn.
    stopped: Arc<tokio::sync::Notify>,
}

impl ActiveTurn {
    fn adopt(&mut self, turn_id: &str) -> Option<String> {
        self.turn_id.get_or_insert_with(|| turn_id.to_string());
        self.claim_interrupt()
    }

    fn claim_interrupt(&mut self) -> Option<String> {
        if !self.cancelled || self.interrupt_sent {
            return None;
        }
        let turn_id = self.turn_id.clone()?;
        self.interrupt_sent = true;
        Some(turn_id)
    }
}

#[derive(Clone)]
struct OpenHost {
    host: Arc<dyn DeveloperSessionHost>,
    /// It was opened in a folder the user had not trusted.
    restricted: bool,
}

struct Session {
    host: OpenHost,
    /// The user answered the trust question for this session, or was told why
    /// it is not asked.
    trust_settled: bool,
    /// The host's thread, which has the session's own id, so a client finds
    /// it again after a restart. A session no model can serve yet has none.
    thread_id: Option<String>,
    cwd: String,
    trust: DeveloperSessionTrustMode,
    prompted: bool,
    /// The model the host was last told to run.
    applied_model: Option<String>,
    options: SessionOptions,
}

struct PendingPrompt {
    session_id: String,
    text: String,
    finished: oneshot::Receiver<Result<Value, RpcError>>,
    stopped: Arc<tokio::sync::Notify>,
}

struct AcpConnection {
    /// Every host this connection opened; new sessions use the last one.
    hosts: StdMutex<Vec<OpenHost>>,
    pumps: StdMutex<Vec<tokio::task::JoinHandle<()>>>,
    reopening: tokio::sync::Mutex<()>,
    folder: Arc<dyn FolderTrust>,
    offers_bypass: bool,
    outbound: mpsc::Sender<Value>,
    initialized: AtomicBool,
    /// The editor draws `elicitation/create` forms.
    draws_forms: AtomicBool,
    client: StdMutex<Option<AppServerClientInfo>>,
    next_request_id: AtomicU64,
    client_requests: StdMutex<HashMap<u64, oneshot::Sender<Result<Value, Value>>>>,
    sessions: StdMutex<HashMap<String, Session>>,
    turns: StdMutex<HashMap<String, ActiveTurn>>,
    open_tool_calls: StdMutex<HashMap<String, HashSet<String>>>,
}

pub async fn serve_acp<R, W>(
    reader: R,
    mut writer: W,
    host: Arc<dyn DeveloperSessionHost>,
    offers_bypass: bool,
    folder: Arc<dyn FolderTrust>,
    stop: impl std::future::Future<Output = ()>,
) -> Result<()>
where
    R: AsyncRead + Unpin,
    W: AsyncWrite + Unpin + Send + 'static,
{
    let (outbound, mut queue) = mpsc::channel::<Value>(OUTBOUND_QUEUE);
    let (stop_writer, mut writer_stopped) = oneshot::channel::<()>();
    let writer_task = tokio::spawn(async move {
        let mut stopping = false;
        loop {
            let message = if stopping {
                queue.recv().await
            } else {
                tokio::select! {
                    biased;
                    message = queue.recv() => message,
                    _ = &mut writer_stopped => {
                        stopping = true;
                        queue.close();
                        continue;
                    }
                }
            };
            let Some(message) = message else {
                break;
            };
            let mut line = serde_json::to_vec(&message)?;
            line.push(b'\n');
            writer.write_all(&line).await?;
            writer.flush().await?;
        }
        writer.shutdown().await?;
        anyhow::Ok(())
    });
    let connection = Arc::new(AcpConnection {
        hosts: StdMutex::new(Vec::new()),
        pumps: StdMutex::new(Vec::new()),
        reopening: tokio::sync::Mutex::new(()),
        offers_bypass,
        outbound,
        initialized: AtomicBool::new(false),
        draws_forms: AtomicBool::new(false),
        client: StdMutex::new(None),
        next_request_id: AtomicU64::new(0),
        client_requests: StdMutex::new(HashMap::new()),
        sessions: StdMutex::new(HashMap::new()),
        turns: StdMutex::new(HashMap::new()),
        open_tool_calls: StdMutex::new(HashMap::new()),
        folder: folder.clone(),
    });
    connection.adopt_host(OpenHost {
        host,
        restricted: !folder.is_trusted(),
    });

    let mut lines = BufReader::new(reader).lines();
    tokio::pin!(stop);
    let read_result = loop {
        let line = tokio::select! {
            line = lines.next_line() => line,
            () = &mut stop => break Ok(()),
        };
        match line {
            Ok(Some(line)) if line.trim().is_empty() => continue,
            Ok(Some(line)) => connection.clone().dispatch(&line).await,
            Ok(None) => break Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::BrokenPipe => break Ok(()),
            Err(error) => break Err(anyhow::Error::new(error)),
        }
    };

    connection
        .client_requests
        .lock()
        .map(|mut pending| pending.clear())
        .ok();
    connection.forget_unused_threads().await;
    let mut shutdown = Ok(());
    for host in connection.opened_hosts() {
        shutdown = shutdown.and(host.host.shutdown().await.map_err(anyhow::Error::new));
    }
    for pump in connection
        .pumps
        .lock()
        .map(|mut pumps| pumps.split_off(0))
        .unwrap_or_default()
    {
        pump.abort();
    }
    drop(connection);
    let _ = stop_writer.send(());
    let written = writer_task.await;
    read_result?;
    shutdown?;
    match written {
        Ok(Err(error)) if !is_broken_pipe(&error) => Err(error),
        _ => Ok(()),
    }
}

fn is_broken_pipe(error: &anyhow::Error) -> bool {
    error.chain().any(|cause| {
        cause
            .downcast_ref::<std::io::Error>()
            .is_some_and(|io| io.kind() == std::io::ErrorKind::BrokenPipe)
    })
}

impl AcpConnection {
    fn adopt_host(self: &Arc<Self>, open: OpenHost) {
        let pump = tokio::spawn(self.clone().pump(open.host.subscribe()));
        if let Ok(mut pumps) = self.pumps.lock() {
            pumps.push(pump);
        }
        if let Ok(mut hosts) = self.hosts.lock() {
            hosts.push(open);
        }
    }

    fn opened_hosts(&self) -> Vec<OpenHost> {
        self.hosts
            .lock()
            .map(|hosts| hosts.clone())
            .unwrap_or_default()
    }

    /// The host for a session that starts now. Once the folder is trusted it
    /// is one that was opened with what the folder supplies.
    async fn open_host(self: &Arc<Self>) -> Result<OpenHost, RpcError> {
        let _reopening = self.reopening.lock().await;
        let current = self.opened_hosts().pop().ok_or_else(poisoned)?;
        if !current.restricted || !self.folder.is_trusted() {
            return Ok(current);
        }
        let open = OpenHost {
            host: self
                .folder
                .reopen()
                .await
                .map_err(|error| RpcError::new(INTERNAL_ERROR, format!("{error:#}")))?,
            restricted: false,
        };
        self.adopt_host(open.clone());
        Ok(open)
    }

    fn host_of(&self, session_id: &str) -> Result<Arc<dyn DeveloperSessionHost>, RpcError> {
        self.with_session(session_id, |session| session.host.host.clone())
    }

    async fn say(&self, session_id: &str, text: &str) {
        self.notify_update(
            session_id,
            json!({
                "sessionUpdate": "agent_message_chunk",
                "content": { "type": "text", "text": format!("{text}\n\n") },
            }),
        )
        .await;
    }

    /// Ask, at a session's first prompt in an untrusted folder, whether the
    /// user trusts it. False ends the turn with nothing sent.
    async fn settle_trust(
        self: &Arc<Self>,
        session_id: &str,
        stopped: &tokio::sync::Notify,
    ) -> Result<bool, RpcError> {
        let waits = self.with_session(session_id, |session| {
            session.host.restricted && !session.trust_settled
        })?;
        if !waits {
            return Ok(true);
        }
        if self.folder.is_trusted() {
            self.move_to_trusted_host(session_id).await?;
            return Ok(true);
        }
        let grants_allowed = self.folder.grants_allowed();
        let mut notice = Some(acp_trust::restricted_notice(grants_allowed));
        if self.draws_forms.load(Ordering::SeqCst) {
            let question = acp_trust::question(session_id, &self.folder.folder(), grants_allowed);
            let reply = tokio::select! {
                reply = self.request_client("elicitation/create", question) => reply,
                () = stopped.notified() => return Ok(false),
            };
            if let Ok(reply) = reply {
                match acp_trust::answer(&reply, grants_allowed) {
                    None => return Ok(false),
                    Some(TrustAnswer::Restricted) => notice = None,
                    Some(TrustAnswer::Trust) => match self.folder.grant().await {
                        Ok(()) => {
                            self.move_to_trusted_host(session_id).await?;
                            return Ok(true);
                        }
                        Err(error) => {
                            notice = Some(format!(
                                "This folder stays restricted, because your answer could not be saved: {error:#}."
                            ));
                        }
                    },
                }
            }
        }
        self.with_session(session_id, |session| session.trust_settled = true)?;
        if let Some(notice) = notice {
            self.say(session_id, &notice).await;
        }
        Ok(true)
    }

    async fn move_to_trusted_host(self: &Arc<Self>, session_id: &str) -> Result<(), RpcError> {
        let open = self.open_host().await?;
        let (host, thread_id) = self.with_session(session_id, |session| {
            session.trust_settled = true;
            let before = std::mem::replace(&mut session.host, open);
            (before.host, session.thread_id.take())
        })?;
        if let Some(thread_id) = thread_id {
            discard_empty_thread(&host, thread_id).await;
        }
        Ok(())
    }

    async fn send(&self, message: Value) {
        let _ = self.outbound.send(message).await;
    }

    async fn respond(&self, id: Value, result: Result<Value, RpcError>) {
        let message = match result {
            Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
            Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error.to_json() }),
        };
        self.send(message).await;
    }

    async fn notify_update(&self, session_id: &str, update: Value) {
        self.send(json!({
            "jsonrpc": "2.0",
            "method": "session/update",
            "params": { "sessionId": session_id, "update": update },
        }))
        .await;
    }

    async fn request_client(&self, method: &str, params: Value) -> Result<Value, Value> {
        let id = self.next_request_id.fetch_add(1, Ordering::SeqCst);
        let (sender, receiver) = oneshot::channel();
        if let Ok(mut pending) = self.client_requests.lock() {
            pending.insert(id, sender);
        }
        self.send(json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))
            .await;
        receiver
            .await
            .unwrap_or_else(|_| Err(json!({ "message": "The editor closed the connection" })))
    }

    async fn dispatch(self: Arc<Self>, line: &str) {
        let message: Value = match serde_json::from_str(line) {
            Ok(message) => message,
            Err(error) => {
                self.respond(
                    Value::Null,
                    Err(RpcError::new(PARSE_ERROR, format!("Parse error: {error}"))),
                )
                .await;
                return;
            }
        };
        let method = message.get("method").and_then(Value::as_str);
        let id = message.get("id").cloned();
        let params = message.get("params").cloned().unwrap_or(Value::Null);
        match (method, id) {
            (None, Some(id)) => self.settle_client_request(&id, &message),
            (Some(method), None) => self.handle_notification(method, params).await,
            (Some(method), Some(id)) => {
                let method = method.to_string();
                if method == "initialize" {
                    let result = Ok(self.initialize(&params));
                    self.respond(id, result).await;
                    return;
                }
                if method == "session/prompt" {
                    match self.begin_prompt(&params) {
                        Ok(pending) => {
                            tokio::spawn(async move {
                                let result = self.clone().run_prompt(pending).await;
                                self.respond(id, result).await;
                            });
                        }
                        Err(error) => self.respond(id, Err(error)).await,
                    }
                    return;
                }
                tokio::spawn(async move {
                    let result = self.handle_request(&method, params).await;
                    self.respond(id, result).await;
                });
            }
            (None, None) => {
                self.respond(
                    Value::Null,
                    Err(RpcError::new(
                        INVALID_REQUEST,
                        "A message needs a method or an id",
                    )),
                )
                .await;
            }
        }
    }

    fn settle_client_request(&self, id: &Value, message: &Value) {
        let Some(id) = id.as_u64() else {
            return;
        };
        let Some(sender) = self
            .client_requests
            .lock()
            .ok()
            .and_then(|mut pending| pending.remove(&id))
        else {
            return;
        };
        let reply = match message.get("error") {
            Some(error) => Err(error.clone()),
            None => Ok(message.get("result").cloned().unwrap_or(Value::Null)),
        };
        let _ = sender.send(reply);
    }

    async fn handle_notification(self: Arc<Self>, method: &str, params: Value) {
        if method == "session/cancel" {
            if let Some(session_id) = params.get("sessionId").and_then(Value::as_str) {
                self.cancel(session_id.to_string()).await;
            }
        }
    }

    async fn handle_request(
        self: &Arc<Self>,
        method: &str,
        params: Value,
    ) -> Result<Value, RpcError> {
        if !self.initialized.load(Ordering::SeqCst) {
            return Err(RpcError::new(
                INVALID_REQUEST,
                "Send initialize before any other request",
            ));
        }
        match method {
            "authenticate" => Err(RpcError::new(
                INVALID_PARAMS,
                "This agent offers no ACP sign-in method; run `agi login` in a terminal",
            )),
            "session/new" => self.new_session(&params).await,
            "session/resume" => self.resume_session(&params).await,
            "session/set_config_option" => {
                let session_id = self.set_config_option(&params).await?;
                Ok(json!({ "configOptions": self.config_options(&session_id)? }))
            }
            "session/set_mode" => {
                let session_id = known_session_id(&params)?;
                let mode = params
                    .get("modeId")
                    .and_then(Value::as_str)
                    .ok_or_else(|| {
                        RpcError::new(INVALID_PARAMS, "session/set_mode needs a modeId")
                    })?;
                self.choose(&session_id, acp_options::MODE_OPTION, mode)?;
                self.notify_update(
                    &session_id,
                    json!({
                        "sessionUpdate": "config_option_update",
                        "configOptions": self.config_options(&session_id)?,
                    }),
                )
                .await;
                Ok(json!({}))
            }
            _ => Err(RpcError::new(
                METHOD_NOT_FOUND,
                format!("Method not found: {method}"),
            )),
        }
    }

    fn initialize(&self, params: &Value) -> Value {
        if let Some(info) = params.get("clientInfo").filter(|info| info.is_object()) {
            let name = info
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("acp-client")
                .to_string();
            let client = AppServerClientInfo {
                title: info
                    .get("title")
                    .and_then(Value::as_str)
                    .unwrap_or(&name)
                    .to_string(),
                version: info
                    .get("version")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string(),
                name,
            };
            if let Ok(mut slot) = self.client.lock() {
                *slot = Some(client);
            }
        }
        let draws_forms = params
            .pointer("/clientCapabilities/elicitation/form")
            .is_some_and(Value::is_object);
        self.draws_forms.store(draws_forms, Ordering::SeqCst);
        self.initialized.store(true, Ordering::SeqCst);
        json!({
            "protocolVersion": ACP_PROTOCOL_VERSION,
            "agentCapabilities": {
                "loadSession": false,
                "sessionCapabilities": { "resume": {} },
                "promptCapabilities": {
                    "image": false,
                    "audio": false,
                    "embeddedContext": true,
                },
                "mcpCapabilities": { "http": false, "sse": false },
            },
            "agentInfo": {
                "name": "agiworkforce",
                "title": crate::PRODUCT_NAME,
                "version": self.opened_hosts().last().map(|open| open.host.server_version()),
            },
            "authMethods": [],
        })
    }

    async fn new_session(self: &Arc<Self>, params: &Value) -> Result<Value, RpcError> {
        let cwd = session_folder(params)?;
        name_unstarted_servers(params);
        let open = self.open_host().await?;
        let thread = match self
            .start_thread(
                &open.host,
                None,
                ThreadStartParams {
                    cwd: Some(cwd.to_string()),
                    ..ThreadStartParams::default()
                },
            )
            .await
        {
            Ok(thread) => Some(thread),
            // The editor lists models and modes before anyone signed in or
            // started a local model, so a session without a route still opens.
            Err(error) if turn_failure(&error).is_some() => None,
            Err(error) => return Err(error),
        };
        let options = self.session_options(&open.host, thread.as_ref()).await;
        let session_id = thread.as_ref().map_or_else(
            || uuid::Uuid::new_v4().to_string(),
            |thread| thread.id.clone(),
        );
        let result = json!({
            "sessionId": session_id,
            "modes": options.mode_state(),
            "configOptions": options.config_options(),
        });
        if let Ok(mut sessions) = self.sessions.lock() {
            sessions.insert(
                session_id,
                Session {
                    host: open,
                    trust_settled: false,
                    cwd: thread
                        .as_ref()
                        .and_then(|thread| thread.cwd.clone())
                        .unwrap_or_else(|| cwd.to_string()),
                    trust: thread
                        .as_ref()
                        .map_or(DeveloperSessionTrustMode::Unknown, |thread| {
                            thread.trust_mode
                        }),
                    thread_id: thread.map(|thread| thread.id),
                    prompted: false,
                    applied_model: Some(options.model().to_string()),
                    options,
                },
            );
        }
        Ok(result)
    }

    /// Open a session this program kept, with the conversation it holds. It
    /// goes on where it was held: a model that runs somewhere else is refused
    /// in it as in any session that was prompted. In a folder that is still
    /// not trusted it stays restricted without a new question, because only a
    /// session kept restricted can hold a conversation there.
    async fn resume_session(self: &Arc<Self>, params: &Value) -> Result<Value, RpcError> {
        let session_id = known_session_id(params)?;
        let cwd = session_folder(params)?;
        name_unstarted_servers(params);
        let opened = |session: &mut Session| {
            json!({
                "modes": session.options.mode_state(),
                "configOptions": session.options.config_options(),
            })
        };
        if let Ok(state) = self.with_session(&session_id, opened) {
            return Ok(state);
        }
        let open = self.open_host().await?;
        let thread = open
            .host
            .resume_thread(ThreadIdParams {
                thread_id: session_id.clone(),
            })
            .await?;
        // The host also finds a thread by the start of its id.
        if thread.id != session_id {
            return Err(no_session(&session_id));
        }
        if thread.trust_mode == DeveloperSessionTrustMode::Unknown {
            return Err(RpcError::new(
                INTERNAL_ERROR,
                "This session does not say where it runs, so it cannot go on here. Start a new session.",
            ));
        }
        let same = |folder: &str| std::fs::canonicalize(folder).unwrap_or_else(|_| folder.into());
        if thread
            .cwd
            .as_deref()
            .is_some_and(|kept| same(kept) != same(cwd))
        {
            return Err(RpcError::new(
                INVALID_PARAMS,
                "This session belongs to another folder",
            ));
        }
        let options = self.session_options(&open.host, Some(&thread)).await;
        let mut session = Session {
            host: open,
            trust_settled: true,
            cwd: thread.cwd.clone().unwrap_or_else(|| cwd.to_string()),
            trust: thread.trust_mode,
            thread_id: Some(thread.id),
            prompted: true,
            applied_model: Some(options.model().to_string()),
            options,
        };
        let state = opened(&mut session);
        self.sessions
            .lock()
            .map_err(|_| poisoned())?
            .entry(session_id)
            .or_insert(session);
        Ok(state)
    }

    async fn start_thread(
        &self,
        host: &Arc<dyn DeveloperSessionHost>,
        thread_id: Option<&str>,
        params: ThreadStartParams,
    ) -> Result<ThreadSummary, RpcError> {
        let client = self
            .client
            .lock()
            .ok()
            .and_then(|client| client.clone())
            .unwrap_or_else(|| AppServerClientInfo {
                name: "acp-client".to_string(),
                title: "ACP client".to_string(),
                version: String::new(),
            });
        let thread = match thread_id {
            Some(thread_id) => host.start_thread_as(thread_id, params, client).await?,
            None => host.start_thread(params, client).await?,
        };
        if thread.trust_mode == DeveloperSessionTrustMode::Unknown {
            return Err(RpcError::new(
                INTERNAL_ERROR,
                "The new session has no routing boundary; start it from `agi` in a terminal",
            ));
        }
        Ok(thread)
    }

    /// What the editor may choose. A host that cannot list models or read its
    /// settings still serves the session with the model it started on.
    async fn session_options(
        &self,
        host: &Arc<dyn DeveloperSessionHost>,
        thread: Option<&ThreadSummary>,
    ) -> SessionOptions {
        let models = host
            .list_local_models(
                ModelListParams::default(),
                DeveloperConnectionTrust::LoopbackOwner,
            )
            .await
            .map(|listed| listed.host_models)
            .unwrap_or_default();
        let settings = host.read_settings().await.ok();
        SessionOptions::new(&models, settings.as_ref(), thread, self.offers_bypass)
    }

    fn with_session<T>(
        &self,
        session_id: &str,
        read: impl FnOnce(&mut Session) -> T,
    ) -> Result<T, RpcError> {
        let mut sessions = self.sessions.lock().map_err(|_| poisoned())?;
        sessions
            .get_mut(session_id)
            .map(read)
            .ok_or_else(|| no_session(session_id))
    }

    fn config_options(&self, session_id: &str) -> Result<Value, RpcError> {
        self.with_session(session_id, |session| session.options.config_options())
    }

    async fn set_config_option(&self, params: &Value) -> Result<String, RpcError> {
        let session_id = known_session_id(params)?;
        let text = |name: &str| {
            params.get(name).and_then(Value::as_str).ok_or_else(|| {
                RpcError::new(
                    INVALID_PARAMS,
                    format!("session/set_config_option needs a {name}"),
                )
            })
        };
        let (option, value) = (text("configId")?, text("value")?);
        self.choose(&session_id, option, value)?;
        if option == acp_options::MODE_OPTION {
            self.notify_update(
                &session_id,
                json!({ "sessionUpdate": "current_mode_update", "currentModeId": value }),
            )
            .await;
        }
        Ok(session_id)
    }

    fn choose(&self, session_id: &str, option: &str, value: &str) -> Result<(), RpcError> {
        let refused = |message: String| RpcError::new(INVALID_PARAMS, message);
        match option {
            acp_options::MODEL_OPTION => {
                self.with_session(session_id, |session| {
                    let choice = session
                        .options
                        .find_model(value)
                        .cloned()
                        .or_else(|| acp_options::ModelChoice::named(value))
                        .ok_or_else(|| format!("{value} is not a model this session can run"))?;
                    if session.prompted && choice.trust != session.trust {
                        return Err(format!(
                            "This session is {}, and {} is {}. Start a new session to use it, so that what was said here stays where it is.",
                            acp_options::place(session.trust),
                            choice.name,
                            acp_options::place(choice.trust),
                        ));
                    }
                    session.options.picked_model = Some(choice);
                    Ok(())
                })?
                .map_err(refused)?;
            }
            acp_options::EFFORT_OPTION => self
                .with_session(session_id, |session| session.options.set_effort(value))?
                .map_err(refused)?,
            acp_options::MODE_OPTION => self
                .with_session(session_id, |session| session.options.set_mode(value))?
                .map_err(refused)?,
            other => {
                return Err(refused(format!("This session has no option named {other}")));
            }
        }
        Ok(())
    }

    /// The turn as the host starts it, with what the editor chose since the
    /// last one. Nothing has been said in a session without a prompt, so a
    /// model that runs somewhere else gets a thread of its own there.
    async fn turn_params(&self, session_id: &str, text: &str) -> Result<TurnStartParams, RpcError> {
        let host = self.host_of(session_id)?;
        let (starts_thread, choice, cwd) = self.with_session(session_id, |session| {
            let choice = session.options.chosen_model().cloned();
            let elsewhere = !session.prompted
                && choice
                    .as_ref()
                    .is_some_and(|choice| choice.trust != session.trust);
            (
                session.thread_id.is_none() || elsewhere,
                choice,
                session.cwd.clone(),
            )
        })?;
        if starts_thread {
            let before = self.with_session(session_id, |session| session.thread_id.take())?;
            let id_is_free = match before {
                Some(before) => discard_empty_thread(&host, before).await,
                None => true,
            };
            let thread = self
                .start_thread(
                    &host,
                    id_is_free.then_some(session_id),
                    ThreadStartParams {
                        model: choice.as_ref().map(|choice| choice.id.clone()),
                        provider: choice.as_ref().and_then(|choice| choice.local_provider()),
                        cwd: Some(cwd),
                        title: None,
                    },
                )
                .await?;
            if let Some(choice) = choice
                .as_ref()
                .filter(|choice| choice.trust != thread.trust_mode)
            {
                delete_thread(&host, thread.id).await;
                return Err(RpcError::new(
                    INVALID_PARAMS,
                    format!(
                        "{} is no longer {}, so nothing was sent. Choose the model again.",
                        choice.name,
                        acp_options::place(choice.trust),
                    ),
                ));
            }
            let options = match choice {
                Some(_) => None,
                None => Some(self.session_options(&host, Some(&thread)).await),
            };
            let shown = self.with_session(session_id, |session| {
                session.trust = thread.trust_mode;
                let shown = options.map(|options| {
                    session.options.take_models(options);
                    session.options.config_options()
                });
                session.applied_model = Some(session.options.model().to_string());
                session.thread_id = Some(thread.id.clone());
                shown
            })?;
            if let Some(shown) = shown {
                self.notify_update(
                    session_id,
                    json!({ "sessionUpdate": "config_option_update", "configOptions": shown }),
                )
                .await;
            }
        }
        self.with_session(session_id, |session| {
            let model = session
                .options
                .picked_model
                .as_ref()
                .map(|choice| choice.id.clone())
                .filter(|model| session.applied_model.as_ref() != Some(model));
            let mut start = json!({
                "threadId": session.thread_id,
                "input": [{ "type": "text", "text": text }],
                "cwd": session.cwd,
                "agentMode": session.options.mode,
            });
            if let Some(model) = model {
                start["model"] = json!(model);
            }
            if let Some(effort) = session.options.effort() {
                start["reasoningEffort"] = json!(effort);
            }
            if session.host.restricted {
                start["disallowedTools"] = json!(crate::tools::COMMAND_TOOLS);
            }
            serde_json::from_value(start)
                .map_err(|error| RpcError::new(INVALID_PARAMS, error.to_string()))
        })?
    }

    /// An editor opens sessions to read what an agent offers. One that was
    /// never prompted holds nothing, so it does not stay in the history.
    async fn forget_unused_threads(&self) {
        let unused: Vec<(Arc<dyn DeveloperSessionHost>, String)> = self
            .sessions
            .lock()
            .map(|mut sessions| {
                sessions
                    .extract_if(|_, session| !session.prompted)
                    .filter_map(|(_, session)| Some((session.host.host, session.thread_id?)))
                    .collect()
            })
            .unwrap_or_default();
        for (host, thread_id) in unused {
            discard_empty_thread(&host, thread_id).await;
        }
    }

    fn begin_prompt(&self, params: &Value) -> Result<PendingPrompt, RpcError> {
        if !self.initialized.load(Ordering::SeqCst) {
            return Err(RpcError::new(
                INVALID_REQUEST,
                "Send initialize before any other request",
            ));
        }
        let session_id = params
            .get("sessionId")
            .and_then(Value::as_str)
            .ok_or_else(|| RpcError::new(INVALID_PARAMS, "session/prompt needs a sessionId"))?
            .to_string();
        self.with_session(&session_id, |_| ())?;
        let text = prompt_text(params.get("prompt"))?;

        let (done, finished) = oneshot::channel();
        let stopped = Arc::new(tokio::sync::Notify::new());
        {
            let mut turns = self.turns.lock().map_err(|_| poisoned())?;
            if turns.contains_key(&session_id) {
                return Err(RpcError::new(
                    INVALID_REQUEST,
                    "This session is already answering a prompt",
                ));
            }
            turns.insert(
                session_id.clone(),
                ActiveTurn {
                    turn_id: None,
                    stop: None,
                    out_of_steps: false,
                    cancelled: false,
                    interrupt_sent: false,
                    done,
                    stopped: stopped.clone(),
                },
            );
        }
        Ok(PendingPrompt {
            session_id,
            text,
            finished,
            stopped,
        })
    }

    async fn run_prompt(self: Arc<Self>, pending: PendingPrompt) -> Result<Value, RpcError> {
        let PendingPrompt {
            session_id,
            text,
            finished,
            stopped,
        } = pending;
        match self.settle_trust(&session_id, &stopped).await {
            Ok(true) => {}
            Ok(false) => {
                self.finish(&session_id, TurnEnd::Cancelled);
                return Ok(json!({ "stopReason": "cancelled" }));
            }
            Err(error) => {
                self.forget_turn(&session_id);
                return Err(error);
            }
        }
        let started = match self.turn_params(&session_id, &text).await {
            Ok(start) => {
                let model = start.model.clone();
                let prompted_before = self.with_session(&session_id, |session| {
                    std::mem::replace(&mut session.prompted, true)
                })?;
                let started = self
                    .host_of(&session_id)?
                    .start_turn_for(
                        start,
                        TurnClient {
                            answers_user_input: self.draws_forms.load(Ordering::SeqCst),
                            answers_editor: false,
                        },
                    )
                    .await;
                self.with_session(&session_id, |session| match (&started, model) {
                    (Ok(_), Some(model)) => session.applied_model = Some(model),
                    (Ok(_), None) => {}
                    (Err(_), _) => session.prompted = prompted_before,
                })?;
                started.map_err(RpcError::from)
            }
            Err(error) => Err(error),
        };
        match started {
            Err(error) => {
                self.forget_turn(&session_id);
                return Err(self.name_the_ways_out(&session_id, error).await);
            }
            Ok(summary) => {
                let pending_interrupt = self.turns.lock().ok().and_then(|mut turns| {
                    turns
                        .get_mut(&session_id)
                        .and_then(|turn| turn.adopt(&summary.id))
                });
                if let Some(turn_id) = pending_interrupt {
                    self.clone().interrupt(session_id.clone(), turn_id).await;
                }
            }
        }
        match finished
            .await
            .unwrap_or_else(|_| Err(RpcError::new(INTERNAL_ERROR, "The turn ended unseen")))
        {
            Err(error) => Err(self.name_the_ways_out(&session_id, error).await),
            ended => ended,
        }
    }

    fn forget_turn(&self, session_id: &str) {
        if let Ok(mut turns) = self.turns.lock() {
            turns.remove(session_id);
        }
    }

    /// A person whose editor started this program may have no account here and
    /// no local model running. The failure then says what to do about either,
    /// and `data.reason` tells a client that signing in is one of them.
    async fn name_the_ways_out(&self, session_id: &str, mut error: RpcError) -> RpcError {
        let Some(failure) = turn_failure(&error) else {
            return error;
        };
        let Ok(host) = self.host_of(session_id) else {
            return error;
        };
        let nothing_answers = match failure.code {
            TurnFailureCode::AccountSignedOut => true,
            TurnFailureCode::ProviderUnavailable => {
                failure
                    .provider
                    .as_deref()
                    .is_some_and(acp_options::is_local_provider)
                    && host
                        .account_status(AccountStatusParams::default())
                        .await
                        .is_ok_and(|account| !account.signed_in)
            }
            _ => false,
        };
        if !nothing_answers {
            return error;
        }
        let has_local = host
            .list_local_models(
                ModelListParams::default(),
                DeveloperConnectionTrust::LoopbackOwner,
            )
            .await
            .is_ok_and(|listed| {
                listed.host_models.iter().any(|model| {
                    model.reachable && model.trust_mode == DeveloperSessionTrustMode::Local
                })
            });
        error.message = if has_local {
            "This model cannot answer yet: sign in with `agi login` in a terminal, or choose one of your local models, then send your message again."
        } else {
            "No model can answer yet: sign in with `agi login` in a terminal, or start a local model in Ollama or LM Studio, then send your message again."
        }
        .to_string();
        if let Some(data) = error.data.as_mut().and_then(Value::as_object_mut) {
            data.insert("reason".to_string(), json!(SIGN_IN_NEEDED));
        }
        error
    }

    async fn cancel(self: Arc<Self>, session_id: String) {
        let turn_id = {
            let Ok(mut turns) = self.turns.lock() else {
                return;
            };
            let Some(turn) = turns.get_mut(&session_id) else {
                return;
            };
            turn.cancelled = true;
            turn.stopped.notify_one();
            turn.claim_interrupt()
        };
        if let Some(turn_id) = turn_id {
            tokio::spawn(self.interrupt(session_id, turn_id));
        }
    }

    async fn interrupt(self: Arc<Self>, session_id: String, turn_id: String) {
        let Some((host, thread_id)) = self.thread_of(&session_id) else {
            return;
        };
        let interrupted = host
            .interrupt_turn(TurnInterruptParams { thread_id, turn_id })
            .await;
        if interrupted.is_err() {
            self.finish(&session_id, TurnEnd::Cancelled);
        }
    }

    fn finish(&self, session_id: &str, end: TurnEnd) {
        let Some(turn) = self.turns.lock().ok().and_then(|mut turns| {
            if !end.concerns(turns.get(session_id)?.turn_id.as_deref()) {
                return None;
            }
            turns.remove(session_id)
        }) else {
            return;
        };
        let result = if turn.cancelled {
            Ok(json!({ "stopReason": "cancelled" }))
        } else {
            match end {
                TurnEnd::Cancelled => Ok(json!({ "stopReason": "cancelled" })),
                TurnEnd::OutcomeLost(_) => Err(RpcError::new(
                    INTERNAL_ERROR,
                    "Session events were dropped under load, so how this turn ended is unknown. Read the session before relying on its result.",
                )),
                TurnEnd::Ended(ended) if ended.status == TurnStatus::Completed => {
                    let reason = if turn.out_of_steps {
                        "max_turn_requests"
                    } else {
                        stop_reason(turn.stop)
                    };
                    Ok(json!({ "stopReason": reason }))
                }
                TurnEnd::Ended(ended)
                    if ended.failure.as_ref().is_some_and(|failure| {
                        failure.code == TurnFailureCode::RefusedBySafety
                    }) =>
                {
                    Ok(json!({ "stopReason": "refusal" }))
                }
                TurnEnd::Ended(ended)
                    if ended.failure.as_ref().is_some_and(|failure| {
                        failure.code == TurnFailureCode::OutputLimitReached
                    }) =>
                {
                    Ok(json!({ "stopReason": "max_tokens" }))
                }
                TurnEnd::Ended(ended) => {
                    let message = ended
                        .failure
                        .as_ref()
                        .map(|failure| failure.message.clone())
                        .or(ended.error.clone())
                        .unwrap_or_else(|| "The turn ended with an error".to_string());
                    let mut error = RpcError::new(INTERNAL_ERROR, message);
                    error.data = ended
                        .failure
                        .as_ref()
                        .and_then(|failure| serde_json::to_value(failure).ok());
                    Err(error)
                }
            }
        };
        let _ = turn.done.send(result);
    }

    fn session_of_thread(&self, thread_id: &str) -> Option<String> {
        self.sessions
            .lock()
            .ok()?
            .iter()
            .find(|(_, session)| session.thread_id.as_deref() == Some(thread_id))
            .map(|(session_id, _)| session_id.clone())
    }

    fn thread_of(&self, session_id: &str) -> Option<(Arc<dyn DeveloperSessionHost>, String)> {
        self.with_session(session_id, |session| {
            Some((session.host.host.clone(), session.thread_id.clone()?))
        })
        .ok()?
    }

    async fn pump(self: Arc<Self>, mut events: broadcast::Receiver<AppServerNotification>) {
        let mut lagged = false;
        loop {
            if lagged && events.is_empty() {
                lagged = false;
                self.settle_after_lag().await;
            }
            match events.recv().await {
                Ok(notification) => self.clone().forward(notification).await,
                Err(broadcast::error::RecvError::Lagged(skipped)) => {
                    eprintln!(
                        "{}: {skipped} session events were dropped under load; checking running prompts.",
                        crate::PRODUCT_NAME
                    );
                    lagged = true;
                }
                Err(broadcast::error::RecvError::Closed) => return,
            }
        }
    }

    async fn settle_after_lag(&self) {
        let started: Vec<(String, String)> = self
            .turns
            .lock()
            .map(|turns| {
                turns
                    .iter()
                    .filter_map(|(session_id, turn)| {
                        Some((session_id.clone(), turn.turn_id.clone()?))
                    })
                    .collect()
            })
            .unwrap_or_default();
        for (session_id, turn_id) in started {
            let Some((host, thread_id)) = self.thread_of(&session_id) else {
                continue;
            };
            let Ok(read) = host.read_thread(ThreadIdParams { thread_id }).await else {
                continue;
            };
            if !matches!(
                read.thread.status,
                ThreadStatus::Running | ThreadStatus::AwaitingApproval
            ) {
                self.finish(&session_id, TurnEnd::OutcomeLost(turn_id));
            }
        }
    }

    async fn forward(self: Arc<Self>, notification: AppServerNotification) {
        let params = &notification.params;
        let thread_id = params
            .get("threadId")
            .or_else(|| params.get("sessionId"))
            .and_then(Value::as_str)
            .unwrap_or_default();
        let Some(session_id) = self.session_of_thread(thread_id) else {
            return;
        };
        match notification.method.as_str() {
            "turn/started" => {
                if let Some(turn_id) = params.get("turnId").and_then(Value::as_str) {
                    let pending_interrupt = self.turns.lock().ok().and_then(|mut turns| {
                        turns
                            .get_mut(&session_id)
                            .and_then(|turn| turn.adopt(turn_id))
                    });
                    if let Some(turn_id) = pending_interrupt {
                        tokio::spawn(self.clone().interrupt(session_id, turn_id));
                    }
                }
            }
            "turn/output_delta" => {
                if let Some(delta) = params.get("delta").and_then(Value::as_str) {
                    self.notify_update(
                        &session_id,
                        json!({
                            "sessionUpdate": "agent_message_chunk",
                            "content": { "type": "text", "text": delta },
                        }),
                    )
                    .await;
                }
            }
            "turn/agent_event" => {
                if let Ok(envelope) =
                    serde_json::from_value::<AgentEventEnvelope>(notification.params.clone())
                {
                    self.forward_agent_event(&session_id, envelope.event).await;
                }
            }
            "thread/plan" => {
                if let Ok(plan) =
                    serde_json::from_value::<ThreadPlanNotification>(notification.params.clone())
                {
                    if let Some(entries) = plan_entries(&plan) {
                        self.notify_update(
                            &session_id,
                            json!({ "sessionUpdate": "plan", "entries": entries }),
                        )
                        .await;
                    }
                }
            }
            "approval/requested" => {
                let connection = self.clone();
                let request = notification.params.clone();
                tokio::spawn(async move { connection.ask_permission(session_id, request).await });
            }
            "userInput/requested" => {
                if let Ok(request) =
                    serde_json::from_value::<UserInputRequestedParams>(notification.params.clone())
                {
                    let connection = self.clone();
                    tokio::spawn(
                        async move { connection.ask_questions(session_id, request).await },
                    );
                }
            }
            "turn/completed" | "turn/failed" => {
                if let Ok(ended) =
                    serde_json::from_value::<TurnEndedNotification>(notification.params.clone())
                {
                    self.close_open_tool_calls(&session_id).await;
                    self.finish(&session_id, TurnEnd::Ended(Box::new(ended)));
                }
            }
            "turn/interrupted" => {
                self.close_open_tool_calls(&session_id).await;
                self.finish(&session_id, TurnEnd::Cancelled);
            }
            _ => {}
        }
    }

    async fn forward_agent_event(&self, session_id: &str, event: AgentEvent) {
        match event {
            AgentEvent::ReasoningDelta(reasoning) => {
                self.notify_update(
                    session_id,
                    json!({
                        "sessionUpdate": "agent_thought_chunk",
                        "content": { "type": "text", "text": reasoning.delta },
                    }),
                )
                .await;
            }
            AgentEvent::ToolExecutionStart(started) => {
                if let Ok(mut open) = self.open_tool_calls.lock() {
                    open.entry(session_id.to_string())
                        .or_default()
                        .insert(started.tool_call_id.clone());
                }
                let title = if started.summary.trim().is_empty() {
                    started.name.clone()
                } else {
                    started.summary.clone()
                };
                self.notify_update(
                    session_id,
                    json!({
                        "sessionUpdate": "tool_call",
                        "toolCallId": started.tool_call_id,
                        "title": title,
                        "name": started.name,
                        "kind": tool_kind(&started.name, started.category),
                        "status": "in_progress",
                        "rawInput": started.input,
                    }),
                )
                .await;
            }
            AgentEvent::ToolExecutionEnd(ended) => {
                if let Ok(mut open) = self.open_tool_calls.lock() {
                    if let Some(calls) = open.get_mut(session_id) {
                        calls.remove(&ended.tool_call_id);
                    }
                }
                self.notify_update(
                    session_id,
                    json!({
                        "sessionUpdate": "tool_call_update",
                        "toolCallId": ended.tool_call_id,
                        "status": if ended.is_error { "failed" } else { "completed" },
                        "content": [{
                            "type": "content",
                            "content": { "type": "text", "text": tool_output_text(&ended.output) },
                        }],
                        "rawOutput": ended.output,
                    }),
                )
                .await;
            }
            AgentEvent::FileChanged(change) => {
                let cwd = self
                    .sessions
                    .lock()
                    .ok()
                    .and_then(|sessions| sessions.get(session_id).map(|s| s.cwd.clone()))
                    .unwrap_or_default();
                let path = Path::new(&cwd).join(&change.path);
                self.notify_update(
                    session_id,
                    json!({
                        "sessionUpdate": "tool_call_update",
                        "toolCallId": change.tool_call_id,
                        "locations": [{ "path": path.to_string_lossy() }],
                    }),
                )
                .await;
            }
            AgentEvent::Stop(stop) => {
                if let Ok(mut turns) = self.turns.lock() {
                    if let Some(turn) = turns.get_mut(session_id) {
                        turn.stop = Some(stop.reason);
                    }
                }
            }
            AgentEvent::Error(error)
                if error.code.as_deref() == Some(IncompleteTurnCause::StepLimitReached.kind()) =>
            {
                if let Ok(mut turns) = self.turns.lock() {
                    if let Some(turn) = turns.get_mut(session_id) {
                        turn.out_of_steps = true;
                    }
                }
            }
            _ => {}
        }
    }

    async fn close_open_tool_calls(&self, session_id: &str) {
        let open: Vec<String> = self
            .open_tool_calls
            .lock()
            .ok()
            .and_then(|mut open| open.remove(session_id))
            .map(|calls| calls.into_iter().collect())
            .unwrap_or_default();
        for tool_call_id in open {
            self.notify_update(
                session_id,
                json!({
                    "sessionUpdate": "tool_call_update",
                    "toolCallId": tool_call_id,
                    "status": "failed",
                }),
            )
            .await;
        }
    }

    async fn ask_permission(&self, session_id: String, request: Value) {
        let Ok(host) = self.host_of(&session_id) else {
            return;
        };
        let Some(turn_id) = request.get("turnId").and_then(Value::as_str) else {
            return;
        };
        let Some(thread_id) = request.get("threadId").and_then(Value::as_str) else {
            return;
        };
        let Some(request_id) = request.get("requestId").and_then(Value::as_str) else {
            return;
        };
        if question_without_options(&request) {
            answer_approval(
                &host,
                thread_id,
                turn_id,
                request_id,
                ReviewDecision::Denied,
                None,
            )
            .await;
            return;
        }
        let choices = permission_choices(&request);
        let options: Vec<Value> = choices
            .iter()
            .map(
                |choice| json!({ "optionId": choice.id, "name": choice.name, "kind": choice.kind }),
            )
            .collect();
        let tool_call_id = format!("approval-{request_id}");
        let reply = self
            .request_client(
                "session/request_permission",
                json!({
                    "sessionId": session_id,
                    "toolCall": permission_tool_call(&tool_call_id, &request),
                    "options": options,
                    "_meta": { APPROVAL_META: approval_facts(&request) },
                }),
            )
            .await;
        let selected = reply.ok().and_then(|result| {
            let outcome = result.get("outcome")?;
            if outcome.get("outcome").and_then(Value::as_str) != Some("selected") {
                return None;
            }
            let option_id = outcome.get("optionId").and_then(Value::as_str)?;
            choices
                .iter()
                .find(|choice| choice.id == option_id)
                .cloned()
        });
        let (decision, note) = match selected {
            Some(choice) => {
                let allowed = !matches!(choice.decision, ReviewDecision::Denied);
                self.notify_update(
                    &session_id,
                    json!({
                        "sessionUpdate": "tool_call_update",
                        "toolCallId": tool_call_id,
                        "status": if allowed { "completed" } else { "failed" },
                    }),
                )
                .await;
                (choice.decision, choice.note)
            }
            None => (ReviewDecision::Abort, None),
        };
        if answer_approval(&host, thread_id, turn_id, request_id, decision, note).await {
            return;
        }
        // The host kept the request because it could not take that answer. No
        // one is asked a second time, so it is refused rather than left to
        // hold the turn until it times out.
        answer_approval(
            &host,
            thread_id,
            turn_id,
            request_id,
            ReviewDecision::Denied,
            None,
        )
        .await;
    }

    async fn ask_questions(&self, session_id: String, request: UserInputRequestedParams) {
        let Ok(host) = self.host_of(&session_id) else {
            return;
        };
        let questions = request.questions.clone().unwrap_or_else(|| {
            vec![UserInputQuestion {
                id: "answer".to_string(),
                header: None,
                question: request.question.clone(),
                options: Vec::new(),
                multi_select: false,
            }]
        });
        let message = match questions.as_slice() {
            [only] => format!("The agent asks: {}", only.question),
            several => format!("The agent has {} questions.", several.len()),
        };
        let reply = self
            .request_client(
                "elicitation/create",
                json!({
                    "sessionId": session_id,
                    "mode": "form",
                    "_meta": acp_trust::asked_by(acp_trust::Asker::Agent),
                    "message": message,
                    "requestedSchema": question_form(&questions),
                }),
            )
            .await;
        let answers = reply
            .ok()
            .and_then(|reply| form_answers(&questions, &reply));
        let respond = |answer: Option<String>, answers| UserInputResponseParams {
            thread_id: request.thread_id.clone(),
            turn_id: request.turn_id.clone(),
            request_id: request.request_id.clone(),
            answer,
            answers,
        };
        let response = match answers {
            Some(answers) if request.questions.is_none() => respond(
                answers
                    .into_values()
                    .next()
                    .and_then(|answer| answer.answers.into_iter().next()),
                None,
            ),
            answers => respond(None, answers),
        };
        if host.respond_to_user_input(response).await.is_err() {
            // An answer the host refuses leaves the question waiting, and the
            // form is gone, so the agent is told that nothing was answered.
            let _ = host.respond_to_user_input(respond(None, None)).await;
        }
    }
}

async fn answer_approval(
    host: &Arc<dyn DeveloperSessionHost>,
    thread_id: &str,
    turn_id: &str,
    request_id: &str,
    decision: ReviewDecision,
    note: Option<String>,
) -> bool {
    host.respond_to_approval(ApprovalResponseParams {
        thread_id: thread_id.to_string(),
        turn_id: turn_id.to_string(),
        request_id: request_id.to_string(),
        decision,
        note,
        edited_content: None,
    })
    .await
    .is_ok()
}

async fn delete_thread(host: &Arc<dyn DeveloperSessionHost>, thread_id: String) {
    let _ = host
        .delete_thread(ThreadDeleteParams {
            thread_id,
            discard_worktree_archives: false,
        })
        .await;
}

/// Delete a thread that holds nothing, and say whether it is gone. One that
/// another program has since written to is left alone.
async fn discard_empty_thread(host: &Arc<dyn DeveloperSessionHost>, thread_id: String) -> bool {
    let empty = host
        .read_thread(ThreadIdParams {
            thread_id: thread_id.clone(),
        })
        .await
        .is_ok_and(|read| read.messages.is_empty());
    if empty {
        delete_thread(host, thread_id).await;
    }
    empty
}

fn session_folder(params: &Value) -> Result<&str, RpcError> {
    let cwd = params
        .get("cwd")
        .and_then(Value::as_str)
        .ok_or_else(|| RpcError::new(INVALID_PARAMS, "A session needs a cwd"))?;
    if !Path::new(cwd).is_absolute() {
        return Err(RpcError::new(
            INVALID_PARAMS,
            "A session needs an absolute cwd",
        ));
    }
    Ok(cwd)
}

/// Say on stderr which MCP servers the editor sent, since none is started.
fn name_unstarted_servers(params: &Value) {
    let named: Vec<&str> = params
        .get("mcpServers")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|server| server.get("name").and_then(Value::as_str))
        .collect();
    if !named.is_empty() {
        eprintln!(
            "{}: MCP servers sent by the editor were not started ({}); add them with `agi mcp add` to use them here.",
            crate::PRODUCT_NAME,
            named.join(", ")
        );
    }
}

fn turn_failure(error: &RpcError) -> Option<TurnFailure> {
    serde_json::from_value(error.data.clone()?).ok()
}

fn no_session(session_id: &str) -> RpcError {
    RpcError::new(
        RESOURCE_NOT_FOUND,
        format!("No session {session_id} on this connection"),
    )
}

fn known_session_id(params: &Value) -> Result<String, RpcError> {
    params
        .get("sessionId")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| RpcError::new(INVALID_PARAMS, "This request needs a sessionId"))
}

fn poisoned() -> RpcError {
    RpcError::new(INTERNAL_ERROR, "The session state is unavailable")
}

#[derive(Debug, Clone)]
struct PermissionChoice {
    id: String,
    name: String,
    kind: &'static str,
    decision: ReviewDecision,
    note: Option<String>,
}

/// The questions as the flat form `elicitation/create` carries. No field is
/// required, so each question can be skipped by itself.
fn question_form(questions: &[UserInputQuestion]) -> Value {
    let limits = crate::tools::user_questions::question_limits();
    let mut properties = serde_json::Map::new();
    for (index, question) in questions.iter().enumerate() {
        let title = question.header.clone().unwrap_or_else(|| {
            if questions.len() > 1 {
                format!("Question {} of {}", index + 1, questions.len())
            } else {
                "Question".to_string()
            }
        });
        let text = |title: String, description: String| {
            json!({
                "type": "string",
                "title": title,
                "description": description,
                "maxLength": limits.answer_chars,
            })
        };
        let never_a_secret = crate::tools::user_questions::NEVER_A_SECRET;
        if question.options.is_empty() {
            properties.insert(
                question.id.clone(),
                text(title, format!("{}\n{never_a_secret}", question.question)),
            );
            continue;
        }
        let options: Vec<Value> = question
            .options
            .iter()
            .map(|option| {
                let mut shown = json!({ "const": option.label, "title": option.label });
                let about: Vec<&str> = [&option.description, &option.preview]
                    .into_iter()
                    .filter_map(Option::as_deref)
                    .collect();
                if !about.is_empty() {
                    shown["description"] = json!(about.join("\n"));
                }
                shown
            })
            .collect();
        properties.insert(
            question.id.clone(),
            if question.multi_select {
                json!({
                    "type": "array",
                    "title": title,
                    "description": question.question,
                    "items": { "anyOf": options },
                })
            } else {
                json!({
                    "type": "string",
                    "title": title,
                    "description": question.question,
                    "oneOf": options,
                })
            },
        );
        properties.insert(
            format!("{}{OWN_ANSWER_FIELD}", question.id),
            text(
                format!("{title}, in your own words"),
                format!("Optional. Type your own answer here. {never_a_secret}"),
            ),
        );
    }
    json!({ "type": "object", "properties": properties })
}

/// The answers in an accepted form, or `None` when the user declined or closed
/// it. A field left empty is a question that was skipped.
fn form_answers(
    questions: &[UserInputQuestion],
    reply: &Value,
) -> Option<HashMap<String, RequestUserInputAnswer>> {
    if reply.get("action").and_then(Value::as_str) != Some("accept") {
        return None;
    }
    let content = reply.get("content").and_then(Value::as_object)?;
    let text = |value: &Value| {
        value
            .as_str()
            .map(|text| text.trim().to_string())
            .filter(|text| !text.is_empty())
    };
    let mut answers = HashMap::new();
    for question in questions {
        let own = content
            .get(&format!("{}{OWN_ANSWER_FIELD}", question.id))
            .and_then(text);
        let given = match content.get(&question.id) {
            Some(Value::Array(chosen)) if question.multi_select => {
                let mut given: Vec<String> = chosen.iter().filter_map(text).collect();
                given.extend(own);
                given
            }
            Some(chosen) => match own.or_else(|| text(chosen)) {
                Some(answer) => vec![answer],
                None => continue,
            },
            None => match own {
                Some(answer) => vec![answer],
                None => continue,
            },
        };
        answers.insert(
            question.id.clone(),
            RequestUserInputAnswer { answers: given },
        );
    }
    Some(answers)
}

/// A permission request can only be answered by choosing, so a question with
/// nothing to choose from is closed: the agent is then told to ask it in its
/// reply, where the user can type.
fn question_without_options(request: &Value) -> bool {
    request
        .get("question")
        .filter(|question| question.is_object())
        .is_some_and(|question| {
            question
                .get("options")
                .and_then(Value::as_array)
                .is_none_or(Vec::is_empty)
        })
}

fn approval_facts(request: &Value) -> Value {
    [
        "askReason",
        "agentMode",
        "riskLevel",
        "reversible",
        "requiresExplicitDecision",
    ]
    .into_iter()
    .filter_map(|fact| {
        let value = request.get(fact).filter(|value| !value.is_null())?;
        Some((fact.to_string(), value.clone()))
    })
    .collect::<serde_json::Map<_, _>>()
    .into()
}

fn permission_choices(request: &Value) -> Vec<PermissionChoice> {
    let question_options = request
        .get("question")
        .and_then(|question| question.get("options"))
        .and_then(Value::as_array)
        .filter(|options| !options.is_empty());
    if let Some(options) = question_options {
        let mut choices: Vec<PermissionChoice> = options
            .iter()
            .filter_map(Value::as_str)
            .enumerate()
            .map(|(index, option)| PermissionChoice {
                id: format!("answer-{index}"),
                name: option.to_string(),
                kind: "allow_once",
                decision: ReviewDecision::Approved,
                note: Some(option.to_string()),
            })
            .collect();
        choices.push(PermissionChoice {
            id: "skip".to_string(),
            name: "Skip".to_string(),
            kind: "reject_once",
            decision: ReviewDecision::Denied,
            note: None,
        });
        return choices;
    }

    let deny = PermissionChoice {
        id: "deny".to_string(),
        name: "Deny".to_string(),
        kind: "reject_once",
        decision: ReviewDecision::Denied,
        note: None,
    };
    let mut choices = vec![PermissionChoice {
        id: "allow-once".to_string(),
        name: "Allow".to_string(),
        kind: "allow_once",
        decision: ReviewDecision::Approved,
        note: None,
    }];
    // ACP has one kind for every lasting answer, and a client with a single
    // "for this session" button sends the first of them. So the session answer
    // comes first, and a rule that outlives the session is offered only after
    // it, never in its place.
    if request.get("sessionAllowSaved").and_then(Value::as_bool) == Some(false) {
        choices.push(deny);
        return choices;
    }
    choices.push(PermissionChoice {
        id: "allow-session".to_string(),
        name: "Allow for this session".to_string(),
        kind: "allow_always",
        decision: ReviewDecision::ApprovedForSession,
        note: None,
    });
    let amendment = request
        .get("proposedExecpolicyAmendment")
        .filter(|value| !value.is_null())
        .and_then(|value| serde_json::from_value::<ExecPolicyAmendment>(value.clone()).ok());
    if let Some(amendment) = amendment {
        choices.push(PermissionChoice {
            id: "allow-always".to_string(),
            name: format!("Always allow {}", amendment.command().join(" ")),
            kind: "allow_always",
            decision: ReviewDecision::ApprovedExecpolicyAmendment {
                proposed_execpolicy_amendment: amendment,
            },
            note: None,
        });
    } else if request.get("alwaysAllowSaved").and_then(Value::as_bool) == Some(true) {
        choices.push(PermissionChoice {
            id: "allow-always".to_string(),
            name: "Always allow".to_string(),
            kind: "allow_always",
            decision: ReviewDecision::AlwaysAllow,
            note: None,
        });
    }
    choices.push(deny);
    choices
}

fn permission_tool_call(tool_call_id: &str, request: &Value) -> Value {
    let summary = request
        .get("summary")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let detail = request
        .get("detail")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let kind = request
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let text =
        |text: &str| json!({ "type": "content", "content": { "type": "text", "text": text } });
    let changes: Vec<ApprovalFileChange> = request
        .get("fileChanges")
        .and_then(|changes| serde_json::from_value(changes.clone()).ok())
        .unwrap_or_default();
    let mut content = Vec::new();
    if !changes.is_empty() {
        content.extend(changes.iter().map(|change| {
            json!({
                "type": "diff",
                "path": change.path,
                "oldText": change.old_text,
                "newText": change.new_text,
            })
        }));
    } else {
        content.extend(
            [detail]
                .into_iter()
                .chain(request.get("proposedContent").and_then(Value::as_str))
                .filter(|shown| !shown.trim().is_empty())
                .map(text),
        );
    }
    let mut call = json!({
        "toolCallId": tool_call_id,
        "title": if summary.trim().is_empty() { "Approval needed" } else { summary },
        "kind": approval_kind(kind),
        "status": "pending",
        "content": content,
    });
    if !changes.is_empty() {
        call["locations"] = changes
            .iter()
            .map(|change| json!({ "path": change.path }))
            .collect();
    }
    if let Some(command) = request.get("command").and_then(Value::as_str) {
        call["rawInput"] = json!({ "command": command });
    }
    call
}

fn approval_kind(kind: &str) -> &'static str {
    let variant = kind
        .split(|character: char| !character.is_ascii_alphanumeric())
        .next()
        .unwrap_or_default();
    match variant {
        "Exec" | "Git" | "GitPush" => "execute",
        "FileWrite" | "FileEdit" | "Patch" => "edit",
        "Network" => "fetch",
        _ => "other",
    }
}

fn tool_kind(name: &str, category: AgentEventToolCategory) -> &'static str {
    match category {
        AgentEventToolCategory::Shell | AgentEventToolCategory::CodeExecution => "execute",
        AgentEventToolCategory::WebFetch => "fetch",
        AgentEventToolCategory::WebSearch => "search",
        AgentEventToolCategory::Filesystem
            if crate::runtime::tool_catalog::is_file_edit_tool(name) =>
        {
            "edit"
        }
        AgentEventToolCategory::Filesystem => "read",
        _ => "other",
    }
}

fn tool_output_text(output: &Value) -> String {
    match output {
        Value::String(text) => text.clone(),
        Value::Object(fields) => match fields.get("text") {
            Some(Value::String(text)) if fields.len() == 1 => text.clone(),
            _ => output.to_string(),
        },
        other => other.to_string(),
    }
}

fn stop_reason(stop: Option<AgentEventStopReason>) -> &'static str {
    match stop {
        Some(AgentEventStopReason::MaxTokens) => "max_tokens",
        Some(AgentEventStopReason::Refusal) => "refusal",
        Some(AgentEventStopReason::Cancelled) => "cancelled",
        _ => "end_turn",
    }
}

fn plan_entries(plan: &ThreadPlanNotification) -> Option<Vec<Value>> {
    let status = |status: DeveloperStepStatus| match status {
        DeveloperStepStatus::InProgress => "in_progress",
        DeveloperStepStatus::Done
        | DeveloperStepStatus::Skipped
        | DeveloperStepStatus::Superseded => "completed",
        DeveloperStepStatus::Pending | DeveloperStepStatus::Blocked => "pending",
    };
    if let Some(todos) = &plan.todos {
        return Some(
            todos
                .iter()
                .map(|todo| {
                    let priority = match todo.priority.as_str() {
                        "high" | "low" => todo.priority.as_str(),
                        _ => "medium",
                    };
                    json!({ "content": todo.content, "priority": priority, "status": status(todo.status) })
                })
                .collect(),
        );
    }
    plan.plan.as_ref().map(|steps| {
        steps
            .iter()
            .map(|step| {
                json!({ "content": step.description, "priority": "medium", "status": status(step.status) })
            })
            .collect()
    })
}

fn prompt_text(prompt: Option<&Value>) -> Result<String, RpcError> {
    let blocks = prompt
        .and_then(Value::as_array)
        .ok_or_else(|| RpcError::new(INVALID_PARAMS, "session/prompt needs a prompt array"))?;
    let mut parts = Vec::new();
    for block in blocks {
        match block.get("type").and_then(Value::as_str) {
            Some("text") => {
                if let Some(text) = block.get("text").and_then(Value::as_str) {
                    parts.push(text.to_string());
                }
            }
            Some("resource_link") => {
                let uri = block.get("uri").and_then(Value::as_str).unwrap_or_default();
                let name = block.get("name").and_then(Value::as_str).unwrap_or(uri);
                parts.push(format!("[{name}]({uri})"));
            }
            Some("resource") => {
                let resource = block.get("resource").cloned().unwrap_or(Value::Null);
                let uri = resource
                    .get("uri")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let Some(text) = resource.get("text").and_then(Value::as_str) else {
                    return Err(RpcError::new(
                        INVALID_PARAMS,
                        format!("Only text resources can be attached; {uri} is binary"),
                    ));
                };
                parts.push(format!("<context uri=\"{uri}\">\n{text}\n</context>"));
            }
            Some(other) => {
                return Err(RpcError::new(
                    INVALID_PARAMS,
                    format!("This agent does not accept {other} content in a prompt"),
                ));
            }
            None => {
                return Err(RpcError::new(
                    INVALID_PARAMS,
                    "Every prompt block needs a type",
                ));
            }
        }
    }
    let text = parts.join("\n\n");
    if text.trim().is_empty() {
        return Err(RpcError::new(INVALID_PARAMS, "The prompt is empty"));
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use agiworkforce_protocol::developer_session::{
        AccountStatusResponse, DeveloperAgentMode, DeveloperSessionSource, HostModelSummary,
        LocalModelListResponse, LocalModelProvider, ThreadDeleteResponse, ThreadForkParams,
        ThreadListParams, ThreadListResponse, ThreadReadResponse, TurnSteerParams, TurnSummary,
    };
    use async_trait::async_trait;
    use tokio::io::{DuplexStream, Lines};
    use tokio::sync::Mutex;

    #[derive(Clone, Copy)]
    enum Script {
        Answer,
        RunOutOfSteps,
        AskApproval,
        AskQuestions,
        Stall,
        Fail,
        HeldStart,
        FailAfterFlood { failure_retained: bool },
    }

    const LAG_TEST_CAPACITY: usize = 4;

    struct FakeFolder {
        trusted: AtomicBool,
        grants_allowed: bool,
        grants: AtomicU64,
        reopened: Arc<FakeHost>,
    }

    impl FakeFolder {
        fn trusted() -> Arc<Self> {
            Self::new(true, true)
        }

        fn new(trusted: bool, grants_allowed: bool) -> Arc<Self> {
            Arc::new(Self {
                trusted: AtomicBool::new(trusted),
                grants_allowed,
                grants: AtomicU64::new(0),
                reopened: FakeHost::build(Script::Stall, Vec::new(), "trusted"),
            })
        }
    }

    #[async_trait]
    impl FolderTrust for FakeFolder {
        fn folder(&self) -> String {
            WORKSPACE.to_string()
        }

        fn is_trusted(&self) -> bool {
            self.trusted.load(Ordering::SeqCst)
        }

        fn grants_allowed(&self) -> bool {
            self.grants_allowed
        }

        async fn grant(&self) -> Result<()> {
            self.grants.fetch_add(1, Ordering::SeqCst);
            self.trusted.store(true, Ordering::SeqCst);
            Ok(())
        }

        async fn reopen(&self) -> Result<Arc<dyn DeveloperSessionHost>> {
            Ok(self.reopened.clone())
        }
    }

    struct FakeHost {
        script: Script,
        thread_prefix: &'static str,
        /// A new thread is refused with this, as a host with no route does.
        refuses: StdMutex<Option<TurnFailure>>,
        next_id: StdMutex<Option<String>>,
        running: StdMutex<Option<String>>,
        /// The conversation a client may resume.
        kept: StdMutex<Option<ThreadSummary>>,
        models: Vec<HostModelSummary>,
        deleted: Mutex<Vec<String>>,
        notifications: broadcast::Sender<AppServerNotification>,
        starts: Mutex<Vec<(ThreadStartParams, AppServerClientInfo)>>,
        turns: Mutex<Vec<(TurnStartParams, TurnClient)>>,
        approvals: Mutex<Vec<ApprovalResponseParams>>,
        answers: Mutex<Vec<UserInputResponseParams>>,
        interrupts: Mutex<Vec<TurnInterruptParams>>,
        shutdowns: Mutex<u32>,
        accept_turn: tokio::sync::Notify,
        return_turn: tokio::sync::Notify,
    }

    impl FakeHost {
        fn new(script: Script) -> Arc<Self> {
            Self::with_models(script, Vec::new())
        }

        fn with_models(script: Script, models: Vec<HostModelSummary>) -> Arc<Self> {
            Self::build(script, models, "thread")
        }

        fn build(
            script: Script,
            models: Vec<HostModelSummary>,
            thread_prefix: &'static str,
        ) -> Arc<Self> {
            let capacity = match script {
                Script::FailAfterFlood { .. } => LAG_TEST_CAPACITY,
                _ => 64,
            };
            let (notifications, _) = broadcast::channel(capacity);
            Arc::new(Self {
                script,
                thread_prefix,
                refuses: StdMutex::new(None),
                next_id: StdMutex::new(None),
                running: StdMutex::new(None),
                kept: StdMutex::new(None),
                models,
                deleted: Mutex::new(Vec::new()),
                notifications,
                starts: Mutex::new(Vec::new()),
                turns: Mutex::new(Vec::new()),
                approvals: Mutex::new(Vec::new()),
                answers: Mutex::new(Vec::new()),
                interrupts: Mutex::new(Vec::new()),
                shutdowns: Mutex::new(0),
                accept_turn: tokio::sync::Notify::new(),
                return_turn: tokio::sync::Notify::new(),
            })
        }

        fn flood(&self) {
            for index in 0..=LAG_TEST_CAPACITY {
                self.emit(
                    "turn/output_delta",
                    json!({ "threadId": "thread-1", "turnId": "turn-1", "delta": "x", "index": index }),
                );
            }
        }

        fn provider_unavailable(&self) {
            self.end_turn(
                "turn/failed",
                "failed",
                Some(json!({
                    "code": "provider_unavailable",
                    "message": "The provider is unavailable.",
                    "retryable": true,
                    "action": "retry",
                })),
            );
        }

        /// `thread-1` in a script means the thread the last turn ran in.
        fn emit(&self, method: &str, mut params: Value) {
            if let Some(current) = self.running.lock().expect("running").clone() {
                for key in ["threadId", "sessionId"] {
                    if params[key] == "thread-1" {
                        params[key] = json!(current);
                    }
                }
            }
            let _ = self
                .notifications
                .send(AppServerNotification::new(method, params).expect("notification"));
        }

        fn agent_event(&self, event: Value) {
            self.emit(
                "turn/agent_event",
                json!({
                    "schemaVersion": agiworkforce_protocol::agent_events::AGENT_EVENT_SCHEMA_VERSION,
                    "sessionId": "thread-1",
                    "turnId": "turn-1",
                    "sequence": 0,
                    "emittedAtMs": 0,
                    "event": event,
                }),
            );
        }

        fn end_turn(&self, method: &str, status: &str, failure: Option<Value>) {
            self.emit(
                method,
                json!({
                    "threadId": "thread-1",
                    "turnId": "turn-1",
                    "status": status,
                    "response": "",
                    "inputTokens": 0,
                    "outputTokens": 0,
                    "error": failure.as_ref().map(|failure| failure["message"].clone()),
                    "failure": failure,
                }),
            );
        }
    }

    #[cfg(windows)]
    const WORKSPACE: &str = r"C:\workspace";
    #[cfg(not(windows))]
    const WORKSPACE: &str = "/workspace";

    fn thread() -> ThreadSummary {
        ThreadSummary {
            id: "thread-1".to_string(),
            title: "Editor session".to_string(),
            model: None,
            cwd: Some(WORKSPACE.to_string()),
            provider: Some("ollama".to_string()),
            trust_mode: DeveloperSessionTrustMode::Local,
            git_branch: None,
            worktree_root: None,
            client: None,
            repository: None,
            writer: None,
            created_at: "2026-10-22T00:00:00Z".to_string(),
            updated_at: "2026-10-22T00:00:00Z".to_string(),
            created_by: DeveloperSessionSource::Cli,
            status: ThreadStatus::Idle,
            pinned: None,
            location: None,
            account_standing: None,
        }
    }

    fn unused() -> DeveloperSessionHostError {
        DeveloperSessionHostError::internal("not used by the ACP adapter")
    }

    #[async_trait]
    impl DeveloperSessionHost for FakeHost {
        async fn start_thread(
            &self,
            params: ThreadStartParams,
            client: AppServerClientInfo,
        ) -> Result<ThreadSummary, DeveloperSessionHostError> {
            if let Some(failure) = self.refuses.lock().expect("refusal").clone() {
                return Err(DeveloperSessionHostError::turn_refused(failure));
            }
            let named = params
                .model
                .as_deref()
                .and_then(|model| self.models.iter().find(|listed| listed.id == model));
            let mut starts = self.starts.lock().await;
            let mut started = thread();
            started.id = match self.next_id.lock().expect("id").take() {
                Some(id) => id,
                None => format!("{}-{}", self.thread_prefix, starts.len() + 1),
            };
            if let Some(named) = named {
                started.model = Some(named.id.clone());
                started.provider = Some(named.provider.clone());
                started.trust_mode = named.trust_mode;
            }
            starts.push((params, client));
            Ok(started)
        }

        async fn start_thread_as(
            &self,
            thread_id: &str,
            params: ThreadStartParams,
            client: AppServerClientInfo,
        ) -> Result<ThreadSummary, DeveloperSessionHostError> {
            *self.next_id.lock().expect("id") = Some(thread_id.to_string());
            self.start_thread(params, client).await
        }

        async fn delete_thread(
            &self,
            params: ThreadDeleteParams,
        ) -> Result<ThreadDeleteResponse, DeveloperSessionHostError> {
            self.deleted.lock().await.push(params.thread_id);
            Ok(ThreadDeleteResponse {
                acknowledged: true,
                kept_worktree_archives: Vec::new(),
                removed_worktree_archives: Vec::new(),
                released_worktrees: Vec::new(),
            })
        }

        async fn list_threads(
            &self,
            _params: ThreadListParams,
        ) -> Result<ThreadListResponse, DeveloperSessionHostError> {
            Err(unused())
        }

        async fn list_local_models(
            &self,
            _params: ModelListParams,
            _trust: DeveloperConnectionTrust,
        ) -> Result<LocalModelListResponse, DeveloperSessionHostError> {
            Ok(LocalModelListResponse {
                models: Vec::new(),
                host_models: self.models.clone(),
                local_servers: Vec::new(),
            })
        }

        async fn account_status(
            &self,
            _params: AccountStatusParams,
        ) -> Result<AccountStatusResponse, DeveloperSessionHostError> {
            Ok(serde_json::from_value(
                json!({ "signedIn": false, "cached": false, "source": "cli" }),
            )
            .expect("a signed-out account"))
        }

        async fn resume_thread(
            &self,
            params: ThreadIdParams,
        ) -> Result<ThreadSummary, DeveloperSessionHostError> {
            self.kept
                .lock()
                .expect("kept")
                .clone()
                .filter(|kept| kept.id.starts_with(&params.thread_id))
                .ok_or_else(|| DeveloperSessionHostError::not_found("no such thread"))
        }

        async fn read_thread(
            &self,
            _params: ThreadIdParams,
        ) -> Result<ThreadReadResponse, DeveloperSessionHostError> {
            Ok(ThreadReadResponse {
                child_tasks: None,
                thread: thread(),
                messages: Vec::new(),
                transcript_truncated: false,
                approvals: Vec::new(),
                file_changes: Vec::new(),
                plan: Vec::new(),
                todos: Vec::new(),
            })
        }

        async fn fork_thread(
            &self,
            _params: ThreadForkParams,
            _client: AppServerClientInfo,
        ) -> Result<ThreadSummary, DeveloperSessionHostError> {
            Err(unused())
        }

        async fn archive_thread(
            &self,
            _params: ThreadIdParams,
        ) -> Result<(), DeveloperSessionHostError> {
            Err(unused())
        }

        async fn start_turn(
            &self,
            params: TurnStartParams,
        ) -> Result<TurnSummary, DeveloperSessionHostError> {
            self.start_turn_for(params, TurnClient::default()).await
        }

        async fn start_turn_for(
            &self,
            params: TurnStartParams,
            client: TurnClient,
        ) -> Result<TurnSummary, DeveloperSessionHostError> {
            *self.running.lock().expect("running") = Some(params.thread_id.clone());
            self.turns.lock().await.push((params, client));
            if matches!(self.script, Script::HeldStart) {
                self.accept_turn.notified().await;
            }
            self.emit(
                "turn/started",
                json!({ "threadId": "thread-1", "turnId": "turn-1" }),
            );
            match self.script {
                Script::HeldStart => self.return_turn.notified().await,
                Script::FailAfterFlood { failure_retained } => {
                    if failure_retained {
                        self.flood();
                        self.provider_unavailable();
                    } else {
                        self.provider_unavailable();
                        self.flood();
                    }
                }
                Script::Answer => {
                    self.emit(
                        "turn/output_delta",
                        json!({ "threadId": "thread-1", "turnId": "turn-1", "delta": "Hello", "index": 0 }),
                    );
                    self.agent_event(json!({
                        "type": "tool-execution-start",
                        "toolCallId": "call-1",
                        "name": "read_file",
                        "category": "filesystem",
                        "summary": "Read src/main.rs",
                        "input": { "path": "src/main.rs" },
                    }));
                    self.agent_event(json!({
                        "type": "tool-execution-end",
                        "toolCallId": "call-1",
                        "name": "read_file",
                        "output": { "text": "fn main() {}" },
                        "isError": false,
                    }));
                    self.agent_event(json!({ "type": "stop", "reason": "max-tokens" }));
                    self.end_turn("turn/completed", "completed", None);
                }
                Script::RunOutOfSteps => {
                    let cause = IncompleteTurnCause::StepLimitReached;
                    self.agent_event(json!({
                        "type": "error",
                        "message": cause.notice(),
                        "code": cause.kind(),
                    }));
                    self.agent_event(json!({ "type": "stop", "reason": "end-turn" }));
                    self.end_turn("turn/completed", "completed", None);
                }
                Script::AskApproval => {
                    self.emit(
                        "approval/requested",
                        json!({
                            "threadId": "thread-1",
                            "turnId": "turn-1",
                            "requestId": "approval-1",
                            "kind": "Exec { command: \"git status\" }",
                            "summary": "Run git status",
                            "detail": "git status",
                            "alwaysAllowSaved": false,
                            "proposedExecpolicyAmendment": ["git", "status"],
                            "question": null,
                        }),
                    );
                }
                Script::AskQuestions => {
                    self.emit(
                        "userInput/requested",
                        json!({
                            "threadId": "thread-1",
                            "turnId": "turn-1",
                            "requestId": "question-1",
                            "question": "Everything as text",
                            "questions": asked_questions(),
                        }),
                    );
                }
                Script::Stall => {}
                Script::Fail => self.provider_unavailable(),
            }
            Ok(TurnSummary {
                id: "turn-1".to_string(),
                thread_id: "thread-1".to_string(),
                status: TurnStatus::Running,
            })
        }

        async fn steer_turn(
            &self,
            _params: TurnSteerParams,
        ) -> Result<TurnSummary, DeveloperSessionHostError> {
            Err(unused())
        }

        async fn interrupt_turn(
            &self,
            params: TurnInterruptParams,
        ) -> Result<(), DeveloperSessionHostError> {
            self.interrupts.lock().await.push(params);
            self.emit(
                "turn/interrupted",
                json!({ "threadId": "thread-1", "turnId": "turn-1", "status": "interrupted" }),
            );
            Ok(())
        }

        async fn respond_to_approval(
            &self,
            params: ApprovalResponseParams,
        ) -> Result<(), DeveloperSessionHostError> {
            let abort = params.decision == ReviewDecision::Abort;
            self.approvals.lock().await.push(params);
            if !abort {
                self.end_turn("turn/completed", "completed", None);
            }
            Ok(())
        }

        async fn respond_to_user_input(
            &self,
            params: UserInputResponseParams,
        ) -> Result<(), DeveloperSessionHostError> {
            self.answers.lock().await.push(params);
            self.end_turn("turn/completed", "completed", None);
            Ok(())
        }

        async fn shutdown(&self) -> Result<(), DeveloperSessionHostError> {
            *self.shutdowns.lock().await += 1;
            Ok(())
        }

        fn subscribe(&self) -> broadcast::Receiver<AppServerNotification> {
            self.notifications.subscribe()
        }
    }

    struct Client {
        input: DuplexStream,
        output: Lines<BufReader<DuplexStream>>,
        server: tokio::task::JoinHandle<Result<()>>,
    }

    impl Client {
        fn start(host: Arc<FakeHost>) -> Self {
            Self::start_in(host, FakeFolder::trusted())
        }

        fn start_in(host: Arc<FakeHost>, folder: Arc<FakeFolder>) -> Self {
            let (input, server_input) = tokio::io::duplex(1 << 16);
            let (server_output, output) = tokio::io::duplex(1 << 16);
            let server = tokio::spawn(serve_acp(
                server_input,
                server_output,
                host,
                false,
                folder,
                std::future::pending(),
            ));
            Self {
                input,
                output: BufReader::new(output).lines(),
                server,
            }
        }

        async fn send(&mut self, message: Value) {
            let mut line = serde_json::to_vec(&message).expect("json");
            line.push(b'\n');
            self.input.write_all(&line).await.expect("write");
        }

        async fn next(&mut self) -> Value {
            let line =
                tokio::time::timeout(std::time::Duration::from_secs(5), self.output.next_line())
                    .await
                    .expect("the agent answered in time")
                    .expect("read")
                    .expect("the agent kept the connection open");
            serde_json::from_str(&line).expect("one JSON value per line")
        }

        async fn response(&mut self, id: u64, seen: &mut Vec<Value>) -> Value {
            loop {
                let message = self.next().await;
                if message.get("id") == Some(&json!(id)) && message.get("method").is_none() {
                    return message;
                }
                seen.push(message);
            }
        }

        async fn open_session(&mut self) -> String {
            self.open_session_with(
                json!({ "fs": { "readTextFile": true, "writeTextFile": true }, "terminal": true }),
            )
            .await
        }

        async fn open_session_with(&mut self, capabilities: Value) -> String {
            self.send(json!({
                "jsonrpc": "2.0", "id": 0, "method": "initialize",
                "params": {
                    "protocolVersion": 1,
                    "clientCapabilities": capabilities,
                    "clientInfo": { "name": "zed", "title": "Zed", "version": "1.0.0" },
                },
            }))
            .await;
            self.response(0, &mut Vec::new()).await;
            self.send(json!({
                "jsonrpc": "2.0", "id": 1, "method": "session/new",
                "params": { "cwd": WORKSPACE, "mcpServers": [] },
            }))
            .await;
            let created = self.response(1, &mut Vec::new()).await;
            created["result"]["sessionId"]
                .as_str()
                .expect("session id")
                .to_string()
        }

        async fn prompt(&mut self, session_id: &str) {
            self.send(json!({
                "jsonrpc": "2.0", "id": 2, "method": "session/prompt",
                "params": {
                    "sessionId": session_id,
                    "prompt": [{ "type": "text", "text": "Explain main.rs" }],
                },
            }))
            .await;
        }

        async fn close(self) -> Result<()> {
            drop(self.input);
            self.server.await.expect("server task")
        }
    }

    fn updates(messages: &[Value]) -> Vec<Value> {
        messages
            .iter()
            .filter(|message| message["method"] == "session/update")
            .map(|message| message["params"]["update"].clone())
            .collect()
    }

    #[tokio::test]
    async fn handshake_pins_the_protocol_version_and_maps_a_session_to_a_thread() {
        let host = FakeHost::new(Script::Answer);
        let mut client = Client::start(host.clone());

        client
            .send(json!({
                "jsonrpc": "2.0", "id": 7, "method": "session/new",
                "params": { "cwd": WORKSPACE, "mcpServers": [] },
            }))
            .await;
        let early = client.response(7, &mut Vec::new()).await;
        assert_eq!(early["error"]["code"], INVALID_REQUEST);

        client
            .send(json!({
                "jsonrpc": "2.0", "id": 0, "method": "initialize",
                "params": {
                    "protocolVersion": 3,
                    "clientInfo": { "name": "zed", "title": "Zed", "version": "1.0.0" },
                },
            }))
            .await;
        let initialized = client.response(0, &mut Vec::new()).await;
        let result = &initialized["result"];
        assert_eq!(result["protocolVersion"], json!(ACP_PROTOCOL_VERSION));
        assert_eq!(result["agentCapabilities"]["loadSession"], false);
        assert_eq!(
            result["agentCapabilities"]["promptCapabilities"]["embeddedContext"],
            true
        );
        assert_eq!(
            result["agentCapabilities"]["promptCapabilities"]["image"],
            false
        );
        assert_eq!(result["agentInfo"]["title"], crate::PRODUCT_NAME);
        assert_eq!(result["authMethods"], json!([]));

        client
            .send(json!({
                "jsonrpc": "2.0", "id": 1, "method": "session/new",
                "params": { "cwd": "relative/path", "mcpServers": [] },
            }))
            .await;
        let relative = client.response(1, &mut Vec::new()).await;
        assert_eq!(relative["error"]["code"], INVALID_PARAMS);

        client
            .send(json!({
                "jsonrpc": "2.0", "id": 2, "method": "session/new",
                "params": { "cwd": WORKSPACE, "mcpServers": [] },
            }))
            .await;
        let created = client.response(2, &mut Vec::new()).await;
        assert_eq!(created["result"]["sessionId"], "thread-1");
        let starts = host.starts.lock().await.clone();
        assert_eq!(starts.len(), 1);
        assert_eq!(starts[0].0.cwd.as_deref(), Some(WORKSPACE));
        assert_eq!(starts[0].1.name, "zed");

        client
            .send(json!({ "jsonrpc": "2.0", "id": 3, "method": "session/load", "params": {} }))
            .await;
        let load = client.response(3, &mut Vec::new()).await;
        assert_eq!(load["error"]["code"], METHOD_NOT_FOUND);

        client.close().await.expect("clean shutdown");
        assert_eq!(*host.shutdowns.lock().await, 1);
    }

    #[tokio::test]
    async fn a_turn_out_of_steps_ends_with_the_protocols_own_reason() {
        let mut client = Client::start(FakeHost::new(Script::RunOutOfSteps));
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;
        let finished = client.response(2, &mut Vec::new()).await;
        assert_eq!(finished["result"]["stopReason"], "max_turn_requests");
    }

    #[tokio::test]
    async fn a_prompt_turn_streams_text_and_tool_calls_before_its_stop_reason() {
        let host = FakeHost::new(Script::Answer);
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;

        let mut seen = Vec::new();
        let finished = client.response(2, &mut seen).await;
        assert_eq!(finished["result"]["stopReason"], "max_tokens");

        let updates = updates(&seen);
        assert_eq!(updates[0]["sessionUpdate"], "agent_message_chunk");
        assert_eq!(updates[0]["content"]["text"], "Hello");
        assert_eq!(updates[1]["sessionUpdate"], "tool_call");
        assert_eq!(updates[1]["toolCallId"], "call-1");
        assert_eq!(updates[1]["kind"], "read");
        assert_eq!(updates[1]["status"], "in_progress");
        assert_eq!(updates[2]["sessionUpdate"], "tool_call_update");
        assert_eq!(updates[2]["status"], "completed");
        assert_eq!(updates[2]["content"][0]["content"]["text"], "fn main() {}");

        let turns = host.turns.lock().await.clone();
        assert_eq!(turns.len(), 1);
        assert_eq!(turns[0].0.thread_id, "thread-1");
        assert_eq!(turns[0].0.cwd.as_deref(), Some(WORKSPACE));
        assert!(!turns[0].1.answers_user_input);
        client.close().await.expect("clean shutdown");
    }

    #[tokio::test]
    async fn a_failed_turn_answers_the_prompt_with_the_failure() {
        let host = FakeHost::new(Script::Fail);
        let mut client = Client::start(host);
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;

        let failed = client.response(2, &mut Vec::new()).await;
        assert_eq!(failed["error"]["code"], INTERNAL_ERROR);
        assert_eq!(failed["error"]["message"], "The provider is unavailable.");
        assert_eq!(failed["error"]["data"]["code"], "provider_unavailable");
        client.close().await.expect("clean shutdown");
    }

    #[tokio::test]
    async fn a_permission_request_goes_to_the_editor_and_its_answer_reaches_the_host() {
        let host = FakeHost::new(Script::AskApproval);
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;

        let asked = client.next().await;
        assert_eq!(asked["method"], "session/request_permission");
        assert_eq!(asked["params"]["sessionId"], "thread-1");
        assert_eq!(asked["params"]["toolCall"]["kind"], "execute");
        assert_eq!(asked["params"]["toolCall"]["status"], "pending");
        let options = asked["params"]["options"]
            .as_array()
            .expect("options")
            .clone();
        let kinds: Vec<&str> = options
            .iter()
            .map(|option| option["kind"].as_str().expect("kind"))
            .collect();
        assert_eq!(
            kinds,
            ["allow_once", "allow_always", "allow_always", "reject_once"]
        );
        assert_eq!(options[2]["name"], "Always allow git status");

        client
            .send(json!({
                "jsonrpc": "2.0",
                "id": asked["id"],
                "result": { "outcome": { "outcome": "selected", "optionId": options[2]["optionId"] } },
            }))
            .await;
        let mut seen = Vec::new();
        let finished = client.response(2, &mut seen).await;
        assert_eq!(finished["result"]["stopReason"], "end_turn");
        let resolved = updates(&seen);
        assert_eq!(resolved[0]["toolCallId"], "approval-approval-1");
        assert_eq!(resolved[0]["status"], "completed");

        let approvals = host.approvals.lock().await.clone();
        assert_eq!(approvals.len(), 1);
        assert_eq!(approvals[0].request_id, "approval-1");
        assert_eq!(approvals[0].turn_id, "turn-1");
        assert_eq!(
            approvals[0].decision,
            ReviewDecision::ApprovedExecpolicyAmendment {
                proposed_execpolicy_amendment: ExecPolicyAmendment::new(vec![
                    "git".to_string(),
                    "status".to_string()
                ]),
            }
        );
        client.close().await.expect("clean shutdown");
    }

    #[test]
    fn an_approval_shows_each_changed_file_whole_or_the_text_never_both() {
        let long = "x".repeat(5_000);
        let command = permission_tool_call(
            "a",
            &json!({ "kind": "Exec { command: \"..\" }", "summary": "Run it?", "detail": "why", "command": long }),
        );
        assert_eq!(command["rawInput"]["command"], long);
        assert_eq!(command["kind"], "execute");
        assert_eq!(command["content"][0]["content"]["text"], "why");
        assert!(command.get("locations").is_none());

        let edit = json!({
            "kind": "Patch { files: [] }", "summary": "Apply?", "detail": "text",
            "proposedContent": "text",
            "fileChanges": [
                { "path": "/w/new.rs", "oldText": null, "newText": "a" },
                { "path": "/w/old.rs", "oldText": "b", "newText": "c" },
            ],
        });
        let shown = permission_tool_call("a", &edit);
        assert_eq!(
            shown["content"],
            json!([
                { "type": "diff", "path": "/w/new.rs", "oldText": null, "newText": "a" },
                { "type": "diff", "path": "/w/old.rs", "oldText": "b", "newText": "c" },
            ])
        );
        assert_eq!(
            shown["locations"],
            json!([{ "path": "/w/new.rs" }, { "path": "/w/old.rs" }])
        );
        assert_eq!(shown["kind"], "edit");
        assert!(shown.get("rawInput").is_none());
    }

    #[tokio::test]
    async fn cancel_interrupts_the_turn_and_answers_cancelled() {
        let host = FakeHost::new(Script::AskApproval);
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;

        let asked = client.next().await;
        assert_eq!(asked["method"], "session/request_permission");
        client
            .send(json!({
                "jsonrpc": "2.0", "method": "session/cancel",
                "params": { "sessionId": session_id },
            }))
            .await;
        client
            .send(json!({
                "jsonrpc": "2.0",
                "id": asked["id"],
                "result": { "outcome": { "outcome": "cancelled" } },
            }))
            .await;

        let finished = client.response(2, &mut Vec::new()).await;
        assert_eq!(finished["result"]["stopReason"], "cancelled");
        let interrupts = host.interrupts.lock().await.clone();
        assert_eq!(interrupts.len(), 1);
        assert_eq!(interrupts[0].turn_id, "turn-1");

        tokio::time::timeout(std::time::Duration::from_secs(5), async {
            while host.approvals.lock().await.is_empty() {
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the cancelled permission reached the host");
        assert_eq!(
            host.approvals.lock().await[0].decision,
            ReviewDecision::Abort
        );
        client.close().await.expect("clean shutdown");
    }

    #[tokio::test]
    async fn cancel_before_the_turn_reports_back_still_stops_it() {
        let host = FakeHost::new(Script::Stall);
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;
        client
            .send(json!({
                "jsonrpc": "2.0", "method": "session/cancel",
                "params": { "sessionId": session_id },
            }))
            .await;

        let finished = client.response(2, &mut Vec::new()).await;
        assert_eq!(finished["result"]["stopReason"], "cancelled");
        assert_eq!(host.interrupts.lock().await.len(), 1);
        client.close().await.expect("clean shutdown");
    }

    #[tokio::test]
    async fn cancel_before_the_turn_id_is_sent_once_the_start_event_names_the_turn() {
        let host = FakeHost::new(Script::HeldStart);
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;
        client
            .send(json!({
                "jsonrpc": "2.0", "method": "session/cancel",
                "params": { "sessionId": session_id },
            }))
            .await;
        client
            .send(json!({ "jsonrpc": "2.0", "id": 9, "method": "session/load", "params": {} }))
            .await;
        let mut seen = Vec::new();
        client.response(9, &mut seen).await;

        host.accept_turn.notify_one();
        tokio::time::timeout(std::time::Duration::from_secs(5), async {
            while host.interrupts.lock().await.is_empty() {
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the start event delivered the pending cancel to the host");
        host.return_turn.notify_one();

        let finished = client.response(2, &mut seen).await;
        assert_eq!(finished["result"]["stopReason"], "cancelled");
        let interrupts = host.interrupts.lock().await.clone();
        assert_eq!(interrupts.len(), 1);
        assert_eq!(interrupts[0].turn_id, "turn-1");
        client.close().await.expect("clean shutdown");
    }

    #[tokio::test]
    async fn a_failure_still_queued_after_lag_answers_the_prompt_with_that_failure() {
        let host = FakeHost::new(Script::FailAfterFlood {
            failure_retained: true,
        });
        let mut client = Client::start(host);
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;

        let failed = client.response(2, &mut Vec::new()).await;
        assert_eq!(failed["error"]["code"], INTERNAL_ERROR);
        assert_eq!(failed["error"]["message"], "The provider is unavailable.");
        assert_eq!(failed["error"]["data"]["code"], "provider_unavailable");
        client.close().await.expect("clean shutdown");
    }

    #[tokio::test]
    async fn a_turn_whose_end_was_dropped_under_lag_is_never_reported_as_completed() {
        let host = FakeHost::new(Script::FailAfterFlood {
            failure_retained: false,
        });
        let mut client = Client::start(host);
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;

        let settled = client.response(2, &mut Vec::new()).await;
        assert!(settled.get("result").is_none(), "{settled}");
        assert_eq!(settled["error"]["code"], INTERNAL_ERROR);
        assert!(settled["error"]["message"]
            .as_str()
            .is_some_and(|message| message.contains("unknown")));
        client.close().await.expect("clean shutdown");
    }

    fn asked_questions() -> Vec<UserInputQuestion> {
        serde_json::from_value(json!([
            {
                "id": "q1",
                "header": "Failed deliveries",
                "question": "What should happen after the fifth failed try?",
                "options": [
                    { "label": "Keep it", "description": "You can send it again." },
                    { "label": "Delete it" },
                ],
            },
            {
                "id": "q2",
                "question": "Which cases should the tests cover?",
                "options": [{ "label": "One failure" }, { "label": "Two at once" }],
                "multiSelect": true,
            },
            { "id": "q3", "question": "Anything else?" },
        ]))
        .expect("questions")
    }

    #[tokio::test]
    async fn questions_go_to_an_editor_that_draws_forms_and_come_back_by_question() {
        let host = FakeHost::new(Script::AskQuestions);
        let mut client = Client::start(host.clone());
        client
            .send(json!({
                "jsonrpc": "2.0", "id": 0, "method": "initialize",
                "params": {
                    "protocolVersion": 1,
                    "clientCapabilities": { "elicitation": { "form": {} } },
                },
            }))
            .await;
        client.response(0, &mut Vec::new()).await;
        client
            .send(json!({
                "jsonrpc": "2.0", "id": 1, "method": "session/new",
                "params": { "cwd": WORKSPACE, "mcpServers": [] },
            }))
            .await;
        client.response(1, &mut Vec::new()).await;
        client.prompt("thread-1").await;

        let asked = client.next().await;
        assert_eq!(asked["method"], "elicitation/create");
        assert_eq!(asked["params"]["mode"], "form");
        assert_eq!(asked["params"]["sessionId"], "thread-1");
        let fields = &asked["params"]["requestedSchema"]["properties"];
        assert_eq!(fields["q1"]["title"], "Failed deliveries");
        assert_eq!(
            fields["q1"]["oneOf"][0],
            json!({ "const": "Keep it", "title": "Keep it", "description": "You can send it again." })
        );
        assert_eq!(fields["q1__other"]["type"], "string");
        assert_eq!(fields["q2"]["type"], "array");
        assert_eq!(fields["q2"]["title"], "Question 2 of 3");
        assert_eq!(fields["q2"]["items"]["anyOf"][1]["const"], "Two at once");
        assert_eq!(fields["q3"]["type"], "string");
        assert!(asked["params"]["requestedSchema"].get("required").is_none());

        client
            .send(json!({
                "jsonrpc": "2.0", "id": asked["id"],
                "result": {
                    "action": "accept",
                    "content": {
                        "q1__other": " Move it to a list ",
                        "q2": ["One failure", "Two at once"],
                        "q3": "",
                    },
                },
            }))
            .await;
        client.response(2, &mut Vec::new()).await;

        assert!(host.turns.lock().await[0].1.answers_user_input);
        let answers = host.answers.lock().await.clone();
        assert_eq!(answers.len(), 1);
        assert_eq!(answers[0].request_id, "question-1");
        assert_eq!(answers[0].answer, None);
        let given = answers[0].answers.as_ref().expect("answers by question");
        assert_eq!(given["q1"].answers, ["Move it to a list"]);
        assert_eq!(given["q2"].answers, ["One failure", "Two at once"]);
        assert!(!given.contains_key("q3"), "an empty field was skipped");
        client.close().await.expect("clean shutdown");
    }

    #[test]
    fn a_declined_form_is_no_answer_and_ticks_keep_the_words_beside_them() {
        let questions = asked_questions();
        for refused in [
            json!({ "action": "decline" }),
            json!({ "action": "cancel" }),
            json!({ "action": "accept" }),
            json!("nonsense"),
        ] {
            assert_eq!(form_answers(&questions, &refused), None);
        }
        let answers = form_answers(
            &questions,
            &json!({
                "action": "accept",
                "content": { "q2": ["One failure"], "q2__other": "A slow server" },
            }),
        )
        .expect("accepted");
        assert_eq!(answers["q2"].answers, ["One failure", "A slow server"]);
        assert_eq!(
            crate::tools::user_questions::answers_problem(&questions, &answers),
            None
        );
    }

    #[test]
    fn an_approval_offers_a_lasting_answer_only_after_one_for_the_session() {
        let ids = |request: Value| {
            permission_choices(&request)
                .into_iter()
                .map(|choice| choice.id)
                .collect::<Vec<_>>()
        };
        let proposed = json!({ "proposedExecpolicyAmendment": ["git", "status"] });
        assert_eq!(
            ids(proposed.clone()),
            ["allow-once", "allow-session", "allow-always", "deny"]
        );
        let mut not_kept = proposed;
        not_kept["sessionAllowSaved"] = json!(false);
        assert_eq!(ids(not_kept), ["allow-once", "deny"]);

        assert_eq!(
            approval_facts(&json!({
                "askReason": "permission_mode", "agentMode": "ask", "reversible": null,
                "summary": "Allow this command?",
            })),
            json!({ "askReason": "permission_mode", "agentMode": "ask" })
        );
    }

    #[test]
    fn a_question_with_nothing_to_choose_is_not_shown_as_a_permission() {
        assert!(question_without_options(
            &json!({ "question": { "question": "Why?", "options": [] } })
        ));
        assert!(!question_without_options(
            &json!({ "question": { "question": "Which?", "options": ["main"] } })
        ));
        assert!(!question_without_options(&json!({ "question": null })));
    }

    #[test]
    fn a_question_offers_each_answer_and_a_skip() {
        let choices = permission_choices(&json!({
            "question": { "question": "Which branch?", "options": ["main", "dev"] },
        }));
        let names: Vec<&str> = choices.iter().map(|choice| choice.name.as_str()).collect();
        assert_eq!(names, ["main", "dev", "Skip"]);
        assert_eq!(choices[1].note.as_deref(), Some("dev"));
        assert_eq!(choices[2].decision, ReviewDecision::Denied);
    }

    #[test]
    fn prompt_blocks_become_one_message_and_unsupported_ones_are_refused() {
        let text = prompt_text(Some(&json!([
            { "type": "text", "text": "Review this" },
            { "type": "resource_link", "uri": "file:///workspace/a.rs", "name": "a.rs" },
            { "type": "resource", "resource": { "uri": "file:///workspace/b.rs", "text": "fn b() {}" } },
        ])))
        .expect("text prompt");
        assert_eq!(
            text,
            "Review this\n\n[a.rs](file:///workspace/a.rs)\n\n<context uri=\"file:///workspace/b.rs\">\nfn b() {}\n</context>"
        );

        let image = prompt_text(Some(&json!([
            { "type": "image", "data": "", "mimeType": "image/png" },
        ])))
        .expect_err("images are not advertised");
        assert_eq!(image.code, INVALID_PARAMS);
        let blob = prompt_text(Some(&json!([
            { "type": "resource", "resource": { "uri": "file:///x.bin", "blob": "AA==" } },
        ])))
        .expect_err("binary resources are refused");
        assert_eq!(blob.code, INVALID_PARAMS);
    }

    fn listed(id: &str, provider: &str, trust_mode: DeveloperSessionTrustMode) -> HostModelSummary {
        HostModelSummary {
            id: id.to_string(),
            provider: provider.to_string(),
            reachable: true,
            unreachable: None,
            trust_mode,
        }
    }

    fn set_option(id: u64, session_id: &str, option: &str, value: &str) -> Value {
        json!({
            "jsonrpc": "2.0", "id": id, "method": "session/set_config_option",
            "params": { "sessionId": session_id, "configId": option, "value": value },
        })
    }

    fn current(options: &Value, id: &str) -> Value {
        options
            .as_array()
            .and_then(|options| options.iter().find(|option| option["id"] == id))
            .map(|option| option["currentValue"].clone())
            .unwrap_or_default()
    }

    async fn settle(condition: impl AsyncFn() -> bool) {
        tokio::time::timeout(std::time::Duration::from_secs(5), async {
            while !condition().await {
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("it happened in time");
    }

    #[tokio::test]
    async fn a_model_and_a_mode_chosen_in_a_running_session_apply_to_the_next_turn() {
        let local = DeveloperSessionTrustMode::Local;
        let host = FakeHost::with_models(
            Script::Answer,
            vec![
                listed("first:latest", "ollama", local),
                listed("second:latest", "ollama", local),
            ],
        );
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;

        client.prompt(&session_id).await;
        client.response(2, &mut Vec::new()).await;
        {
            let turns = host.turns.lock().await;
            assert_eq!(turns[0].0.model, None);
            assert_eq!(turns[0].0.agent_mode, Some(DeveloperAgentMode::Ask));
        }

        client
            .send(set_option(3, &session_id, "model", "second:latest"))
            .await;
        let chosen = client.response(3, &mut Vec::new()).await;
        assert_eq!(
            current(&chosen["result"]["configOptions"], "model"),
            "second:latest"
        );
        client
            .send(set_option(4, &session_id, "mode", "auto"))
            .await;
        client.response(4, &mut Vec::new()).await;

        for expected in [Some("second:latest"), None] {
            client.prompt(&session_id).await;
            client.response(2, &mut Vec::new()).await;
            let turns = host.turns.lock().await;
            let (turn, _) = turns.last().expect("a turn");
            assert_eq!(turn.thread_id, "thread-1");
            assert_eq!(turn.model.as_deref(), expected);
            assert_eq!(turn.agent_mode, Some(DeveloperAgentMode::Auto));
        }
        assert_eq!(host.starts.lock().await.len(), 1);
        client.close().await.expect("closed");
        assert!(host.deleted.lock().await.is_empty());
    }

    #[tokio::test]
    async fn a_model_elsewhere_gets_its_own_thread_before_the_first_prompt_and_none_after() {
        let host = FakeHost::with_models(
            Script::Stall,
            vec![
                listed("pulled:latest", "ollama", DeveloperSessionTrustMode::Local),
                listed(
                    "cloud-model",
                    "anthropic",
                    DeveloperSessionTrustMode::Managed,
                ),
            ],
        );
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;

        client
            .send(set_option(3, &session_id, "model", "cloud-model"))
            .await;
        assert!(client.response(3, &mut Vec::new()).await["error"].is_null());
        assert_eq!(host.starts.lock().await.len(), 1);

        client.prompt(&session_id).await;
        settle(async || !host.turns.lock().await.is_empty()).await;
        {
            let starts = host.starts.lock().await;
            assert_eq!(starts[1].0.model.as_deref(), Some("cloud-model"));
            assert_eq!(starts[1].0.provider, None);
            assert_eq!(host.turns.lock().await[0].0.thread_id, session_id);
            assert_eq!(*host.deleted.lock().await, ["thread-1"]);
        }
        host.emit(
            "turn/output_delta",
            json!({ "threadId": session_id, "turnId": "turn-1", "delta": "Hi", "index": 0 }),
        );
        let update = client.next().await;
        assert_eq!(update["params"]["sessionId"], session_id);

        client
            .send(set_option(4, &session_id, "model", "pulled:latest"))
            .await;
        let refused = client.response(4, &mut Vec::new()).await;
        assert_eq!(refused["error"]["code"], INVALID_PARAMS);
        let message = refused["error"]["message"].as_str().expect("message");
        assert!(
            message.contains("Cloud") && message.contains("Local"),
            "{message}"
        );
        assert_eq!(host.starts.lock().await.len(), 2);
    }

    #[tokio::test]
    async fn a_local_model_starts_its_thread_on_the_server_that_runs_it() {
        let host = FakeHost::with_models(
            Script::Stall,
            vec![listed(
                "pulled:latest",
                "lmstudio",
                DeveloperSessionTrustMode::Local,
            )],
        );
        let choice = SessionOptions::new(&host.models, None, Some(&thread()), false)
            .find_model("pulled:latest")
            .cloned()
            .expect("offered");
        assert_eq!(choice.local_provider(), Some(LocalModelProvider::Lmstudio));
    }

    #[tokio::test]
    async fn a_session_never_prompted_leaves_no_thread_and_unknown_choices_are_refused() {
        let host = FakeHost::new(Script::Answer);
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;
        for (id, option, value) in [
            (3, "model", "not-offered"),
            (4, "mode", "bypass"),
            (5, "weather", "sunny"),
        ] {
            client
                .send(set_option(id, &session_id, option, value))
                .await;
            let refused = client.response(id, &mut Vec::new()).await;
            assert_eq!(refused["error"]["code"], INVALID_PARAMS, "{option}");
        }
        client
            .send(json!({
                "jsonrpc": "2.0", "id": 6, "method": "session/set_mode",
                "params": { "sessionId": session_id, "modeId": "plan" },
            }))
            .await;
        let mut seen = Vec::new();
        assert!(client.response(6, &mut seen).await["error"].is_null());
        let update = updates(&seen).pop().expect("the options after the change");
        assert_eq!(current(&update["configOptions"], "mode"), "plan");
        client.close().await.expect("closed");
        assert_eq!(*host.deleted.lock().await, ["thread-1"]);
    }

    fn draws_forms() -> Value {
        json!({ "elicitation": { "form": {} } })
    }

    #[tokio::test]
    async fn trusting_the_folder_moves_the_session_to_a_host_that_loads_it() {
        let host = FakeHost::new(Script::Stall);
        let folder = FakeFolder::new(false, true);
        let mut client = Client::start_in(host.clone(), folder.clone());
        let session_id = client.open_session_with(draws_forms()).await;
        client.prompt(&session_id).await;
        let question = client.next().await;
        assert_eq!(question["method"], "elicitation/create");
        let message = question["params"]["message"].as_str().expect("message");
        assert!(message.starts_with("Trust this folder?"), "{message}");
        assert!(message.contains(WORKSPACE), "{message}");
        assert!(host.turns.lock().await.is_empty());

        client
            .send(json!({
                "jsonrpc": "2.0", "id": question["id"],
                "result": { "action": "accept", "content": { "trust": "trust" } },
            }))
            .await;
        settle(async || !folder.reopened.turns.lock().await.is_empty()).await;
        assert_eq!(folder.grants.load(Ordering::SeqCst), 1);
        let turns = folder.reopened.turns.lock().await.clone();
        assert_eq!(turns[0].0.thread_id, session_id);
        assert_eq!(turns[0].0.disallowed_tools, None);
        assert!(host.turns.lock().await.is_empty());
        assert_eq!(*host.deleted.lock().await, ["thread-1"]);

        folder.reopened.emit(
            "turn/output_delta",
            json!({ "threadId": session_id, "turnId": "turn-1", "delta": "Hi", "index": 0 }),
        );
        assert_eq!(client.next().await["params"]["sessionId"], session_id);
    }

    #[tokio::test]
    async fn a_folder_kept_restricted_runs_no_commands_and_is_not_asked_about_again() {
        let host = FakeHost::new(Script::Answer);
        let folder = FakeFolder::new(false, true);
        let mut client = Client::start_in(host.clone(), folder.clone());
        let session_id = client.open_session_with(draws_forms()).await;
        client.prompt(&session_id).await;
        let question = client.next().await;
        client
            .send(json!({
                "jsonrpc": "2.0", "id": question["id"],
                "result": { "action": "accept", "content": { "trust": "restricted" } },
            }))
            .await;
        client.response(2, &mut Vec::new()).await;
        client.prompt(&session_id).await;
        let mut seen = Vec::new();
        client.response(2, &mut seen).await;
        assert!(seen
            .iter()
            .all(|message| message["method"] != "elicitation/create"));
        let turns = host.turns.lock().await;
        assert_eq!(turns.len(), 2);
        for (turn, _) in turns.iter() {
            let withheld = turn.disallowed_tools.clone().expect("withheld tools");
            assert!(withheld.iter().any(|tool| tool == "run_command"));
        }
        assert_eq!(folder.grants.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn declining_or_stopping_the_trust_question_sends_nothing() {
        for stops in [false, true] {
            let host = FakeHost::new(Script::Answer);
            let folder = FakeFolder::new(false, true);
            let mut client = Client::start_in(host.clone(), folder.clone());
            let session_id = client.open_session_with(draws_forms()).await;
            client.prompt(&session_id).await;
            let question = client.next().await;
            client
                .send(if stops {
                    json!({
                        "jsonrpc": "2.0", "method": "session/cancel",
                        "params": { "sessionId": session_id },
                    })
                } else {
                    json!({
                        "jsonrpc": "2.0", "id": question["id"],
                        "result": { "action": "decline" },
                    })
                })
                .await;
            let ended = client.response(2, &mut Vec::new()).await;
            assert_eq!(ended["result"]["stopReason"], "cancelled");
            assert!(host.turns.lock().await.is_empty());
            assert_eq!(folder.grants.load(Ordering::SeqCst), 0);

            client.prompt(&session_id).await;
            assert_eq!(client.next().await["method"], "elicitation/create");
        }
    }

    #[tokio::test]
    async fn a_client_that_only_approves_permissions_never_grants_trust() {
        let host = FakeHost::new(Script::AskApproval);
        let folder = FakeFolder::new(false, true);
        let mut client = Client::start_in(host.clone(), folder.clone());
        let session_id = client.open_session().await;
        client.prompt(&session_id).await;
        let mut said = String::new();
        loop {
            let message = client.next().await;
            assert_ne!(message["method"], "elicitation/create");
            if message["method"] == "session/request_permission" {
                let options = message["params"]["options"].as_array().expect("options");
                let allow = options
                    .iter()
                    .find(|option| option["kind"] == "allow_always")
                    .unwrap_or(&options[0]);
                client
                    .send(json!({
                        "jsonrpc": "2.0", "id": message["id"],
                        "result": { "outcome": {
                            "outcome": "selected", "optionId": allow["optionId"],
                        } },
                    }))
                    .await;
            }
            if let Some(text) = message["params"]["update"]["content"]["text"].as_str() {
                said.push_str(text);
            }
            if message["id"] == 2 && message.get("method").is_none() {
                break;
            }
        }
        assert!(said.contains("agi init"), "{said}");
        assert_eq!(folder.grants.load(Ordering::SeqCst), 0);
        assert!(!folder.is_trusted());
        assert!(host.turns.lock().await[0].0.disallowed_tools.is_some());
    }

    #[tokio::test]
    async fn a_session_opens_without_any_model_and_its_prompt_names_both_ways_out() {
        let host = FakeHost::new(Script::Answer);
        let refuse = |failure| *host.refuses.lock().expect("refusal") = Some(failure);
        refuse(TurnFailure::new(
            TurnFailureCode::AccountSignedOut,
            "signed out",
        ));
        let mut client = Client::start(host.clone());
        let session_id = client.open_session().await;
        let unavailable = |provider: &str| {
            TurnFailure::new(TurnFailureCode::ProviderUnavailable, "no answer")
                .with_provider(provider.to_string())
        };
        for (failure, code) in [
            (None, "account_signed_out"),
            (Some(unavailable("ollama")), "provider_unavailable"),
        ] {
            if let Some(failure) = failure {
                refuse(failure);
            }
            client.prompt(&session_id).await;
            let refused = client.response(2, &mut Vec::new()).await;
            let message = refused["error"]["message"].as_str().expect("message");
            assert!(message.contains("agi login"), "{message}");
            assert!(message.contains("start a local model"), "{message}");
            assert_eq!(refused["error"]["data"]["code"], code);
            assert_eq!(refused["error"]["data"]["reason"], SIGN_IN_NEEDED);
        }

        refuse(unavailable("openai"));
        client.prompt(&session_id).await;
        let refused = client.response(2, &mut Vec::new()).await;
        assert_eq!(refused["error"]["message"], "no answer");
        assert!(refused["error"]["data"]["reason"].is_null());

        *host.refuses.lock().expect("refusal") = None;
        client.prompt(&session_id).await;
        let answered = client.response(2, &mut Vec::new()).await;
        assert_eq!(answered["result"]["stopReason"], "max_tokens");
    }

    fn resume(id: u64, session_id: &str, cwd: &str) -> Value {
        json!({
            "jsonrpc": "2.0", "id": id, "method": "session/resume",
            "params": { "sessionId": session_id, "cwd": cwd, "mcpServers": [] },
        })
    }

    #[tokio::test]
    async fn a_resumed_session_goes_on_where_it_was_and_nowhere_else() {
        let host = FakeHost::with_models(
            Script::Answer,
            vec![
                listed("pulled:latest", "ollama", DeveloperSessionTrustMode::Local),
                listed(
                    "cloud-model",
                    "anthropic",
                    DeveloperSessionTrustMode::Managed,
                ),
            ],
        );
        *host.kept.lock().expect("kept") = Some(ThreadSummary {
            model: Some("pulled:latest".to_string()),
            ..thread()
        });
        let folder = FakeFolder::new(false, true);
        let mut client = Client::start_in(host.clone(), folder.clone());
        client
            .send(json!({
                "jsonrpc": "2.0", "id": 0, "method": "initialize",
                "params": { "protocolVersion": 1, "clientCapabilities": draws_forms() },
            }))
            .await;
        let initialized = client.response(0, &mut Vec::new()).await;
        assert!(
            initialized["result"]["agentCapabilities"]["sessionCapabilities"]["resume"].is_object()
        );

        for (id, session_id, cwd) in [
            (1, "thread-9", WORKSPACE),
            (2, "thread", WORKSPACE),
            (3, "thread-1", "/somewhere/else"),
        ] {
            client.send(resume(id, session_id, cwd)).await;
            let refused = client.response(id, &mut Vec::new()).await;
            assert!(refused["error"]["code"].is_number(), "request {id}");
        }

        client.send(resume(4, "thread-1", WORKSPACE)).await;
        let mut seen = Vec::new();
        let resumed = client.response(4, &mut seen).await;
        assert!(updates(&seen).is_empty(), "the history is not sent again");
        assert_eq!(
            current(&resumed["result"]["configOptions"], "model"),
            "pulled:latest"
        );
        assert_eq!(resumed["result"]["modes"]["currentModeId"], "ask");

        client
            .send(set_option(5, "thread-1", "model", "cloud-model"))
            .await;
        let refused = client.response(5, &mut Vec::new()).await;
        assert_eq!(refused["error"]["code"], INVALID_PARAMS);

        client.prompt("thread-1").await;
        let mut seen = Vec::new();
        client.response(2, &mut seen).await;
        assert!(seen
            .iter()
            .all(|message| message["method"] != "elicitation/create"));
        {
            let turns = host.turns.lock().await;
            assert_eq!(turns[0].0.thread_id, "thread-1");
            assert_eq!(turns[0].0.model, None);
            assert!(turns[0].0.disallowed_tools.is_some());
        }
        assert!(host.starts.lock().await.is_empty());
        client.close().await.expect("closed");
        assert!(host.deleted.lock().await.is_empty());
    }
}
