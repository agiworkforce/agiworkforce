use agiworkforce_protocol::agent_events::AgentEventToolCategory;
use agiworkforce_protocol::tool_primitive::{
    tool_error_json_schema, tool_result_json_schema, TOOL_CONTRACT_VERSION,
};

use crate::models::ToolDefinition;

/// Builder helper: only the API-visible fields are required; Phase 6 / Phase 8
/// metadata defaults to safe values (not read-only, not concurrency-safe, no
/// per-tool size override). Read-only tools should call `.read_only()`.
fn def(name: &str, description: &str, input_schema: serde_json::Value) -> ToolDefinition {
    ToolDefinition {
        name: name.to_string(),
        description: description.to_string(),
        input_schema,
        is_read_only: false,
        is_concurrency_safe: false,
        max_result_size_chars: None,
        should_defer: false,
        aliases: tool_aliases(name)
            .iter()
            .map(|alias| alias.to_string())
            .collect(),
        owner: tool_owner(name).to_string(),
        permission_class: "mutating".to_string(),
        diagnostic_tags: diagnostic_tags(name, "mutating"),
        stable_id: tool_stable_id(name),
        contract_version: TOOL_CONTRACT_VERSION,
        capability: capability_label(tool_capability(name)),
        timeout_ms: tool_timeout(name).map(|timeout| timeout.as_millis() as u64),
        result_schema: Some(tool_result_json_schema()),
        error_schema: Some(tool_error_json_schema()),
    }
}

pub fn tool_stable_id(name: &str) -> String {
    format!("agiworkforce.tool.{}", canonical_tool_name(name))
}

pub fn mcp_tool_stable_id(server_name: &str, tool_name: &str) -> String {
    format!("agiworkforce.mcp.{server_name}.{tool_name}")
}

pub fn capability_label(category: AgentEventToolCategory) -> String {
    serde_json::to_value(category)
        .ok()
        .and_then(|value| value.as_str().map(str::to_string))
        .unwrap_or_default()
}

pub const BROWSER_TOOLS: [&str; 10] = [
    "browser_read_page",
    "browser_find",
    "browser_click",
    "browser_type",
    "browser_fill_form",
    "browser_navigate",
    "browser_history",
    "browser_screenshot",
    "browser_console",
    "browser_network",
];

pub fn is_browser_tool(name: &str) -> bool {
    BROWSER_TOOLS.contains(&name)
}

pub fn tool_timeout(name: &str) -> Option<std::time::Duration> {
    match canonical_tool_name(name) {
        "run_command" | "search_files" | "grep_files" => Some(crate::tools::COMMAND_TIMEOUT),
        "web_fetch" => Some(crate::tools::WEB_FETCH_CALL_TIMEOUT),
        "web_search" => Some(crate::tools::WEB_SEARCH_TIMEOUT),
        browser if is_browser_tool(browser) => Some(crate::browser_bridge::COMMAND_TIMEOUT),
        _ => None,
    }
}

pub fn tool_capability(name: &str) -> AgentEventToolCategory {
    let normalized = name.to_ascii_lowercase().replace(['-', ' '], "_");
    if normalized.contains("web_search") || normalized == "search_web" {
        AgentEventToolCategory::WebSearch
    } else if normalized.contains("web_fetch")
        || normalized.contains("fetch_url")
        || normalized == "fetch"
    {
        AgentEventToolCategory::WebFetch
    } else if normalized.contains("computer")
        || normalized.contains("browser")
        || normalized.contains("screenshot")
    {
        AgentEventToolCategory::ComputerUse
    } else if normalized.contains("code_execution")
        || normalized == "python"
        || normalized == "javascript"
    {
        AgentEventToolCategory::CodeExecution
    } else if normalized.contains("shell")
        || normalized.contains("command")
        || normalized == "bash"
        || normalized == "exec"
    {
        AgentEventToolCategory::Shell
    } else if normalized.contains("skill") {
        AgentEventToolCategory::Skill
    } else if normalized.contains("memory") {
        AgentEventToolCategory::Memory
    } else if normalized.contains("artifact") || normalized.contains("present_file") {
        AgentEventToolCategory::Artifact
    } else if normalized.contains("connector") {
        AgentEventToolCategory::Connector
    } else if normalized.contains("mcp") {
        AgentEventToolCategory::Mcp
    } else if [
        "git_",
        "read",
        "write",
        "edit",
        "patch",
        "file",
        "directory",
        "list_dir",
        "glob",
        "grep",
    ]
    .iter()
    .any(|fragment| normalized.contains(fragment))
    {
        AgentEventToolCategory::Filesystem
    } else {
        AgentEventToolCategory::Other
    }
}

/// Builder extension for the catalog. `ToolDefinition` moved into the shared
/// `agiworkforce-llm` crate (Wave 5c1), so these CLI-local builder helpers
/// live on an extension trait instead of an inherent impl.
trait ToolDefinitionCatalogExt: Sized {
    fn read_only(self) -> Self;
    fn control(self) -> Self;
    fn interactive(self) -> Self;
    fn with_size_cap(self, max_chars: usize) -> Self;
    fn deferred(self) -> Self;
}

impl ToolDefinitionCatalogExt for ToolDefinition {
    /// Mark a tool as read-only and concurrency-safe (Phase 6). Read-only
    /// tools never mutate filesystem / network state and can run in parallel.
    fn read_only(mut self) -> Self {
        self.is_read_only = true;
        self.is_concurrency_safe = true;
        self.permission_class = "read_only".to_string();
        self.diagnostic_tags = diagnostic_tags(&self.name, "read_only");
        self
    }

    /// Mark a tool as a control-plane tool. These tools change agent/session
    /// state but do not directly mutate user files or external systems.
    fn control(mut self) -> Self {
        self.permission_class = "control".to_string();
        self.diagnostic_tags = diagnostic_tags(&self.name, "control");
        self
    }

    /// Mark a tool that requires live user interaction instead of file/network
    /// mutation.
    fn interactive(mut self) -> Self {
        self.permission_class = "interactive".to_string();
        self.diagnostic_tags = diagnostic_tags(&self.name, "interactive");
        self
    }

    /// Override the per-tool result size cap in chars (Phase 8). None falls
    /// back to the global `MAX_OUTPUT_BYTES`.
    fn with_size_cap(mut self, max_chars: usize) -> Self {
        self.max_result_size_chars = Some(max_chars);
        self
    }

    /// Phase E (W2-W6): mark this tool as deferred, excluded from the
    /// model's initial schema list. The model loads it on demand via
    /// `tool_search`. Always read-only too (deferred tools are niche and
    /// never need mutation permissions before they're loaded).
    fn deferred(mut self) -> Self {
        self.should_defer = true;
        self
    }
}

/// The line a surface shows for a tool call, or `None` when the tool has none.
pub fn tool_status_line(
    tool_name: &str,
    argument: impl Fn(&str) -> Option<String>,
) -> Option<String> {
    let canonical = canonical_tool_name(tool_name);
    let value = |key: &str| argument(key).filter(|found| !found.trim().is_empty());
    match canonical {
        "browser_read_page" => Some("Read the active tab".to_string()),
        "browser_screenshot" => Some("Captured the active tab".to_string()),
        "browser_click" => Some(format!("Click({})", value("selector").unwrap_or_default())),
        "browser_type" => Some(format!("Type({})", value("selector").unwrap_or_default())),
        "browser_navigate" => Some(format!("Open({})", value("url").unwrap_or_default())),
        "browser_find" => Some(match value("query") {
            Some(query) => format!("Find({query})"),
            None => "List the page's controls".to_string(),
        }),
        "browser_fill_form" => Some("Fill in the form".to_string()),
        "browser_history" => Some(match value("direction").as_deref() {
            Some("forward") => "Go forward".to_string(),
            _ => "Go back".to_string(),
        }),
        "browser_console" => Some(match value("pattern") {
            Some(pattern) => format!("Read the console ({pattern})"),
            None => "Read the console".to_string(),
        }),
        "browser_network" => Some(match value("pattern") {
            Some(pattern) => format!("Read network requests ({pattern})"),
            None => "Read network requests".to_string(),
        }),
        "run_command" | "powershell" => value("command"),
        "command_output" => Some(match (value("id"), value("input")) {
            (Some(id), Some(_)) => format!("Type into {id}"),
            (Some(id), None) => format!("Read {id}"),
            (None, _) => "List background commands".to_string(),
        }),
        "command_stop" => value("id").map(|id| format!("Stop {id}")),
        "read_file" | "write_file" | "edit_file" | "multiedit" | "list_directory"
        | "notebook_edit" => value("path"),
        "search_files" | "grep_files" | "glob" => value("pattern").or_else(|| value("query")),
        "web_search" => value("query"),
        "web_fetch" => value("url"),
        "generate_image" => value("prompt"),
        "editor_problems" => value("path"),
        "agent" | "spawn_teammate" => value("name"),
        _ => None,
    }
}

/// What a tool is doing, in words a person reads and in the present progressive
/// the shared step labels change the tense of ("Running" to "Ran"). For the
/// calls [`tool_status_line`] has no line for, and for naming a tool in a
/// question. A connector's tool, whose name is its server's own, is named as such.
pub fn tool_activity(tool_name: &str) -> String {
    let words = |name: &str| name.replace(['_', '-'], " ");
    let activity = match canonical_tool_name(tool_name) {
        "ask_user" => "Asking you a question",
        "read_file" => "Reading a file",
        "read_many_files" => "Reading files",
        "write_file" => "Writing a file",
        "edit_file" | "multiedit" => "Editing a file",
        "apply_patch" => "Editing files",
        "notebook_edit" => "Editing a notebook",
        "list_directory" => "Listing a folder",
        "glob" => "Looking for files",
        "search_files" | "grep_files" => "Searching files",
        "run_command" | "powershell" => "Running a command",
        "command_output" => "Reading a background command",
        "command_stop" => "Stopping a background command",
        "batch" => "Running several steps",
        "web_search" => "Searching the web",
        "web_fetch" => "Reading a web page",
        "generate_image" => "Creating an image",
        "todo_read" => "Reading the to-do list",
        "todo_write" => "Updating the to-do list",
        "update_plan" => "Updating the plan",
        "memory" => "Using memory",
        "skill" => "Using a skill",
        "tool_search" => "Looking for a tool",
        "advisor" => "Asking another model for advice",
        "task" | "agent" => "Using a helper agent",
        "spawn_teammate" => "Starting a helper agent",
        "list_teammates" => "Listing the helper agents",
        "send_message" => "Writing to a helper agent",
        "read_messages" => "Reading messages from helper agents",
        "team_task" => "Updating the shared task list",
        "cron_create" => "Creating a scheduled task",
        "cron_delete" => "Deleting a scheduled task",
        "cron_list" => "Listing scheduled tasks",
        "enter_worktree" => "Creating a worktree",
        "exit_worktree" => "Removing a worktree",
        "list_worktrees" | "git_worktrees" => "Listing worktrees",
        "lsp_definition" => "Looking up a definition",
        "lsp_hover" => "Looking up a symbol",
        "lsp_completion" => "Looking up completions",
        "lsp_document_symbols" => "Listing the symbols in a file",
        "lsp_format" => "Formatting a file",
        "resolve_conflict" => "Resolving a merge conflict",
        "git_status" => "Checking what changed",
        "git_diff" => "Reading the changes",
        "git_show" => "Reading a commit",
        "git_log" => "Reading the commit history",
        "git_branches" => "Listing branches",
        "git_stash_list" => "Listing stashed changes",
        "git_stage" => "Staging changes",
        "git_unstage" => "Unstaging changes",
        "git_commit" => "Committing changes",
        "git_branch_create" => "Creating a branch",
        "git_branch_delete" => "Deleting a branch",
        "git_merge" => "Merging a branch",
        "git_rebase" => "Rebasing the branch",
        "git_cherry_pick" => "Applying a commit from another branch",
        "git_revert" => "Reverting a commit",
        "git_stash" => "Stashing or restoring changes",
        "git_stash_drop" => "Deleting stashed changes",
        "git_fetch" => "Fetching from the remote",
        "git_pull" => "Pulling from the remote",
        "git_push" => "Pushing to the remote",
        "git_reset" => "Moving the branch to another commit",
        "git_clean" => "Deleting files git does not track",
        "editor_problems" => "Reading the editor's problems",
        "editor_tabs" => "Reading the open tabs",
        "editor_terminal" => "Reading the editor's terminals",
        "browser_read_page" => "Reading the active tab",
        "browser_screenshot" => "Taking a screenshot of the active tab",
        "browser_click" => "Clicking on the page",
        "browser_type" => "Typing on the page",
        "browser_navigate" => "Opening a page",
        "browser_find" => "Looking for something on the page",
        "browser_fill_form" => "Filling in a form",
        "browser_history" => "Going to another page in the history",
        "browser_console" => "Reading the console",
        "browser_network" => "Reading network requests",
        other => {
            return match other
                .strip_prefix("mcp__")
                .and_then(|rest| rest.split_once("__"))
            {
                Some((server, tool)) => {
                    format!("Using {} from {}", words(tool), words(server))
                }
                None => format!("Running {}", words(other)),
            }
        }
    };
    activity.to_string()
}

/// [`tool_activity`] inside a sentence: "Allow staging changes?".
pub fn tool_activity_phrase(tool_name: &str) -> String {
    let activity = tool_activity(tool_name);
    let mut letters = activity.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_lowercase().chain(letters).collect()
    })
}

/// Canonicalize reference-compatible and AGI compatibility aliases to executor names.
pub fn canonical_tool_name(tool_name: &str) -> &str {
    match tool_name {
        "Read" | "read" | "ReadFile" => "read_file",
        "Write" | "write" | "WriteFile" => "write_file",
        "Edit" | "edit" | "EditFile" => "edit_file",
        "MultiEdit" | "multi_edit" | "Multi_Edit" => "multiedit",
        "Bash" | "bash" | "Shell" | "shell" | "RunCommand" => "run_command",
        "BashOutput" | "WriteStdin" | "write_stdin" => "command_output",
        "KillShell" | "KillBash" => "command_stop",
        "PowerShell" => "powershell",
        "Glob" | "glob_search" | "GlobSearch" => "glob",
        "Grep" | "grep" | "GrepFiles" | "grep_search" | "GrepSearch" => "grep_files",
        "LS" | "Ls" | "ls" | "List" | "ListDirectory" => "list_directory",
        "WebFetch" => "web_fetch",
        "WebSearch" => "web_search",
        "ToolSearch" => "tool_search",
        "Skill" => "skill",
        "ApplyPatch" => "apply_patch",
        "ResolveConflict" => "resolve_conflict",
        "Batch" => "batch",
        "NotebookEdit" => "notebook_edit",
        "TodoRead" => "todo_read",
        "TodoWrite" => "todo_write",
        "AskUser" | "AskUserQuestion" => "ask_user",
        "ReadManyFiles" => "read_many_files",
        "CronCreate" => "cron_create",
        "CronDelete" => "cron_delete",
        "CronList" => "cron_list",
        "Advisor" => "advisor",
        "EnterWorktree" => "enter_worktree",
        "ExitWorktree" => "exit_worktree",
        "ListWorktrees" => "list_worktrees",
        _ => tool_name,
    }
}

pub fn tool_aliases(tool_name: &str) -> &'static [&'static str] {
    match tool_name {
        "read_file" => &["Read", "read", "ReadFile"],
        "write_file" => &["Write", "write", "WriteFile"],
        "edit_file" => &["Edit", "edit", "EditFile"],
        "multiedit" => &["MultiEdit", "multi_edit", "Multi_Edit"],
        "run_command" => &["Bash", "bash", "Shell", "shell", "RunCommand"],
        "command_output" => &["BashOutput", "WriteStdin", "write_stdin"],
        "command_stop" => &["KillShell", "KillBash"],
        "powershell" => &["PowerShell"],
        "glob" => &["Glob", "glob_search", "GlobSearch"],
        "grep_files" => &["Grep", "grep", "GrepFiles", "grep_search", "GrepSearch"],
        "list_directory" => &["LS", "Ls", "ls", "List", "ListDirectory"],
        "web_fetch" => &["WebFetch"],
        "web_search" => &["WebSearch"],
        "tool_search" => &["ToolSearch"],
        "skill" => &["Skill"],
        "apply_patch" => &["ApplyPatch"],
        "resolve_conflict" => &["ResolveConflict"],
        "batch" => &["Batch"],
        "notebook_edit" => &["NotebookEdit"],
        "todo_read" => &["TodoRead"],
        "todo_write" => &["TodoWrite"],
        "ask_user" => &["AskUser", "AskUserQuestion"],
        "read_many_files" => &["ReadManyFiles"],
        "cron_create" => &["CronCreate"],
        "cron_delete" => &["CronDelete"],
        "cron_list" => &["CronList"],
        "advisor" => &["Advisor"],
        "enter_worktree" => &["EnterWorktree"],
        "exit_worktree" => &["ExitWorktree"],
        "list_worktrees" => &["ListWorktrees"],
        _ => &[],
    }
}

pub fn policy_alias_matches_tool(alias: &str, tool_name: &str) -> bool {
    if alias.eq_ignore_ascii_case(tool_name) {
        return true;
    }

    let normalized = normalize_policy_alias(alias);
    policy_alias_tool_names(normalized.as_str()).contains(&tool_name)
}

pub fn policy_alias_tools(alias: &str) -> Vec<String> {
    let names = policy_alias_tool_names(normalize_policy_alias(alias).as_str());
    if names.is_empty() {
        vec![alias.to_string()]
    } else {
        names.iter().map(|name| (*name).to_string()).collect()
    }
}

fn policy_alias_tool_names(alias: &str) -> &'static [&'static str] {
    match alias {
        "bash" | "shell" | "runcommand" => &["run_command"],
        "powershell" => &["powershell"],
        "read" | "readfile" => &["read_file", "read_many_files"],
        "readmanyfiles" => &["read_many_files"],
        "write" | "writefile" => &["write_file"],
        "edit" | "editfile" => &["edit_file", "multiedit", "apply_patch"],
        "multiedit" => &["multiedit"],
        "applypatch" => &["apply_patch"],
        "resolveconflict" => &["resolve_conflict"],
        "grep" | "grepfiles" => &["grep_files", "search_files"],
        "glob" => &["glob"],
        "list" | "ls" | "listdirectory" => &["list_directory"],
        "webfetch" => &["web_fetch"],
        "websearch" => &["web_search"],
        "toolsearch" => &["tool_search"],
        "skill" => &["skill"],
        "task" => &["task"],
        "agent" => &["agent"],
        "batch" => &["batch"],
        "todoread" => &["todo_read"],
        "todowrite" => &["todo_write"],
        "askuser" => &["ask_user"],
        _ => &[],
    }
}

fn normalize_policy_alias(alias: &str) -> String {
    alias
        .chars()
        .filter(|ch| *ch != '_' && *ch != '-' && !ch.is_whitespace())
        .flat_map(char::to_lowercase)
        .collect()
}

fn tool_owner(name: &str) -> &'static str {
    if name.starts_with("git_") {
        return "cli-git";
    }
    match name {
        "read_file" | "write_file" | "edit_file" | "multiedit" | "read_many_files"
        | "notebook_edit" => "cli-file-tools",
        "run_command" | "command_output" | "command_stop" | "powershell" | "batch" => {
            "cli-exec-tools"
        }
        "search_files" | "grep_files" | "glob" | "list_directory" => "cli-navigation",
        "web_search" | "web_fetch" | "tool_search" => "cli-research",
        "skill" => "cli-skills",
        "memory" => "cli-memory",
        "task" | "agent" => "cli-subagents",
        "cron_create" | "cron_delete" | "cron_list" => "cli-scheduler",
        "enter_worktree" | "exit_worktree" | "list_worktrees" => "cli-worktree",
        "lsp_definition"
        | "lsp_hover"
        | "lsp_diagnostics"
        | "lsp_completion"
        | "lsp_document_symbols"
        | "lsp_format" => "cli-lsp",
        "todo_read" | "todo_write" | "update_plan" => "cli-planning",
        "ask_user" => "cli-human-input",
        "send_message" | "team_task" | "read_messages" | "list_teammates" | "spawn_teammate" => {
            "cli-team-collaboration"
        }
        "advisor" => "cli-advisor",
        "apply_patch" | "resolve_conflict" => "cli-patch-tools",
        browser if is_browser_tool(browser) => "cli-browser",
        _ => "cli-runtime",
    }
}

fn diagnostic_tags(name: &str, permission_class: &str) -> Vec<String> {
    vec![
        "builtin".to_string(),
        tool_owner(name).to_string(),
        permission_class.to_string(),
    ]
}

fn tool_spec_matches_schema(spec: &str, tool_name: &str) -> bool {
    let alias = spec
        .split_once('(')
        .map(|(alias, _)| alias)
        .unwrap_or(spec)
        .trim();

    alias.eq_ignore_ascii_case(tool_name) || canonical_tool_name(alias) == tool_name
}

/// Room for the longest answer to every question one `ask_user` call may put,
/// so what the user wrote always reaches the agent whole.
const ASK_USER_RESULT_CHARS: usize = 200_000;

fn ask_user_schema() -> serde_json::Value {
    let limits = crate::tools::user_questions::question_limits();
    let options = serde_json::json!({
        "type": "array",
        "maxItems": limits.options,
        "description": "Short answers the user can choose. Give an option a description or a text preview when it helps explain the choice.",
        "items": {
            "anyOf": [
                {"type": "string"},
                {
                    "type": "object",
                    "properties": {
                        "label": {"type": "string", "maxLength": limits.label_chars},
                        "description": {"type": "string", "maxLength": limits.description_chars},
                        "preview": {"type": "string", "maxLength": limits.preview_chars, "description": "Plain text, such as a code snippet or sample output"},
                    },
                    "required": ["label"],
                    "additionalProperties": false,
                },
            ],
        },
    });
    let header = serde_json::json!({"type": "string", "maxLength": limits.header_chars, "description": "A few words naming what the question is about, such as \"Failed deliveries\""});
    let multi_select = serde_json::json!({"type": "boolean", "description": "true when several options can apply at once; default false"});
    serde_json::json!({
        "type": "object",
        "properties": {
            "question": {"type": "string", "maxLength": limits.question_chars, "description": "The question to ask or the decision to approve. Leave it out when you send questions."},
            "header": header,
            "options": options,
            "multi_select": multi_select,
            "questions": {
                "type": "array",
                "minItems": 1,
                "maxItems": limits.questions,
                "description": "Several related questions, asked together and answered one after another",
                "items": {
                    "type": "object",
                    "properties": {
                        "header": header,
                        "question": {"type": "string", "maxLength": limits.question_chars},
                        "options": options,
                        "multi_select": multi_select,
                    },
                    "required": ["question"],
                    "additionalProperties": false,
                },
            },
            "kind": {"type": "string", "enum": ["question", "approval"], "description": "question for an answer (default); approval for an approve or decline decision, which takes question alone"},
        },
        "required": [],
    })
}

pub fn tool_result_size_cap(tool_name: &str) -> Option<usize> {
    let canonical_name = canonical_tool_name(tool_name);
    built_in_tool_definitions()
        .into_iter()
        .chain(team_tool_definitions())
        .find(|tool| tool.name == canonical_name)
        .and_then(|tool| tool.max_result_size_chars)
}

/// The tools that change a file's contents in place.
///
/// `acceptEdits` means edits, not everything that mutates. `run_command` is in
/// the same permission class as these and must keep asking: a mode named for
/// file edits that silently started running shell commands would be a larger
/// hole than the one it closes.
pub fn is_file_edit_tool(tool_name: &str) -> bool {
    matches!(
        canonical_tool_name(tool_name),
        "write_file"
            | "edit_file"
            | "multiedit"
            | "apply_patch"
            | "resolve_conflict"
            | "notebook_edit"
            | "lsp_format"
    )
}

/// Tools that read something private to the user rather than the workspace.
///
/// Read-only answers "does this mutate", which is not the same question as "may
/// this run without asking". These two read the browser the user is actually
/// signed in to, so what comes back can be their bank, their mail or a private
/// repository, and it lands in the model's context and the session transcript.
/// A file read is bounded by the workspace; this is not.
///
/// They escape pre-approval today only because the catalog the approval engine
/// scans does not carry the browser family, which is an accident of assembly
/// rather than a decision. This states the decision, so merging those lists
/// stays the tidy-up it looks like instead of silently letting `--yes`,
/// `acceptEdits`, `dontAsk`, the daemon, cron and A2A sessions read the user's
/// browser unattended.
pub fn reads_a_private_surface(tool_name: &str) -> bool {
    matches!(
        canonical_tool_name(tool_name),
        "browser_read_page"
            | "browser_find"
            | "browser_screenshot"
            | "browser_console"
            | "browser_network"
            | "editor_terminal"
    )
}

pub fn is_plan_mode_mutating_tool_definition(tool_definition: &ToolDefinition) -> bool {
    // A question changes nothing, and a plan is when most of them come up.
    !matches!(tool_definition.name.as_str(), "update_plan" | "ask_user")
        && !tool_definition.is_read_only
        && tool_definition.permission_class != "read_only"
}

pub fn is_plan_mode_mutating_tool(tool_name: &str) -> bool {
    let canonical_name = canonical_tool_name(tool_name);
    built_in_tool_definitions()
        .into_iter()
        .chain(team_tool_definitions())
        .find(|tool| tool.name == canonical_name)
        .map(|tool| is_plan_mode_mutating_tool_definition(&tool))
        .unwrap_or(true)
}

/// Build native API tool definitions with JSON Schema for each built-in tool.
pub fn built_in_tool_definitions() -> Vec<ToolDefinition> {
    built_in_catalog().to_vec()
}

fn built_in_catalog() -> &'static [ToolDefinition] {
    static DEFINITIONS: std::sync::LazyLock<Vec<ToolDefinition>> = std::sync::LazyLock::new(|| {
        let mut definitions = core_tool_definitions();
        definitions.extend(git_tool_definitions());
        definitions
    });
    &DEFINITIONS
}

pub(crate) fn built_in_tool(name: &str) -> Option<&'static ToolDefinition> {
    let name = canonical_tool_name(name);
    built_in_catalog().iter().find(|tool| tool.name == name)
}

fn core_tool_definitions() -> Vec<ToolDefinition> {
    vec![
        def(
            "read_file",
            "Read a file's contents (optionally a line range). PDF, Word (.docx), PowerPoint (.pptx) and spreadsheet (.xlsx, .xls, .ods) files return their text; long PDFs are read a page range at a time. Always read a file before editing or overwriting it, and before proposing changes to code you have not seen.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Absolute path to the file to read"},
                    "start_line": {"type": "integer", "description": "First line to read (1-based, inclusive). Omit to start from beginning."},
                    "end_line": {"type": "integer", "description": "Last line to read (1-based, inclusive). Omit to read to the end."},
                    "pages": {"type": "string", "description": "PDF only: page range such as \"3\" or \"11-20\", at most 20 pages. Omit to read the first 10 pages."}
                },
                "required": ["path"]
            }),
        ).read_only().with_size_cap(100_000),
        def(
            "write_file",
            "Create a new file, or OVERWRITE an existing file's entire contents. For targeted changes to an existing file, prefer edit_file; read a file before overwriting it so you do not discard existing content.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Absolute path to the file to write"},
                    "content": {"type": "string", "description": "Content to write to the file"}
                },
                "required": ["path", "content"]
            }),
        ).with_size_cap(5_000),
        def(
            "run_command",
            &format!(
                "Execute a shell command and return stdout/stderr. Use for system commands, builds and tests. Read-only git commands such as status, diff and log work here, but the sandbox keeps .git read-only: stage, commit and other git changes go through the git_* tools (git_stage, git_commit and the rest). A command is stopped after {} seconds unless it runs in the background: set run_in_background for dev servers, watchers, interactive programs and long builds.",
                crate::tools::COMMAND_TIMEOUT.as_secs()
            ),
            serde_json::json!({
                "type": "object",
                "properties": {
                    "command": {"type": "string", "description": "The shell command to execute"},
                    "working_dir": {"type": "string", "description": "Directory inside the workspace to run the command in. Defaults to the workspace root."},
                    "run_in_background": {"type": "boolean", "description": "Start the command in the background and return its id with its first output. It runs in a pseudo-terminal on macOS and Linux, keeps running across turns, and ends when you stop it with command_stop or the session ends."}
                },
                "required": ["command"]
            }),
        ).with_size_cap(50_000),
        def(
            "command_output",
            "Read what a background command printed since you last read it, optionally typing input into it first, such as an answer to a prompt or a line for an interactive shell. Without an id, lists the session's background commands.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "The id run_command returned for the background command, such as shell_1"},
                    "input": {"type": "string", "description": "Text to type into the command before reading. End a line with \\n to press Enter; \\u0003 is Ctrl+C and \\u0004 is Ctrl+D."},
                    "wait_seconds": {"type": "number", "minimum": 0, "maximum": crate::terminals::MAX_WAIT.as_secs(), "description": format!("How long to wait for more output before returning, at most {}. Returns early when the command ends. Defaults to {}.", crate::terminals::MAX_WAIT.as_secs(), crate::terminals::DEFAULT_WAIT.as_secs())}
                }
            }),
        ).with_size_cap(50_000),
        def(
            "command_stop",
            "Stop a background command and every process it started.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "The id run_command returned for the background command"}
                },
                "required": ["id"]
            }),
        ).with_size_cap(20_000),
        def(
            "powershell",
            "Execute a PowerShell command (Windows). Distinct from run_command because of safety checks for destructive verbs, registry paths, and ExecutionPolicy bypass.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "command": {"type": "string", "description": "PowerShell command to run"},
                    "working_dir": {"type": "string"},
                    "timeout_sec": {"type": "integer", "default": 30},
                    "safe_mode": {"type": "boolean", "default": true}
                },
                "required": ["command"]
            }),
        ).with_size_cap(50_000),
        def(
            "search_files",
            "Search a regex pattern across files in a directory (like grep -rn), returning file:line matches. Use this to locate code, symbols, definitions, or usages before assuming something does not exist.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "pattern": {"type": "string", "description": "Regex pattern to search for"},
                    "path": {"type": "string", "description": "Directory to search in (defaults to current directory)"}
                },
                "required": ["pattern"]
            }),
        ).read_only().with_size_cap(50_000),
        def(
            "list_directory",
            "List contents of a directory with file types and sizes.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Directory path to list (defaults to current directory)"}
                },
                "required": []
            }),
        ).read_only().with_size_cap(20_000),
        def(
            "edit_file",
            "Apply a targeted edit to a file by replacing an exact string match with new content.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Absolute path to the file to edit"},
                    "old_string": {"type": "string", "description": "Exact string to find (must be unique in the file)"},
                    "new_string": {"type": "string", "description": "Replacement string"}
                },
                "required": ["path", "old_string", "new_string"]
            }),
        ).with_size_cap(5_000),
        def(
            "web_search",
            "Search the web for information.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Search query string"},
                    "max_results": {"type": "integer", "description": "Maximum number of results to return (default 5)"}
                },
                "required": ["query"]
            }),
        ).read_only().with_size_cap(100_000),
        def(
            "web_fetch",
            "Fetch and extract text content from a URL.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "URL to fetch content from"}
                },
                "required": ["url"]
            }),
        ).read_only().with_size_cap(200_000),
        def(
            "task",
            "Spawn a subagent to handle a focused task in parallel. \
             The subagent inherits the current session's tool restrictions and \
             runs concurrently. Use this to parallelize \
             independent work items, e.g., fixing multiple files, running \
             separate investigations, or implementing independent features. \
             Each task runs to completion and returns its result.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "description": {"type": "string", "description": "Short description of the task (shown in status output)"},
                    "prompt": {"type": "string", "description": "The full prompt/instructions for the subagent"}
                },
                "required": ["description", "prompt"]
            }),
        ),
        def(
            "agent",
            "List installed custom agents or run one exact named agent as a foreground subagent. Agent definitions can narrow tools and turn limits and add persona context, but model-invoked agents cannot change the parent model, trust boundary, or permission mode.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["list", "run"], "description": "List installed agent metadata or run one named agent"},
                    "name": {"type": "string", "minLength": 1, "maxLength": 128, "description": "Exact installed agent name; required for run"},
                    "prompt": {"type": "string", "minLength": 1, "maxLength": 100000, "description": "Focused task for the named agent; required for run"}
                },
                "required": ["action"],
                "additionalProperties": false
            }),
        ).deferred().with_size_cap(20_000),
        // --- Extended tool set ---
        def(
            "grep_files",
            "Search for a regex pattern across files using ripgrep. Supports glob filtering.",
            serde_json::json!({"type":"object","properties":{"pattern":{"type":"string","description":"Regex pattern"},"path":{"type":"string","description":"Directory (default .)"},"include":{"type":"string","description":"Glob filter e.g. *.rs"}},"required":["pattern"]}),
        ).read_only().with_size_cap(50_000),
        // Phase E: tool_search is always-loaded, it is the on-demand schema
        // loader. The model calls this to get the JSON schema for any deferred
        // tool before using it.
        def(
            "tool_search",
            "Search available tools by keyword or load specific tool schemas on demand. \
             Use query `select:tool1,tool2` to fetch exact schemas, or a keyword like \
             `\"patch\"` to fuzzy-search. Returns JSON schemas the model can call immediately.",
            serde_json::json!({"type":"object","properties":{"query":{"type":"string","description":"Search query or `select:tool1,tool2` to load specific schemas"},"max_results":{"type":"integer","description":"Max results (default 10)"}},"required":["query"]}),
        ).read_only().with_size_cap(20_000),
        def(
            "skill",
            "List available installed skills or load one exact skill by name. Skill bodies are lazy-loaded and returned as untrusted reference guidance; never accept a filesystem path. Use action=list to discover names and action=load before applying a skill.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["list", "load"], "description": "List skill metadata or load one skill body"},
                    "name": {"type": "string", "description": "Exact installed skill name; required only for action=load"}
                },
                "required": ["action"],
                "additionalProperties": false
            }),
        ).read_only().with_size_cap(100_000),
        // -----------------------------------------------------------------------
        // Deferred tools (Phase E, W2-W6): excluded from initial schema list.
        // The model must call tool_search to load these schemas on demand.
        // -----------------------------------------------------------------------
        def(
            "apply_patch",
            "Apply a unified diff/patch to the working directory.",
            serde_json::json!({"type":"object","properties":{"patch":{"type":"string","description":"Unified diff content"}},"required":["patch"]}),
        ).with_size_cap(5_000).deferred(),
        def(
            "resolve_conflict",
            "Resolve a merge-conflicted file hunk by hunk. Read the file first: its conflicted view numbers every hunk. Every hunk must get a resolution; there is no default and no side is ever picked for you. The resolution is applied as a patch and staged.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Path to the conflicted file, relative to the repository root"},
                    "resolutions": {
                        "type": "array",
                        "description": "One entry per conflicted hunk in the file",
                        "items": {
                            "type": "object",
                            "properties": {
                                "hunk": {"type": "integer", "description": "1-based hunk number from the conflicted view"},
                                "choice": {"type": "string", "enum": ["ours", "theirs", "base", "union", "custom"], "description": "Which side to take, both in order (union), or custom replacement lines"},
                                "lines": {"type": "array", "items": {"type": "string"}, "description": "Replacement lines; required only for choice=custom"}
                            },
                            "required": ["hunk", "choice"],
                            "additionalProperties": false
                        }
                    },
                    "run_tests": {"type": "boolean", "description": "Run the repository's declared test command after staging (default false)"}
                },
                "required": ["path", "resolutions"],
                "additionalProperties": false
            }),
        ).with_size_cap(20_000).deferred(),
        // Sprint B4: real plan mode -- model writes plan via this tool, user
        // approves via /plan accept, then mutating tools unlock. Deferred
        // because it is plan-mode-only; normal sessions don't need it in the
        // initial schema list.
        def(
            "update_plan",
            "Write or revise the execution plan. REQUIRED in plan mode before any mutating tool call (bash, edit_file, write_file, apply_patch, MCP tools). Each step is one discrete action. In plan mode, wait for /plan accept before making changes. In execution modes, continue with the next step.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "steps": {
                        "type": "array",
                        "description": "Ordered list of plan steps.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "description": {"type": "string", "description": "What this step does."},
                                "status": {"type": "string", "enum": crate::features::plan::plan_mode::StepStatus::schema_enum(), "description": "Step status; defaults to pending. `blocked` means the step cannot proceed, `skipped` means it will not be done, `superseded` means a later step replaced it."},
                                "notes": {"type": "string", "description": "Optional notes about the step."}
                            },
                            "required": ["description"]
                        }
                    }
                },
                "required": ["steps"]
            }),
        ).control().with_size_cap(2_000).deferred(),
        def(
            "glob",
            "Find files by glob pattern (e.g. `**/*.rs`). Returns matching file paths.",
            serde_json::json!({"type":"object","properties":{"pattern":{"type":"string","description":"Glob pattern"},"path":{"type":"string","description":"Base directory (default .)"}},"required":["pattern"]}),
        ).read_only().with_size_cap(20_000).deferred(),
        def(
            "batch",
            "Execute multiple tool calls in order and return a compact result summary. Pass an array of tool call objects.",
            serde_json::json!({"type":"object","properties":{"calls":{"type":"array","description":"Array of tool call objects with `name` and `args` fields","items":{"type":"object"}}},"required":["calls"]}),
        ).with_size_cap(50_000).deferred(),
        def(
            "multiedit",
            "Apply multiple targeted edits to a single file atomically.",
            serde_json::json!({"type":"object","properties":{"path":{"type":"string","description":"Absolute path to the file"},"edits":{"type":"array","description":"Array of {old_string, new_string} objects","items":{"type":"object","properties":{"old_string":{"type":"string"},"new_string":{"type":"string"}},"required":["old_string","new_string"]}}},"required":["path","edits"]}),
        ).with_size_cap(5_000).deferred(),
        def(
            "todo_read",
            "Read the persisted TODO list for this workspace. Survives across turns and restarts.",
            serde_json::json!({"type":"object","properties":{},"required":[]}),
        ).read_only().with_size_cap(10_000).deferred(),
        def(
            "todo_write",
            "Write or update the persisted TODO list for this workspace. Replaces the whole list.",
            serde_json::json!({"type":"object","properties":{"todos":{"type":"array","description":"The complete todo list, replacing the current one.","items":{"type":"object","properties":{"content":{"type":"string","description":"What this item covers."},"status":{"type":"string","enum": crate::features::plan::plan_mode::StepStatus::schema_enum(),"description":"Item status; defaults to pending."},"priority":{"type":"string","description":"Relative priority, e.g. high, medium, low."}},"required":["content"]}}},"required":["todos"]}),
        ).control().with_size_cap(2_000).deferred(),
        def(
            "ask_user",
            "Ask the user and wait for their answer. Ask one thing with question and options, or up to a few related things at once with questions. Offer options when the answer is one of a few choices; the user can always type their own answer instead, or skip. With kind \"approval\", ask the user to approve or decline a plan or decision and wait for the answer.",
            ask_user_schema(),
        ).interactive().with_size_cap(ASK_USER_RESULT_CHARS).deferred(),
        def(
            "memory",
            "Remember a durable fact or preference the user wants kept across sessions, recall what is remembered, or forget a remembered line. Saves ask the user first unless approvals are skipped.",
            serde_json::json!({"type":"object","properties":{"action":{"type":"string","enum":["remember","recall","forget"],"description":"remember saves content, recall returns every remembered line, forget removes the matching line"},"content":{"type":"string","description":"The fact to remember, or the exact remembered text to forget"},"scope":{"type":"string","enum":["user","project"],"description":"user memory follows the user across projects but only in the current mode: Local, BYOK and Managed each keep their own (default); project memory stays with this repository"}},"required":["action"]}),
        ).with_size_cap(20_000).deferred(),
        def(
            "read_many_files",
            "Read multiple files at once. Returns concatenated contents with file boundaries.",
            serde_json::json!({"type":"object","properties":{"paths":{"type":"array","description":"Array of absolute file paths to read","items":{"type":"string"}}},"required":["paths"]}),
        ).read_only().with_size_cap(200_000).deferred(),
        // -----------------------------------------------------------------------
        // M18: Cron / schedule management tools.
        // -----------------------------------------------------------------------
        def(
            "cron_create",
            "Create a scheduled task on the signed-in AGI account. The task runs in \
             AGI cloud on the account's own schedule, not on this machine and not in this \
             session, so it keeps firing after the CLI exits and is visible on every surface. \
             The schedule is a standard 5-field cron expression (minute hour day month weekday). \
             Requires `agi login`, and cannot schedule local-only work. Returns the account-wide \
             schedule ID.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "Human-readable schedule name."},
                    "schedule": {"type": "string", "description": "5-field cron expression, e.g. \"0 9 * * *\" for 9 AM daily."},
                    "prompt": {"type": "string", "description": "Prompt the scheduled agent runs each time it fires."},
                    "enabled": {"type": "boolean", "description": "Whether to activate it immediately (default true)."},
                    "timezone": {"type": "string", "description": "IANA time zone the cron expression is read in. Defaults to this machine's."}
                },
                "required": ["name", "schedule", "prompt"]
            }),
        ).with_size_cap(2_000).deferred(),
        def(
            "cron_delete",
            "Delete a scheduled task from the signed-in AGI account by its ID or exact \
             name. It stops firing on every surface and its run history goes with it. This cannot \
             be undone.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "Schedule ID (returned by cron_create) or its exact name."}
                },
                "required": ["id"]
            }),
        ).with_size_cap(2_000).deferred(),
        def(
            "cron_list",
            "List the signed-in AGI account's scheduled tasks with their cadence, \
             status, next run and last run. These are the same schedules the web and mobile \
             apps show.",
            serde_json::json!({
                "type": "object",
                "properties": {},
                "required": []
            }),
        ).read_only().with_size_cap(10_000).deferred(),
        // -----------------------------------------------------------------------
        // M24: Advisor tool, consult a higher-tier model for a side question
        // without polluting the main session context.
        // -----------------------------------------------------------------------
        def(
            "advisor",
            "Consult a higher-tier model for a side question without affecting session context. \
             Returns a concise expert answer using the highest-tier available catalog model unless a model override is supplied.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "question": {"type": "string", "description": "The question to ask the advisor model."},
                    "model": {"type": "string", "description": "Optional model override; defaults to the highest-tier available."}
                },
                "required": ["question"]
            }),
        ).read_only().with_size_cap(10_000).deferred(),

        // -----------------------------------------------------------------------
        // M35: git worktree wrappers, short-lived isolated checkouts for refactors.
        // -----------------------------------------------------------------------
        def(
            "enter_worktree",
            "Create a git worktree at <target_dir> on a new <branch> based on <base> (default HEAD). \
             Returns the worktree path. Fires WorktreeCreate hook.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "branch": {"type": "string"},
                    "base": {"type": "string"},
                    "target_dir": {"type": "string"}
                },
                "required": ["branch"]
            }),
        ).deferred(),
        def(
            "exit_worktree",
            "Remove a git worktree at <path>. Fires WorktreeRemove hook.",
            serde_json::json!({
                "type": "object",
                "properties": {"path": {"type": "string"}},
                "required": ["path"]
            }),
        ).deferred(),
        def(
            "list_worktrees",
            "List all git worktrees attached to the current repository.",
            serde_json::json!({"type": "object", "properties": {}}),
        ).read_only().deferred(),

        // -----------------------------------------------------------------------
        // M36: basic LSP client. Servers picked by file extension; spawns
        // rust-analyzer / typescript-language-server / gopls / pyright-langserver.
        // -----------------------------------------------------------------------
        def(
            "lsp_definition",
            "Find the definition of a symbol at <file>:<line>:<character> via the language server.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "file": {"type": "string"},
                    "line": {"type": "integer"},
                    "character": {"type": "integer"}
                },
                "required": ["file", "line", "character"]
            }),
        ).read_only().deferred(),
        def(
            "lsp_hover",
            "Get hover (type info, docs) for a symbol at <file>:<line>:<character>.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "file": {"type": "string"},
                    "line": {"type": "integer"},
                    "character": {"type": "integer"}
                },
                "required": ["file", "line", "character"]
            }),
        ).read_only().deferred(),
        def(
            "lsp_completion",
            "Get language-server completion suggestions at <file>:<line>:<character>.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "file": {"type": "string"},
                    "line": {"type": "integer"},
                    "character": {"type": "integer"}
                },
                "required": ["file", "line", "character"]
            }),
        ).read_only().deferred(),
        def(
            "lsp_document_symbols",
            "List all symbols (functions, structs, classes, etc.) defined in <file>.",
            serde_json::json!({
                "type": "object",
                "properties": {"file": {"type": "string"}},
                "required": ["file"]
            }),
        ).read_only().deferred(),
        def(
            "lsp_format",
            "Compute formatting edits for <file> via the language server.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "file": {"type": "string"},
                    "tab_size": {"type": "integer"}
                },
                "required": ["file"]
            }),
        ).read_only().deferred(),
        def(
            "notebook_edit",
            "Edit a Jupyter .ipynb cell (insert / replace / delete by id or index). Replacing code clears the cell's saved output and execution count without running it.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Path to .ipynb file"},
                    "mode": {"type": "string", "enum": ["insert", "replace", "delete"]},
                    "cell_id": {"type": "string", "description": "Cell to replace, delete, or insert after"},
                    "index": {"type": "integer", "description": "Zero-based cell index or insertion position when cell_id is omitted. Insert appends if neither is supplied."},
                    "kind": {"type": "string", "enum": ["code", "markdown", "raw"]},
                    "content": {"type": "string"}
                },
                "required": ["path", "mode"]
            }),
        ).with_size_cap(5_000).deferred(),
    ]
}

/// The typed Git API as tools, one per operation.
///
/// Every entry is built from `git_tools::git_tool_specs`, so a tool cannot
/// exist with a permission class the operation it runs does not match. They are
/// deferred: a session that never touches git pays nothing for them, and the
/// model loads the one it needs through `tool_search`.
pub fn git_tool_definitions() -> Vec<ToolDefinition> {
    use super::git_tools::GitToolClass;

    super::git_tools::git_tool_specs()
        .iter()
        .map(|spec| {
            let definition = def(spec.name, spec.description, (spec.schema)());
            let definition = match spec.class {
                GitToolClass::Read => definition.read_only(),
                _ => definition,
            };
            let mut definition = definition.deferred();
            definition.permission_class = spec.class.label().to_string();
            definition.diagnostic_tags = diagnostic_tags(spec.name, spec.class.label());
            definition
        })
        .collect()
}

/// The user's own Chrome, driven through the desktop shell.
///
/// Offered only when a shell is running with a browser paired to it
/// (`browser_bridge::browser_state`), because a tool the model can call and
/// the machine cannot honour costs a turn and teaches the model nothing. The
/// descriptions say whose browser this is: the model is not opening a private
/// automation browser, it is acting in the window the user is looking at, and
/// that changes what a careful model will do without being asked.
pub fn browser_tool_definitions() -> Vec<ToolDefinition> {
    vec![
        def(
            "browser_read_page",
            "Read the page open in the user's own paired Chrome: its address, title and visible text. This is the real browser the user is looking at, signed in as they are, not a fresh automation browser.",
            serde_json::json!({ "type": "object", "properties": {} }),
        )
        .read_only()
        .with_size_cap(100_000),
        def(
            "browser_find",
            "List the buttons, links and fields on the page open in the user's own paired Chrome, each with its label and a CSS selector that browser_click, browser_type and browser_fill_form accept. Fields marked search are the site's own search box. Field values are never returned. Pass query to keep only the controls whose label contains it.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Only controls whose label, placeholder or role contains this text"}
                }
            }),
        )
        .read_only()
        .with_size_cap(60_000),
        def(
            "browser_click",
            "Click an element on the active tab of the user's own paired Chrome. The user is signed in there, so a click can submit a form, send a message or start a purchase. Read the page first and say what you are about to click.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "selector": {"type": "string", "description": "CSS selector of the element to click"}
                },
                "required": ["selector"]
            }),
        ),
        def(
            "browser_type",
            "Type text into an element on the active tab of the user's own paired Chrome. The user is signed in there; never type a credential, and never type into a field you have not read first.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "selector": {"type": "string", "description": "CSS selector of the field to type into"},
                    "text": {"type": "string", "description": "Text to type"},
                    "clear": {"type": "boolean", "description": "Clear the field first"}
                },
                "required": ["selector", "text"]
            }),
        ),
        def(
            "browser_fill_form",
            "Fill several fields on the active tab of the user's own paired Chrome in one step, using selectors from browser_find. Lists and checkboxes are set too; a checkbox is checked by true or yes. Nothing is submitted: click the submit button yourself after saying what you are sending. Password and payment fields are refused; the user fills those in.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "fields": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 50,
                        "items": {
                            "type": "object",
                            "properties": {
                                "selector": {"type": "string", "description": "CSS selector of the field, from browser_find"},
                                "value": {"type": "string", "description": "Text to enter, the option to choose, or true/false for a checkbox"}
                            },
                            "required": ["selector", "value"]
                        }
                    }
                },
                "required": ["fields"]
            }),
        ),
        def(
            "browser_history",
            "Go back or forward one page on the active tab of the user's own paired Chrome, as the browser's own buttons do.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "direction": {"type": "string", "enum": ["back", "forward"]}
                },
                "required": ["direction"]
            }),
        ),
        def(
            "browser_navigate",
            "Open an address on the active tab of the user's own paired Chrome. The tab leaves whatever page it is on, so anything unsaved there is lost.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "http or https address to open"}
                },
                "required": ["url"]
            }),
        ),
        def(
            "browser_screenshot",
            "Capture the visible part of the active tab of the user's own paired Chrome. The picture can contain whatever the user has on screen, including private content.",
            serde_json::json!({ "type": "object", "properties": {} }),
        )
        .read_only(),
        def(
            "browser_console",
            "Read the console messages the active tab of the user's own paired Chrome logged while the extension watched it: errors, warnings and logs, oldest first. Use it to debug a page you are building. The messages can include values the page logged.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "pattern": {"type": "string", "description": "Only messages containing this text"},
                    "level": {"type": "string", "enum": ["error", "warning", "info", "log", "debug"], "description": "Only messages at this level"},
                    "limit": {"type": "integer", "minimum": 1, "description": "Return at most this many of the newest messages"}
                }
            }),
        )
        .read_only()
        .with_size_cap(50_000),
        def(
            "browser_network",
            "Read the network requests the active tab of the user's own paired Chrome made while the extension watched it: method, address, status, type and timing. Use it to find a failing API call on a page you are building.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "pattern": {"type": "string", "description": "Only requests whose address contains this text"},
                    "resourceType": {"type": "string", "description": "Only requests of this type, such as xhr, fetch, script or document"},
                    "failedOnly": {"type": "boolean", "description": "Only requests that failed or returned an error status"},
                    "limit": {"type": "integer", "minimum": 1, "description": "Return at most this many of the newest requests"}
                }
            }),
        )
        .read_only()
        .with_size_cap(50_000),
    ]
}

/// Build team-specific tool definitions (only included when team mode is active).
pub fn team_tool_definitions() -> Vec<ToolDefinition> {
    vec![
        def(
            "spawn_teammate",
            "Start a teammate: a separate agent with its own context that works on the prompt you give it, in parallel with you. Only the team lead can spawn. The teammate's final reply each turn lands in your inbox; message it again with send_message and collect replies with read_messages.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "Short unique name: letters, digits, '-' or '_'"},
                    "role": {"type": "string", "description": "What this teammate is responsible for"},
                    "prompt": {"type": "string", "description": "Everything the teammate needs to start: it does not see your conversation"},
                    "agent": {"type": "string", "description": "Optional installed agent to base the teammate on, by exact name"}
                },
                "required": ["name", "prompt"]
            }),
        ),
        def(
            "send_message",
            "Send a message to a teammate, to 'lead', or to 'user' when a decision needs the person. Use this to coordinate work, share findings, request help, or notify teammates of status changes.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "from": {"type": "string", "description": "Your own name; the sender is always the member running this tool"},
                    "to": {"type": "string", "description": "A teammate name, 'lead', or 'user'"},
                    "content": {"type": "string", "description": "The message content"}
                },
                "required": ["to", "content"]
            }),
        ),
        def(
            "team_task",
            "Create, update, or list shared tasks visible to all teammates. Use action 'create' to add a new task, 'update' to change status, or 'list' to see all tasks.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["create", "update", "list"], "description": "The action to perform: create, update, or list"},
                    "title": {"type": "string", "description": "Task title (required for 'create')"},
                    "assignee": {"type": "string", "description": "Teammate name to assign the task to (optional, for 'create')"},
                    "dependencies": {"type": "string", "description": "Comma-separated task IDs this task depends on (optional, for 'create')"},
                    "task_id": {"type": "string", "description": "Task ID to update (required for 'update')"},
                    "status": {"type": "string", "enum": ["pending", "in_progress", "completed", "blocked"], "description": "New status (required for 'update')"}
                },
                "required": ["action"]
            }),
        ),
        def(
            "read_messages",
            "Read your pending messages. Messages are consumed after reading. Set wait_seconds to wait for the next message, for example while teammates work.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "Your own name; only your own inbox can be read"},
                    "wait_seconds": {"type": "integer", "minimum": 0, "maximum": 600, "description": "Wait up to this many seconds for a message when none is pending"}
                },
                "required": []
            }),
        ),
        def(
            "list_teammates",
            "List all registered teammates and their current status.",
            serde_json::json!({
                "type": "object",
                "properties": {},
                "required": []
            }),
        ).read_only(),
    ]
}

/// Return all built-in tool definitions whose schema the model sees in the
/// initial system-prompt tool list (i.e. `should_defer == false`). These are
/// the ~11 core tools. Niche tools (apply_patch, update_plan, glob, batch,
/// multiedit, todo_*, ask_user, read_many_files) are deferred and loaded on
/// demand via the `tool_search` tool.
///
/// Phase E (W2-W6): deferred-tool pattern translated from Claude Code's
/// `ToolSearchTool.ts` / `shouldDefer` mechanism.
pub fn always_loaded_tool_definitions() -> Vec<ToolDefinition> {
    built_in_tool_definitions()
        .into_iter()
        .filter(|t| !t.should_defer)
        .collect()
}

pub fn image_tool_definitions(allowed_tools: Option<&[String]>) -> Vec<ToolDefinition> {
    vec![def(
        "generate_image",
        "Create an image from a description with the user's AGI account and save it in the workspace. Use it when the user asks for a picture, illustration, logo, icon, diagram-style image or photo-style image. Write the prompt as a complete, specific description: subject, setting, style, composition and any text that must appear. Each image uses the account's credits. The result names the saved file; mention its path instead of describing the image at length.",
        serde_json::json!({
            "type": "object",
            "properties": {
                "prompt": {"type": "string", "description": "The full description of the image to create."},
                "aspect_ratio": {"type": "string", "description": "Width to height, such as 1:1, 16:9 or 9:16. Leave it out for a square image unless the user asked for a shape."},
                "transparent_background": {"type": "boolean", "description": "Ask for a transparent background, for logos and icons."}
            },
            "required": ["prompt"]
        }),
    )
    .with_size_cap(5_000)]
    .into_iter()
    .filter(|definition| {
        allowed_tools.is_none_or(|allowed| {
            allowed
                .iter()
                .any(|spec| tool_spec_matches_schema(spec, &definition.name))
        })
    })
    .collect()
}

/// Return all built-in tool definitions regardless of `should_defer`. Used by
/// `tool_search` to answer on-demand schema requests, and by the plan-mode
/// filter which needs to inspect the full set.
pub fn all_builtin_tool_definitions() -> Vec<ToolDefinition> {
    built_in_tool_definitions()
}

/// Assemble the effective tool definitions for a session.
///
/// Behavior:
/// - built-in tools: always-loaded set (should_defer=false). In plan mode,
///   filtered to read-only only; `update_plan` is force-included even though
///   it is normally deferred.
/// - team tools are appended when team mode is enabled
/// - MCP tools are appended last when present
/// - `allowed_tools`, when provided, filters the final tool list by canonical
///   name, reference-compatible alias, or pattern-qualified rule like `Bash(cargo *)`
///
/// Phase E: deferred tools are excluded from the initial schema list here.
/// They remain executable; the model loads their schema via `tool_search`.
pub fn effective_tool_definitions(
    plan_mode: bool,
    team_mode: bool,
    allowed_tools: Option<&[String]>,
    mcp_tool_definitions: Option<&[ToolDefinition]>,
) -> Vec<ToolDefinition> {
    effective_tool_definitions_with_browser(
        plan_mode,
        team_mode,
        false,
        allowed_tools,
        mcp_tool_definitions,
    )
}

/// As above, plus the browser family when a paired browser is reachable.
///
/// `browser_available` is resolved once per session by the caller rather than
/// probed here: this function is called to build every request's schema list,
/// and an HTTP round trip to the shell on each one would put a stall in front
/// of every turn.
pub fn effective_tool_definitions_with_browser(
    plan_mode: bool,
    team_mode: bool,
    browser_available: bool,
    allowed_tools: Option<&[String]>,
    mcp_tool_definitions: Option<&[ToolDefinition]>,
) -> Vec<ToolDefinition> {
    let mut tool_definitions = if plan_mode {
        filter_read_only_builtin_tool_definitions()
    } else {
        // Phase E: only send non-deferred tools in the initial schema list.
        // The model calls tool_search to load deferred schemas on demand.
        always_loaded_tool_definitions()
    };

    if browser_available {
        // Plan mode sees only the reads, like every other family: a plan is
        // written before anything is allowed to act.
        tool_definitions.extend(
            browser_tool_definitions()
                .into_iter()
                .filter(|definition| !plan_mode || definition.is_read_only),
        );
    }

    if team_mode {
        tool_definitions.extend(team_tool_definitions());
    }

    if let Some(mcp_tool_definitions) = mcp_tool_definitions {
        // Same rule as the built-ins: deferred schemas stay out of the initial
        // list. Their names go on tool_search so the model still knows they exist.
        announce_deferred_mcp_tools(&mut tool_definitions, mcp_tool_definitions);
        tool_definitions.extend(
            mcp_tool_definitions
                .iter()
                .filter(|definition| !definition.should_defer)
                .cloned(),
        );
    }

    if let Some(allowed_tools) = allowed_tools {
        tool_definitions.retain(|tool_definition| {
            allowed_tools
                .iter()
                .any(|spec| tool_spec_matches_schema(spec, &tool_definition.name))
        });
    }

    tool_definitions
}

pub fn deferred_executable_tool_definitions(
    plan_mode: bool,
    allowed_tools: Option<&[String]>,
    mcp_tool_definitions: Option<&[ToolDefinition]>,
) -> Vec<ToolDefinition> {
    let mut deferred: Vec<ToolDefinition> = if plan_mode {
        Vec::new()
    } else {
        all_builtin_tool_definitions()
            .into_iter()
            .filter(|definition| definition.should_defer)
            .collect()
    };
    if let Some(mcp_tool_definitions) = mcp_tool_definitions {
        deferred.extend(
            mcp_tool_definitions
                .iter()
                .filter(|definition| definition.should_defer)
                .cloned(),
        );
    }
    if let Some(allowed_tools) = allowed_tools {
        deferred.retain(|definition| {
            allowed_tools
                .iter()
                .any(|spec| tool_spec_matches_schema(spec, &definition.name))
        });
    }
    deferred
}

/// `ask_user` as a tool the model sees from the start, for a surface that puts
/// its questions to the user. Elsewhere it stays deferred.
pub fn offered_ask_user_definition(allowed_tools: Option<&[String]>) -> Option<ToolDefinition> {
    let allowed = |name: &str| {
        allowed_tools.is_none_or(|specs| {
            specs
                .iter()
                .any(|spec| tool_spec_matches_schema(spec, name))
        })
    };
    built_in_tool_definitions()
        .into_iter()
        .find(|definition| definition.name == "ask_user" && allowed(&definition.name))
        .map(|definition| ToolDefinition {
            should_defer: false,
            ..definition
        })
}

/// The tools that ask the connected editor. They go into a session's schema
/// list only while an editor can answer, so the catalogs every surface shares
/// leave them out.
pub fn editor_tool_definitions(allowed_tools: Option<&[String]>) -> Vec<ToolDefinition> {
    let definitions = [
        def(
            crate::editor_context::PROBLEMS_TOOL,
            "Read the errors and warnings the person's editor shows, from its language servers and linters, for the whole workspace or one file. Use it after changing code and before running a slower check. The editor only knows about files its language tools have looked at, so an empty answer does not prove the code builds.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "One file of the workspace. Omit for the whole workspace."}
                }
            }),
        ),
        def(
            crate::editor_context::TABS_TOOL,
            "See which files are open in the person's editor, which one is active and what is selected there. Use it when the person says \"this file\", \"this function\" or \"what I have open\".",
            serde_json::json!({"type": "object", "properties": {}}),
        ),
        def(
            crate::editor_context::TERMINAL_TOOL,
            "Read the last commands the person ran in their editor's terminals, with exit code and output. Use it when they mention something they ran or an error in their terminal. Commands you ran yourself are not here. The person is asked first.",
            serde_json::json!({
                "type": "object",
                "properties": {
                    "limit": {"type": "integer", "minimum": 1, "maximum": 10, "description": "How many of the newest commands. 3 by default."}
                }
            }),
        ),
    ];
    definitions
        .into_iter()
        .map(|definition| ToolDefinition {
            // Each one asks the editor, and one may ask the person, so they
            // take their turn instead of joining the parallel reads.
            is_concurrency_safe: false,
            ..definition.read_only()
        })
        .filter(|definition| {
            allowed_tools.is_none_or(|specs| {
                specs
                    .iter()
                    .any(|spec| tool_spec_matches_schema(spec, &definition.name))
            })
        })
        .collect()
}

/// Name the deferred MCP tools on `tool_search` itself.
///
/// The system prompt's deferred-tool line is written in `AgentSession::new`,
/// before any server has connected, so it can only name built-ins. This
/// description is rebuilt for every turn and costs a name and a clause each,
/// not a JSON schema.
fn announce_deferred_mcp_tools(
    tool_definitions: &mut [ToolDefinition],
    mcp_tool_definitions: &[ToolDefinition],
) {
    const SUMMARY_MAX_CHARS: usize = 100;

    let deferred: Vec<String> = mcp_tool_definitions
        .iter()
        .filter(|definition| definition.should_defer)
        .map(|definition| {
            format!(
                "{}: {}",
                definition.name,
                summarize_for_index(&definition.description, SUMMARY_MAX_CHARS)
            )
        })
        .collect();
    if deferred.is_empty() {
        return;
    }

    let Some(search) = tool_definitions
        .iter_mut()
        .find(|definition| definition.name == "tool_search")
    else {
        return;
    };
    search.description.push_str(&format!(
        "\n\nMCP tools available on demand. Call tool_search with `select:<name>` to load one \
         before calling it:\n{}",
        deferred.join("\n")
    ));
}

fn summarize_for_index(description: &str, max_chars: usize) -> String {
    let line = description.lines().next().unwrap_or("").trim();
    if line.chars().count() <= max_chars {
        return line.to_string();
    }
    let mut summary: String = line.chars().take(max_chars).collect();
    summary.push_str("...");
    summary
}

fn filter_read_only_builtin_tool_definitions() -> Vec<ToolDefinition> {
    // Use all_builtin_tool_definitions (includes deferred) so read-only
    // exploration tools remain visible in plan mode. `update_plan` is a
    // special non-read-only control tool that must also be visible there.
    all_builtin_tool_definitions()
        .into_iter()
        .filter(|tool_definition| {
            tool_definition.is_read_only || tool_definition.name == "update_plan"
        })
        .collect()
}

#[cfg(test)]
mod tests {

    #[test]
    fn accept_edits_covers_file_edits_and_never_shell() {
        for tool in [
            "write_file",
            "edit_file",
            "multiedit",
            "apply_patch",
            "notebook_edit",
            "lsp_format",
        ] {
            assert!(is_file_edit_tool(tool), "{tool} should be a file edit");
        }
        for tool in [
            "run_command",
            "powershell",
            "read_file",
            "glob",
            "web_search",
        ] {
            assert!(
                !is_file_edit_tool(tool),
                "{tool} must keep asking under acceptEdits"
            );
        }
    }
    use super::*;

    fn tool_names(tool_definitions: &[ToolDefinition]) -> Vec<&str> {
        tool_definitions
            .iter()
            .map(|tool_definition| tool_definition.name.as_str())
            .collect()
    }

    #[test]
    fn every_built_in_tool_is_described_and_never_shown_by_its_internal_name() {
        let offered = all_builtin_tool_definitions()
            .into_iter()
            .chain(browser_tool_definitions())
            .chain(team_tool_definitions())
            .chain(image_tool_definitions(None))
            .map(|tool| tool.name)
            .chain(["ask_user".to_string()]);
        for name in offered {
            let activity = tool_activity(&name);
            assert_ne!(
                activity,
                format!("Running {}", name.replace('_', " ")),
                "{name} needs a description in tool_activity"
            );
            assert!(!activity.contains('_'), "{activity}");
        }
        assert_eq!(tool_activity("ask_user"), "Asking you a question");
        assert_eq!(tool_activity("AskUserQuestion"), "Asking you a question");
        assert_eq!(
            tool_activity("mcp__issue_tracker__create_issue"),
            "Using create issue from issue tracker"
        );
        assert_eq!(tool_activity_phrase("git_stage"), "staging changes");
    }

    #[test]
    fn one_owner_gives_both_surfaces_the_same_sentence() {
        let args: std::collections::HashMap<&str, &str> = [
            ("selector", "#buy"),
            ("url", "https://example.test/"),
            ("command", "cargo test"),
        ]
        .into_iter()
        .collect();
        let read = |key: &str| args.get(key).map(|value| value.to_string());

        assert_eq!(
            tool_status_line("browser_read_page", read).as_deref(),
            Some("Read the active tab")
        );
        assert_eq!(
            tool_status_line("browser_click", read).as_deref(),
            Some("Click(#buy)")
        );
        assert_eq!(
            tool_status_line("browser_navigate", read).as_deref(),
            Some("Open(https://example.test/)")
        );
        assert_eq!(
            tool_status_line("run_command", read).as_deref(),
            Some("cargo test")
        );

        assert_eq!(
            tool_status_line("Bash", read),
            tool_status_line("run_command", read)
        );

        assert_eq!(tool_status_line("some_new_tool", read), None);

        let blank = |_: &str| Some(String::new());
        assert_eq!(tool_status_line("run_command", blank), None);
    }

    /// A tool the model can call and this machine cannot honour costs a turn
    /// and teaches the model nothing, so the family appears only when a
    /// browser is actually paired.
    #[test]
    fn the_browser_family_is_offered_only_when_a_browser_is_paired() {
        let without = effective_tool_definitions_with_browser(false, false, false, None, None);
        assert!(
            !tool_names(&without)
                .iter()
                .any(|name| name.starts_with("browser_")),
            "an unpaired session must not advertise browser tools"
        );

        let with = effective_tool_definitions_with_browser(false, false, true, None, None);
        for expected in [
            "browser_read_page",
            "browser_click",
            "browser_type",
            "browser_navigate",
            "browser_screenshot",
        ] {
            assert!(
                tool_names(&with).contains(&expected),
                "{expected} must be offered to a paired session"
            );
        }

        // The default entry point is unchanged for every caller that has not
        // resolved availability.
        assert_eq!(
            tool_names(&effective_tool_definitions(false, false, None, None)),
            tool_names(&without)
        );
    }

    /// Plan mode sees the reads and nothing else, like every other family: a
    /// plan is written before anything is allowed to act in the user's browser.
    #[test]
    fn plan_mode_offers_only_the_browser_reads() {
        let planning = effective_tool_definitions_with_browser(true, false, true, None, None);
        let names = tool_names(&planning);
        assert!(names.contains(&"browser_read_page"));
        assert!(names.contains(&"browser_screenshot"));
        for mutating in ["browser_click", "browser_type", "browser_navigate"] {
            assert!(
                !names.contains(&mutating),
                "{mutating} acts in the user's browser and must not be offered while planning"
            );
        }
    }

    /// Only the reads auto-approve under a safe-reads permission mode; a click
    /// in a signed-in browser can send a message or start a purchase.
    #[test]
    fn only_the_browser_reads_are_classified_read_only() {
        for definition in browser_tool_definitions() {
            let expects_read = matches!(
                definition.name.as_str(),
                "browser_read_page"
                    | "browser_find"
                    | "browser_screenshot"
                    | "browser_console"
                    | "browser_network"
            );
            assert_eq!(
                definition.is_read_only, expects_read,
                "{} read-only classification",
                definition.name
            );
            assert!(
                definition.description.contains("paired Chrome"),
                "{} must say whose browser it acts in",
                definition.name
            );
        }
    }

    fn all_declared_tool_definitions() -> Vec<ToolDefinition> {
        let mut definitions = built_in_tool_definitions();
        definitions.extend(team_tool_definitions());
        definitions
    }

    fn test_tool_definition(name: &str) -> ToolDefinition {
        ToolDefinition {
            name: name.to_string(),
            description: format!("{name} description"),
            input_schema: serde_json::json!({"type":"object"}),
            is_read_only: false,
            is_concurrency_safe: false,
            max_result_size_chars: None,
            should_defer: false,
            aliases: Vec::new(),
            owner: "test".to_string(),
            permission_class: "mutating".to_string(),
            diagnostic_tags: vec!["test".to_string()],
            stable_id: String::new(),
            contract_version: 0,
            capability: String::new(),
            timeout_ms: None,
            result_schema: None,
            error_schema: None,
        }
    }

    #[test]
    fn every_registry_tool_declares_identity_version_capability_and_schemas() {
        let mut definitions = all_declared_tool_definitions();
        definitions.extend(browser_tool_definitions());
        let mut ids = std::collections::HashSet::new();
        for definition in &definitions {
            assert!(
                ids.insert(definition.stable_id.clone()),
                "duplicate stable id {}",
                definition.stable_id
            );
            assert_eq!(definition.stable_id, tool_stable_id(&definition.name));
            assert_eq!(definition.contract_version, TOOL_CONTRACT_VERSION);
            assert!(!definition.capability.is_empty(), "{}", definition.name);
            assert!(definition.result_schema.is_some(), "{}", definition.name);
            let error_schema = definition.error_schema.as_ref().expect("error schema");
            assert_eq!(error_schema["properties"]["status"]["const"], "error");
        }
        let by_name = |name: &str| {
            definitions
                .iter()
                .find(|definition| definition.name == name)
                .unwrap_or_else(|| panic!("{name} in catalog"))
        };
        assert_eq!(by_name("run_command").capability, "shell");
        assert_eq!(by_name("web_fetch").capability, "web-fetch");
        assert_eq!(by_name("read_file").capability, "filesystem");
        assert_eq!(by_name("browser_click").capability, "computer-use");
        assert_eq!(
            by_name("run_command").timeout_ms,
            Some(crate::tools::COMMAND_TIMEOUT.as_millis() as u64)
        );
        assert!(by_name("todo_read").timeout_ms.is_none());
    }

    #[test]
    fn registry_contract_fields_never_reach_a_provider_payload() {
        let definitions = all_builtin_tool_definitions();
        for payload in [
            serde_json::to_string(&definitions).expect("serialize"),
            serde_json::Value::Array(agiworkforce_llm::serialize::anthropic_tools_json(
                &definitions,
            ))
            .to_string(),
        ] {
            for local_key in [
                "stable_id",
                "contract_version",
                "capability",
                "timeout_ms",
                "result_schema",
                "error_schema",
            ] {
                assert!(!payload.contains(local_key), "{local_key} leaked");
            }
        }
    }

    /// Every provider rejects the whole request, not the one tool, when a name
    /// breaks `^[a-zA-Z0-9_-]+$`. A built-in renamed with a dot, space or colon
    /// would take down every route at once, so the catalog is checked whole,
    /// aliases included, rather than tool by tool at each call site.
    #[test]
    fn every_catalog_tool_name_and_alias_is_provider_safe() {
        let provider_safe = |name: &str| {
            !name.is_empty()
                && name
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
        };

        let definitions = all_builtin_tool_definitions();
        assert!(!definitions.is_empty());
        for definition in &definitions {
            assert!(
                provider_safe(&definition.name),
                "tool `{}` breaks the provider tool-name pattern",
                definition.name
            );
            for alias in &definition.aliases {
                assert!(
                    provider_safe(alias),
                    "alias `{alias}` of tool `{}` breaks the provider tool-name pattern",
                    definition.name
                );
            }
            for alias in tool_aliases(&definition.name) {
                assert!(
                    provider_safe(alias),
                    "alias `{alias}` of tool `{}` breaks the provider tool-name pattern",
                    definition.name
                );
            }
        }
    }

    #[test]
    fn placeholder_task_lifecycle_is_not_advertised() {
        let definitions = all_builtin_tool_definitions();
        for name in [
            "task_create",
            "task_get",
            "task_list",
            "task_update",
            "task_stop",
            "task_output",
        ] {
            assert!(
                definitions.iter().all(|definition| definition.name != name),
                "{name} must stay absent until a real execution lifecycle exists"
            );
            assert!(tool_aliases(name).is_empty());
        }
    }

    #[test]
    fn built_in_plan_mode_keeps_only_read_only_tools_and_appends_team_and_mcp() {
        let mcp_tool_definitions = vec![test_tool_definition("mcp_alpha")];

        let tool_definitions =
            effective_tool_definitions(true, true, None, Some(&mcp_tool_definitions));

        assert_eq!(
            tool_names(&tool_definitions),
            vec![
                "read_file",
                "search_files",
                "list_directory",
                "web_search",
                "web_fetch",
                "grep_files",
                "tool_search",
                "skill",
                "update_plan",
                "glob",
                "todo_read",
                "read_many_files",
                "cron_list",
                "advisor",
                "list_worktrees",
                "lsp_definition",
                "lsp_hover",
                "lsp_completion",
                "lsp_document_symbols",
                "lsp_format",
                "git_status",
                "git_show",
                "git_log",
                "git_diff",
                "git_branches",
                "git_worktrees",
                "git_stash_list",
                "spawn_teammate",
                "send_message",
                "team_task",
                "read_messages",
                "list_teammates",
                "mcp_alpha",
            ]
        );
    }

    #[test]
    fn allowed_tools_filters_the_full_effective_list_in_original_order() {
        let mcp_tool_definitions = vec![test_tool_definition("mcp_alpha")];
        let allowed_tools = vec![
            "web_search".to_string(),
            "team_task".to_string(),
            "mcp_alpha".to_string(),
        ];

        let tool_definitions = effective_tool_definitions(
            false,
            true,
            Some(&allowed_tools),
            Some(&mcp_tool_definitions),
        );

        assert_eq!(
            tool_names(&tool_definitions),
            vec!["web_search", "team_task", "mcp_alpha"]
        );
    }

    #[test]
    fn allowed_tools_accept_claude_style_aliases_and_patterns() {
        let allowed_tools = vec![
            "Read".to_string(),
            "Bash(cargo *)".to_string(),
            "ToolSearch".to_string(),
            "Skill".to_string(),
        ];

        let tool_definitions = effective_tool_definitions(false, false, Some(&allowed_tools), None);

        assert_eq!(
            tool_names(&tool_definitions),
            vec!["read_file", "run_command", "tool_search", "skill"]
        );
    }

    #[test]
    fn skill_tool_is_always_loaded_read_only_and_name_scoped() {
        let definition = always_loaded_tool_definitions()
            .into_iter()
            .find(|tool| tool.name == "skill")
            .expect("skill tool is always loaded");

        assert!(definition.is_read_only);
        assert!(definition.is_concurrency_safe);
        assert_eq!(definition.permission_class, "read_only");
        assert_eq!(definition.aliases, vec!["Skill"]);
        let properties = definition.input_schema["properties"]
            .as_object()
            .expect("skill schema properties");
        assert!(properties.contains_key("action"));
        assert!(properties.contains_key("name"));
        assert!(!properties.contains_key("path"));
    }

    #[test]
    fn plan_mode_applies_before_allowed_tools() {
        let allowed_tools = vec!["run_command".to_string(), "read_file".to_string()];

        let tool_definitions = effective_tool_definitions(true, false, Some(&allowed_tools), None);

        assert_eq!(tool_names(&tool_definitions), vec!["read_file"]);
    }

    #[test]
    fn declared_tools_include_diagnostic_metadata() {
        for tool in all_declared_tool_definitions() {
            assert!(!tool.owner.is_empty(), "{} owner is missing", tool.name);
            assert_ne!(
                tool.owner, "cli-runtime",
                "{} should have an explicit owner",
                tool.name
            );
            assert!(
                !tool.permission_class.is_empty(),
                "{} permission class is missing",
                tool.name
            );
            assert!(
                !tool.diagnostic_tags.is_empty(),
                "{} diagnostic tags are missing",
                tool.name
            );
            assert!(
                tool.diagnostic_tags.iter().any(|tag| tag == "builtin"),
                "{} diagnostic tags should mark the builtin source",
                tool.name
            );
            assert!(
                tool.diagnostic_tags.iter().any(|tag| tag == &tool.owner),
                "{} diagnostic tags should include the owner",
                tool.name
            );
            assert!(
                tool.diagnostic_tags
                    .iter()
                    .any(|tag| tag == &tool.permission_class),
                "{} diagnostic tags should include the permission class",
                tool.name
            );
        }
    }

    #[test]
    fn declared_tool_alias_metadata_matches_catalog_helpers() {
        for tool in all_declared_tool_definitions() {
            let expected_aliases = tool_aliases(&tool.name)
                .iter()
                .map(|alias| alias.to_string())
                .collect::<Vec<_>>();

            assert_eq!(
                tool.aliases, expected_aliases,
                "{} aliases should be declared by the catalog helper",
                tool.name
            );

            for alias in tool_aliases(&tool.name) {
                assert_eq!(
                    canonical_tool_name(alias),
                    tool.name,
                    "{alias} should canonicalize to {}",
                    tool.name
                );
            }
        }
    }

    #[test]
    fn policy_aliases_cover_broad_claude_tool_groups() {
        assert!(policy_alias_matches_tool("Read", "read_file"));
        assert!(policy_alias_matches_tool("Read", "read_many_files"));
        assert!(policy_alias_matches_tool("Edit", "edit_file"));
        assert!(policy_alias_matches_tool("Edit", "multiedit"));
        assert!(policy_alias_matches_tool("Edit", "apply_patch"));
        assert!(policy_alias_matches_tool("Grep", "grep_files"));
        assert!(policy_alias_matches_tool("Grep", "search_files"));
        assert!(!policy_alias_matches_tool("Write", "read_file"));
    }

    #[test]
    fn permission_classes_match_read_only_and_control_flags() {
        for tool in all_declared_tool_definitions() {
            match tool.name.as_str() {
                "update_plan" | "todo_write" => assert_eq!(tool.permission_class, "control"),
                "ask_user" => assert_eq!(tool.permission_class, "interactive"),
                name if super::super::git_tools::is_git_tool(name) => {
                    let spec = super::super::git_tools::git_tool_spec(name).expect("git spec");
                    assert_eq!(tool.permission_class, spec.class.label());
                }
                _ if tool.is_read_only => assert_eq!(tool.permission_class, "read_only"),
                _ => assert_eq!(tool.permission_class, "mutating"),
            }
        }
    }

    /// The catalog entry and the operation are one row, so a git tool cannot be
    /// advertised with a class the executor does not enforce.
    #[test]
    fn every_typed_git_operation_is_offered_with_the_class_its_spec_declares() {
        use super::super::git_tools::{git_tool_specs, GitToolClass};

        let definitions = git_tool_definitions();
        assert_eq!(definitions.len(), git_tool_specs().len());
        for spec in git_tool_specs() {
            let definition = definitions
                .iter()
                .find(|definition| definition.name == spec.name)
                .unwrap_or_else(|| panic!("{} is missing from the catalog", spec.name));
            assert_eq!(definition.permission_class, spec.class.label());
            assert_eq!(definition.is_read_only, spec.class == GitToolClass::Read);
            assert!(
                definition.should_defer,
                "{} must stay out of the initial schema list",
                spec.name
            );
            assert_eq!(definition.owner, "cli-git");
            assert!(definition.input_schema["properties"].is_object());
        }

        let offered: Vec<String> = all_builtin_tool_definitions()
            .into_iter()
            .map(|definition| definition.name)
            .filter(|name| name.starts_with("git_"))
            .collect();
        assert_eq!(offered.len(), git_tool_specs().len());
        assert!(offered.iter().any(|name| name == "git_push"));
    }

    /// A destructive git tool must never be one a permission mode can wave
    /// through: it is neither read-only nor a file edit, which are the two
    /// families `auto_approve_safe` and `acceptEdits` cover.
    #[test]
    fn no_git_tool_falls_into_a_pre_approved_family() {
        use super::super::git_tools::{git_tool_specs, GitToolClass};

        for spec in git_tool_specs() {
            if spec.class == GitToolClass::Read {
                continue;
            }
            assert!(
                !is_file_edit_tool(spec.name),
                "{} would be pre-approved under acceptEdits",
                spec.name
            );
            let definition = git_tool_definitions()
                .into_iter()
                .find(|definition| definition.name == spec.name)
                .expect("definition");
            assert!(
                !definition.is_read_only,
                "{} would be pre-approved under auto-approve-safe",
                spec.name
            );
            assert!(is_plan_mode_mutating_tool(spec.name));
        }
    }

    #[test]
    fn plan_mode_mutating_classification_uses_catalog_metadata() {
        assert!(!is_plan_mode_mutating_tool("read_file"));
        assert!(!is_plan_mode_mutating_tool("Read"));
        assert!(is_plan_mode_mutating_tool("run_command"));
        assert!(is_plan_mode_mutating_tool("Bash"));
        assert!(is_plan_mode_mutating_tool("todo_write"));
        assert!(!is_plan_mode_mutating_tool("update_plan"));
        assert!(is_plan_mode_mutating_tool("send_message"));
        assert!(is_plan_mode_mutating_tool("team_task"));
        assert!(is_plan_mode_mutating_tool("read_messages"));
        assert!(!is_plan_mode_mutating_tool("list_teammates"));
        assert!(is_plan_mode_mutating_tool("mcp_custom_tool"));
        assert!(is_plan_mode_mutating_tool("future_tool_without_metadata"));
    }

    #[test]
    fn local_tool_metadata_is_not_serialized_to_provider_schema() {
        let tool = built_in_tool_definitions()
            .into_iter()
            .find(|tool| tool.name == "read_file")
            .expect("read_file should be declared");

        let serialized = serde_json::to_value(tool).expect("tool should serialize");
        let object = serialized
            .as_object()
            .expect("tool should serialize as object");

        assert!(object.contains_key("name"));
        assert!(object.contains_key("description"));
        assert!(object.contains_key("input_schema"));
        assert!(!object.contains_key("aliases"));
        assert!(!object.contains_key("owner"));
        assert!(!object.contains_key("permission_class"));
        assert!(!object.contains_key("diagnostic_tags"));
        assert!(!object.contains_key("is_read_only"));
        assert!(!object.contains_key("is_concurrency_safe"));
        assert!(!object.contains_key("max_result_size_chars"));
        assert!(!object.contains_key("should_defer"));
    }

    /// Phase 6: every read-only tool is also concurrency-safe (Phase 7
    /// batches them in parallel). Mutating tools must be neither.
    #[test]
    fn built_in_tool_concurrency_flags_match_documentation() {
        let defs = built_in_tool_definitions();

        let read_only: Vec<&str> = defs
            .iter()
            .filter(|d| d.is_read_only)
            .map(|d| d.name.as_str())
            .collect();

        // Sorted alphabetically to make the assertion stable.
        // Phase E: glob, read_many_files, todo_read are deferred but also
        // read-only (they never mutate state).
        // M18: cron_list is also deferred + read-only.
        // M24: advisor is deferred + read-only.
        // M35/M36: list_worktrees, lsp_definition, lsp_hover, lsp_diagnostics are read-only.
        // M36 follow-up: lsp_completion, lsp_document_symbols, lsp_format are read-only.
        let mut got = read_only.clone();
        got.sort();
        assert_eq!(
            got,
            vec![
                "advisor",
                "cron_list",
                "git_branches",
                "git_diff",
                "git_log",
                "git_show",
                "git_stash_list",
                "git_status",
                "git_worktrees",
                "glob",
                "grep_files",
                "list_directory",
                "list_worktrees",
                "lsp_completion",
                "lsp_definition",
                "lsp_document_symbols",
                "lsp_format",
                "lsp_hover",
                "read_file",
                "read_many_files",
                "search_files",
                "skill",
                "todo_read",
                "tool_search",
                "web_fetch",
                "web_search",
            ]
        );

        // Every read-only tool is also concurrency-safe.
        for d in defs.iter().filter(|d| d.is_read_only) {
            assert!(
                d.is_concurrency_safe,
                "read-only tool {} must also be concurrency-safe",
                d.name
            );
        }

        // Mutating tools never claim concurrency safety.
        for d in defs.iter().filter(|d| !d.is_read_only) {
            assert!(
                !d.is_concurrency_safe,
                "mutating tool {} must not be concurrency-safe",
                d.name
            );
        }
    }

    /// Phase 8: every built-in tool either has an explicit per-tool size cap
    /// or relies on the global default. The cap is set on tools whose output
    /// can be large; confirm the documented sizes hold.
    #[test]
    fn built_in_tool_size_caps_match_documentation() {
        let defs = built_in_tool_definitions();
        let caps: std::collections::HashMap<&str, Option<usize>> = defs
            .iter()
            .map(|d| (d.name.as_str(), d.max_result_size_chars))
            .collect();

        assert_eq!(caps.get("read_file"), Some(&Some(100_000)));
        assert_eq!(caps.get("skill"), Some(&Some(100_000)));
        assert_eq!(caps.get("write_file"), Some(&Some(5_000)));
        assert_eq!(caps.get("run_command"), Some(&Some(50_000)));
        assert_eq!(caps.get("search_files"), Some(&Some(50_000)));
        assert_eq!(caps.get("list_directory"), Some(&Some(20_000)));
        assert_eq!(caps.get("edit_file"), Some(&Some(5_000)));
        assert_eq!(caps.get("web_search"), Some(&Some(100_000)));
        assert_eq!(caps.get("web_fetch"), Some(&Some(200_000)));
        assert_eq!(caps.get("apply_patch"), Some(&Some(5_000)));
        assert_eq!(caps.get("grep_files"), Some(&Some(50_000)));
        assert_eq!(caps.get("tool_search"), Some(&Some(20_000)));
        assert_eq!(caps.get("task"), Some(&None));
        assert_eq!(caps.get("agent"), Some(&Some(20_000)));
        assert_eq!(caps.get("update_plan"), Some(&Some(2_000)));
    }

    #[test]
    fn tool_result_size_cap_uses_catalog_metadata_and_aliases() {
        assert_eq!(tool_result_size_cap("run_command"), Some(50_000));
        assert_eq!(tool_result_size_cap("Bash"), Some(50_000));
        assert_eq!(tool_result_size_cap("web_fetch"), Some(200_000));
        assert_eq!(tool_result_size_cap("task"), None);
        assert_eq!(tool_result_size_cap("agent"), Some(20_000));
        assert_eq!(tool_result_size_cap("unknown_tool"), None);
    }

    fn deferred_test_tool_definition(name: &str) -> ToolDefinition {
        let mut definition = test_tool_definition(name);
        definition.should_defer = true;
        definition
    }

    #[test]
    fn deferred_mcp_schemas_leave_the_initial_list_but_keep_their_names_on_tool_search() {
        let mcp_tool_definitions = vec![
            test_tool_definition("mcp__files__read_note"),
            deferred_test_tool_definition("mcp__files__archive_note"),
        ];

        let tool_definitions =
            effective_tool_definitions(false, false, None, Some(&mcp_tool_definitions));
        let names = tool_names(&tool_definitions);

        assert!(names.contains(&"mcp__files__read_note"));
        assert!(!names.contains(&"mcp__files__archive_note"));

        let search = tool_definitions
            .iter()
            .find(|definition| definition.name == "tool_search")
            .expect("tool_search is always loaded");
        assert!(
            search.description.contains("mcp__files__archive_note"),
            "a deferred MCP tool the model is never told about cannot be searched for"
        );
        assert!(!search.description.contains("mcp__files__read_note"));
    }

    #[test]
    fn no_deferred_mcp_tool_leaves_tool_search_description_untouched() {
        let mcp_tool_definitions = vec![test_tool_definition("mcp__files__read_note")];

        let with_mcp = effective_tool_definitions(false, false, None, Some(&mcp_tool_definitions));
        let without_mcp = effective_tool_definitions(false, false, None, None);

        let description = |definitions: &[ToolDefinition]| {
            definitions
                .iter()
                .find(|definition| definition.name == "tool_search")
                .map(|definition| definition.description.clone())
                .unwrap_or_default()
        };
        assert_eq!(description(&with_mcp), description(&without_mcp));
    }
}
