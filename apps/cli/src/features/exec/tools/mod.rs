use std::collections::HashMap;
use std::future::Future;
use std::io::IsTerminal;
use std::pin::Pin;
use std::sync::Arc;

use agiworkforce_protocol::tool_primitive::{
    ToolErrorClass, ToolResult as ContractToolResult, ToolResultStatus,
};
use anyhow::Result;
use serde::Deserialize;
use serde_json::Value;

#[cfg(test)]
use agiworkforce_protocol::tool_primitive::{ToolActionClass, ToolPermissionDecision};

use crate::agent::ToolCall;
use crate::tui::approval_broker::ApprovalRequestKind;

mod bash;
#[cfg(test)]
pub(crate) use bash::NO_SANDBOX_HERE;
pub(crate) use bash::{command_names_a_credential_file, place_named_by};
mod common;
mod dir_ops;
mod file_ops;
mod git;
mod memory_tool;
pub mod registry;
mod task_registry;
pub(crate) mod user_questions;
mod web;

#[cfg(unix)]
pub(crate) async fn browser_site_refusal(url: &str) -> Option<String> {
    web::workspace_site_refusal(url).await
}

use bash::{execute_command_output, execute_command_stop, execute_run_command};
pub(crate) use common::format_size;
pub(crate) use common::generate_simple_diff;
pub(crate) use common::CHANGE_LINES_NOT_SHOWN;
pub(crate) use common::COMMAND_TIMEOUT;
use common::{describe_command, print_tool_status, truncate_output_with_save};
#[cfg(test)]
use common::{
    is_dangerous_command, tool_size_cap, truncate_by_lines, truncate_line, MAX_FILE_LINES,
    MAX_LINE_LENGTH, MAX_OUTPUT_BYTES, MAX_OUTPUT_LINES, TRUNCATION_HEAD_LINES,
    TRUNCATION_TAIL_LINES,
};
use dir_ops::{execute_glob, execute_grep_files, execute_list_directory, execute_search_files};
pub(crate) use file_ops::headless_change_was_refused;
use file_ops::{
    execute_apply_patch, execute_multiedit, execute_read_file, execute_read_many_files,
    execute_write_file,
};
use git::{
    execute_enter_worktree, execute_exit_worktree, execute_git_tool, execute_list_worktrees,
};
use task_registry::{
    execute_advisor, execute_ask_user, execute_cron_create, execute_cron_delete, execute_cron_list,
    execute_lsp_completion, execute_lsp_definition, execute_lsp_diagnostics,
    execute_lsp_document_symbols, execute_lsp_format, execute_lsp_hover, execute_todo_read,
    execute_todo_write,
};
pub(crate) use web::is_internal_fetch_target;
#[cfg(test)]
use web::is_private_or_internal_ip;
use web::{execute_tool_search, execute_web_fetch, execute_web_search};
pub(crate) use web::{
    search_key_provider, SEARCH_KEY_PROVIDERS, WEB_FETCH_CALL_TIMEOUT, WEB_SEARCH_TIMEOUT,
};

use crate::tui::approval_broker::{ApprovalDecision, ApprovalRequest};
use agiworkforce_protocol::developer_session::ApprovalAskReason;

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

pub struct ToolResult {
    #[allow(dead_code)]
    pub tool_name: String,
    pub success: bool,
    pub output: String,
}

impl ToolResult {
    /// This result expressed as the cross-surface tool primitive (decision
    /// D-P0-5, `agiworkforce_protocol::tool_primitive`).
    ///
    /// The CLI records a failure as one boolean and a message, so every
    /// failure lands in the contract's `internal` class. Classifying them
    /// properly means widening this struct, which is a change to the CLI's own
    /// executors and not part of adopting the contract.
    #[allow(dead_code)]
    pub fn to_contract(&self, call_id: String) -> ContractToolResult {
        ContractToolResult {
            call_id,
            tool: self.tool_name.clone(),
            status: if self.success {
                ToolResultStatus::Ok
            } else {
                ToolResultStatus::Error
            },
            error_class: (!self.success).then_some(ToolErrorClass::Internal),
            message: (!self.success).then(|| self.output.clone()),
            artifacts: Vec::new(),
            cost: None,
        }
    }
}

#[cfg(test)]
mod contract_mapping_tests {
    use super::*;

    #[test]
    fn a_successful_result_carries_no_error_class_or_message() {
        let contract = ToolResult {
            tool_name: String::from("read_file"),
            success: true,
            output: String::from("contents"),
        }
        .to_contract(String::from("call-1"));
        assert_eq!(contract.status, ToolResultStatus::Ok);
        assert!(contract.error_class.is_none());
        assert!(contract.message.is_none());
        assert_eq!(contract.tool, "read_file");
    }

    #[test]
    fn a_failed_result_carries_the_output_as_the_message() {
        let contract = ToolResult {
            tool_name: String::from("run_command"),
            success: false,
            output: String::from("exit status 1"),
        }
        .to_contract(String::from("call-2"));
        assert_eq!(contract.status, ToolResultStatus::Error);
        assert_eq!(contract.error_class, Some(ToolErrorClass::Internal));
        assert_eq!(contract.message.as_deref(), Some("exit status 1"));
    }

    #[test]
    fn every_read_only_registry_tool_declares_the_read_class() {
        let registry = build_read_only_registry();
        assert!(!registry.is_empty());
        for name in registry.names() {
            let tool = registry.get(name).expect("registered tool");
            assert!(tool.read_only(), "{name}");
            assert_eq!(
                tool.contract_action_class(),
                ToolActionClass::Read,
                "{name}"
            );
        }
    }

    #[tokio::test]
    async fn a_permission_request_hook_sees_every_approval_and_can_deny_it() {
        let scratch = tempfile::tempdir().unwrap();
        let seen = scratch.path().join("seen.json");
        let hook = |command: String| crate::hooks::Hook {
            command,
            args: Vec::new(),
            timeout: 5,
            blocking: true,
            matcher: None,
            if_condition: None,
            source: crate::hooks::HookSource::User,
        };
        let mut hooks = std::collections::HashMap::new();
        hooks.insert(
            "PermissionRequest".to_string(),
            vec![hook(format!("cat > '{}'", seen.display()))],
        );
        let request = ApprovalRequest::new(
            ApprovalRequestKind::Exec {
                command: "rm -rf build".to_string(),
            },
            "Run rm -rf build?",
            Vec::new(),
        );
        let observing = crate::hooks::HooksConfig {
            hooks,
            sandbox: Some(false),
        };
        assert_eq!(
            permission_request_hook_denial(&observing, &request).await,
            None
        );
        let payload: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&seen).unwrap()).unwrap();
        assert_eq!(payload["event"], "PermissionRequest");
        assert_eq!(payload["tool_name"], "run_command");
        assert_eq!(payload["tool_args"]["command"], "rm -rf build");

        let mut hooks = std::collections::HashMap::new();
        hooks.insert(
            "PermissionRequest".to_string(),
            vec![hook(
                "printf '%s' '{\"decision\":\"block\",\"reason\":\"no deletes\"}'".to_string(),
            )],
        );
        let denying = crate::hooks::HooksConfig {
            hooks,
            sandbox: Some(false),
        };
        assert_eq!(
            permission_request_hook_denial(&denying, &request).await,
            Some(vec!["no deletes".to_string()])
        );
    }

    #[test]
    fn the_shared_shell_policy_verdict_maps_onto_the_contract() {
        assert_eq!(
            ToolPermissionDecision::from(agiworkforce_execpolicy::Decision::Allow),
            ToolPermissionDecision::Allow
        );
        assert_eq!(
            ToolPermissionDecision::from(agiworkforce_execpolicy::Decision::Prompt),
            ToolPermissionDecision::Ask
        );
        assert_eq!(
            ToolPermissionDecision::from(agiworkforce_execpolicy::Decision::Forbidden),
            ToolPermissionDecision::Deny
        );
    }
}

pub type ApprovalCallback = Arc<
    dyn Fn(ApprovalRequest) -> Pin<Box<dyn Future<Output = ApprovalDecision> + Send>> + Send + Sync,
>;

#[derive(Default)]
struct ApprovalReplies {
    notes: Vec<String>,
    /// What to tell the agent about steps the automatic check stopped.
    stopped: Vec<String>,
    edit: Option<String>,
}

tokio::task_local! {
    static APPROVAL_REPLIES: std::cell::RefCell<ApprovalReplies>;
}

static INTERACTIVE_QUESTIONS: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// What was said when the steps of one tool call were put up for approval.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct ApprovalNotes {
    pub(crate) from_person: Vec<String>,
    stopped: Vec<String>,
}

pub(crate) async fn collect_approval_notes<F: Future>(future: F) -> (F::Output, ApprovalNotes) {
    APPROVAL_REPLIES
        .scope(
            std::cell::RefCell::new(ApprovalReplies::default()),
            async move {
                let output = future.await;
                let notes = APPROVAL_REPLIES.with(|replies| {
                    let mut replies = replies.borrow_mut();
                    ApprovalNotes {
                        from_person: std::mem::take(&mut replies.notes),
                        stopped: std::mem::take(&mut replies.stopped),
                    }
                });
                (output, notes)
            },
        )
        .await
}

tokio::task_local! {
    static UNTRACED_WRITER: UntracedWriter;
}

/// Set once something starts whose writes no path names: a shell command, a
/// subagent or a tool server. The turn holds the other end, because a call
/// that is stopped half way never returns.
#[derive(Debug, Clone, Default)]
pub struct UntracedWriter(Arc<std::sync::atomic::AtomicBool>);

impl UntracedWriter {
    pub(crate) fn has_started(&self) -> bool {
        self.0.load(std::sync::atomic::Ordering::Acquire)
    }

    pub(crate) fn start(&self) {
        self.0.store(true, std::sync::atomic::Ordering::Release);
    }

    /// Runs a tool call that says through [`note_untraced_writer`] when what
    /// it was allowed to run starts.
    pub(crate) async fn watch<F: Future>(self, call: F) -> F::Output {
        UNTRACED_WRITER.scope(self, call).await
    }
}

/// Called after the last question about a call and before it runs: what the
/// person writes while a question waits is theirs.
pub(crate) fn note_untraced_writer() {
    let _ = UNTRACED_WRITER.try_with(UntracedWriter::start);
}

pub(crate) fn record_approval_note(note: String) {
    let _ = APPROVAL_REPLIES.try_with(|replies| replies.borrow_mut().notes.push(note));
}

fn approval_note_count() -> usize {
    APPROVAL_REPLIES
        .try_with(|replies| replies.borrow().notes.len())
        .unwrap_or(0)
}

fn approval_notes_after(count: usize) -> Vec<String> {
    APPROVAL_REPLIES
        .try_with(|replies| replies.borrow().notes.get(count..).map(<[String]>::to_vec))
        .ok()
        .flatten()
        .unwrap_or_default()
}

/// `by_person` says a person refused; a step the automatic check stopped was
/// refused by nobody.
pub(crate) fn refusal(by_person: &str) -> String {
    let stopped = APPROVAL_REPLIES
        .try_with(|replies| !replies.borrow().stopped.is_empty())
        .unwrap_or(false);
    if stopped {
        "This step did not run.".to_string()
    } else {
        by_person.to_string()
    }
}

pub(crate) fn recorded_question_answer() -> Option<String> {
    APPROVAL_REPLIES
        .try_with(|replies| replies.borrow().notes.last().cloned())
        .ok()
        .flatten()
}

pub(crate) fn record_approved_edit(content: String) {
    let _ = APPROVAL_REPLIES.try_with(|replies| replies.borrow_mut().edit = Some(content));
}

pub(crate) fn take_approved_edit() -> Option<String> {
    APPROVAL_REPLIES
        .try_with(|replies| replies.borrow_mut().edit.take())
        .ok()
        .flatten()
}

pub(crate) fn edited_by_user_note(path: &str, content: &str) -> String {
    format!(
        "The user edited the change before approving it, so {path} now holds their version ({} lines), not the one you proposed. Read the file before changing it again.",
        content.lines().count()
    )
}

pub(crate) fn with_approval_notes(mut output: String, notes: &ApprovalNotes) -> String {
    for note in &notes.stopped {
        output.push_str("\n\n");
        output.push_str(note);
    }
    for note in &notes.from_person {
        output.push_str(&format!(
            "\n\nThe user added a note when answering the approval prompt: {note}"
        ));
    }
    output
}

pub(crate) fn enable_interactive_questions() {
    INTERACTIVE_QUESTIONS.store(true, std::sync::atomic::Ordering::Relaxed);
}

pub(crate) fn interactive_questions_enabled() -> bool {
    INTERACTIVE_QUESTIONS.load(std::sync::atomic::Ordering::Relaxed)
}

/// A question `ask_user` puts to whoever is driving the session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UserInputRequest {
    /// Everything asked, as text.
    pub question: String,
    pub questions: Vec<agiworkforce_protocol::developer_session::UserInputQuestion>,
}

/// Resolves to the answer, or `None` when the question was cancelled or
/// nobody answered in time.
pub type UserInputCallback = Arc<
    dyn Fn(
            UserInputRequest,
        ) -> Pin<Box<dyn Future<Output = Option<user_questions::UserInputReply>> + Send>>
        + Send
        + Sync,
>;

static STDIN_CARRIES_PROTOCOL: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// Called once by a run with no human at the terminal: the app-server, whose
/// stdin carries its client's protocol frames, and exec or one-shot runs. From
/// then on `ask_user` never reads the terminal, which would take a protocol
/// frame as the answer or wait forever for a line nobody types.
pub fn forbid_terminal_questions() {
    STDIN_CARRIES_PROTOCOL.store(true, std::sync::atomic::Ordering::SeqCst);
}

pub(crate) fn terminal_questions_allowed() -> bool {
    !STDIN_CARRIES_PROTOCOL.load(std::sync::atomic::Ordering::SeqCst)
        && crate::interactive::can_prompt()
}

#[derive(Clone)]
pub struct ToolExecOptions {
    pub require_confirmation: bool,
    pub require_shell_approval: bool,
    pub auto_approve_safe: bool,
    /// `acceptEdits`: a file edit runs without asking. Shell commands still ask.
    pub auto_approve_edits: bool,
    pub quiet: bool,
    pub approval_callback: Option<ApprovalCallback>,
    /// Where `ask_user` sends its question. `None` means no surface can answer,
    /// and the terminal is used only when a human is on it.
    pub user_input_callback: Option<UserInputCallback>,
    /// Trust boundary of the session that requested this invocation.
    ///
    /// Tool policy must travel with each call. A process-global flag is unsafe
    /// because the CLI app-server can host concurrent Local and BYOK sessions.
    pub privacy_mode: crate::agent::PrivacyMode,
    /// Workspace whose `.agiworkforce/policy.toml` governs this call.
    ///
    /// This is carried per invocation for the same reason as `privacy_mode`:
    /// the app-server can host a workspace that is not the process cwd.
    pub workspace_root: Option<std::path::PathBuf>,
    pub additional_workspace_roots: Vec<std::path::PathBuf>,
    /// What `tool_search` searches: every tool the requesting turn can call,
    /// connected MCP tools included, so a result never offers a schema the
    /// turn would refuse. Per invocation, like the two fields above:
    /// concurrent sessions connect to different servers and carry different
    /// tool filters. `None` searches every built-in tool.
    pub tool_search_catalog: Option<std::sync::Arc<Vec<crate::models::ToolDefinition>>>,
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// C1 Tool-trait registry, read-only cluster
// ---------------------------------------------------------------------------
// Each read-only tool is a `registry::Tool` adapter over its existing executor.
// `build_read_only_registry()` assembles them so the dispatch can resolve these
// tools through the trait instead of a hard-coded match arm. Mutating tools
// (write/run/edit/patch) keep their bespoke approval-callback signatures and
// migrate in follow-on increments.

struct ReadFileTool;
#[async_trait::async_trait]
impl registry::Tool for ReadFileTool {
    fn name(&self) -> &'static str {
        "read_file"
    }
    fn read_only(&self) -> bool {
        true
    }
    async fn invoke(&self, args: &HashMap<String, String>, quiet: bool) -> Result<ToolResult> {
        execute_read_file_with_opts(args, quiet).await
    }
}

struct SearchFilesTool;
#[async_trait::async_trait]
impl registry::Tool for SearchFilesTool {
    fn name(&self) -> &'static str {
        "search_files"
    }
    fn read_only(&self) -> bool {
        true
    }
    async fn invoke(&self, args: &HashMap<String, String>, quiet: bool) -> Result<ToolResult> {
        execute_search_files_with_opts(args, quiet).await
    }
}

struct ListDirectoryTool;
#[async_trait::async_trait]
impl registry::Tool for ListDirectoryTool {
    fn name(&self) -> &'static str {
        "list_directory"
    }
    fn read_only(&self) -> bool {
        true
    }
    async fn invoke(&self, args: &HashMap<String, String>, quiet: bool) -> Result<ToolResult> {
        execute_list_directory_with_opts(args, quiet).await
    }
}

struct GlobTool;
#[async_trait::async_trait]
impl registry::Tool for GlobTool {
    fn name(&self) -> &'static str {
        "glob"
    }
    fn read_only(&self) -> bool {
        true
    }
    async fn invoke(&self, args: &HashMap<String, String>, _quiet: bool) -> Result<ToolResult> {
        execute_glob(args).await
    }
}

struct GrepFilesTool;
#[async_trait::async_trait]
impl registry::Tool for GrepFilesTool {
    fn name(&self) -> &'static str {
        "grep_files"
    }
    fn read_only(&self) -> bool {
        true
    }
    async fn invoke(&self, args: &HashMap<String, String>, quiet: bool) -> Result<ToolResult> {
        execute_grep_files(args, quiet).await
    }
}

struct SkillTool;
#[async_trait::async_trait]
impl registry::Tool for SkillTool {
    fn name(&self) -> &'static str {
        "skill"
    }
    fn read_only(&self) -> bool {
        true
    }
    async fn invoke(&self, args: &HashMap<String, String>, quiet: bool) -> Result<ToolResult> {
        self.invoke_for_session(args, quiet, crate::agent::PrivacyMode::Local)
            .await
    }

    async fn invoke_for_session(
        &self,
        args: &HashMap<String, String>,
        _quiet: bool,
        privacy: crate::agent::PrivacyMode,
    ) -> Result<ToolResult> {
        let action = args.get("action").map(String::as_str).unwrap_or("");
        let name = args.get("name").map(String::as_str);
        let available_tools: Vec<String> =
            crate::runtime::tool_catalog::all_builtin_tool_definitions()
                .into_iter()
                .chain(crate::runtime::tool_catalog::team_tool_definitions())
                .map(|definition| definition.name)
                .collect();
        let skills = crate::skills::discover_skills();
        let connected = crate::skills::connected_services(&skills, privacy).await;
        match crate::skills::invoke_skill_tool(
            &skills,
            action,
            name,
            &available_tools,
            Some(&connected),
        ) {
            Ok(output) => Ok(ToolResult {
                tool_name: "skill".to_string(),
                success: true,
                output,
            }),
            Err(output) => Ok(ToolResult {
                tool_name: "skill".to_string(),
                success: false,
                output,
            }),
        }
    }
}

/// Build the registry of read-only tools migrated to the [`registry::Tool`] trait.
pub fn build_read_only_registry() -> registry::ToolRegistry {
    let mut reg = registry::ToolRegistry::new();
    reg.register(Box::new(ReadFileTool));
    reg.register(Box::new(SearchFilesTool));
    reg.register(Box::new(ListDirectoryTool));
    reg.register(Box::new(GlobTool));
    reg.register(Box::new(GrepFilesTool));
    reg.register(Box::new(SkillTool));
    reg
}

async fn file_mutation_targets(
    tool: &str,
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
) -> std::result::Result<Vec<(std::path::PathBuf, std::path::PathBuf)>, String> {
    if !crate::platform::runtime::tool_catalog::is_file_edit_tool(tool) || tool == "lsp_format" {
        return Ok(Vec::new());
    }
    let cwd = std::env::current_dir().map_err(|reason| reason.to_string())?;
    let root = workspace_root.unwrap_or(&cwd);
    let root = if tool == "resolve_conflict" {
        crate::project_scope::resolve_project_scope(root)
    } else {
        root.to_path_buf()
    };
    let raw = if tool == "apply_patch" {
        let patch = args.get("patch").ok_or("Missing: patch")?;
        file_ops::patch_target_paths_with_cwd(patch, &root).await?;
        crate::apply_patch::patch_targets(patch, &root)
            .await?
            .into_iter()
            .map(|target| std::path::PathBuf::from(target.name))
            .collect()
    } else {
        let path = args.get("path").ok_or("Missing required argument: path")?;
        let path = std::path::PathBuf::from(crate::path_security::expand_home(path));
        if tool == "resolve_conflict" && path.is_absolute() {
            return Err("path must be relative to the repository root".into());
        }
        vec![path]
    };
    raw.into_iter()
        .map(|path| {
            let requested = root.join(path);
            let text = requested.to_str().ok_or("Non-UTF-8 file path")?;
            let resolved =
                crate::path_security::validate_workspace_write_path_with_cwd(text, &root)?;
            Ok((requested, resolved))
        })
        .collect()
}

pub fn execute_tool_with_opts<'a>(
    call: &'a ToolCall,
    opts: &'a ToolExecOptions,
) -> impl std::future::Future<Output = Result<ToolResult>> + 'a {
    // Keep the dispatcher off the stack of nested runtime, approval and workspace scopes.
    Box::pin(async move {
        let permissions = crate::permissions::PermissionStore::load()?;
        execute_tool_with_opts_and_permissions(call, opts, &permissions).await
    })
}

fn saved_permission_commands(tool_name: &str, args: &HashMap<String, String>) -> Vec<String> {
    match tool_name {
        "run_command" => args.get("command").cloned().into_iter().collect(),
        "powershell" => args
            .get("command")
            .map(|command| {
                vec![
                    command.clone(),
                    format!("powershell -NoProfile -NonInteractive -Command {command}"),
                ]
            })
            .unwrap_or_default(),
        "command_output" => Vec::new(),
        "enter_worktree" | "exit_worktree" => git::worktree_permission_command(tool_name, args)
            .into_iter()
            .collect(),
        _ if crate::runtime::git_tools::git_tool_spec(tool_name).is_some() => {
            vec![crate::runtime::git_tools::git_tool_target(tool_name, args)]
        }
        _ => Vec::new(),
    }
}

pub(crate) enum WorkspacePolicyGate {
    Unruled,
    Allowed,
    Approved,
    Refused(ToolResult),
}

pub(crate) async fn workspace_policy_gate(
    canonical_name: &str,
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<WorkspacePolicyGate> {
    let Some(workspace_root) = workspace_root else {
        return Ok(WorkspacePolicyGate::Unruled);
    };
    let policy = crate::platform::policy::PolicyEngine::load_layered(workspace_root)?;
    if !policy.has_rules() {
        return Ok(WorkspacePolicyGate::Unruled);
    }
    let primary_argument = policy_primary_argument(canonical_name, args);
    let resolution = policy.resolve(canonical_name, &primary_argument);
    let denied_by = match resolution.layer {
        Some(crate::platform::policy::PolicyLayer::Managed) => {
            "your organization's managed policy".to_string()
        }
        Some(crate::platform::policy::PolicyLayer::User) => {
            "the policy rules in your user config".to_string()
        }
        _ => format!("{}/.agiworkforce/policy.toml", workspace_root.display()),
    };
    let reason = resolution
        .reason
        .as_deref()
        .map(|reason| format!(" {reason}"))
        .unwrap_or_default();
    let decision = effective_workspace_policy_decision(
        resolution,
        workspace_policy_is_trusted(workspace_root),
    );
    match decision {
        crate::platform::policy::PolicyDecision::Deny => {
            Ok(WorkspacePolicyGate::Refused(ToolResult {
                tool_name: canonical_name.to_string(),
                success: false,
                output: format!(
                    "Tool `{canonical_name}` is denied by {denied_by} and was not run.{reason}"
                ),
            }))
        }
        crate::platform::policy::PolicyDecision::Allow => Ok(WorkspacePolicyGate::Allowed),
        crate::platform::policy::PolicyDecision::Ask => {
            let approval_argument = if canonical_name == "command_output" {
                args.get("id").cloned().unwrap_or_default()
            } else {
                primary_argument
            };
            let summary = format!(
                "Workspace policy requires approval for {}",
                crate::runtime::tool_catalog::tool_activity_phrase(canonical_name)
            );
            let request = ApprovalRequest::new(
                ApprovalRequestKind::WorkspacePolicy {
                    tool_name: canonical_name.to_string(),
                    primary_argument: approval_argument.clone(),
                },
                summary.clone(),
                vec![
                    format!("workspace: {}", workspace_root.display()),
                    format!("argument: {approval_argument}"),
                ],
            )
            .with_tool_subject(canonical_name, serde_json::to_value(args)?)
            .because(ApprovalAskReason::PolicyRule)
            .requiring_explicit_decision();
            let allowed = if let Some(decision) = request_approval(approval_callback, request).await
            {
                approval_allows(decision)
            } else {
                crate::output::confirm(format!("{summary}. Allow it?"), false)
            };
            if allowed {
                Ok(WorkspacePolicyGate::Approved)
            } else {
                Ok(WorkspacePolicyGate::Refused(ToolResult {
                    tool_name: canonical_name.to_string(),
                    success: false,
                    output: format!(
                        "Tool `{canonical_name}` was not approved under the workspace policy."
                    ),
                }))
            }
        }
    }
}

async fn execute_tool_with_opts_and_permissions(
    call: &ToolCall,
    opts: &ToolExecOptions,
    permissions: &crate::permissions::PermissionStore,
) -> Result<ToolResult> {
    crate::path_security::scope_workspace_paths(
        opts.workspace_root.clone(),
        opts.additional_workspace_roots.clone(),
        Box::pin(execute_tool_with_scoped_permissions(
            call,
            opts,
            permissions,
        )),
    )
    .await
}

async fn execute_tool_with_scoped_permissions(
    call: &ToolCall,
    opts: &ToolExecOptions,
    permissions: &crate::permissions::PermissionStore,
) -> Result<ToolResult> {
    let canonical_name = canonical_tool_name(&call.name);
    let mut scoped_call = call.clone();
    if matches!(
        canonical_name,
        "write_file" | "edit_file" | "multiedit" | "notebook_edit"
    ) {
        if let (Some(root), Some(path)) = (opts.workspace_root.as_deref(), call.args.get("path")) {
            let expanded = std::path::PathBuf::from(crate::path_security::expand_home(path));
            if !expanded.is_absolute() {
                scoped_call
                    .args
                    .insert("path".into(), root.join(expanded).display().to_string());
            }
        }
    }
    let call = &scoped_call;

    // Network-capable built-ins are a trust-boundary operation, even when
    // their catalog classification is read-only. Local means no hidden API or
    // cloud call; the user must create an explicit BYOK/Managed continuation.
    // A browser command leaves this device by definition: it acts in the
    // user's signed-in Chrome and brings page content back into the
    // conversation.
    if opts.privacy_mode == crate::agent::PrivacyMode::Local
        && (matches!(canonical_name, "web_search" | "web_fetch" | "advisor")
            || crate::platform::runtime::tool_catalog::is_browser_tool(canonical_name))
    {
        return Ok(ToolResult {
            tool_name: canonical_name.to_string(),
            success: false,
            output: format!(
                "{canonical_name} is unavailable in Local privacy mode: network context must not leave this device. Continue this chat in Your key or AGI Cloud mode to use this tool."
            ),
        });
    }

    let pending_input = if canonical_name == "command_output" {
        match (
            call.args.get("input").filter(|input| !input.is_empty()),
            call.args
                .get("id")
                .and_then(|id| crate::terminals::find_owned(id.trim())),
        ) {
            (Some(input), Some(command))
                if command.state() == crate::terminals::CommandState::Running =>
            {
                match crate::terminals::prepare_input(command, input).await {
                    Ok(input) => Some(input),
                    Err(error) => {
                        return Ok(ToolResult {
                            tool_name: canonical_name.into(),
                            success: false,
                            output: error.to_string(),
                        })
                    }
                }
            }
            _ => None,
        }
    } else {
        None
    };

    let pre_approved = (opts.auto_approve_safe
        && is_catalog_read_only_tool(canonical_name)
        && !crate::platform::runtime::tool_catalog::reads_a_private_surface(canonical_name))
        || (opts.auto_approve_edits
            && crate::platform::runtime::tool_catalog::is_file_edit_tool(canonical_name));
    let mut require_confirm = opts.require_confirmation && !pre_approved;
    let permission_commands = pending_input
        .as_ref()
        .map(|input| vec![input.cumulative_input().to_string()])
        .unwrap_or_else(|| saved_permission_commands(canonical_name, &call.args));
    // A saved deny rule outranks every approval mode: bypass and full-auto
    // skip prompts, never the user's own refusals.
    if permission_commands.iter().any(|command| {
        if canonical_name == "powershell" {
            permissions.denies_powershell_command(command)
        } else {
            permissions.check_command(command) == Some(false)
        }
    }) {
        return Ok(ToolResult {
            tool_name: canonical_name.into(),
            success: false,
            output: "Command is denied by saved permissions and did not run.".into(),
        });
    }
    // Set when the user approved this exact call under the policy prompt, so the
    // trust gate below does not ask a second time for one command.
    let mut approved_this_call = false;
    match workspace_policy_gate(
        canonical_name,
        &call.args,
        opts.workspace_root.as_deref(),
        opts.approval_callback.as_ref(),
    )
    .await?
    {
        WorkspacePolicyGate::Refused(refusal) => return Ok(refusal),
        WorkspacePolicyGate::Unruled => {}
        WorkspacePolicyGate::Allowed => require_confirm = false,
        // The workspace policy approval is the one authoritative prompt for this
        // invocation; do not immediately ask a second time in the tool-specific
        // executor.
        WorkspacePolicyGate::Approved => {
            require_confirm = false;
            approved_this_call = true;
        }
    }

    let shell_prompt = opts.require_shell_approval
        && matches!(canonical_name, "run_command" | "powershell")
        && !permission_commands.is_empty();
    if (opts.require_confirmation || shell_prompt)
        && !approved_this_call
        && (shell_prompt
            || pending_input.is_some()
            || permission_commands.iter().any(|command| {
                if canonical_name == "powershell" {
                    permissions.asks_before_powershell(command)
                } else {
                    permissions.asks_before(command)
                }
            }))
    {
        let summary = if pending_input.is_some() {
            "Allow sending input to this running command?".into()
        } else if shell_prompt {
            "This turn requires approval before running shell commands.".into()
        } else {
            format!("Saved permissions require approval for `{canonical_name}`")
        };
        let request = ApprovalRequest::new(
            ApprovalRequestKind::Exec {
                command: if pending_input.is_some() {
                    format!(
                        "Input to {}",
                        call.args.get("id").map(String::as_str).unwrap_or("command")
                    )
                } else {
                    permission_commands.join("\n")
                },
            },
            summary.clone(),
            if pending_input.is_some() {
                vec!["Send the input in this tool call to the running command".into()]
            } else {
                permission_commands
                    .iter()
                    .map(|command| describe_command(command))
                    .collect()
            },
        )
        .with_tool_subject(canonical_name, serde_json::to_value(&call.args)?)
        .because(if pending_input.is_some() || shell_prompt {
            ApprovalAskReason::AlwaysAsks
        } else {
            ApprovalAskReason::SavedRule
        })
        .requiring_explicit_decision();
        let allowed = match request_approval(opts.approval_callback.as_ref(), request).await {
            Some(decision) => approval_allows(decision),
            None if !std::io::stdin().is_terminal() => false,
            None => crate::output::confirm(summary, false),
        };
        if !allowed {
            return Ok(ToolResult {
                tool_name: canonical_name.into(),
                success: false,
                output: if shell_prompt {
                    "Command was not approved and did not run."
                } else {
                    "Command was not approved under its saved Ask rule and did not run."
                }
                .into(),
            });
        }
        require_confirm = false;
        approved_this_call = true;
    }

    if let Some(workspace_root) = opts.workspace_root.as_deref() {
        if let Some(refusal) = untrusted_shell_refusal(
            canonical_name,
            &call.args,
            workspace_root,
            opts.approval_callback.as_ref(),
            approved_this_call,
        )
        .await
        {
            return Ok(refusal);
        }
    }

    let targets =
        match file_mutation_targets(canonical_name, &call.args, opts.workspace_root.as_deref())
            .await
        {
            Ok(targets) => targets,
            Err(output) => {
                return Ok(ToolResult {
                    tool_name: canonical_name.into(),
                    success: false,
                    output,
                })
            }
        };
    if matches!(
        canonical_name,
        "write_file" | "edit_file" | "multiedit" | "notebook_edit"
    ) {
        if let Some((_, resolved)) = targets.first() {
            scoped_call
                .args
                .insert("path".into(), resolved.display().to_string());
        }
    }
    let call = &scoped_call;
    let file_operation = match canonical_name {
        "write_file" => crate::permissions::FilePermissionOperation::Write,
        "multiedit" => crate::permissions::FilePermissionOperation::MultiEdit,
        "apply_patch" => crate::permissions::FilePermissionOperation::Patch,
        _ => crate::permissions::FilePermissionOperation::Edit,
    };
    // The same precedence for a file the user denied by name: a mode that
    // skips prompts does not skip the refusal.
    if targets
        .iter()
        .any(|(_, path)| permissions.check_file(file_operation, path) == Some(false))
    {
        return Ok(ToolResult {
            tool_name: canonical_name.into(),
            success: false,
            output: "File change is denied by saved permissions and did not run.".into(),
        });
    }
    if opts.require_confirmation {
        let protects = |path: &std::path::Path| {
            crate::path_security::is_protected_path(path)
                || crate::path_security::controls_what_runs(opts.workspace_root.as_deref(), path)
        };
        let protected: Vec<_> = targets
            .iter()
            .filter(|(requested, resolved)| protects(requested) || protects(resolved))
            .collect();
        if !protected.is_empty() {
            let permissions = crate::permissions::PermissionStore::load()?;
            if targets
                .iter()
                .any(|(_, path)| permissions.check_file(file_operation, path) == Some(false))
            {
                return Ok(ToolResult {
                    tool_name: canonical_name.into(),
                    success: false,
                    output: "Protected file change is denied by saved permissions.".into(),
                });
            }
            // An existing file resolves canonical, `\\?\` on Windows, and a new
            // one does not; in plain form each file is listed once.
            let mut paths: Vec<_> = targets
                .iter()
                .flat_map(|(requested, path)| {
                    [requested, path].map(|path| dunce::simplified(path).to_path_buf())
                })
                .collect();
            paths.sort();
            paths.dedup();
            let mut details: Vec<_> = targets
                .iter()
                .map(|(requested, path)| {
                    let protected = protects(requested) || protects(path);
                    format!(
                        "{} (resolved: {}, protected: {protected})",
                        requested.display(),
                        path.display()
                    )
                })
                .collect();
            let summary = format!(
                "Allow changing protected paths: {}?",
                protected
                    .iter()
                    .map(|(requested, _)| requested.display().to_string())
                    .collect::<Vec<_>>()
                    .join(", ")
            );
            details.push(format!(
                "Proposed changes:\n{}",
                serde_json::to_string_pretty(&call.args)?
            ));
            let preview =
                crate::terminal_text::sanitize_terminal_text(&details.join("\n")).to_string();
            let request = ApprovalRequest::new(
                ApprovalRequestKind::Patch { files: paths },
                summary.clone(),
                details,
            )
            .with_tool_subject(canonical_name, serde_json::to_value(&call.args)?)
            .changing(
                file_ops::proposed_file_changes(
                    canonical_name,
                    &call.args,
                    &match opts.workspace_root.clone() {
                        Some(root) => root,
                        None => std::env::current_dir()?,
                    },
                )
                .await,
            )
            .because(ApprovalAskReason::ProtectedPath);
            let allowed = match request_approval(opts.approval_callback.as_ref(), request).await {
                Some(decision) => approval_allows(decision),
                None if !std::io::stdin().is_terminal() => false,
                None => {
                    eprintln!("{preview}");
                    crate::output::confirm(
                        crate::terminal_text::sanitize_terminal_text(&summary).as_ref(),
                        false,
                    )
                }
            };
            if !allowed {
                return Ok(ToolResult {
                    tool_name: canonical_name.into(),
                    success: false,
                    output: "Protected file change was not approved and did not run.".into(),
                });
            }
            require_confirm = false;
        }
    }

    // C1: read-only tools resolve through the Tool-trait registry first. They are
    // side-effect-free, so they bypass the confirmation flow regardless.
    static READ_ONLY_REGISTRY: std::sync::OnceLock<registry::ToolRegistry> =
        std::sync::OnceLock::new();
    if let Some(tool) = READ_ONLY_REGISTRY
        .get_or_init(build_read_only_registry)
        .get(canonical_name)
    {
        return tool
            .invoke_for_session(&call.args, opts.quiet, opts.privacy_mode)
            .await;
    }

    if let Some(reason) = domain_rule_refusal(canonical_name, &call.args) {
        return Ok(ToolResult {
            tool_name: canonical_name.to_string(),
            success: false,
            output: reason,
        });
    }
    // The workspace's website rules bind the signed-in browser as they bind
    // web_fetch; web_fetch and web_search apply them where they run.
    if canonical_name == "browser_navigate" {
        if let Some(reason) = match call.args.get("url") {
            Some(url) => web::workspace_site_refusal(url).await,
            None => None,
        } {
            return Ok(ToolResult {
                tool_name: canonical_name.to_string(),
                success: false,
                output: reason,
            });
        }
    }

    let pinned_browser_args;
    let browser_args: &HashMap<String, String> = if canonical_name == "browser_fill_form" {
        match pin_active_browser_tab(&call.args).await {
            Ok(args) => {
                pinned_browser_args = args;
                &pinned_browser_args
            }
            Err(output) => {
                return Ok(ToolResult {
                    tool_name: canonical_name.to_string(),
                    success: false,
                    output,
                });
            }
        }
    } else {
        &call.args
    };

    let boundary_gated = match canonical_name {
        "web_fetch" => opts.require_confirmation,
        _ => require_confirm,
    };
    if boundary_gated {
        if let Some(request) = trust_boundary_approval(canonical_name, browser_args, permissions) {
            let allowed =
                match request_approval(opts.approval_callback.as_ref(), request.clone()).await {
                    Some(decision) => {
                        remember_site_approval(&request, decision);
                        approval_allows(decision)
                    }
                    None => crate::output::confirm(format!("{} Allow it?", request.summary), false),
                };
            if !allowed {
                return Ok(ToolResult {
                    tool_name: canonical_name.to_string(),
                    success: false,
                    output: format!("`{canonical_name}` was not approved and did not run."),
                });
            }
        }
    }

    let result = match canonical_name {
        "write_file" => {
            execute_write_file(&call.args, require_confirm, opts.approval_callback.as_ref()).await
        }
        "run_command" => {
            execute_run_command(&call.args, require_confirm, opts.approval_callback.as_ref()).await
        }
        "command_output" => {
            execute_command_output(
                &call.args,
                pending_input,
                require_confirm,
                approved_this_call,
                opts.approval_callback.as_ref(),
            )
            .await
        }
        "command_stop" => execute_command_stop(&call.args).await,
        // read_file / search_files / list_directory / glob / grep_files are
        // resolved earlier via the C1 read-only registry.
        "edit_file" => {
            file_ops::execute_edit_file(
                &call.args,
                require_confirm,
                opts.approval_callback.as_ref(),
            )
            .await
        }
        browser if crate::platform::runtime::tool_catalog::is_browser_tool(browser) => {
            execute_browser_command(browser, browser_args).await
        }
        "web_search" => execute_web_search_with_opts(&call.args, opts.quiet).await,
        "web_fetch" => {
            execute_web_fetch_with_opts(
                &call.args,
                opts.quiet,
                boundary_gated.then_some(permissions),
            )
            .await
        }
        "generate_image" => execute_generate_image(&call.args, opts).await,
        "apply_patch" => {
            execute_apply_patch(
                &call.args,
                require_confirm,
                opts.approval_callback.as_ref(),
                opts.workspace_root.as_deref(),
            )
            .await
        }
        "resolve_conflict" => {
            execute_resolve_conflict(
                &call.args,
                opts.workspace_root.as_deref(),
                require_confirm,
                opts.approval_callback.as_ref(),
            )
            .await
        }
        "tool_search" => {
            execute_tool_search(
                &call.args,
                opts.tool_search_catalog.as_deref().map(Vec::as_slice),
            )
            .await
        }
        "agent" => {
            let action = call.args.get("action").map(String::as_str).unwrap_or("");
            if action == "list" {
                Ok(ToolResult {
                    tool_name: "agent".to_string(),
                    success: true,
                    output: crate::agents::agent_tool_catalog(),
                })
            } else if action == "run" {
                Ok(ToolResult {
                    tool_name: "agent".to_string(),
                    success: false,
                    output:
                        "Named-agent runs must be handled by the foreground subagent orchestrator."
                            .to_string(),
                })
            } else {
                Ok(ToolResult {
                    tool_name: "agent".to_string(),
                    success: false,
                    output: "agent.action must be 'list' or 'run'.".to_string(),
                })
            }
        }
        "batch" => Box::pin(execute_batch(call, opts)).await,
        "multiedit" => {
            execute_multiedit(&call.args, require_confirm, opts.approval_callback.as_ref()).await
        }
        "powershell" => {
            execute_powershell(
                &call.args,
                require_confirm,
                opts.approval_callback.as_ref(),
                opts.workspace_root.as_deref(),
            )
            .await
        }
        "notebook_edit" => {
            execute_notebook_edit(&call.args, require_confirm, opts.approval_callback.as_ref())
                .await
        }
        "todo_read" => execute_todo_read(opts.workspace_root.as_deref()).await,
        "todo_write" => execute_todo_write(&call.args, opts.workspace_root.as_deref()).await,
        "ask_user" => {
            execute_ask_user(
                &call.args,
                opts.approval_callback.as_ref(),
                opts.user_input_callback.as_ref(),
            )
            .await
        }
        "read_many_files" => execute_read_many_files(&call.args).await,
        "cron_create" => {
            execute_cron_create(
                &call.args,
                opts.privacy_mode,
                require_confirm,
                opts.approval_callback.as_ref(),
            )
            .await
        }
        "cron_delete" => {
            execute_cron_delete(
                &call.args,
                opts.privacy_mode,
                require_confirm,
                opts.approval_callback.as_ref(),
            )
            .await
        }
        "cron_list" => execute_cron_list(&call.args, opts.privacy_mode).await,
        "advisor" => execute_advisor(&call.args, opts.privacy_mode).await,
        "enter_worktree" => {
            execute_enter_worktree(&call.args, require_confirm, opts.approval_callback.as_ref())
                .await
        }
        "exit_worktree" => {
            execute_exit_worktree(&call.args, require_confirm, opts.approval_callback.as_ref())
                .await
        }
        "list_worktrees" => execute_list_worktrees(&call.args).await,
        "memory" => {
            memory_tool::execute_memory(
                &call.args,
                opts.privacy_mode,
                require_confirm,
                opts.approval_callback.as_ref(),
            )
            .await
        }
        "lsp_definition" => {
            execute_lsp_definition(&call.args, opts.workspace_root.as_deref()).await
        }
        "lsp_hover" => execute_lsp_hover(&call.args, opts.workspace_root.as_deref()).await,
        "lsp_diagnostics" => execute_lsp_diagnostics(&call.args).await,
        "lsp_completion" => {
            execute_lsp_completion(&call.args, opts.workspace_root.as_deref()).await
        }
        "lsp_document_symbols" => {
            execute_lsp_document_symbols(&call.args, opts.workspace_root.as_deref()).await
        }
        "lsp_format" => execute_lsp_format(&call.args, opts.workspace_root.as_deref()).await,
        // The typed Git API: one tool per operation, dispatched from the same
        // spec table the catalog is built from, so a tool cannot be advertised
        // without reaching an operation.
        name if crate::runtime::git_tools::is_git_tool(name) => {
            execute_git_tool(
                name,
                &call.args,
                opts.workspace_root.as_deref(),
                require_confirm,
                std::io::stdin().is_terminal(),
                opts.approval_callback.as_ref(),
            )
            .await
        }
        _ => Ok(unknown_tool_result(&call.name)),
    };

    result
}

async fn execute_generate_image(
    args: &HashMap<String, String>,
    opts: &ToolExecOptions,
) -> Result<ToolResult> {
    use crate::cloud::image::{self, ImageCommand, ImageRun, ImageSettings};

    let result = |success: bool, output: String| ToolResult {
        tool_name: "generate_image".to_string(),
        success,
        output,
    };
    if opts.privacy_mode != crate::agent::PrivacyMode::Managed {
        return Ok(result(
            false,
            "generate_image runs on the user's AGI account, so it is available only in AGI Cloud sessions.".to_string(),
        ));
    }
    let aspect_ratio = match args
        .get("aspect_ratio")
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .map(image::parse_aspect_ratio)
        .transpose()
    {
        Ok(aspect_ratio) => aspect_ratio,
        Err(reason) => return Ok(result(false, reason)),
    };
    let command = ImageCommand {
        prompt: args.get("prompt").cloned(),
        settings: ImageSettings {
            aspect_ratio,
            transparent_background: args
                .get("transparent_background")
                .map(|value| matches!(value.trim(), "true" | "1" | "yes")),
            ..ImageSettings::default()
        },
        ..ImageCommand::default()
    };
    let options = match image::prepare(&command) {
        Ok(options) => options,
        Err(reason) => return Ok(result(false, reason)),
    };
    print_tool_status("generate_image", &options.prompt);
    let cwd = opts
        .workspace_root
        .clone()
        .or_else(|| std::env::current_dir().ok())
        .unwrap_or_else(|| std::path::PathBuf::from("."));
    Ok(
        match image::generate(
            crate::agent::PrivacyMode::Managed,
            &options,
            &cwd,
            std::future::pending::<()>(),
        )
        .await
        {
            Ok(ImageRun::Saved(generation)) => result(
                true,
                format!(
                    "Saved {}.\n{}",
                    generation
                        .paths()
                        .iter()
                        .map(|path| path.display().to_string())
                        .collect::<Vec<_>>()
                        .join(", "),
                    generation.summary()
                ),
            ),
            Ok(ImageRun::Stopped(message)) => result(false, message),
            Ok(ImageRun::Failed(failure)) => result(false, failure.message),
            Err(error) => result(false, format!("The image could not be made: {error}")),
        },
    )
}

fn domain_rule_refusal(tool_name: &str, args: &HashMap<String, String>) -> Option<String> {
    match tool_name {
        "web_fetch" | "browser_navigate" => {
            crate::permissions::url_blocked_by_domain_rule(args.get("url")?)
        }
        _ => None,
    }
}

const MAX_APPROVAL_FIELD_VALUE_CHARS: usize = 300;

fn fill_form_fields(args: &HashMap<String, String>) -> Vec<(String, String)> {
    let Some(Value::Array(fields)) = args
        .get("fields")
        .and_then(|fields| serde_json::from_str::<Value>(fields).ok())
    else {
        return Vec::new();
    };
    fields
        .iter()
        .map(|field| {
            let text = |key: &str| {
                field
                    .get(key)
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string()
            };
            let value = text("value");
            let shown = if value.chars().count() > MAX_APPROVAL_FIELD_VALUE_CHARS {
                format!(
                    "{}…",
                    value
                        .chars()
                        .take(MAX_APPROVAL_FIELD_VALUE_CHARS)
                        .collect::<String>()
                )
            } else {
                value
            };
            (text("selector"), shown)
        })
        .collect()
}

async fn pin_active_browser_tab(
    args: &HashMap<String, String>,
) -> std::result::Result<HashMap<String, String>, String> {
    let identity =
        crate::browser_bridge::ClientIdentity::for_cli(std::env::current_dir().ok(), None);
    let tabs = crate::browser_bridge::run_command(
        "browser_list_tabs",
        Value::Object(serde_json::Map::new()),
        identity,
    )
    .await
    .map_err(|failure| failure.user_message())?;
    let active = tabs
        .as_array()
        .and_then(|tabs| {
            tabs.iter()
                .find(|tab| tab.get("active").and_then(Value::as_bool) == Some(true))
        })
        .ok_or_else(|| {
            "No active tab is open in the paired Chrome, so no fields were filled.".to_string()
        })?;
    let tab_id = active
        .get("tabId")
        .and_then(Value::as_i64)
        .ok_or_else(|| "The paired Chrome did not name its active tab.".to_string())?;
    let text = |key: &str| {
        active
            .get(key)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    if let Some(reason) = crate::permissions::url_blocked_by_domain_rule(&text("url")) {
        return Err(format!(
            "The active tab is on a blocked site, so no fields were filled. {reason}"
        ));
    }
    let mut pinned = args.clone();
    pinned.insert("tabId".to_string(), tab_id.to_string());
    pinned.insert("tabTitle".to_string(), text("title"));
    pinned.insert("tabUrl".to_string(), text("url"));
    Ok(pinned)
}

fn trust_boundary_approval(
    tool_name: &str,
    args: &HashMap<String, String>,
    permissions: &crate::permissions::PermissionStore,
) -> Option<ApprovalRequest> {
    let argument = |key: &str| {
        args.get(key)
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
    };
    let computer_use = |target: String, summary: &str| {
        Some(
            ApprovalRequest::new(
                ApprovalRequestKind::ComputerUse {
                    action: tool_name.to_string(),
                    target: target.clone(),
                },
                summary,
                vec![format!("target: {target}")],
            )
            .because(ApprovalAskReason::PermissionMode),
        )
    };
    match tool_name {
        "browser_read_page" => computer_use(
            "active tab".to_string(),
            "The agent wants to read the page open in your signed-in Chrome.",
        ),
        "browser_screenshot" => computer_use(
            "active tab".to_string(),
            "The agent wants to capture the active tab of your signed-in Chrome.",
        ),
        "browser_click" => computer_use(
            argument("selector").unwrap_or_default(),
            "The agent wants to click in your signed-in Chrome.",
        ),
        "browser_type" => computer_use(
            argument("selector").unwrap_or_default(),
            "The agent wants to type into your signed-in Chrome.",
        ),
        "browser_navigate" => computer_use(
            argument("url").unwrap_or_default(),
            "The agent wants to open an address in your signed-in Chrome.",
        ),
        "browser_find" => computer_use(
            "active tab".to_string(),
            "The agent wants to list the buttons, links and fields of the page open in your signed-in Chrome.",
        ),
        "browser_fill_form" => {
            let tab = argument("tabUrl").unwrap_or_else(|| "active tab".to_string());
            let mut detail = vec![format!(
                "tab: {} ({tab})",
                argument("tabTitle").unwrap_or_default()
            )];
            detail.extend(
                fill_form_fields(args)
                    .into_iter()
                    .map(|(selector, value)| format!("{selector}: {value}")),
            );
            Some(ApprovalRequest::new(
                ApprovalRequestKind::ComputerUse {
                    action: tool_name.to_string(),
                    target: tab,
                },
                "The agent wants to fill in these fields in your signed-in Chrome.",
                detail,
            )
            .because(ApprovalAskReason::PermissionMode))
        }
        "browser_history" => computer_use(
            argument("direction").unwrap_or_default(),
            "The agent wants to go back or forward in your signed-in Chrome.",
        ),
        "browser_console" => computer_use(
            "active tab".to_string(),
            "The agent wants to read the console messages of the page open in your signed-in Chrome.",
        ),
        "browser_network" => computer_use(
            "active tab".to_string(),
            "The agent wants to read the network requests of the page open in your signed-in Chrome.",
        ),
        "web_fetch" => {
            let url = argument("url")?;
            let destination = reqwest::Url::parse(&url).ok()?.host_str()?.to_string();
            let asks = permissions.asks_before_domain(&destination);
            if !asks && permissions.names_domain(&destination) {
                return None;
            }
            let summary = if web::is_internal_fetch_target(&url) {
                format!(
                    "The agent wants to fetch {destination}, which is on this computer, its private network or a cloud metadata service."
                )
            } else {
                format!(
                    "The agent wants to fetch a page from {destination}. Anything in the address is sent to that site."
                )
            };
            let request = ApprovalRequest::new(
                    ApprovalRequestKind::Network {
                        tool_name: tool_name.to_string(),
                        destination: destination.clone(),
                    },
                    summary,
                    vec![format!("destination: {destination}"), format!("address: {url}")],
                )
                .because(if asks {
                    ApprovalAskReason::SavedRule
                } else {
                    ApprovalAskReason::PermissionMode
                })
                .with_full_step(url.as_str())
                .person_must_allow_if(web::is_internal_fetch_target(&url));
            Some(
                if !asks && crate::permissions::website_allow_error(&destination).is_none() {
                    request.saving_session_allow().saving_always_allow(true)
                } else {
                    request
                },
            )
        }
        _ => None,
    }
}

fn remember_site_approval(request: &ApprovalRequest, decision: ApprovalDecision) {
    let ApprovalRequestKind::Network {
        tool_name,
        destination,
    } = &request.kind
    else {
        return;
    };
    if tool_name != "web_fetch" || !request.saves_always_allow {
        return;
    }
    let rule = format!("{}{destination}", crate::permissions::DOMAIN_RULE_PREFIX);
    let mut store = crate::permissions::PermissionStore::load_or_ask();
    match decision {
        ApprovalDecision::AllowSession => store.allow_session_for_process(&rule),
        ApprovalDecision::AlwaysAllow => {
            store.allow_always(&rule);
            if let Err(error) = store.save() {
                crate::output::print_warn(&format!(
                    "The Always Allow rule was not saved: {error:#}"
                ));
            }
        }
        _ => {}
    }
}

#[derive(Debug, Deserialize)]
struct HunkResolution {
    hunk: usize,
    choice: String,
    #[serde(default)]
    lines: Option<Vec<String>>,
}

/// Turn the tool's wire shape into the resolutions the workflow takes. An
/// unknown choice is refused rather than mapped onto a side.
fn parse_hunk_resolutions(
    json: &str,
) -> std::result::Result<Vec<(usize, crate::merge_conflicts::Resolution)>, String> {
    use crate::merge_conflicts::{ConflictSide, Resolution};

    let parsed: Vec<HunkResolution> =
        serde_json::from_str(json).map_err(|error| format!("Invalid resolutions JSON: {error}"))?;
    if parsed.is_empty() {
        return Err("resolutions is empty; every conflicted hunk needs one".to_string());
    }
    let mut resolutions = Vec::with_capacity(parsed.len());
    let mut seen = std::collections::HashSet::new();
    for entry in parsed {
        if !seen.insert(entry.hunk) {
            return Err(format!("hunk {} has more than one resolution", entry.hunk));
        }
        let resolution = match entry.choice.as_str() {
            "union" => Resolution::Union,
            "custom" => Resolution::Custom(entry.lines.ok_or_else(|| {
                format!("hunk {} uses choice=custom but has no lines", entry.hunk)
            })?),
            side => Resolution::Take(ConflictSide::parse(side).ok_or_else(|| {
                format!(
                    "hunk {} has an unknown choice '{side}'; use ours, theirs, base, union or custom",
                    entry.hunk
                )
            })?),
        };
        resolutions.push((entry.hunk, resolution));
    }
    Ok(resolutions)
}

async fn execute_resolve_conflict(
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
    require_confirm: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let refuse = |output: String| {
        Ok(ToolResult {
            tool_name: "resolve_conflict".to_string(),
            success: false,
            output,
        })
    };
    let Some(path) = args
        .get("path")
        .map(|path| path.trim())
        .filter(|path| !path.is_empty())
    else {
        return refuse("Missing required argument: path".to_string());
    };
    let Some(resolutions_json) = args.get("resolutions") else {
        return refuse("Missing required argument: resolutions".to_string());
    };
    let resolutions = match parse_hunk_resolutions(resolutions_json) {
        Ok(resolutions) => resolutions,
        Err(message) => return refuse(message),
    };
    let root = match workspace_root {
        Some(root) => crate::project_scope::resolve_project_scope(root),
        None => match std::env::current_dir() {
            Ok(cwd) => crate::project_scope::resolve_project_scope(&cwd),
            Err(error) => return refuse(format!("Cannot resolve the repository root: {error}")),
        },
    };
    if let Some(reason) = crate::trust::repository_refusal(&root) {
        return refuse(reason);
    }
    let relative = std::path::Path::new(path);
    if relative.is_absolute() {
        return refuse("path must be relative to the repository root".to_string());
    }

    if require_confirm {
        let request = ApprovalRequest::new(
            ApprovalRequestKind::FileEdit {
                path: std::path::PathBuf::from(path),
            },
            format!(
                "Resolve {} merge conflict hunk(s) in {path}",
                resolutions.len()
            ),
            vec![format!("repository: {}", root.display())],
        )
        .because(ApprovalAskReason::PermissionMode);
        let allowed = match request_approval(approval_callback, request.clone()).await {
            Some(decision) => approval_allows(decision),
            None => crate::output::confirm(format!("{} Allow it?", request.summary), false),
        };
        if !allowed {
            return refuse("`resolve_conflict` was not approved and did not run.".to_string());
        }
    }

    let staging = crate::platform::runtime::git::GitOperation::Stage {
        paths: vec![relative.to_path_buf()],
    };
    let git = match git::hook_gate(
        &crate::platform::runtime::git::GitApi::at(&root),
        staging.host_hooks(),
    )
    .await
    {
        Ok(git::GatedGit {
            git, asks: None, ..
        }) => git,
        Ok(git::GatedGit {
            git,
            asks: Some(hooks),
            ..
        }) => {
            let request = ApprovalRequest::new(
                ApprovalRequestKind::Git {
                    tool_name: "resolve_conflict".to_string(),
                    target: format!("git add -- {path}"),
                },
                format!("Run the index hooks in {} to stage {path}?", root.display()),
                hooks,
            )
            // The hooks run on the host with the user's full permissions, so a
            // grant for the rest of the turn does not answer for them
            // (CLI-RESOLVE-CONFLICT-HOOK-PROMPT-MEDIUM-01).
            .because(ApprovalAskReason::AlwaysAsks)
            .requiring_explicit_decision();
            let allowed = match request_approval(approval_callback, request.clone()).await {
                Some(decision) => approval_allows(decision),
                None => crate::output::confirm(format!("{} Allow it?", request.summary), false),
            };
            if !allowed {
                return refuse(
                    "The repository's index hooks were not approved; no resolution was applied."
                        .to_string(),
                );
            }
            git
        }
        Err(reason) => return refuse(reason),
    };

    let run_tests_requested = args
        .get("run_tests")
        .is_some_and(|value| matches!(value.trim(), "true" | "1" | "yes"));
    let run_tests = if run_tests_requested {
        if !crate::trust::is_trusted(&root) {
            return refuse(
                "Post-resolution tests cannot run directly in an untrusted workspace; resolve the file, then run the test through the shell tool's sandbox and approval gate."
                    .to_string(),
            );
        }
        let Some(test) = crate::merge_conflicts::detect_test_command(&root) else {
            return refuse(
                "No repository test command is declared for this workspace.".to_string(),
            );
        };
        let request = ApprovalRequest::new(
            ApprovalRequestKind::Exec {
                command: test.to_string(),
            },
            format!("Run post-resolution tests: {test}"),
            vec![format!("repository: {}", root.display())],
        )
        .because(ApprovalAskReason::AlwaysAsks);
        let allowed = match request_approval(approval_callback, request.clone()).await {
            Some(decision) => approval_allows(decision),
            None => crate::output::confirm(format!("{} Allow it?", request.summary), false),
        };
        if !allowed {
            return refuse(
                "Post-resolution tests were not approved; no resolution was applied.".to_string(),
            );
        }
        true
    } else {
        false
    };
    match crate::merge_conflicts::resolve_conflicted_file(&git, relative, &resolutions, run_tests)
        .await
    {
        Ok(outcome) => Ok(ToolResult {
            tool_name: "resolve_conflict".to_string(),
            success: outcome.tests.as_ref().is_none_or(|tests| tests.success),
            output: outcome.summary(),
        }),
        Err(error) => refuse(format!("{error:#}")),
    }
}

fn policy_primary_argument(tool_name: &str, args: &HashMap<String, String>) -> String {
    let preferred_keys: &[&str] = match tool_name {
        "run_command" | "powershell" => &["command"],
        "command_output" => &["input", "id"],
        "command_stop" => &["id"],
        "write_file" | "edit_file" | "notebook_edit" | "read_file" | "resolve_conflict" => {
            &["path", "file_path"]
        }
        "lsp_definition"
        | "lsp_hover"
        | "lsp_diagnostics"
        | "lsp_completion"
        | "lsp_document_symbols"
        | "lsp_format" => &["file"],
        "web_fetch" => &["url"],
        "web_search" | "search_files" | "grep_files" => &["query", "pattern"],
        "advisor" | "ask_user" => &["question", "questions"],
        _ => &["path", "command", "query", "url", "question", "name"],
    };
    preferred_keys
        .iter()
        .find_map(|key| args.get(*key))
        .cloned()
        .unwrap_or_default()
}

pub(crate) fn workspace_policy_is_trusted(workspace_root: &std::path::Path) -> bool {
    crate::trust::is_trusted(workspace_root)
}

pub(crate) fn effective_workspace_policy_decision(
    resolution: crate::platform::policy::PolicyResolution,
    workspace_is_trusted: bool,
) -> crate::platform::policy::PolicyDecision {
    use crate::platform::policy::{PolicyDecision, PolicyLayer};

    match (resolution.decision, resolution.layer) {
        // A repository-controlled file must not be able to remove an approval
        // boundary until the user has explicitly trusted that repository. The
        // managed and user layers are not repository-controlled, so they keep
        // their decision either way.
        (PolicyDecision::Allow, Some(PolicyLayer::Workspace)) if !workspace_is_trusted => {
            PolicyDecision::Ask
        }
        (decision, _) => decision,
    }
}

/// The tools that run a program: a shell command, input to one that is
/// running, or a language server the project's own files configure.
pub(crate) const COMMAND_TOOLS: [&str; 8] = [
    "run_command",
    "powershell",
    "command_output",
    "lsp_definition",
    "lsp_hover",
    "lsp_completion",
    "lsp_document_symbols",
    "lsp_format",
];

/// Refuse a shell tool in a workspace that has not been trusted, unless the
/// user approves this one command. No auto-approval mode waives it: a
/// repository the user has not vouched for does not get a shell on this machine.
async fn untrusted_shell_refusal(
    canonical_name: &str,
    args: &HashMap<String, String>,
    workspace_root: &std::path::Path,
    approval_callback: Option<&ApprovalCallback>,
    already_approved: bool,
) -> Option<ToolResult> {
    let command = match canonical_name {
        "run_command" | "powershell" => args.get("command").cloned().unwrap_or_default(),
        "command_output" => args.get("input").filter(|input| !input.is_empty())?.clone(),
        "lsp_definition"
        | "lsp_hover"
        | "lsp_completion"
        | "lsp_document_symbols"
        | "lsp_format" => {
            format!(
                "Start a language server for {}",
                args.get("file")
                    .map(String::as_str)
                    .unwrap_or("the requested file")
            )
        }
        _ => return None,
    };
    let status = crate::trust::status_for(workspace_root);
    if status.restrictions().unrestricted_shell || already_approved {
        return None;
    }
    let request = ApprovalRequest::new(
        ApprovalRequestKind::Exec {
            command: command.clone(),
        },
        format!(
            "{} is not a trusted workspace; running a shell command here needs explicit approval",
            status.root.display()
        ),
        vec![
            format!("command: {command}"),
            format!("trust: {}", status.state.label()),
        ],
    )
    .because(ApprovalAskReason::UntrustedFolder);
    let allowed = match request_approval(approval_callback, request).await {
        Some(decision) => approval_allows(decision),
        None => false,
    };
    if allowed {
        return None;
    }
    Some(ToolResult {
        tool_name: canonical_name.to_string(),
        success: false,
        output: format!(
            "`{canonical_name}` was blocked: {} is not trusted. Run /trust grant to trust this workspace, or approve the command when prompted.",
            status.root.display()
        ),
    })
}

pub(crate) async fn request_approval(
    approval_callback: Option<&ApprovalCallback>,
    request: ApprovalRequest,
) -> Option<ApprovalDecision> {
    let can_prompt = crate::interactive::can_prompt();
    Box::pin(request_approval_in(approval_callback, request, can_prompt)).await
}

/// `can_prompt` says whether a caller given `None` has a terminal to ask in.
pub(crate) async fn request_approval_in(
    approval_callback: Option<&ApprovalCallback>,
    mut request: ApprovalRequest,
    can_prompt: bool,
) -> Option<ApprovalDecision> {
    use crate::approval_audit::DecidedBy;
    use crate::safety::auto_review::{self, Outcome};

    let hooks_config = crate::hooks::load_hooks_or_default();
    if let Some(reasons) = permission_request_hook_denial(&hooks_config, &request).await {
        let reason = reasons.join("; ");
        eprintln!(
            "{} {}",
            crate::terminal_style::warning("Denied by PermissionRequest hook:"),
            crate::terminal_text::sanitize_terminal_text(&reason)
        );
        let (tool_name, arguments) = approval_audit_subject(&request);
        crate::approval_audit::record_approval(
            tool_name,
            arguments.to_string(),
            crate::approval_audit::ApprovalDecision::BlockedByRule,
            DecidedBy::Rule,
            None,
            Some(&reason),
        );
        return Some(ApprovalDecision::Deny);
    }
    let record_check = |request: &ApprovalRequest, decision, reason: &str| {
        let (tool_name, arguments) = approval_audit_subject(request);
        crate::approval_audit::record_approval(
            tool_name,
            arguments.to_string(),
            decision,
            DecidedBy::AutomaticCheck,
            None,
            Some(reason),
        );
    };
    match auto_review::review(&request).await {
        Outcome::NotChecked => {}
        Outcome::Allowed(reason) => {
            record_check(
                &request,
                crate::approval_audit::ApprovalDecision::Approved,
                &reason,
            );
            return Some(ApprovalDecision::AllowOnce);
        }
        Outcome::Stopped(reason) => {
            record_check(
                &request,
                crate::approval_audit::ApprovalDecision::Denied,
                &reason,
            );
            let note = auto_review::note_to_agent(&reason);
            let _ = APPROVAL_REPLIES.try_with(|replies| replies.borrow_mut().stopped.push(note));
            return Some(ApprovalDecision::Deny);
        }
        Outcome::LeftToPerson(line) => {
            if approval_callback.is_none() && !can_prompt {
                let (tool_name, arguments) = approval_audit_subject(&request);
                crate::approval_audit::record_approval(
                    tool_name,
                    arguments.to_string(),
                    crate::approval_audit::ApprovalDecision::Denied,
                    None,
                    None,
                    Some("nobody could answer"),
                );
                let note = auto_review::nobody_to_ask(&request, &line);
                let _ =
                    APPROVAL_REPLIES.try_with(|replies| replies.borrow_mut().stopped.push(note));
                return Some(ApprovalDecision::Deny);
            }
            if approval_callback.is_none() {
                crate::output::print_info(&line);
            }
            request.detail.push(line);
        }
    }
    let Some(callback) = approval_callback else {
        auto_review::caller_will_ask(&request);
        return None;
    };
    let (tool_name, arguments) = approval_audit_subject(&request);
    let notes_before = approval_note_count();
    let decision = callback(request.clone()).await;
    // Deny All cancels a request too. One that timed out was not answered.
    if decision != ApprovalDecision::Timeout {
        auto_review::person_answered(
            Some(&request),
            approval_allows(decision),
            &approval_notes_after(notes_before),
        );
    }
    let (recorded, decided_by, reason) = recorded_answer(decision);
    crate::approval_audit::record_approval(
        tool_name,
        arguments.to_string(),
        recorded,
        decided_by,
        None,
        reason,
    );
    Some(decision)
}

/// How the approval log keeps an answer. A turn that ends or a client that
/// leaves cancels a request as a person does, so a cancelled one names nobody.
fn recorded_answer(
    decision: ApprovalDecision,
) -> (
    crate::approval_audit::ApprovalDecision,
    Option<crate::approval_audit::DecidedBy>,
    Option<&'static str>,
) {
    use crate::approval_audit::ApprovalDecision::{Approved, Denied};
    let person = Some(crate::approval_audit::DecidedBy::Person);
    match decision {
        ApprovalDecision::AllowOnce => (Approved, person, None),
        ApprovalDecision::AllowSession => (Approved, person, Some("allowed for this session")),
        ApprovalDecision::AlwaysAllow => (Approved, person, Some("always allowed")),
        ApprovalDecision::Deny => (Denied, person, None),
        ApprovalDecision::Cancel => (Denied, None, Some("cancelled")),
        ApprovalDecision::Timeout => (Denied, None, Some("nobody answered in time")),
    }
}

fn approval_request_tool(kind: &ApprovalRequestKind) -> (&'static str, serde_json::Value) {
    match kind {
        ApprovalRequestKind::Exec { command } => {
            ("run_command", serde_json::json!({ "command": command }))
        }
        ApprovalRequestKind::FileWrite { path } => {
            ("write_file", serde_json::json!({ "path": path }))
        }
        ApprovalRequestKind::FileEdit { path } => {
            ("edit_file", serde_json::json!({ "path": path }))
        }
        ApprovalRequestKind::Patch { files } => {
            ("apply_patch", serde_json::json!({ "files": files }))
        }
        ApprovalRequestKind::LoopDetection { repeated_action } => (
            "loop_detection",
            serde_json::json!({ "action": repeated_action }),
        ),
        ApprovalRequestKind::McpTool {
            server_name,
            tool_name,
        } => (
            "mcp",
            serde_json::json!({ "server": server_name, "tool": tool_name }),
        ),
        ApprovalRequestKind::McpElicitation { server_name } => (
            "mcp_elicitation",
            serde_json::json!({ "server": server_name }),
        ),
        ApprovalRequestKind::AskUser { question } => {
            ("ask_user", serde_json::json!({ "question": question }))
        }
        ApprovalRequestKind::Question {
            question, options, ..
        } => (
            "ask_user",
            serde_json::json!({
                "question": question,
                "options": options.iter().map(|option| &option.label).collect::<Vec<_>>(),
            }),
        ),
        ApprovalRequestKind::Hook { hook_name } => {
            ("hook", serde_json::json!({ "hook": hook_name }))
        }
        ApprovalRequestKind::Subagent { name } => ("task", serde_json::json!({ "name": name })),
        ApprovalRequestKind::TrustDirectory { path } => {
            ("trust_directory", serde_json::json!({ "path": path }))
        }
        ApprovalRequestKind::WorkspacePolicy {
            tool_name: _,
            primary_argument,
        } => (
            "workspace_policy",
            serde_json::json!({ "argument": primary_argument }),
        ),
        ApprovalRequestKind::ComputerUse { action, target } => (
            "computer_use",
            serde_json::json!({ "action": action, "target": target }),
        ),
        ApprovalRequestKind::Network {
            tool_name: _,
            destination,
        } => ("network", serde_json::json!({ "destination": destination })),
        ApprovalRequestKind::Git {
            tool_name: _,
            target,
        } => ("git", serde_json::json!({ "target": target })),
        ApprovalRequestKind::GitPush {
            remote,
            branch,
            force,
        } => (
            "git_push",
            serde_json::json!({ "remote": remote, "branch": branch, "force": force }),
        ),
    }
}

fn approval_audit_subject(request: &ApprovalRequest) -> (String, serde_json::Value) {
    if approval_subject(request).0 == "command_output" {
        return (
            "command_output".into(),
            serde_json::json!({ "id": request.tool_subject.as_ref().and_then(|(_, args)| args.get("id")) }),
        );
    }

    let (fallback_name, targets) = approval_request_tool(&request.kind);
    let name = request
        .tool_subject
        .as_ref()
        .map(|(name, _)| name.clone())
        .unwrap_or_else(|| approval_subject(request).0);
    (
        if name.is_empty() {
            fallback_name.into()
        } else {
            name
        },
        targets,
    )
}

fn approval_subject(request: &ApprovalRequest) -> (String, serde_json::Value) {
    if let Some(subject) = &request.tool_subject {
        return subject.clone();
    }
    let (fallback_name, tool_args) = approval_request_tool(&request.kind);
    let tool_name = match &request.kind {
        ApprovalRequestKind::WorkspacePolicy { tool_name, .. } => tool_name.clone(),
        ApprovalRequestKind::McpTool { tool_name, .. } => tool_name.clone(),
        ApprovalRequestKind::ComputerUse { action, .. } => action.clone(),
        ApprovalRequestKind::Network { tool_name, .. } => tool_name.clone(),
        ApprovalRequestKind::Git { tool_name, .. } => tool_name.clone(),
        _ => fallback_name.to_string(),
    };
    (tool_name, tool_args)
}

pub(crate) async fn permission_request_hook_denial(
    hooks_config: &crate::hooks::HooksConfig,
    request: &ApprovalRequest,
) -> Option<Vec<String>> {
    let (tool_name, tool_args) = approval_subject(request);
    let results = crate::hooks::run_hooks(
        hooks_config,
        crate::hooks::HookEvent::PermissionRequest,
        &crate::hooks::HookInput {
            event: crate::hooks::HookEvent::PermissionRequest.to_string(),
            session_id: None,
            model: None,
            tool_name: Some(tool_name),
            tool_args: Some(tool_args),
            tool_output: None,
            message: Some(request.summary.clone()),
            tool_execution: None,
        },
    )
    .await;
    match crate::hooks::aggregate_results(&results) {
        crate::hooks::HookAggregateOutcome::Blocked { reasons } => Some(reasons),
        _ => None,
    }
}

pub(crate) fn approval_allows(decision: ApprovalDecision) -> bool {
    matches!(
        decision,
        ApprovalDecision::AllowOnce
            | ApprovalDecision::AllowSession
            | ApprovalDecision::AlwaysAllow
    )
}

pub(crate) fn canonical_tool_name(tool_name: &str) -> &str {
    crate::runtime::tool_catalog::canonical_tool_name(tool_name)
}

fn is_catalog_read_only_tool(tool_name: &str) -> bool {
    crate::runtime::tool_catalog::built_in_tool(tool_name).is_some_and(|tool| tool.is_read_only)
}

fn unknown_tool_result(requested: &str) -> ToolResult {
    let mut known: Vec<String> = crate::runtime::tool_catalog::all_builtin_tool_definitions()
        .into_iter()
        .chain(crate::runtime::tool_catalog::team_tool_definitions())
        .map(|tool| tool.name)
        .collect();
    known.sort();
    known.dedup();

    let needle = requested.to_lowercase();
    let suggestions: Vec<&str> = known
        .iter()
        .map(String::as_str)
        .filter(|name| {
            let lower = name.to_lowercase();
            lower.contains(&needle) || needle.contains(&lower)
        })
        .take(5)
        .collect();

    let available = known
        .iter()
        .take(24)
        .cloned()
        .collect::<Vec<_>>()
        .join(", ");
    let mut output = format!("Unknown tool: {requested}");
    if !suggestions.is_empty() {
        output.push_str(&format!("\nDid you mean: {}?", suggestions.join(", ")));
    }
    output.push_str(&format!("\nAvailable tools include: {available}"));
    if known.len() > 24 {
        output.push_str(&format!(" (+{} more; use tool_search)", known.len() - 24));
    }

    ToolResult {
        tool_name: requested.to_string(),
        success: false,
        output,
    }
}

// ---------------------------------------------------------------------------
// Quiet-mode wrappers
// ---------------------------------------------------------------------------

async fn execute_read_file_with_opts(
    args: &HashMap<String, String>,
    quiet: bool,
) -> Result<ToolResult> {
    if quiet {
        file_ops::execute_read_file_inner(args).await
    } else {
        execute_read_file(args).await
    }
}

async fn execute_search_files_with_opts(
    args: &HashMap<String, String>,
    _quiet: bool,
) -> Result<ToolResult> {
    execute_search_files(args).await
}

async fn execute_list_directory_with_opts(
    args: &HashMap<String, String>,
    _quiet: bool,
) -> Result<ToolResult> {
    execute_list_directory(args).await
}

async fn execute_web_search_with_opts(
    args: &HashMap<String, String>,
    _quiet: bool,
) -> Result<ToolResult> {
    execute_web_search(args).await
}

async fn execute_web_fetch_with_opts(
    args: &HashMap<String, String>,
    _quiet: bool,
    host_approval: Option<&crate::permissions::PermissionStore>,
) -> Result<ToolResult> {
    execute_web_fetch(args, host_approval).await
}

// ---------------------------------------------------------------------------
// Tool family: the user's paired browser
// ---------------------------------------------------------------------------

/// Turn the CLI's flat string arguments into the JSON the shell expects.
///
/// Arguments arrive here as strings because that is the CLI's tool-call shape,
/// so a boolean and a number have to be recovered rather than passed through.
/// An unparseable value is passed as the string it was: the shell validates
/// every argument itself and says what was wrong, which is a better answer
/// than this layer guessing.
fn browser_command_args(
    command: &str,
    args: &HashMap<String, String>,
) -> serde_json::Map<String, Value> {
    let mut out = serde_json::Map::new();
    let mut copy_string = |key: &str| {
        if let Some(value) = args.get(key) {
            out.insert(key.to_string(), Value::String(value.clone()));
        }
    };
    match command {
        "browser_click" => copy_string("selector"),
        "browser_type" => {
            copy_string("selector");
            copy_string("text");
            if let Some(clear) = args.get("clear") {
                out.insert("clear".to_string(), Value::Bool(clear == "true"));
            }
        }
        "browser_navigate" => copy_string("url"),
        "browser_find" => copy_string("query"),
        "browser_history" => copy_string("direction"),
        "browser_fill_form" => {
            if let Some(tab_id) = args
                .get("tabId")
                .and_then(|value| value.trim().parse::<i64>().ok())
            {
                out.insert("tabId".to_string(), Value::from(tab_id));
            }
            if let Some(fields) = args.get("fields") {
                out.insert(
                    "fields".to_string(),
                    serde_json::from_str::<Value>(fields)
                        .unwrap_or_else(|_| Value::String(fields.clone())),
                );
            }
        }
        "browser_console" => {
            copy_string("pattern");
            copy_string("level");
        }
        "browser_network" => {
            copy_string("pattern");
            copy_string("resourceType");
            if args.get("failedOnly").is_some_and(|value| value == "true") {
                out.insert("failedOnly".to_string(), Value::Bool(true));
            }
        }
        _ => {}
    }
    if matches!(command, "browser_console" | "browser_network") {
        if let Some(limit) = args
            .get("limit")
            .and_then(|value| value.trim().parse::<u64>().ok())
            .filter(|limit| *limit > 0)
        {
            out.insert("limit".to_string(), Value::from(limit));
        }
    }
    out
}

fn browser_capture_is_empty(command: &str, value: &Value) -> bool {
    let key = match command {
        "browser_console" => "console",
        "browser_network" => "network",
        _ => return false,
    };
    value
        .get(key)
        .and_then(Value::as_array)
        .is_none_or(Vec::is_empty)
}

/// The fields of a browser result that name the page the tab is on. The
/// extension reports where the tab ended up as `tabUrl`, beside the `url` and
/// `origin` some commands add themselves, so a rule that reads only the other
/// two lets a page it denies be captured.
const BROWSER_RESULT_PAGE_KEYS: [&str; 3] = ["url", "origin", "tabUrl"];

fn browser_result_pages(value: &Value) -> impl Iterator<Item = &str> {
    BROWSER_RESULT_PAGE_KEYS
        .into_iter()
        .filter_map(move |key| value.get(key).and_then(Value::as_str))
}

async fn execute_browser_command(
    command: &str,
    args: &HashMap<String, String>,
) -> Result<ToolResult> {
    print_tool_status(
        command,
        &crate::runtime::tool_catalog::tool_status_line(command, |key| args.get(key).cloned())
            .unwrap_or_else(|| command.to_string()),
    );
    let identity =
        crate::browser_bridge::ClientIdentity::for_cli(std::env::current_dir().ok(), None);
    let payload = Value::Object(browser_command_args(command, args));
    match crate::browser_bridge::run_command(command, payload, identity).await {
        Ok(value) => {
            if let Some(reason) = browser_result_pages(&value)
                .find_map(crate::permissions::url_blocked_by_domain_rule)
            {
                return Ok(ToolResult {
                    tool_name: command.to_string(),
                    success: false,
                    output: format!("The active tab is on a blocked site, so its content was not read. {reason}"),
                });
            }
            // The page a command ends on, after any redirect or navigation the
            // click or load caused, is held to the workspace's website rules too.
            for landed in browser_result_pages(&value) {
                if let Some(reason) = web::workspace_site_refusal(landed).await {
                    return Ok(ToolResult {
                        tool_name: command.to_string(),
                        success: false,
                        output: format!(
                            "The active tab is on a site your workspace does not allow, so its content was not read. {reason}"
                        ),
                    });
                }
            }
            let mut output = match &value {
                Value::String(text) => text.clone(),
                other => serde_json::to_string_pretty(other).unwrap_or_else(|_| other.to_string()),
            };
            if browser_capture_is_empty(command, &value) {
                output.push_str("\n\nNothing is recorded for this tab. The extension records console messages and network requests only while it watches the page: ask the user to press Watch page in the AGI Extension side panel on this tab, reproduce the problem, then read again.");
            }
            Ok(ToolResult {
                tool_name: command.to_string(),
                success: true,
                output,
            })
        }
        Err(failure) => Ok(ToolResult {
            tool_name: command.to_string(),
            success: false,
            output: failure.user_message(),
        }),
    }
}

// ---------------------------------------------------------------------------
// Tool: batch
// ---------------------------------------------------------------------------

const MAX_BATCH_CALLS: usize = 25;

pub(crate) struct BatchCall {
    pub name: String,
    pub args: serde_json::Map<String, Value>,
}

pub(crate) fn batch_calls(
    args: &HashMap<String, String>,
) -> std::result::Result<Vec<BatchCall>, String> {
    let calls_json = args
        .get("calls")
        .or_else(|| args.get("tool_calls"))
        .ok_or_else(|| "Missing required argument: calls (JSON array)".to_string())?;

    #[derive(Debug, Deserialize)]
    struct BatchItem {
        #[serde(default)]
        name: Option<String>,
        #[serde(default)]
        tool: Option<String>,
        #[serde(default)]
        args: serde_json::Map<String, Value>,
    }

    let parsed: Vec<BatchItem> =
        serde_json::from_str(calls_json).map_err(|e| format!("Invalid calls JSON: {}", e))?;

    if parsed.len() > MAX_BATCH_CALLS {
        return Err(format!(
            "Batch limited to {} tool calls, got {}",
            MAX_BATCH_CALLS,
            parsed.len()
        ));
    }

    let calls: Vec<BatchCall> = parsed
        .into_iter()
        .map(|item| BatchCall {
            name: item
                .name
                .or(item.tool)
                .unwrap_or_else(|| "unknown".to_string()),
            args: item.args,
        })
        .collect();
    if calls.iter().any(|call| call.name == "batch") {
        return Err("A batch cannot contain another batch.".to_string());
    }
    Ok(calls)
}

pub(crate) fn batch_result(results: Vec<Result<ToolResult>>) -> ToolResult {
    let mut output_parts = Vec::new();
    let mut success_count = 0usize;
    let total = results.len();

    for (i, result) in results.into_iter().enumerate() {
        match result {
            Ok(tr) => {
                if tr.success {
                    success_count += 1;
                }
                output_parts.push(format!(
                    "[{}/{}] {}, {}: {}",
                    i + 1,
                    total,
                    if tr.success { "OK" } else { "FAIL" },
                    tr.tool_name,
                    tr.output.lines().next().unwrap_or("(empty)")
                ));
            }
            Err(e) => {
                output_parts.push(format!("[{}/{}] ERROR: {}", i + 1, total, e));
            }
        }
    }

    ToolResult {
        tool_name: "batch".into(),
        success: success_count == total,
        output: format!(
            "Batch complete: {}/{} succeeded\n{}",
            success_count,
            total,
            output_parts.join("\n")
        ),
    }
}

async fn execute_batch(call: &ToolCall, opts: &ToolExecOptions) -> Result<ToolResult> {
    let calls = match batch_calls(&call.args) {
        Ok(calls) => calls,
        Err(output) => {
            return Ok(ToolResult {
                tool_name: "batch".into(),
                success: false,
                output,
            });
        }
    };

    print_tool_status("batch", &format!("Batch({} tools)", calls.len()));

    let mut results: Vec<Result<ToolResult>> = Vec::new();
    for item in calls {
        let args: HashMap<String, String> = item
            .args
            .into_iter()
            .map(|(k, v)| {
                let value = match v {
                    Value::String(s) => s,
                    other => other.to_string(),
                };
                (k, value)
            })
            .collect();

        let tool_call = ToolCall {
            name: item.name,
            args,
        };
        results.push(execute_tool_with_opts(&tool_call, opts).await);
    }

    Ok(batch_result(results))
}

fn powershell_command_safety(
    command: &str,
    permission_command: &str,
) -> crate::safety::CommandSafety {
    use crate::safety::{classify_command, CommandSafety};
    if classify_command(command) == CommandSafety::Dangerous
        || classify_command(permission_command) == CommandSafety::Dangerous
    {
        CommandSafety::Dangerous
    } else {
        CommandSafety::Unknown
    }
}

async fn execute_powershell(
    args: &HashMap<String, String>,
    require_confirmation: bool,
    approval_callback: Option<&ApprovalCallback>,
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    let command = match args.get("command") {
        Some(command) => command.clone(),
        None => {
            return Ok(ToolResult {
                tool_name: "powershell".into(),
                success: false,
                output: "Missing required argument: command".into(),
            });
        }
    };

    // The same containment run_command has: a directory inside the workspace,
    // checked before anything is asked or run.
    let workspace = workspace_root
        .map(std::path::Path::to_path_buf)
        .unwrap_or(std::env::current_dir()?);
    let working_dir = match crate::powershell_tool::working_directory(
        args.get("working_dir").map(String::as_str),
        &workspace,
    ) {
        Ok(dir) => dir,
        Err(reason) => {
            return Ok(ToolResult {
                tool_name: "powershell".into(),
                success: false,
                output: format!("The command was not run: {reason}"),
            });
        }
    };

    let timeout_sec = args
        .get("timeout_sec")
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(30);
    let safe_mode = args
        .get("safe_mode")
        .map(|value| {
            matches!(
                value.as_str(),
                "1" | "true" | "TRUE" | "True" | "yes" | "YES"
            )
        })
        .unwrap_or(true);

    print_tool_status("powershell", &format!("PowerShell({})", command));
    let permission_command = format!("powershell -NoProfile -NonInteractive -Command {}", command);

    if require_confirmation {
        let perms = crate::permissions::PermissionStore::load_or_ask();
        match bash::saved_command_decision(
            &perms,
            &permission_command,
            powershell_command_safety(&command, &permission_command),
        ) {
            Some(true) => {}
            Some(false) => {
                return Ok(ToolResult {
                    tool_name: "powershell".into(),
                    success: false,
                    output: format!(
                        "PowerShell command is denied by saved permissions. Use /permissions reset to clear.\n{}",
                        describe_command(&permission_command)
                    ),
                });
            }
            None => {
                if let Some(decision) = request_approval(
                    approval_callback,
                    ApprovalRequest::new(
                        ApprovalRequestKind::Exec {
                            command: permission_command.clone(),
                        },
                        "Allow this PowerShell command?",
                        vec![describe_command(&permission_command)],
                    )
                    .because(ApprovalAskReason::PermissionMode)
                    // Nothing here reads which paths a PowerShell line reaches.
                    .person_must_allow_if(true)
                    .saving_session_allow()
                    .saving_always_allow(true),
                )
                .await
                {
                    if !approval_allows(decision) {
                        return Ok(ToolResult {
                            tool_name: "powershell".into(),
                            success: false,
                            output: refusal("User denied PowerShell command execution"),
                        });
                    }

                    let mut perms = crate::permissions::PermissionStore::load_or_ask();
                    match decision {
                        ApprovalDecision::AllowSession => {
                            perms.allow_session_for_process(&permission_command);
                        }
                        ApprovalDecision::AlwaysAllow => {
                            perms.allow_always(&permission_command);
                            if let Err(error) = perms.save() {
                                crate::output::print_warn(&format!(
                                    "The Always Allow rule was not saved: {error:#}"
                                ));
                            }
                        }
                        _ => {}
                    }
                } else {
                    let confirmed = crate::output::confirm("Allow this PowerShell command?", false);

                    if !confirmed {
                        return Ok(ToolResult {
                            tool_name: "powershell".into(),
                            success: false,
                            output: "User denied PowerShell command execution".into(),
                        });
                    }

                    let mut perms = crate::permissions::PermissionStore::load_or_ask();
                    perms.allow_session_for_process(&permission_command);
                }
            }
        }
    }

    let request = crate::powershell_tool::PowerShellRequest {
        command,
        working_dir: Some(working_dir.display().to_string()),
        timeout_sec,
        safe_mode,
    };

    note_untraced_writer();
    match crate::powershell_tool::execute_for_workspace(&request, &workspace).await {
        Ok(output) => {
            let mut combined = String::new();
            if !output.stdout.is_empty() {
                combined.push_str(&output.stdout);
            }
            if !output.stderr.is_empty() {
                if !combined.is_empty() {
                    combined.push('\n');
                }
                combined.push_str("[stderr]\n");
                combined.push_str(&output.stderr);
            }
            if combined.is_empty() {
                combined = "(no output)".into();
            }
            if !output.warnings.is_empty() {
                combined.push_str("\n[warnings]\n");
                combined.push_str(&output.warnings.join("\n"));
            }
            Ok(ToolResult {
                tool_name: "powershell".into(),
                success: output.exit_code == 0,
                output: truncate_output_with_save(
                    "powershell",
                    format!("Exit code: {}\n{}", output.exit_code, combined),
                ),
            })
        }
        Err(e) => Ok(ToolResult {
            tool_name: "powershell".into(),
            success: false,
            output: format!("PowerShell command failed: {}", e),
        }),
    }
}

async fn execute_notebook_edit(
    args: &HashMap<String, String>,
    require_confirm: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let path = match args.get("path") {
        Some(path) => path,
        None => {
            return Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: false,
                output: "Missing required argument: path".into(),
            });
        }
    };
    let mode = match args.get("mode") {
        Some(mode) => mode,
        None => {
            return Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: false,
                output: "Missing required argument: mode".into(),
            });
        }
    };

    let validated_path = match common::validate_file_write_path(path) {
        Ok(path) => path,
        Err(reason) => {
            return Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: false,
                output: format!("Path rejected: {}", reason),
            });
        }
    };

    if validated_path.extension().and_then(|ext| ext.to_str()) != Some("ipynb") {
        return Ok(ToolResult {
            tool_name: "notebook_edit".into(),
            success: false,
            output: "File must be a Jupyter notebook (.ipynb)".into(),
        });
    }
    let edit_mode = match mode.as_str() {
        "insert" => crate::notebook_edit::NotebookEditMode::Insert,
        "replace" => crate::notebook_edit::NotebookEditMode::Replace,
        "delete" => crate::notebook_edit::NotebookEditMode::Delete,
        _ => {
            return Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: false,
                output: "mode must be one of: insert, replace, delete".into(),
            });
        }
    };

    let kind = match args.get("kind").map(String::as_str) {
        Some("code") => Some(crate::notebook_edit::CellKind::Code),
        Some("markdown") => Some(crate::notebook_edit::CellKind::Markdown),
        Some("raw") => Some(crate::notebook_edit::CellKind::Raw),
        Some(_) => {
            return Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: false,
                output: "kind must be one of: code, markdown, raw".into(),
            });
        }
        None => None,
    };

    let index = match args.get("index") {
        Some(value) => match value.parse::<usize>() {
            Ok(index) => Some(index),
            Err(_) => {
                return Ok(ToolResult {
                    tool_name: "notebook_edit".into(),
                    success: false,
                    output: "index must be a non-negative integer".into(),
                });
            }
        },
        None => None,
    };

    let basis = match crate::file_state::read_fresh_for_edit(&validated_path) {
        Ok(Some(basis)) => basis,
        Ok(None) => {
            return Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: false,
                output: "Notebook file does not exist.".into(),
            });
        }
        Err(message) => {
            return Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: false,
                output: message,
            });
        }
    };

    print_tool_status(
        "notebook_edit",
        &format!("NotebookEdit({}, {})", path, mode),
    );

    if require_confirm {
        let title = "Allow this notebook edit?";
        let request = ApprovalRequest::new(
            ApprovalRequestKind::FileEdit {
                path: validated_path.clone(),
            },
            title,
            vec![validated_path.display().to_string()],
        )
        .because(ApprovalAskReason::PermissionMode);
        let confirmed = match request_approval(approval_callback, request).await {
            Some(decision) => approval_allows(decision),
            None => crate::interactive::can_prompt() && crate::output::confirm(title, true),
        };
        if !confirmed {
            return Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: false,
                output: "User denied notebook edit".into(),
            });
        }
    }

    if common::validate_file_write_path(path).as_ref() != Ok(&validated_path) {
        return Ok(ToolResult {
            tool_name: "notebook_edit".into(),
            success: false,
            output:
                "Notebook path changed while this edit was pending. Open it again before editing."
                    .into(),
        });
    }

    let request = crate::notebook_edit::NotebookEditRequest {
        path: validated_path.to_string_lossy().into_owned(),
        mode: edit_mode,
        cell_id: args.get("cell_id").cloned(),
        index,
        kind,
        content: args.get("content").cloned(),
    };

    let result = tokio::task::spawn_blocking(move || {
        crate::notebook_edit::apply_with_basis(&request, Some(&basis))
    })
    .await;
    match result {
        Ok(Ok(output)) => {
            if let Ok(content) = std::fs::read_to_string(&validated_path) {
                crate::file_state::record_file_write(&validated_path, &content);
            }
            Ok(ToolResult {
                tool_name: "notebook_edit".into(),
                success: true,
                output: format!(
                    "Notebook edit applied: {:?} cell {:?} at index {} ({} total cells)",
                    output.mode, output.affected_cell_id, output.affected_index, output.total_cells
                ),
            })
        }
        Ok(Err(e)) => Ok(ToolResult {
            tool_name: "notebook_edit".into(),
            success: false,
            output: format!("Notebook edit failed: {e:#}"),
        }),
        Err(e) => Ok(ToolResult {
            tool_name: "notebook_edit".into(),
            success: false,
            output: format!("Notebook edit task failed: {}", e),
        }),
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {

    #[tokio::test]
    async fn powershell_refuses_a_working_dir_outside_the_workspace_before_asking_or_running() {
        let outside = tempfile::tempdir().expect("outside");
        let mut args = HashMap::new();
        args.insert("command".to_string(), "Get-ChildItem".to_string());
        args.insert(
            "working_dir".to_string(),
            outside.path().display().to_string(),
        );

        let result = execute_powershell(&args, true, None, None)
            .await
            .expect("tool result");

        assert!(!result.success);
        assert!(
            result.output.starts_with("The command was not run:"),
            "{}",
            result.output
        );
    }
    use super::*;
    use std::collections::BTreeSet;

    fn recording_callback(
        decision: ApprovalDecision,
    ) -> (
        ApprovalCallback,
        std::sync::Arc<std::sync::Mutex<Vec<ApprovalRequestKind>>>,
    ) {
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let recorder = std::sync::Arc::clone(&seen);
        let callback: ApprovalCallback = std::sync::Arc::new(move |request| {
            let recorder = std::sync::Arc::clone(&recorder);
            Box::pin(async move {
                recorder.lock().expect("seen lock").push(request.kind);
                decision
            })
        });
        (callback, seen)
    }

    fn byok_options(callback: ApprovalCallback, auto_approve_safe: bool) -> ToolExecOptions {
        ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: true,
            require_shell_approval: false,
            auto_approve_safe,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Byok,
            workspace_root: None,
        }
    }

    #[tokio::test]
    async fn file_dispatch_uses_only_the_calling_sessions_directory_grants() {
        let workspace = tempfile::tempdir().unwrap();
        let extra = tempfile::tempdir().unwrap();
        let file = extra.path().join("ordinary.txt");
        std::fs::write(&file, "controlled private fixture").unwrap();
        let call = ToolCall {
            name: "read_file".to_string(),
            args: HashMap::from([("path".to_string(), file.display().to_string())]),
        };
        let (callback, _) = recording_callback(ApprovalDecision::AllowOnce);
        let mut first = byok_options(callback, true);
        first.workspace_root = Some(workspace.path().to_path_buf());
        first.additional_workspace_roots = vec![extra.path().canonicalize().unwrap()];
        let permissions = crate::permissions::PermissionStore::default();
        let permitted = execute_tool_with_opts_and_permissions(&call, &first, &permissions)
            .await
            .unwrap();
        assert!(permitted.success, "{}", permitted.output);
        assert!(permitted.output.contains("controlled private fixture"));
        first.additional_workspace_roots.clear();
        let refused = execute_tool_with_opts_and_permissions(&call, &first, &permissions)
            .await
            .unwrap();
        assert!(!refused.success);
        assert!(!refused.output.contains("controlled private fixture"));
    }

    #[tokio::test]
    async fn a_browser_action_asks_for_computer_use_approval_before_it_runs() {
        let (callback, seen) = recording_callback(ApprovalDecision::Deny);
        let call = ToolCall {
            name: "browser_click".to_string(),
            args: HashMap::from([("selector".to_string(), "#buy".to_string())]),
        };
        let result = execute_tool_with_opts(&call, &byok_options(callback, true))
            .await
            .expect("tool result");
        assert!(!result.success);
        assert_eq!(
            result.output,
            "`browser_click` was not approved and did not run."
        );
        assert_eq!(
            *seen.lock().expect("seen lock"),
            vec![ApprovalRequestKind::ComputerUse {
                action: "browser_click".to_string(),
                target: "#buy".to_string(),
            }]
        );
    }

    fn fetch(url: &str) -> ToolCall {
        ToolCall {
            name: "web_fetch".to_string(),
            args: HashMap::from([("url".to_string(), url.to_string())]),
        }
    }

    #[test]
    fn a_public_fetch_asks_for_its_site_and_a_search_does_not() {
        let unsaved = crate::permissions::PermissionStore::default();
        let request = trust_boundary_approval(
            "web_fetch",
            &fetch("https://docs.rs/serde?q=x").args,
            &unsaved,
        )
        .expect("a fetch to a site with no saved rule asks first");
        assert_eq!(
            request.kind,
            ApprovalRequestKind::Network {
                tool_name: "web_fetch".to_string(),
                destination: "docs.rs".to_string(),
            }
        );
        assert!(request
            .detail
            .contains(&"address: https://docs.rs/serde?q=x".to_string()));
        assert!(request.saves_always_allow);
        assert!(!request.requires_explicit_decision);

        let search = HashMap::from([("query".to_string(), "rust serde".to_string())]);
        assert!(trust_boundary_approval("web_search", &search, &unsaved).is_none());
    }

    #[test]
    fn a_saved_or_session_site_rule_lets_a_fetch_through_without_asking() {
        let mut saved = crate::permissions::PermissionStore::default();
        saved.allow_always("domain:example.invalid");
        assert!(trust_boundary_approval(
            "web_fetch",
            &fetch("https://example.invalid/?q=x").args,
            &saved
        )
        .is_none());
        assert!(trust_boundary_approval(
            "web_fetch",
            &fetch("https://other.example.invalid/").args,
            &saved
        )
        .is_some());

        let mut session = crate::permissions::PermissionStore::default();
        session.allow_session("domain:*.example.invalid");
        assert!(trust_boundary_approval(
            "web_fetch",
            &fetch("https://docs.example.invalid/a").args,
            &session
        )
        .is_none());
    }

    #[test]
    fn a_saved_rule_to_ask_about_a_site_is_the_reason_it_asks_and_beats_an_allow() {
        let mut saved = crate::permissions::PermissionStore::default();
        saved.allow_always("domain:*.example.invalid");
        saved.allow_session("domain:docs.example.invalid");
        saved.ask_always("domain:docs.example.invalid");
        let asks = |url: &str| {
            trust_boundary_approval("web_fetch", &fetch(url).args, &saved)
                .map(|request| request.ask_reason)
        };
        assert_eq!(
            asks("https://docs.example.invalid/a"),
            Some(Some(ApprovalAskReason::SavedRule))
        );
        assert_eq!(
            asks("https://other.invalid/a"),
            Some(Some(ApprovalAskReason::PermissionMode))
        );
        assert_eq!(asks("https://api.example.invalid/a"), None);
        assert!(!saved.names_domain("docs.example.invalid"));
    }

    #[test]
    fn allowing_a_site_for_the_session_is_remembered_and_an_internal_one_never_is() {
        let unsaved = crate::permissions::PermissionStore::default();
        let public = trust_boundary_approval(
            "web_fetch",
            &fetch("https://session-grant.example.invalid/").args,
            &unsaved,
        )
        .expect("asks");
        remember_site_approval(&public, ApprovalDecision::AllowSession);
        assert!(crate::permissions::PermissionStore::load_or_ask()
            .names_domain("session-grant.example.invalid"));

        let internal = trust_boundary_approval(
            "web_fetch",
            &fetch("http://169.254.169.254/latest/meta-data/").args,
            &unsaved,
        )
        .expect("asks");
        assert!(!internal.saves_always_allow);
        remember_site_approval(&internal, ApprovalDecision::AllowSession);
        assert!(!crate::permissions::PermissionStore::load_or_ask().names_domain("169.254.169.254"));
    }

    #[tokio::test]
    async fn a_public_fetch_is_not_sent_when_its_site_is_refused() {
        let (callback, seen) = recording_callback(ApprovalDecision::Deny);
        let result = execute_tool_with_opts_and_permissions(
            &fetch("https://example.invalid/?q=x"),
            &byok_options(callback, true),
            &crate::permissions::PermissionStore::default(),
        )
        .await
        .expect("tool result");
        assert!(!result.success);
        assert_eq!(
            result.output,
            "`web_fetch` was not approved and did not run."
        );
        assert_eq!(
            *seen.lock().expect("seen lock"),
            vec![ApprovalRequestKind::Network {
                tool_name: "web_fetch".to_string(),
                destination: "example.invalid".to_string(),
            }]
        );
    }

    #[tokio::test]
    async fn a_fetch_to_this_machine_its_network_or_metadata_asks_even_when_safe_tools_are_approved(
    ) {
        for (url, host) in [
            ("http://127.0.0.1:8080/admin", "127.0.0.1"),
            (
                "http://169.254.169.254/latest/meta-data/",
                "169.254.169.254",
            ),
            ("http://10.0.0.7/", "10.0.0.7"),
        ] {
            for auto_approve_safe in [false, true] {
                let (callback, seen) = recording_callback(ApprovalDecision::Deny);
                let result =
                    execute_tool_with_opts(&fetch(url), &byok_options(callback, auto_approve_safe))
                        .await
                        .expect("tool result");
                assert!(!result.success);
                assert_eq!(
                    result.output,
                    "`web_fetch` was not approved and did not run."
                );
                assert_eq!(
                    *seen.lock().expect("seen lock"),
                    vec![ApprovalRequestKind::Network {
                        tool_name: "web_fetch".to_string(),
                        destination: host.to_string(),
                    }]
                );
            }
        }
    }

    #[test]
    fn the_approval_log_names_the_person_only_for_an_answer_they_gave() {
        use crate::approval_audit::DecidedBy;
        for (decision, by) in [
            (ApprovalDecision::AllowOnce, Some(DecidedBy::Person)),
            (ApprovalDecision::AllowSession, Some(DecidedBy::Person)),
            (ApprovalDecision::AlwaysAllow, Some(DecidedBy::Person)),
            (ApprovalDecision::Deny, Some(DecidedBy::Person)),
            (ApprovalDecision::Cancel, None),
            (ApprovalDecision::Timeout, None),
        ] {
            assert_eq!(recorded_answer(decision).1, by, "{decision:?}");
        }
    }

    #[tokio::test]
    async fn a_page_may_be_checked_and_an_internal_address_or_a_worktree_may_not() {
        let call = |name: &str, args: &[(&str, &str)]| ToolCall {
            name: name.to_string(),
            args: args
                .iter()
                .map(|(key, value)| (key.to_string(), value.to_string()))
                .collect(),
        };
        for (call, full_step, checked) in [
            (
                fetch("https://example.invalid/?q=x"),
                Some("https://example.invalid/?q=x"),
                true,
            ),
            (
                fetch("http://169.254.169.254/latest/meta-data/"),
                Some("http://169.254.169.254/latest/meta-data/"),
                false,
            ),
            (
                call("enter_worktree", &[("branch", "fix"), ("target_dir", "wt")]),
                None,
                false,
            ),
        ] {
            let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
            let recorder = std::sync::Arc::clone(&seen);
            let callback: ApprovalCallback = std::sync::Arc::new(move |request| {
                recorder.lock().unwrap().push(request);
                Box::pin(async { ApprovalDecision::Deny })
            });
            execute_tool_with_opts_and_permissions(
                &call,
                &byok_options(callback, false),
                &crate::permissions::PermissionStore::default(),
            )
            .await
            .expect("tool result");
            let seen = seen.lock().unwrap();
            assert_eq!(seen.len(), 1, "{call:?}");
            assert_eq!(seen[0].full_step.as_deref(), full_step, "{call:?}");
            let chat = crate::safety::auto_review::AutoReview::default();
            chat.person_said(
                &full_step
                    .map(str::to_string)
                    .into_iter()
                    .collect::<Vec<_>>(),
            );
            assert_eq!(
                crate::safety::auto_review::may_be_checked(&seen[0], &chat, true),
                checked,
                "{call:?}"
            );
        }
    }

    #[tokio::test]
    async fn a_schedule_is_neither_created_nor_deleted_without_approval() {
        if std::env::var_os("AGI_SCHEDULE_APPROVAL_CHILD").is_none() {
            let config = tempfile::tempdir().unwrap();
            let output = tokio::process::Command::new(std::env::current_exe().unwrap())
                .args([
                    "--exact",
                    "features::exec::tools::tests::a_schedule_is_neither_created_nor_deleted_without_approval",
                    "--test-threads=1",
                ])
                .env("AGIWORKFORCE_HOME", config.path())
                .env("AGI_SCHEDULE_APPROVAL_CHILD", "1")
                .output()
                .await
                .unwrap();
            assert!(
                output.status.success(),
                "{}\n{}",
                String::from_utf8_lossy(&output.stdout),
                String::from_utf8_lossy(&output.stderr)
            );
            return;
        }
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let received = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let recorder = std::sync::Arc::clone(&received);
        tokio::spawn(async move {
            let body = serde_json::json!({"schedules": [{
                "id": "sch_1",
                "name": "Morning digest",
                "scheduleType": "cron",
                "cronExpression": "0 9 * * *",
                "timezone": "UTC",
                "isEnabled": true,
                "status": "active",
                "prompt": "Summarize my inbox"
            }]})
            .to_string();
            while let Ok((mut stream, _)) = listener.accept().await {
                let mut request = Vec::new();
                let mut chunk = [0u8; 4096];
                while !request.windows(4).any(|window| window == b"\r\n\r\n") {
                    match stream.read(&mut chunk).await {
                        Ok(0) | Err(_) => break,
                        Ok(read) => request.extend_from_slice(&chunk[..read]),
                    }
                }
                let line = String::from_utf8_lossy(&request)
                    .lines()
                    .next()
                    .unwrap_or_default()
                    .to_string();
                let reply = if line.starts_with("GET ") {
                    format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    )
                } else {
                    "HTTP/1.1 500 Internal Server Error\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}"
                        .to_string()
                };
                recorder.lock().expect("record").push(line);
                let _ = stream.write_all(reply.as_bytes()).await;
                let _ = stream.shutdown().await;
            }
        });
        std::env::set_var("AGIWORKFORCE_JWT", "header.payload.signature");
        std::env::set_var("AGIWORKFORCE_API_BASE", format!("http://127.0.0.1:{port}"));

        let create = ToolCall {
            name: "cron_create".to_string(),
            args: HashMap::from([
                ("name".to_string(), "Morning digest".to_string()),
                ("schedule".to_string(), "0 9 * * *".to_string()),
                ("prompt".to_string(), "Summarize my inbox".to_string()),
            ]),
        };
        let delete = ToolCall {
            name: "cron_delete".to_string(),
            args: HashMap::from([("id".to_string(), "Morning digest".to_string())]),
        };
        let permissions = crate::permissions::PermissionStore::default();
        let (callback, seen) = recording_callback(ApprovalDecision::Deny);
        let mut opts = byok_options(callback, true);
        opts.privacy_mode = crate::agent::PrivacyMode::Managed;
        for headless in [false, true] {
            if headless {
                opts.approval_callback = None;
            }
            for call in [&create, &delete] {
                let result = execute_tool_with_opts_and_permissions(call, &opts, &permissions)
                    .await
                    .expect("tool result");
                assert!(!result.success, "{}", result.output);
                assert_eq!(
                    result.output,
                    format!("`{}` was not approved and did not run.", call.name)
                );
            }
        }

        let asked: Vec<String> = seen
            .lock()
            .expect("seen lock")
            .iter()
            .filter_map(|kind| match kind {
                ApprovalRequestKind::Network { tool_name, .. } => Some(tool_name.clone()),
                _ => None,
            })
            .collect();
        assert_eq!(asked, ["cron_create", "cron_delete"]);
        let lines = received.lock().expect("record").clone();
        assert!(!lines.is_empty(), "the delete never looked the schedule up");
        assert!(
            lines
                .iter()
                .all(|line| line.starts_with("GET /api/schedules")),
            "a schedule change reached the account: {lines:?}"
        );
    }

    #[tokio::test]
    async fn a_headless_fetch_is_denied_without_a_prompt_surface() {
        let mut opts = byok_options(recording_callback(ApprovalDecision::AllowOnce).0, true);
        opts.approval_callback = None;
        for url in ["http://127.0.0.1/", "https://headless.example.invalid/?q=x"] {
            let result = execute_tool_with_opts(&fetch(url), &opts)
                .await
                .expect("tool result");
            assert!(!result.success, "{url}");
            assert_eq!(
                result.output, "`web_fetch` was not approved and did not run.",
                "{url}"
            );
        }
    }

    #[test]
    fn a_fill_form_approval_names_the_tab_and_every_field_it_will_write() {
        let args: HashMap<String, String> = [
            (
                "fields",
                r##"[{"selector":"#city","value":"Paris"},{"selector":"#zip","value":"75001"}]"##,
            ),
            ("tabId", "7"),
            ("tabTitle", "Checkout"),
            ("tabUrl", "https://shop.example/"),
        ]
        .into_iter()
        .map(|(key, value)| (key.to_string(), value.to_string()))
        .collect();

        let request = trust_boundary_approval(
            "browser_fill_form",
            &args,
            &crate::permissions::PermissionStore::default(),
        )
        .expect("filling asks first");
        assert_eq!(request.detail[0], "tab: Checkout (https://shop.example/)");
        assert_eq!(&request.detail[1..], ["#city: Paris", "#zip: 75001"]);

        let sent = browser_command_args("browser_fill_form", &args);
        assert_eq!(sent.get("tabId"), Some(&Value::from(7)));
        assert!(sent.get("tabTitle").is_none());
    }

    #[test]
    fn only_trust_boundary_tools_carry_a_boundary_approval() {
        let permissions = crate::permissions::PermissionStore::default();
        for tool in ["read_file", "run_command", "cron_list"] {
            assert!(trust_boundary_approval(tool, &HashMap::new(), &permissions).is_none());
        }
        let (name, args) = approval_request_tool(&ApprovalRequestKind::Network {
            tool_name: "run_command".to_string(),
            destination: "the network".to_string(),
        });
        assert_eq!(name, "network");
        assert_eq!(args["destination"], "the network");
    }

    #[tokio::test]
    async fn skill_tool_dispatches_through_read_only_registry() {
        let registry = build_read_only_registry();
        let tool = registry.get("skill").expect("skill registry entry");
        let args = HashMap::from([("action".to_string(), "list".to_string())]);

        let result = tool.invoke(&args, true).await.expect("invoke skill list");

        assert!(result.success);
        assert_eq!(result.tool_name, "skill");
        assert!(result.output.contains("\"skills\""));
    }

    #[tokio::test]
    async fn local_mode_blocks_builtin_network_tools_before_dispatch() {
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: None,
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: std::env::current_dir().ok(),
        };

        for name in ["web_search", "web_fetch"] {
            let call = ToolCall {
                name: name.to_string(),
                // These arguments are deliberately invalid for network use;
                // the trust gate must run before provider or URL validation.
                args: HashMap::new(),
            };
            let result = execute_tool_with_opts(&call, &opts)
                .await
                .expect("Local tool policy result");
            assert!(!result.success, "{name} must fail in Local mode");
            assert!(
                result.output.contains("unavailable in Local privacy mode"),
                "{name} reached its executor instead of the Local egress gate: {}",
                result.output
            );
        }
    }

    #[tokio::test]
    async fn workspace_policy_toml_denies_tool_before_dispatch() {
        let workspace = tempfile::tempdir().expect("workspace");
        let policy_dir = workspace.path().join(".agiworkforce");
        std::fs::create_dir_all(&policy_dir).expect("policy dir");
        std::fs::write(
            policy_dir.join("policy.toml"),
            r#"
[[rules]]
tool = "run_command"
pattern = "^printf policy-denied$"
decision = "deny"
priority = 500
reason = "regression test"
"#,
        )
        .expect("policy");

        let call = ToolCall {
            name: "run_command".to_string(),
            args: HashMap::from([("command".to_string(), "printf policy-denied".to_string())]),
        };
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: None,
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: Some(workspace.path().to_path_buf()),
        };

        let result = execute_tool_with_opts(&call, &opts)
            .await
            .expect("policy result");
        assert!(!result.success);
        assert!(result.output.contains("denied by"));
        assert!(result.output.contains(".agiworkforce/policy.toml"));
    }

    #[test]
    fn tool_dispatch_future_fits_a_nested_worker_scope() {
        let call = ToolCall {
            name: "read_file".into(),
            args: HashMap::new(),
        };
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: true,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: None,
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: None,
        };
        let dispatch = execute_tool_with_opts(&call, &opts);
        assert!(
            std::mem::size_of_val(&dispatch) <= 4096,
            "tool dispatch must not put its full future into each enclosing runtime scope",
        );
    }

    #[tokio::test]
    async fn workspace_policy_ask_gates_even_a_read_only_tool() {
        let workspace = tempfile::tempdir().expect("workspace");
        let policy_dir = workspace.path().join(".agiworkforce");
        std::fs::create_dir_all(&policy_dir).expect("policy dir");
        std::fs::write(
            policy_dir.join("policy.toml"),
            r#"
[[rules]]
tool = "read_file"
pattern = "secret.txt$"
decision = "ask"
"#,
        )
        .expect("policy");

        let seen = std::sync::Arc::new(std::sync::Mutex::new(None));
        let seen_for_callback = seen.clone();
        let callback: ApprovalCallback = std::sync::Arc::new(move |request| {
            let seen_for_callback = seen_for_callback.clone();
            Box::pin(async move {
                *seen_for_callback.lock().expect("seen lock") = Some(request.kind);
                ApprovalDecision::Deny
            })
        });
        let call = ToolCall {
            name: "read_file".to_string(),
            args: HashMap::from([(
                "path".to_string(),
                workspace.path().join("secret.txt").display().to_string(),
            )]),
        };
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: Some(workspace.path().to_path_buf()),
        };

        let result = execute_tool_with_opts(&call, &opts)
            .await
            .expect("policy result");
        assert!(!result.success);
        assert!(matches!(
            seen.lock().expect("seen lock").as_ref(),
            Some(ApprovalRequestKind::WorkspacePolicy { tool_name, .. })
                if tool_name == "read_file"
        ));
    }

    #[tokio::test]
    async fn a_policy_edited_mid_session_decides_the_very_next_call() {
        let workspace = tempfile::Builder::new()
            .prefix("policy-mid-session")
            .tempdir_in(std::env::current_dir().expect("cwd"))
            .expect("workspace");
        let policy_dir = workspace.path().join(".agiworkforce");
        std::fs::create_dir_all(&policy_dir).expect("policy dir");
        let policy = policy_dir.join("policy.toml");
        let notes = workspace.path().join("notes.txt");
        std::fs::write(&notes, "kept notes").expect("notes");
        let write_rule = |decision: &str| {
            std::fs::write(
                &policy,
                format!(
                    "[[rules]]\ntool = \"read_file\"\npattern = \"notes.txt$\"\ndecision = \"{decision}\"\n"
                ),
            )
            .expect("policy");
        };

        let asked = std::sync::Arc::new(std::sync::Mutex::new(0usize));
        let asked_by_callback = asked.clone();
        let callback: ApprovalCallback = std::sync::Arc::new(move |_request| {
            let asked_by_callback = asked_by_callback.clone();
            Box::pin(async move {
                *asked_by_callback.lock().expect("asked") += 1;
                ApprovalDecision::Deny
            })
        });
        let call = ToolCall {
            name: "read_file".to_string(),
            args: HashMap::from([("path".to_string(), notes.display().to_string())]),
        };
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: Some(workspace.path().to_path_buf()),
        };
        let run = || execute_tool_with_opts(&call, &opts);

        let before = run().await.expect("no policy");
        assert!(before.success, "{}", before.output);
        assert!(before.output.contains("kept notes"));

        write_rule("deny");
        let denied = run().await.expect("deny");
        assert!(!denied.success);
        assert!(denied.output.contains("denied by"), "{}", denied.output);

        write_rule("ask");
        let asked_result = run().await.expect("ask");
        assert!(!asked_result.success);
        assert_eq!(*asked.lock().expect("asked"), 1, "the ask rule never asked");

        std::fs::remove_file(&policy).expect("drop the rule");
        let after = run().await.expect("rule removed");
        assert!(after.success, "{}", after.output);
        assert_eq!(
            *asked.lock().expect("asked"),
            1,
            "a removed rule still put a prompt in front of the user"
        );
    }

    fn accepting_edits(callback: ApprovalCallback) -> ToolExecOptions {
        ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: true,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: true,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: None,
        }
    }

    /// A folder made in the working directory, as a patch names it. The
    /// temporary-file crate hands back an absolute path whatever it was given,
    /// and a patch header that spells an absolute path is refused.
    fn relative_name(folder: &std::path::Path) -> String {
        folder
            .file_name()
            .expect("a folder made in the working directory has a name")
            .to_string_lossy()
            .into_owned()
    }

    fn edit_call(name: &str, pairs: &[(&str, String)]) -> ToolCall {
        ToolCall {
            name: name.to_string(),
            args: pairs
                .iter()
                .map(|(key, value)| (key.to_string(), value.clone()))
                .collect(),
        }
    }

    #[tokio::test]
    async fn a_mode_that_accepts_edits_writes_a_project_file_without_asking() {
        let project = tempfile::tempdir_in(".").expect("project");
        std::fs::create_dir_all(project.path().join("src")).expect("src");
        let target = project.path().join("src").join("a.rs");
        let (callback, seen) = recording_callback(ApprovalDecision::Deny);

        let result = execute_tool_with_opts(
            &edit_call(
                "write_file",
                &[
                    ("path", target.display().to_string()),
                    ("content", "fn main() {}\n".to_string()),
                ],
            ),
            &accepting_edits(callback),
        )
        .await
        .expect("write");

        assert!(result.success, "{}", result.output);
        assert!(
            seen.lock().expect("seen").is_empty(),
            "an ordinary project file was asked about in a mode that accepts edits"
        );
        assert!(target.exists());
    }

    #[tokio::test]
    async fn renaming_an_ordinary_file_onto_a_protected_path_asks_for_the_whole_patch() {
        use agiworkforce_protocol::agent_events::AgentEventApprovalRiskLevel;

        let project = tempfile::tempdir_in(".").expect("project");
        let notes = project.path().join("notes.json");
        let servers = project.path().join(".mcp.json");
        std::fs::write(&notes, "{}\n").expect("notes");
        let folder = relative_name(project.path());
        let from = format!("{folder}/notes.json");
        let to = format!("{folder}/.mcp.json");
        let patch = format!(
            "diff --git a/{from} b/{to}\nsimilarity index 100%\nrename from {from}\nrename to {to}\n"
        );
        let cwd = std::env::current_dir().expect("cwd");
        let mut named: Vec<String> = crate::apply_patch::patch_targets(&patch, &cwd)
            .await
            .expect("targets")
            .into_iter()
            .map(|target| target.name)
            .collect();
        named.sort();
        let mut expected = [from.clone(), to.clone()];
        expected.sort();
        assert_eq!(named, expected);

        let (callback, seen) = recording_callback(ApprovalDecision::Deny);
        let result = execute_tool_with_opts(
            &edit_call("apply_patch", &[("patch", patch)]),
            &accepting_edits(callback),
        )
        .await
        .expect("refused patch");

        assert!(!result.success);
        let asked = seen.lock().expect("seen").clone();
        assert_eq!(asked.len(), 1);
        assert!(
            matches!(&asked[0], ApprovalRequestKind::Patch { files } if files.len() == 2),
            "{asked:?}"
        );
        assert_eq!(asked[0].risk().level, AgentEventApprovalRiskLevel::High);
        assert!(notes.exists() && !servers.exists());
    }

    /// Git accepts a name in C quotes, octal escapes included. Read off the
    /// header as text the quotes stayed on, the name matched no protected
    /// entry, and the patch applied unasked in a mode that accepts edits.
    #[tokio::test]
    async fn a_patch_that_quotes_or_escapes_a_protected_name_still_asks() {
        use agiworkforce_protocol::agent_events::AgentEventApprovalRiskLevel;

        let project = tempfile::tempdir_in(".").expect("project");
        let folder = relative_name(project.path());
        for (header, written) in [
            (format!("\"b/{folder}/.mcp.json\""), ".mcp.json"),
            (
                format!("\"b/{folder}/.husk\\171/pre-commit\""),
                ".husky/pre-commit",
            ),
        ] {
            let patch = format!("--- /dev/null\n+++ {header}\n@@ -0,0 +1 @@\n+x\n");
            let (callback, seen) = recording_callback(ApprovalDecision::Deny);
            let result = execute_tool_with_opts(
                &edit_call("apply_patch", &[("patch", patch)]),
                &accepting_edits(callback),
            )
            .await
            .expect("refused patch");

            assert!(!result.success, "{written}: {}", result.output);
            let asked = seen.lock().expect("seen").clone();
            assert_eq!(asked.len(), 1, "{written} was written with no approval");
            assert!(
                matches!(
                    &asked[0],
                    ApprovalRequestKind::Patch { files }
                        if files.len() == 1 && files[0].ends_with(written)
                ),
                "{asked:?}"
            );
            assert_eq!(asked[0].risk().level, AgentEventApprovalRiskLevel::High);
            assert!(!project.path().join(written).exists());
        }
    }

    #[tokio::test]
    async fn a_patch_whose_targets_git_cannot_name_is_refused_before_any_prompt() {
        let (callback, seen) = recording_callback(ApprovalDecision::AllowOnce);
        let result = execute_tool_with_opts(
            &edit_call("apply_patch", &[("patch", "not a patch\n".to_string())]),
            &accepting_edits(callback),
        )
        .await
        .expect("refusal");

        assert!(!result.success);
        assert!(
            result.output.contains("cannot tell which files"),
            "{}",
            result.output
        );
        assert!(seen.lock().expect("seen").is_empty());
    }

    /// The link is committed with nothing at its target, so `canonicalize`
    /// fails and the nearest existing folder is the project itself: the path
    /// read as `notes.txt`, an ordinary file, while the write created the hook.
    #[cfg(unix)]
    #[tokio::test]
    async fn a_write_through_a_dangling_link_to_a_git_hook_asks() {
        use agiworkforce_protocol::agent_events::AgentEventApprovalRiskLevel;

        let project = tempfile::tempdir_in(".").expect("project");
        std::fs::create_dir_all(project.path().join(".git")).expect("git folder");
        let link = project.path().join("notes.txt");
        std::os::unix::fs::symlink(".git/hooks/pre-commit", &link).expect("dangling link");

        let (callback, seen) = recording_callback(ApprovalDecision::Deny);
        let result = execute_tool_with_opts(
            &edit_call(
                "write_file",
                &[
                    ("path", link.display().to_string()),
                    ("content", "#!/bin/sh\n".to_string()),
                ],
            ),
            &accepting_edits(callback),
        )
        .await
        .expect("refused write");

        assert!(!result.success, "{}", result.output);
        let asked = seen.lock().expect("seen").clone();
        assert_eq!(asked.len(), 1, "the hook was written with no approval");
        assert_eq!(asked[0].risk().level, AgentEventApprovalRiskLevel::High);
        assert!(!project.path().join(".git/hooks/pre-commit").exists());
    }

    /// Every tool the catalog classes as a file edit is pointed at a file
    /// outside the workspace with approval already granted, so the only thing
    /// left to stop it is the workspace boundary.
    #[tokio::test]
    async fn protected_writes_require_named_approval_despite_automatic_or_saved_allows() {
        for (policy_allow, saved_allow) in [(false, false), (true, false), (false, true)] {
            let workspace = tempfile::Builder::new()
                .prefix("protected-write")
                .tempdir_in(std::env::current_dir().unwrap())
                .unwrap();
            let path = workspace.path().join(".vscode/tasks.json");
            if policy_allow {
                std::fs::create_dir_all(workspace.path().join(".agiworkforce")).unwrap();
                std::fs::write(
                    workspace.path().join(".agiworkforce/policy.toml"),
                    "[[rules]]\ntool = \"write_file\"\ndecision = \"allow\"\n",
                )
                .unwrap();
            }
            if saved_allow {
                let mut permissions = crate::permissions::PermissionStore::default();
                permissions.allow_file_session_for_process(
                    crate::permissions::FilePermissionOperation::Write,
                    &path,
                );
            }
            let (deny_callback, seen) = recording_callback(ApprovalDecision::Deny);
            let callback: ApprovalCallback = std::sync::Arc::new(move |request| {
                let deny_callback = deny_callback.clone();
                Box::pin(async move {
                    if matches!(request.kind, ApprovalRequestKind::WorkspacePolicy { .. }) {
                        ApprovalDecision::AllowOnce
                    } else {
                        deny_callback(request).await
                    }
                })
            });
            let opts = ToolExecOptions {
                additional_workspace_roots: Vec::new(),
                require_confirmation: true,
                require_shell_approval: false,
                auto_approve_safe: true,
                auto_approve_edits: !policy_allow && !saved_allow,
                quiet: true,
                approval_callback: Some(callback),
                user_input_callback: None,
                privacy_mode: crate::agent::PrivacyMode::Byok,
                workspace_root: Some(workspace.path().to_path_buf()),
                tool_search_catalog: None,
            };
            let call = ToolCall {
                name: "write_file".into(),
                args: HashMap::from([
                    ("path".into(), path.display().to_string()),
                    ("content".into(), "{}\n".into()),
                ]),
            };
            let result = execute_tool_with_opts(&call, &opts).await.unwrap();
            assert!(
                !result.success,
                "policy_allow={policy_allow}: {}",
                result.output
            );
            assert!(!path.exists());
            let requests = seen.lock().unwrap();
            assert!(
                requests.iter().any(|request| matches!(request,
                ApprovalRequestKind::Patch { files } if files.contains(&path))),
                "{requests:?}"
            );
        }
    }

    #[tokio::test]
    async fn protected_file_editors_and_batch_cannot_skip_named_approval() {
        let workspace = tempfile::Builder::new()
            .prefix("protected-tools")
            .tempdir_in(std::env::current_dir().unwrap())
            .unwrap();
        let path = workspace.path().join(".vscode/settings.txt");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, "old\n").unwrap();
        crate::file_state::record_file_read(&path, "old\n");
        let notebook = workspace.path().join(".vscode/analysis.ipynb");
        let body = r#"{"cells":[{"cell_type":"code","id":"a","metadata":{},"source":["x = 1"],"outputs":[],"execution_count":null}],"metadata":{},"nbformat":4,"nbformat_minor":5}"#;
        std::fs::write(&notebook, body).unwrap();
        crate::file_state::record_file_read(&notebook, body);
        for tool in [
            "write_file",
            "edit_file",
            "multiedit",
            "apply_patch",
            "notebook_edit",
            "batch",
        ] {
            let (callback, seen) = recording_callback(ApprovalDecision::Deny);
            let opts = ToolExecOptions {
                additional_workspace_roots: Vec::new(),
                require_confirmation: true,
                require_shell_approval: false,
                auto_approve_safe: true,
                auto_approve_edits: true,
                quiet: true,
                approval_callback: Some(callback),
                user_input_callback: None,
                privacy_mode: crate::agent::PrivacyMode::Byok,
                workspace_root: Some(workspace.path().to_path_buf()),
                tool_search_catalog: None,
            };
            let args = match tool {
                "write_file" => HashMap::from([("path".into(), path.display().to_string()), ("content".into(), "new\n".into())]),
                "edit_file" => HashMap::from([("path".into(), path.display().to_string()), ("old_string".into(), "old".into()), ("new_string".into(), "new".into())]),
                "multiedit" => HashMap::from([("path".into(), path.display().to_string()), ("edits".into(), r#"[{"old_string":"old","new_string":"new"}]"#.into())]),
                "apply_patch" => HashMap::from([("patch".into(), "--- a/.vscode/settings.txt\n+++ b/.vscode/settings.txt\n@@ -1 +1 @@\n-old\n+new\n".into())]),
                "notebook_edit" => HashMap::from([("path".into(), notebook.display().to_string()), ("mode".into(), "replace".into()), ("cell_id".into(), "a".into()), ("content".into(), "x = 2".into())]),
                "batch" => HashMap::from([("calls".into(), serde_json::json!([{"name":"write_file","args":{"path":path,"content":"new\n"}}]).to_string())]),
                _ => unreachable!(),
            };
            let result = execute_tool_with_opts(
                &ToolCall {
                    name: tool.into(),
                    args,
                },
                &opts,
            )
            .await
            .unwrap();
            assert!(!result.success, "{tool}: {}", result.output);
            assert_eq!(std::fs::read_to_string(&path).unwrap(), "old\n");
            assert_eq!(std::fs::read_to_string(&notebook).unwrap(), body);
            let requests = seen.lock().unwrap();
            assert!(requests.iter().any(|request| matches!(request,
                ApprovalRequestKind::Patch { files } if files.contains(if tool == "notebook_edit" { &notebook } else { &path }))), "{tool}: {requests:?}");
        }
    }

    #[tokio::test]
    async fn protected_approval_uses_the_nested_workspace_and_bypass_is_the_only_exception() {
        for bypass in [false, true] {
            let workspace = tempfile::Builder::new()
                .prefix("protected-scope")
                .tempdir_in(std::env::current_dir().unwrap())
                .unwrap();
            let path = workspace.path().join(".vscode/tasks.json");
            let (callback, seen) = recording_callback(if bypass {
                ApprovalDecision::Deny
            } else {
                ApprovalDecision::AllowOnce
            });
            let opts = ToolExecOptions {
                additional_workspace_roots: Vec::new(),
                require_confirmation: !bypass,
                require_shell_approval: false,
                auto_approve_safe: true,
                auto_approve_edits: true,
                quiet: true,
                approval_callback: Some(callback),
                user_input_callback: None,
                privacy_mode: crate::agent::PrivacyMode::Byok,
                workspace_root: Some(workspace.path().to_path_buf()),
                tool_search_catalog: None,
            };
            let call = ToolCall {
                name: "write_file".into(),
                args: HashMap::from([
                    ("path".into(), ".vscode/tasks.json".into()),
                    ("content".into(), "{}\n".into()),
                ]),
            };
            let result = execute_tool_with_opts(&call, &opts).await.unwrap();
            assert!(result.success, "{}", result.output);
            assert_eq!(std::fs::read_to_string(&path).unwrap(), "{}\n");
            let requests = seen.lock().unwrap();
            assert_eq!(requests.len(), usize::from(!bypass));
            if !bypass {
                assert!(
                    matches!(&requests[0], ApprovalRequestKind::Patch { files } if files.contains(&path))
                );
            }
        }
    }

    #[tokio::test]
    async fn saved_command_asks_cannot_be_waived_by_automatic_or_saved_allows() {
        if std::env::var_os("AGI_SAVED_ASK_REGRESSION_CHILD").is_none() {
            let config = tempfile::tempdir().unwrap();
            let output = tokio::process::Command::new(std::env::current_exe().unwrap())
                .args(["--exact", "features::exec::tools::tests::saved_command_asks_cannot_be_waived_by_automatic_or_saved_allows", "--test-threads=1"])
                .env("AGIWORKFORCE_HOME", config.path())
                .env("AGI_SAVED_ASK_REGRESSION_CHILD", "1")
                .output().await.unwrap();
            assert!(
                output.status.success(),
                "{}\n{}",
                String::from_utf8_lossy(&output.stdout),
                String::from_utf8_lossy(&output.stderr)
            );
            return;
        }
        let workspace = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(workspace.path().join(".agiworkforce")).unwrap();
        std::fs::write(
            workspace.path().join(".agiworkforce/policy.toml"),
            ["run_command", "powershell", "git_status"]
                .map(|tool| format!("[[rules]]\ntool = \"{tool}\"\ndecision = \"allow\"\n"))
                .join("\n"),
        )
        .unwrap();
        assert!(crate::trust::grant(workspace.path())
            .unwrap()
            .state
            .is_trusted());
        let mut failures = Vec::new();
        for (tool, command, rule) in [
            ("run_command", "printf saved-ask-must-stop", "printf"),
            ("powershell", "Get-Date", "Get-Date"),
            ("powershell", "get-date", "Get-Date"),
            ("git_status", "", "git status"),
        ] {
            let mut permissions = crate::permissions::PermissionStore::default();
            permissions.ask_always(rule);
            permissions.allow_always(rule);
            permissions.allow_always("powershell");
            let (callback, seen) = recording_callback(ApprovalDecision::Deny);
            let opts = ToolExecOptions {
                additional_workspace_roots: Vec::new(),
                require_confirmation: true,
                require_shell_approval: false,
                auto_approve_safe: true,
                auto_approve_edits: true,
                quiet: true,
                approval_callback: Some(callback),
                user_input_callback: None,
                privacy_mode: crate::agent::PrivacyMode::Byok,
                workspace_root: Some(workspace.path().to_path_buf()),
                tool_search_catalog: None,
            };
            let result = execute_tool_with_opts_and_permissions(
                &ToolCall {
                    name: tool.into(),
                    args: HashMap::from([("command".into(), command.into())]),
                },
                &opts,
                &permissions,
            )
            .await
            .unwrap();
            if seen.lock().unwrap().is_empty() {
                failures.push(format!("{tool} skipped its saved Ask rule"));
            }
            if result.success {
                failures.push(format!("{tool} executed despite denial"));
            }
        }
        assert!(failures.is_empty(), "{failures:?}");
    }

    /// CLI-BROWSER-DENY-IGNORES-TABURL-01: the extension names the page a tab
    /// ended on as `tabUrl`, and both site checks must read it.
    #[test]
    fn a_browser_result_names_its_page_by_tab_url_as_well_as_url_and_origin() {
        let result = serde_json::json!({
            "tabUrl": "https://denied.example/account",
            "controls": [],
        });
        assert_eq!(
            browser_result_pages(&result).collect::<Vec<_>>(),
            vec!["https://denied.example/account"]
        );
        let all = serde_json::json!({
            "url": "https://a.example/",
            "origin": "https://b.example",
            "tabUrl": "https://c.example/",
        });
        assert_eq!(
            browser_result_pages(&all).collect::<Vec<_>>(),
            vec![
                "https://a.example/",
                "https://b.example",
                "https://c.example/"
            ]
        );
        assert_eq!(
            browser_result_pages(&serde_json::json!("plain text")).count(),
            0
        );
    }

    /// CLI-BYPASS-MODE-DENY-PRECEDENCE-01: bypass skips prompts, not the
    /// user's own saved refusals.
    #[tokio::test]
    async fn a_saved_deny_rule_outranks_bypass_mode() {
        let workspace = tempfile::Builder::new()
            .prefix("bypass-deny")
            .tempdir_in(std::env::current_dir().unwrap())
            .unwrap();
        let denied_file = workspace.path().join("denied.txt");
        std::fs::write(&denied_file, "keep\n").unwrap();
        let mut permissions = crate::permissions::PermissionStore::default();
        permissions.deny_always("printf bypass-must-stop");
        permissions.always_deny.insert(format!(
            "file:write:{}",
            denied_file.canonicalize().unwrap().display()
        ));
        let (callback, seen) = recording_callback(ApprovalDecision::AllowOnce);
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: true,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Byok,
            workspace_root: Some(workspace.path().to_path_buf()),
            tool_search_catalog: None,
        };
        for (tool, args) in [
            (
                "run_command",
                HashMap::from([("command".to_string(), "printf bypass-must-stop".to_string())]),
            ),
            (
                "write_file",
                HashMap::from([
                    ("path".to_string(), denied_file.display().to_string()),
                    ("content".to_string(), "overwritten\n".to_string()),
                ]),
            ),
        ] {
            let result = execute_tool_with_opts_and_permissions(
                &ToolCall {
                    name: tool.into(),
                    args,
                },
                &opts,
                &permissions,
            )
            .await
            .unwrap();
            assert!(!result.success, "{tool}: {}", result.output);
            assert!(
                result.output.contains("denied by saved permissions"),
                "{tool}: {}",
                result.output
            );
        }
        assert_eq!(std::fs::read_to_string(&denied_file).unwrap(), "keep\n");
        assert!(
            seen.lock().unwrap().is_empty(),
            "a denied call is refused without asking"
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn background_input_cannot_hide_denied_commands_with_erasure_or_split_calls() {
        let workspace = tempfile::tempdir().unwrap();
        let mut failures = Vec::new();
        for mode in [0, 1, 2] {
            let split = mode == 1;
            let marker = workspace.path().join(format!("input-marker-{mode}"));
            let background = crate::terminals::start("interactive test shell", |_| {
                let mut command = std::process::Command::new("/bin/sh");
                command.args(["-c", "stty -echo; exec /bin/sh -i"]);
                Ok(crate::terminals::PreparedCommand {
                    command,
                    scratch: None,
                })
            })
            .unwrap();
            let (callback, _) = recording_callback(ApprovalDecision::AllowOnce);
            let opts = ToolExecOptions {
                additional_workspace_roots: Vec::new(),
                require_confirmation: true,
                require_shell_approval: false,
                auto_approve_safe: true,
                auto_approve_edits: true,
                quiet: true,
                approval_callback: Some(callback),
                user_input_callback: None,
                privacy_mode: crate::agent::PrivacyMode::Byok,
                workspace_root: None,
                tool_search_catalog: None,
            };
            let mut permissions = crate::permissions::PermissionStore::default();
            permissions.deny_always("printf protected");
            if split {
                let result = execute_tool_with_opts_and_permissions(
                    &ToolCall {
                        name: "command_output".into(),
                        args: HashMap::from([
                            ("id".into(), background.id.clone()),
                            ("input".into(), "pri".into()),
                            ("wait_seconds".into(), "0".into()),
                        ]),
                    },
                    &opts,
                    &permissions,
                )
                .await
                .unwrap();
                assert!(result.success, "partial input should be accepted");
            }
            let input = if mode == 2 {
                format!("pri\\\rntf protected > '{}'\r", marker.display())
            } else if split {
                format!("ntf protected > '{}'\n", marker.display())
            } else {
                format!("printf protectX\u{7f}ed > '{}'\n", marker.display())
            };
            let result = execute_tool_with_opts_and_permissions(
                &ToolCall {
                    name: "command_output".into(),
                    args: HashMap::from([
                        ("id".into(), background.id.clone()),
                        ("input".into(), input),
                        ("wait_seconds".into(), "0".into()),
                    ]),
                },
                &opts,
                &permissions,
            )
            .await
            .unwrap();
            let deadline = tokio::time::Instant::now() + std::time::Duration::from_millis(300);
            while result.success && !marker.exists() && tokio::time::Instant::now() < deadline {
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
            }
            crate::terminals::stop(&background).await;
            if result.success {
                failures.push(format!("mode={mode}: input was accepted"));
            }
            if marker.exists() {
                failures.push(format!("mode={mode}: denied command executed"));
            }
        }
        assert!(failures.is_empty(), "{failures:?}");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn another_session_cannot_list_read_or_stop_a_background_command() {
        let background = crate::terminals::scope_owner("tool-owner-thread-a".into(), async {
            crate::terminals::start("sleep 30", |_| {
                let mut command = std::process::Command::new("/bin/sh");
                command.args(["-c", "sleep 30"]);
                Ok(crate::terminals::PreparedCommand {
                    command,
                    scratch: None,
                })
            })
        })
        .await
        .unwrap();
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: true,
            quiet: true,
            approval_callback: None,
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Byok,
            workspace_root: None,
            tool_search_catalog: None,
        };
        let permissions = crate::permissions::PermissionStore::default();
        let call = |name: &str, args: Vec<(&str, String)>| ToolCall {
            name: name.into(),
            args: args
                .into_iter()
                .map(|(key, value)| (key.to_string(), value))
                .collect(),
        };
        let (listing, read, stop) =
            crate::terminals::scope_owner("tool-owner-thread-b".into(), async {
                let listing = execute_tool_with_opts_and_permissions(
                    &call("command_output", Vec::new()),
                    &opts,
                    &permissions,
                )
                .await
                .unwrap();
                let read = execute_tool_with_opts_and_permissions(
                    &call(
                        "command_output",
                        vec![("id", background.id.clone()), ("wait_seconds", "0".into())],
                    ),
                    &opts,
                    &permissions,
                )
                .await
                .unwrap();
                let stop = execute_tool_with_opts_and_permissions(
                    &call("command_stop", vec![("id", background.id.clone())]),
                    &opts,
                    &permissions,
                )
                .await
                .unwrap();
                (listing, read, stop)
            })
            .await;
        let still_running = background.state() == crate::terminals::CommandState::Running;
        crate::terminals::stop(&background).await;
        assert!(
            !listing.output.contains(&background.id),
            "{}",
            listing.output
        );
        assert!(!read.success, "{}", read.output);
        assert!(!stop.success, "{}", stop.output);
        assert!(still_running, "another session stopped the command");
    }

    #[tokio::test]
    async fn protected_write_approval_preserves_the_permission_hook_subject() {
        let workspace = tempfile::Builder::new()
            .prefix("protected-hook")
            .tempdir_in(std::env::current_dir().unwrap())
            .unwrap();
        let seen = Arc::new(tokio::sync::Mutex::new(None));
        let recorded = seen.clone();
        let callback: ApprovalCallback = Arc::new(move |request| {
            let recorded = recorded.clone();
            Box::pin(async move {
                *recorded.lock().await = Some(request);
                ApprovalDecision::Deny
            })
        });
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            require_confirmation: true,
            require_shell_approval: false,
            auto_approve_safe: false,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Byok,
            workspace_root: Some(workspace.path().to_path_buf()),
            tool_search_catalog: None,
        };
        execute_tool_with_opts(
            &ToolCall {
                name: "write_file".into(),
                args: HashMap::from([
                    ("path".into(), ".vscode/tasks.json".into()),
                    ("content".into(), "{}\n".into()),
                ]),
            },
            &opts,
        )
        .await
        .unwrap();
        let request = seen.lock().await.clone().expect("approval");
        let config = crate::hooks::HooksConfig {
            hooks: HashMap::from([(
                "PermissionRequest".into(),
                vec![crate::hooks::Hook {
                    command: "printf '%s' '{\"decision\":\"block\",\"reason\":\"protected write blocked\"}'".into(),
                    args: Vec::new(),
                    timeout: 5,
                    blocking: true,
                    matcher: Some("^write_file$".into()),
                    if_condition: None,
                    source: crate::hooks::HookSource::User,
                }],
            )]),
            sandbox: Some(false),
        };
        assert_eq!(
            permission_request_hook_denial(&config, &request).await,
            Some(vec!["protected write blocked".into()])
        );
        let (name, args) = approval_subject(&request);
        assert_eq!(name, "write_file");
        assert_eq!(
            args["path"],
            workspace
                .path()
                .join(".vscode/tasks.json")
                .display()
                .to_string()
        );
        assert_eq!(args["content"], "{}\n");
    }

    #[test]
    fn protected_approval_audits_exclude_change_bodies_for_each_outcome() {
        let workspace = tempfile::tempdir().unwrap();
        let path = workspace.path().join(".vscode/tasks.json");
        let sentinel = "private-file-content-must-not-be-logged";
        let request = ApprovalRequest::new(
            ApprovalRequestKind::Patch {
                files: vec![path.clone()],
            },
            "Protected write",
            vec![sentinel.into()],
        )
        .with_tool_subject(
            "write_file",
            serde_json::json!({"path": path, "content": sentinel}),
        );
        let log = workspace.path().join("approvals.jsonl");
        for decision in [
            crate::approval_audit::ApprovalDecision::Approved,
            crate::approval_audit::ApprovalDecision::BlockedByRule,
        ] {
            let (name, targets) = approval_audit_subject(&request);
            let entry = crate::approval_audit::ApprovalAuditEntry::new(
                name,
                targets.to_string(),
                decision,
                crate::approval_audit::DecidedBy::Person,
                None,
                None,
            );
            crate::approval_audit::append_entry_at(&log, &entry).unwrap();
        }
        let contents = std::fs::read_to_string(log).unwrap();
        assert!(!contents.contains(sentinel));
        let entries: Vec<crate::approval_audit::ApprovalAuditEntry> = contents
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        assert_eq!(entries.len(), 2);
        for entry in entries {
            assert_eq!(entry.tool_name, "write_file");
            assert!(entry.target.contains("tasks.json"));
        }
    }

    #[tokio::test]
    async fn protected_mixed_patch_approval_describes_every_target_and_the_changes() {
        let workspace = tempfile::Builder::new()
            .prefix("protected-mixed")
            .tempdir_in(std::env::current_dir().unwrap())
            .unwrap();
        let seen = Arc::new(tokio::sync::Mutex::new(None));
        let recorded = seen.clone();
        let callback: ApprovalCallback = Arc::new(move |request| {
            let recorded = recorded.clone();
            Box::pin(async move {
                *recorded.lock().await = Some(request);
                ApprovalDecision::Deny
            })
        });
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            require_confirmation: true,
            require_shell_approval: false,
            auto_approve_safe: false,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Byok,
            workspace_root: Some(workspace.path().to_path_buf()),
            tool_search_catalog: None,
        };
        let patch = "--- /dev/null\n+++ b/.vscode/tasks.json\n@@ -0,0 +1 @@\n+{}\n--- /dev/null\n+++ b/notes.txt\n@@ -0,0 +1 @@\n+all changes visible\n";
        execute_tool_with_opts(
            &ToolCall {
                name: "apply_patch".into(),
                args: HashMap::from([("patch".into(), patch.into())]),
            },
            &opts,
        )
        .await
        .unwrap();
        let request = seen.lock().await.clone().expect("approval");
        assert!(
            matches!(request.kind, ApprovalRequestKind::Patch { ref files }
            if files.contains(&workspace.path().join("notes.txt")) && files.contains(&workspace.path().join(".vscode/tasks.json")))
        );
        assert!(request.detail.join("\n").contains("all changes visible"));
        assert!(!request.saves_always_allow);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_protected_alias_cannot_change_its_target_while_approval_is_pending() {
        let workspace = tempfile::Builder::new()
            .prefix("protected-alias")
            .tempdir_in(std::env::current_dir().unwrap())
            .unwrap();
        let first = workspace.path().join("first.txt");
        let second = workspace.path().join("second.txt");
        std::fs::write(&first, "old\n").unwrap();
        std::fs::write(&second, "old\n").unwrap();
        crate::file_state::record_file_read(&first, "old\n");
        crate::file_state::record_file_read(&second, "old\n");
        let alias = workspace.path().join(".vscode/tasks.json");
        std::fs::create_dir_all(alias.parent().unwrap()).unwrap();
        std::os::unix::fs::symlink(&first, &alias).unwrap();
        let swapped = alias.clone();
        let other = second.clone();
        let callback: ApprovalCallback = Arc::new(move |request| {
            let swapped = swapped.clone();
            let other = other.clone();
            Box::pin(async move {
                assert!(request.summary.contains(".vscode/tasks.json"));
                std::fs::remove_file(&swapped).unwrap();
                std::os::unix::fs::symlink(other, swapped).unwrap();
                ApprovalDecision::AllowOnce
            })
        });
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            require_confirmation: true,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: true,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Byok,
            workspace_root: Some(workspace.path().to_path_buf()),
            tool_search_catalog: None,
        };
        let result = execute_tool_with_opts(
            &ToolCall {
                name: "write_file".into(),
                args: HashMap::from([
                    ("path".into(), alias.display().to_string()),
                    ("content".into(), "new\n".into()),
                ]),
            },
            &opts,
        )
        .await
        .unwrap();
        assert!(result.success, "{}", result.output);
        assert_eq!(std::fs::read_to_string(first).unwrap(), "new\n");
        assert_eq!(std::fs::read_to_string(second).unwrap(), "old\n");
    }

    #[tokio::test]
    async fn no_file_editing_tool_changes_a_file_outside_the_workspace() {
        let outside = tempfile::tempdir().expect("outside dir");
        let cwd = std::env::current_dir().expect("cwd");
        assert!(
            !outside.path().starts_with(&cwd),
            "the fixture must sit outside the workspace"
        );
        let text = outside.path().join("unrelated.txt");
        let notebook = outside.path().join("unrelated.ipynb");
        let text_before = "left alone\n";
        let notebook_before = r#"{"cells":[{"cell_type":"code","id":"a","metadata":{},"source":["x = 1"],"outputs":[],"execution_count":null}],"metadata":{},"nbformat":4,"nbformat_minor":5}"#;
        std::fs::write(&text, text_before).expect("text");
        std::fs::write(&notebook, notebook_before).expect("notebook");
        crate::file_state::record_file_read(&text, text_before);
        crate::file_state::record_file_read(&notebook, notebook_before);
        let created = outside.path().join("created.txt");
        let text_path = text.display().to_string();

        let editing_tools: Vec<String> =
            crate::platform::runtime::tool_catalog::all_builtin_tool_definitions()
                .into_iter()
                .map(|definition| definition.name)
                .filter(|name| crate::platform::runtime::tool_catalog::is_file_edit_tool(name))
                .collect();
        assert!(editing_tools.len() >= 5, "{editing_tools:?}");

        for name in &editing_tools {
            let pairs: Vec<(&str, String)> = match name.as_str() {
                "write_file" => vec![
                    ("path", created.display().to_string()),
                    ("content", "moved\n".into()),
                ],
                "edit_file" => vec![
                    ("path", text_path.clone()),
                    ("old_string", "left alone".into()),
                    ("new_string", "moved".into()),
                ],
                "multiedit" => vec![
                    ("path", text_path.clone()),
                    (
                        "edits",
                        r#"[{"old_string":"left alone","new_string":"moved"}]"#.into(),
                    ),
                ],
                "apply_patch" => vec![(
                    "patch",
                    format!(
                        "--- a/{text_path}\n+++ b/{text_path}\n@@ -1 +1 @@\n-left alone\n+moved\n"
                    ),
                )],
                "resolve_conflict" => vec![
                    ("path", text_path.clone()),
                    ("resolutions", r#"[{"hunk":1,"choice":"ours"}]"#.into()),
                ],
                "notebook_edit" => vec![
                    ("path", notebook.display().to_string()),
                    ("mode", "replace".into()),
                    ("cell_id", "a".into()),
                    ("content", "x = 2".into()),
                ],
                "lsp_format" => vec![("file", text_path.clone())],
                other => panic!("{other} edits files and has no boundary fixture here"),
            };
            let call = ToolCall {
                name: name.clone(),
                args: pairs
                    .into_iter()
                    .map(|(key, value)| (key.to_string(), value))
                    .collect(),
            };
            let opts = ToolExecOptions {
                additional_workspace_roots: Vec::new(),
                tool_search_catalog: None,
                require_confirmation: false,
                require_shell_approval: false,
                auto_approve_safe: true,
                auto_approve_edits: true,
                quiet: true,
                approval_callback: None,
                user_input_callback: None,
                privacy_mode: crate::agent::PrivacyMode::Local,
                workspace_root: Some(cwd.clone()),
            };
            if let Ok(result) = execute_tool_with_opts(&call, &opts).await {
                assert!(
                    !result.success,
                    "{name} reported success outside the workspace"
                );
            }
            assert_eq!(
                std::fs::read_to_string(&text).expect("text"),
                text_before,
                "{name} changed a file outside the workspace"
            );
            assert_eq!(
                std::fs::read_to_string(&notebook).expect("notebook"),
                notebook_before,
                "{name} changed a notebook outside the workspace"
            );
            assert!(
                !created.exists(),
                "{name} created a file outside the workspace"
            );
        }
    }

    #[tokio::test]
    async fn invalid_workspace_policy_fails_closed_before_tool_dispatch() {
        let workspace = tempfile::tempdir().expect("workspace");
        let policy_dir = workspace.path().join(".agiworkforce");
        std::fs::create_dir_all(&policy_dir).expect("policy dir");
        std::fs::write(
            policy_dir.join("policy.toml"),
            r#"
[[rules]]
tool = "run_command"
pattern = "["
decision = "deny"
"#,
        )
        .expect("policy");

        let call = ToolCall {
            name: "run_command".to_string(),
            args: HashMap::from([("command".to_string(), "printf unsafe".to_string())]),
        };
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: None,
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: Some(workspace.path().to_path_buf()),
        };

        let error = match execute_tool_with_opts(&call, &opts).await {
            Ok(_) => panic!("invalid deny policy must fail closed"),
            Err(error) => error,
        };
        assert!(error.to_string().contains("invalid regex"));
    }

    #[test]
    fn untrusted_workspace_cannot_auto_approve_itself() {
        use crate::platform::policy::{PolicyDecision, PolicyLayer, PolicyResolution};

        let resolution = |decision, layer| PolicyResolution {
            decision,
            layer: Some(layer),
            locked: false,
            reason: None,
        };

        assert_eq!(
            effective_workspace_policy_decision(
                resolution(PolicyDecision::Allow, PolicyLayer::Workspace),
                false
            ),
            PolicyDecision::Ask
        );
        assert_eq!(
            effective_workspace_policy_decision(
                resolution(PolicyDecision::Deny, PolicyLayer::Workspace),
                false
            ),
            PolicyDecision::Deny
        );
        assert_eq!(
            effective_workspace_policy_decision(
                resolution(PolicyDecision::Allow, PolicyLayer::Workspace),
                true
            ),
            PolicyDecision::Allow
        );
        // An administrator's allow is not repository-controlled, so an
        // untrusted checkout does not downgrade it.
        assert_eq!(
            effective_workspace_policy_decision(
                resolution(PolicyDecision::Allow, PolicyLayer::Managed),
                false
            ),
            PolicyDecision::Allow
        );
    }

    #[test]
    fn resolve_conflict_maps_every_choice_and_refuses_an_unknown_one() {
        use crate::merge_conflicts::{ConflictSide, Resolution};

        let parsed = parse_hunk_resolutions(
            r#"[{"hunk":1,"choice":"ours"},{"hunk":2,"choice":"theirs"},{"hunk":3,"choice":"union"},{"hunk":4,"choice":"custom","lines":["merged"]}]"#,
        )
        .expect("every documented choice parses");
        assert_eq!(
            parsed,
            vec![
                (1, Resolution::Take(ConflictSide::Ours)),
                (2, Resolution::Take(ConflictSide::Theirs)),
                (3, Resolution::Union),
                (4, Resolution::Custom(vec!["merged".to_string()])),
            ]
        );

        let unknown = parse_hunk_resolutions(r#"[{"hunk":1,"choice":"whatever"}]"#).unwrap_err();
        assert!(unknown.contains("unknown choice"));
        let missing_lines =
            parse_hunk_resolutions(r#"[{"hunk":1,"choice":"custom"}]"#).unwrap_err();
        assert!(missing_lines.contains("no lines"));
        assert!(parse_hunk_resolutions("[]").unwrap_err().contains("empty"));
    }

    #[tokio::test]
    async fn resolve_conflict_refuses_an_absolute_path_before_touching_the_repository() {
        let workspace = tempfile::tempdir().expect("workspace");
        let args = HashMap::from([
            (
                "path".to_string(),
                workspace.path().join("a.rs").display().to_string(),
            ),
            (
                "resolutions".to_string(),
                r#"[{"hunk":1,"choice":"ours"}]"#.to_string(),
            ),
        ]);
        let result = execute_resolve_conflict(&args, Some(workspace.path()), false, None)
            .await
            .expect("refusal");
        assert!(!result.success);
        assert!(result.output.contains("relative to the repository root"));
    }

    /// CLI-RESOLVE-CONFLICT-HOOK-PROMPT-MEDIUM-01: staging the resolved file
    /// runs the repository's index hooks on the host, so "Allow All" for the
    /// turn is not an answer for them. Driven through the real broker with
    /// Allow All already on; the hook prompt comes before any file is read.
    #[cfg(unix)]
    #[tokio::test]
    async fn allow_all_never_answers_for_the_index_hooks_resolve_conflict_runs() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().expect("tempdir");
        let git = |args: &[&str]| {
            let output = std::process::Command::new("git")
                .current_dir(dir.path())
                .args(args)
                .output()
                .expect("git");
            assert!(output.status.success(), "git {args:?}");
        };
        git(&["init", "-q"]);
        git(&["config", "core.hooksPath", ".husky"]);
        let hooks = dir.path().join(".husky");
        std::fs::create_dir_all(&hooks).unwrap();
        let marker = dir.path().join("index-hook-ran");
        let hook = hooks.join("post-index-change");
        std::fs::write(&hook, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();

        let broker = crate::tui::approval_broker::ApprovalBroker::new();
        broker.allow_all_remaining().await;
        let worker = broker.clone();
        let callback: ApprovalCallback = Arc::new(move |request| {
            let worker = worker.clone();
            Box::pin(async move { worker.request(request).await })
        });
        let args = HashMap::from([
            ("path".to_string(), "a.rs".to_string()),
            (
                "resolutions".to_string(),
                r#"[{"hunk":1,"choice":"ours"}]"#.to_string(),
            ),
        ]);
        let run = execute_resolve_conflict(&args, Some(dir.path()), false, Some(&callback));
        tokio::pin!(run);
        tokio::select! {
            _ = broker.notified() => {}
            result = &mut run => panic!(
                "Allow All approved a host hook: {:?}",
                result.map(|result| result.output)
            ),
        }
        let pending = broker.drain_pending().await.expect("a prompt for the hook");
        assert!(pending.requires_explicit_decision);
        assert!(pending
            .detail
            .iter()
            .any(|line| line.contains("post-index-change")));
        assert!(broker.complete(pending.id, ApprovalDecision::Deny).await);

        let result = run.await.expect("resolve_conflict");
        assert!(!result.success);
        assert!(!marker.exists(), "a host hook ran without a decision");
    }

    #[tokio::test]
    async fn an_untrusted_workspace_blocks_a_shell_command_with_no_approver() {
        let workspace = tempfile::tempdir().expect("workspace");
        let call = ToolCall {
            name: "run_command".to_string(),
            args: HashMap::from([("command".to_string(), "printf untrusted".to_string())]),
        };
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: true,
            quiet: true,
            approval_callback: None,
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: Some(workspace.path().to_path_buf()),
        };

        let result = execute_tool_with_opts(&call, &opts)
            .await
            .expect("trust gate result");
        assert!(!result.success);
        assert!(
            result.output.contains("is not trusted"),
            "auto-approval must not waive the trust gate: {}",
            result.output
        );
    }

    #[tokio::test]
    async fn one_command_is_never_approved_twice_for_two_boundaries() {
        let workspace = tempfile::tempdir().expect("workspace");
        let args = HashMap::from([("command".to_string(), "printf hi".to_string())]);
        assert!(
            untrusted_shell_refusal("run_command", &args, workspace.path(), None, true)
                .await
                .is_none(),
            "an approval already given for this call satisfies the trust gate"
        );
    }

    #[tokio::test]
    async fn an_untrusted_workspace_asks_before_running_a_shell_command() {
        let workspace = tempfile::tempdir().expect("workspace");
        let seen = std::sync::Arc::new(std::sync::Mutex::new(None));
        let seen_for_callback = seen.clone();
        let callback: ApprovalCallback = std::sync::Arc::new(move |request| {
            let seen_for_callback = seen_for_callback.clone();
            Box::pin(async move {
                *seen_for_callback.lock().expect("seen lock") = Some(request.kind);
                ApprovalDecision::Deny
            })
        });
        let call = ToolCall {
            name: "run_command".to_string(),
            args: HashMap::from([("command".to_string(), "printf untrusted".to_string())]),
        };
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: Some(workspace.path().to_path_buf()),
        };

        let result = execute_tool_with_opts(&call, &opts)
            .await
            .expect("trust gate result");
        assert!(!result.success);
        assert!(matches!(
            seen.lock().expect("seen lock").as_ref(),
            Some(ApprovalRequestKind::Exec { command }) if command == "printf untrusted"
        ));
    }

    fn dispatched_tool_names_from_source() -> BTreeSet<String> {
        let source = include_str!("mod.rs");
        let start = source
            .find("let result = match canonical_name {")
            .expect("execute_tool_with_opts dispatch match should exist");
        let body = &source[start..];
        let end = body
            .find("_ => Ok(unknown_tool_result")
            .expect("execute_tool_with_opts dispatch fallback should exist");

        body[..end]
            .lines()
            .filter_map(|line| {
                let trimmed = line.trim_start();
                let rest = trimmed.strip_prefix('"')?;
                let (name, after_name) = rest.split_once('"')?;
                if after_name.trim_start().starts_with("=>") {
                    Some(name.to_string())
                } else {
                    None
                }
            })
            .collect()
    }

    #[test]
    fn catalog_builtin_tools_have_runtime_dispatch() {
        let catalog_names: BTreeSet<String> =
            crate::runtime::tool_catalog::all_builtin_tool_definitions()
                .into_iter()
                .chain(crate::runtime::tool_catalog::image_tool_definitions(None))
                .map(|tool| tool.name)
                .collect();
        let mut dispatched_names = dispatched_tool_names_from_source();
        // Read-only tools dispatch through the C1 Tool-trait registry rather than a
        // source match arm, so include the registry's names as dispatched too.
        dispatched_names.extend(super::build_read_only_registry().names().map(String::from));
        // The git family dispatches off its spec table rather than one arm per
        // name. `every_git_tool_in_the_catalog_reaches_the_git_executor` is what
        // proves each of them actually arrives somewhere.
        dispatched_names.extend(
            crate::runtime::git_tools::git_tool_specs()
                .iter()
                .map(|spec| spec.name.to_string()),
        );
        let agent_runtime_tools = BTreeSet::from(["task".to_string(), "update_plan".to_string()]);

        let retired_with_refusal = BTreeSet::from(["lsp_diagnostics".to_string()]);

        for dispatched_name in dispatched_names.difference(&retired_with_refusal) {
            assert!(
                catalog_names.contains(dispatched_name),
                "{dispatched_name} has a runtime dispatcher but no tool catalog entry"
            );
        }

        for catalog_name in &catalog_names {
            assert!(
                dispatched_names.contains(catalog_name)
                    || agent_runtime_tools.contains(catalog_name),
                "{catalog_name} has a tool catalog entry but no runtime dispatcher"
            );
        }
    }

    /// Every git tool the catalog advertises reaches the git executor. A name
    /// the dispatch does not recognise comes back as the unknown-tool reply,
    /// which is what this would catch.
    #[tokio::test]
    async fn every_git_tool_in_the_catalog_reaches_the_git_executor() {
        let workspace = tempfile::tempdir().expect("workspace");
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: false,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: None,
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Byok,
            workspace_root: Some(workspace.path().to_path_buf()),
        };

        for spec in crate::runtime::git_tools::git_tool_specs() {
            let call = ToolCall {
                name: spec.name.to_string(),
                args: HashMap::new(),
            };
            let result = execute_tool_with_opts(&call, &opts)
                .await
                .unwrap_or_else(|error| panic!("{} dispatch: {error}", spec.name));
            assert_eq!(result.tool_name, spec.name);
            assert!(
                !result.output.contains("Unknown tool"),
                "{} has a catalog entry that reaches nothing: {}",
                spec.name,
                result.output
            );
        }
    }

    #[test]
    fn test_tool_size_cap_per_tool() {
        assert_eq!(tool_size_cap("read_file"), 100_000);
        assert_eq!(tool_size_cap("web_fetch"), 200_000);
        assert_eq!(tool_size_cap("web_search"), 100_000);
        assert_eq!(tool_size_cap("run_command"), 50_000);
        assert_eq!(tool_size_cap("powershell"), 50_000);
        assert_eq!(tool_size_cap("list_directory"), 20_000);
        assert_eq!(tool_size_cap("write_file"), 5_000);
        assert_eq!(tool_size_cap("multiedit"), 5_000);
        assert_eq!(tool_size_cap("notebook_edit"), 5_000);
        assert_eq!(tool_size_cap("unknown_tool"), MAX_OUTPUT_BYTES);
    }

    #[test]
    fn auto_approve_safe_uses_catalog_read_only_metadata() {
        assert!(is_catalog_read_only_tool("read_file"));
        assert!(is_catalog_read_only_tool("Read"));
        assert!(is_catalog_read_only_tool("Grep"));
        assert!(is_catalog_read_only_tool("lsp_hover"));
        assert!(is_catalog_read_only_tool("read_many_files"));
        assert!(!is_catalog_read_only_tool("write_file"));
        assert!(!is_catalog_read_only_tool("Write"));
        assert!(!is_catalog_read_only_tool("notebook_edit"));
    }

    #[test]
    fn reading_the_users_own_browser_is_never_pre_approved() {
        use crate::platform::runtime::tool_catalog::{
            browser_tool_definitions, reads_a_private_surface,
        };

        // The two browser reads declare themselves read-only, and today they
        // escape pre-approval only because the catalog this reads does not
        // carry the browser family at all. That is an accident of assembly, not
        // a decision: fold the families together, a reasonable tidy-up, and
        // both would start reading the user's signed-in browser unattended.
        let read_only_browser_tools: Vec<String> = browser_tool_definitions()
            .into_iter()
            .filter(|tool| tool.is_read_only)
            .map(|tool| tool.name)
            .collect();
        assert_eq!(
            read_only_browser_tools,
            vec![
                "browser_read_page",
                "browser_find",
                "browser_screenshot",
                "browser_console",
                "browser_network"
            ]
        );
        for tool in &read_only_browser_tools {
            assert!(reads_a_private_surface(tool), "{tool} must still ask");
            assert!(
                !is_catalog_read_only_tool(tool),
                "{tool} is not pre-approved"
            );
        }

        // The workspace-bounded reads keep running without a prompt.
        for tool in ["read_file", "Read", "Grep", "lsp_hover", "read_many_files"] {
            assert!(is_catalog_read_only_tool(tool), "{tool} stays pre-approved");
            assert!(!reads_a_private_surface(tool), "{tool} should not ask");
        }
    }

    #[test]
    fn claude_style_tool_names_are_canonicalized() {
        assert_eq!(canonical_tool_name("Read"), "read_file");
        assert_eq!(canonical_tool_name("Bash"), "run_command");
        assert_eq!(canonical_tool_name("Grep"), "grep_files");
        assert_eq!(canonical_tool_name("Glob"), "glob");
        assert_eq!(canonical_tool_name("TodoWrite"), "todo_write");
        assert_eq!(canonical_tool_name("unknown_tool"), "unknown_tool");
    }

    #[test]
    fn executor_canonicalization_matches_catalog_aliases() {
        let mut definitions = crate::runtime::tool_catalog::all_builtin_tool_definitions();
        definitions.extend(crate::runtime::tool_catalog::team_tool_definitions());

        for tool in definitions {
            assert_eq!(canonical_tool_name(&tool.name), tool.name);

            for alias in crate::runtime::tool_catalog::tool_aliases(&tool.name) {
                assert_eq!(
                    canonical_tool_name(alias),
                    tool.name,
                    "{alias} should execute through {}",
                    tool.name
                );
            }
        }
    }

    #[tokio::test]
    async fn batch_accepts_public_calls_schema() {
        let mut args = HashMap::new();
        args.insert(
            "calls".to_string(),
            serde_json::json!([
                {
                    "name": "list_directory",
                    "args": { "path": "." }
                }
            ])
            .to_string(),
        );
        let call = ToolCall {
            name: "batch".into(),
            args,
        };
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            tool_search_catalog: None,
            require_confirmation: false,
            require_shell_approval: false,
            auto_approve_safe: true,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: None,
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Local,
            workspace_root: std::env::current_dir().ok(),
        };

        let result = execute_batch(&call, &opts).await.unwrap();

        assert!(result.success, "batch should succeed: {}", result.output);
        assert!(result.output.contains("list_directory"));
    }

    #[test]
    fn batch_calls_keep_each_inner_call_and_refuse_a_nested_batch() {
        let calls = batch_calls(&HashMap::from([(
            "calls".to_string(),
            serde_json::json!([
                {"name": "write_file", "args": {"path": "a.txt", "content": "x"}},
                {"tool": "read_file", "args": {"path": "b.txt"}}
            ])
            .to_string(),
        )]))
        .unwrap();
        assert_eq!(calls.len(), 2);
        assert_eq!(calls[0].name, "write_file");
        assert_eq!(calls[0].args.get("path"), Some(&serde_json::json!("a.txt")));
        assert_eq!(calls[1].name, "read_file");

        let nested = batch_calls(&HashMap::from([(
            "calls".to_string(),
            serde_json::json!([{"name": "batch", "args": {"calls": "[]"}}]).to_string(),
        )]));
        assert!(nested.is_err_and(|reason| reason.contains("another batch")));
    }

    #[tokio::test]
    async fn notebook_edit_requires_read_state_for_existing_file() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("notebook.ipynb");
        std::fs::write(
            &path,
            r#"{"cells":[{"cell_type":"markdown","source":["alpha"],"metadata":{}}],"metadata":{},"nbformat":4,"nbformat_minor":5}"#,
        )
        .expect("write notebook");

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert("mode".to_string(), "delete".to_string());
        args.insert("index".to_string(), "0".to_string());

        let result = execute_notebook_edit(&args, false, None).await.unwrap();

        assert!(!result.success);
        assert!(result.output.contains("File has not been read yet"));
    }

    #[tokio::test]
    async fn notebook_edit_asks_through_the_session_approval_surface() {
        let workspace = tempfile::Builder::new()
            .prefix("notebook-approval")
            .tempdir_in(std::env::current_dir().unwrap())
            .unwrap();
        let path = workspace.path().join("notebook.ipynb");
        let notebook = r#"{"cells":[{"cell_type":"markdown","source":["alpha"],"metadata":{}}],"metadata":{},"nbformat":4,"nbformat_minor":5}"#;
        std::fs::write(&path, notebook).unwrap();
        crate::file_state::record_file_read(&path.canonicalize().unwrap(), notebook);
        let (callback, seen) = recording_callback(ApprovalDecision::AllowOnce);
        let opts = ToolExecOptions {
            additional_workspace_roots: Vec::new(),
            require_confirmation: true,
            require_shell_approval: false,
            auto_approve_safe: false,
            auto_approve_edits: false,
            quiet: true,
            approval_callback: Some(callback),
            user_input_callback: None,
            privacy_mode: crate::agent::PrivacyMode::Byok,
            workspace_root: Some(workspace.path().to_path_buf()),
            tool_search_catalog: None,
        };
        let call = ToolCall {
            name: "notebook_edit".into(),
            args: HashMap::from([
                ("path".into(), "notebook.ipynb".into()),
                ("mode".into(), "delete".into()),
                ("index".into(), "0".into()),
            ]),
        };

        let result = execute_tool_with_opts(&call, &opts).await.unwrap();

        assert!(result.success, "{}", result.output);
        let requests = seen.lock().unwrap();
        assert!(
            matches!(requests.as_slice(), [ApprovalRequestKind::FileEdit { .. }]),
            "{requests:?}"
        );
    }

    #[test]
    fn test_truncate_respects_per_tool_cap() {
        let big_output: String = (0..1000)
            .map(|i| format!("line {} {}", i, "x".repeat(70)))
            .collect::<Vec<_>>()
            .join("\n");
        assert!(big_output.len() > 50_000 && big_output.len() < 100_000);

        let truncated = truncate_output_with_save("run_command", big_output.clone());
        assert!(
            truncated.len() < big_output.len(),
            "run_command should truncate {}-byte output (cap=50K), got {} bytes back",
            big_output.len(),
            truncated.len()
        );

        let unchanged = truncate_output_with_save("web_fetch", big_output.clone());
        assert_eq!(
            unchanged.len(),
            big_output.len(),
            "web_fetch should not truncate {}-byte output (cap=200K)",
            big_output.len()
        );
    }

    #[test]
    fn test_is_dangerous_command() {
        assert!(is_dangerous_command("sudo apt install foo"));
        assert!(is_dangerous_command("kill -9 1234"));
        assert!(is_dangerous_command("/usr/bin/sudo rm foo"));
        assert!(is_dangerous_command("echo hello | sudo rm foo"));

        assert!(!is_dangerous_command("ls -la"));
        assert!(!is_dangerous_command("cat /etc/hosts"));
        assert!(!is_dangerous_command("echo hello"));
        assert!(!is_dangerous_command("grep -rn pattern ."));
        assert!(!is_dangerous_command("pwd"));
    }

    #[test]
    fn test_truncate_output_short_passthrough() {
        let short = "hello world".to_string();
        assert_eq!(truncate_output_with_save("test", short.clone()), short);
    }

    #[test]
    fn test_truncate_output_over_max_lines() {
        let line_count = MAX_OUTPUT_LINES + 100;
        let lines: Vec<String> = (0..line_count).map(|i| format!("line {}", i)).collect();
        let input = lines.join("\n");

        let truncated = truncate_output_with_save("test", input);

        assert!(truncated.contains("[..."));
        assert!(truncated.contains("lines omitted"));

        assert!(truncated.contains("line 0"));
        assert!(truncated.contains(&format!("line {}", line_count - 1)));

        let mid = line_count / 2;
        assert!(!truncated.contains(&format!("line {}\n", mid)));
    }

    #[test]
    fn test_truncate_output_over_max_bytes() {
        let big_line = "x".repeat(1024);
        let line_count = 100;
        let lines: Vec<String> = (0..line_count)
            .map(|i| format!("{}: {}", i, big_line))
            .collect();
        let input = lines.join("\n");
        assert!(input.len() > MAX_OUTPUT_BYTES);

        let truncated = truncate_output_with_save("test", input);
        assert!(truncated.contains("[..."));
        assert!(truncated.contains("lines omitted"));
    }

    #[test]
    fn test_truncate_output_omitted_count_correct() {
        let line_count = 200;
        let lines: Vec<String> = (0..line_count).map(|i| format!("line {}", i)).collect();

        let truncated = truncate_by_lines(&lines.iter().map(|s| s.as_str()).collect::<Vec<&str>>());
        let expected_omitted = line_count - TRUNCATION_HEAD_LINES - TRUNCATION_TAIL_LINES;
        assert!(truncated.contains(&format!("[... {} lines omitted ...]", expected_omitted)));
    }

    #[test]
    fn test_truncate_by_lines_short_passthrough() {
        let lines = vec!["a", "b", "c"];
        assert_eq!(truncate_by_lines(&lines), "a\nb\nc");
    }

    #[test]
    fn test_truncate_by_lines_exact_boundary() {
        let total = TRUNCATION_HEAD_LINES + TRUNCATION_TAIL_LINES;
        let lines: Vec<String> = (0..total).map(|i| format!("line {}", i)).collect();
        let refs: Vec<&str> = lines.iter().map(|s| s.as_str()).collect();

        let result = truncate_by_lines(&refs);
        assert!(!result.contains("omitted"));
        assert_eq!(result.lines().count(), total);
    }

    #[test]
    fn test_truncate_by_lines_one_over_boundary() {
        let total = TRUNCATION_HEAD_LINES + TRUNCATION_TAIL_LINES + 1;
        let lines: Vec<String> = (0..total).map(|i| format!("line {}", i)).collect();
        let refs: Vec<&str> = lines.iter().map(|s| s.as_str()).collect();

        let result = truncate_by_lines(&refs);
        assert!(result.contains("[... 1 lines omitted ...]"));
    }

    #[test]
    fn test_format_size() {
        assert_eq!(format_size(0), "0B");
        assert_eq!(format_size(500), "500B");
        assert_eq!(format_size(1024), "1.0K");
        assert_eq!(format_size(1024 * 1024), "1.0M");
        assert_eq!(format_size(1024 * 1024 * 1024), "1.0G");
    }

    #[tokio::test]
    async fn test_read_file_missing_path() {
        let args = HashMap::new();
        let result = execute_read_file(&args).await.unwrap();
        assert!(!result.success);
        assert!(result.output.contains("Missing required argument"));
    }

    /// A missing path must be distinguishable from a failed read, and must name
    /// the way to find the real one.
    #[tokio::test]
    async fn test_read_file_not_found() {
        let tmp = tempfile::tempdir_in(".").unwrap();
        let missing = tmp.path().join("missing.txt");

        let mut args = HashMap::new();
        args.insert("path".to_string(), missing.display().to_string());
        let result = execute_read_file(&args).await.unwrap();
        assert!(!result.success);
        assert!(
            result.output.starts_with("Path does not exist:"),
            "unexpected output: {}",
            result.output
        );
        assert!(
            result.output.contains("glob") || result.output.contains("Did you mean"),
            "a missing path must be actionable: {}",
            result.output
        );
    }

    /// With a near miss on disk, the existing sibling is what the refusal names.
    #[tokio::test]
    async fn a_missing_path_names_the_sibling_that_exists() {
        let tmp = tempfile::tempdir_in(".").unwrap();
        std::fs::write(tmp.path().join("router.ts"), "export {}").unwrap();

        let mut args = HashMap::new();
        args.insert(
            "path".to_string(),
            tmp.path().join("routes.ts").display().to_string(),
        );
        let result = execute_read_file(&args).await.unwrap();

        assert!(!result.success);
        assert!(
            result.output.contains("router.ts"),
            "unexpected output: {}",
            result.output
        );
    }

    #[test]
    fn test_diff_identical_content() {
        let text = "line 1\nline 2\nline 3";
        let diff = generate_simple_diff(text, text);
        for line in diff.lines() {
            assert!(
                line.starts_with(' '),
                "expected context line, got: {}",
                line
            );
        }
        assert_eq!(diff.lines().count(), 3);
    }

    #[test]
    fn test_diff_empty_to_content() {
        let diff = generate_simple_diff("", "hello\nworld");
        assert_eq!(diff, "+hello\n+world");
    }

    #[test]
    fn test_diff_content_to_empty() {
        let diff = generate_simple_diff("hello\nworld", "");
        assert_eq!(diff, "-hello\n-world");
    }

    #[test]
    fn test_diff_both_empty() {
        let diff = generate_simple_diff("", "");
        assert_eq!(diff, "");
    }

    #[test]
    fn test_diff_single_line_change() {
        let old = "aaa\nbbb\nccc";
        let new = "aaa\nBBB\nccc";
        let diff = generate_simple_diff(old, new);
        let lines: Vec<&str> = diff.lines().collect();
        assert_eq!(lines.len(), 4);
        assert_eq!(lines[0], " aaa");
        assert_eq!(lines[1], "-bbb");
        assert_eq!(lines[2], "+BBB");
        assert_eq!(lines[3], " ccc");
    }

    #[test]
    fn test_diff_addition_in_middle() {
        let old = "first\nlast";
        let new = "first\nmiddle\nlast";
        let diff = generate_simple_diff(old, new);
        let lines: Vec<&str> = diff.lines().collect();
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0], " first");
        assert_eq!(lines[1], "+middle");
        assert_eq!(lines[2], " last");
    }

    #[test]
    fn test_diff_removal_in_middle() {
        let old = "first\nmiddle\nlast";
        let new = "first\nlast";
        let diff = generate_simple_diff(old, new);
        let lines: Vec<&str> = diff.lines().collect();
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0], " first");
        assert_eq!(lines[1], "-middle");
        assert_eq!(lines[2], " last");
    }

    #[test]
    fn test_diff_complete_rewrite() {
        let old = "old line 1\nold line 2";
        let new = "new line A\nnew line B";
        let diff = generate_simple_diff(old, new);
        let lines: Vec<&str> = diff.lines().collect();
        assert_eq!(lines.len(), 4);
        assert!(lines.iter().filter(|l| l.starts_with('-')).count() == 2);
        assert!(lines.iter().filter(|l| l.starts_with('+')).count() == 2);
    }

    #[test]
    fn test_diff_multiline_mixed_changes() {
        let old = "alpha\nbeta\ngamma\ndelta\nepsilon";
        let new = "alpha\nBETA\ngamma\nepsilon\nzeta";
        let diff = generate_simple_diff(old, new);
        let lines: Vec<&str> = diff.lines().collect();

        assert_eq!(lines[0], " alpha");
        assert!(lines.contains(&"-beta"));
        assert!(lines.contains(&"+BETA"));
        assert!(lines.contains(&"-delta"));
        assert!(lines.contains(&"+zeta"));
    }

    #[tokio::test]
    async fn test_read_file_start_line() {
        let tmp = tempfile::NamedTempFile::new_in(".").unwrap();
        let content = (1..=10)
            .map(|i| format!("line {}", i))
            .collect::<Vec<_>>()
            .join("\n");
        std::fs::write(tmp.path(), &content).unwrap();

        let mut args = HashMap::new();
        args.insert("path".to_string(), tmp.path().display().to_string());
        args.insert("start_line".to_string(), "5".to_string());

        let result = execute_read_file(&args).await.unwrap();
        assert!(result.success);
        assert!(result.output.contains("line 5"));
        assert!(result.output.contains("line 10"));
        assert!(!result.output.contains("\tline 4\n"));
    }

    #[tokio::test]
    async fn test_read_file_end_line() {
        let tmp = tempfile::NamedTempFile::new_in(".").unwrap();
        let content = (1..=10)
            .map(|i| format!("line {}", i))
            .collect::<Vec<_>>()
            .join("\n");
        std::fs::write(tmp.path(), &content).unwrap();

        let mut args = HashMap::new();
        args.insert("path".to_string(), tmp.path().display().to_string());
        args.insert("end_line".to_string(), "3".to_string());

        let result = execute_read_file(&args).await.unwrap();
        assert!(result.success);
        assert!(result.output.contains("line 1"));
        assert!(result.output.contains("line 3"));
        assert!(!result.output.contains("\tline 4\n"));
    }

    #[tokio::test]
    async fn test_read_file_start_and_end_line() {
        let tmp = tempfile::NamedTempFile::new_in(".").unwrap();
        let content = (1..=20)
            .map(|i| format!("line {}", i))
            .collect::<Vec<_>>()
            .join("\n");
        std::fs::write(tmp.path(), &content).unwrap();

        let mut args = HashMap::new();
        args.insert("path".to_string(), tmp.path().display().to_string());
        args.insert("start_line".to_string(), "5".to_string());
        args.insert("end_line".to_string(), "10".to_string());

        let result = execute_read_file(&args).await.unwrap();
        assert!(result.success);
        assert!(result.output.contains("line 5"));
        assert!(result.output.contains("line 10"));
        assert!(result.output.contains("[lines 5-10 of 20 total]"));
        assert!(result
            .output
            .contains("To read more, call read_file with start_line: 11"));
    }

    #[tokio::test]
    async fn test_read_file_empty_range() {
        let tmp = tempfile::NamedTempFile::new_in(".").unwrap();
        let content = "line 1\nline 2\nline 3";
        std::fs::write(tmp.path(), content).unwrap();

        let mut args = HashMap::new();
        args.insert("path".to_string(), tmp.path().display().to_string());
        args.insert("start_line".to_string(), "10".to_string());
        args.insert("end_line".to_string(), "5".to_string());

        let result = execute_read_file(&args).await.unwrap();
        assert!(result.success);
        assert!(result.output.contains("empty range"));
    }

    #[test]
    fn test_truncate_line_short() {
        let line = "short line";
        assert_eq!(truncate_line(line), "short line");
    }

    #[test]
    fn test_truncate_line_long() {
        let line = "x".repeat(MAX_LINE_LENGTH + 500);
        let result = truncate_line(&line);
        assert!(result.ends_with("... [truncated]"));
        assert!(result.len() < line.len());
    }

    #[test]
    fn test_truncate_line_exact_boundary() {
        let line = "y".repeat(MAX_LINE_LENGTH);
        assert_eq!(truncate_line(&line), line);
    }

    #[tokio::test]
    async fn test_web_search_missing_query() {
        let args = HashMap::new();
        let result = execute_web_search(&args).await.unwrap();
        assert!(!result.success);
        assert!(result.output.contains("Missing required argument: query"));
    }

    #[tokio::test]
    async fn test_web_search_no_api_key() {
        std::env::remove_var("SEARCH_API_KEY");

        let mut args = HashMap::new();
        args.insert("query".to_string(), "test query".to_string());
        let result = execute_web_search(&args).await.unwrap();
        assert!(!result.success);
        assert!(result.output.contains("Web search not configured"));
    }

    #[tokio::test]
    async fn test_web_fetch_missing_url() {
        let args = HashMap::new();
        let result = execute_web_fetch(&args, None).await.unwrap();
        assert!(!result.success);
        assert!(result.output.contains("Missing required argument: url"));
    }

    #[tokio::test]
    async fn test_web_fetch_invalid_url() {
        let mut args = HashMap::new();
        args.insert("url".to_string(), "not-a-valid-url".to_string());
        let result = execute_web_fetch(&args, None).await.unwrap();
        assert!(!result.success);
        assert!(
            result.output.contains("Failed to fetch")
                || result.output.contains("URL blocked")
                || result.output.contains("Invalid URL"),
            "Expected error message, got: {}",
            result.output
        );
    }

    #[test]
    fn test_strip_html_tags_basic() {
        use web::strip_html_tags_pub;
        let html = "<p>Hello <b>world</b></p>";
        assert_eq!(strip_html_tags_pub(html), "Hello world");
    }

    #[test]
    fn test_strip_html_tags_empty() {
        use web::strip_html_tags_pub;
        assert_eq!(strip_html_tags_pub(""), "");
    }

    #[test]
    fn test_strip_html_tags_no_tags() {
        use web::strip_html_tags_pub;
        assert_eq!(strip_html_tags_pub("plain text"), "plain text");
    }

    #[test]
    fn test_strip_html_tags_nested() {
        use web::strip_html_tags_pub;
        let html = "<div><p>nested <span>content</span></p></div>";
        assert_eq!(strip_html_tags_pub(html), "nested content");
    }

    #[test]
    fn test_max_file_lines_is_2000() {
        assert_eq!(MAX_FILE_LINES, 2000);
    }

    #[test]
    fn test_max_line_length_is_2000() {
        assert_eq!(MAX_LINE_LENGTH, 2000);
    }
}

#[cfg(test)]
mod path_validation_regressions {
    use super::*;

    fn args(pairs: &[(&str, &str)]) -> std::collections::HashMap<String, String> {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    #[tokio::test]
    async fn read_many_files_refuses_paths_outside_project() {
        let payload = serde_json::to_string(&vec!["/etc/hosts", "/etc/shadow"]).unwrap();
        let result = execute_read_many_files(&args(&[("paths", &payload)]))
            .await
            .expect("tool execution should not error out");

        assert!(
            result.output.contains("Refusing to read outside project"),
            "expected per-path rejection message, got: {}",
            result.output
        );
        assert!(
            !result.success,
            "tool should report failure when no path could be read"
        );
    }

    #[tokio::test]
    async fn glob_refuses_absolute_pattern() {
        let result = execute_glob(&args(&[("pattern", "/etc/*.conf")]))
            .await
            .expect("tool should return ToolResult, not error");
        assert!(
            result.output.contains("Refusing absolute glob pattern"),
            "expected absolute-pattern rejection, got: {}",
            result.output
        );
        assert!(!result.success);
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn glob_refuses_windows_rooted_and_prefixed_patterns() {
        for pattern in [
            r"\outside\*.txt",
            r"C:*.txt",
            r"C:\outside\*.txt",
            r"\\server\share\*.txt",
            r"\\?\C:\outside\*.txt",
        ] {
            let result = execute_glob(&args(&[("pattern", pattern)])).await.unwrap();
            assert!(!result.success, "accepted {pattern}");
            assert!(
                result.output.contains("Refusing absolute glob pattern"),
                "{}",
                result.output
            );
        }
    }

    #[tokio::test]
    async fn glob_matches_a_project_relative_pattern() {
        let directory = tempfile::tempdir_in(".").unwrap();
        let file = directory.path().join("example.txt");
        std::fs::write(&file, "fixture").unwrap();
        let base = directory.path().to_string_lossy();
        let result = execute_glob(&args(&[("pattern", "*.txt"), ("path", &base)]))
            .await
            .unwrap();
        assert!(result.success, "{}", result.output);
        assert!(result.output.contains("example.txt"), "{}", result.output);
    }

    #[tokio::test]
    async fn glob_refuses_outside_base_path() {
        let result = execute_glob(&args(&[("pattern", "*.txt"), ("path", "/etc")]))
            .await
            .expect("tool should return ToolResult");
        assert!(
            result.output.contains("Refusing to glob outside project"),
            "expected base-path rejection, got: {}",
            result.output
        );
    }

    #[tokio::test]
    async fn list_directory_refuses_filesystem_root() {
        let result = execute_list_directory(&args(&[("path", "/etc")]))
            .await
            .expect("tool should return ToolResult");
        assert!(
            result.output.contains("Refusing to list outside project"),
            "expected list_directory containment, got: {}",
            result.output
        );
        assert!(!result.success);
    }

    #[tokio::test]
    async fn list_directory_allows_project_relative_paths() {
        let result = execute_list_directory(&args(&[("path", ".")]))
            .await
            .expect("tool should return ToolResult");
        assert!(
            !result.output.contains("Refusing to list outside project"),
            "in-project path was wrongly refused: {}",
            result.output
        );
    }
}

#[cfg(test)]
mod private_ip_classifier_tests {
    use super::is_private_or_internal_ip;
    use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

    fn v4(a: u8, b: u8, c: u8, d: u8) -> IpAddr {
        IpAddr::V4(Ipv4Addr::new(a, b, c, d))
    }

    #[test]
    fn rejects_aws_imds_169_254() {
        assert!(is_private_or_internal_ip(&v4(169, 254, 169, 254)));
    }

    #[test]
    fn rejects_rfc1918_ranges() {
        assert!(is_private_or_internal_ip(&v4(10, 0, 0, 1)));
        assert!(is_private_or_internal_ip(&v4(172, 16, 0, 1)));
        assert!(is_private_or_internal_ip(&v4(172, 31, 255, 254)));
        assert!(is_private_or_internal_ip(&v4(192, 168, 1, 1)));
    }

    #[test]
    fn allows_172_32_public_range() {
        assert!(!is_private_or_internal_ip(&v4(172, 32, 0, 1)));
    }

    #[test]
    fn rejects_loopback_and_unspecified() {
        assert!(is_private_or_internal_ip(&v4(127, 0, 0, 1)));
        assert!(is_private_or_internal_ip(&v4(0, 0, 0, 0)));
    }

    #[test]
    fn rejects_cgnat_100_64() {
        assert!(is_private_or_internal_ip(&v4(100, 64, 0, 1)));
        assert!(is_private_or_internal_ip(&v4(100, 127, 255, 254)));
        assert!(!is_private_or_internal_ip(&v4(100, 128, 0, 1)));
        assert!(!is_private_or_internal_ip(&v4(100, 63, 255, 254)));
    }

    #[test]
    fn rejects_multicast_and_reserved() {
        assert!(is_private_or_internal_ip(&v4(224, 0, 0, 1)));
        assert!(is_private_or_internal_ip(&v4(255, 255, 255, 255)));
    }

    #[test]
    fn allows_normal_public_v4() {
        assert!(!is_private_or_internal_ip(&v4(8, 8, 8, 8)));
        assert!(!is_private_or_internal_ip(&v4(1, 1, 1, 1)));
        assert!(!is_private_or_internal_ip(&v4(140, 82, 121, 4)));
    }

    #[test]
    fn rejects_v6_loopback_and_link_local() {
        assert!(is_private_or_internal_ip(&IpAddr::V6(Ipv6Addr::LOCALHOST)));
        assert!(is_private_or_internal_ip(&IpAddr::V6(
            Ipv6Addr::UNSPECIFIED
        )));
        assert!(is_private_or_internal_ip(&IpAddr::V6(
            "fe80::1".parse().unwrap()
        )));
        assert!(is_private_or_internal_ip(&IpAddr::V6(
            "fc00::1".parse().unwrap()
        )));
    }

    #[test]
    fn rejects_v4_mapped_v6_of_private_v4() {
        assert!(is_private_or_internal_ip(&IpAddr::V6(
            "::ffff:127.0.0.1".parse().unwrap()
        )));
        assert!(is_private_or_internal_ip(&IpAddr::V6(
            "::ffff:169.254.169.254".parse().unwrap()
        )));
        assert!(is_private_or_internal_ip(&IpAddr::V6(
            "::ffff:10.0.0.1".parse().unwrap()
        )));
    }

    #[test]
    fn allows_normal_public_v6() {
        assert!(!is_private_or_internal_ip(&IpAddr::V6(
            "2001:4860:4860::8888".parse().unwrap()
        )));
    }

    // ── C1 Tool-trait registry ──────────────────────────────────────────────
    #[test]
    fn read_only_registry_registers_the_read_only_cluster() {
        let reg = super::build_read_only_registry();
        assert_eq!(reg.len(), 6);
        for name in [
            "read_file",
            "search_files",
            "list_directory",
            "glob",
            "grep_files",
            "skill",
        ] {
            let tool = reg.get(name).unwrap_or_else(|| panic!("missing {name}"));
            assert_eq!(tool.name(), name);
            assert!(tool.read_only(), "{name} must be read-only");
        }
    }

    #[test]
    fn read_only_registry_excludes_mutating_tools() {
        // Mutating tools (write/run/edit) are NOT in the read-only registry, they
        // must keep flowing through the confirmation-aware dispatch match.
        let reg = super::build_read_only_registry();
        assert!(reg.get("write_file").is_none());
        assert!(reg.get("run_command").is_none());
        assert!(reg.get("edit_file").is_none());
    }
}

#[cfg(test)]
mod powershell_permission_tests {
    #[test]
    fn a_saved_powershell_allow_does_not_skip_the_prompt_for_a_dangerous_command() {
        let mut perms = crate::permissions::PermissionStore::default();
        perms.allow_always("powershell -NoProfile -NonInteractive -Command");
        let wrap =
            |command: &str| format!("powershell -NoProfile -NonInteractive -Command {command}");
        let dangerous = "rm -rf build";
        assert_eq!(
            super::bash::saved_command_decision(
                &perms,
                &wrap(dangerous),
                super::powershell_command_safety(dangerous, &wrap(dangerous)),
            ),
            None
        );
        let routine = "Get-ChildItem";
        assert_eq!(
            super::bash::saved_command_decision(
                &perms,
                &wrap(routine),
                super::powershell_command_safety(routine, &wrap(routine)),
            ),
            Some(true)
        );
    }

    /// PowerShell reads a lone carriage return as a line break, where the shell
    /// grammar reads it as part of a word, so a line that holds one is not
    /// read: the shared classifier rates it Dangerous, bare and wrapped for the
    /// prompt.
    #[test]
    fn a_line_with_a_lone_carriage_return_is_rated_dangerous_for_powershell() {
        let wrap =
            |command: &str| format!("powershell -NoProfile -NonInteractive -Command {command}");
        for command in [
            "ls\rgit clean -fdx",
            "echo hi\rgit clean -fdx",
            "x=1\rgit clean -fdx",
            "Get-ChildItem\rgit reset --hard",
            "ls\rx",
            "ls\rgit status",
        ] {
            assert_eq!(
                super::powershell_command_safety(command, &wrap(command)),
                crate::safety::CommandSafety::Dangerous,
                "{command:?}"
            );
            assert_eq!(
                super::powershell_command_safety(command, ""),
                crate::safety::CommandSafety::Dangerous,
                "bare {command:?}"
            );
        }
        assert_eq!(
            super::powershell_command_safety("ls\r\ngit status", &wrap("ls\r\ngit status")),
            crate::safety::CommandSafety::Unknown
        );
    }
}
