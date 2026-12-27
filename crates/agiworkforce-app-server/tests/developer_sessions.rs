use agiworkforce_app_server::{
    DeveloperConnectionTrust, DeveloperSessionHost, DeveloperSessionHostError,
    DeveloperSessionProcessor, TurnClient,
};
use agiworkforce_protocol::agent_events::{
    AgentEventApprovalRiskLevel, AGENT_EVENT_SCHEMA_VERSION,
};
use agiworkforce_protocol::developer_session::{
    method, AccountLoginOutcome, AccountLoginResponse, AccountLoginWaitParams,
    AccountLoginWaitResponse, AccountSource, AccountStatusParams, AccountStatusResponse,
    AccountTokenResponse, AcknowledgedResponse, ActiveTurnSnapshot, AgentCatalogScope,
    AgentListResponse, AgentSummary, AppServerCapabilities, AppServerClientInfo,
    AppServerNotification, AppServerRequest, ApprovalResponseParams, CommandSourceKind,
    ContextInstructionsParams, ContextInstructionsResponse, DeveloperAgentMode,
    DeveloperReasoningEffort, DeveloperSessionHandoff, DeveloperSessionSource,
    DeveloperSessionTrustMode, DeveloperSessionWriter, HandoffAdmission, HandoffEnvironment,
    HandoffLastTurn, HandoffLocalResource, HandoffOrigin, HandoffPosture, HandoffStart,
    HandoffTurnState, HandoffWorkspace, HookConfigScope, HookListResponse, HookSummary,
    InitializeParams, InitializeResponse, InstructionFile, InstructionFileKind,
    LocalModelListResponse, LocalModelProvider, LocalModelSummary, ManagedWorktreeCreateParams,
    McpLoginParams, McpLoginResponse, McpServerConfiguredStatus, McpServerListResponse,
    McpServerScope, McpServerSummary, McpSetEnabledParams, ModelListParams,
    PendingApprovalSnapshot, PluginListResponse, PluginScope, PluginSetEnabledParams,
    PluginSummary, ProtocolVersionUnsupportedData, SettingsReadResponse, SettingsWriteParams,
    SkillCatalogScope, SkillConsentParams, SkillConsentResponse, SkillListResponse,
    SkillSetEnabledParams, SkillSummary, SlashCommandListResponse, SlashCommandResultKind,
    SlashCommandRunParams, SlashCommandRunResponse, SlashCommandSummary, ThreadDeleteParams,
    ThreadDeleteResponse, ThreadForkParams, ThreadHandoffAcceptParams, ThreadHandoffParams,
    ThreadIdParams, ThreadListParams, ThreadListResponse, ThreadReadResponse,
    ThreadReconnectResponse, ThreadSideQuestionParams, ThreadSideQuestionResponse,
    ThreadStartParams, ThreadStartResponse, ThreadStatus, ThreadSummary, ThreadWriterConflictData,
    TurnInterruptParams, TurnStartParams, TurnStartResponse, TurnStatus, TurnSteerParams,
    TurnSummary, WorktreeCreateResponse, DEVELOPER_SESSION_PROTOCOL_VERSION,
    LEGACY_DEVELOPER_SESSION_PROTOCOL_VERSION, MINIMUM_DEVELOPER_SESSION_PROTOCOL_VERSION,
    PROTOCOL_VERSION_UNSUPPORTED_ERROR_CODE, SUPPORTED_DEVELOPER_SESSION_PROTOCOL_VERSIONS,
    THREAD_WRITER_CONFLICT_ERROR_CODE,
};
use async_trait::async_trait;
use futures_util::{SinkExt, StreamExt};
use serde_json::Value;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::{broadcast, oneshot, Mutex};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message;

#[tokio::test]
async fn native_client_negotiates_and_reads_sessions_over_the_real_stdio_transport() {
    use agiworkforce_app_server::{DeveloperSessionClient, DeveloperSessionClientLimits};
    use std::{num::NonZeroUsize, time::Duration};

    let host = Arc::new(FakeHost::new());
    let (client_io, server_io) = tokio::io::duplex(8192);
    let (server_reader, server_writer) = tokio::io::split(server_io);
    let server_host = Arc::clone(&host);
    let server = tokio::spawn(async move {
        agiworkforce_app_server::serve_developer_session_io(
            server_reader,
            server_writer,
            server_host,
            capabilities(),
        )
        .await
        .unwrap();
    });
    let (reader, writer) = tokio::io::split(client_io);
    let mut client = DeveloperSessionClient::new(
        reader,
        writer,
        DeveloperSessionClientLimits {
            max_frame_bytes: NonZeroUsize::new(8192).unwrap(),
            max_queued_notifications: NonZeroUsize::new(16).unwrap(),
            request_timeout: Duration::from_secs(2),
        },
    );
    let handshake = client
        .initialize(AppServerClientInfo {
            name: "native-client-test".to_owned(),
            title: "Native client test".to_owned(),
            version: "0.0.1".to_owned(),
        })
        .await
        .unwrap();
    assert_eq!(
        handshake.protocol_version,
        DEVELOPER_SESSION_PROTOCOL_VERSION
    );
    let (client, mut events) = client
        .into_background(NonZeroUsize::new(16).unwrap())
        .unwrap();
    host.notifications
        .send(
            AppServerNotification::new(
                method::TURN_STARTED,
                agiworkforce_protocol::developer_session::TurnStartedNotification {
                    thread_id: "thread-1".to_owned(),
                    turn_id: "turn-1".to_owned(),
                },
            )
            .unwrap(),
        )
        .unwrap();
    match events.recv().await.unwrap() {
        agiworkforce_app_server::DeveloperSessionClientEvent::Notification(event) => {
            assert_eq!(event.method, method::TURN_STARTED);
            assert_eq!(event.params["turnId"], "turn-1");
        }
        _ => panic!("the real stdio transport disconnected before forwarding the notification"),
    }
    let listed: ThreadListResponse = client
        .request(method::THREAD_LIST, ThreadListParams::default())
        .await
        .unwrap();
    let read: ThreadReadResponse = client
        .request(
            method::THREAD_READ,
            ThreadIdParams {
                thread_id: listed.threads[0].id.clone(),
            },
        )
        .await
        .unwrap();
    assert_eq!(read.thread.id, listed.threads[0].id);
    let _: Value = client
        .request(method::SHUTDOWN, serde_json::json!({}))
        .await
        .unwrap();
    server.await.unwrap();
    assert_eq!(
        host.calls.lock().await.as_slice(),
        &[
            Call::List(ThreadListParams::default()),
            Call::Read(ThreadIdParams {
                thread_id: "thread-1".to_owned()
            }),
            Call::Shutdown,
        ]
    );
}

#[derive(Debug, Clone, PartialEq)]
enum Call {
    Start(ThreadStartParams, AppServerClientInfo),
    List(ThreadListParams),
    Resume(ThreadIdParams),
    Read(ThreadIdParams),
    Fork(ThreadForkParams),
    Archive(ThreadIdParams),
    Delete(ThreadDeleteParams),
    Reconnect(ThreadIdParams),
    ReleaseWriter(ThreadIdParams),
    TakeOverWriter(ThreadIdParams),
    StartTurn(TurnStartParams),
    SteerTurn(TurnSteerParams),
    Interrupt(TurnInterruptParams),
    Approval(ApprovalResponseParams),
    CancelLogin(AccountLoginWaitParams),
    Shutdown,
}

struct FakeHost {
    calls: Mutex<Vec<Call>>,
    turn_clients: Mutex<Vec<TurnClient>>,
    notifications: broadcast::Sender<AppServerNotification>,
    shutdown_gate: Mutex<Option<oneshot::Receiver<()>>>,
    worktree_gate: Mutex<Option<oneshot::Receiver<()>>>,
    side_question_gate: Mutex<Option<oneshot::Receiver<()>>>,
    worktree_panics: std::sync::atomic::AtomicBool,
    managed_worktree_calls: std::sync::atomic::AtomicUsize,
}

impl FakeHost {
    fn new() -> Self {
        let (notifications, _) = broadcast::channel(16);
        Self {
            calls: Mutex::new(Vec::new()),
            turn_clients: Mutex::new(Vec::new()),
            notifications,
            shutdown_gate: Mutex::new(None),
            worktree_gate: Mutex::new(None),
            side_question_gate: Mutex::new(None),
            worktree_panics: std::sync::atomic::AtomicBool::new(false),
            managed_worktree_calls: std::sync::atomic::AtomicUsize::new(0),
        }
    }
}

fn thread(id: &str) -> ThreadSummary {
    ThreadSummary {
        id: id.to_string(),
        title: "Shared developer thread".to_string(),
        model: None,
        cwd: Some("/workspace".to_string()),
        provider: Some("ollama".to_string()),
        trust_mode: DeveloperSessionTrustMode::Local,
        git_branch: None,
        worktree_root: None,
        client: None,
        repository: None,
        writer: None,
        created_at: "2026-07-14T12:00:00Z".to_string(),
        updated_at: "2026-07-14T12:01:00Z".to_string(),
        created_by: DeveloperSessionSource::Vscode,
        status: ThreadStatus::Idle,
        pinned: None,
        location: None,
        account_standing: None,
    }
}

fn turn() -> TurnSummary {
    TurnSummary {
        id: "turn-1".to_string(),
        thread_id: "thread-1".to_string(),
        status: TurnStatus::Running,
    }
}

#[tokio::test]
async fn account_login_cancellation_dispatches_only_the_named_login_for_an_owner() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new_with_trust(
        host.clone(),
        capabilities(),
        DeveloperConnectionTrust::LoopbackOwner,
    );
    processor.process(initialize()).await;
    let result = processor
        .process(request(
            2,
            method::ACCOUNT_LOGIN_CANCEL,
            serde_json::json!({ "loginId": "login-to-cancel" }),
        ))
        .await;
    assert!(result.error.is_none());
    assert_eq!(result.result.unwrap()["acknowledged"], true);
    assert_eq!(
        host.calls.lock().await.as_slice(),
        &[Call::CancelLogin(AccountLoginWaitParams {
            login_id: "login-to-cancel".into()
        })]
    );
}

#[async_trait]
impl DeveloperSessionHost for FakeHost {
    async fn start_thread(
        &self,
        params: ThreadStartParams,
        client: AppServerClientInfo,
    ) -> Result<ThreadSummary, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Start(params, client));
        Ok(thread("thread-1"))
    }

    async fn list_threads(
        &self,
        params: ThreadListParams,
    ) -> Result<ThreadListResponse, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::List(params));
        Ok(ThreadListResponse {
            threads: vec![thread("thread-1")],
            next_cursor: None,
        })
    }

    async fn list_local_models(
        &self,
        params: ModelListParams,
        trust: DeveloperConnectionTrust,
    ) -> Result<LocalModelListResponse, DeveloperSessionHostError> {
        let id = match (trust, params.refresh) {
            (DeveloperConnectionTrust::Untrusted, _) => "cached-for-a-read-only-caller",
            (DeveloperConnectionTrust::LoopbackOwner, true) => "probed-local-model",
            (DeveloperConnectionTrust::LoopbackOwner, false) => "fixture-local-model",
        };
        Ok(LocalModelListResponse {
            models: vec![LocalModelSummary {
                id: id.to_string(),
                provider: LocalModelProvider::Ollama,
            }],
            host_models: Vec::new(),
            local_servers: Vec::new(),
        })
    }

    async fn resume_thread(
        &self,
        params: ThreadIdParams,
    ) -> Result<ThreadSummary, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Resume(params));
        Ok(thread("thread-1"))
    }

    async fn read_thread(
        &self,
        params: ThreadIdParams,
    ) -> Result<ThreadReadResponse, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Read(params));
        Ok(ThreadReadResponse {
            child_tasks: None,
            thread: thread("thread-1"),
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
        params: ThreadForkParams,
        _client: AppServerClientInfo,
    ) -> Result<ThreadSummary, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Fork(params));
        Ok(thread("thread-2"))
    }

    async fn archive_thread(
        &self,
        params: ThreadIdParams,
    ) -> Result<(), DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Archive(params));
        Ok(())
    }

    async fn delete_thread(
        &self,
        params: ThreadDeleteParams,
    ) -> Result<ThreadDeleteResponse, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Delete(params.clone()));
        if params.thread_id == "held-thread" {
            return Err(DeveloperSessionHostError::writer_conflict(
                "AGI CLI (pid 42) is writing this thread",
                ThreadWriterConflictData {
                    thread_id: params.thread_id,
                    writer: DeveloperSessionWriter {
                        holder_id: "other-writer".to_string(),
                        holder_label: "AGI CLI (pid 42)".to_string(),
                        acquired_at: "2026-09-17T00:00:00Z".to_string(),
                        expires_at: "2026-09-17T00:02:00Z".to_string(),
                        held_by_this_host: false,
                        stale: false,
                    },
                },
            ));
        }
        let archive = "refs/agiworkforce/worktree-archive/thread-1/0a1b2c3d".to_string();
        Ok(ThreadDeleteResponse {
            acknowledged: true,
            kept_worktree_archives: if params.discard_worktree_archives {
                Vec::new()
            } else {
                vec![archive.clone()]
            },
            removed_worktree_archives: if params.discard_worktree_archives {
                vec![archive]
            } else {
                Vec::new()
            },
            released_worktrees: vec!["0a1b2c3d".to_string()],
        })
    }

    async fn side_question(
        &self,
        params: ThreadSideQuestionParams,
    ) -> Result<ThreadSideQuestionResponse, DeveloperSessionHostError> {
        if let Some(gate) = self.side_question_gate.lock().await.take() {
            let _ = gate.await;
        }
        Ok(ThreadSideQuestionResponse {
            answer: params.question,
        })
    }

    async fn create_managed_worktree(
        &self,
        _params: ManagedWorktreeCreateParams,
    ) -> Result<WorktreeCreateResponse, DeveloperSessionHostError> {
        self.managed_worktree_calls
            .fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        if let Some(gate) = self.worktree_gate.lock().await.take() {
            let _ = gate.await;
        }
        if self
            .worktree_panics
            .load(std::sync::atomic::Ordering::SeqCst)
        {
            panic!("the fixture's worktree host panicked");
        }
        Err(DeveloperSessionHostError::conflict(
            "the fixture makes no worktree",
        ))
    }

    async fn reconnect_thread(
        &self,
        params: ThreadIdParams,
    ) -> Result<ThreadReconnectResponse, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Reconnect(params));
        Ok(ThreadReconnectResponse {
            thread: thread("thread-1"),
            active_turn: Some(ActiveTurnSnapshot {
                turn_id: "turn-1".to_string(),
                partial_response: "half an answer".to_string(),
                next_delta_index: 2,
                next_event_sequence: 5,
                pending_approvals: vec![PendingApprovalSnapshot {
                    request_id: "approval-1".to_string(),
                    kind: "Exec".to_string(),
                    summary: "Run tests".to_string(),
                    detail: "cargo test".to_string(),
                    risk_level: Some(AgentEventApprovalRiskLevel::Medium),
                    reversible: Some(true),
                    proposed_content: None,
                    command: None,
                    file_changes: None,
                    always_allow_saved: false,
                    requires_explicit_decision: false,
                    proposed_execpolicy_amendment: None,
                    question: None,
                    ask_reason: None,
                    agent_mode: None,
                    session_allow_saved: None,
                }],
                pending_user_inputs: Vec::new(),
            }),
        })
    }

    async fn release_thread_writer(
        &self,
        params: ThreadIdParams,
    ) -> Result<(), DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::ReleaseWriter(params));
        Ok(())
    }

    async fn take_over_thread_writer(
        &self,
        params: ThreadIdParams,
    ) -> Result<ThreadSummary, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::TakeOverWriter(params));
        Ok(thread("thread-1"))
    }

    async fn start_turn(
        &self,
        params: TurnStartParams,
    ) -> Result<TurnSummary, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::StartTurn(params));
        Ok(turn())
    }

    async fn start_turn_for(
        &self,
        params: TurnStartParams,
        client: TurnClient,
    ) -> Result<TurnSummary, DeveloperSessionHostError> {
        self.turn_clients.lock().await.push(client);
        self.start_turn(params).await
    }

    async fn steer_turn(
        &self,
        params: TurnSteerParams,
    ) -> Result<TurnSummary, DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::SteerTurn(params));
        Ok(turn())
    }

    async fn interrupt_turn(
        &self,
        params: TurnInterruptParams,
    ) -> Result<(), DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Interrupt(params));
        Ok(())
    }

    async fn respond_to_approval(
        &self,
        params: ApprovalResponseParams,
    ) -> Result<(), DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Approval(params));
        Ok(())
    }

    async fn account_login_cancel(
        &self,
        params: AccountLoginWaitParams,
    ) -> Result<(), DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::CancelLogin(params));
        Ok(())
    }

    async fn shutdown(&self) -> Result<(), DeveloperSessionHostError> {
        self.calls.lock().await.push(Call::Shutdown);
        if let Some(gate) = self.shutdown_gate.lock().await.take() {
            let _ = gate.await;
        }
        Ok(())
    }

    fn subscribe(&self) -> broadcast::Receiver<AppServerNotification> {
        self.notifications.subscribe()
    }
}

fn request(id: i64, method: &str, params: impl serde::Serialize) -> AppServerRequest {
    AppServerRequest::new(id, method, params).expect("request must serialize")
}

fn initialize() -> AppServerRequest {
    initialize_at(Some(DEVELOPER_SESSION_PROTOCOL_VERSION))
}

fn test_client_info() -> AppServerClientInfo {
    AppServerClientInfo {
        name: "agi_vscode".to_string(),
        title: "AGI for VS Code".to_string(),
        version: "0.3.0".to_string(),
    }
}

fn initialize_at(protocol_version: Option<u32>) -> AppServerRequest {
    request(
        1,
        method::INITIALIZE,
        InitializeParams {
            client_info: test_client_info(),
            experimental_api: false,
            user_input: false,
            editor_context: false,
            protocol_version,
        },
    )
}

fn capabilities() -> AppServerCapabilities {
    AppServerCapabilities {
        threads: true,
        turns: true,
        streaming: true,
        approvals: true,
        tools: true,
        mcp: true,
        checkpoints: false,
        workspace_files: false,
        workspace_file_recovery: false,
        code_drafts: false,
        workspace_file_recovery_browser: false,
        workspace_terminal: false,
        background_commands: false,
        background_command_detach: false,
        worktrees: false,
        models: true,
        account: false,
        account_login_cancel: false,
        cloud_conversation_update: false,
        cloud_drafts: false,
        cloud_projects: false,
        cloud_project_files: false,
        cloud_project_uploads: false,
        cloud_uploads: false,
        cloud_attachment_recovery: false,
        cloud_project_downloads: false,
        cloud_project_file_reindex: false,
        cloud_workspaces: false,
        cloud_models: false,
        cloud_history: false,
        cloud_history_tail: false,
        cloud_turns: false,
        cloud_turn_resume: false,
        cloud_work: false,
        cloud_work_start: false,
        instructions: false,
        skills: false,
        plugins: false,
        hooks: false,
        settings: false,
        settings_instructions: false,
        worktree_apply_review: false,
        commands: false,
        thread_delete: false,
        reconnect: false,
        writer_lease: false,
        thread_unarchive: false,
        thread_pin: false,
        thread_search: false,
        thread_title_search: false,
        fork_at_message: false,
        fork_and_rewind: false,
        prompt_commands: false,
        max_turns: false,
        memory: false,
        plan: false,
        approval_notes: false,
        approval_edits: false,
        mcp_tools: false,
        installs: false,
        saved_permissions: false,
        mcp_inspect: false,
        plugin_updates: false,
        permission_rules: false,
        trust: false,
        turn_tool_filters: false,
        provider_keys: false,
        questions: false,
        plan_decisions: false,
        pull_requests: false,
        fork_through_turn: false,
        thread_compact: false,
        thread_compact_instructions: false,
        bypass_per_turn: false,
        revert_restore: false,
        mcp_approval: false,
        managed_worktrees: true,
        side_question: true,
        thread_rename: true,
        inactive_thread_archive: false,
        require_shell_approval: false,
        reasoning_effort_ladder: false,
        mcp_set_enabled: false,
        editor_context: false,
        agents: false,
        cloud_project_instructions: false,
    }
}

#[tokio::test]
async fn a_turn_carries_what_its_client_said_it_answers() {
    for (declared, editor) in [(false, false), (true, false), (false, true)] {
        let host = Arc::new(FakeHost::new());
        let mut processor = DeveloperSessionProcessor::new(host.clone(), capabilities());
        let mut handshake = serde_json::to_value(initialize()).expect("initialize json");
        if declared {
            handshake["params"]["userInput"] = serde_json::Value::Bool(true);
        }
        if editor {
            handshake["params"]["editorContext"] = serde_json::Value::Bool(true);
        }
        processor
            .process(serde_json::from_value(handshake).expect("initialize request"))
            .await;

        processor
            .process(request(
                2,
                method::TURN_START,
                serde_json::json!({
                    "threadId": "thread-1",
                    "input": [{"type": "text", "text": "fix it"}]
                }),
            ))
            .await;

        assert_eq!(
            *host.turn_clients.lock().await,
            vec![TurnClient {
                answers_user_input: declared,
                answers_editor: editor,
            }]
        );
    }
}

#[tokio::test]
async fn managed_worktree_dispatch_requires_the_advertised_capability() {
    for advertised in [false, true] {
        let host = Arc::new(FakeHost::new());
        let mut offered = capabilities();
        offered.managed_worktrees = advertised;
        let mut processor = DeveloperSessionProcessor::new(host.clone(), offered);
        let handshake = processor.process(initialize()).await;
        let result = handshake.result.expect("initialize response");
        assert_eq!(
            result["capabilities"]["managedWorktrees"]
                .as_bool()
                .unwrap_or(false),
            advertised
        );
        let response = processor
            .process(request(
                2,
                method::MANAGED_WORKTREE_CREATE,
                serde_json::json!({ "start": { "kind": "working_tree" } }),
            ))
            .await;
        let error = response.error.expect("the fixture creates no checkout");
        assert_eq!(error.code, if advertised { -32009 } else { -32010 });
        assert_eq!(
            host.managed_worktree_calls
                .load(std::sync::atomic::Ordering::SeqCst),
            usize::from(advertised)
        );
    }
}

#[tokio::test]
async fn requires_a_valid_one_time_initialize_handshake() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new(host, capabilities());

    let before_initialize = processor
        .process(request(2, method::THREAD_LIST, ThreadListParams::default()))
        .await;
    assert_eq!(before_initialize.error.expect("must fail").code, -32002);

    let initialized = processor.process(initialize()).await;
    let result: InitializeResponse = serde_json::from_value(
        initialized
            .result
            .expect("initialize must return capabilities"),
    )
    .expect("typed initialize response");
    assert_eq!(result.protocol_version, DEVELOPER_SESSION_PROTOCOL_VERSION);
    assert_eq!(result.capabilities, capabilities());

    let repeated = processor.process(initialize()).await;
    assert_eq!(repeated.error.expect("repeat must fail").code, -32003);
}

#[tokio::test]
async fn shutdown_is_runtime_validated_and_acknowledged_only_after_the_host_is_quiet() {
    let host = Arc::new(FakeHost::new());
    let (release_shutdown, shutdown_gate) = oneshot::channel();
    *host.shutdown_gate.lock().await = Some(shutdown_gate);
    let mut processor = DeveloperSessionProcessor::new(host.clone(), capabilities());
    processor.process(initialize()).await;

    let shutdown_task = tokio::spawn(async move {
        processor
            .process(request(2, method::SHUTDOWN, serde_json::json!({})))
            .await
    });
    tokio::time::timeout(std::time::Duration::from_secs(1), async {
        loop {
            if host.calls.lock().await.contains(&Call::Shutdown) {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("shutdown reaches host");
    assert!(
        !shutdown_task.is_finished(),
        "transport acknowledged shutdown before the host released quiescence"
    );

    release_shutdown.send(()).expect("release host shutdown");
    let response = shutdown_task.await.expect("shutdown processor task");
    let acknowledged: AcknowledgedResponse =
        serde_json::from_value(response.result.expect("shutdown response"))
            .expect("typed shutdown acknowledgment");
    assert!(acknowledged.acknowledged);

    let other_host = Arc::new(FakeHost::new());
    let mut other_processor = DeveloperSessionProcessor::new(other_host.clone(), capabilities());
    other_processor.process(initialize()).await;
    let invalid = other_processor
        .process(request(
            3,
            method::SHUTDOWN,
            serde_json::json!({ "unexpected": true }),
        ))
        .await;
    assert_eq!(invalid.error.expect("invalid shutdown params").code, -32602);
    assert!(!other_host.calls.lock().await.contains(&Call::Shutdown));
}

#[tokio::test]
async fn stdio_eof_quiesces_the_host_even_without_an_explicit_shutdown_request() {
    let host = Arc::new(FakeHost::new());
    let (request_writer, request_reader) = tokio::io::duplex(1024);
    let (_response_reader, response_writer) = tokio::io::duplex(1024);
    drop(request_writer);

    agiworkforce_app_server::serve_developer_session_io(
        request_reader,
        response_writer,
        host.clone(),
        capabilities(),
    )
    .await
    .expect("stdio server exits cleanly on EOF");

    assert_eq!(host.calls.lock().await.as_slice(), &[Call::Shutdown]);
}

#[tokio::test]
async fn a_client_that_closes_its_pipe_ends_the_session_cleanly_and_quiesces_the_host() {
    let host = Arc::new(FakeHost::new());
    let (mut request_writer, request_reader) = tokio::io::duplex(1024);
    let (response_reader, response_writer) = tokio::io::duplex(1024);
    drop(response_reader);

    let line = serde_json::to_string(&initialize()).expect("serialize initialize");
    request_writer
        .write_all(format!("{line}\n").as_bytes())
        .await
        .expect("send initialize");

    let served = tokio::time::timeout(
        std::time::Duration::from_secs(5),
        agiworkforce_app_server::serve_developer_session_io(
            request_reader,
            response_writer,
            host.clone(),
            capabilities(),
        ),
    )
    .await
    .expect("a closed pipe must end the session instead of hanging");

    assert!(
        served.is_ok(),
        "a client going away is not a server failure: {served:?}"
    );
    assert_eq!(host.calls.lock().await.as_slice(), &[Call::Shutdown]);
}

#[tokio::test]
async fn session_lifecycle_and_writer_methods_route_to_the_host_with_typed_results() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new(host.clone(), capabilities());
    processor.process(initialize()).await;
    let thread_id = || ThreadIdParams {
        thread_id: "thread-1".to_string(),
    };

    let deleted = processor
        .process(request(2, method::THREAD_DELETE, thread_id()))
        .await;
    let deleted: ThreadDeleteResponse =
        serde_json::from_value(deleted.result.expect("delete result")).expect("typed");
    assert!(deleted.acknowledged);
    assert_eq!(deleted.kept_worktree_archives.len(), 1);
    assert!(deleted.removed_worktree_archives.is_empty());
    let acknowledged: AcknowledgedResponse =
        serde_json::from_value(serde_json::to_value(&deleted).expect("serialize delete result"))
            .expect("an older client still reads the acknowledgement");
    assert!(acknowledged.acknowledged);

    let confirmed = processor
        .process(request(
            7,
            method::THREAD_DELETE,
            ThreadDeleteParams {
                thread_id: "thread-1".to_string(),
                discard_worktree_archives: true,
            },
        ))
        .await;
    let confirmed: ThreadDeleteResponse =
        serde_json::from_value(confirmed.result.expect("delete result")).expect("typed");
    assert!(confirmed.kept_worktree_archives.is_empty());
    assert_eq!(confirmed.removed_worktree_archives.len(), 1);

    let reconnected = processor
        .process(request(3, method::THREAD_RECONNECT, thread_id()))
        .await;
    let reconnected: ThreadReconnectResponse =
        serde_json::from_value(reconnected.result.expect("reconnect result")).expect("typed");
    let active = reconnected.active_turn.expect("active turn snapshot");
    assert_eq!(active.partial_response, "half an answer");
    assert_eq!(active.next_delta_index, 2);
    assert_eq!(active.pending_approvals[0].request_id, "approval-1");

    let released = processor
        .process(request(4, method::THREAD_WRITER_RELEASE, thread_id()))
        .await;
    assert!(released.error.is_none(), "{released:?}");
    let taken = processor
        .process(request(5, method::THREAD_WRITER_TAKEOVER, thread_id()))
        .await;
    let taken: ThreadStartResponse =
        serde_json::from_value(taken.result.expect("takeover result")).expect("typed");
    assert_eq!(taken.thread.id, "thread-1");

    let refused = processor
        .process(request(
            6,
            method::THREAD_DELETE,
            ThreadIdParams {
                thread_id: "held-thread".to_string(),
            },
        ))
        .await;
    let error = refused.error.expect("a held thread refuses deletion");
    assert_eq!(error.code, THREAD_WRITER_CONFLICT_ERROR_CODE);
    let data: ThreadWriterConflictData =
        serde_json::from_value(error.data.expect("conflict names the writer")).expect("typed");
    assert_eq!(data.writer.holder_label, "AGI CLI (pid 42)");

    let delete = |thread_id: &str, discard_worktree_archives: bool| {
        Call::Delete(ThreadDeleteParams {
            thread_id: thread_id.to_string(),
            discard_worktree_archives,
        })
    };
    assert_eq!(
        host.calls.lock().await.as_slice(),
        &[
            delete("thread-1", false),
            delete("thread-1", true),
            Call::Reconnect(thread_id()),
            Call::ReleaseWriter(thread_id()),
            Call::TakeOverWriter(thread_id()),
            delete("held-thread", false),
        ]
    );
}

#[tokio::test]
async fn a_host_without_session_lifecycle_support_answers_unavailable() {
    let host = Arc::new(SurfaceHost::new());
    let mut processor = DeveloperSessionProcessor::new(host, capabilities());
    processor.process(initialize()).await;
    for (id, method) in [
        (2, method::THREAD_DELETE),
        (3, method::THREAD_RECONNECT),
        (4, method::THREAD_WRITER_RELEASE),
        (5, method::THREAD_WRITER_TAKEOVER),
    ] {
        let response = processor
            .process(request(
                id,
                method,
                ThreadIdParams {
                    thread_id: "thread-1".to_string(),
                },
            ))
            .await;
        assert_eq!(
            response.error.expect("unimplemented method must fail").code,
            -32010,
            "{method}"
        );
    }
}

#[tokio::test]
async fn every_websocket_reader_of_a_host_receives_its_live_events() {
    let host = Arc::new(FakeHost::new());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind test listener");
    let addr = listener.local_addr().expect("test listener address");
    let server_host = host.clone();
    let server_task = tokio::spawn(async move {
        agiworkforce_app_server::serve_developer_session_websocket(
            listener,
            agiworkforce_app_server::WebSocketSecurity {
                auth_token: Some("test-secret".to_string()),
                allowed_origins: Vec::new(),
                read_only_token: None,
                allow_public_listen: false,
            },
            server_host,
            capabilities(),
        )
        .await
    });

    let mut readers = Vec::new();
    for _ in 0..3 {
        let mut websocket_request = format!("ws://{addr}/ws")
            .into_client_request()
            .expect("valid websocket request");
        websocket_request.headers_mut().insert(
            "authorization",
            HeaderValue::from_static("Bearer test-secret"),
        );
        let (mut websocket, _) = tokio_tungstenite::connect_async(websocket_request)
            .await
            .expect("authenticated websocket connects");
        websocket
            .send(Message::text(
                serde_json::to_string(&initialize()).expect("serialize initialize"),
            ))
            .await
            .expect("send initialize");
        let initialized = websocket
            .next()
            .await
            .expect("initialize response frame")
            .expect("initialize response succeeds");
        assert!(initialized
            .to_text()
            .expect("text")
            .contains("protocolVersion"));
        readers.push(websocket);
    }
    tokio::time::timeout(std::time::Duration::from_secs(5), async {
        while host.notifications.receiver_count() < readers.len() {
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("every reader subscribes");

    host.notifications
        .send(
            AppServerNotification::new(
                "turn/output_delta",
                serde_json::json!({
                    "threadId": "thread-1",
                    "turnId": "turn-1",
                    "delta": "shared",
                    "index": 0,
                }),
            )
            .expect("delta notification"),
        )
        .expect("readers are subscribed");

    for reader in &mut readers {
        let frame = tokio::time::timeout(std::time::Duration::from_secs(5), reader.next())
            .await
            .expect("every reader receives the event")
            .expect("frame")
            .expect("frame succeeds");
        let notification: AppServerNotification =
            serde_json::from_str(frame.to_text().expect("text")).expect("typed notification");
        assert_eq!(notification.method, "turn/output_delta");
        assert_eq!(notification.params["delta"], "shared");
    }

    for mut reader in readers {
        reader.close(None).await.expect("close websocket");
    }
    server_task.abort();
}

#[tokio::test]
async fn routes_thread_turn_and_control_methods_to_one_host() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new(host.clone(), capabilities());
    processor.process(initialize()).await;

    let start = processor
        .process(request(
            2,
            method::THREAD_START,
            ThreadStartParams {
                model: None,
                provider: None,
                cwd: Some("/workspace".to_string()),
                title: None,
            },
        ))
        .await;
    let started: ThreadStartResponse =
        serde_json::from_value(start.result.expect("thread/start result")).expect("typed result");
    assert_eq!(started.thread.id, "thread-1");

    processor
        .process(request(3, method::THREAD_LIST, ThreadListParams::default()))
        .await;
    processor
        .process(request(
            4,
            method::THREAD_RESUME,
            ThreadIdParams {
                thread_id: "thread-1".to_string(),
            },
        ))
        .await;
    processor
        .process(request(
            40,
            method::THREAD_READ,
            ThreadIdParams {
                thread_id: "thread-1".to_string(),
            },
        ))
        .await;
    processor
        .process(request(
            5,
            method::THREAD_FORK,
            ThreadForkParams {
                thread_id: "thread-1".to_string(),
                title: None,
                through_message_index: None,
                through_turn_id: None,
            },
        ))
        .await;
    processor
        .process(request(
            6,
            method::THREAD_ARCHIVE,
            ThreadIdParams {
                thread_id: "thread-2".to_string(),
            },
        ))
        .await;

    let start_turn = request(
        7,
        method::TURN_START,
        serde_json::json!({
            "threadId": "thread-1",
            "input": [{"type": "text", "text": "fix it"}],
            "agentMode": "plan",
            "reasoningEffort": "high",
            "contextFiles": ["/workspace/src/lib.rs"]
        }),
    );
    let started_turn = processor.process(start_turn).await;
    let turn_result: TurnStartResponse =
        serde_json::from_value(started_turn.result.expect("turn/start result"))
            .expect("typed turn result");
    assert_eq!(turn_result.turn.status, TurnStatus::Running);

    processor
        .process(request(
            8,
            method::TURN_STEER,
            serde_json::json!({"threadId": "thread-1", "input": [{"type": "text", "text": "also test it"}]}),
        ))
        .await;
    processor
        .process(request(
            9,
            method::TURN_INTERRUPT,
            TurnInterruptParams {
                thread_id: "thread-1".to_string(),
                turn_id: "turn-1".to_string(),
            },
        ))
        .await;

    let calls = host.calls.lock().await;
    assert_eq!(calls.len(), 9);
    assert!(matches!(calls[0], Call::Start(_, _)));
    match &calls[0] {
        Call::Start(_, client) => assert_eq!(client.name, "agi_vscode"),
        other => panic!("expected start call, got {other:?}"),
    }
    assert!(matches!(calls[3], Call::Read(_)));
    match &calls[6] {
        Call::StartTurn(params) => {
            let encoded = serde_json::to_value(params).expect("serialize routed controls");
            assert_eq!(encoded["agentMode"], "plan");
            assert_eq!(encoded["reasoningEffort"], "high");
            assert_eq!(
                encoded["contextFiles"],
                serde_json::json!(["/workspace/src/lib.rs"])
            );
        }
        other => panic!("expected turn/start call, got {other:?}"),
    }
    assert!(matches!(calls[7], Call::SteerTurn(_)));
    assert!(matches!(calls[8], Call::Interrupt(_)));
}

#[tokio::test]
async fn returns_typed_invalid_params_host_errors_and_acknowledgements() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new(host.clone(), capabilities());
    processor.process(initialize()).await;

    let malformed = processor
        .process(request(
            2,
            method::THREAD_RESUME,
            serde_json::json!({"wrong": true}),
        ))
        .await;
    assert_eq!(malformed.error.expect("invalid params").code, -32602);

    let archived = processor
        .process(request(
            3,
            method::THREAD_ARCHIVE,
            ThreadIdParams {
                thread_id: "thread-1".to_string(),
            },
        ))
        .await;
    let ack: AcknowledgedResponse =
        serde_json::from_value(archived.result.expect("archive ack")).expect("typed ack");
    assert!(ack.acknowledged);

    let unknown = processor
        .process(request(4, "unknown/method", serde_json::json!({})))
        .await;
    assert_eq!(unknown.error.expect("method not found").code, -32601);

    assert_eq!(
        DeveloperSessionHostError::not_found("missing").code(),
        -32004
    );
}

#[tokio::test]
async fn stdio_transport_interleaves_responses_and_host_notifications_as_json_lines() {
    let host = Arc::new(FakeHost::new());
    let (mut request_writer, request_reader) = tokio::io::duplex(16 * 1024);
    let (response_writer, response_reader) = tokio::io::duplex(16 * 1024);
    let server_host = host.clone();
    let server_task = tokio::spawn(async move {
        agiworkforce_app_server::serve_developer_session_io(
            request_reader,
            response_writer,
            server_host,
            capabilities(),
        )
        .await
    });

    let mut responses = BufReader::new(response_reader).lines();
    request_writer
        .write_all(
            format!(
                "{}\n",
                serde_json::to_string(&initialize()).expect("serialize initialize")
            )
            .as_bytes(),
        )
        .await
        .expect("write initialize");
    let init_line = responses
        .next_line()
        .await
        .expect("read initialize")
        .expect("initialize response line");
    let init_response: agiworkforce_protocol::developer_session::AppServerResponse =
        serde_json::from_str(&init_line).expect("parse initialize response");
    assert!(init_response.error.is_none());

    host.notifications
        .send(
            AppServerNotification::new(
                "turn/output_delta",
                serde_json::json!({"threadId": "thread-1", "turnId": "turn-1", "delta": "hi"}),
            )
            .expect("notification"),
        )
        .expect("subscriber is active");
    let notification_line = responses
        .next_line()
        .await
        .expect("read notification")
        .expect("notification line");
    let notification: AppServerNotification =
        serde_json::from_str(&notification_line).expect("parse notification");
    assert_eq!(notification.method, "turn/output_delta");

    request_writer
        .write_all(
            format!(
                "{}\n",
                serde_json::to_string(&request(99, method::SHUTDOWN, serde_json::json!({})))
                    .expect("serialize shutdown")
            )
            .as_bytes(),
        )
        .await
        .expect("write shutdown");
    let shutdown_line = responses
        .next_line()
        .await
        .expect("read shutdown")
        .expect("shutdown response line");
    let shutdown: agiworkforce_protocol::developer_session::AppServerResponse =
        serde_json::from_str(&shutdown_line).expect("parse shutdown response");
    assert!(shutdown.error.is_none());
    server_task
        .await
        .expect("server task")
        .expect("server exits cleanly");
}

#[tokio::test]
async fn websocket_transport_carries_typed_approval_round_trips() {
    use agiworkforce_protocol::protocol::ReviewDecision;

    let host = Arc::new(FakeHost::new());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind test listener");
    let addr = listener.local_addr().expect("test listener address");
    let server_host = host.clone();
    let server_task = tokio::spawn(async move {
        agiworkforce_app_server::serve_developer_session_websocket(
            listener,
            agiworkforce_app_server::WebSocketSecurity {
                auth_token: Some("test-secret".to_string()),
                allowed_origins: Vec::new(),
                read_only_token: None,
                allow_public_listen: false,
            },
            server_host,
            capabilities(),
        )
        .await
    });

    let mut websocket_request = format!("ws://{addr}/ws")
        .into_client_request()
        .expect("valid websocket request");
    websocket_request.headers_mut().insert(
        "authorization",
        HeaderValue::from_static("Bearer test-secret"),
    );
    let (mut websocket, _) = tokio_tungstenite::connect_async(websocket_request)
        .await
        .expect("authenticated websocket connects");

    websocket
        .send(Message::text(
            serde_json::to_string(&initialize()).expect("serialize initialize"),
        ))
        .await
        .expect("send initialize");
    let initialize_response = websocket
        .next()
        .await
        .expect("initialize response frame")
        .expect("initialize response succeeds");
    let initialize_response: agiworkforce_protocol::developer_session::AppServerResponse =
        serde_json::from_str(initialize_response.to_text().expect("text response"))
            .expect("typed initialize response");
    assert!(initialize_response.error.is_none());

    host.notifications
        .send(
            AppServerNotification::new(
                "approval/requested",
                serde_json::json!({
                    "threadId": "thread-1",
                    "turnId": "turn-1",
                    "requestId": "approval-1",
                    "kind": "Exec",
                    "summary": "Run tests",
                    "detail": "cargo test",
                }),
            )
            .expect("approval notification"),
        )
        .expect("websocket subscriber is active");
    let approval_notification = websocket
        .next()
        .await
        .expect("approval notification frame")
        .expect("approval notification succeeds");
    let approval_notification: AppServerNotification =
        serde_json::from_str(approval_notification.to_text().expect("text notification"))
            .expect("typed approval notification");
    assert_eq!(approval_notification.method, "approval/requested");

    let approval = ApprovalResponseParams {
        thread_id: "thread-1".to_string(),
        turn_id: "turn-1".to_string(),
        request_id: "approval-1".to_string(),
        decision: ReviewDecision::ApprovedForSession,
        note: None,
        edited_content: None,
    };
    websocket
        .send(Message::text(
            serde_json::to_string(&request(2, method::APPROVAL_RESPOND, approval.clone()))
                .expect("serialize approval response"),
        ))
        .await
        .expect("send approval response");
    let approval_response = websocket
        .next()
        .await
        .expect("approval acknowledgement frame")
        .expect("approval acknowledgement succeeds");
    let approval_response: agiworkforce_protocol::developer_session::AppServerResponse =
        serde_json::from_str(approval_response.to_text().expect("text response"))
            .expect("typed approval acknowledgement");
    let acknowledgement: AcknowledgedResponse = serde_json::from_value(
        approval_response
            .result
            .expect("approval acknowledgement result"),
    )
    .expect("typed acknowledgement");
    assert!(acknowledgement.acknowledged);
    assert_eq!(
        host.calls.lock().await.last(),
        Some(&Call::Approval(approval))
    );

    websocket.close(None).await.expect("close websocket");
    server_task.abort();
}

// ---------------------------------------------------------------------------
// v8 surfaces
// ---------------------------------------------------------------------------

struct SurfaceHost {
    notifications: broadcast::Sender<AppServerNotification>,
    login_clients: Mutex<Vec<Option<String>>>,
}

impl SurfaceHost {
    fn new() -> Self {
        let (notifications, _) = broadcast::channel(4);
        Self {
            notifications,
            login_clients: Mutex::new(Vec::new()),
        }
    }
}

#[async_trait]
impl DeveloperSessionHost for SurfaceHost {
    async fn side_question(
        &self,
        params: ThreadSideQuestionParams,
    ) -> Result<ThreadSideQuestionResponse, DeveloperSessionHostError> {
        Ok(ThreadSideQuestionResponse {
            answer: format!("{}: {}", params.thread_id, params.question),
        })
    }

    async fn start_thread(
        &self,
        _params: ThreadStartParams,
        _client: AppServerClientInfo,
    ) -> Result<ThreadSummary, DeveloperSessionHostError> {
        Ok(thread("thread-1"))
    }

    async fn list_threads(
        &self,
        _params: ThreadListParams,
    ) -> Result<ThreadListResponse, DeveloperSessionHostError> {
        Ok(ThreadListResponse {
            threads: Vec::new(),
            next_cursor: None,
        })
    }

    async fn list_local_models(
        &self,
        _params: ModelListParams,
        _trust: DeveloperConnectionTrust,
    ) -> Result<LocalModelListResponse, DeveloperSessionHostError> {
        Ok(LocalModelListResponse {
            models: Vec::new(),
            host_models: Vec::new(),
            local_servers: Vec::new(),
        })
    }

    async fn resume_thread(
        &self,
        _params: ThreadIdParams,
    ) -> Result<ThreadSummary, DeveloperSessionHostError> {
        Ok(thread("thread-1"))
    }

    async fn read_thread(
        &self,
        _params: ThreadIdParams,
    ) -> Result<ThreadReadResponse, DeveloperSessionHostError> {
        Ok(ThreadReadResponse {
            child_tasks: None,
            thread: thread("thread-1"),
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
        Ok(thread("thread-1"))
    }

    async fn archive_thread(
        &self,
        _params: ThreadIdParams,
    ) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }

    async fn start_turn(
        &self,
        _params: TurnStartParams,
    ) -> Result<TurnSummary, DeveloperSessionHostError> {
        Ok(turn())
    }

    async fn steer_turn(
        &self,
        _params: TurnSteerParams,
    ) -> Result<TurnSummary, DeveloperSessionHostError> {
        Ok(turn())
    }

    async fn interrupt_turn(
        &self,
        _params: TurnInterruptParams,
    ) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }

    async fn respond_to_approval(
        &self,
        _params: ApprovalResponseParams,
    ) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }

    async fn account_status(
        &self,
        params: AccountStatusParams,
    ) -> Result<AccountStatusResponse, DeveloperSessionHostError> {
        Ok(AccountStatusResponse {
            signed_in: true,
            email: Some("developer@example.com".to_string()),
            tier: Some("max".to_string()),
            balance_credits: Some(120.5),
            purchased_credits: None,
            cached: !params.refresh,
            source: AccountSource::Cli,
            web_search_key: None,
            web_search_logins: Vec::new(),
        })
    }

    async fn account_login(&self) -> Result<AccountLoginResponse, DeveloperSessionHostError> {
        Ok(AccountLoginResponse {
            login_id: "login-1".to_string(),
            verification_url: "https://agiworkforce.com/auth/device".to_string(),
            user_code: Some("ABCD-EFGH".to_string()),
            expires_at: Some("2026-09-14T12:15:00Z".to_string()),
        })
    }

    async fn account_login_for_client(
        &self,
        client: Option<&AppServerClientInfo>,
    ) -> Result<AccountLoginResponse, DeveloperSessionHostError> {
        self.login_clients
            .lock()
            .await
            .push(client.map(|client| client.name.clone()));
        self.account_login().await
    }

    async fn account_login_wait(
        &self,
        _params: AccountLoginWaitParams,
    ) -> Result<AccountLoginWaitResponse, DeveloperSessionHostError> {
        Ok(AccountLoginWaitResponse {
            outcome: AccountLoginOutcome::Completed,
            message: None,
            account: self.account_status(AccountStatusParams::default()).await?,
        })
    }

    async fn account_logout(&self) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }

    async fn account_token(&self) -> Result<AccountTokenResponse, DeveloperSessionHostError> {
        Ok(AccountTokenResponse {
            token: "fixture-token".to_string(),
            expires_at: Some("2026-09-14T13:00:00Z".to_string()),
        })
    }

    async fn context_instructions(
        &self,
        _params: ContextInstructionsParams,
    ) -> Result<ContextInstructionsResponse, DeveloperSessionHostError> {
        Ok(ContextInstructionsResponse {
            files: vec![InstructionFile {
                path: "/workspace/AGENTS.md".to_string(),
                kind: InstructionFileKind::Agents,
                bytes: 42,
                root: "/workspace".to_string(),
            }],
            project_root: Some("/workspace".to_string()),
            truncated: false,
        })
    }

    async fn list_skills(&self) -> Result<SkillListResponse, DeveloperSessionHostError> {
        Ok(SkillListResponse {
            skills: vec![SkillSummary {
                name: "release-notes".to_string(),
                description: "Draft release notes".to_string(),
                scope: SkillCatalogScope::User,
                path: "/home/dev/.agiworkforce/skills/release-notes/SKILL.md".to_string(),
                enabled: true,
                consented: true,
                required_tools: Vec::new(),
                required_env_vars: Vec::new(),
                missing_tools: Vec::new(),
                missing_env_vars: Vec::new(),
            }],
            project_skills_digest: None,
        })
    }

    async fn set_skill_enabled(
        &self,
        _params: SkillSetEnabledParams,
    ) -> Result<SkillListResponse, DeveloperSessionHostError> {
        self.list_skills().await
    }

    async fn set_skill_consent(
        &self,
        params: SkillConsentParams,
    ) -> Result<SkillConsentResponse, DeveloperSessionHostError> {
        Ok(SkillConsentResponse {
            consented: params.granted,
            path: "/workspace/.agiworkforce/skills/.consent".to_string(),
        })
    }

    async fn list_plugins(&self) -> Result<PluginListResponse, DeveloperSessionHostError> {
        Ok(PluginListResponse {
            plugins: vec![PluginSummary {
                id: "reviewer".to_string(),
                name: "Reviewer".to_string(),
                version: Some("1.2.0".to_string()),
                enabled: true,
                source: PluginScope::User,
                path: "/home/dev/.agiworkforce/plugins/reviewer".to_string(),
                format: Some("agi".to_string()),
                configurable: None,
            }],
            notices: Vec::new(),
        })
    }

    async fn set_plugin_enabled(
        &self,
        _params: PluginSetEnabledParams,
    ) -> Result<PluginListResponse, DeveloperSessionHostError> {
        self.list_plugins().await
    }

    async fn list_mcp_servers(
        &self,
        _trust: DeveloperConnectionTrust,
    ) -> Result<McpServerListResponse, DeveloperSessionHostError> {
        Ok(McpServerListResponse {
            servers: vec![McpServerSummary {
                name: "github".to_string(),
                transport: "http".to_string(),
                scope: McpServerScope::User,
                status: McpServerConfiguredStatus::NeedsAuth,
                policy_refusal: None,
                url: Some("https://api.githubcopilot.com/mcp".to_string()),
                disabled: false,
            }],
        })
    }

    async fn set_mcp_server_enabled(
        &self,
        params: McpSetEnabledParams,
    ) -> Result<McpServerListResponse, DeveloperSessionHostError> {
        Ok(McpServerListResponse {
            servers: vec![McpServerSummary {
                name: params.name,
                transport: "stdio".to_string(),
                scope: McpServerScope::User,
                status: McpServerConfiguredStatus::Configured,
                policy_refusal: None,
                url: None,
                disabled: !params.enabled,
            }],
        })
    }

    async fn login_mcp_server(
        &self,
        params: McpLoginParams,
    ) -> Result<McpLoginResponse, DeveloperSessionHostError> {
        Ok(McpLoginResponse {
            name: params.name,
            status: McpServerConfiguredStatus::Authorized,
        })
    }

    async fn list_hooks(&self) -> Result<HookListResponse, DeveloperSessionHostError> {
        Ok(HookListResponse {
            hooks: vec![HookSummary {
                event: "PreToolUse".to_string(),
                command: "./scripts/audit.sh".to_string(),
                scope: HookConfigScope::User,
                trusted: true,
                source: Some("/home/dev/.agiworkforce/hooks.json".to_string()),
                position: Some(1),
            }],
        })
    }

    async fn list_agents(&self) -> Result<AgentListResponse, DeveloperSessionHostError> {
        Ok(AgentListResponse {
            agents: vec![AgentSummary {
                name: "reviewer".to_string(),
                description: "Reads a change".to_string(),
                scope: AgentCatalogScope::Project,
                path: "/workspace/.agiworkforce/agents/reviewer.md".to_string(),
                tools: Some(vec!["read_file".to_string()]),
                trusted: false,
                overridden: false,
            }],
        })
    }

    async fn read_settings(&self) -> Result<SettingsReadResponse, DeveloperSessionHostError> {
        Ok(SettingsReadResponse {
            default_model: Some("fixture-model".to_string()),
            default_effort: Some(DeveloperReasoningEffort::High),
            permission_mode: Some(DeveloperAgentMode::Ask),
            user_instructions: Some("Be brief".to_string()),
            project_instructions: None,
            user_instructions_path: "/home/dev/.agiworkforce/instructions.md".to_string(),
            project_instructions_path: "/workspace/.agiworkforce/instructions.md".to_string(),
            config_path: "/home/dev/.agiworkforce/config.toml".to_string(),
        })
    }

    async fn write_settings(
        &self,
        _params: SettingsWriteParams,
    ) -> Result<SettingsReadResponse, DeveloperSessionHostError> {
        self.read_settings().await
    }

    async fn list_commands(&self) -> Result<SlashCommandListResponse, DeveloperSessionHostError> {
        Ok(SlashCommandListResponse {
            commands: vec![SlashCommandSummary {
                name: "skills".to_string(),
                description: "List skills".to_string(),
                args_hint: None,
                source: CommandSourceKind::Builtin,
                aliases: Vec::new(),
                runnable: true,
                prompt: false,
            }],
        })
    }

    async fn run_command(
        &self,
        _params: SlashCommandRunParams,
    ) -> Result<SlashCommandRunResponse, DeveloperSessionHostError> {
        Ok(SlashCommandRunResponse {
            kind: SlashCommandResultKind::Skills,
            text: "release-notes".to_string(),
            payload: Some(serde_json::json!({ "skills": [] })),
        })
    }

    async fn shutdown(&self) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }

    fn subscribe(&self) -> broadcast::Receiver<AppServerNotification> {
        self.notifications.subscribe()
    }
}

#[tokio::test]
async fn a_side_question_reaches_the_host_and_answers_without_a_turn() {
    let mut processor = surface_processor().await;
    let answer = result_of(
        processor
            .process(request(
                2,
                method::THREAD_SIDE_QUESTION,
                serde_json::json!({ "threadId": "thread-1", "question": "what did we decide?" }),
            ))
            .await,
    );
    let answer: ThreadSideQuestionResponse = serde_json::from_value(answer).expect("typed");
    assert_eq!(answer.answer, "thread-1: what did we decide?");
}

async fn surface_processor() -> DeveloperSessionProcessor {
    let mut processor =
        DeveloperSessionProcessor::new(Arc::new(SurfaceHost::new()), capabilities());
    processor.process(initialize()).await;
    processor
}

fn result_of(response: agiworkforce_protocol::developer_session::AppServerResponse) -> Value {
    response
        .result
        .unwrap_or_else(|| panic!("method must succeed, got {:?}", response.error))
}

#[tokio::test]
async fn account_login_names_the_client_that_initialized_the_connection() {
    let host = Arc::new(SurfaceHost::new());
    let mut processor = DeveloperSessionProcessor::new(host.clone(), capabilities());
    processor.process(initialize()).await;

    let login = result_of(
        processor
            .process(request(2, method::ACCOUNT_LOGIN, serde_json::json!({})))
            .await,
    );

    assert_eq!(login["userCode"], serde_json::json!("ABCD-EFGH"));
    assert_eq!(
        *host.login_clients.lock().await,
        vec![Some("agi_vscode".to_string())]
    );
}

#[tokio::test]
async fn every_v8_method_dispatches_and_returns_its_typed_shape() {
    let mut processor = surface_processor().await;

    let account = result_of(
        processor
            .process(request(
                2,
                method::ACCOUNT_STATUS,
                serde_json::json!({ "refresh": true }),
            ))
            .await,
    );
    assert_eq!(account["signedIn"], serde_json::json!(true));
    assert_eq!(account["source"], serde_json::json!("cli"));
    assert_eq!(account["cached"], serde_json::json!(false));
    serde_json::from_value::<AccountStatusResponse>(account).expect("typed account status");

    let login = result_of(
        processor
            .process(request(3, method::ACCOUNT_LOGIN, serde_json::json!({})))
            .await,
    );
    assert_eq!(login["userCode"], serde_json::json!("ABCD-EFGH"));
    let login: AccountLoginResponse = serde_json::from_value(login).expect("typed login");

    let waited = result_of(
        processor
            .process(request(
                4,
                method::ACCOUNT_LOGIN_WAIT,
                serde_json::json!({ "loginId": login.login_id }),
            ))
            .await,
    );
    assert_eq!(waited["outcome"], serde_json::json!("completed"));
    serde_json::from_value::<AccountLoginWaitResponse>(waited).expect("typed login wait");

    let token = result_of(
        processor
            .process(request(5, method::ACCOUNT_TOKEN, serde_json::json!({})))
            .await,
    );
    serde_json::from_value::<AccountTokenResponse>(token).expect("typed token");

    let instructions = result_of(
        processor
            .process(request(
                6,
                method::CONTEXT_INSTRUCTIONS,
                serde_json::json!({ "cwd": "/workspace/apps/web" }),
            ))
            .await,
    );
    assert_eq!(
        instructions["files"][0]["kind"],
        serde_json::json!("AGENTS.md")
    );
    serde_json::from_value::<ContextInstructionsResponse>(instructions)
        .expect("typed instructions");

    let skills = result_of(
        processor
            .process(request(7, method::SKILLS_LIST, serde_json::json!({})))
            .await,
    );
    assert_eq!(skills["skills"][0]["scope"], serde_json::json!("user"));
    serde_json::from_value::<SkillListResponse>(skills).expect("typed skills");

    let toggled = result_of(
        processor
            .process(request(
                8,
                method::SKILLS_SET_ENABLED,
                serde_json::json!({ "name": "release-notes", "enabled": false }),
            ))
            .await,
    );
    serde_json::from_value::<SkillListResponse>(toggled).expect("typed skill toggle");

    let consent = result_of(
        processor
            .process(request(
                9,
                method::SKILLS_CONSENT,
                serde_json::json!({ "granted": true }),
            ))
            .await,
    );
    assert_eq!(consent["consented"], serde_json::json!(true));
    serde_json::from_value::<SkillConsentResponse>(consent).expect("typed consent");

    let plugins = result_of(
        processor
            .process(request(10, method::PLUGINS_LIST, serde_json::json!({})))
            .await,
    );
    assert_eq!(plugins["plugins"][0]["source"], serde_json::json!("user"));
    serde_json::from_value::<PluginListResponse>(plugins).expect("typed plugins");

    let plugin_toggled = result_of(
        processor
            .process(request(
                11,
                method::PLUGINS_SET_ENABLED,
                serde_json::json!({ "id": "reviewer", "enabled": false }),
            ))
            .await,
    );
    serde_json::from_value::<PluginListResponse>(plugin_toggled).expect("typed plugin toggle");

    let servers = result_of(
        processor
            .process(request(12, method::MCP_LIST, serde_json::json!({})))
            .await,
    );
    assert_eq!(
        servers["servers"][0]["status"],
        serde_json::json!("needs_auth")
    );
    serde_json::from_value::<McpServerListResponse>(servers).expect("typed mcp list");

    let switched_off = result_of(
        processor
            .process(request(
                120,
                method::MCP_SET_ENABLED,
                serde_json::json!({ "name": "memory", "enabled": false }),
            ))
            .await,
    );
    assert_eq!(
        switched_off["servers"][0]["disabled"],
        serde_json::json!(true)
    );
    serde_json::from_value::<McpServerListResponse>(switched_off).expect("typed mcp toggle");

    let logged_in = result_of(
        processor
            .process(request(
                13,
                method::MCP_LOGIN,
                serde_json::json!({ "name": "github" }),
            ))
            .await,
    );
    assert_eq!(logged_in["status"], serde_json::json!("authorized"));
    serde_json::from_value::<McpLoginResponse>(logged_in).expect("typed mcp login");

    let hooks = result_of(
        processor
            .process(request(14, method::HOOKS_LIST, serde_json::json!({})))
            .await,
    );
    assert_eq!(hooks["hooks"][0]["scope"], serde_json::json!("user"));
    serde_json::from_value::<HookListResponse>(hooks).expect("typed hooks");

    let agents = result_of(
        processor
            .process(request(40, method::AGENTS_LIST, serde_json::json!({})))
            .await,
    );
    assert_eq!(agents["agents"][0]["trusted"], serde_json::json!(false));
    serde_json::from_value::<AgentListResponse>(agents).expect("typed agents");

    let settings = result_of(
        processor
            .process(request(15, method::SETTINGS_READ, serde_json::json!({})))
            .await,
    );
    assert_eq!(settings["permissionMode"], serde_json::json!("ask"));
    serde_json::from_value::<SettingsReadResponse>(settings).expect("typed settings");

    let written = result_of(
        processor
            .process(request(
                16,
                method::SETTINGS_WRITE,
                serde_json::json!({ "defaultEffort": "high" }),
            ))
            .await,
    );
    serde_json::from_value::<SettingsReadResponse>(written).expect("typed settings write");

    let commands = result_of(
        processor
            .process(request(17, method::COMMANDS_LIST, serde_json::json!({})))
            .await,
    );
    assert_eq!(commands["commands"][0]["runnable"], serde_json::json!(true));
    serde_json::from_value::<SlashCommandListResponse>(commands).expect("typed commands");

    let ran = result_of(
        processor
            .process(request(
                18,
                method::COMMANDS_RUN,
                serde_json::json!({ "name": "skills" }),
            ))
            .await,
    );
    assert_eq!(ran["kind"], serde_json::json!("skills"));
    serde_json::from_value::<SlashCommandRunResponse>(ran).expect("typed command run");

    let logged_out = result_of(
        processor
            .process(request(19, method::ACCOUNT_LOGOUT, serde_json::json!({})))
            .await,
    );
    serde_json::from_value::<AcknowledgedResponse>(logged_out).expect("typed logout");
}

#[tokio::test]
async fn a_setup_script_cannot_be_started_from_a_query_token_connection() {
    let mut processor = DeveloperSessionProcessor::new_with_trust(
        Arc::new(SurfaceHost::new()),
        capabilities(),
        DeveloperConnectionTrust::Untrusted,
    );
    processor.process(initialize()).await;

    let refused = processor
        .process(request(
            2,
            method::WORKTREE_SETUP_RUN,
            serde_json::json!({ "worktreeId": "0a1b2c3d", "sha256": "00" }),
        ))
        .await;

    assert_eq!(
        refused.error.expect("setup run must be refused").code,
        -32006
    );
}

#[tokio::test]
async fn worktree_archives_cannot_be_discarded_from_a_query_token_connection() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new_with_trust(
        host.clone(),
        capabilities(),
        DeveloperConnectionTrust::Untrusted,
    );
    processor.process(initialize()).await;

    let refused = processor
        .process(request(
            2,
            method::THREAD_DELETE,
            ThreadDeleteParams {
                thread_id: "thread-1".to_string(),
                discard_worktree_archives: true,
            },
        ))
        .await;
    assert_eq!(
        refused.error.expect("a discard must be refused").code,
        -32006
    );
    assert!(host.calls.lock().await.is_empty());

    let kept = processor
        .process(request(
            3,
            method::THREAD_DELETE,
            ThreadDeleteParams {
                thread_id: "thread-1".to_string(),
                discard_worktree_archives: false,
            },
        ))
        .await;
    assert_eq!(
        kept.error
            .expect("deleting a thread changes state, with or without its archives")
            .code,
        -32006
    );
    assert!(host.calls.lock().await.is_empty());
}

#[tokio::test]
async fn a_bypass_turn_cannot_be_started_from_a_query_token_connection() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new_with_trust(
        host.clone(),
        capabilities(),
        DeveloperConnectionTrust::Untrusted,
    );
    processor.process(initialize()).await;
    let start = |id: i64, agent_mode| {
        request(
            id,
            method::TURN_START,
            TurnStartParams {
                thread_id: "thread-1".to_string(),
                input: Vec::new(),
                model: None,
                routing_task_type: None,
                cwd: None,
                agent_mode,
                require_shell_approval: false,
                unattended: false,
                reasoning_effort: None,
                context_files: None,
                client_turn_id: None,
                max_turns: None,
                routing_profile: None,
                cloud_project_id: None,
                cloud_project_instructions: None,
                allowed_tools: None,
                disallowed_tools: None,
            },
        )
    };

    let refused = processor
        .process(start(
            2,
            Some(agiworkforce_protocol::developer_session::DeveloperAgentMode::Bypass),
        ))
        .await;
    assert_eq!(
        refused
            .error
            .expect("a turn with every approval off must be refused")
            .code,
        -32006
    );
    assert!(host.calls.lock().await.is_empty());

    let asked = processor
        .process(start(
            3,
            Some(agiworkforce_protocol::developer_session::DeveloperAgentMode::Ask),
        ))
        .await;
    assert_eq!(
        asked.error.expect("a turn in any mode changes state").code,
        -32006
    );
    assert!(host.calls.lock().await.is_empty());
}

#[tokio::test]
async fn an_always_allow_rule_cannot_be_saved_from_a_query_token_connection() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new_with_trust(
        host.clone(),
        capabilities(),
        DeveloperConnectionTrust::Untrusted,
    );
    processor.process(initialize()).await;
    let answer = |id: i64, decision| {
        request(
            id,
            method::APPROVAL_RESPOND,
            ApprovalResponseParams {
                thread_id: "thread-1".to_string(),
                turn_id: "turn-1".to_string(),
                request_id: "approval-1".to_string(),
                decision,
                note: None,
                edited_content: None,
            },
        )
    };

    let refused = processor
        .process(answer(
            2,
            agiworkforce_protocol::protocol::ReviewDecision::ApprovedExecpolicyAmendment {
                proposed_execpolicy_amendment: vec!["cargo".to_string(), "test".to_string()].into(),
            },
        ))
        .await;
    assert_eq!(
        refused
            .error
            .expect("a persistent rule must be refused")
            .code,
        -32006
    );
    assert!(host.calls.lock().await.is_empty());

    for (id, decision) in [
        (3, agiworkforce_protocol::protocol::ReviewDecision::Approved),
        (
            4,
            agiworkforce_protocol::protocol::ReviewDecision::ApprovedForSession,
        ),
    ] {
        let refused = processor.process(answer(id, decision)).await;
        assert_eq!(
            refused
                .error
                .expect("nothing says the request is one this connection may allow")
                .code,
            -32006
        );
    }
    assert!(host.calls.lock().await.is_empty());

    for (id, decision) in [
        (5, agiworkforce_protocol::protocol::ReviewDecision::Denied),
        (6, agiworkforce_protocol::protocol::ReviewDecision::Abort),
    ] {
        let denied = processor.process(answer(id, decision)).await;
        assert_eq!(
            denied
                .error
                .expect("answering an approval is not a read, whatever the answer")
                .code,
            -32006
        );
    }
    assert!(host.calls.lock().await.is_empty());
}

/// The table is the rule: a method that is not in it, or that is in it as
/// anything but a read, is refused on a connection that did not prove
/// ownership. A method added to the protocol without a classification fails
/// here instead of arriving open.
#[test]
fn every_protocol_method_is_classified_once() {
    let source = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../agiworkforce-protocol/src/developer_session.rs"),
    )
    .expect("protocol source");
    let module = source
        .split_once("pub mod method {")
        .and_then(|(_, rest)| rest.split_once("\n}\n"))
        .map(|(module, _)| module)
        .expect("the method module");
    let declared: Vec<&str> = module
        .lines()
        .filter_map(|line| line.trim().strip_prefix("pub const "))
        .filter_map(|line| line.split_once(": &str = \""))
        .filter_map(|(_, value)| value.strip_suffix("\";"))
        .collect();
    assert!(declared.len() > 50, "{declared:?}");

    for name in &declared {
        assert!(
            agiworkforce_app_server::method_effect(name).is_some(),
            "{name} has no classification in METHOD_EFFECTS"
        );
    }
    let mut classified: Vec<&str> = agiworkforce_app_server::METHOD_EFFECTS
        .iter()
        .map(|(name, _)| *name)
        .collect();
    assert_eq!(classified.len(), declared.len());
    classified.sort_unstable();
    classified.dedup();
    assert_eq!(
        classified.len(),
        declared.len(),
        "a method is classified twice"
    );
    assert_eq!(
        agiworkforce_app_server::method_effect("thread/unknown"),
        None
    );
}

#[tokio::test]
async fn a_query_token_connection_reads_and_does_nothing_else() {
    use agiworkforce_app_server::MethodEffect;

    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new_with_trust(
        host.clone(),
        capabilities(),
        DeveloperConnectionTrust::Untrusted,
    );
    processor.process(initialize()).await;

    let mut id = 1;
    for (name, effect) in agiworkforce_app_server::METHOD_EFFECTS {
        if *effect == MethodEffect::ReadOnly {
            continue;
        }
        id += 1;
        let refused = processor
            .process(request(id, name, serde_json::json!({})))
            .await;
        assert_eq!(
            refused
                .error
                .unwrap_or_else(|| panic!("{name} was not refused"))
                .code,
            -32006,
            "{name}"
        );
    }
    for name in [
        method::WORKSPACE_FILES_LIST,
        method::TERMINAL_PLAN,
        method::TERMINAL_START,
        method::TERMINAL_LIST,
        method::TERMINAL_READ,
        method::TERMINAL_WRITE,
        method::TERMINAL_RESIZE,
        method::TERMINAL_CLOSE,
        method::WORKSPACE_FILE_READ,
        method::WORKSPACE_FILE_WRITE,
        method::WORKSPACE_FILE_RECOVERY_READ,
        method::WORKSPACE_FILE_RECOVERY_WRITE,
        method::WORKSPACE_FILE_RECOVERY_LIST,
        method::WORKSPACE_FILE_RECOVERY_RESTORE,
        method::CLOUD_CONVERSATION_UPDATE,
        method::CLOUD_DRAFT_SAVE,
        method::CLOUD_WORKSPACES_LIST,
        method::CLOUD_WORKSPACE_SELECT,
        method::CLOUD_MODEL_LIST,
        method::CLOUD_RUN_LIST,
        method::CLOUD_WORK_PLAN_UPDATE,
        method::CLOUD_RUN_ATTACH,
        method::CLOUD_TURN_DETACH,
        method::CLOUD_TURN_RESUME,
        method::MCP_APPROVAL_READ,
        method::MCP_APPROVAL_GRANT,
        method::SETTINGS_WRITE,
        method::SETTINGS_INSTRUCTIONS_READ,
        method::SETTINGS_INSTRUCTIONS_WRITE,
        method::SKILLS_CONSENT,
        method::PLUGINS_SET_ENABLED,
        method::WORKTREE_APPLY_TO_LOCAL,
        method::CHECKPOINT_REVERT,
        method::THREAD_REVERT,
    ] {
        assert_ne!(
            agiworkforce_app_server::method_effect(name),
            Some(MethodEffect::ReadOnly),
            "{name}"
        );
    }
    let unknown = processor
        .process(request(900, "thread/not-a-method", serde_json::json!({})))
        .await;
    assert_eq!(unknown.error.expect("an unclassified method").code, -32006);
    assert!(host.calls.lock().await.is_empty());

    let listed = processor
        .process(request(
            901,
            method::THREAD_LIST,
            ThreadListParams::default(),
        ))
        .await;
    assert!(listed.error.is_none(), "{listed:?}");
}

#[tokio::test]
async fn a_query_token_connection_reads_the_account_from_the_cache_only() {
    let refreshed = serde_json::json!({ "refresh": true });
    for (trust, cached) in [
        (DeveloperConnectionTrust::Untrusted, true),
        (DeveloperConnectionTrust::LoopbackOwner, false),
    ] {
        let mut processor = DeveloperSessionProcessor::new_with_trust(
            Arc::new(SurfaceHost::new()),
            capabilities(),
            trust,
        );
        processor.process(initialize()).await;

        let account = result_of(
            processor
                .process(request(2, method::ACCOUNT_STATUS, refreshed.clone()))
                .await,
        );
        assert_eq!(
            account["cached"],
            serde_json::json!(cached),
            "{trust:?} asked for a refresh"
        );
        let unasked = result_of(
            processor
                .process(request(3, method::ACCOUNT_STATUS, serde_json::json!({})))
                .await,
        );
        assert_eq!(unasked["cached"], serde_json::json!(true), "{trust:?}");
    }
}

#[tokio::test]
async fn a_query_token_connection_lists_models_without_probing_for_them() {
    let refreshed = serde_json::json!({ "refresh": true });
    for (trust, refreshed_answer, answer) in [
        (
            DeveloperConnectionTrust::Untrusted,
            "cached-for-a-read-only-caller",
            "cached-for-a-read-only-caller",
        ),
        (
            DeveloperConnectionTrust::LoopbackOwner,
            "probed-local-model",
            "fixture-local-model",
        ),
    ] {
        let mut processor = DeveloperSessionProcessor::new_with_trust(
            Arc::new(FakeHost::new()),
            capabilities(),
            trust,
        );
        processor.process(initialize()).await;

        let models = result_of(
            processor
                .process(request(2, method::MODEL_LIST, refreshed.clone()))
                .await,
        );
        assert_eq!(
            models["models"][0]["id"],
            serde_json::json!(refreshed_answer),
            "{trust:?} asked for a refresh, and the host is told who asks"
        );
        let unasked = result_of(
            processor
                .process(request(3, method::MODEL_LIST, serde_json::json!({})))
                .await,
        );
        assert_eq!(
            unasked["models"][0]["id"],
            serde_json::json!(answer),
            "{trust:?}"
        );
    }
}

#[tokio::test]
async fn the_owners_connection_is_not_held_to_reads() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new(host.clone(), capabilities());
    processor.process(initialize()).await;

    let deleted = processor
        .process(request(
            2,
            method::THREAD_DELETE,
            ThreadDeleteParams {
                thread_id: "thread-1".to_string(),
                discard_worktree_archives: true,
            },
        ))
        .await;
    assert!(deleted.error.is_none(), "{deleted:?}");
    assert_eq!(host.calls.lock().await.len(), 1);
}

#[tokio::test]
async fn the_owners_connection_still_allows_a_request() {
    let host = Arc::new(FakeHost::new());
    let mut processor = DeveloperSessionProcessor::new(host.clone(), capabilities());
    processor.process(initialize()).await;

    let allowed = processor
        .process(request(
            2,
            method::APPROVAL_RESPOND,
            ApprovalResponseParams {
                thread_id: "thread-1".to_string(),
                turn_id: "turn-1".to_string(),
                request_id: "approval-1".to_string(),
                decision: agiworkforce_protocol::protocol::ReviewDecision::ApprovedForSession,
                note: None,
                edited_content: None,
            },
        ))
        .await;
    assert!(allowed.error.is_none(), "{allowed:?}");
    assert_eq!(host.calls.lock().await.len(), 1);
}

async fn next_response_id(
    responses: &mut tokio::io::Lines<BufReader<tokio::io::DuplexStream>>,
) -> Value {
    let line = tokio::time::timeout(std::time::Duration::from_secs(5), responses.next_line())
        .await
        .expect("a response arrives")
        .expect("read response")
        .expect("response line");
    serde_json::from_str::<Value>(&line).expect("json")["id"].clone()
}

#[tokio::test]
async fn a_long_worktree_request_does_not_hold_up_an_approval_on_the_same_connection() {
    let host = Arc::new(FakeHost::new());
    let (release_worktree, worktree_gate) = oneshot::channel();
    *host.worktree_gate.lock().await = Some(worktree_gate);
    let (mut request_writer, request_reader) = tokio::io::duplex(64 * 1024);
    let (response_reader, response_writer) = tokio::io::duplex(64 * 1024);
    let server = tokio::spawn(agiworkforce_app_server::serve_developer_session_io(
        request_reader,
        response_writer,
        host.clone(),
        capabilities(),
    ));
    let mut responses = BufReader::new(response_reader).lines();
    let send = |request: AppServerRequest| {
        format!(
            "{}\n",
            serde_json::to_string(&request).expect("serialize request")
        )
    };

    request_writer
        .write_all(send(initialize()).as_bytes())
        .await
        .unwrap();
    assert_eq!(next_response_id(&mut responses).await, serde_json::json!(1));
    request_writer
        .write_all(
            send(request(
                2,
                method::MANAGED_WORKTREE_CREATE,
                serde_json::json!({ "start": { "kind": "working_tree" } }),
            ))
            .as_bytes(),
        )
        .await
        .unwrap();
    request_writer
        .write_all(
            send(request(
                3,
                method::APPROVAL_RESPOND,
                ApprovalResponseParams {
                    thread_id: "thread-1".to_string(),
                    turn_id: "turn-1".to_string(),
                    request_id: "approval-1".to_string(),
                    decision: agiworkforce_protocol::protocol::ReviewDecision::Approved,
                    note: None,
                    edited_content: None,
                },
            ))
            .as_bytes(),
        )
        .await
        .unwrap();

    assert_eq!(
        next_response_id(&mut responses).await,
        serde_json::json!(3),
        "the approval is answered while the worktree request still runs"
    );
    release_worktree.send(()).unwrap();
    assert_eq!(next_response_id(&mut responses).await, serde_json::json!(2));

    drop(request_writer);
    server.await.unwrap().unwrap();
}

#[tokio::test]
async fn a_side_question_waiting_on_a_turn_does_not_hold_up_an_interrupt_or_an_approval() {
    let host = Arc::new(FakeHost::new());
    let (release_side_question, side_question_gate) = oneshot::channel();
    *host.side_question_gate.lock().await = Some(side_question_gate);
    let (mut request_writer, request_reader) = tokio::io::duplex(64 * 1024);
    let (response_reader, response_writer) = tokio::io::duplex(64 * 1024);
    let server = tokio::spawn(agiworkforce_app_server::serve_developer_session_io(
        request_reader,
        response_writer,
        host.clone(),
        capabilities(),
    ));
    let mut responses = BufReader::new(response_reader).lines();
    let send = |request: AppServerRequest| {
        format!(
            "{}\n",
            serde_json::to_string(&request).expect("serialize request")
        )
    };

    request_writer
        .write_all(send(initialize()).as_bytes())
        .await
        .unwrap();
    assert_eq!(next_response_id(&mut responses).await, serde_json::json!(1));
    request_writer
        .write_all(
            send(request(
                2,
                method::THREAD_SIDE_QUESTION,
                ThreadSideQuestionParams {
                    thread_id: "thread-1".to_string(),
                    question: "what file is open?".to_string(),
                    request_id: None,
                },
            ))
            .as_bytes(),
        )
        .await
        .unwrap();
    request_writer
        .write_all(
            send(request(
                3,
                method::TURN_INTERRUPT,
                TurnInterruptParams {
                    thread_id: "thread-1".to_string(),
                    turn_id: "turn-1".to_string(),
                },
            ))
            .as_bytes(),
        )
        .await
        .unwrap();
    request_writer
        .write_all(
            send(request(
                4,
                method::APPROVAL_RESPOND,
                ApprovalResponseParams {
                    thread_id: "thread-1".to_string(),
                    turn_id: "turn-1".to_string(),
                    request_id: "approval-1".to_string(),
                    decision: agiworkforce_protocol::protocol::ReviewDecision::Approved,
                    note: None,
                    edited_content: None,
                },
            ))
            .as_bytes(),
        )
        .await
        .unwrap();

    assert_eq!(
        next_response_id(&mut responses).await,
        serde_json::json!(3),
        "the interrupt is answered while the side question waits"
    );
    assert_eq!(
        next_response_id(&mut responses).await,
        serde_json::json!(4),
        "the approval is answered while the side question waits"
    );
    release_side_question.send(()).unwrap();
    assert_eq!(next_response_id(&mut responses).await, serde_json::json!(2));

    drop(request_writer);
    server.await.unwrap().unwrap();
}

/// Tests unwind, so this covers debug and test builds only: a release build
/// aborts on the panic and the client sees the connection close instead.
#[tokio::test]
async fn a_detached_request_whose_host_panics_is_still_answered() {
    let host = Arc::new(FakeHost::new());
    host.worktree_panics
        .store(true, std::sync::atomic::Ordering::SeqCst);
    let (mut request_writer, request_reader) = tokio::io::duplex(64 * 1024);
    let (response_reader, response_writer) = tokio::io::duplex(64 * 1024);
    let server = tokio::spawn(agiworkforce_app_server::serve_developer_session_io(
        request_reader,
        response_writer,
        host.clone(),
        capabilities(),
    ));
    let mut responses = BufReader::new(response_reader).lines();
    for request in [
        initialize(),
        request(
            2,
            method::MANAGED_WORKTREE_CREATE,
            serde_json::json!({ "start": { "kind": "working_tree" } }),
        ),
    ] {
        let line = format!(
            "{}\n",
            serde_json::to_string(&request).expect("serialize request")
        );
        request_writer.write_all(line.as_bytes()).await.unwrap();
    }

    let mut answered = None;
    for _ in 0..2 {
        let line = tokio::time::timeout(std::time::Duration::from_secs(5), responses.next_line())
            .await
            .expect("a response arrives")
            .expect("read response")
            .expect("response line");
        let response = serde_json::from_str::<Value>(&line).expect("json");
        if response["id"] == serde_json::json!(2) {
            answered = Some(response);
        }
    }
    let answered = answered.expect("the panicked request is answered");
    assert_eq!(answered["error"]["code"], serde_json::json!(-32603));

    drop(request_writer);
    server.await.unwrap().unwrap();
}

#[tokio::test]
async fn account_token_is_refused_on_a_connection_that_did_not_prove_header_auth() {
    let mut processor = DeveloperSessionProcessor::new_with_trust(
        Arc::new(SurfaceHost::new()),
        capabilities(),
        DeveloperConnectionTrust::Untrusted,
    );
    processor.process(initialize()).await;

    let refused = processor
        .process(request(2, method::ACCOUNT_TOKEN, serde_json::json!({})))
        .await;
    let error = refused.error.expect("account/token must be refused");
    assert_eq!(error.code, -32006);
    assert!(refused.result.is_none(), "no credential may be returned");

    // The same connection still reads everything that is not a credential.
    let status = processor
        .process(request(3, method::ACCOUNT_STATUS, serde_json::json!({})))
        .await;
    assert!(status.error.is_none(), "only credential minting is refused");
}

#[tokio::test]
async fn rules_keys_and_trust_are_not_changed_over_a_connection_that_did_not_prove_header_auth() {
    let mut processor = DeveloperSessionProcessor::new_with_trust(
        Arc::new(SurfaceHost::new()),
        capabilities(),
        DeveloperConnectionTrust::Untrusted,
    );
    processor.process(initialize()).await;

    for (id, method, params) in [
        (
            2,
            method::PERMISSIONS_ADD,
            serde_json::json!({ "kind": "command", "target": "git status", "decision": "allow" }),
        ),
        (
            6,
            method::GIT_PULL_REQUEST,
            serde_json::json!({ "threadId": "thread-1" }),
        ),
        (
            4,
            method::PROVIDERS_REMOVE_KEY,
            serde_json::json!({ "provider": "openai" }),
        ),
        (
            5,
            method::TRUST_REVOKE,
            serde_json::json!({ "path": "/tmp/project" }),
        ),
        (
            3,
            method::PROVIDERS_SET_KEY,
            serde_json::json!({ "provider": "openai", "apiKey": "sk-test" }),
        ),
    ] {
        let refused = processor.process(request(id, method, params)).await;
        let error = refused.error.expect("the write must be refused");
        assert_eq!(error.code, -32006, "{method}");
        assert!(refused.result.is_none(), "{method}");
    }
    let plan = processor
        .process(request(
            7,
            method::GIT_PULL_REQUEST_PLAN,
            serde_json::json!({}),
        ))
        .await;
    assert!(
        plan.error.is_none_or(|error| error.code != -32006),
        "planning a pull request only reads, so it stays open"
    );
}

#[tokio::test]
async fn an_unauthenticated_websocket_never_reaches_the_account_surface() {
    let host = Arc::new(SurfaceHost::new());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind loopback listener");
    let addr = listener.local_addr().expect("listener address");
    let server = tokio::spawn(agiworkforce_app_server::serve_developer_session_websocket(
        listener,
        agiworkforce_app_server::WebSocketSecurity {
            auth_token: Some("secret-token".to_string()),
            allowed_origins: Vec::new(),
            read_only_token: None,
            allow_public_listen: false,
        },
        host,
        capabilities(),
    ));

    let unauthenticated = tokio_tungstenite::connect_async(format!("ws://{addr}/ws")).await;
    assert!(
        unauthenticated.is_err(),
        "an upgrade without the app-server token must be rejected before any frame"
    );

    let mut authenticated_request = format!("ws://{addr}/ws")
        .into_client_request()
        .expect("client request");
    authenticated_request.headers_mut().insert(
        "x-agi-app-server-token",
        HeaderValue::from_static("secret-token"),
    );
    let (mut socket, _) = tokio_tungstenite::connect_async(authenticated_request)
        .await
        .expect("token-carrying upgrade is accepted");
    socket
        .send(Message::text(
            serde_json::to_string(&initialize()).expect("initialize frame"),
        ))
        .await
        .expect("send initialize");
    let _ = socket.next().await.expect("handshake response");
    socket
        .send(Message::text(
            serde_json::to_string(&request(2, method::ACCOUNT_TOKEN, serde_json::json!({})))
                .expect("token frame"),
        ))
        .await
        .expect("send account/token");
    let raw = socket.next().await.expect("token response").expect("frame");
    let response: serde_json::Value =
        serde_json::from_str(raw.to_text().expect("text frame")).expect("json response");
    assert_eq!(
        response["result"]["token"],
        serde_json::json!("fixture-token")
    );

    server.abort();
}

async fn account_token_over(
    upgrade: tokio_tungstenite::tungstenite::handshake::client::Request,
) -> serde_json::Value {
    let (mut socket, _) = tokio_tungstenite::connect_async(upgrade)
        .await
        .expect("credential-carrying upgrade is accepted");
    socket
        .send(Message::text(
            serde_json::to_string(&initialize()).expect("initialize frame"),
        ))
        .await
        .expect("send initialize");
    let _ = socket.next().await.expect("handshake response");
    socket
        .send(Message::text(
            serde_json::to_string(&request(2, method::ACCOUNT_TOKEN, serde_json::json!({})))
                .expect("token frame"),
        ))
        .await
        .expect("send account/token");
    let raw = socket.next().await.expect("token response").expect("frame");
    serde_json::from_str(raw.to_text().expect("text frame")).expect("json response")
}

#[tokio::test]
async fn a_token_leaked_from_a_url_never_replays_as_the_owner() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind loopback listener");
    let addr = listener.local_addr().expect("listener address");
    let server = tokio::spawn(agiworkforce_app_server::serve_developer_session_websocket(
        listener,
        agiworkforce_app_server::WebSocketSecurity {
            auth_token: Some("owner-secret".to_string()),
            read_only_token: Some("read-only-secret".to_string()),
            ..Default::default()
        },
        Arc::new(SurfaceHost::new()),
        capabilities(),
    ));

    assert!(
        tokio_tungstenite::connect_async(format!("ws://{addr}/ws?token=owner-secret"))
            .await
            .is_err(),
        "the owner token must never be accepted from a URL"
    );

    let from_url = account_token_over(
        format!("ws://{addr}/ws?token=read-only-secret")
            .into_client_request()
            .expect("client request"),
    )
    .await;
    assert!(from_url.get("result").is_none());
    assert!(from_url.get("error").is_some());

    for header in ["x-agi-app-server-token", "authorization"] {
        let value = if header == "authorization" {
            "Bearer read-only-secret"
        } else {
            "read-only-secret"
        };
        let mut replayed = format!("ws://{addr}/ws")
            .into_client_request()
            .expect("client request");
        replayed
            .headers_mut()
            .insert(header, HeaderValue::from_static(value));
        let response = account_token_over(replayed).await;
        assert!(response.get("result").is_none());
        assert!(response.get("error").is_some());
    }

    let mut owner = format!("ws://{addr}/ws")
        .into_client_request()
        .expect("client request");
    owner.headers_mut().insert(
        "authorization",
        HeaderValue::from_static("Bearer owner-secret"),
    );
    let response = account_token_over(owner).await;
    assert_eq!(
        response["result"]["token"],
        serde_json::json!("fixture-token")
    );

    server.abort();
}

#[tokio::test]
async fn the_library_refuses_a_public_bind_whatever_the_caller_checked() {
    let outcome = tokio::time::timeout(
        std::time::Duration::from_secs(5),
        agiworkforce_app_server::run_developer_session_websocket(
            "0.0.0.0:0".parse().expect("public address"),
            agiworkforce_app_server::WebSocketSecurity {
                auth_token: Some("secret-token".to_string()),
                allowed_origins: Vec::new(),
                read_only_token: None,
                allow_public_listen: false,
            },
            Arc::new(SurfaceHost::new()),
            capabilities(),
        ),
    )
    .await
    .expect("a public bind must be refused, not served");

    assert!(outcome
        .expect_err("public listen without opt-in")
        .to_string()
        .contains("non-loopback"));
}

#[tokio::test]
async fn a_websocket_upgrade_that_names_another_host_is_refused() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind loopback listener");
    let addr = listener.local_addr().expect("listener address");
    let server = tokio::spawn(agiworkforce_app_server::serve_developer_session_websocket(
        listener,
        agiworkforce_app_server::WebSocketSecurity {
            auth_token: Some("secret-token".to_string()),
            ..Default::default()
        },
        Arc::new(SurfaceHost::new()),
        capabilities(),
    ));

    let upgrade = |host: String| {
        let mut request = format!("ws://{addr}/ws")
            .into_client_request()
            .expect("client request");
        request
            .headers_mut()
            .insert("host", HeaderValue::from_str(&host).expect("host header"));
        request.headers_mut().insert(
            "x-agi-app-server-token",
            HeaderValue::from_static("secret-token"),
        );
        request
    };

    assert!(
        tokio_tungstenite::connect_async(upgrade(format!("attacker.example:{}", addr.port())))
            .await
            .is_err(),
        "a DNS-rebound page carries its own host name and must not upgrade"
    );
    let (mut socket, _) =
        tokio_tungstenite::connect_async(upgrade(format!("localhost:{}", addr.port())))
            .await
            .expect("a loopback host name for the bound port upgrades");
    socket.close(None).await.expect("close");

    server.abort();
}

/// Wire methods that existed before protocol 8 added the account, instruction,
/// skill, plugin, MCP, hook, setting and command surfaces. An extension built
/// against protocol 7 calls these and nothing else.
const PRE_V8_METHODS: &[&str] = &[
    method::THREAD_START,
    method::THREAD_LIST,
    method::THREAD_READ,
    method::THREAD_RESUME,
    method::THREAD_FORK,
    method::THREAD_ARCHIVE,
    method::THREAD_DELETE,
    method::THREAD_RECONNECT,
    method::THREAD_WRITER_RELEASE,
    method::THREAD_WRITER_TAKEOVER,
    method::MODEL_LIST,
    method::TURN_START,
    method::TURN_STEER,
    method::TURN_INTERRUPT,
    method::APPROVAL_RESPOND,
];

const METHOD_NOT_FOUND_ERROR_CODE: i32 = -32601;

/// §109 "New CLI plus old VS Code". The extension has never been published, so
/// the older client exists only as a wire shape: a handshake at protocol 7 and
/// the method set that shipped with it. Adding a v8 method is safe; quietly
/// dropping a v7 one is what this catches, and it would reach users as an
/// editor that installs, connects, and then cannot open a thread.
#[tokio::test]
async fn every_method_an_old_editor_calls_is_still_dispatchable_after_a_v7_handshake() {
    let mut processor =
        DeveloperSessionProcessor::new(Arc::new(SurfaceHost::new()), capabilities());
    let negotiated: InitializeResponse = serde_json::from_value(result_of(
        processor
            .process(initialize_at(Some(
                LEGACY_DEVELOPER_SESSION_PROTOCOL_VERSION,
            )))
            .await,
    ))
    .expect("typed handshake");
    assert_eq!(
        negotiated.protocol_version,
        LEGACY_DEVELOPER_SESSION_PROTOCOL_VERSION
    );

    for (index, name) in PRE_V8_METHODS.iter().enumerate() {
        let id = i64::try_from(index).expect("test index fits") + 2;
        let response = processor
            .process(request(id, name, serde_json::json!({})))
            .await;
        if let Some(error) = response.error {
            assert_ne!(
                error.code, METHOD_NOT_FOUND_ERROR_CODE,
                "{name} is no longer dispatchable, so an editor built against protocol {LEGACY_DEVELOPER_SESSION_PROTOCOL_VERSION} would connect and then fail: {}",
                error.message
            );
        }
    }
}

#[tokio::test]
async fn a_client_that_states_no_version_is_answered_with_the_legacy_one() {
    let mut processor =
        DeveloperSessionProcessor::new(Arc::new(SurfaceHost::new()), capabilities());
    let legacy: InitializeResponse =
        serde_json::from_value(result_of(processor.process(initialize_at(None)).await))
            .expect("typed handshake");
    assert_eq!(
        legacy.protocol_version,
        LEGACY_DEVELOPER_SESSION_PROTOCOL_VERSION
    );

    // A v7 client still reaches the methods it knows.
    let threads = processor
        .process(request(2, method::THREAD_LIST, ThreadListParams::default()))
        .await;
    assert!(threads.error.is_none());

    let mut current = DeveloperSessionProcessor::new(Arc::new(SurfaceHost::new()), capabilities());
    let negotiated: InitializeResponse = serde_json::from_value(result_of(
        current
            .process(initialize_at(Some(DEVELOPER_SESSION_PROTOCOL_VERSION)))
            .await,
    ))
    .expect("typed handshake");
    assert_eq!(
        negotiated.protocol_version,
        DEVELOPER_SESSION_PROTOCOL_VERSION
    );
    assert_eq!(
        negotiated.agent_event_schema_version,
        Some(AGENT_EVENT_SCHEMA_VERSION)
    );
    assert_eq!(
        negotiated.minimum_protocol_version,
        Some(MINIMUM_DEVELOPER_SESSION_PROTOCOL_VERSION)
    );

    for (requested, side) in [
        (99, "upgrade the AGI CLI"),
        (
            MINIMUM_DEVELOPER_SESSION_PROTOCOL_VERSION - 1,
            "upgrade the client",
        ),
    ] {
        let mut unsupported =
            DeveloperSessionProcessor::new(Arc::new(SurfaceHost::new()), capabilities());
        let refused = unsupported
            .process(initialize_at(Some(requested)))
            .await
            .error
            .expect("unsupported version");
        assert_eq!(refused.code, PROTOCOL_VERSION_UNSUPPORTED_ERROR_CODE);
        assert!(refused.message.contains(side), "{}", refused.message);
        let data: ProtocolVersionUnsupportedData =
            serde_json::from_value(refused.data.expect("structured refusal"))
                .expect("typed refusal data");
        assert_eq!(
            data,
            ProtocolVersionUnsupportedData {
                requested_protocol_version: requested,
                supported_protocol_versions: SUPPORTED_DEVELOPER_SESSION_PROTOCOL_VERSIONS.to_vec(),
                minimum_protocol_version: MINIMUM_DEVELOPER_SESSION_PROTOCOL_VERSION,
            }
        );
    }
}

// ---------------------------------------------------------------------------
// thread/handoff
// ---------------------------------------------------------------------------

struct HandoffHost {
    here: HandoffEnvironment,
}

fn handoff_record(to: HandoffEnvironment) -> DeveloperSessionHandoff {
    DeveloperSessionHandoff {
        protocol_version: DEVELOPER_SESSION_PROTOCOL_VERSION,
        thread_id: "thread-1".to_string(),
        origin: HandoffOrigin::DeveloperSession,
        issued_by: DeveloperSessionSource::Cli,
        issued_at: DeveloperSessionHandoff::issued_now(),
        from_environment: HandoffEnvironment::Local,
        to_environment: to,
        workspace: HandoffWorkspace {
            cwd: "/workspace".to_string(),
            worktree_root: None,
            repository: Some("https://github.com/example/repo.git".to_string()),
            branch: Some("main".to_string()),
            head_commit: Some("abc123".to_string()),
            uncommitted_changes: true,
        },
        posture: HandoffPosture {
            agent_mode: DeveloperAgentMode::Plan,
            trust_mode: DeveloperSessionTrustMode::Local,
            permission_profile_id: "standard".to_string(),
        },
        objective: Some("Finish the migration".to_string()),
        decisions: Vec::new(),
        architecture: None,
        plan: Vec::new(),
        modified_files: Vec::new(),
        validations: Vec::new(),
        pending_approvals: vec![PendingApprovalSnapshot {
            request_id: "approval-1".to_string(),
            kind: "Exec".to_string(),
            summary: "Run tests".to_string(),
            detail: "cargo test".to_string(),
            risk_level: Some(AgentEventApprovalRiskLevel::Medium),
            reversible: Some(true),
            proposed_content: None,
            command: None,
            file_changes: None,
            always_allow_saved: false,
            requires_explicit_decision: false,
            proposed_execpolicy_amendment: None,
            question: None,
            ask_reason: None,
            agent_mode: None,
            session_allow_saved: None,
        }],
        last_turn: Some(HandoffLastTurn {
            turn_id: "turn-9".to_string(),
            state: HandoffTurnState::Interrupted,
            model: None,
            ended_at: "2026-09-20T08:59:00Z".to_string(),
        }),
        local_resources: vec![HandoffLocalResource::McpServer],
        issued_for_account: None,
    }
}

#[async_trait]
impl DeveloperSessionHost for HandoffHost {
    async fn start_thread(
        &self,
        _params: ThreadStartParams,
        _client: AppServerClientInfo,
    ) -> Result<ThreadSummary, DeveloperSessionHostError> {
        Ok(thread("thread-1"))
    }

    async fn list_threads(
        &self,
        _params: ThreadListParams,
    ) -> Result<ThreadListResponse, DeveloperSessionHostError> {
        Ok(ThreadListResponse {
            threads: Vec::new(),
            next_cursor: None,
        })
    }

    async fn list_local_models(
        &self,
        _params: ModelListParams,
        _trust: DeveloperConnectionTrust,
    ) -> Result<LocalModelListResponse, DeveloperSessionHostError> {
        Ok(LocalModelListResponse {
            models: Vec::new(),
            host_models: Vec::new(),
            local_servers: Vec::new(),
        })
    }

    async fn resume_thread(
        &self,
        _params: ThreadIdParams,
    ) -> Result<ThreadSummary, DeveloperSessionHostError> {
        Ok(thread("thread-1"))
    }

    async fn read_thread(
        &self,
        _params: ThreadIdParams,
    ) -> Result<ThreadReadResponse, DeveloperSessionHostError> {
        Ok(ThreadReadResponse {
            child_tasks: None,
            thread: thread("thread-1"),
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
        Ok(thread("thread-1"))
    }

    async fn hand_off_thread(
        &self,
        params: ThreadHandoffParams,
    ) -> Result<DeveloperSessionHandoff, DeveloperSessionHostError> {
        let mut record = handoff_record(params.to_environment);
        record.thread_id = params.thread_id;
        Ok(record)
    }

    async fn accept_handoff(
        &self,
        params: ThreadHandoffAcceptParams,
    ) -> Result<HandoffAdmission, DeveloperSessionHostError> {
        params
            .handoff
            .accept(self.here)
            .map_err(|refusal| DeveloperSessionHostError::invalid_request(format!("{refusal:?}")))
    }

    async fn archive_thread(
        &self,
        _params: ThreadIdParams,
    ) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }

    async fn start_turn(
        &self,
        _params: TurnStartParams,
    ) -> Result<TurnSummary, DeveloperSessionHostError> {
        Ok(turn())
    }

    async fn steer_turn(
        &self,
        _params: TurnSteerParams,
    ) -> Result<TurnSummary, DeveloperSessionHostError> {
        Ok(turn())
    }

    async fn interrupt_turn(
        &self,
        _params: TurnInterruptParams,
    ) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }

    async fn respond_to_approval(
        &self,
        _params: ApprovalResponseParams,
    ) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }

    fn subscribe(&self) -> broadcast::Receiver<AppServerNotification> {
        broadcast::channel(1).0.subscribe()
    }

    async fn shutdown(&self) -> Result<(), DeveloperSessionHostError> {
        Ok(())
    }
}

async fn handoff_processor(here: HandoffEnvironment) -> DeveloperSessionProcessor {
    let mut processor =
        DeveloperSessionProcessor::new(Arc::new(HandoffHost { here }), capabilities());
    processor.process(initialize()).await;
    processor
}

/// A session that moves between surfaces has to leave one and be admitted by
/// the other over the wire. Both halves of that move are app-server methods,
/// so an editor or desktop shell reaches them the same way the CLI does.
#[tokio::test]
async fn a_thread_hands_off_and_is_admitted_over_the_app_server() {
    let mut origin = handoff_processor(HandoffEnvironment::Local).await;
    let record: DeveloperSessionHandoff = serde_json::from_value(result_of(
        origin
            .process(request(
                2,
                method::THREAD_HANDOFF,
                ThreadHandoffParams {
                    thread_id: "thread-7".to_string(),
                    to_environment: HandoffEnvironment::Cloud,
                },
            ))
            .await,
    ))
    .expect("typed handoff record");
    assert_eq!(record.thread_id, "thread-7");
    assert_eq!(record.to_environment, HandoffEnvironment::Cloud);

    let mut destination = handoff_processor(HandoffEnvironment::Cloud).await;
    let admission: HandoffAdmission = serde_json::from_value(result_of(
        destination
            .process(request(
                2,
                method::THREAD_HANDOFF_ACCEPT,
                ThreadHandoffAcceptParams {
                    handoff: record.clone(),
                },
            ))
            .await,
    ))
    .expect("typed admission");
    assert_eq!(
        admission.start,
        HandoffStart::Resume {
            thread_id: "thread-7".to_string()
        }
    );
    assert_eq!(admission.interrupted_turn.as_deref(), Some("turn-9"));
    assert_eq!(admission.restart, vec![HandoffLocalResource::McpServer]);
    assert_eq!(
        admission.reask, record.pending_approvals,
        "an approval the origin was still waiting on is re-asked here, never inherited"
    );
}

/// The record names the surface it was addressed to. A surface that is not it
/// says so through the method's own error rather than resuming someone else's
/// session, and the refusal reaches the client as a failed call.
#[tokio::test]
async fn a_handoff_addressed_elsewhere_is_refused_by_the_receiving_surface() {
    let mut destination = handoff_processor(HandoffEnvironment::Local).await;
    let response = destination
        .process(request(
            2,
            method::THREAD_HANDOFF_ACCEPT,
            ThreadHandoffAcceptParams {
                handoff: handoff_record(HandoffEnvironment::Cloud),
            },
        ))
        .await;
    assert!(
        response.result.is_none(),
        "a handoff for another surface must not be admitted: {:?}",
        response.result
    );
    let error = response.error.expect("refusal");
    assert_ne!(error.code, METHOD_NOT_FOUND_ERROR_CODE);
    assert!(
        error.message.contains("WrongDestination"),
        "{}",
        error.message
    );
}

/// Both methods are dispatchable on every host. One that cannot move sessions
/// answers that it does not implement them, which a client can act on; a
/// method-not-found would instead look like an out-of-date server.
#[tokio::test]
async fn a_host_without_handoff_support_answers_unavailable_rather_than_method_not_found() {
    let mut processor = surface_processor().await;
    for (id, name, params) in [
        (
            2,
            method::THREAD_HANDOFF,
            serde_json::to_value(ThreadHandoffParams {
                thread_id: "thread-1".to_string(),
                to_environment: HandoffEnvironment::Cloud,
            })
            .expect("params"),
        ),
        (
            3,
            method::THREAD_HANDOFF_ACCEPT,
            serde_json::to_value(ThreadHandoffAcceptParams {
                handoff: handoff_record(HandoffEnvironment::Local),
            })
            .expect("params"),
        ),
    ] {
        let error = processor
            .process(request(id, name, params))
            .await
            .error
            .unwrap_or_else(|| panic!("{name} must answer"));
        assert_ne!(
            error.code, METHOD_NOT_FOUND_ERROR_CODE,
            "{name} is not dispatchable"
        );
        assert!(error.message.contains(name), "{}", error.message);
    }
}

/// Worktree and checkpoint methods are dispatchable on every host. One that
/// does not keep worktrees or checkpoints says so by name, and malformed
/// params are refused before the host is asked.
#[tokio::test]
async fn worktree_and_checkpoint_methods_dispatch_and_answer_unavailable_without_a_host() {
    let mut processor = surface_processor().await;
    let thread = serde_json::json!({ "threadId": "thread-1" });
    let turn = serde_json::json!({ "threadId": "thread-1", "turnId": "turn-1" });
    let sections = serde_json::json!({
        "threadId": "thread-1",
        "turnId": "turn-1",
        "sections": [{ "path": "src/lib.rs", "hunks": [0] }],
        "preview": true
    });
    for (id, name, params) in [
        (
            2,
            method::MANAGED_WORKTREE_CREATE,
            serde_json::json!({ "start": { "kind": "ref", "name": "HEAD" } }),
        ),
        (3, method::MANAGED_WORKTREE_LIST, Value::Null),
        (
            4,
            method::WORKTREE_DELETE,
            serde_json::json!({ "worktreeId": "0a1b2c3d" }),
        ),
        (
            5,
            method::WORKTREE_PIN,
            serde_json::json!({ "worktreeId": "0a1b2c3d", "pinned": true }),
        ),
        (
            6,
            method::WORKTREE_APPLY_TO_LOCAL,
            serde_json::json!({ "worktreeId": "0a1b2c3d", "preview": true }),
        ),
        (
            7,
            method::WORKTREE_SETUP_RUN,
            serde_json::json!({ "worktreeId": "0a1b2c3d", "sha256": "abc" }),
        ),
        (8, method::CHECKPOINT_LIST, thread.clone()),
        (14, method::WORKTREE_KEEP, serde_json::json!({ "keep": 5 })),
        (9, method::CHECKPOINT_DIFF, turn.clone()),
        (10, method::CHECKPOINT_REVERT, sections.clone()),
        (11, method::CHECKPOINT_STAGE, sections),
        (
            12,
            method::THREAD_REVERT,
            serde_json::json!({ "threadId": "thread-1", "turnId": "turn-1", "preview": true }),
        ),
    ] {
        let error = processor
            .process(request(id, name, params))
            .await
            .error
            .unwrap_or_else(|| panic!("{name} must answer"));
        assert_eq!(error.code, -32010, "{name}: {}", error.message);
        assert!(error.message.contains(name), "{}", error.message);
    }

    let malformed = processor
        .process(request(
            13,
            method::MANAGED_WORKTREE_CREATE,
            serde_json::json!({ "start": { "kind": "somewhere" } }),
        ))
        .await
        .error
        .expect("an unknown start point is refused");
    assert_eq!(malformed.code, -32602);
}

#[test]
fn a_stale_mcp_approval_has_its_own_code_and_carries_the_launch_as_it_is_now() {
    use agiworkforce_protocol::developer_session::{
        McpApprovalRequest, McpServerScope, MCP_APPROVAL_STALE_ERROR_CODE,
    };

    let current = McpApprovalRequest {
        name: "docs".to_string(),
        scope: McpServerScope::Project,
        question: "Allow it?".to_string(),
        fingerprint: "as-it-is-now".to_string(),
        launch: None,
    };
    let stale = DeveloperSessionHostError::mcp_approval_stale("it changed", current.clone());

    assert_eq!(stale.code(), MCP_APPROVAL_STALE_ERROR_CODE);
    assert_ne!(
        stale.code(),
        DeveloperSessionHostError::conflict("already approved").code(),
        "a client could not tell a changed launch from one already approved"
    );
    let carried: McpApprovalRequest =
        serde_json::from_value(stale.data().cloned().expect("the launch as it is now"))
            .expect("typed");
    assert_eq!(carried, current);
}
