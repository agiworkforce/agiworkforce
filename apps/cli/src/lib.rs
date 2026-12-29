// Clippy allows: style-preference categories that produced 12+ pre-existing
// failures in CI. Real issues (private-type leaks, missing is_empty, duplicated
// attributes, default-method-confusion) fixed inline.
#![allow(clippy::type_complexity)]
#![allow(clippy::doc_overindented_list_items)]
#![allow(clippy::question_mark)]
#![allow(clippy::ptr_arg)]
#![allow(clippy::result_large_err)]

pub const PRODUCT_NAME: &str = "AGI CLI";

// Active modules, core CLI functionality
pub mod account_refusal;
pub mod agent;
pub mod agent_events;
pub mod agents;
pub mod auth;
pub mod background;
pub mod broken_pipe;
pub mod browser_bridge;
pub mod claude_parity;
pub mod cli_options;
pub mod cloud;
pub mod command_registry;
pub mod compaction;
pub mod config;
pub mod context;
pub mod context_handoff;
pub mod conversations;
pub mod crash_reports;
pub mod custom_commands;
pub mod daemon;
pub mod design_system;
pub mod device_registry;
pub mod diagnostics_bundle;
pub mod diff_model;
pub mod doctor;
pub mod documents;
pub mod editor_context;
pub mod errors;
pub mod hex;
mod session_browser;
pub use features::hooks::hooks;
pub mod markdown;
pub use platform::lsp;
pub mod mcp;
pub mod memory;
pub mod mentions;
pub mod merge_conflicts;
pub mod models;
#[cfg(test)]
pub(crate) mod native_process_test_fixture;
pub mod output;
pub mod output_styles;
pub mod path_security;
pub mod permissions;
pub mod plans;
pub mod pr_feedback;
pub(crate) mod process_tree;
pub use features::plan::plan_mode;
pub mod provider;
pub mod remote_control;
pub mod repl;
pub mod repo;
pub mod safety;
pub mod secret_redaction;
pub mod secure_store;
pub mod sensitive_files;
pub mod sessions;
pub mod skills;
pub mod subagent;
pub mod teams;
pub use features::exec::tools;
pub mod tui;
/// Audio capture and transcription. Off by default: `cpal` links `libasound.so.2`
/// on Linux, which the dynamic loader resolves before `main`, so a build that
/// carries it cannot start on a host without ALSA. The language table it used to
/// own lives in `voice_languages` so `/voice` still validates either way.
#[cfg(feature = "voice")]
pub mod voice;
pub mod voice_languages;

/// Stand-in for `voice` in builds without the feature, so `/voice` reports why
/// it is unavailable instead of the command vanishing from the registry.
#[cfg(not(feature = "voice"))]
pub mod voice {
    use crate::agent::AgentSession;
    use crate::config::CliConfig;
    use anyhow::{bail, Result};

    pub async fn run_voice_mode(
        _session: &mut AgentSession,
        _config: &CliConfig,
        _voice_lang: &str,
    ) -> Result<()> {
        bail!(
            "This build was compiled without voice support, so audio capture is unavailable. \
             Install a build with the `voice` feature enabled to use /voice."
        )
    }

    pub async fn dictate(_session: &AgentSession, _voice_lang: &str) -> Result<Option<String>> {
        bail!(
            "This build was compiled without voice support, so audio capture is unavailable. \
             Install a build with the `voice` feature enabled to use /dictate."
        )
    }
}

// Extended CLI modules, used by subcommand handlers
pub mod app_server;
pub mod apply_patch;
pub mod approval_audit;
pub(crate) mod approval_details;
pub mod ecosystem;
pub mod init;
pub(crate) mod installs;
pub mod interactive;
pub mod keybindings;
pub mod local_models;
pub mod model_catalog;
pub mod model_reachability;
pub mod oauth;
pub mod onboarding;
pub mod open_source_notices;
pub mod subagent_audit;
pub use features::plugins::plugins;
pub mod project_registry;
pub mod project_scope;
pub mod project_text;
pub mod review;
pub mod routing;
pub use platform::runtime;
pub mod cost_ledger;
pub mod notebook_edit;
pub mod powershell_tool;
pub mod sandbox;
pub mod schedules;
pub mod shell_snapshot;
pub(crate) mod sources;
pub mod sync;
pub mod terminal_style;
pub mod terminal_text;
pub(crate) mod terminals;
pub mod tier_cache;
pub(crate) mod tool_filters;
pub mod tool_search;
pub mod trust;
pub mod update_check;
pub mod usage_summary;

pub mod marketplace;
#[allow(dead_code)] // bidirectional SDK stdin/control remains intentionally inactive
pub mod sdk_io; // used by OneShotOutputMode::JsonLine in lib.rs
                // policy lives at platform::policy; re-exported here so callers using
                // `crate::policy::*` continue to resolve unchanged.
pub use platform::policy;
pub mod memory_pipeline; // used by agent/mod.rs + agent/chat.rs + agent/prompt.rs
pub mod skill_learner; // used by agent/chat.rs session-end hook

pub use features::a2a;

pub mod features;
pub mod feedback_queue;
pub mod file_state;
#[allow(dead_code)]
pub mod platform;

use crate::terminal_style as ts;
use anyhow::{Context, Result};
use clap::{CommandFactory, Parser, Subcommand, ValueEnum};
use colored::Colorize;
use std::io::{self, IsTerminal, Read};

/// AGI CLI, multi-model AI agent in your terminal
#[derive(Parser, Debug)]
#[command(
    name = "agi",
    version,
    about = "AGI CLI, multi-model AI agent in your terminal",
    long_about = "Multi-provider AI agent for your terminal. \
                  Connects to Anthropic, OpenAI, Google, Ollama, and more."
)]
pub struct Cli {
    /// Subcommand (exec, review, apply, sandbox, etc.)
    #[command(subcommand)]
    command: Option<Command>,

    /// One-shot prompt (if omitted, starts interactive REPL)
    #[arg(value_name = "PROMPT")]
    prompt: Option<String>,

    /// Model to use (must match the shared model catalog/provider metadata)
    #[arg(short, long, value_name = "MODEL")]
    model: Option<String>,

    /// Provider override (anthropic, openai, google, ollama)
    #[arg(short, long, value_name = "PROVIDER")]
    provider: Option<String>,

    /// Maximum tokens in response
    #[arg(long, value_name = "N")]
    max_tokens: Option<u32>,

    /// Enable streaming output (default: true)
    #[arg(long, default_value_t = true)]
    stream: bool,

    /// Disable streaming (get complete response at once)
    #[arg(long)]
    no_stream: bool,

    /// Output raw JSON response
    #[arg(long)]
    json: bool,

    /// Verbose output (show debug info)
    #[arg(short, long)]
    verbose: bool,

    /// Show current configuration
    #[arg(long)]
    config: bool,

    /// Show session cost summary
    #[arg(long)]
    cost: bool,

    /// Files to include in context
    #[arg(short = 'f', long = "file", value_name = "FILE")]
    files: Vec<String>,

    /// Read a browser selection handed over from the Chrome extension
    /// (`agi-context://v1?…`). The link carries the whole selection, nothing is
    /// fetched.
    #[arg(long = "context-url", value_name = "URL")]
    context_url: Option<String>,

    /// System prompt override
    #[arg(long = "system-prompt", value_name = "PROMPT")]
    system_prompt: Option<String>,

    /// Read prompt from stdin (auto-detected when stdin is piped)
    #[arg(long)]
    stdin: bool,

    /// Continue the newest session started in this project
    #[arg(short = 'c', long, alias = "continue")]
    continue_session: bool,

    /// Print output without any formatting (raw text only)
    #[arg(long)]
    raw: bool,

    /// Temperature (0.0 - 1.0)
    #[arg(short = 't', long, value_name = "TEMP", value_parser = parse_temperature)]
    temperature: Option<f32>,

    /// List available models and exit
    #[arg(long)]
    list_models: bool,

    /// Search saved sessions by keyword
    #[arg(long, value_name = "QUERY")]
    search: Option<String>,

    /// Resume a specific session by ID
    #[arg(long, value_name = "ID")]
    session: Option<String>,

    /// Show database statistics
    #[arg(long)]
    stats: bool,

    /// Suppress non-essential output (only print the response)
    #[arg(short, long)]
    quiet: bool,

    /// Output format for the one-shot response and for `agi models`. Canonical
    /// name `--output-format`; `--output` is kept as an alias for backward
    /// compatibility.
    #[arg(
        long = "output-format",
        alias = "output",
        value_name = "FORMAT",
        value_enum,
        conflicts_with = "json_events"
    )]
    output: Option<OutputFormat>,

    /// Deprecated alias for `agi completion <SHELL>`.
    #[arg(long, value_name = "SHELL", value_enum)]
    completions: Option<ShellType>,

    /// Explicit print mode (non-interactive, output response and exit)
    #[arg(long)]
    print: bool,

    /// Resume a specific session (alias for --session)
    #[arg(short = 'r', long, value_name = "ID")]
    resume: Option<String>,

    /// Name the current session
    #[arg(short = 'n', long, value_name = "NAME")]
    name: Option<String>,

    /// Maximum agentic tool-use iterations
    #[arg(long, value_name = "N")]
    max_turns: Option<usize>,

    /// Skip all tool confirmation prompts (DANGEROUS)
    #[arg(long)]
    dangerously_skip_permissions: bool,

    /// Add Bypass and FullAuto to the Shift+Tab mode cycle without starting in them (DANGEROUS)
    #[arg(long)]
    allow_dangerously_skip_permissions: bool,

    /// Auto-approve safe tool calls (reads, searches, listings).
    /// Unknown tools still prompt; dangerous tools always prompt.
    #[arg(short = 'y', long)]
    yes: bool,

    /// Append text to the system prompt
    #[arg(long, value_name = "TEXT")]
    append_system_prompt: Option<String>,

    /// Fork a session: create a new branch from --session/--resume ID
    #[arg(long)]
    fork_session: bool,

    /// Fallback model on primary model failure
    #[arg(long, value_name = "MODEL")]
    fallback_model: Option<String>,

    /// Initialize project with AGENTS.md
    #[arg(long)]
    init: bool,

    /// Enable debug logging (optional: comma-separated categories)
    #[arg(long, value_name = "CATEGORIES")]
    debug: Option<Option<String>>,

    /// Enable agent teams mode (teammate messaging + shared task list).
    /// Also activatable via AGI_TEAM=1 environment variable.
    #[arg(long)]
    team: bool,

    /// Reasoning effort for this run, plus a run preset: low (at most 3 turns, 2048 output
    /// tokens), medium (no preset), high (16384 tokens), max (32768 tokens). --max-turns and
    /// --max-tokens win over the preset.
    #[arg(long, value_name = "LEVEL", value_enum)]
    effort: Option<EffortLevel>,

    /// Voice mode language hint (ISO 639-1 code, default: en).
    /// Used with /voice command for Whisper STT transcription.
    #[arg(long = "voice-lang", value_name = "LANG", default_value = "en")]
    voice_lang: String,

    /// Run in daemon mode: execute triggers from ~/.agiworkforce/triggers.json
    /// (cron schedules, webhooks, file watchers).
    #[arg(long)]
    daemon: bool,

    /// Disable full-screen TUI and use the classic line-based REPL instead.
    #[arg(long)]
    no_tui: bool,

    /// Disable OS-level sandboxing for tool execution (also AGIWORKFORCE_NO_SANDBOX=1).
    /// On macOS this suppresses Seatbelt; on Linux it suppresses bwrap.
    /// The TUI footer will show a red "no sandbox" indicator when this flag is set.
    /// Warning: without the sandbox, the command checks are best-effort and
    /// cannot stop every destructive spelling of a command.
    #[arg(long)]
    no_sandbox: bool,

    /// Permission mode for tool use.
    #[arg(long, value_name = "MODE", value_enum)]
    permission_mode: Option<cli_options::PermissionMode>,

    /// Short form of `--permission-mode`, with the same values. When both are
    /// given, `--mode` wins.
    #[arg(long, value_name = "MODE", value_enum)]
    mode: Option<cli_options::PermissionMode>,

    /// In plan mode, approve the first complete plan the model writes, for
    /// runs where nobody is there to type `/plan accept`.
    #[arg(long)]
    auto_approve_plan: bool,

    /// Allow specific tools or tool patterns. Comma-separated and repeatable.
    #[arg(long = "allowedTools", alias = "allowed-tools", value_delimiter = ',')]
    allowed_tools: Vec<String>,

    /// Disallow specific tools or tool patterns. Comma-separated and repeatable.
    #[arg(
        long = "disallowedTools",
        alias = "disallowed-tools",
        value_delimiter = ','
    )]
    disallowed_tools: Vec<String>,

    /// Load MCP server configuration from a file. Repeatable.
    #[arg(long = "mcp-config", value_name = "FILE")]
    mcp_config: Vec<String>,

    /// Use only MCP servers from explicit --mcp-config files.
    #[arg(long)]
    strict_mcp_config: bool,

    /// Add an extra working directory to the session context. Repeatable.
    #[arg(long = "add-dir", value_name = "DIR")]
    add_dir: Vec<String>,

    /// Run this session in its own git worktree, .agiworkforce/worktrees/<NAME> on branch
    /// worktree-<NAME>, so parallel sessions never edit the same files. Without a NAME one is made
    /// up; a clean worktree with a made-up name is removed when the session ends.
    #[arg(long = "worktree", short = 'w', value_name = "NAME", num_args = 0..=1, default_missing_value = "", value_parser = parse_worktree_name)]
    worktree: Option<String>,

    /// Operate on this repository instead of the current directory, the way
    /// `git -C` does. Applied before config, trust and workspace roots resolve.
    #[arg(long = "repo", short = 'C', value_name = "PATH", global = true)]
    repo: Option<String>,

    /// Start with a named agent definition.
    #[arg(long, value_name = "AGENT")]
    agent: Option<String>,

    /// Disable session persistence for this run.
    #[arg(long = "no-session-persistence", default_value_t = true, action = clap::ArgAction::SetFalse)]
    session_persistence: bool,

    /// Plain output for a screen reader: the line-based REPL instead of the
    /// full-screen TUI, with no colour, spinners or rules. Also enabled by
    /// setting AGI_PLAIN in the environment.
    #[arg(long = "plain", global = true)]
    plain: bool,

    /// Screen reader mode: plain output in the line-based REPL, every line
    /// labelled `you:` or `agi:`, numbered menus answered by typing the number,
    /// and a bell when input is needed. Also enabled by setting
    /// AGI_SCREEN_READER in the environment or `ui.screen_reader = true` in
    /// config.toml.
    #[arg(long = "screen-reader", global = true)]
    screen_reader: bool,

    /// Settings sources to read: user, project. Accepted for scripts written for
    /// other coding CLIs; both are always read. Comma-separated and repeatable.
    #[arg(long, value_name = "SOURCE", value_delimiter = ',', value_parser = clap::builder::PossibleValuesParser::new(["user", "project"]))]
    settings: Vec<String>,

    /// Emit machine-readable JSONL agent events to stdout (one per line).
    /// Pipe through `jq` for inspection in CI / dashboards.
    #[arg(long = "json-events")]
    json_events: bool,

    /// Synthesizes a rate-limit error on the first model call so the fallback
    /// chain fires without a real 429. Debug builds only, for the integration
    /// tests and scripts/demo.sh; a release binary does not accept it.
    #[cfg(debug_assertions)]
    #[arg(long, hide = true)]
    demo: bool,

    /// Use automatic model routing (mutually exclusive with --model).
    ///
    /// AGI picks the model for each message from the task, the tools
    /// in play, your plan and cost, and the CLI names the model that answered.
    ///
    /// Only applies to managed-cloud sessions; your own provider keys and local
    /// models (Ollama / LMStudio) always require an explicit --model.
    #[arg(long, conflicts_with_all = ["model", "provider"])]
    auto: bool,

    /// Read the system prompt from a file. Mutually composes with
    /// `--system-prompt`: file contents win when both are supplied.
    #[arg(long = "system-prompt-file", value_name = "FILE")]
    system_prompt_file: Option<String>,

    /// Append the contents of a file to the system prompt.
    #[arg(long = "append-system-prompt-file", value_name = "FILE")]
    append_system_prompt_file: Option<String>,

    /// Stop the session when total spend exceeds this many USD.
    /// Returns a `status_update` event with reason `budget_exhausted`.
    #[arg(long = "max-budget-usd", value_name = "USD", value_parser = parse_budget_usd)]
    max_budget_usd: Option<f64>,

    /// Use a specific session UUID for this run. Differs from `--resume <id>`
    /// (which loads an existing session): `--session-id` sets the id at start
    /// even when no prior session exists, useful for embedder-driven flows
    /// that pre-allocate ids.
    #[arg(long = "session-id", value_name = "UUID", value_parser = parse_session_uuid)]
    session_id_override: Option<String>,

    /// Print the assembled system prompt to stdout and exit. No API call is
    /// made. Useful for inspecting `<environment>`, memory injection, and
    /// project instructions before running a session.
    #[arg(long = "dump-system-prompt")]
    dump_system_prompt: bool,
}

/// Reasoning effort, with the turn and output limits each level presets.
#[derive(Debug, Clone, Copy, ValueEnum)]
enum EffortLevel {
    /// Low reasoning effort, at most 3 turns and 2048 output tokens
    Low,
    /// Medium reasoning effort, no turn or output preset
    Medium,
    /// High reasoning effort, at most 16384 output tokens
    High,
    /// Maximum reasoning effort, at most 32768 output tokens
    Max,
}

impl EffortLevel {
    fn effort(self) -> design_system::Effort {
        match self {
            EffortLevel::Low => design_system::Effort::Low,
            EffortLevel::Medium => design_system::Effort::Medium,
            EffortLevel::High => design_system::Effort::High,
            EffortLevel::Max => design_system::Effort::Max,
        }
    }
}

fn saved_effort(config: &config::CliConfig) -> Option<design_system::Effort> {
    config
        .default
        .reasoning_effort
        .as_deref()
        .and_then(design_system::Effort::from_config_value)
}

pub(crate) fn apply_saved_effort(session: &mut agent::AgentSession, config: &config::CliConfig) {
    let effort = saved_effort(config);
    session.effort = effort;
    session.thinking_budget_tokens =
        effort.and_then(design_system::Effort::thinking_budget_for_anthropic);
}

/// Coding CLI whose settings `agi migrate` can import.
#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
enum MigrationSource {
    /// Claude Code settings, MCP servers, and instructions.
    Claude,
    /// Same as claude.
    #[value(alias = "claude_code")]
    ClaudeCode,
}

/// Output format for structured data.
#[derive(Debug, Clone, Copy, ValueEnum)]
pub enum OutputFormat {
    Text,
    Json,
    /// Newline-delimited JSON for streaming consumption (CI/CD compatible)
    StreamJson,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OneShotOutputMode {
    Text,
    RawText,
    JsonPretty,
    JsonLine,
}

pub fn resolve_oneshot_output_mode(
    json: bool,
    raw: bool,
    print: bool,
    output: Option<OutputFormat>,
) -> OneShotOutputMode {
    match output {
        Some(OutputFormat::Json) => OneShotOutputMode::JsonPretty,
        Some(OutputFormat::StreamJson) => OneShotOutputMode::JsonLine,
        Some(OutputFormat::Text) => {
            if raw || print {
                OneShotOutputMode::RawText
            } else {
                OneShotOutputMode::Text
            }
        }
        None if json => OneShotOutputMode::JsonPretty,
        None if raw || print => OneShotOutputMode::RawText,
        None => OneShotOutputMode::Text,
    }
}

/// Build the canonical one-shot JSON result object emitted by
/// `--output-format json` / `--json`. Extracted so the REPL `/raw json` alias
/// renders through the exact same shape as the headless raw-output mode instead
/// of a divergent hand-rolled object.
#[allow(clippy::too_many_arguments)]
pub fn oneshot_result_json_value(
    model: &str,
    response: &str,
    input_tokens: u32,
    output_tokens: u32,
    via_subscription: bool,
    cost: &str,
    duration_ms: u64,
    is_error: bool,
    incomplete: Option<errors::IncompleteTurnCause>,
) -> serde_json::Value {
    serde_json::json!({
        "type": "result",
        "model": model,
        "response": response,
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "via_subscription": via_subscription,
        "cost": cost,
        "duration_ms": duration_ms,
        "is_error": is_error,
        // Present only when the answer above is real and was cut short, with
        // the same two sentences every other surface shows, so a script does
        // not have to read a truncated reply as a whole one.
        "incomplete": incomplete.map(|cause| serde_json::json!({
            "kind": cause.kind(),
            "message": cause.summary(),
            "hint": cause.next_move(),
        })),
    })
}

/// Compute the effective `tracing`/`log` env-filter directive string from the
/// `-v/--verbose` and `--debug[=categories]` controls.
///
/// Precedence:
/// 1. An explicit `RUST_LOG` (or `AGIWORKFORCE_LOG`) env value always wins, it
///    is returned verbatim so operators keep full control.
/// 2. `--debug` with an explicit comma-separated category list raises exactly
///    those crate sub-modules (`agiworkforce_cli::<category>`) to `debug`, on
///    top of a crate-wide `info` floor. This is the category-aware behavior the
///    `--debug` help text promises.
/// 3. `--debug` with no categories, or `-v/--verbose`, raises the whole
///    `agiworkforce_cli` crate to `debug`.
/// 4. Otherwise the crate logs at `warn` (quiet default).
///
/// Returned as a directive string so it is unit-testable without installing a
/// global subscriber.
pub fn compute_log_filter(
    verbose: bool,
    debug: Option<&Option<String>>,
    env: Option<&str>,
) -> String {
    if let Some(explicit) = env {
        let trimmed = explicit.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }

    // `--debug=cat1,cat2` → per-category debug directives on an info floor.
    if let Some(Some(categories)) = debug {
        let mut directives: Vec<String> = Vec::new();
        let mut any_category = false;
        for category in categories.split(',') {
            let category = category.trim();
            if category.is_empty() {
                continue;
            }
            any_category = true;
            // Map a category to a crate sub-module target. `all` is the escape
            // hatch for whole-crate debug.
            if category.eq_ignore_ascii_case("all") {
                return "agiworkforce_cli=debug".to_string();
            }
            directives.push(format!("agiworkforce_cli::{category}=debug"));
        }
        if any_category {
            // Crate-wide info floor so unrelated modules still surface warnings
            // and above, then raise the requested categories to debug.
            let mut filter = vec!["agiworkforce_cli=info".to_string()];
            filter.extend(directives);
            return filter.join(",");
        }
        // `--debug` with an empty/whitespace category list → whole-crate debug.
        return "agiworkforce_cli=debug".to_string();
    }

    // `--debug` (no category argument) or `-v/--verbose` → whole-crate debug.
    if debug.is_some() || verbose {
        return "agiworkforce_cli=debug".to_string();
    }

    "agiworkforce_cli=warn".to_string()
}

/// Install the process-wide `tracing` subscriber using the filter computed from
/// the `-v/--verbose` and `--debug` controls. Idempotent: a second call (or a
/// subscriber already installed by an embedder) is ignored rather than
/// panicking. Returns the effective filter directive that was applied.
pub fn init_tracing(verbose: bool, debug: Option<&Option<String>>) -> String {
    use tracing_subscriber::{fmt, EnvFilter};

    let env = std::env::var("RUST_LOG")
        .or_else(|_| std::env::var("AGIWORKFORCE_LOG"))
        .ok();
    let directive = compute_log_filter(verbose, debug, env.as_deref());

    let filter =
        EnvFilter::try_new(&directive).unwrap_or_else(|_| EnvFilter::new("agiworkforce_cli=warn"));

    // Diagnostics go to stderr so they never contaminate stdout payloads
    // (raw/JSON one-shot output, SDK JSONL streams).
    let _ = fmt()
        .with_env_filter(filter)
        .with_writer(|| output::DiagnosticWriter)
        .try_init();

    directive
}

/// Shell type for completions generation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
enum ShellType {
    Bash,
    Zsh,
    Fish,
}

impl ShellType {
    fn to_clap_shell(self) -> clap_complete::Shell {
        match self {
            ShellType::Bash => clap_complete::Shell::Bash,
            ShellType::Zsh => clap_complete::Shell::Zsh,
            ShellType::Fish => clap_complete::Shell::Fish,
        }
    }
}

/// The command line as `agi --help` and completions describe it. `remote-control` reads
/// Coming soon until the shared release state says it is released.
fn cli_command() -> clap::Command {
    let command = Cli::command();
    if remote_control::released() {
        return command;
    }
    command.mut_subcommand("remote-control", |subcommand| {
        subcommand.about(remote_control::coming_soon_label())
    })
}

fn parse_cli() -> Cli {
    match <Cli as clap::FromArgMatches>::from_arg_matches(&cli_command().get_matches()) {
        Ok(cli) => cli,
        Err(error) => error.format(&mut cli_command()).exit(),
    }
}

/// End the run the way the argument parser does, for a mistake only the run
/// itself can see.
fn usage_error(message: impl std::fmt::Display) -> ! {
    cli_command()
        .error(clap::error::ErrorKind::ValueValidation, message)
        .exit()
}

fn parse_temperature(raw: &str) -> std::result::Result<f32, String> {
    raw.parse::<f32>()
        .ok()
        .filter(|value| (0.0..=1.0).contains(value))
        .ok_or_else(|| "a temperature is a number from 0.0 to 1.0".to_string())
}

fn parse_budget_usd(raw: &str) -> std::result::Result<f64, String> {
    raw.parse::<f64>()
        .ok()
        .filter(|value| value.is_finite() && *value > 0.0)
        .ok_or_else(|| "a budget is an amount in US dollars above 0, such as 0.50".to_string())
}

fn parse_session_uuid(raw: &str) -> std::result::Result<String, String> {
    uuid::Uuid::parse_str(raw)
        .ok()
        .map(|id| id.hyphenated().to_string())
        .ok_or_else(|| {
            "a session id is a UUID, such as 123e4567-e89b-42d3-a456-426614174000".to_string()
        })
}

fn parse_worktree_name(raw: &str) -> std::result::Result<String, String> {
    if raw.is_empty() || runtime::worktree::valid_session_worktree_name(raw) {
        return Ok(raw.to_string());
    }
    Err(
        "a worktree name uses letters, digits, '-', '_' or '.', up to 64 characters, and does \
         not start with '-' or '.'. Put a prompt before --worktree, not after it"
            .to_string(),
    )
}

/// Refuse a turn with nothing in it before anything is asked of a model.
fn require_words(prompt: &str, attachments: usize) {
    if prompt.trim().is_empty() && attachments == 0 {
        usage_error("the prompt is empty. Write what you want to ask between the quotes");
    }
}

fn generate_shell_completion(shell: ShellType, bin_name: &str, out: &mut impl std::io::Write) {
    let mut cmd = cli_command();
    clap_complete::generate(shell.to_clap_shell(), &mut cmd, bin_name, out);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FirstRunLaunchDecision {
    Continue,
    Exit,
}

fn first_run_launch_decision(onboarding_completed: bool) -> FirstRunLaunchDecision {
    if onboarding_completed {
        FirstRunLaunchDecision::Continue
    } else {
        FirstRunLaunchDecision::Exit
    }
}

// ---------------------------------------------------------------------------
// Subcommands
// ---------------------------------------------------------------------------

#[derive(Subcommand, Debug)]
// Deferred so each subcommand builds its arguments in its own frame, only when it is used: the
// eager tree needed about 2 MiB of an unoptimized build's stack. A debug agi.exe can still exceed
// the 1 MiB Windows main thread; release builds need about 150 KiB.
#[command(defer = true)]
enum Command {
    /// Run non-interactively (alias: e).
    #[command(alias = "e")]
    Exec {
        prompt: String,
        #[arg(short, long)]
        model: Option<String>,
        /// Provider override (e.g. ollama, anthropic, openai). Falls back to the
        /// top-level --provider, then config. Required to run a local model
        /// or one on your own key that isn't the configured default.
        #[arg(long)]
        provider: Option<String>,
        /// Run every tool without asking, commands and file edits included. Use it
        /// only in a folder the run may change.
        #[arg(long)]
        full_auto: bool,
        /// Print the result as JSON.
        #[arg(long)]
        json: bool,
        /// Emit machine-readable JSONL agent events on stdout, one per line;
        /// the same stream as `agi --json-events "<prompt>"`.
        #[arg(long = "json-events", conflicts_with = "json")]
        json_events: bool,
    },
    /// Non-interactive code review.
    Review {
        #[arg(long)]
        base: Option<String>,
        #[arg(long)]
        commit: Option<String>,
        /// Review a hosted pull request by number, URL or branch, read with the GitHub CLI.
        #[arg(long = "pr", conflicts_with_all = ["base", "commit"])]
        pull_request: Option<String>,
        /// Post the review to the pull request as a comment.
        #[arg(long, requires = "pull_request")]
        post: bool,
        prompt: Option<String>,
        #[arg(short, long)]
        model: Option<String>,
    },
    /// Apply latest diff as git patch (alias: a).
    #[command(alias = "a")]
    Apply {
        session_id: Option<String>,
        #[arg(long)]
        file: Option<String>,
    },
    /// Run commands inside a sandbox.
    Sandbox {
        #[arg(long)]
        full_auto: bool,
        command: Vec<String>,
    },
    /// Compare this build against the newest published CLI release.
    ///
    /// Reads the release feed by default and downloads nothing. `--install`
    /// downloads the newest release for this platform, checks its signed
    /// checksum manifest against the release key built into this agi and its
    /// SHA-256, and replaces the binary this agi runs from, after asking.
    Update {
        /// Exit non-zero when a newer release is published, for scripts.
        #[arg(long)]
        check: bool,
        /// Install the newer release when one exists.
        #[arg(long)]
        install: bool,
        /// Skip the confirmation prompt. Only meaningful with `--install`.
        #[arg(long, short = 'y', requires = "install")]
        yes: bool,
    },
    /// Manage the global MCP server registry (~/.agiworkforce/mcp.json).
    Mcp {
        #[command(subcommand)]
        action: McpSubcommand,
    },
    /// Manage the hooks the agent fires (~/.agiworkforce/hooks.json).
    Hooks {
        #[command(subcommand)]
        action: Option<HooksSubcommand>,
    },
    /// List daemon triggers (~/.agiworkforce/triggers.json) or narrow which events start one.
    Triggers {
        #[command(subcommand)]
        action: Option<TriggersSubcommand>,
    },
    /// Run as MCP server (stdio), exposing the CLI's file, shell, git and LSP tools.
    ///
    /// Like `claude mcp serve`, it lists the tools that run on this machine
    /// without an agent session and runs each call through the normal executor,
    /// with the workspace policy and trust gate intact. The connecting client
    /// confirms each call; tools that need a model, a plan or a person at this
    /// terminal are not listed.
    McpServer,
    /// Generate shell completion scripts.
    #[command(alias = "completions")]
    Completion {
        /// Shell to generate completions for.
        #[arg(value_name = "SHELL", value_enum)]
        shell: ShellType,
    },
    /// Print the open-source notices for the crates this tool includes.
    Licenses,
    /// Run app server for IDE integration.
    AppServer {
        #[arg(long, help = "Serve account operations without opening a coding workspace", conflicts_with_all = ["workspace_consent", "workspace_consent_at_ms"])]
        account_only: bool,
        /// Canonical folder explicitly approved by a native host for this stdio process.
        /// Does not save trust or change tool approval and sandbox policies.
        #[arg(long, value_name = "DIRECTORY", requires = "workspace_consent_at_ms")]
        workspace_consent: Option<std::path::PathBuf>,
        /// Original native folder decision time; restarting the CLI must not renew consent.
        #[arg(long, requires = "workspace_consent")]
        workspace_consent_at_ms: Option<i64>,
        /// Transport: `stdio`, `ws`, or a WebSocket bind address such as `127.0.0.1:8788`.
        /// A WebSocket requires its bearer token in AGI_APP_SERVER_TOKEN; no argument
        /// carries it, since other local users can list a process's arguments.
        #[arg(long, default_value = "stdio")]
        listen: String,
        /// Permit a non-loopback WebSocket bind after network controls are configured.
        #[arg(long)]
        allow_public_listen: bool,
        /// Browser origin allowed to open the WebSocket; repeat for multiple origins.
        #[arg(long = "allowed-origin")]
        allowed_origin: Vec<String>,
        /// Accept `?token=` for browser clients, which then get a read-only connection:
        /// they cannot start turns, answer approvals or change settings. URLs are logged,
        /// so the URL carries AGI_APP_SERVER_READ_ONLY_TOKEN, a separate credential that
        /// is read-only wherever it is presented; AGI_APP_SERVER_TOKEN is never accepted
        /// in a URL.
        #[arg(long)]
        allow_query_token: bool,
        /// Run without saved memory: sessions neither read memories nor save new ones.
        #[arg(long)]
        no_memory: bool,
    },
    /// Let AGI Mobile list, start, follow and steer sessions in this folder.
    #[command(alias = "rc")]
    RemoteControl,
    /// Serve the Agent Client Protocol on stdio for Zed, JetBrains IDEs and other ACP editors.
    ///
    /// The editor starts this process in the project folder and talks to it over
    /// stdin and stdout; nothing listens on the network. Approvals appear in the
    /// editor. In a folder you have not trusted yet, commands stay off and nothing
    /// the folder supplies is loaded until you answer the question at your first
    /// message, or run `agi init` there.
    ///
    /// Zed: add to settings.json, then pick the agent in the Agent Panel:
    ///
    ///   "agent_servers": { "AGI": { "type": "custom", "command": "agi", "args": ["acp"], "env": {} } }
    ///
    /// JetBrains IDEs: in AI Chat choose Add Custom Agent, then in ~/.jetbrains/acp.json:
    ///
    ///   "agent_servers": { "AGI": { "command": "/full/path/to/agi", "args": ["acp"], "env": {} } }
    #[command(verbatim_doc_comment)]
    Acp,
    /// Run a prompt in the background so it keeps working after this terminal closes (alias: bg).
    #[command(alias = "bg")]
    Background {
        #[command(subcommand)]
        action: BackgroundSubcommand,
    },
    /// Continue previous session, from this device or from your account.
    Resume {
        session_id: Option<String>,
        /// Resolve the id against your AGI account rather than this device.
        #[arg(long)]
        cloud: bool,
        /// Bring a cloud Code session here: check out its branch in this repository and
        /// continue it with its history. Without an id, pick one of this repository's
        /// open sessions.
        #[arg(long, conflicts_with = "cloud")]
        teleport: bool,
    },
    /// Fork a previous session.
    Fork { session_id: String },
    /// Inspect or branch sessions (replay).
    Session {
        #[command(subcommand)]
        action: SessionAction,
    },
    /// Manage and inspect model configuration.
    Models {
        #[command(subcommand)]
        action: ModelsSubcommand,
    },
    /// Manage plugins.
    Plugin {
        #[command(subcommand)]
        action: PluginSubcommand,
    },
    /// Inspect feature flags.
    Features,
    /// Manage command and file-operation approvals.
    Approvals {
        #[command(subcommand)]
        action: ApprovalsSubcommand,
    },
    /// Show execution policy rules.
    Execpolicy,
    /// Scan for ecosystem tools (Claude, Codex, Cursor, Gemini) and import MCP configs.
    Ecosystem {
        #[command(subcommand)]
        action: EcosystemSubcommand,
    },
    /// Migrate settings from another coding CLI. Defaults to Claude Code.
    Migrate {
        /// Source to migrate from.
        #[arg(value_enum, default_value_t = MigrationSource::Claude)]
        source: MigrationSource,
        /// Show what would be imported without writing files.
        #[arg(long)]
        dry_run: bool,
    },
    /// Browse session history, on this device and in your account.
    History {
        #[command(subcommand)]
        action: Option<HistorySubcommand>,
        /// Maximum number of sessions to display.
        #[arg(long, default_value = "20")]
        limit: usize,
        /// Show only the conversations stored in your AGI account.
        #[arg(long)]
        cloud: bool,
        /// Show only the account conversations filed under this project (id or name).
        #[arg(long)]
        project: Option<String>,
    },
    /// Sync dotfiles and settings across devices.
    Sync {
        #[command(subcommand)]
        action: SyncSubcommand,
    },
    /// Sign in to your AGI account, or store a provider API key.
    Login {
        /// Omit for your AGI account; name a provider (anthropic, openai, google, …) to enter its API key under Your Key.
        provider: Option<String>,
    },
    /// Sign out of your account on this machine. Saved provider API keys stay.
    Logout {
        /// Also remove every saved provider API key and any GitHub Copilot sign-in an earlier version saved, and run first-time setup again on the next start.
        #[arg(long)]
        all: bool,
        /// Kept for scripts that pass it; signing out of the account only is the default.
        #[arg(long, hide = true, conflicts_with = "all")]
        account_only: bool,
        /// With --all, remove everything without asking.
        #[arg(long, requires = "all")]
        yes: bool,
    },
    /// Show authentication status for all configured providers.
    AuthStatus,
    /// Browse your Library: generated images and videos, uploaded and generated files.
    Library {
        #[command(subcommand)]
        action: Option<LibrarySubcommand>,
        /// Only this kind: image, video or file (comma-separated for several).
        #[arg(long)]
        kind: Option<String>,
        /// Only items whose name or prompt matches this text.
        #[arg(long)]
        search: Option<String>,
        /// How many items to list on one page.
        #[arg(long, default_value_t = 24)]
        limit: u32,
        /// Skip this many items; a listing with more items names the next offset.
        #[arg(long, default_value_t = 0)]
        offset: u64,
    },
    /// List the conversation links you shared, or revoke one.
    Shares {
        #[command(subcommand)]
        action: Option<SharesSubcommand>,
    },
    /// List your account's connectors with their state, or disconnect one.
    Connectors {
        #[command(subcommand)]
        action: Option<ConnectorsSubcommand>,
    },
    /// Ask a council: several models work on one question and give one answer. Very high cost.
    Council(cloud::council::command::CouncilArgs),
    /// Export your account data: request an export, or download the one that is ready.
    ExportData {
        /// Directory to save the export in (defaults to the current directory).
        #[arg(long)]
        out: Option<std::path::PathBuf>,
    },
    /// Run local preflight diagnostics.
    Doctor {
        /// Emit the diagnostic report as JSON.
        #[arg(long)]
        json: bool,
        /// Write a redacted diagnostics file to review and attach to a support request.
        #[arg(long)]
        export: bool,
    },
    /// Browse and install marketplace plugins.
    Marketplace {
        #[command(subcommand)]
        action: MarketplaceSubcommand,
    },
    /// Initialize ~/.agiworkforce/ directory structure and project registration.
    Init,
    /// Run the first-run onboarding wizard again.
    Onboarding,
    /// Show the account's managed allowance from the shared usage ledger.
    Usage,
    /// Show what each plan includes and its credits per window.
    Plans,
    /// List or revoke the account's AGI API keys.
    Keys {
        #[command(subcommand)]
        action: Option<KeysSubcommand>,
    },
    /// Print your referral link. Friends who join with it get a free trial, and you both earn bonus credits.
    Invite {
        /// Emit the link as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Manage the account's scheduled agent tasks in AGI cloud.
    Schedules {
        #[command(subcommand)]
        action: SchedulesSubcommand,
    },
    /// Browse and create the projects in your AGI account.
    Projects {
        #[command(subcommand)]
        action: ProjectsSubcommand,
    },
    /// Browse, read and publish the artifacts in your AGI account.
    Artifacts {
        #[command(subcommand)]
        action: ArtifactsSubcommand,
    },
    /// Read and write the memory your AGI account shares across clients.
    Memory {
        #[command(subcommand)]
        action: MemorySubcommand,
    },
    /// Start, list, show or open your cloud Code sessions by the id every
    /// client uses.
    Code {
        #[command(subcommand)]
        action: CodeSubcommand,
    },
    /// List the devices signed in to your AGI account, whether each
    /// is online, and what each can host.
    Devices {
        /// Print the devices as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Generate an image with your AGI account and save it to a file.
    ///
    /// Runs on the same hosted image route the web and mobile apps use, so the
    /// image lands in your account library as well as on disk. Managed privacy
    /// mode only.
    Image {
        /// What to draw.
        prompt: Option<String>,
        /// Where to write the image. A directory takes a name from the prompt;
        /// a filename is used as given. Defaults to the working directory.
        #[arg(long)]
        out: Option<String>,
        /// Aspect ratio as width:height, e.g. 16:9. A model that cannot draw it
        /// says which ratios it can.
        #[arg(long, value_parser = cloud::image::parse_aspect_ratio, conflicts_with = "size")]
        aspect: Option<String>,
        /// Image size, e.g. 256x256. The account decides the default.
        #[arg(long)]
        size: Option<String>,
        /// Rendering quality the hosted route accepts (standard or hd).
        #[arg(long, value_parser = clap::builder::PossibleValuesParser::new(cloud::image::IMAGE_QUALITIES))]
        quality: Option<String>,
        /// Draw on a transparent background. --transparent=false turns a saved
        /// default off.
        #[arg(long, num_args = 0..=1, require_equals = true, default_missing_value = "true")]
        transparent: Option<bool>,
        /// How many images to generate.
        #[arg(long, short = 'n')]
        count: Option<u8>,
        /// Catalogue image model to use instead of the first admitted one.
        #[arg(short, long)]
        model: Option<String>,
        /// Reuse the prompt and settings of your last image. A prompt or
        /// setting given here replaces that part.
        #[arg(long)]
        again: bool,
        /// Try your last failed or stopped image again with the same prompt
        /// and settings.
        #[arg(long, conflicts_with_all = ["prompt", "again", "aspect", "size", "quality", "transparent", "count", "model", "save_defaults"])]
        retry: bool,
        /// Remember the settings on this command for later images. Without a
        /// prompt, only saves them.
        #[arg(long)]
        save_defaults: bool,
        /// Forget your saved image settings.
        #[arg(long, conflicts_with = "save_defaults")]
        clear_defaults: bool,
        /// Show the prompt, settings and files of your last image and your
        /// saved defaults, and exit.
        #[arg(long)]
        last: bool,
        /// List the image models this account can generate with, and exit.
        #[arg(long)]
        list_models: bool,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum CodeSubcommand {
    /// Hand a task to a new cloud Code session for this GitHub checkout, after
    /// a review of what moves to the cloud and what stays on this machine.
    Start {
        /// What the cloud session should do.
        task: String,
        /// Model for the cloud session. Defaults to `default.cloud_model`, then
        /// to a coding model your plan includes.
        #[arg(long)]
        model: Option<String>,
        /// Start without the review prompt.
        #[arg(long, short = 'y')]
        yes: bool,
        /// Print the result as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Continue a local session in a new cloud Code session: its objective,
    /// plan, decisions and changed files travel with the pushed branch.
    Handoff {
        /// Local session id. Defaults to the latest session in this folder.
        session: Option<String>,
        /// Model for the cloud session. Defaults to `default.cloud_model`, then
        /// to a coding model your plan includes.
        #[arg(long)]
        model: Option<String>,
        /// Hand off without the review prompt.
        #[arg(long, short = 'y')]
        yes: bool,
        /// Print the result as JSON.
        #[arg(long)]
        json: bool,
    },
    /// List cloud Code sessions.
    List {
        /// Which sessions to list.
        #[arg(long, default_value = "open", value_parser = clap::builder::PossibleValuesParser::new(cloud::code_sessions::STATUS_FILTERS))]
        status: String,
        /// Print the sessions as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Show one cloud Code session: where it works and what each turn did.
    Show {
        /// Session id, as `agi code list` prints it.
        id: String,
        /// Print the session as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Open a cloud Code session in the browser.
    Open {
        /// Session id, as `agi code list` prints it.
        id: String,
    },
    /// List the approvals cloud Code sessions are waiting on.
    Approvals {
        /// Only this session. Omit to check every open session.
        id: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Approve a waiting cloud Code step, by the handle `agi code approvals` prints.
    Approve { handle: String },
    /// Reject a waiting cloud Code step, by the handle `agi code approvals` prints.
    Reject { handle: String },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum HistorySubcommand {
    /// Delete a conversation from your AGI account.
    Delete {
        /// Conversation id, as `agi history` prints it.
        id: String,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum LibrarySubcommand {
    /// Print a text file from your Library (text, Markdown, code or a table).
    Show {
        /// Library item id, as agi library lists it.
        id: String,
    },
    /// Save the original file from your Library.
    Download {
        /// Library item id, as agi library lists it.
        id: String,
        /// Directory to save into (defaults to the current directory).
        #[arg(long)]
        out: Option<std::path::PathBuf>,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum SharesSubcommand {
    /// Turn off a shared link for everyone who has it.
    Revoke {
        /// The link's token, as agi shares lists it.
        token: String,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum ConnectorsSubcommand {
    /// Disconnect a connector from your account.
    Disconnect {
        /// Connector id, as agi connectors lists it.
        connector: String,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum ProjectsSubcommand {
    /// List the account's projects, refreshed from the account.
    List,
    /// List the folders you worked in most recently, to start a session in one with agi -C.
    Recent {
        /// How many to list.
        #[arg(long, default_value_t = 10)]
        limit: usize,
    },
    /// Create a project in the account.
    Create {
        /// Project name.
        name: String,
        /// Optional description.
        #[arg(long)]
        description: Option<String>,
    },
    /// Show one project: description, instructions, knowledge files and conversation count.
    Show {
        /// Project id or name.
        project: String,
        #[arg(long)]
        json: bool,
    },
    /// Rename a project or change its description or instructions.
    Edit {
        /// Project id or name.
        project: String,
        #[arg(long)]
        name: Option<String>,
        #[arg(long)]
        description: Option<String>,
        #[arg(long)]
        instructions: Option<String>,
    },
    /// Link this directory to an account project by id or name.
    Link {
        /// Project id or name.
        project: String,
    },
    /// Add a file to a project's knowledge, where its chats can search it.
    AddFile {
        /// Project id or name.
        project: String,
        /// The file to add.
        path: std::path::PathBuf,
        #[arg(long)]
        json: bool,
    },
    /// Delete a project from the account by id or name.
    Delete {
        /// Project id or name.
        project: String,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
        #[arg(long)]
        json: bool,
    },
    /// Archive a project so it leaves the active list without being deleted.
    Archive {
        /// Project id or name.
        project: String,
        /// Bring an archived project back instead.
        #[arg(long)]
        undo: bool,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum ArtifactsSubcommand {
    /// List the account's artifacts, newest first.
    List {
        /// Only the artifacts of this project id.
        #[arg(long)]
        project: Option<String>,
        /// Maximum number of artifacts to return.
        #[arg(long, default_value_t = cloud::artifacts::DEFAULT_ARTIFACT_LIMIT)]
        limit: u32,
        #[arg(long)]
        json: bool,
    },
    /// Print an artifact's content, or write it to a file.
    Show {
        /// Artifact id, as `agi artifacts list` prints it.
        id: String,
        /// Write the content here instead of printing it. A directory takes the
        /// artifact's own name; a path with no extension gains one.
        #[arg(long)]
        out: Option<String>,
        /// Open the written file in this computer's default app for its type.
        #[arg(long, requires = "out")]
        open: bool,
        /// Copy the content to the clipboard.
        #[arg(long)]
        copy: bool,
        #[arg(long)]
        json: bool,
    },
    /// Open an artifact in the browser: its published page, or the conversation
    /// it was produced in.
    Open {
        /// Artifact id.
        id: String,
        /// Always open the conversation it came from, even when it is published.
        #[arg(long)]
        chat: bool,
        #[arg(long)]
        json: bool,
    },
    /// Publish an artifact to a shareable URL.
    Publish {
        /// Artifact id.
        id: String,
        /// Who can open the link: public (anyone with it) or workspace.
        #[arg(long, default_value = "public")]
        audience: String,
        #[arg(long)]
        json: bool,
    },
    /// List what this account has published, with each page's audience and link.
    Published {
        #[arg(long)]
        json: bool,
    },
    /// Change who can open a published artifact: public or workspace.
    Audience {
        /// Artifact id.
        id: String,
        audience: String,
        #[arg(long)]
        json: bool,
    },
    /// Take a published artifact's URL away again.
    Unpublish {
        /// Artifact id.
        id: String,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum MemorySubcommand {
    /// List the memories in the account, refreshed from the account.
    List,
    /// Record a memory in the account.
    Add {
        /// What to remember.
        text: Vec<String>,
        /// Optional category label.
        #[arg(long)]
        category: Option<String>,
        /// Keep it with the account project this directory is linked to (`agi projects link`),
        /// so only that project's conversations draw on it.
        #[arg(long)]
        project: bool,
    },
    /// Remove a memory from the account by id or exact text.
    Forget {
        /// Memory id or its exact text.
        memory: String,
    },
    /// Replace a memory's text, keeping its id, category and pin.
    Edit {
        /// Memory id or its exact text.
        memory: String,
        /// The new text.
        text: Vec<String>,
    },
    /// Keep a memory at the top so it is always used.
    Pin {
        /// Memory id or its exact text.
        memory: String,
    },
    /// Stop prioritising a pinned memory.
    Unpin {
        /// Memory id or its exact text.
        memory: String,
    },
    /// Write the account's memories as JSON to a file, or to stdout.
    Export {
        #[arg(long)]
        out: Option<std::path::PathBuf>,
    },
    /// Turn account memory on, so details are carried across conversations on every surface.
    On,
    /// Turn account memory off on every surface.
    Off,
    /// Show whether account memory is on.
    Status,
    /// Show or change the terms no memory may mention; the account refuses such memories everywhere.
    Never {
        /// Term to add. Repeatable.
        #[arg(long)]
        add: Vec<String>,
        /// Term to remove. Repeatable.
        #[arg(long)]
        remove: Vec<String>,
    },
    /// Import memories from a text or markdown file, such as another assistant's export.
    /// Duplicates of what the account already holds are skipped.
    Import {
        file: std::path::PathBuf,
        /// Where the memories came from, shown as their origin.
        #[arg(long, default_value = "Other")]
        source: String,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum SchedulesSubcommand {
    /// List the account's schedules with status, cadence and next run.
    List {
        /// Maximum number of schedules to return.
        #[arg(long, default_value_t = schedules::DEFAULT_SCHEDULE_LIMIT)]
        limit: u32,
        /// Number of schedules to skip.
        #[arg(long, default_value_t = 0)]
        offset: u32,
        #[arg(long)]
        json: bool,
    },
    /// Create a cron schedule that runs in AGI cloud.
    Create {
        /// Human-readable schedule name.
        #[arg(long)]
        name: String,
        /// 5-field cron expression, for example "0 9 * * *".
        #[arg(long)]
        schedule: String,
        /// Prompt the scheduled agent runs each time it fires.
        #[arg(long)]
        prompt: String,
        /// IANA time zone the cron expression is read in. Defaults to this machine's.
        #[arg(long)]
        timezone: Option<String>,
        /// Model to run it on. Defaults to the account's automatic selection.
        #[arg(long)]
        model: Option<String>,
        /// Optional description stored with the schedule.
        #[arg(long)]
        description: Option<String>,
        /// Create it paused instead of active.
        #[arg(long)]
        paused: bool,
        #[arg(long)]
        json: bool,
    },
    /// Delete a schedule by id or name.
    Delete {
        /// Schedule id, or its exact name.
        id: String,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
        #[arg(long)]
        json: bool,
    },
    /// Change a schedule's name, description, prompt, model, cron expression or time zone.
    Edit {
        /// Schedule id, or its exact name.
        id: String,
        #[arg(long)]
        name: Option<String>,
        #[arg(long)]
        description: Option<String>,
        #[arg(long)]
        prompt: Option<String>,
        #[arg(long)]
        model: Option<String>,
        /// New 5-field cron expression.
        #[arg(long)]
        schedule: Option<String>,
        #[arg(long)]
        timezone: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Stop a schedule from firing until it is resumed.
    Pause {
        /// Schedule id, or its exact name.
        id: String,
        #[arg(long)]
        json: bool,
    },
    /// Let a paused schedule fire again.
    Resume {
        /// Schedule id, or its exact name.
        id: String,
        #[arg(long)]
        json: bool,
    },
    /// Run a schedule once now and wait for its result.
    Run {
        /// Schedule id, or its exact name.
        id: String,
        #[arg(long)]
        json: bool,
    },
    /// Show a schedule's run history.
    Runs {
        /// Schedule id, or its exact name.
        id: String,
        /// Maximum number of runs to return.
        #[arg(long, default_value_t = schedules::DEFAULT_RUN_LIMIT)]
        limit: u32,
        /// Number of runs to skip.
        #[arg(long, default_value_t = 0)]
        offset: u32,
        #[arg(long)]
        json: bool,
    },
    /// Approve the step a paused run is waiting on, and let the run continue.
    Approve {
        /// Schedule id, or its exact name.
        id: String,
        /// The run to approve. Defaults to the schedule's run that is waiting.
        #[arg(long)]
        run: Option<String>,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
        #[arg(long)]
        json: bool,
    },
    /// Deny the step a paused run is waiting on; the run continues without it.
    Deny {
        /// Schedule id, or its exact name.
        id: String,
        /// The run to deny. Defaults to the schedule's run that is waiting.
        #[arg(long)]
        run: Option<String>,
        #[arg(long)]
        json: bool,
    },
    /// Start a schedule when an event arrives instead of, or as well as, on its clock.
    Triggers {
        #[command(subcommand)]
        action: ScheduleTriggersSubcommand,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum ScheduleTriggersSubcommand {
    /// List the event triggers on a schedule.
    List {
        /// Schedule id, or its exact name.
        schedule: String,
        /// Maximum number of triggers to return.
        #[arg(long, default_value_t = schedules::triggers::DEFAULT_TRIGGER_LIMIT)]
        limit: u32,
        /// Number of triggers to skip.
        #[arg(long, default_value_t = 0)]
        offset: u32,
        #[arg(long)]
        json: bool,
    },
    /// Run a schedule's task whenever an event arrives from GitHub, Slack, Gmail, Google Calendar or a connector.
    Add {
        /// Schedule id, or its exact name.
        schedule: String,
        /// Where the event comes from: github, slack, gmail, google_calendar or connector.
        #[arg(long)]
        source: String,
        /// Event type to listen to, such as pull_request.opened. Repeatable or comma-separated. Defaults to every event the source sends.
        #[arg(long = "event")]
        events: Vec<String>,
        /// What to listen to: a GitHub repository as owner/name, a Slack workspace id or a Gmail address.
        #[arg(long)]
        account: Option<String>,
        /// Name shown for the trigger.
        #[arg(long)]
        name: Option<String>,
        /// Only fire when this holds, written FIELD OPERATOR VALUE, such as "data.baseRef equals main". Repeatable; all must hold.
        #[arg(long = "when")]
        conditions: Vec<String>,
        /// Ignore repeats of the event for this many seconds.
        #[arg(long, default_value_t = 0)]
        debounce: u32,
        #[arg(long)]
        json: bool,
    },
    /// Stop a trigger from starting runs until it is resumed.
    Pause {
        /// Trigger id, as `agi schedules triggers list` shows it.
        trigger: String,
        #[arg(long)]
        json: bool,
    },
    /// Let a paused trigger start runs again.
    Resume {
        /// Trigger id, as `agi schedules triggers list` shows it.
        trigger: String,
        #[arg(long)]
        json: bool,
    },
    /// Register a Gmail trigger's mailbox watch again after it lapsed or failed.
    Watch {
        /// Trigger id, as `agi schedules triggers list` shows it.
        trigger: String,
        #[arg(long)]
        json: bool,
    },
    /// Delete a trigger. The schedule and its other triggers stay.
    Remove {
        /// Trigger id, as `agi schedules triggers list` shows it.
        trigger: String,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
        #[arg(long)]
        json: bool,
    },
}

fn run_background_command(action: &BackgroundSubcommand) -> Result<()> {
    match action {
        BackgroundSubcommand::Start {
            prompt,
            model,
            permission_mode,
        } => {
            let mode = permission_mode.and_then(|mode| {
                clap::ValueEnum::to_possible_value(&mode).map(|value| value.get_name().to_string())
            });
            let prompt = prompt.join(" ");
            require_words(&prompt, 0);
            let run = background::start(background::StartRequest {
                prompt: &prompt,
                resume_session: None,
                model: model.as_deref(),
                permission_mode: mode.as_deref(),
                parent_session: None,
            })?;
            println!(
                "Started background run {id}. It keeps going after this terminal closes.\n  agi background logs {id}    see its output\n  agi background attach {id}  continue the conversation when it is done\n  agi background stop {id}    stop it",
                id = run.id
            );
            Ok(())
        }
        BackgroundSubcommand::List { json } => {
            let runs = background::list()?;
            if *json {
                let rows: Vec<serde_json::Value> = runs
                    .iter()
                    .map(|run| {
                        serde_json::json!({
                            "id": run.id,
                            "state": background::state(run).label(),
                            "prompt": run.prompt,
                            "cwd": run.cwd,
                            "sessionId": run.session_id,
                            "startedAt": run.started_at,
                            "finishedAt": run.finished_at,
                            "exitCode": run.exit_code,
                        })
                    })
                    .collect();
                println!("{}", serde_json::to_string_pretty(&rows)?);
            } else if runs.is_empty() {
                println!("No background runs. Start one with `agi background start <prompt>`.");
            } else {
                for run in &runs {
                    println!("{}", background::describe(run));
                }
            }
            Ok(())
        }
        BackgroundSubcommand::Logs { id } => {
            let run = background::find(id)?;
            let log = background::read_log(&run)?;
            if log.is_empty() {
                println!("Background run {} has written nothing yet.", run.id);
            } else {
                print!("{}", terminal_text::sanitize_terminal_text(&log));
            }
            Ok(())
        }
        BackgroundSubcommand::Stop { id } => {
            let run = background::stop(id)?;
            println!(
                "Stopped background run {} ({}).",
                run.id,
                background::state(&run).label()
            );
            Ok(())
        }
        BackgroundSubcommand::Rm { id } => {
            let run = background::remove(id)?;
            println!("Removed background run {}.", run.id);
            Ok(())
        }
        BackgroundSubcommand::Attach { id } => {
            let run = background::find(id)?;
            if background::state(&run) == background::RunState::Running {
                println!(
                    "Background run {} is still running. Its output so far:\n",
                    run.id
                );
                print!(
                    "{}",
                    terminal_text::sanitize_terminal_text(&background::read_log(&run)?)
                );
                println!(
                    "\nAttach again when it is done, or stop it with `agi background stop {}`.",
                    run.id
                );
                return Ok(());
            }
            if runtime::session_control::load_managed_session(&run.session_id).is_err() {
                anyhow::bail!(
                    "Background run {} {} before it saved a conversation. `agi background logs {}` shows why.",
                    run.id,
                    background::state(&run).label(),
                    run.id
                );
            }
            let exe = std::env::current_exe().context("find the agi executable")?;
            let status = std::process::Command::new(exe)
                .args(["resume", &run.session_id])
                .current_dir(&run.cwd)
                .status()
                .context("open the background run's conversation")?;
            if !status.success() {
                anyhow::bail!("agi resume exited with {status}");
            }
            Ok(())
        }
        BackgroundSubcommand::Supervise { id } => background::supervise(id),
    }
}

/// Whether this run opens a chat, as opposed to printing something and
/// ending. Only a chat asks the first-run questions.
fn opens_a_chat(cli: &Cli) -> bool {
    let prints_and_ends = cli.completions.is_some()
        || cli.config
        || cli.list_models
        || cli.search.is_some()
        || cli.stats
        || cli.daemon
        || cli.init
        || cli.cost
        || cli.dump_system_prompt;
    let has_a_question =
        cli.prompt.is_some() || cli.stdin || !cli.files.is_empty() || cli.context_url.is_some();
    cli.command.is_none() && !prints_and_ends && !has_a_question && !cli.print
}

/// The commands that diagnose or repair a config file the CLI cannot read.
fn runs_without_a_valid_config(cli: &Cli) -> bool {
    matches!(cli.command, Some(Command::Doctor { .. } | Command::Init))
}

fn invocation_requires_project_trust(cli: &Cli) -> bool {
    if cli.dump_system_prompt
        || matches!(
            cli.command,
            Some(Command::AppServer {
                account_only: true,
                ..
            })
        )
    {
        return false;
    }

    matches!(
        cli.command.as_ref(),
        None | Some(
            Command::Exec { .. }
                | Command::Review { .. }
                | Command::Apply { .. }
                | Command::AppServer { .. }
                | Command::Acp
                | Command::RemoteControl
                | Command::Resume { .. }
                | Command::Fork { .. }
                | Command::Background {
                    action: BackgroundSubcommand::Start { .. }
                }
                | Command::Onboarding
        )
    )
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum ModelsSubcommand {
    /// List catalog models and discovered local models.
    List {
        /// Emit JSON.
        #[arg(long)]
        json: bool,
    },
    /// Show local model server status.
    Status {
        /// Emit JSON.
        #[arg(long)]
        json: bool,
    },
    /// Probe local model servers and list installed models.
    Scan {
        /// Emit JSON.
        #[arg(long)]
        json: bool,
    },
    /// Set the default model.
    Set {
        model: String,
        /// Provider override. If omitted, AGI infers from installed local models or catalog metadata.
        #[arg(long)]
        provider: Option<String>,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum ApprovalsSubcommand {
    /// Show saved approval rules.
    List,
    /// Always allow a command prefix, or domain:<host> for web_fetch.
    Allow { rule: String },
    /// Always deny a command prefix, or domain:<host> (*.host for subdomains) to block a site for web_fetch and the browser.
    Deny { rule: String },
    /// Always ask before a command prefix, even when an allow rule covers it.
    Ask { rule: String },
    /// Allow a command prefix for this process.
    Session { rule: String },
    /// Remove a saved or session rule.
    Remove {
        /// allow, ask, deny, or session.
        scope: String,
        rule: String,
    },
    /// Export approval rules as JSON.
    Export,
    /// Import approval rules from JSON exported by `agi approvals export`.
    Import {
        /// Path to the exported JSON file.
        file: String,
        /// Replace existing persistent rules instead of merging.
        #[arg(long)]
        replace: bool,
    },
    /// Reset all approval rules.
    Reset,
    /// Show recent approval decisions, newest first.
    History {
        #[arg(long, default_value = "20")]
        limit: usize,
    },
    /// Show or save the permission mode new sessions start in.
    Mode {
        mode: Option<cli_options::PermissionMode>,
    },
}

#[derive(Subcommand, Debug, Clone)]
#[command(defer = true)]
enum SessionAction {
    /// List sessions, with pinned sessions first.
    List {
        #[arg(long, default_value = "20")]
        limit: usize,
        /// List archived sessions instead.
        #[arg(long)]
        archived: bool,
    },
    /// Pin a session to the top of the resume list.
    Pin { session_id: String },
    /// Return a pinned session to its usual position.
    Unpin { session_id: String },
    /// Show the turn-by-turn transcript of a session.
    Show { session_id: String },
    /// Fork a session at a specific turn into a new named session.
    Fork {
        session_id: String,
        /// Turn index to fork at (0-based, counts user→assistant pairs).
        #[arg(long = "at-turn")]
        at_turn: Option<usize>,
        /// New session name; auto-generated if omitted.
        #[arg(long = "as")]
        as_name: Option<String>,
        /// Overwrite an existing session with the same name/id if one exists.
        #[arg(long)]
        force: bool,
    },
    /// Archive a session (hidden from active listings, kept on disk).
    Archive { session_id: String },
    /// Unarchive a previously archived session.
    Unarchive { session_id: String },
    /// Permanently delete a session file. Requires confirmation.
    Delete {
        session_id: String,
        /// Skip the interactive confirmation (for scripts / CI).
        #[arg(long, visible_alias = "yes")]
        force: bool,
    },
}

/// Outcome of gating a destructive operation on confirmation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DestructiveDecision {
    /// `--force`/`--yes` supplied, proceed without prompting.
    Proceed,
    /// Interactive terminal, ask the user to confirm.
    Prompt,
    /// Neither forced nor interactive, refuse rather than delete blindly.
    Refuse,
}

/// Decide how a destructive command should proceed. Pure and unit-testable:
/// `force` bypasses the prompt, an interactive terminal gets a confirmation,
/// and a non-interactive run without `--force` is refused so scripts never
/// delete data by surprise.
pub fn resolve_destructive_decision(force: bool, interactive: bool) -> DestructiveDecision {
    if force {
        DestructiveDecision::Proceed
    } else if interactive {
        DestructiveDecision::Prompt
    } else {
        DestructiveDecision::Refuse
    }
}

/// The integrity claim an install command was given. AUDIT-FIX: H-16, every
/// install path asks for one: a publisher signature, a pinned digest or the
/// explicit unsafe override.
fn plugin_integrity_claim(
    integrity: Option<&str>,
    unsafe_no_integrity: bool,
) -> anyhow::Result<plugins::PluginIntegrity> {
    match (integrity, unsafe_no_integrity) {
        (Some(claim), _) if claim.starts_with("sha256:") => {
            Ok(plugins::PluginIntegrity::PinnedSha256(claim.to_string()))
        }
        (Some(claim), _) => anyhow::bail!(
            "Refusing install: unsupported integrity claim '{claim}'. Only --integrity sha256:<hex> is implemented."
        ),
        (None, true) => Ok(plugins::PluginIntegrity::UnsafeSkip),
        (None, false) => Ok(plugins::PluginIntegrity::PublisherSignature),
    }
}

/// Names of the plugins installed for this folder and account, by directory
/// and manifest name.
pub(crate) fn installed_plugin_names() -> Vec<String> {
    let mut manager = plugins::PluginsManager::new();
    if manager
        .load_all(std::env::current_dir().ok().as_deref())
        .is_err()
    {
        return Vec::new();
    }
    manager
        .plugins()
        .iter()
        .flat_map(|plugin| {
            std::iter::once(plugin.config_name.clone()).chain(plugin.manifest_name.clone())
        })
        .collect()
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum PluginSubcommand {
    /// List installed plugins.
    List,
    /// Install a plugin.
    Install {
        source: String,
        #[arg(long)]
        name: Option<String>,
        /// `sha256:<hex>` the installed plugin must hash to. The digest covers every file and
        /// link under the plugin folder except `.git`, in path order: its path, its git mode
        /// (100644, 100755 or 120000) and its bytes, a link's bytes being its target.
        /// `agi plugin digest <path>` prints it.
        #[arg(long)]
        integrity: Option<String>,
        /// Bypass integrity verification. AUDIT-FIX: H-16, prints a warning to stderr every install.
        #[arg(long)]
        unsafe_no_integrity: bool,
        /// Install an unsigned plugin when `plugins.require_signed` is set, unless managed
        /// settings forbid the override. A signature that fails to verify is never accepted.
        #[arg(long)]
        unsafe_allow_unsigned: bool,
        /// Install this tag or branch of a git plugin. A tag stays pinned: `agi plugin update` leaves it in place.
        #[arg(long = "ref", value_name = "TAG_OR_BRANCH")]
        git_ref: Option<String>,
    },
    /// Show one installed plugin's publisher, signature, version, links and source.
    Info { name: String },
    /// Sign in to the remote connections an installed plugin bundles.
    Login { name: String },
    /// Show or change an installed plugin's settings. With no KEY=VALUE pairs
    /// at a terminal, asks for each setting in turn.
    Configure {
        name: String,
        /// Settings to save, as KEY=VALUE.
        #[arg(value_name = "KEY=VALUE")]
        values: Vec<String>,
        /// Settings to clear back to the plugin's default.
        #[arg(long, value_name = "KEY")]
        unset: Vec<String>,
    },
    /// Remove a plugin you installed.
    Remove { name: String },
    /// Turn an installed plugin back on.
    Enable { name: String },
    /// Turn an installed plugin off without removing it.
    Disable { name: String },
    /// Update a plugin installed from git to its latest commit.
    Update { name: String },
    /// Print the `sha256:<hex>` digest that `plugin install --integrity` checks.
    Digest {
        /// Plugin directory, as cloned or as it will be installed.
        path: std::path::PathBuf,
    },
    /// Sign a plugin directory with a publisher's Ed25519 key.
    Sign {
        /// Plugin directory containing its manifest.
        path: std::path::PathBuf,
        /// Publisher name recorded in the signature.
        #[arg(long)]
        publisher: String,
        /// File holding the base64 32-byte Ed25519 seed.
        #[arg(long)]
        key_file: std::path::PathBuf,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum BackgroundSubcommand {
    /// Start a prompt in the background in this directory.
    Start {
        #[arg(required = true, trailing_var_arg = true)]
        prompt: Vec<String>,
        /// Model for the run. Defaults to your configured model.
        #[arg(short, long)]
        model: Option<String>,
        /// Permission mode for the run's tool use. Nobody is at the terminal to approve
        /// a tool, so a tool that needs approval is refused unless this mode allows it.
        #[arg(long, value_name = "MODE", value_enum)]
        permission_mode: Option<cli_options::PermissionMode>,
    },
    /// List background runs, newest first.
    List {
        #[arg(long)]
        json: bool,
    },
    /// Print what a background run has written so far.
    Logs { id: String },
    /// Stop a running background run.
    Stop { id: String },
    /// Delete a finished background run's record and log.
    #[command(alias = "remove")]
    Rm { id: String },
    /// Continue a finished background run's conversation here.
    Attach { id: String },
    #[command(hide = true)]
    Supervise { id: String },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum EcosystemSubcommand {
    /// Scan for installed AI tools and IDEs.
    Scan,
    /// Import MCP server configs from detected tools.
    Import,
    /// Show detected tools and available MCP servers in detail.
    Show,
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum McpSubcommand {
    /// Register an MCP server.
    Add {
        /// Registry name for the server.
        name: String,
        /// Executable for a stdio server.
        #[arg(long, value_name = "COMMAND", conflicts_with = "url")]
        command: Option<String>,
        /// Argument for the stdio command, repeat for each argument.
        #[arg(
            long = "arg",
            value_name = "ARG",
            requires = "command",
            allow_hyphen_values = true
        )]
        args: Vec<String>,
        /// URL for a remote server.
        #[arg(long, value_name = "URL")]
        url: Option<String>,
        /// Transport for a remote server.
        #[arg(long, value_enum, default_value_t = RemoteMcpTransport::Http, requires = "url")]
        transport: RemoteMcpTransport,
        /// Environment variable for a stdio server as KEY=VALUE, repeat for each.
        #[arg(long = "env", value_name = "KEY=VALUE", requires = "command")]
        env: Vec<String>,
        /// Header for a remote server as "Name: value", for example an API key. Repeat for each.
        #[arg(long = "header", value_name = "NAME: VALUE", requires = "url")]
        headers: Vec<String>,
        /// Replace an existing entry with the same name.
        #[arg(long)]
        force: bool,
    },
    /// List registered MCP servers.
    List,
    /// Show one registered MCP server.
    Get {
        /// Registry name of the server to show.
        name: String,
    },
    /// Turn a registered MCP server back on for new sessions.
    Enable {
        /// Registry name of the server to turn on.
        name: String,
    },
    /// Turn a registered MCP server off without removing it.
    Disable {
        /// Registry name of the server to turn off.
        name: String,
    },
    /// Let a server's tools, or one tool, run without asking.
    Allow {
        /// Registry name of the server.
        server: String,
        /// One tool of that server; omit for all of its tools.
        tool: Option<String>,
    },
    /// Ask before a server's tools, or one tool, run.
    Ask {
        /// Registry name of the server.
        server: String,
        /// One tool of that server; omit for all of its tools.
        tool: Option<String>,
    },
    /// Never run a server's tools, or one tool.
    Block {
        /// Registry name of the server.
        server: String,
        /// One tool of that server; omit for all of its tools.
        tool: Option<String>,
    },
    /// Drop your allow, ask or block setting for a server or one tool.
    Unset {
        /// Registry name of the server.
        server: String,
        /// One tool of that server; omit for the server-wide setting.
        tool: Option<String>,
    },
    /// Authorize a remote MCP server over OAuth and store the token.
    Login {
        /// Registry name of the remote server to authorize.
        name: String,
    },
    /// Forget the stored OAuth token for a remote MCP server.
    Logout {
        /// Registry name of the remote server to sign out of.
        name: String,
    },
    /// Remove a registered MCP server.
    Remove {
        /// Registry name of the server to remove.
        name: String,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum KeysSubcommand {
    /// Show every active key with its prefix, scopes and last use.
    List {
        #[arg(long)]
        json: bool,
    },
    /// Revoke a key by id or name. Anything still using it stops working.
    Revoke {
        key: String,
        /// Skip the confirmation prompt.
        #[arg(long, short = 'y')]
        yes: bool,
    },
    /// Create a key. Creation needs a fresh sign-in check, so it opens your account settings.
    Create,
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum TriggersSubcommand {
    /// Show every trigger and its filter.
    List,
    /// Add a trigger that runs a prompt on a schedule, a webhook event (GitHub, GitLab or
    /// any sender) or a file change. `agi --daemon` runs it.
    Add {
        /// Trigger id: letters, digits, '-' and '_'.
        id: String,
        /// Instruction the agent runs when the trigger fires.
        #[arg(long)]
        prompt: String,
        /// Five-field cron schedule, e.g. "0 9 * * 1-5".
        #[arg(long, group = "trigger_kind")]
        cron: Option<String>,
        /// Webhook path the daemon listens on, e.g. github-prs.
        #[arg(long, group = "trigger_kind")]
        webhook: Option<String>,
        /// Directory whose file changes fire the trigger.
        #[arg(long, group = "trigger_kind")]
        watch: Option<String>,
        /// Glob that limits which watched files count, e.g. "*.rs".
        #[arg(long, requires = "watch")]
        glob: Option<String>,
        /// Model for the run.
        #[arg(long)]
        model: Option<String>,
        /// Event that may start it, as for `agi triggers filter`. Repeatable.
        #[arg(long = "event")]
        events: Vec<String>,
        /// Webhook payload condition as /json/pointer=value. Repeatable; all must hold.
        #[arg(long = "when")]
        conditions: Vec<String>,
    },
    /// Remove a trigger.
    Remove { id: String },
    /// Turn a trigger back on.
    Enable { id: String },
    /// Turn a trigger off without removing it.
    Disable { id: String },
    /// Narrow which events start a trigger.
    Filter {
        /// Trigger id from `agi triggers list`.
        id: String,
        /// Event that may start it: a webhook's X-GitHub-Event, X-GitLab-Event or
        /// X-Event-Type value, or create, modify or remove for a file watcher. Repeatable.
        #[arg(long = "event")]
        events: Vec<String>,
        /// Webhook payload condition as /json/pointer=value, e.g. /sender/login=octocat. Repeatable; all must hold.
        #[arg(long = "when")]
        conditions: Vec<String>,
        /// Ignore repeats for this many seconds after a run starts (0 turns it off).
        #[arg(long)]
        quiet_for: Option<u64>,
        /// Remove the existing filter before applying these options.
        #[arg(long)]
        clear: bool,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum HooksSubcommand {
    /// Show every configured hook, plugin-declared ones included.
    List,
    /// Add a hook to an event. The command runs under `sh -c`.
    Add {
        /// Event name, e.g. PreToolUse. `agi hooks add` with an unknown event
        /// lists every event the runner honours.
        event: String,
        /// Shell command to run. Quote it to keep it as one argument.
        command: String,
    },
    /// Remove a hook by its 1-based position under an event.
    Remove {
        /// Event the hook is registered under.
        event: String,
        /// 1-based position, as shown by `agi hooks list`.
        index: usize,
    },
}

/// Transport for a remote MCP server registered with `agi mcp add --url`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
enum RemoteMcpTransport {
    Http,
    Sse,
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum SyncSubcommand {
    /// Show which synced files have changed since last sync.
    Status,
    /// Export synced files to a JSON bundle (prints to stdout).
    Export,
    /// Import a sync bundle from a JSON file.
    Import {
        /// Path to the sync bundle JSON file.
        file: String,
    },
}

#[derive(Subcommand, Debug)]
#[command(defer = true)]
enum MarketplaceSubcommand {
    /// Add a publisher's marketplace (a public GitHub repository with a marketplace manifest)
    /// to your account, so its plugins show up on every surface.
    Add {
        /// GitHub repository of the marketplace, as owner/repo or a URL.
        repository_url: String,
        /// Branch or tag to read the manifest from.
        #[arg(long = "ref")]
        git_ref: Option<String>,
        /// Name to show for it.
        #[arg(long)]
        name: Option<String>,
    },
    /// List the marketplaces added to your account.
    Sources,
    /// Remove a marketplace from your account by the id `agi marketplace sources` prints.
    Remove { id: String },
    /// List the plugins a marketplace on your account offers.
    Browse {
        /// Marketplace id or name from `agi marketplace sources`. Omit for every marketplace.
        source: Option<String>,
    },
    /// Install a plugin from a marketplace on your account, as `plugin@marketplace`.
    Get { reference: String },
    /// Show one marketplace plugin before installing it: what it adds, the
    /// connections it needs and the permissions it asks for.
    Show { reference: String },
    /// Suggest plugins from your account's marketplaces that fit the project in
    /// this folder: its language, tools and the packages it depends on.
    #[command(alias = "suggest")]
    Recommend,
    /// Search the plugins on the marketplaces added to your account.
    Search {
        /// Search query.
        query: String,
    },
    /// Install a plugin from a local path or git URL.
    Install {
        /// Local path or git URL to install from.
        source: String,
        /// Installation scope (user, project, local).
        #[arg(long, default_value = "user")]
        scope: String,
        /// `sha256:<hex>` the installed plugin must hash to, as for `agi plugin install`.
        /// `agi plugin digest <path>` prints it. An unsigned plugin needs it.
        #[arg(long)]
        integrity: Option<String>,
        /// Bypass integrity verification. Prints a warning to stderr every install.
        #[arg(long)]
        unsafe_no_integrity: bool,
        /// Install an unsigned plugin when `plugins.require_signed` is set, unless managed
        /// settings forbid the override.
        #[arg(long)]
        unsafe_allow_unsigned: bool,
    },
    /// Uninstall a plugin by name.
    Uninstall {
        /// Plugin name to uninstall.
        name: String,
    },
    /// List all installed marketplace plugins.
    List,
    /// Update all git-installed plugins, rolling back an update the signature policy refuses.
    Update {
        /// Accept unsigned updates when `plugins.require_signed` is set, unless managed
        /// settings forbid the override.
        #[arg(long)]
        unsafe_allow_unsigned: bool,
    },
}

type ManagedResumeSession = (runtime::session::ManagedSession, std::path::PathBuf);

type ResumePayload = (Vec<crate::models::Message>, Option<ManagedResumeSession>);

fn managed_resume_payload_from_resolved(
    resolved: runtime::session_control::ResolvedManagedSessionReference,
) -> Result<ResumePayload> {
    let managed_session = runtime::session::ManagedSession::load_from_path(&resolved.path)?;
    managed_session.require_model()?;
    managed_session.require_routing_authority()?;
    let messages = managed_session.messages.clone();
    Ok((messages, Some((managed_session, resolved.path))))
}

fn load_legacy_session_messages(reference: &str) -> Result<Vec<crate::models::Message>> {
    if matches!(reference, "latest" | "@latest" | "last") {
        return latest_legacy_session_messages()?
            .map(|(_, messages)| messages)
            .ok_or_else(|| anyhow::anyhow!("No legacy JSON conversations found"));
    }

    let conversation = conversations::load_conversation(reference)?;
    Ok(conversation
        .messages
        .into_iter()
        .map(|message| crate::models::Message::text(&message.role, message.content))
        .collect())
}

fn latest_legacy_session_messages() -> Result<Option<(String, Vec<crate::models::Message>)>> {
    let Some(summary) = conversations::list_conversations()?.into_iter().next() else {
        return Ok(None);
    };
    let conversation = conversations::load_conversation(&summary.id)?;
    let messages = conversation
        .messages
        .into_iter()
        .map(|message| crate::models::Message::text(&message.role, message.content))
        .collect();
    Ok(Some((summary.id, messages)))
}

fn resolve_resume_payload(reference: &str, fork: bool) -> Result<ResumePayload> {
    match runtime::session_control::resolve_managed_session_reference(reference) {
        Ok(source) => {
            // Validate the source before creating a fork so unknown legacy
            // authority cannot be copied into an executable session.
            managed_resume_payload_from_resolved(source.clone())?;
            if let Some(notice) = sessions::open_db().ok().and_then(|conn| {
                sessions::kept_copies_notice(&conn, &source.summary.session_id)
            }) {
                eprintln!("{notice}");
            }
            if fork {
                managed_resume_payload_from_resolved(
                    runtime::session_control::fork_managed_session(reference)?,
                )
            } else {
                managed_resume_payload_from_resolved(source)
            }
        }
        Err(managed_error) => match load_legacy_session_messages(reference) {
            Ok(_) => anyhow::bail!(
                "Legacy conversation '{}' has no persisted privacy/provider authority and cannot be resumed safely; start a new session with an explicit route",
                reference
            ),
            Err(legacy_error) => Err(managed_error).with_context(|| {
                format!(
                    "Legacy JSON conversation fallback also failed: {legacy_error:#}"
                )
            }),
        },
    }
}

/// The model a resumed conversation continues on.
///
/// A conversation carries the model it was held on, and continuing it on the
/// configured default silently moves the user to a different, often far more
/// expensive, model. The default is the fallback for a session that records no
/// model or one this build no longer knows.
fn resumed_model(managed: Option<&ManagedResumeSession>, fallback: &str) -> String {
    managed
        .and_then(|(session, _)| session.model.as_deref())
        .map(str::trim)
        .filter(|model| !model.is_empty() && model_catalog::find(model).is_some())
        .map(str::to_string)
        .unwrap_or_else(|| fallback.to_string())
}

async fn open_resume_subcommands_interactively(cli: &mut Cli) -> Result<()> {
    match cli.command.take() {
        Some(Command::Resume {
            session_id,
            cloud,
            teleport,
        }) => match resume_subcommand_target(session_id.as_deref(), cloud, teleport).await? {
            Some(id) => cli.resume = Some(id),
            None => cli.continue_session = true,
        },
        Some(Command::Fork { session_id }) => {
            cli.resume = Some(session_id);
            cli.fork_session = true;
        }
        other => cli.command = other,
    }
    Ok(())
}

async fn resume_subcommand_target(
    session_id: Option<&str>,
    cloud: bool,
    teleport: bool,
) -> Result<Option<String>> {
    if teleport {
        return Ok(Some(teleport_code_session(session_id).await?));
    }
    let Some(id) = session_id else {
        return Ok(None);
    };
    if cloud {
        return Ok(Some(adopt_hosted_conversation(id).await?));
    }
    match resolve_resume_payload(id, false) {
        Ok(_) => Ok(Some(id.to_string())),
        Err(local_error) => match adopt_hosted_conversation(id).await {
            Ok(adopted) => Ok(Some(adopted)),
            Err(_) => Err(local_error),
        },
    }
}

fn resolve_latest_resume_payload() -> Result<Option<(String, ResumePayload)>> {
    let project_dir = std::env::current_dir()?;
    if let Some(resolved) = runtime::session_control::latest_project_session(&project_dir)? {
        let session_id = resolved.summary.session_id.clone();
        return Ok(Some((
            session_id,
            managed_resume_payload_from_resolved(resolved)?,
        )));
    }

    if let Some((session_id, _)) = latest_legacy_session_messages()? {
        anyhow::bail!(
            "Latest conversation '{}' is a legacy session with no persisted privacy/provider authority and cannot be resumed safely",
            session_id
        );
    }

    Ok(None)
}

/// How a structured command renders, resolved from its own `--json` flag and
/// the global `--output-format`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StructuredOutput {
    Text,
    Json,
    Ndjson,
}

pub fn structured_output(json_flag: bool, output: Option<OutputFormat>) -> StructuredOutput {
    match output {
        Some(OutputFormat::Json) => StructuredOutput::Json,
        Some(OutputFormat::StreamJson) => StructuredOutput::Ndjson,
        Some(OutputFormat::Text) => StructuredOutput::Text,
        None if json_flag => StructuredOutput::Json,
        None => StructuredOutput::Text,
    }
}

/// Ask before an account change that cannot be undone, naming what stops
/// working rather than asking "are you sure".
///
/// A non-interactive stdin cannot answer, so it refuses instead of proceeding
/// unasked. `--yes` is how a script says yes.
fn confirm_destructive(prompt: &str, yes: bool) -> bool {
    confirm_destructive_when(prompt, yes, interactive::can_prompt())
}

fn confirm_destructive_when(prompt: &str, yes: bool, interactive: bool) -> bool {
    match resolve_destructive_decision(yes, interactive) {
        DestructiveDecision::Proceed => true,
        DestructiveDecision::Refuse => {
            output::print_warn(
                "Nothing was deleted: this run cannot ask for confirmation. Re-run with --yes to \
                 confirm non-interactively.",
            );
            false
        }
        DestructiveDecision::Prompt => crate::output::confirm(prompt, false),
    }
}

fn print_structured(value: &serde_json::Value, mode: StructuredOutput) -> Result<()> {
    match (mode, value.as_array()) {
        (StructuredOutput::Ndjson, Some(rows)) => {
            for row in rows {
                println!("{}", serde_json::to_string(row)?);
            }
        }
        (StructuredOutput::Ndjson, None) => println!("{}", serde_json::to_string(value)?),
        _ => println!("{}", serde_json::to_string_pretty(value)?),
    }
    Ok(())
}

/// The model a session starts on when nobody chose one. The catalog default is
/// a flagship that only the top plans include, so a signed-in Premium or Team
/// account would be refused its first prompt with "choose a model your plan
/// includes". When the route for that default is blocked and the signed-in
/// plan runs its own default, the session starts on that instead and says so.
/// A model named with `--model`, a named provider, a saved choice, a session
/// that can already run the default (an account holding its own provider key
/// stays on that key), a signed-out one and Local privacy are left as they are.
async fn model_for_unconfigured_session(
    config: &config::CliConfig,
    selected: String,
    provider: Option<&str>,
) -> String {
    if provider.is_some_and(|name| !name.trim().is_empty())
        || config.default.model_chosen
        || selected != config.default.model
        || cloud::CloudClient::admit(config.account_privacy_mode()).is_err()
    {
        return selected;
    }
    // The bounded read asks the server and caches the answer when the disk
    // cache has expired, so a launch after a long idle still finds the plan.
    let Some(tier) = tier_cache::tier_for_send().await.read.tier else {
        return selected;
    };
    tier_cache::ensure_plan_models_cached().await;
    let account = models::AccountRoute::load();
    let blocked = matches!(
        models::decide_turn_route(config, &account, &selected, None),
        models::TurnRoute::Blocked { .. }
    );
    match tier_cache::plan_start_model(&account, &tier, &selected, blocked) {
        Some(model) => {
            eprintln!(
                "Starting on {}, the default for your {} plan.",
                model_catalog::display_name(model),
                tier.label()
            );
            model.to_string()
        }
        None => selected,
    }
}

/// The privacy boundary the account commands run under. They read and write
/// the account, so Local and BYOK are refused with a message that names the
/// mode rather than failing silently.
///
/// The project's own `.agiworkforce/config.toml` is merged in, because a
/// directory a user marked Local must not reach the account from inside it.
fn account_privacy_mode() -> platform::runtime::session::PrivacyMode {
    config::CliConfig::load_merged()
        .or_else(|_| config::CliConfig::load_without_project())
        .unwrap_or_default()
        .account_privacy_mode()
}

/// Pull one conversation out of the account and write it into the managed
/// session store, returning the local id the resume path takes.
async fn teleport_code_session(session_id: Option<&str>) -> Result<String> {
    use cloud::{code_sessions, code_teleport};

    let client = cloud::CloudClient::connect(account_privacy_mode())
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let session_id = match session_id {
        Some(id) => id.to_string(),
        None => pick_code_session(&client).await?,
    };
    let detail = code_sessions::show(&client, &session_id)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let teleported = code_teleport::check_out(&detail.session).map_err(anyhow::Error::msg)?;
    let local_id = code_teleport::local_session_id(&detail.session.id);
    let title = code_teleport::title(&detail.session);
    let conn = sessions::open_db()?;
    let imported = sessions::import_hosted_session(
        &conn,
        &local_id,
        &title,
        None,
        code_teleport::history(&detail),
        "the cloud Code session",
    )?;
    let checked_out = format!(
        "{} `{}` from {}",
        if teleported.created_branch {
            "Checked out"
        } else {
            "Updated"
        },
        teleported.branch,
        teleported.remote,
    );
    let shown_title = terminal_text::sanitize_single_line(&title);
    let loaded = match &imported {
        sessions::HostedImport::KeptLocal => format!(
            "kept this computer's copy of '{shown_title}', which already holds every cloud turn plus the work you did here"
        ),
        _ => format!("loaded '{shown_title}' ({} turns)", detail.turns.len()),
    };
    eprintln!(
        "{checked_out} and {loaded}. New work here stays on this computer; push the branch to share it."
    );
    if let sessions::HostedImport::PreservedLocal { local_copy } = &imported {
        eprintln!(
            "The turns you took here that the cloud session does not have are kept in session {local_copy}; `agi resume {local_copy}` opens them."
        );
    }
    Ok(local_id)
}

fn code_session_choice(index: usize, session: &cloud::code_sessions::CodeSession) -> String {
    format!(
        "  {}. {}  {}",
        index + 1,
        terminal_text::sanitize_single_line(&cloud::code_teleport::title(session)),
        terminal_text::sanitize_single_line(session.working_branch.as_deref().unwrap_or(""))
    )
}

async fn pick_code_session(client: &cloud::CloudClient) -> Result<String> {
    use std::io::{BufRead, IsTerminal, Write};

    let checkout = cloud::code_handoff::inspect().ok();
    let sessions = cloud::code_sessions::list(client, "open")
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?
        .into_iter()
        .filter(|session| {
            let repository = session
                .repository_url
                .as_deref()
                .and_then(cloud::code_handoff::github_full_name);
            match (&checkout, repository) {
                (Some(checkout), Some(repository)) => {
                    repository.eq_ignore_ascii_case(&checkout.full_name)
                }
                (None, Some(_)) => true,
                _ => false,
            }
        })
        .collect::<Vec<_>>();
    if sessions.is_empty() {
        anyhow::bail!(
            "No open cloud Code session works on this repository. See them all with `agi code list`."
        );
    }
    if !std::io::stdin().is_terminal() {
        anyhow::bail!(
            "Name the session: `agi resume --teleport <id>`. `agi code list` prints the ids."
        );
    }
    for (index, session) in sessions.iter().enumerate() {
        eprintln!("{}", code_session_choice(index, session));
    }
    eprint!("Teleport which session? ");
    std::io::stderr().flush()?;
    let mut answer = String::new();
    std::io::stdin().lock().read_line(&mut answer)?;
    let choice = answer
        .trim()
        .parse::<usize>()
        .ok()
        .and_then(|number| number.checked_sub(1))
        .and_then(|index| sessions.get(index))
        .ok_or_else(|| anyhow::anyhow!("No session picked."))?;
    Ok(choice.id.clone())
}

/// A marketplace named as `owner/repo` is the GitHub repository of that name;
/// anything else, a full URL included, is passed on unchanged.
pub(crate) fn marketplace_repository_url(reference: &str) -> String {
    let reference = reference.trim();
    let is_slug = reference
        .split_once('/')
        .is_some_and(|(owner, repository)| {
            let valid = |part: &str| {
                !matches!(part, "" | "." | "..")
                    && part
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
            };
            valid(owner) && valid(repository)
        });
    if is_slug {
        format!("https://github.com/{reference}")
    } else {
        reference.to_string()
    }
}

pub(crate) async fn add_marketplace(
    repository: &str,
    git_ref: Option<&str>,
    name: Option<&str>,
) -> Result<String> {
    let client = cloud::CloudClient::connect(account_privacy_mode())
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let source = cloud::marketplaces::add(
        &client,
        &marketplace_repository_url(repository),
        git_ref,
        name,
    )
    .await
    .map_err(|error| anyhow::anyhow!("{error}"))?;
    Ok(format!(
        "Added {} to your account ({} plugins).",
        terminal_text::sanitize_single_line(&source.name),
        source.entry_count
    ))
}

/// A marketplace plugin on the account, named `plugin@marketplace`.
async fn marketplace_entry(
    reference: &str,
) -> Result<(
    cloud::CloudClient,
    cloud::marketplaces::MarketplaceSource,
    cloud::marketplaces::MarketplaceEntry,
)> {
    if let Some(refusal) =
        tier_cache::capability_refusal(tier_cache::MARKETPLACE_CAPABILITY, "The plugin marketplace")
    {
        anyhow::bail!(refusal);
    }
    let (plugin, marketplace_name) = reference.rsplit_once('@').ok_or_else(|| {
        anyhow::anyhow!(
            "Name the plugin as plugin@marketplace; `agi marketplace browse` lists them."
        )
    })?;
    let client = cloud::CloudClient::connect(account_privacy_mode())
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let sources = cloud::marketplaces::list(&client)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let source = sources
        .into_iter()
        .find(|candidate| cloud::marketplaces::source_matches(candidate, marketplace_name))
        .ok_or_else(|| {
            anyhow::anyhow!(
                "No marketplace named {} on your account. Add it with `agi marketplace add <owner/repo>`.",
                terminal_text::sanitize_single_line(marketplace_name)
            )
        })?;
    let entries = cloud::marketplaces::entries(&client)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let entry = entries
        .into_iter()
        .find(|entry| entry.source_id == source.id && entry.name.eq_ignore_ascii_case(plugin))
        .ok_or_else(|| {
            anyhow::anyhow!(
                "{} does not list a plugin named {}. `agi marketplace browse {}` lists them.",
                terminal_text::sanitize_single_line(&source.name),
                terminal_text::sanitize_single_line(plugin),
                terminal_text::sanitize_single_line(&source.name)
            )
        })?;
    Ok((client, source, entry))
}

async fn adopt_hosted_conversation(conversation_id: &str) -> Result<String> {
    let privacy = account_privacy_mode();
    let conversation = cloud::hosted_conversation(privacy, conversation_id)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?
        .ok_or_else(|| {
            anyhow::anyhow!("No conversation '{conversation_id}' in your AGI account")
        })?;

    let default_model = config::CliConfig::load_merged()
        .or_else(|_| config::CliConfig::load_without_project())
        .unwrap_or_default()
        .default
        .model;
    let model = conversation
        .model
        .clone()
        .filter(|model| model_catalog::find(model).is_some())
        .unwrap_or(default_model);
    let conn = sessions::open_db()?;
    let adoption = sessions::adopt_hosted_conversation(
        &conn,
        &conversation,
        sessions::HostedCopy {
            model,
            auto_routing: None,
            preamble: Vec::new(),
            workspace_root: None,
        },
    )?;
    let shown_title = terminal_text::sanitize_single_line(&conversation.title);
    if adoption == sessions::HostedAdoption::Kept {
        eprintln!(
            "Resuming '{shown_title}'. This device already has everything your account holds for it."
        );
    } else {
        eprintln!(
            "Resuming '{shown_title}' from your account ({} messages).",
            conversation.messages.len()
        );
    }
    Ok(conversation.id)
}

/// Print the account's conversations under the device list. A boundary (signed
/// out, Local mode) is stated, never swallowed and never shown as an empty
/// account.
async fn print_project_history(project: &str, limit: usize) -> Result<()> {
    let privacy = account_privacy_mode();
    let projects = cloud::refresh_projects(privacy)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let found = projects
        .find(project)
        .with_context(|| format!("No project '{project}' in your AGI account"))?;
    let conversations = cloud::hosted_conversations(privacy)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let filed: Vec<_> = conversations
        .iter()
        .filter(|conversation| {
            !conversation.archived && conversation.project_id.as_deref() == Some(found.id.as_str())
        })
        .collect();
    if filed.is_empty() {
        println!("{}", project_conversations_empty(&found.name));
        return Ok(());
    }
    println!("{}", project_conversations_heading(&found.name));
    for conversation in filed.iter().take(limit) {
        println!("{}", hosted_conversation_row(conversation));
    }
    println!();
    println!("Resume one with `agi resume --cloud <id>`.");
    Ok(())
}

fn project_conversations_empty(project: &str) -> String {
    format!(
        "No conversations are filed under {} yet.",
        terminal_text::sanitize_single_line(project)
    )
}

fn project_conversations_heading(project: &str) -> String {
    format!(
        "Conversations in {}:",
        terminal_text::sanitize_single_line(project)
    )
}

fn hosted_conversation_row(conversation: &cloud::chat::HostedConversation) -> String {
    format!(
        "  {}  {}  {} messages  {}",
        terminal_text::sanitize_single_line(&conversation.id),
        terminal_text::sanitize_single_line(&conversation.title),
        conversation.messages.len(),
        terminal_text::sanitize_single_line(&conversation.updated_at)
    )
}

fn project_list_entry(project: &cloud::projects::CachedProject) -> String {
    let archived = if project.is_archived {
        "  [archived]"
    } else {
        ""
    };
    let mut entry = format!(
        "{}  {}{}",
        terminal_text::sanitize_single_line(&project.id),
        terminal_text::sanitize_single_line(&project.name),
        archived
    );
    if let Some(description) = project.description.as_deref() {
        entry.push_str(&format!(
            "\n  {}",
            terminal_text::sanitize_single_line(description)
        ));
    }
    entry
}

fn image_model_entry(model: &cloud::image::ImageModelAdmission) -> String {
    let mut entry = format!(
        "{}  {}  {}  {}{}",
        terminal_text::sanitize_single_line(&model.model_id),
        terminal_text::sanitize_single_line(&model.name),
        terminal_text::sanitize_single_line(&model.provider),
        terminal_text::sanitize_single_line(&model.state),
        if model.supports_edit {
            "  transparent background"
        } else {
            ""
        }
    );
    if !model.aspect_ratios.is_empty() {
        let ratios: Vec<_> = model
            .aspect_ratios
            .iter()
            .map(|ratio| terminal_text::sanitize_single_line(ratio))
            .collect();
        entry.push_str(&format!("\n    aspect ratios: {}", ratios.join(", ")));
    }
    if let Some(max) = model.max_images {
        entry.push_str(&format!("\n    up to {max} per request"));
    }
    entry
}

fn project_reference(project: &cloud::projects::CachedProject) -> (String, String) {
    (
        terminal_text::sanitize_single_line(&project.id).into_owned(),
        terminal_text::sanitize_single_line(&project.name).into_owned(),
    )
}

async fn print_hosted_history(limit: usize) {
    let privacy = account_privacy_mode();
    match cloud::hosted_conversations(privacy).await {
        Ok(conversations)
            if conversations
                .iter()
                .all(|conversation| conversation.archived) =>
        {
            println!("No conversations in your AGI account yet.");
            print_archived_note(&conversations);
        }
        Ok(conversations) => {
            println!("In your AGI account:");
            for conversation in conversations
                .iter()
                .filter(|conversation| !conversation.archived)
                .take(limit)
            {
                println!("{}", hosted_conversation_row(conversation));
            }
            println!();
            println!("Resume one with `agi resume --cloud <id>`.");
            print_archived_note(&conversations);
        }
        Err(error) => println!(
            "Account history unavailable: {}",
            terminal_text::sanitize_single_line(&error.to_string())
        ),
    }
}

fn print_archived_note(conversations: &[cloud::chat::HostedConversation]) {
    let archived = conversations
        .iter()
        .filter(|conversation| conversation.archived)
        .count();
    if archived > 0 {
        println!(
            "{archived} archived {} not shown; they still resume by id.",
            if archived == 1 {
                "conversation is"
            } else {
                "conversations are"
            }
        );
    }
}

async fn handle_code_command(
    action: &CodeSubcommand,
    config: &config::CliConfig,
    output: Option<OutputFormat>,
) -> Result<()> {
    use cloud::code_sessions;

    let client = cloud::CloudClient::connect(account_privacy_mode())
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    match action {
        CodeSubcommand::Start {
            task,
            model,
            yes,
            json,
        } => handle_code_start(&client, config, task, model.as_deref(), *yes, *json, output).await,
        CodeSubcommand::Handoff {
            session,
            model,
            yes,
            json,
        } => {
            handle_code_handoff(
                &client,
                config,
                session.as_deref(),
                model.as_deref(),
                *yes,
                *json,
                output,
            )
            .await
        }
        CodeSubcommand::List { status, json } => {
            let sessions = code_sessions::list(&client, status)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            render_structured(
                serde_json::to_value(&sessions)?,
                code_sessions::render_list(&sessions, status),
                *json,
                output,
            )
        }
        CodeSubcommand::Approvals { id, json } => {
            let sessions = match id {
                Some(id) => vec![
                    code_sessions::show(&client, id)
                        .await
                        .map_err(|error| anyhow::anyhow!("{error}"))?
                        .session,
                ],
                None => code_sessions::list(&client, "open")
                    .await
                    .map_err(|error| anyhow::anyhow!("{error}"))?,
            };
            let mut pending = Vec::new();
            for session in sessions {
                let approvals = code_sessions::approvals(&client, &session.id)
                    .await
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                if !approvals.is_empty() {
                    pending.push((session, approvals));
                }
            }
            let value = serde_json::to_value(
                pending
                    .iter()
                    .flat_map(|(session, approvals)| {
                        approvals.iter().map(move |approval| {
                            serde_json::json!({
                                "handle": code_sessions::approval_handle(&session.id, approval),
                                "sessionId": session.id,
                                "approval": approval,
                            })
                        })
                    })
                    .collect::<Vec<_>>(),
            )?;
            render_structured(
                value,
                code_sessions::render_approvals(&pending),
                *json,
                output,
            )
        }
        CodeSubcommand::Approve { handle } | CodeSubcommand::Reject { handle } => {
            let approve = matches!(action, CodeSubcommand::Approve { .. });
            let (session, turn, step) =
                code_sessions::parse_approval_handle(handle).ok_or_else(|| {
                    anyhow::anyhow!(
                        "Use the handle `agi code approvals` prints, as <session>/<turn>/<step>."
                    )
                })?;
            println!(
                "{} the step; the session continues in the cloud, which can take a few minutes.",
                if approve { "Approving" } else { "Rejecting" }
            );
            let outcome = code_sessions::decide_approval(&client, session, turn, step, approve)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let status = outcome
                .get("status")
                .or_else(|| outcome.get("stopReason"))
                .and_then(|value| value.as_str())
                .unwrap_or("recorded");
            println!(
                "{} ({}). `agi code show {session}` shows what it did next.",
                if approve { "Approved" } else { "Rejected" },
                terminal_text::sanitize_single_line(status)
            );
            Ok(())
        }
        CodeSubcommand::Show { id, json } => {
            let detail = code_sessions::show(&client, id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            render_structured(
                serde_json::to_value(&detail)?,
                code_sessions::render_detail(&detail, &code_sessions::page_url(client.base(), id)),
                *json,
                output,
            )
        }
        CodeSubcommand::Open { id } => {
            code_sessions::show(&client, id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let url = code_sessions::page_url(client.base(), id);
            if crate::oauth::open_external_url(
                &url,
                crate::oauth::UserActionContext::user_initiated(),
            ) {
                println!("Opened {url}");
            } else {
                println!("Open this link to continue the session: {url}");
            }
            Ok(())
        }
    }
}

async fn cloud_code_model(config: &config::CliConfig, model: Option<&str>) -> Result<String> {
    match model
        .or(config.default.cloud_model.as_deref())
        .map(str::trim)
        .filter(|model| !model.is_empty())
    {
        Some(model) => Ok(model_catalog::canonical_model_id(model)),
        None => model_catalog::resolve_auto_model(
            "auto",
            agiworkforce_model_registry::RoutingTaskType::Coding,
            crate::tier_cache::managed_auto_routing_tier().await?,
            agiworkforce_model_registry::TrustMode::ManagedCloud,
        )
        .map(|route| route.model_key)
        .map_err(|error| {
            anyhow::anyhow!(
                "No coding model your plan includes could be chosen ({error}). Name one with --model."
            )
        }),
    }
}

async fn handle_code_handoff(
    client: &cloud::CloudClient,
    config: &config::CliConfig,
    session: Option<&str>,
    model: Option<&str>,
    yes: bool,
    json: bool,
    output: Option<OutputFormat>,
) -> Result<()> {
    use cloud::{code_handoff, code_push};

    let checkout = code_handoff::inspect().map_err(anyhow::Error::msg)?;
    if checkout.unpushed_commits > 0 {
        anyhow::bail!(
            "{} has {} commit(s) that are not pushed. The cloud session clones the pushed branch, so push first, then hand off.",
            checkout.branch,
            checkout.unpushed_commits
        );
    }
    let local =
        code_push::local_session(session, &std::env::current_dir()?).map_err(anyhow::Error::msg)?;
    code_push::admit(&local).map_err(anyhow::Error::msg)?;
    let model = cloud_code_model(config, model).await?;
    let access = code_handoff::repository_access(client, &checkout.full_name)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let review = code_handoff::handoff_review(&checkout, &access, &model, client.base());
    let title = local
        .title
        .clone()
        .unwrap_or_else(|| local.session_id.clone());
    eprintln!(
        "{}\n",
        code_handoff::render_review(&review, &format!("Continue \"{title}\" in the cloud"))
    );
    match resolve_destructive_decision(yes, interactive::can_prompt()) {
        DestructiveDecision::Proceed => {}
        DestructiveDecision::Refuse => anyhow::bail!(
            "Nothing was handed off: this run cannot ask for confirmation. Re-run with --yes."
        ),
        DestructiveDecision::Prompt => {
            if !crate::output::confirm("Hand this session to the cloud?", false) {
                println!("Nothing was handed off.");
                return Ok(());
            }
        }
    }
    let record = code_push::record(&local);
    let pushed = code_push::submit(client, &code_push::body(&record, &access))
        .await
        .map_err(|error| anyhow::anyhow!("The cloud did not take the session: {error}"))?;
    for warning in &pushed.warnings {
        output::print_warn(&code_push::warning_text(warning));
    }
    run_first_cloud_turn(
        client,
        &pushed.session,
        &pushed.seed_prompt,
        &model,
        &checkout.remote,
        serde_json::json!({
            "repository": checkout.full_name,
            "branch": checkout.branch,
            "review": review,
            "handedOffFrom": local.session_id,
            "warnings": pushed.warnings,
        }),
        json,
        output,
    )
    .await
}

async fn handle_code_start(
    client: &cloud::CloudClient,
    config: &config::CliConfig,
    task: &str,
    model: Option<&str>,
    yes: bool,
    json: bool,
    output: Option<OutputFormat>,
) -> Result<()> {
    use cloud::code_handoff;

    let task = code_handoff::validate_task(task).map_err(anyhow::Error::msg)?;
    let checkout = code_handoff::inspect().map_err(anyhow::Error::msg)?;
    let model = cloud_code_model(config, model).await?;
    let access = code_handoff::repository_access(client, &checkout.full_name)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let review = code_handoff::review(&checkout, &access, &model, client.base());
    eprintln!("{}\n", code_handoff::render_review(&review, &task));
    match resolve_destructive_decision(yes, interactive::can_prompt()) {
        DestructiveDecision::Proceed => {}
        DestructiveDecision::Refuse => anyhow::bail!(
            "Nothing was started: this run cannot ask for confirmation. Re-run with --yes to start \
             the cloud session."
        ),
        DestructiveDecision::Prompt => {
            if !crate::output::confirm("Start the cloud session?", false) {
                println!("Nothing was started.");
                return Ok(());
            }
        }
    }

    let body = code_handoff::create_body(
        &format!("agi-cli-{}", uuid::Uuid::new_v4().simple()),
        &code_handoff::title_for(&task),
        &checkout,
        &access,
    );
    eprintln!(
        "Setting up the cloud session: cloning {} at {}.",
        checkout.full_name, checkout.branch
    );
    let session = code_handoff::create(client, &body)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    run_first_cloud_turn(
        client,
        &session,
        &task,
        &model,
        &checkout.remote,
        serde_json::json!({
            "repository": checkout.full_name,
            "branch": checkout.branch,
            "review": review,
        }),
        json,
        output,
    )
    .await
}

#[allow(clippy::too_many_arguments)]
async fn run_first_cloud_turn(
    client: &cloud::CloudClient,
    session: &cloud::code_sessions::CodeSession,
    task: &str,
    model: &str,
    remote: &str,
    details: serde_json::Value,
    json: bool,
    output: Option<OutputFormat>,
) -> Result<()> {
    use cloud::code_handoff;
    use cloud::code_sessions;

    let with_details = |mut value: serde_json::Value| {
        if let (Some(target), Some(extra)) = (value.as_object_mut(), details.as_object()) {
            for (key, item) in extra {
                target.insert(key.clone(), item.clone());
            }
        }
        value
    };
    let url = code_sessions::page_url(client.base(), &session.id);
    let session_text = code_handoff::render_session(session, remote, &url);
    if session.state == "failed" {
        anyhow::bail!(
            "The cloud session could not be set up: {}\n{session_text}",
            session
                .last_error
                .as_deref()
                .unwrap_or("it did not say why")
        );
    }
    eprintln!(
        "Working on it in the cloud with {}. Follow along at {url}\nCtrl-C stops the turn; the session stays open.",
        model_catalog::display_name(model)
    );
    let outcome = tokio::select! {
        outcome = code_handoff::start_turn(client, &session.id, task, model) => Some(outcome),
        _ = code_interrupt() => None,
    };
    let Some(outcome) = outcome else {
        let stopped = match code_handoff::cancel_turn(client, &session.id).await {
            Ok(()) => "Stopped the cloud turn. The session stays open.".to_string(),
            Err(error) => format!(
                "The cloud turn could not be stopped from here ({error}). Stop it on the web."
            ),
        };
        println!("{stopped}\n\n{session_text}");
        return Ok(());
    };
    match outcome {
        Ok(turn) => {
            let text = [code_handoff::render_outcome(&turn, &url), session_text]
                .into_iter()
                .filter(|section| !section.is_empty())
                .collect::<Vec<_>>()
                .join("\n\n");
            render_structured(
                with_details(serde_json::json!({
                    "ok": true,
                    "sessionId": session.id,
                    "url": url,
                    "workingBranch": session.working_branch,
                    "model": model,
                    "turn": turn,
                })),
                text,
                json,
                output,
            )
        }
        Err(cloud::CloudError::Api {
            status: 409,
            message,
        }) => render_structured(
            with_details(serde_json::json!({
                "ok": true,
                "sessionId": session.id,
                "url": url,
                "workingBranch": session.working_branch,
                "model": model,
                "turn": null,
                "note": message,
            })),
            format!("{message}\n\n{session_text}"),
            json,
            output,
        ),
        Err(error) => {
            if structured_output(json, output) == StructuredOutput::Text {
                println!("{session_text}");
            } else {
                print_structured(
                    &serde_json::json!({
                        "ok": false,
                        "sessionId": session.id,
                        "url": url,
                        "error": error.to_string(),
                    }),
                    structured_output(json, output),
                )?;
            }
            Err(anyhow::anyhow!("The cloud turn did not run: {error}"))
        }
    }
}

async fn code_interrupt() {
    if tokio::signal::ctrl_c().await.is_err() {
        std::future::pending::<()>().await;
    }
    output::print_info("Stopping the cloud turn. Press Ctrl-C again to quit without waiting.");
    tokio::spawn(async {
        let _ = tokio::signal::ctrl_c().await;
        std::process::exit(130);
    });
}

async fn handle_devices_command(json: bool, output: Option<OutputFormat>) -> Result<()> {
    let client = cloud::CloudClient::connect(account_privacy_mode())
        .map_err(cloud::CloudError::into_anyhow)?;
    let devices = cloud::devices::list(&client)
        .await
        .map_err(cloud::CloudError::into_anyhow)?;
    render_structured(
        serde_json::to_value(&devices)?,
        cloud::devices::render(&devices),
        json,
        output,
    )
}

/// `agi image "<prompt>"`: one hosted generation, saved where the user asked.
async fn handle_image_command(
    command: cloud::image::ImageCommand,
    last: bool,
    list_models: bool,
) -> Result<()> {
    let privacy = account_privacy_mode();

    if list_models {
        let models = cloud::image::image_models(privacy)
            .await
            .map_err(|error| anyhow::anyhow!("{error}"))?;
        if models.is_empty() {
            println!("Your account's catalogue publishes no image models.");
            return Ok(());
        }
        for model in &models {
            println!("{}", image_model_entry(model));
        }
        return Ok(());
    }

    if last {
        println!("{}", cloud::image::describe_last());
        return Ok(());
    }
    if command.clear_defaults {
        output::print_info(
            &cloud::image::clear_defaults().map_err(|error| anyhow::anyhow!(error))?,
        );
    }
    if command.save_defaults {
        output::print_info(
            &cloud::image::save_defaults(&command.settings)
                .map_err(|error| anyhow::anyhow!(error))?,
        );
    }
    if !command.retry && !command.again && command.prompt.is_none() {
        if command.save_defaults || command.clear_defaults {
            return Ok(());
        }
        anyhow::bail!("An image needs a prompt: agi image \"a red bicycle\"");
    }

    let cwd = std::env::current_dir()?;
    let run = if command.retry {
        cloud::image::retry(privacy, command.out.clone(), &cwd, image_interrupt()).await
    } else {
        let options = cloud::image::prepare(&command).map_err(|error| anyhow::anyhow!(error))?;
        cloud::image::generate(privacy, &options, &cwd, image_interrupt()).await
    }
    .map_err(|error| anyhow::anyhow!("{error}"))?;

    match run {
        cloud::image::ImageRun::Saved(generation) => {
            for file in &generation.files {
                println!("{}", file.path.display());
            }
            if command.again || command.retry {
                output::print_info(&format!("Prompt: {}", generation.prompt));
            }
            output::print_info(&generation.summary());
            Ok(())
        }
        cloud::image::ImageRun::Stopped(message) => {
            output::print_info(&message);
            std::process::exit(130);
        }
        cloud::image::ImageRun::Failed(failure) => anyhow::bail!(
            "{}{}",
            failure.message,
            if failure.retryable {
                " Run `agi image --retry` to try it again."
            } else {
                ""
            }
        ),
    }
}

async fn image_interrupt() {
    if tokio::signal::ctrl_c().await.is_err() {
        std::future::pending::<()>().await;
    }
    output::print_info("Stopping the image. Press Ctrl-C again to quit without waiting.");
    tokio::spawn(async {
        let _ = tokio::signal::ctrl_c().await;
        std::process::exit(130);
    });
}

/// Render a structured command's result, honouring the global
/// `--output-format` and the command's own `--json`.
fn render_structured(
    value: serde_json::Value,
    text: String,
    json_flag: bool,
    output: Option<OutputFormat>,
) -> Result<()> {
    match structured_output(json_flag, output) {
        StructuredOutput::Text => {
            println!("{text}");
            Ok(())
        }
        mode => print_structured(&value, mode),
    }
}

async fn handle_projects_command(
    action: &ProjectsSubcommand,
    output: Option<OutputFormat>,
) -> Result<()> {
    let privacy = account_privacy_mode();
    match action {
        ProjectsSubcommand::Delete { project, yes, json } => {
            let cache = cloud::refresh_projects(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let found = cache
                .find(project)
                .ok_or_else(|| anyhow::anyhow!("No project '{project}' in your AGI account"))?;
            let (id, name) = (found.id.clone(), found.name.clone());
            let (shown_id, shown_name) = project_reference(found);
            if !confirm_destructive(
                &format!(
                    "Delete project '{shown_name}'? Its knowledge files and memories are deleted with it and \
                     every client loses the workspace. Its conversations stay in your history, unfiled, \
                     and its scheduled tasks are paused. This cannot be undone."
                ),
                *yes,
            ) {
                println!("Left the project in place.");
                return Ok(());
            }
            cloud::delete_project(privacy, &id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            render_structured(
                serde_json::json!({ "deleted": id, "name": name }),
                format!("Deleted project '{shown_name}' ({shown_id}) from your account."),
                *json,
                output,
            )
        }
        ProjectsSubcommand::Archive {
            project,
            undo,
            json,
        } => {
            let cache = cloud::refresh_projects(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let found = cache
                .find(project)
                .ok_or_else(|| anyhow::anyhow!("No project '{project}' in your AGI account"))?;
            let (id, name) = (found.id.clone(), found.name.clone());
            let (shown_id, shown_name) = project_reference(found);
            cloud::set_project_archived(privacy, &id, !*undo)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let verb = if *undo { "Unarchived" } else { "Archived" };
            render_structured(
                serde_json::json!({ "id": id, "name": name, "isArchived": !*undo }),
                format!("{verb} '{shown_name}' ({shown_id}) in your account."),
                *json,
                output,
            )
        }
        ProjectsSubcommand::Recent { limit } => {
            let home = config::CliConfig::config_dir()?;
            let registry = project_registry::ProjectRegistry::load(&home)?;
            let linked = cloud::load_project_cache(&home);
            let mut recent: Vec<(&String, &project_registry::ProjectEntry)> = registry
                .projects
                .iter()
                .filter(|(path, _)| std::path::Path::new(path.as_str()).is_dir())
                .collect();
            recent.sort_by(|left, right| right.1.last_seen.cmp(&left.1.last_seen));
            if recent.is_empty() {
                println!("No recent project folders yet. Run agi inside a project to add it here.");
                return Ok(());
            }
            println!("Recent project folders");
            for (index, (path, entry)) in recent.iter().take(*limit).enumerate() {
                let linked_suffix = entry
                    .cloud_project_id
                    .as_deref()
                    .and_then(|id| linked.find(id))
                    .map(|project| {
                        format!(
                            "  linked to '{}'",
                            terminal_text::sanitize_single_line(&project.name)
                        )
                    })
                    .unwrap_or_default();
                println!(
                    "  {}. {}  last used {}{linked_suffix}",
                    index + 1,
                    terminal_text::sanitize_single_line(path),
                    terminal_text::sanitize_single_line(
                        entry.last_seen.get(..10).unwrap_or(&entry.last_seen)
                    )
                );
            }
            println!("Start a session in one with: agi -C <folder>");
            Ok(())
        }
        ProjectsSubcommand::List => {
            let cache = cloud::refresh_projects(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            if cache.projects.is_empty() {
                println!("No projects in your AGI account.");
                println!("Create one with `agi projects create <name>`.");
                return Ok(());
            }
            for project in &cache.projects {
                println!("{}", project_list_entry(project));
            }
            Ok(())
        }
        ProjectsSubcommand::Show { project, json } => {
            let cache = cloud::refresh_projects(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let found = cache
                .find(project)
                .with_context(|| format!("No project '{project}' in your AGI account"))?;
            let (detail, files) = cloud::project_detail(privacy, &found.id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            if *json {
                println!(
                    "{}",
                    serde_json::to_string_pretty(
                        &serde_json::json!({ "project": detail, "files": files })
                    )?
                );
                return Ok(());
            }
            let field = |key: &str| detail.get(key).and_then(serde_json::Value::as_str);
            let line = |key: &str| {
                field(key).map(|value| terminal_text::sanitize_single_line(value).into_owned())
            };
            let (shown_id, _) = project_reference(found);
            println!("{shown_id}  {}", line("name").unwrap_or_default());
            if let Some(description) = line("description") {
                println!("  {description}");
            }
            println!(
                "  Conversations: {}{}",
                detail
                    .get("conversationCount")
                    .and_then(serde_json::Value::as_u64)
                    .unwrap_or(0),
                if found.is_archived {
                    "  (archived)"
                } else {
                    ""
                }
            );
            match field("instructions").map(terminal_text::sanitize_terminal_text) {
                Some(instructions) => println!(
                    "  Instructions:\n    {}",
                    instructions.replace('\n', "\n    ")
                ),
                None => println!("  Instructions: none"),
            }
            if files.is_empty() {
                println!("  Knowledge files: none");
            } else {
                println!("  Knowledge files ({}):", files.len());
                for file in &files {
                    let name = file
                        .get("fileName")
                        .or_else(|| file.get("name"))
                        .and_then(serde_json::Value::as_str)
                        .unwrap_or("(unnamed)");
                    println!("    {}", terminal_text::sanitize_single_line(name));
                }
            }
            println!("\n`agi history --project {shown_id}` lists its conversations.");
            Ok(())
        }
        ProjectsSubcommand::Edit {
            project,
            name,
            description,
            instructions,
        } => {
            let mut patch = serde_json::Map::new();
            if let Some(name) = name.as_deref().map(str::trim) {
                if name.is_empty() {
                    anyhow::bail!("A project needs a name");
                }
                patch.insert("name".to_string(), serde_json::json!(name));
            }
            if let Some(description) = description {
                patch.insert("description".to_string(), serde_json::json!(description));
            }
            if let Some(instructions) = instructions {
                patch.insert("instructions".to_string(), serde_json::json!(instructions));
            }
            if patch.is_empty() {
                anyhow::bail!("Nothing to change: pass --name, --description or --instructions.");
            }
            let cache = cloud::refresh_projects(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let found = cache
                .find(project)
                .with_context(|| format!("No project '{project}' in your AGI account"))?;
            cloud::update_project(privacy, &found.id, &serde_json::Value::Object(patch))
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            cloud::refresh_projects(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            println!("Updated project {}.", project_reference(found).0);
            Ok(())
        }
        ProjectsSubcommand::Create { name, description } => {
            if name.trim().is_empty() {
                anyhow::bail!("A project needs a name");
            }
            let project = cloud::create_project(privacy, name, description.as_deref())
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            println!(
                "Created '{}' in your account ({}).",
                project.name, project.id
            );
            Ok(())
        }
        ProjectsSubcommand::AddFile {
            project,
            path,
            json,
        } => {
            let cache = cloud::refresh_projects(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let found = cache
                .find(project)
                .with_context(|| format!("No project '{project}' in your AGI account"))?;
            let file = cloud::knowledge::add_file(privacy, &found.id, path)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            if *json {
                println!("{}", serde_json::to_string_pretty(&file)?);
            } else {
                println!("{}", file.receipt(&found.name));
            }
            Ok(())
        }
        ProjectsSubcommand::Link { project } => {
            let cache = cloud::refresh_projects(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let found = cache
                .find(project)
                .ok_or_else(|| anyhow::anyhow!("No project '{project}' in your AGI account"))?;
            let cwd = std::env::current_dir()?;
            let home = config::CliConfig::config_dir()?;
            project_registry::ProjectRegistry::update(&home, |registry| {
                registry.link_cloud_project(&cwd, &found.id)
            })?;
            println!("{}", linked_project_line(&cwd, found));
            Ok(())
        }
    }
}

fn linked_project_line(
    folder: &std::path::Path,
    project: &cloud::projects::CachedProject,
) -> String {
    format!(
        "{} is linked to the account project '{}'. Managed turns here use its instructions and knowledge files, and their conversations are filed under it.",
        terminal_text::sanitize_single_line(&folder.display().to_string()),
        project_reference(project).1
    )
}

async fn handle_artifacts_command(
    action: &ArtifactsSubcommand,
    output: Option<OutputFormat>,
) -> Result<()> {
    use cloud::artifacts;

    let privacy = account_privacy_mode();
    let client =
        cloud::CloudClient::connect(privacy).map_err(|error| anyhow::anyhow!("{error}"))?;

    match action {
        ArtifactsSubcommand::List {
            project,
            limit,
            json,
        } => {
            let entries = artifacts::list(&client, *limit, project.as_deref())
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let published = artifacts::published(&client).await.unwrap_or_default();
            render_structured(
                serde_json::to_value(&entries)?,
                artifacts::render_index_marked(&entries, &published),
                *json,
                output,
            )
        }
        ArtifactsSubcommand::Published { json } => {
            let published = artifacts::published(&client)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            render_structured(
                serde_json::to_value(&published)?,
                artifacts::render_published(&published),
                *json,
                output,
            )
        }
        ArtifactsSubcommand::Audience { id, audience, json } => {
            let visibility = artifacts::audience_visibility(audience)
                .with_context(|| format!("Audience must be public or workspace, not {audience}"))?;
            let Some(published) = artifacts::published_for(&client, id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?
            else {
                anyhow::bail!("Artifact '{id}' is not published; publish it first")
            };
            let updated = artifacts::set_audience(&client, &published.token, visibility)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            render_structured(
                updated,
                format!(
                    "Artifact {id} can now be opened by {}.",
                    artifacts::audience_label(visibility)
                ),
                *json,
                output,
            )
        }
        ArtifactsSubcommand::Show {
            id,
            out,
            open,
            copy,
            json,
        } => {
            let entry = artifacts::resolve(&client, id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let block = artifacts::content(&client, &entry)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let extension = artifacts::file_extension(
                &entry.artifact_type,
                entry.language.as_deref().or(Some(&block.language)),
            );

            if *copy {
                arboard::Clipboard::new()
                    .and_then(|mut clipboard| clipboard.set_text(block.content.clone()))
                    .map_err(|error| anyhow::anyhow!("Could not copy to the clipboard: {error}"))?;
                if out.is_none() {
                    println!("Copied '{}' to the clipboard.", entry.display_title());
                    return Ok(());
                }
            }
            let Some(out) = out else {
                return render_structured(
                    serde_json::json!({
                        "id": entry.id,
                        "title": entry.display_title(),
                        "type": entry.artifact_type,
                        "language": block.language,
                        "content": block.content,
                    }),
                    block.content.clone(),
                    *json,
                    output,
                );
            };

            let cwd = std::env::current_dir()?;
            let path =
                artifacts::output_path(std::path::Path::new(out), &cwd, &entry.id, extension);
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::write(&path, &block.content)?;
            let opened = *open && open_with_default_app(&path);
            render_structured(
                serde_json::json!({ "id": entry.id, "path": path.to_string_lossy(), "opened": opened }),
                if *open && !opened {
                    format!("{} (could not open it automatically)", path.display())
                } else {
                    format!("{}", path.display())
                },
                *json,
                output,
            )
        }
        ArtifactsSubcommand::Open { id, chat, json } => {
            let entry = artifacts::resolve(&client, id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let share_url = if *chat {
                None
            } else {
                artifacts::published_for(&client, &entry.id)
                    .await
                    .map_err(|error| anyhow::anyhow!("{error}"))?
                    .and_then(|published| published.share_url)
            };
            let url = artifacts::browse_url(client.base(), &entry, share_url.as_deref());
            let opened = oauth::open_external_url(&url, oauth::UserActionContext::user_initiated());
            render_structured(
                serde_json::json!({ "id": entry.id, "url": url, "opened": opened }),
                if opened {
                    format!("Opened {url}")
                } else {
                    format!("Open it yourself: {url}")
                },
                *json,
                output,
            )
        }
        ArtifactsSubcommand::Publish { id, audience, json } => {
            let visibility = artifacts::audience_visibility(audience)
                .with_context(|| format!("Audience must be public or workspace, not {audience}"))?;
            let entry = artifacts::resolve(&client, id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let block = artifacts::content(&client, &entry)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let published = artifacts::publish_for_audience(&client, &entry, &block, visibility)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            render_structured(
                serde_json::to_value(&published)?,
                format!(
                    "Published '{}' at {} (opens for {}).",
                    entry.display_title(),
                    published.share_url,
                    artifacts::audience_label(&published.visibility)
                ),
                *json,
                output,
            )
        }
        ArtifactsSubcommand::Unpublish { id, yes, json } => {
            let Some(published) = artifacts::published_for(&client, id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?
            else {
                anyhow::bail!("Artifact '{id}' is not published from your account")
            };
            if !confirm_destructive(
                &format!(
                    "Unpublish artifact {id}? Its link stops working for everyone who has it, and \
                     publishing again mints a different one. This cannot be undone."
                ),
                *yes,
            ) {
                println!("Left the artifact published.");
                return Ok(());
            }
            artifacts::unpublish(&client, &published.token)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            render_structured(
                serde_json::json!({ "unpublished": id, "token": published.token }),
                format!("Unpublished artifact {id}. Its share link no longer resolves."),
                *json,
                output,
            )
        }
    }
}

fn open_with_default_app(path: &std::path::Path) -> bool {
    let mut command = if cfg!(target_os = "macos") {
        std::process::Command::new("/usr/bin/open")
    } else if cfg!(target_os = "windows") {
        let mut command = std::process::Command::new("cmd");
        command.args(["/C", "start", ""]);
        command
    } else {
        std::process::Command::new("xdg-open")
    };
    command
        .arg(path)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

async fn handle_history_command(
    action: &HistorySubcommand,
    output: Option<OutputFormat>,
) -> Result<()> {
    let privacy = account_privacy_mode();
    match action {
        HistorySubcommand::Delete { id, yes, json } => {
            if !confirm_destructive(
                &format!(
                    "Delete conversation {id} from your account? Every signed-in client loses it, \
                     any artifact published out of it is unpublished, and this cannot be undone."
                ),
                *yes,
            ) {
                println!("Left the conversation in place.");
                return Ok(());
            }
            cloud::delete_conversation(privacy, id)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            render_structured(
                serde_json::json!({ "deleted": id }),
                format!("Deleted conversation {id} from your account."),
                *json,
                output,
            )
        }
    }
}

async fn handle_memory_command(action: &MemorySubcommand) -> Result<()> {
    let privacy = account_privacy_mode();
    match action {
        MemorySubcommand::List => {
            let (cache, workspace) = tokio::join!(
                cloud::refresh_memory(privacy),
                cloud::active_workspace_label(privacy)
            );
            let cache = cache.map_err(|error| anyhow::anyhow!("{error}"))?;
            let workspace = workspace
                .map(|label| terminal_text::sanitize_single_line(&label).into_owned())
                .unwrap_or_else(|_| "your active workspace".to_string());
            if cache.account_memory_off {
                println!("Memory is off for your account. Turn it on with `agi memory on`.");
            }
            if cache.entries.is_empty() {
                println!("Your AGI account holds no memories in {workspace}.");
                println!("Add one with `agi memory add <text>`.");
                return Ok(());
            }
            let linked = agent::linked_cloud_project();
            let mut topics: Vec<&str> = cache
                .entries
                .iter()
                .map(|entry| entry.category.as_deref().unwrap_or("General"))
                .collect();
            topics.sort_unstable();
            topics.dedup();
            println!(
                "{} memories in {workspace} (* pinned, used first):",
                cache.entries.len()
            );
            for topic in topics {
                println!("\n{}", terminal_text::sanitize_single_line(topic));
                for entry in cache
                    .entries
                    .iter()
                    .filter(|entry| entry.category.as_deref().unwrap_or("General") == topic)
                {
                    let pin = if entry.pinned { "*" } else { " " };
                    let origin = terminal_text::sanitize_single_line(
                        entry.source.as_deref().unwrap_or("web"),
                    );
                    let updated = entry.updated_at.get(..10).unwrap_or(&entry.updated_at);
                    let scope = match entry.project_id.as_deref() {
                        Some(project) if Some(project) == linked.as_deref() => ", this project",
                        Some(_) => ", another project",
                        None => "",
                    };
                    println!(
                        "{pin} {}  [{origin}{scope}, updated {}]",
                        terminal_text::sanitize_single_line(&entry.id),
                        terminal_text::sanitize_single_line(updated)
                    );
                    println!(
                        "    {}",
                        terminal_text::sanitize_single_line(&entry.content)
                    );
                    if let Some(conversation) = entry.source_conversation_id.as_deref() {
                        let title = entry
                            .source_conversation_title
                            .as_deref()
                            .map(|title| {
                                format!("'{}'", terminal_text::sanitize_single_line(title))
                            })
                            .unwrap_or_else(|| "a chat".to_string());
                        println!(
                            "    learned in {title}; agi resume --cloud {} opens it",
                            terminal_text::sanitize_single_line(conversation)
                        );
                    }
                }
            }
            Ok(())
        }
        MemorySubcommand::Edit { memory, text } => {
            let content = text.join(" ");
            if content.trim().is_empty() {
                anyhow::bail!("Usage: agi memory edit <id|text> <new text>");
            }
            cloud::refresh_memory(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            match cloud::revise_memory(privacy, memory, Some(&content), None)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?
            {
                None => anyhow::bail!("No memory '{memory}' in your AGI account"),
                Some(refusals) if refusals.is_empty() => {
                    println!("Updated in your account, on every client.");
                    Ok(())
                }
                Some(refusals) => {
                    for refusal in &refusals {
                        println!(
                            "Not updated: {}",
                            terminal_text::sanitize_single_line(refusal)
                        );
                    }
                    anyhow::bail!("Your account did not store this change")
                }
            }
        }
        MemorySubcommand::Pin { memory } | MemorySubcommand::Unpin { memory } => {
            let pinned = matches!(action, MemorySubcommand::Pin { .. });
            cloud::refresh_memory(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            match cloud::revise_memory(privacy, memory, None, Some(pinned))
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?
            {
                None => anyhow::bail!("No memory '{memory}' in your AGI account"),
                Some(refusals) if refusals.is_empty() => {
                    println!(
                        "{}",
                        if pinned {
                            "Pinned: this memory is used first."
                        } else {
                            "Unpinned."
                        }
                    );
                    Ok(())
                }
                Some(_) => anyhow::bail!("Your account did not store this change"),
            }
        }
        MemorySubcommand::On | MemorySubcommand::Off | MemorySubcommand::Status => {
            let enabled = match action {
                MemorySubcommand::On => Some(true),
                MemorySubcommand::Off => Some(false),
                _ => None,
            };
            let text = cloud::personalization::memory_switch(privacy, enabled)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            println!("{text}");
            Ok(())
        }
        MemorySubcommand::Never { add, remove } => {
            let text = cloud::personalization::never_remember(privacy, add, remove)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            println!("{text}");
            Ok(())
        }
        MemorySubcommand::Export { out } => {
            let cache = cloud::refresh_memory(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let json = serde_json::to_string_pretty(&cache.entries)?;
            match out {
                Some(path) => {
                    std::fs::OpenOptions::new()
                        .write(true)
                        .create_new(true)
                        .open(path)
                        .and_then(|mut file| std::io::Write::write_all(&mut file, json.as_bytes()))
                        .with_context(|| {
                            format!("Could not write {} (it must not exist yet)", path.display())
                        })?;
                    println!(
                        "Exported {} memories to {}.",
                        cache.entries.len(),
                        path.display()
                    );
                }
                None => println!("{json}"),
            }
            Ok(())
        }
        MemorySubcommand::Import { file, source } => {
            let text = std::fs::read_to_string(file)
                .with_context(|| format!("Could not read {}", file.display()))?;
            match cloud::import_memories(privacy, &text, source)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?
            {
                None => println!("Nothing new to import: every memory in that file is already in your account."),
                Some(result) => println!(
                    "Imported {} memories. Skipped {} duplicates; {} were refused by your memory policy and {} matched never-remember terms.",
                    result.inserted_count,
                    result.skipped_duplicate_count,
                    result.blocked_count,
                    result.excluded_count
                ),
            }
            Ok(())
        }
        MemorySubcommand::Add {
            text,
            category,
            project,
        } => {
            let content = text.join(" ");
            if content.trim().is_empty() {
                anyhow::bail!("Usage: agi memory add <text>");
            }
            if *project {
                let project_id = agent::linked_cloud_project().ok_or_else(|| {
                    anyhow::anyhow!(
                        "This directory is not linked to an account project. Link it with `agi projects link`, or drop --project to remember it account-wide."
                    )
                })?;
                let merged =
                    cloud::add_project_memory(privacy, &project_id, &content, category.as_deref())
                        .await
                        .map_err(|error| anyhow::anyhow!("{error}"))?;
                let _ = cloud::refresh_memory(privacy).await;
                println!(
                    "{} in this project's memory; its conversations on every client draw on it.",
                    if merged {
                        "Merged with a memory already"
                    } else {
                        "Remembered"
                    }
                );
                return Ok(());
            }
            let refusals = cloud::add_memory(privacy, &content, category.as_deref())
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            if refusals.is_empty() {
                println!("Remembered in your account, on every client.");
                return Ok(());
            }
            for refusal in &refusals {
                println!(
                    "Not remembered: {}",
                    terminal_text::sanitize_single_line(refusal)
                );
            }
            anyhow::bail!("Your account did not store this memory")
        }
        MemorySubcommand::Forget { memory } => {
            cloud::refresh_memory(privacy)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            let removed = cloud::forget_memory(privacy, memory)
                .await
                .map_err(|error| anyhow::anyhow!("{error}"))?;
            if removed {
                println!("Forgotten in your account, on every client.");
                Ok(())
            } else {
                anyhow::bail!("No memory '{memory}' in your AGI account")
            }
        }
    }
}

async fn handle_schedules_command(
    action: &SchedulesSubcommand,
    output: Option<OutputFormat>,
) -> Result<()> {
    let client = match schedules::SchedulesClient::connect(account_privacy_mode()) {
        Ok(client) => client,
        Err(error) => {
            eprintln!("{} {}", ts::error_label(), ts::danger(error.to_string()));
            std::process::exit(1);
        }
    };

    let render = |value: serde_json::Value, text: String, json_flag: bool| -> Result<()> {
        match structured_output(json_flag, output) {
            StructuredOutput::Text => {
                println!("{text}");
                Ok(())
            }
            mode => print_structured(&value, mode),
        }
    };

    let result = match action {
        SchedulesSubcommand::List {
            limit,
            offset,
            json,
        } => match client.list(*limit, *offset).await {
            Ok(rows) => render(
                serde_json::to_value(&rows)?,
                schedules::render_schedules(&rows),
                *json,
            ),
            Err(error) => Err(anyhow::anyhow!("{error}")),
        },
        SchedulesSubcommand::Create {
            name,
            schedule,
            prompt,
            timezone,
            model,
            description,
            paused,
            json,
        } => {
            let zone = timezone.clone().unwrap_or_else(schedules::local_timezone);
            let request = schedules::cron_create_request(
                name,
                schedule,
                prompt,
                !*paused,
                &zone,
                model.as_deref(),
                description.as_deref(),
            );
            match client.create(&request).await {
                Ok(created) => render(
                    serde_json::to_value(&created)?,
                    schedules::render_schedules(std::slice::from_ref(&created)),
                    *json,
                ),
                Err(error) => Err(anyhow::anyhow!("{error}")),
            }
        }
        SchedulesSubcommand::Delete { id, yes, json } => match client.resolve_id(id).await {
            Ok(resolved) => {
                if !confirm_destructive(
                    &format!(
                        "Delete schedule {resolved}? It stops firing for every surface and its \
                         run history goes with it. This cannot be undone."
                    ),
                    *yes,
                ) {
                    println!("Left the schedule in place.");
                    return Ok(());
                }
                match client.delete(&resolved).await {
                    Ok(()) => render(
                        serde_json::json!({ "deleted": resolved }),
                        format!("Deleted schedule {resolved}."),
                        *json,
                    ),
                    Err(error) => Err(anyhow::anyhow!("{error}")),
                }
            }
            Err(error) => Err(anyhow::anyhow!("{error}")),
        },
        SchedulesSubcommand::Edit {
            id,
            name,
            description,
            prompt,
            model,
            schedule,
            timezone,
            json,
        } => {
            let patch = schedules::schedule_patch(
                name.as_deref(),
                description.as_deref(),
                prompt.as_deref(),
                model.as_deref(),
                schedule.as_deref(),
                timezone.as_deref(),
            );
            if patch.as_object().is_some_and(serde_json::Map::is_empty) {
                return schedules_command_failure(
                    "Nothing to change: pass --name, --description, --prompt, --model, --schedule or --timezone."
                        .to_string(),
                );
            }
            let resolved = match client.resolve_id(id).await {
                Ok(resolved) => resolved,
                Err(error) => return schedules_command_failure(error.to_string()),
            };
            match client.update(&resolved, &patch).await {
                Ok(updated) => render(
                    serde_json::to_value(&updated)?,
                    schedules::render_schedules(std::slice::from_ref(&updated)),
                    *json,
                ),
                Err(error) => Err(anyhow::anyhow!("{error}")),
            }
        }
        SchedulesSubcommand::Pause { id, json } | SchedulesSubcommand::Resume { id, json } => {
            let active = matches!(action, SchedulesSubcommand::Resume { .. });
            let resolved = match client.resolve_id(id).await {
                Ok(resolved) => resolved,
                Err(error) => return schedules_command_failure(error.to_string()),
            };
            match client.set_active(&resolved, active).await {
                Ok(updated) => render(
                    serde_json::to_value(&updated)?,
                    schedules::render_schedules(std::slice::from_ref(&updated)),
                    *json,
                ),
                Err(error) => Err(anyhow::anyhow!("{error}")),
            }
        }
        SchedulesSubcommand::Run { id, json } => {
            let resolved = match client.resolve_id(id).await {
                Ok(resolved) => resolved,
                Err(error) => return schedules_command_failure(error.to_string()),
            };
            match client.run_now(&resolved).await {
                Ok(run) => render(
                    serde_json::to_value(&run)?,
                    schedules::render_runs(&resolved, std::slice::from_ref(&run)),
                    *json,
                ),
                Err(error) => Err(anyhow::anyhow!("{error}")),
            }
        }
        SchedulesSubcommand::Runs {
            id,
            limit,
            offset,
            json,
        } => {
            let resolved = match client.resolve_id(id).await {
                Ok(resolved) => resolved,
                Err(error) => return schedules_command_failure(error.to_string()),
            };
            match client.runs(&resolved, *limit, *offset).await {
                Ok(rows) => render(
                    serde_json::to_value(&rows)?,
                    schedules::render_runs(&resolved, &rows),
                    *json,
                ),
                Err(error) => Err(anyhow::anyhow!("{error}")),
            }
        }
        SchedulesSubcommand::Approve { id, run, yes, json } => resolve_schedule_approval(
            &client,
            id,
            run.as_deref(),
            schedules::ApprovalDecision::Approve,
            *yes,
        )
        .await
        .and_then(|resolved| {
            render(
                serde_json::to_value(&resolved.1)?,
                schedules::render_runs(&resolved.0, std::slice::from_ref(&resolved.1)),
                *json,
            )
        }),
        SchedulesSubcommand::Deny { id, run, json } => resolve_schedule_approval(
            &client,
            id,
            run.as_deref(),
            schedules::ApprovalDecision::Deny,
            true,
        )
        .await
        .and_then(|resolved| {
            render(
                serde_json::to_value(&resolved.1)?,
                schedules::render_runs(&resolved.0, std::slice::from_ref(&resolved.1)),
                *json,
            )
        }),
        SchedulesSubcommand::Triggers { action } => {
            handle_schedule_triggers_command(&client, action, output).await
        }
    };

    match result {
        Ok(()) => Ok(()),
        Err(error) => schedules_command_failure(error.to_string()),
    }
}

async fn handle_schedule_triggers_command(
    client: &schedules::SchedulesClient,
    action: &ScheduleTriggersSubcommand,
    output: Option<OutputFormat>,
) -> Result<()> {
    use schedules::triggers;

    let render = |value: serde_json::Value, text: String, json_flag: bool| -> Result<()> {
        match structured_output(json_flag, output) {
            StructuredOutput::Text => {
                println!("{text}");
                Ok(())
            }
            mode => print_structured(&value, mode),
        }
    };
    let failed = |error: schedules::ScheduleError| anyhow::anyhow!("{error}");

    match action {
        ScheduleTriggersSubcommand::List {
            schedule,
            limit,
            offset,
            json,
        } => {
            let schedule_id = client.resolve_id(schedule).await.map_err(failed)?;
            let rows = client
                .triggers(&schedule_id, *limit, *offset)
                .await
                .map_err(failed)?;
            render(
                serde_json::to_value(&rows)?,
                triggers::render_triggers(&schedule_id, &rows),
                *json,
            )
        }
        ScheduleTriggersSubcommand::Add {
            schedule,
            source,
            events,
            account,
            name,
            conditions,
            debounce,
            json,
        } => {
            let parsed = conditions
                .iter()
                .map(|spec| triggers::parse_condition(spec))
                .collect::<std::result::Result<Vec<_>, String>>()
                .map_err(|message| anyhow::anyhow!(message))?;
            let schedule_id = client.resolve_id(schedule).await.map_err(failed)?;
            let request = triggers::trigger_create_request(
                &schedule_id,
                source,
                events,
                account.as_deref(),
                name.as_deref(),
                parsed,
                *debounce,
            );
            let created = client.create_trigger(&request).await.map_err(failed)?;
            let endpoint = client.api_url(&created.webhook_path);
            let show_secrets = interactive::person_at_terminal(io::stdout().is_terminal());
            let mut value = if show_secrets {
                serde_json::to_value(&created)?
            } else {
                serde_json::to_value(triggers::withhold_secrets(&created))?
            };
            if !show_secrets && triggers::created_has_secrets(&created) {
                value["secretsWithheld"] = serde_json::Value::String(
                    triggers::withheld_secrets_notice(&created.trigger.id),
                );
            }
            render(
                value,
                triggers::render_created_trigger(&created, &endpoint, show_secrets),
                *json,
            )
        }
        ScheduleTriggersSubcommand::Pause { trigger, json }
        | ScheduleTriggersSubcommand::Resume { trigger, json } => {
            let enabled = matches!(action, ScheduleTriggersSubcommand::Resume { .. });
            let updated = client
                .set_trigger_enabled(trigger, enabled)
                .await
                .map_err(failed)?;
            render(
                serde_json::to_value(&updated)?,
                triggers::render_triggers(&updated.task_id, std::slice::from_ref(&updated)),
                *json,
            )
        }
        ScheduleTriggersSubcommand::Watch { trigger, json } => {
            let updated = client
                .register_trigger_watch(trigger)
                .await
                .map_err(failed)?;
            render(
                serde_json::to_value(&updated)?,
                triggers::render_triggers(&updated.task_id, std::slice::from_ref(&updated)),
                *json,
            )
        }
        ScheduleTriggersSubcommand::Remove { trigger, yes, json } => {
            if let Some(refusal) = triggers::removal_refusal(
                trigger,
                interactive::can_prompt() && !interactive::spawned_by_agent(),
            ) {
                anyhow::bail!(refusal);
            }
            if !confirm_destructive(
                &format!(
                    "Delete trigger {trigger}? Its events stop starting runs of the schedule. \
                     This cannot be undone."
                ),
                *yes,
            ) {
                println!("Left the trigger in place.");
                return Ok(());
            }
            client.delete_trigger(trigger).await.map_err(failed)?;
            render(
                serde_json::json!({ "deleted": trigger }),
                format!("Deleted trigger {trigger}."),
                *json,
            )
        }
    }
}

async fn resolve_schedule_approval(
    client: &schedules::SchedulesClient,
    id: &str,
    run_id: Option<&str>,
    decision: schedules::ApprovalDecision,
    confirmed: bool,
) -> Result<(String, schedules::ScheduleRun)> {
    let schedule_id = client
        .resolve_id(id)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    let waiting = client
        .awaiting_run(&schedule_id, run_id)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    if decision == schedules::ApprovalDecision::Approve && !confirmed {
        if let Some(pending) = waiting.pending_approval.as_ref() {
            eprintln!(
                "{}",
                schedules::render_pending_approval(&schedule_id, pending)
            );
        }
        if !confirm_approval("Approve this step and let the run continue?", confirmed) {
            anyhow::bail!("Nothing was approved; the run is still waiting");
        }
    }
    let resolved = client
        .resolve_approval(&schedule_id, &waiting, decision)
        .await
        .map_err(|error| anyhow::anyhow!("{error}"))?;
    Ok((schedule_id, resolved))
}

fn confirm_approval(prompt: &str, yes: bool) -> bool {
    match resolve_destructive_decision(yes, interactive::can_prompt()) {
        DestructiveDecision::Proceed => true,
        DestructiveDecision::Refuse => {
            output::print_warn(
                "Nothing was approved: this run cannot ask for confirmation. Re-run with --yes to \
                 approve non-interactively.",
            );
            false
        }
        DestructiveDecision::Prompt => crate::output::confirm(prompt, false),
    }
}

fn schedules_command_failure(message: String) -> Result<()> {
    eprintln!("{} {}", ts::error_label(), ts::danger(message));
    std::process::exit(1);
}

async fn handle_models_command(
    action: &ModelsSubcommand,
    config: &config::CliConfig,
    output: Option<OutputFormat>,
) -> Result<()> {
    match action {
        ModelsSubcommand::List { json } => {
            match structured_output(*json, output) {
                StructuredOutput::Text => println!(
                    "{}",
                    provider::format_model_list_with_discovery(config).await
                ),
                mode => {
                    let value = models_json_with_discovery(config).await;
                    print_structured(&value, mode)?;
                }
            }
            Ok(())
        }
        ModelsSubcommand::Status { json } | ModelsSubcommand::Scan { json } => {
            let probes = local_models::discover_all(config).await;
            match structured_output(*json, output) {
                StructuredOutput::Text => {
                    println!("{}", local_models::format_probe_report(&probes));
                    if matches!(action, ModelsSubcommand::Scan { .. }) {
                        let models = local_models::discovered_models(&probes);
                        println!("\n{}", local_models::format_discovered_models(&models));
                    }
                }
                mode => print_structured(&serde_json::to_value(&probes)?, mode)?,
            }
            Ok(())
        }
        ModelsSubcommand::Set { model, provider } => {
            let provider = match provider.as_deref() {
                Some(named) if models::provider_from_name(named).is_none() => usage_error(format!(
                    "'{}' is not a provider. Use one of: {}",
                    terminal_text::sanitize_single_line(named),
                    models::provider_dispatch::selectable_provider_names().join(", ")
                )),
                Some(provider) => provider.to_string(),
                None => infer_provider_for_model(config, model).await?,
            };
            onboarding::update_config_model(model, &provider, None)?;
            println!("Default model set to {} ({})", model, provider);
            Ok(())
        }
    }
}

async fn infer_provider_for_model(config: &config::CliConfig, model: &str) -> Result<String> {
    let probes = local_models::discover_all(config).await;
    let matching_local: Vec<_> = local_models::discovered_models(&probes)
        .into_iter()
        .filter(|candidate| candidate.id == model)
        .collect();

    if matching_local.len() == 1 {
        return Ok(matching_local[0].provider.clone());
    }
    if matching_local.len() > 1 {
        anyhow::bail!(
            "model '{}' is installed in multiple local providers; pass --provider explicitly",
            model
        );
    }

    if let Some(provider) = models::named::provider_with_key_named_in(config, model) {
        return Ok(models::endpoint::config_key(&provider).to_string());
    }
    if let Some(provider) = model_catalog::provider_for(model) {
        return Ok(provider.to_string());
    }
    if let Some(provider) = provider::provider_for_model(model) {
        return Ok(provider.to_string());
    }

    anyhow::bail!(
        "could not infer provider for model '{}'. Run `agi models scan` or pass --provider",
        model
    )
}

fn catalog_model_json(model: &provider::ModelInfo) -> serde_json::Value {
    let input_token_pricing_tiers = model_catalog::input_token_pricing_tiers(&model.id)
        .into_iter()
        .map(|tier| {
            serde_json::json!({
                "threshold_tokens_exclusive": tier.threshold_tokens,
                "input_price_per_1m": tier.pricing.input_price_per_1m,
                "output_price_per_1m": tier.pricing.output_price_per_1m,
                "cache_read_price_per_1m": tier.pricing.cache_read_price_per_1m,
                "cache_write_price_per_1m": tier.pricing.cache_write_price_per_1m,
            })
        })
        .collect::<Vec<_>>();
    serde_json::json!({
        "id": model.id,
        "provider": model.provider,
        "source": "catalog",
        "context_window": model.context_window,
        "max_output_tokens": model.max_output_tokens,
        "input_price_per_1m": model.input_price_per_1m,
        "output_price_per_1m": model.output_price_per_1m,
        "pricing_basis": "base",
        "input_token_pricing_tiers": input_token_pricing_tiers,
        "supports_tools": model.supports_tools,
        "supports_vision": model.supports_vision,
        "supports_reasoning": model.supports_reasoning,
        "status": model.status,
    })
}

/// Catalog models the account's plan does not include, listed as locked.
fn locked_managed_models(
    catalog: &models::gateway_models::GatewayCatalog,
    tier: &tier_cache::UserTier,
) -> Vec<serde_json::Value> {
    model_catalog::managed_catalog_models()
        .into_iter()
        .filter(|id| {
            !catalog.models.iter().any(|remote| &remote.id == id)
                && !catalog.temporarily_unavailable.contains(id)
                && !model_catalog::can_access_model_for_tier(id, tier)
        })
        .map(|id| {
            serde_json::json!({
                "id": id,
                "provider": "managed_cloud",
                "source": "gateway",
                "user_tier": catalog.user_tier,
                "status": "locked",
                "requires_plan": model_catalog::managed_plan_needed(&id),
            })
        })
        .collect()
}

async fn models_json_with_discovery(config: &config::CliConfig) -> serde_json::Value {
    let catalog = provider::model_catalog();
    let mut models: Vec<serde_json::Value> = catalog.iter().map(catalog_model_json).collect();

    let (probes, gateway, named) = tokio::join!(
        local_models::discover_all(config),
        models::gateway_models::discover_gateway_models(),
        models::named::list(config),
    );
    models.extend(
        named
            .into_iter()
            .flat_map(|listed| listed.models.unwrap_or_default())
            .map(|model| {
                serde_json::json!({
                    "id": model.id,
                    "provider": model.provider,
                    "source": "provider",
                    "status": model.status,
                    "context_window": null,
                    "max_output_tokens": null,
                    "input_price_per_1m": null,
                    "output_price_per_1m": null,
                    "supports_tools": null,
                    "supports_vision": null,
                    "supports_reasoning": null,
                })
            }),
    );
    let gateway = gateway.and_then(models::gateway_models::current_discovery);
    match gateway {
        Ok(catalog) => {
            for model in models::gateway_models::picker_models(&catalog) {
                let upstream = catalog
                    .models
                    .iter()
                    .find(|remote| remote.id == model.id)
                    .map(|remote| remote.owned_by.as_str())
                    .unwrap_or_default();
                models.push(serde_json::json!({
                    "id": model.id,
                    "provider": "managed_cloud",
                    "upstream_provider": upstream,
                    "source": "gateway",
                    "user_tier": catalog.user_tier,
                    "authenticated": catalog.authenticated,
                    "context_window": model.context_window,
                    "max_output_tokens": model.max_output_tokens,
                    "supports_tools": model.supports_tools,
                    "supports_vision": model.supports_vision,
                    "supports_reasoning": model.supports_reasoning,
                    "status": model.status,
                }));
            }
            for id in &catalog.temporarily_unavailable {
                models.push(serde_json::json!({
                    "id": id,
                    "provider": "managed_cloud",
                    "source": "gateway",
                    "user_tier": catalog.user_tier,
                    "status": "temporarily_unavailable",
                }));
            }
            match models::gateway_models::catalog_user_tier(&catalog) {
                Ok(tier) => models.extend(locked_managed_models(&catalog, &tier)),
                Err(unrecognised) => eprintln!("Warning: {unrecognised}"),
            }
        }
        Err(error) => eprintln!("Warning: AGI managed model discovery unavailable: {error}"),
    }

    for model in local_models::discovered_models(&probes) {
        models.push(serde_json::json!({
            "id": model.id,
            "provider": model.provider,
            "source": model.source,
            "base_url": model.base_url,
            "status": "installed"
        }));
    }
    serde_json::Value::Array(models)
}

fn run_hooks_command(action: Option<&HooksSubcommand>) -> Result<()> {
    // One implementation for `agi hooks` and the TUI's `/hooks`, so a hook
    // added from either lands in the same file under the same event name.
    let request = match action {
        None | Some(HooksSubcommand::List) => "list".to_string(),
        Some(HooksSubcommand::Add { event, command }) => format!("add {event} {command}"),
        Some(HooksSubcommand::Remove { event, index }) => format!("remove {event} {index}"),
    };
    println!("{}", hooks::apply_hooks_command(&request)?);
    Ok(())
}

fn held_to_managed_policy(
    requested: cli_options::EffectivePermissions,
) -> cli_options::EffectivePermissions {
    let pinned = permissions::managed_permission_mode();
    let held = requested.held_to(pinned);
    if held != requested {
        output::print_warn(&format!(
            "Your organization's policy holds tool approval at {}; the looser mode you asked for was not applied.",
            held.mode.name()
        ));
    }
    held
}

/// Print what `agi update --install` will replace, ask, then install it.
async fn run_update_install(
    running: &str,
    release: &update_check::CliRelease,
    yes: bool,
) -> Result<()> {
    let executable = std::env::current_exe()
        .and_then(std::fs::canonicalize)
        .context("could not tell where this agi is installed")?;
    let mut plan = update_check::InstallPlan::new(running, release, &executable);
    if plan.has_work() {
        plan.target = plan
            .target
            .and_then(update_check::writable_install_directory);
    }
    for line in plan.render() {
        println!("{line}");
    }
    let (true, Ok(directory)) = (plan.has_work(), &plan.target) else {
        return Ok(());
    };
    if !yes {
        let confirmed = crate::output::confirm(
            format!(
                "Install agi {} into {}?",
                release.version,
                directory.display()
            ),
            false,
        );
        if !confirmed {
            println!("Nothing was installed.");
            return Ok(());
        }
    }
    update_check::install_release(release, directory).await?;
    println!(
        "Installed agi {}. Re-run `agi update` to confirm.",
        release.version
    );
    Ok(())
}

fn account_sign_out_message(signed_out: &str) -> String {
    format!("{signed_out} Saved provider API keys stay; `agi logout --all` removes them.")
}

/// The in-session `/logout`: the account only, as a bare `agi logout` does.
pub(crate) async fn sign_out_of_account_keeping_keys() -> Result<String> {
    let signed_out = crate::app_server::account::sign_out_of_account().await?;
    Ok(account_sign_out_message(&signed_out.message()))
}

fn mcp_switch_message(name: &str, enabled: bool, changed: bool) -> String {
    let shown = terminal_text::sanitize_terminal_text(name);
    match (enabled, changed) {
        (true, true) => {
            format!("Turned on MCP server '{shown}'. New sessions start it; `/mcp restart` starts it in a running one.")
        }
        (true, false) => format!("MCP server '{shown}' is already on."),
        (false, true) => {
            format!(
                "Turned off MCP server '{shown}'. A running session keeps it until `/mcp restart`."
            )
        }
        (false, false) => format!("MCP server '{shown}' is already off."),
    }
}

fn mcp_server_identity_line(name: &str, version: &str) -> String {
    format!(
        "{:<10} {} {}",
        "server",
        terminal_text::sanitize_single_line(name),
        terminal_text::sanitize_single_line(version)
    )
}

fn mcp_tool_line(name: &str, description: &str) -> String {
    format!(
        "  {}  {}",
        terminal_text::sanitize_single_line(name),
        terminal_text::sanitize_single_line(description.lines().next().unwrap_or_default())
    )
}

fn imported_mcp_server_row(server: &ecosystem::ImportedMcpServer) -> String {
    format!(
        "  {} ({}) [{}]",
        terminal_text::sanitize_single_line(&server.name),
        terminal_text::sanitize_single_line(&server.source),
        if server.url.is_some() {
            "HTTP/SSE"
        } else {
            "stdio"
        }
    )
}

fn importable_mcp_server_row(server: &ecosystem::ImportedMcpServer) -> String {
    format!(
        "  {}, {}",
        terminal_text::sanitize_single_line(&server.name),
        terminal_text::sanitize_single_line(
            server
                .command
                .as_deref()
                .or(server.url.as_deref())
                .unwrap_or("(unknown)")
        )
    )
}

fn plugin_list_row(
    config_name: &str,
    format_tag: &str,
    status: impl std::fmt::Display,
    signature_tag: &str,
    root: &std::path::Path,
) -> String {
    format!(
        "  {} {} [{}] [{}] {}",
        terminal_text::sanitize_single_line(config_name),
        format_tag,
        status,
        terminal_text::sanitize_single_line(signature_tag),
        terminal_text::sanitize_single_line(&root.display().to_string())
    )
}

fn marketplace_install_receipt(
    plugin: &str,
    installed_version: Option<&str>,
    marketplace: &str,
) -> String {
    format!(
        "Installed {} {} on your account from {}, as the web marketplace does; it is listed with your plugins on the web and desktop apps.",
        terminal_text::sanitize_single_line(plugin),
        installed_version
            .map(terminal_text::sanitize_single_line)
            .unwrap_or_default(),
        terminal_text::sanitize_single_line(marketplace)
    )
}

async fn run_mcp_registry_command(action: &McpSubcommand) -> Result<()> {
    use crate::mcp::registry::McpRegistry;

    let registry_file = McpRegistry::load()?;
    match action {
        McpSubcommand::Add {
            name,
            command,
            args,
            url,
            transport,
            env,
            headers,
            force,
        } => {
            let target = match (command, url) {
                (Some(command), None) => installs::McpServerTarget::Stdio {
                    command: command.clone(),
                    args: args.clone(),
                },
                (None, Some(url)) => installs::McpServerTarget::Remote {
                    url: url.clone(),
                    sse: matches!(transport, RemoteMcpTransport::Sse),
                },
                _ => anyhow::bail!(
                    "pass either --command <executable> for a stdio server or --url <url> for a remote one"
                ),
            };
            let split_pairs = |pairs: &[String], separator: char, usage: &str| {
                pairs
                    .iter()
                    .map(|pair| {
                        pair.split_once(separator)
                            .filter(|(key, _)| !key.trim().is_empty())
                            .map(|(key, value)| (key.trim().to_string(), value.trim().to_string()))
                            .with_context(|| format!("{usage}, got {pair}"))
                    })
                    .collect::<Result<Vec<_>>>()
            };
            let path = installs::add_mcp_server(&installs::McpServerSpec {
                name: name.clone(),
                target,
                env: split_pairs(env, '=', "--env takes KEY=VALUE")?,
                headers: split_pairs(headers, ':', "--header takes \"Name: value\"")?,
                overwrite: *force,
            })?;
            println!(
                "Registered MCP server '{}' in {}.",
                terminal_text::sanitize_terminal_text(name),
                path.display()
            );
            Ok(())
        }
        McpSubcommand::List => {
            let rows = registry_file.list();
            if rows.is_empty() {
                println!(
                    "No MCP servers registered in {}.",
                    McpRegistry::default_path()?.display()
                );
                return Ok(());
            }
            for row in rows {
                let config: Option<mcp::McpServerConfig> = registry_file
                    .entry(&row.name)
                    .cloned()
                    .map(serde_json::from_value)
                    .transpose()
                    .with_context(|| {
                        format!("registry entry for '{}' is not a server config", row.name)
                    })?;
                let refusal = config
                    .as_ref()
                    .filter(|_| row.enabled)
                    .and_then(|config| mcp::policy_refusal(&row.name, config));
                println!(
                    "{:<24} {:<8} {:<6} {}",
                    terminal_text::sanitize_single_line(&row.name),
                    match (&refusal, row.enabled) {
                        (Some(_), _) => "blocked",
                        (None, true) => "enabled",
                        (None, false) => "disabled",
                    },
                    terminal_text::sanitize_single_line(&row.kind),
                    terminal_text::sanitize_single_line(&row.target)
                );
                if let Some(reason) = refusal {
                    println!(
                        "{:<24} {}",
                        "",
                        terminal_text::sanitize_single_line(&reason)
                    );
                }
            }
            Ok(())
        }
        McpSubcommand::Get { name } => {
            // Reads the same `RegistryEntry` rows `list` prints, so the two
            // commands can never describe the same server differently.
            let Some(row) = registry_file
                .list()
                .into_iter()
                .find(|row| &row.name == name)
            else {
                anyhow::bail!(
                    "no MCP server named '{}' in {}. `agi mcp list` shows the registered names.",
                    terminal_text::sanitize_terminal_text(name),
                    McpRegistry::default_path()?.display()
                )
            };
            println!(
                "{:<10} {}",
                "name",
                terminal_text::sanitize_single_line(&row.name)
            );
            println!(
                "{:<10} {}",
                "status",
                if row.enabled { "enabled" } else { "disabled" }
            );
            println!(
                "{:<10} {}",
                "transport",
                terminal_text::sanitize_single_line(&row.kind)
            );
            println!(
                "{:<10} {}",
                "target",
                terminal_text::sanitize_single_line(&row.target)
            );
            println!("{:<10} {}", "file", McpRegistry::default_path()?.display());
            let prefix = crate::platform::policy::mcp_rule_target(name, None);
            for (target, decision) in crate::platform::policy::user_mcp_rules()?
                .into_iter()
                .filter(|(target, _)| {
                    target == &prefix || target.starts_with(&format!("{prefix}__"))
                })
            {
                let scope = target
                    .strip_prefix(&format!("{prefix}__"))
                    .map_or_else(|| "all tools".to_string(), str::to_string);
                println!(
                    "{:<10} {} {}",
                    "rule",
                    terminal_text::sanitize_single_line(&scope),
                    match decision {
                        crate::platform::policy::PolicyDecision::Allow => "runs without asking",
                        crate::platform::policy::PolicyDecision::Ask => "asks first",
                        crate::platform::policy::PolicyDecision::Deny => "blocked",
                    }
                );
            }
            if !row.enabled {
                println!("\nTurn it on with `agi mcp enable {name}` to see what it offers.");
                return Ok(());
            }
            let config: crate::mcp::McpServerConfig = registry_file
                .entry(name)
                .cloned()
                .map(serde_json::from_value)
                .transpose()
                .with_context(|| format!("registry entry for '{name}' is not a server config"))?
                .ok_or_else(|| anyhow::anyhow!("no MCP server named '{name}' in the registry"))?;
            let project = std::env::current_dir().ok();
            let connected = tokio::time::timeout(
                std::time::Duration::from_secs(20),
                crate::mcp::McpConnection::connect(name, &config, project.as_deref()),
            )
            .await;
            let mut connection = match connected {
                Ok(Ok(connection)) => connection,
                Ok(Err(error)) => {
                    println!(
                        "{:<10} could not connect: {}",
                        "connection",
                        terminal_text::sanitize_single_line(&format!("{error:#}"))
                    );
                    return Ok(());
                }
                Err(_) => {
                    println!("{:<10} did not answer within 20 seconds", "connection");
                    return Ok(());
                }
            };
            let negotiated = connection.negotiated().clone();
            if let Some(info) = negotiated.server_info.as_ref() {
                println!("{}", mcp_server_identity_line(&info.name, &info.version));
            }
            if let Some(instructions) = negotiated
                .instructions
                .as_deref()
                .map(str::trim)
                .filter(|text| !text.is_empty())
            {
                println!(
                    "{:<10} {}",
                    "about",
                    terminal_text::sanitize_single_line(
                        instructions.lines().next().unwrap_or(instructions)
                    )
                );
            }
            match connection.list_tools().await {
                Ok(tools) if tools.is_empty() => println!("\nIt offers no tools."),
                Ok(tools) => {
                    println!("\nTools ({}):", tools.len());
                    for tool in tools {
                        println!("{}", mcp_tool_line(&tool.original_name, &tool.description));
                    }
                }
                Err(error) => println!(
                    "\nIts tools could not be listed: {}",
                    terminal_text::sanitize_single_line(&format!("{error:#}"))
                ),
            }
            let _ = connection.shutdown().await;
            Ok(())
        }
        McpSubcommand::Enable { name } | McpSubcommand::Disable { name } => {
            let enabled = matches!(action, McpSubcommand::Enable { .. });
            let changed = crate::mcp::registry::set_server_enabled(name, enabled)?;
            println!("{}", mcp_switch_message(name, enabled, changed));
            Ok(())
        }
        McpSubcommand::Allow { server, tool }
        | McpSubcommand::Ask { server, tool }
        | McpSubcommand::Block { server, tool }
        | McpSubcommand::Unset { server, tool } => {
            use crate::platform::policy::PolicyDecision;
            let decision = match action {
                McpSubcommand::Allow { .. } => Some(PolicyDecision::Allow),
                McpSubcommand::Ask { .. } => Some(PolicyDecision::Ask),
                McpSubcommand::Block { .. } => Some(PolicyDecision::Deny),
                _ => None,
            };
            let path =
                crate::platform::policy::set_user_mcp_rule(server, tool.as_deref(), decision)?;
            let subject = match tool {
                Some(tool) => format!(
                    "'{}' from '{}'",
                    terminal_text::sanitize_terminal_text(tool),
                    terminal_text::sanitize_terminal_text(server)
                ),
                None => format!(
                    "every tool from '{}'",
                    terminal_text::sanitize_terminal_text(server)
                ),
            };
            println!(
                "{} ({})",
                match decision {
                    Some(PolicyDecision::Allow) => format!("{subject} now runs without asking"),
                    Some(PolicyDecision::Ask) => format!("{subject} now asks before it runs"),
                    Some(PolicyDecision::Deny) => format!("{subject} is now blocked"),
                    None => format!("Your setting for {subject} is removed"),
                },
                path.display()
            );
            println!(
                "A workspace administrator's managed rules still come first, and a project's policy.toml applies once you trust the project."
            );
            Ok(())
        }
        McpSubcommand::Login { name } => {
            let (config, _) = find_sign_in_target(name, &registry_file)?;
            crate::mcp::login_to_remote_server(name, &config).await?;
            println!(
                "Authorized MCP server '{}'. The token is stored in the OS credential store.",
                terminal_text::sanitize_terminal_text(name)
            );
            Ok(())
        }
        McpSubcommand::Logout { name } => {
            let (config, url) = find_sign_in_target(name, &registry_file)?;
            let outcome = crate::mcp::logout_from_remote_server(&url, Some(&config)).await?;
            let shown = terminal_text::sanitize_terminal_text(name);
            match outcome.revocation {
                None => println!("No OAuth token was stored for '{shown}'."),
                Some(crate::mcp::McpRevocation::Revoked) => println!(
                    "Revoked the OAuth grant for '{shown}' at its provider and removed the stored token."
                ),
                Some(crate::mcp::McpRevocation::NotOffered) => println!(
                    "Removed the stored OAuth token for '{shown}'. Its provider offers no revocation endpoint, so remove the app's access in the provider's own settings to end the grant there too."
                ),
                Some(crate::mcp::McpRevocation::Failed(reason)) => println!(
                    "Removed the stored OAuth token for '{shown}', but the provider did not confirm revocation ({}). Remove the app's access in the provider's own settings to end the grant there too.",
                    terminal_text::sanitize_single_line(&reason)
                ),
            }
            Ok(())
        }
        McpSubcommand::Remove { name } => {
            let removed = installs::remove_mcp_server(name)?;
            println!(
                "Removed MCP server '{}'. Re-add it with: agi mcp add {} {} {}",
                terminal_text::sanitize_terminal_text(name),
                terminal_text::sanitize_terminal_text(name),
                if removed.kind == "stdio" {
                    "--command"
                } else {
                    "--url"
                },
                terminal_text::sanitize_single_line(&removed.target)
            );
            Ok(())
        }
    }
}

fn handle_approvals_command(action: &ApprovalsSubcommand) -> Result<()> {
    let mut store = permissions::PermissionStore::load()?;
    match action {
        ApprovalsSubcommand::List => {
            for tab in ["allow", "ask", "deny"] {
                println!("{}", store.display_tab(tab, &[], &[]));
            }
            Ok(())
        }
        ApprovalsSubcommand::Allow { rule } => {
            if let Some(message) = permissions::open_ended_allow_error(rule) {
                anyhow::bail!(message);
            }
            store.allow_always(rule);
            store.save()?;
            println!("Always allow: {}", rule.trim());
            Ok(())
        }
        ApprovalsSubcommand::Deny { rule } => {
            store.deny_always(rule);
            store.save()?;
            println!("Always deny: {}", rule.trim());
            Ok(())
        }
        ApprovalsSubcommand::Ask { rule } => {
            store.ask_always(rule);
            store.save()?;
            println!("Always ask: {}", rule.trim());
            Ok(())
        }
        ApprovalsSubcommand::Session { rule } => {
            store.allow_session_for_process(rule);
            println!("Allow for this process: {}", rule.trim());
            Ok(())
        }
        ApprovalsSubcommand::Remove { scope, rule } => {
            let removed = match scope.as_str() {
                "allow" => store.remove_always_allow(rule),
                "ask" => store.remove_ask(rule),
                "deny" => store.remove_always_deny(rule),
                "session" => store.remove_session(rule),
                other => {
                    anyhow::bail!(
                        "unknown approval scope '{}'; use allow, ask, deny, or session",
                        other
                    )
                }
            };
            if removed {
                if scope != "session" {
                    store.save()?;
                }
                println!("Removed {} rule: {}", scope, rule.trim());
            } else {
                println!("No {} rule matched: {}", scope, rule.trim());
            }
            Ok(())
        }
        ApprovalsSubcommand::Export => {
            println!("{}", serde_json::to_string_pretty(&store)?);
            Ok(())
        }
        ApprovalsSubcommand::Import { file, replace } => {
            let contents = std::fs::read_to_string(file)
                .with_context(|| format!("Failed to read approval import file '{}'", file))?;
            let imported: permissions::PermissionStore = serde_json::from_str(&contents)
                .with_context(|| format!("Failed to parse approval import JSON '{}'", file))?;
            if *replace {
                store.always_allow = imported.always_allow;
                store.always_deny = imported.always_deny;
                store.ask_list = imported.ask_list;
                store.workspace_rules = imported.workspace_rules;
            } else {
                store.always_allow.extend(imported.always_allow);
                store.always_deny.extend(imported.always_deny);
                for rule in imported.ask_list {
                    if !store.ask_list.contains(&rule) {
                        store.ask_list.push(rule);
                    }
                }
                for rule in imported.workspace_rules {
                    if !store.workspace_rules.contains(&rule) {
                        store.workspace_rules.push(rule);
                    }
                }
            }
            store.save()?;
            println!(
                "Imported approval rules ({} allow, {} deny, {} ask, {} workspace).",
                store.always_allow.len(),
                store.always_deny.len(),
                store.ask_list.len(),
                store.workspace_rules.len()
            );
            Ok(())
        }
        ApprovalsSubcommand::Reset => {
            store.reset();
            store.save()?;
            println!("Approval rules reset.");
            Ok(())
        }
        ApprovalsSubcommand::History { limit } => {
            let entries = approval_audit::recent_approvals(*limit)?;
            if entries.is_empty() {
                println!("No approval decisions recorded yet.");
            }
            for entry in entries {
                let decision = match entry.decision {
                    approval_audit::ApprovalDecision::Approved => "approved",
                    approval_audit::ApprovalDecision::Denied => "denied",
                    approval_audit::ApprovalDecision::BlockedByRule => "blocked by rule",
                };
                let decided_by = entry
                    .decided_by
                    .filter(|_| entry.decision != approval_audit::ApprovalDecision::BlockedByRule)
                    .map(|by| format!(" {}", by.words()))
                    .unwrap_or_default();
                let reason = entry
                    .reason
                    .map(|reason| format!(" ({reason})"))
                    .unwrap_or_default();
                println!(
                    "{}",
                    terminal_text::sanitize_single_line(&format!(
                        "{}  {decision}{decided_by}{reason}  {}  {}",
                        entry.timestamp, entry.tool_name, entry.target
                    ))
                );
            }
            Ok(())
        }
        ApprovalsSubcommand::Mode { mode } => {
            let pinned = permissions::managed_permission_mode();
            match mode {
                None => {
                    let saved = config::CliConfig::load()?
                        .default
                        .permission_mode
                        .as_deref()
                        .and_then(cli_options::persisted_permission_mode)
                        .unwrap_or_default();
                    println!("New sessions start in {}.", saved.within(pinned).name());
                }
                Some(cli_options::PermissionMode::BypassPermissions) => anyhow::bail!(
                    "bypassPermissions is never saved as a default; pass --permission-mode bypassPermissions for one run"
                ),
                Some(mode) if mode.within(pinned) != *mode => anyhow::bail!(
                    "your organization's policy holds tool approval at {}, so {} cannot be the default",
                    mode.within(pinned).name(),
                    mode.name()
                ),
                Some(mode) => {
                    onboarding::update_config_permission_mode(*mode)?;
                    println!("New sessions start in {}.", mode.name());
                }
            }
            if let Some(pinned) = pinned {
                println!(
                    "Your organization's policy holds tool approval at {}.",
                    pinned.name()
                );
            }
            Ok(())
        }
    }
}

// ---------------------------------------------------------------------------
// Session subcommand handler, replay / branch points
// ---------------------------------------------------------------------------

fn kept_session_copy_lines(copies: &[std::path::PathBuf]) -> Vec<String> {
    copies
        .iter()
        .map(|copy| {
            format!(
                "kept copy, open it with: agi --resume {}",
                terminal_text::sanitize_terminal_text(&sandbox::shell_quote(
                    &copy.to_string_lossy()
                ))
            )
        })
        .collect()
}

async fn handle_session_action(action: SessionAction) -> Result<()> {
    match action {
        SessionAction::List { limit, archived } => {
            let mut summaries = if archived {
                runtime::session_control::ManagedSessionStore::user_config()?
                    .list()?
                    .into_iter()
                    .filter(|summary| summary.archived_at.is_some())
                    .collect()
            } else {
                runtime::session_control::list_active_managed_sessions()?
            };
            summaries.sort_by_key(|summary| {
                (
                    summary.pinned != Some(true),
                    std::cmp::Reverse(summary.created_at),
                )
            });
            summaries.truncate(limit);
            if summaries.is_empty() {
                println!(
                    "{}",
                    if archived {
                        "No archived sessions. `agi session archive <id>` archives one."
                    } else {
                        "No sessions found."
                    }
                );
                return Ok(());
            }
            println!(
                "{}",
                ts::accent_header(if archived {
                    "Archived sessions (agi session unarchive <id> restores one):"
                } else {
                    "Recent sessions:"
                })
            );
            for s in summaries {
                let pin = output::session_pin_label(s.pinned.unwrap_or_default());
                let title = s
                    .title
                    .as_deref()
                    .filter(|title| !title.trim().is_empty())
                    .map(|title| format!("  {}", terminal_text::sanitize_single_line(title)))
                    .unwrap_or_default();
                println!(
                    "  {pin}{}  {:>9}  {}{title}",
                    s.session_id.dimmed(),
                    output::format_message_count(s.message_count as i64),
                    s.created_at.format("%Y-%m-%d %H:%M:%S"),
                );
                for line in
                    kept_session_copy_lines(&runtime::session_control::kept_copies_of(&s.path))
                {
                    println!("    {line}");
                }
            }
            Ok(())
        }
        SessionAction::Pin { session_id } => set_session_pin_from_cli(session_id, true),
        SessionAction::Unpin { session_id } => set_session_pin_from_cli(session_id, false),
        SessionAction::Show { session_id } => {
            // Inspection remains available for legacy/unknown sessions even
            // though executing them is fail-closed.
            let (messages, kept_copies) =
                match runtime::session_control::resolve_managed_session_reference(&session_id) {
                    Ok(resolved) => {
                        let kept_copies = kept_session_copy_lines(
                            &runtime::session_control::kept_copies_of(&resolved.path),
                        );
                        (
                            runtime::session::ManagedSession::load_from_path(resolved.path)?
                                .messages,
                            kept_copies,
                        )
                    }
                    Err(managed_error) => (
                        load_legacy_session_messages(&session_id).map_err(|legacy_error| {
                            managed_error.context(format!(
                                "Legacy JSON conversation fallback also failed: {legacy_error:#}"
                            ))
                        })?,
                        Vec::new(),
                    ),
                };
            println!(
                "{}: {} messages",
                ts::accent_header(session_id),
                messages.len()
            );
            for line in kept_copies {
                println!("  {line}");
            }
            for (i, msg) in messages.iter().enumerate() {
                let preview: String = agent::shown_text(msg).chars().take(120).collect();
                println!(
                    "  [{:>3}] {:<10}  {}",
                    i,
                    msg.role,
                    terminal_text::sanitize_single_line(&preview)
                );
            }
            Ok(())
        }
        SessionAction::Fork {
            session_id,
            at_turn,
            as_name,
            force,
        } => {
            let source_resolved =
                runtime::session_control::resolve_managed_session_reference(&session_id)?;
            let source = runtime::session::ManagedSession::load_from_path(&source_resolved.path)?;
            source.require_model()?;
            source.require_routing_authority()?;
            if let Some(turn) = at_turn {
                let prompts = source
                    .messages
                    .iter()
                    .filter(|m| agent::is_prompt(m))
                    .count();
                if turn >= prompts {
                    usage_error(match prompts {
                        0 => format!("session '{session_id}' has no turns to fork at"),
                        1 => format!("session '{session_id}' has one turn, so --at-turn can only be 0"),
                        _ => format!(
                            "session '{session_id}' has {prompts} turns, so --at-turn goes from 0 to {}",
                            prompts - 1
                        ),
                    });
                }
            }
            let messages = fork_transcript(source.messages.clone(), at_turn);
            // Derive a safe session ID from --as (slugify) or auto-generate.
            let new_id = if let Some(ref name) = as_name {
                // Slugify: lowercase, replace non-alphanumeric with '-', collapse runs.
                let raw: String = name
                    .chars()
                    .map(|c| {
                        if c.is_alphanumeric() {
                            c.to_ascii_lowercase()
                        } else {
                            '-'
                        }
                    })
                    .collect();
                let slug = raw
                    .split('-')
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>()
                    .join("-");
                if slug.is_empty() {
                    format!("{}-fork", session_id)
                } else {
                    slug
                }
            } else {
                format!("{}-fork", session_id)
            };
            // Refuse to silently clobber an existing session with the same target
            // id/name unless the user explicitly opts in with --force.
            if !force && runtime::session_control::managed_session_exists(&new_id)? {
                anyhow::bail!(
                    "session '{new_id}' already exists, use --force to overwrite it or choose a different --as name",
                );
            }
            // Preserve ancestry and routing authority instead of recreating a
            // provider-less session from message bytes.
            let mut forked = runtime::session::ManagedSession::forked_from(
                &source,
                new_id.clone(),
                chrono::Utc::now(),
                Some(source_resolved.path),
            );
            forked.messages = messages.clone();
            forked.reconcile_transcript(&messages);
            let store = runtime::session_control::ManagedSessionStore::user_config()?;
            store.save_fork(&forked)?;
            let saved_id = forked.session_id;
            println!(
                "{} Forked '{}' → '{}' ({} messages{}).",
                ts::success_header("fork:"),
                session_id,
                saved_id,
                messages.len(),
                at_turn
                    .map(|t| format!(", at turn {t}"))
                    .unwrap_or_default(),
            );
            println!(
                "  Resume with: {}",
                ts::accent_header(format!("agi --resume {saved_id}"))
            );
            Ok(())
        }
        SessionAction::Archive { session_id } => {
            runtime::session_control::archive_managed_session(&session_id)
                .with_context(|| format!("failed to archive session '{session_id}'"))?;
            println!(
                "{} Archived '{}'. Unarchive with: {}",
                ts::success_header("archive:"),
                session_id,
                ts::accent_header(format!("agi session unarchive {session_id}"))
            );
            Ok(())
        }
        SessionAction::Unarchive { session_id } => {
            runtime::session_control::unarchive_managed_session(&session_id)
                .with_context(|| format!("failed to unarchive session '{session_id}'"))?;
            println!(
                "{} Unarchived '{}'.",
                ts::success_header("unarchive:"),
                session_id
            );
            Ok(())
        }
        SessionAction::Delete { session_id, force } => {
            // Resolve first so a bad id fails before we prompt or delete.
            runtime::session_control::resolve_managed_session_reference(&session_id)
                .with_context(|| format!("session '{session_id}' was not found"))?;

            let interactive = interactive::can_prompt();
            match resolve_destructive_decision(force, interactive) {
                DestructiveDecision::Refuse => {
                    anyhow::bail!(
                        "refusing to delete session '{session_id}' without confirmation. \
                         Re-run with --force (alias --yes) to delete non-interactively."
                    );
                }
                DestructiveDecision::Prompt => {
                    let confirmed = crate::output::confirm(
                        format!(
                            "Permanently delete session '{session_id}'? This cannot be undone."
                        ),
                        false,
                    );
                    if !confirmed {
                        println!("Aborted. Session '{session_id}' was not deleted.");
                        return Ok(());
                    }
                }
                DestructiveDecision::Proceed => {}
            }

            runtime::session_control::delete_managed_session(&session_id)
                .with_context(|| format!("failed to delete session '{session_id}'"))?;
            println!(
                "{} Deleted '{}'.",
                ts::success_header("delete:"),
                session_id
            );
            Ok(())
        }
    }
}

fn set_session_pin_from_cli(session_id: String, pinned: bool) -> Result<()> {
    use runtime::session_control::{ManagedSessionReference, ManagedSessionStore};

    let store = ManagedSessionStore::user_config()?;
    let session = store.resolve(ManagedSessionReference::SessionId(session_id))?;
    store.set_pinned(&session, pinned)?;
    let action = if pinned { "Pinned" } else { "Unpinned" };
    println!("{action} session {}.", session.summary.session_id);
    Ok(())
}

/// Classify a `agi plugin install <source>` argument as a git remote or a
/// local filesystem path.
///
/// A naive `.contains("git")` substring check misrouted any local directory
/// whose path merely contained the letters "git" (e.g. `my-git-plugin`, or
/// even `digit-plugin`) into `git clone`, which then failed with a
/// confusing "repository does not exist" error. An existing local path is
/// always treated as local regardless of its name; remaining sources are
/// only classified as git when they look like an actual git remote (a
/// scheme URL, scp-like `user@host:path` shorthand, or a `.git` suffix).
fn is_git_plugin_source(source: &str) -> bool {
    // `--upload-pack=...git` matches the heuristics below; never hand a
    // `-`-prefixed source to git as a remote.
    if source.starts_with('-') {
        return false;
    }
    // An existing local path wins over any name-based heuristic.
    if std::path::Path::new(source).exists() {
        return false;
    }
    if source.starts_with("http://")
        || source.starts_with("https://")
        || source.starts_with("git://")
        || source.starts_with("ssh://")
    {
        return true;
    }
    // scp-like SSH shorthand: user@host:path, but not an absolute local
    // path that happens to contain a colon-free '@' somewhere.
    if source.contains('@') && source.contains(':') && !source.starts_with('/') {
        return true;
    }
    source.ends_with(".git")
}

/// Move the process into the repository `--repo/-C` names. Config discovery,
/// the trust prompt and containment all read the cwd, so this runs before them.
fn resolve_repo_directory(repo: &str) -> Result<std::path::PathBuf> {
    let expanded = if repo == "~" {
        dirs::home_dir().ok_or_else(|| anyhow::anyhow!("--repo ~: no home directory"))?
    } else if let Some(rest) = repo.strip_prefix("~/") {
        dirs::home_dir()
            .ok_or_else(|| anyhow::anyhow!("--repo {repo}: no home directory"))?
            .join(rest)
    } else {
        std::path::PathBuf::from(repo)
    };

    let canonical = expanded
        .canonicalize()
        .map_err(|e| anyhow::anyhow!("--repo {repo}: {e}"))?;
    if !canonical.is_dir() {
        anyhow::bail!("--repo {repo}: not a directory");
    }
    Ok(canonical)
}

fn enter_repo_directory(repo: &str) -> Result<std::path::PathBuf> {
    let canonical = resolve_repo_directory(repo)?;
    std::env::set_current_dir(&canonical)
        .map_err(|e| anyhow::anyhow!("--repo {repo}: cannot enter directory: {e}"))?;
    Ok(canonical)
}

/// The parts of a loaded configuration the whole process shares: how commands
/// are contained, and the user-defined `[providers.<name>]` blocks (OpenRouter,
/// NVIDIA NIM, Groq, Together, Fireworks, etc.). Reserved provider names are
/// ignored, see `models::register_custom_providers`.
fn apply_launch_config(no_sandbox_requested: bool, config: &config::CliConfig) {
    let user_sandbox_mode = config::CliConfig::load()
        .ok()
        .and_then(|config| config.default.sandbox_mode);
    sandbox::set_sandbox_mode(sandbox::launch_mode(
        no_sandbox_requested,
        user_sandbox_mode.as_deref(),
        config.default.sandbox_mode.as_deref(),
    ));
    models::register_custom_providers(config);
}

/// Main async entry point, called from `main.rs`.
pub async fn run_main() -> Result<()> {
    let cli = parse_cli();
    // Stdio clients must be able to initialize and discover local models while the OS credential store is locked.
    let stdio_host = matches!(&cli.command, Some(Command::AppServer { listen, .. }) if listen == "stdio")
        || matches!(&cli.command, Some(Command::Acp));
    #[cfg(target_os = "macos")]
    let _keychain_ui = if stdio_host {
        // A headless child has no way to route a Keychain password dialog to its editor.
        // An item requiring approval must remain inaccessible until the user authorizes it.
        Some(
            security_framework::os::macos::keychain::SecKeychain::disable_user_interaction()
                .context("Could not open a noninteractive Keychain session")?,
        )
    } else {
        None
    };

    if let Some(Command::AppServer {
        account_only: true,
        listen,
        ..
    }) = &cli.command
    {
        anyhow::ensure!(
            listen == "stdio",
            "An account-only connection supports only stdio"
        );
        anyhow::ensure!(
            cli.repo.is_none() && cli.worktree.is_none(),
            "An account-only connection cannot open a repository or worktree"
        );
        let _ = init_tracing(cli.verbose, cli.debug.as_ref());
        config::CliConfig::load_without_project()?;
        let host = std::sync::Arc::new(app_server::CliAccountHost::new());
        let capabilities = host.capabilities();
        return app_server::run_developer_session_stdio(host, capabilities).await;
    }

    // Plain mode has to be in force before anything prints, including the
    // banner and any spinner a subcommand starts, so it is published here
    // rather than resolved per call site.
    let screen_reader = cli.screen_reader
        || output::screen_reader_requested_by_environment()
        || config::CliConfig::load()
            .ok()
            .and_then(|config| config.ui.screen_reader)
            .unwrap_or(false);
    output::set_plain_output(
        cli.plain || output::plain_output_requested_by_environment() || screen_reader,
    );
    if !voice_languages::set_default_language(&cli.voice_lang) {
        output::print_warn(&format!(
            "--voice-lang {} is not a supported language, so /voice and /dictate use {}.",
            cli.voice_lang,
            voice_languages::default_language()
        ));
    }

    let renewal = if !stdio_host && cloud::CloudClient::admit(account_privacy_mode()).is_ok() {
        crate::app_server::account::renew_managed_session_if_expiring().await
    } else {
        None
    };
    if let Some(reason) = renewal {
        output::print_info(&reason);
    }

    // Before anything reads the working directory.
    if let Some(repo) = cli.repo.as_deref() {
        enter_repo_directory(repo)?;
    }

    let interactive = cli.prompt.is_none()
        && matches!(
            cli.command,
            None | Some(Command::Resume { .. } | Command::Fork { .. })
        )
        && !cli.stdin;
    // `agi onboarding` asks the same setup questions as a first launch, so it
    // numbers its menus too.
    let asks_setup_questions = interactive || matches!(cli.command, Some(Command::Onboarding));
    output::set_screen_reader(screen_reader && asks_setup_questions);
    crate::platform::runtime::git::use_git_state_dir();
    let session_worktree = match cli.worktree.as_deref() {
        Some(requested) => Some(enter_session_worktree(requested).await?),
        None => None,
    };
    let outcome = run_cli(cli).await;
    terminals::stop_all();
    if let Some(worktree) = session_worktree.filter(|_| interactive) {
        settle_session_worktree(&worktree).await;
    }
    outcome
}

async fn enter_session_worktree(requested: &str) -> Result<runtime::worktree::SessionWorktree> {
    let start = std::env::current_dir()?;
    let worktree = runtime::worktree::open_session_worktree(&start, Some(requested))
        .await
        .map_err(|error| anyhow::anyhow!("--worktree: {error:#}"))?;
    std::env::set_current_dir(&worktree.path).map_err(|error| {
        anyhow::anyhow!(
            "--worktree: cannot enter {}: {error}",
            worktree.path.display()
        )
    })?;
    eprintln!(
        "{} {} on branch {}",
        if worktree.created {
            "Working in the new worktree"
        } else {
            "Working in the worktree"
        },
        worktree.path.display(),
        worktree.branch
    );
    Ok(worktree)
}

async fn settle_session_worktree(worktree: &runtime::worktree::SessionWorktree) {
    let path = worktree.path.display();
    match runtime::worktree::session_worktree_has_work(worktree).await {
        Ok(false) if worktree.generated => {
            match runtime::worktree::remove_session_worktree(worktree, false).await {
                Ok(()) => eprintln!("Removed the worktree {path}: nothing changed in it."),
                Err(error) => eprintln!("Kept the worktree {path}: {error:#}"),
            }
        }
        Ok(_) => eprintln!(
            "Kept the worktree {path} on branch {}. Return to it with: {}. Remove it with: git worktree remove {path}",
            worktree.branch,
            worktree_return_hint(&worktree.name)
        ),
        Err(error) => eprintln!(
            "Kept the worktree {path} because its state could not be checked: {error:#}"
        ),
    }
}

async fn run_cli(mut cli: Cli) -> Result<()> {
    anyhow::ensure!(
        !matches!(
            cli.command,
            Some(Command::AppServer {
                account_only: true,
                ..
            })
        ),
        "An account-only connection cannot enter workspace initialization"
    );
    // Install the single logging owner before anything else runs so `-v/--verbose`
    // and `--debug[=categories]` actually change what `tracing` emits. Without
    // this, every `tracing::{debug,info,warn}` call in the crate went nowhere and
    // the flags were inert (CLI-DEBUG-CONTROLS-INERT-01).
    let effective_log_filter = init_tracing(cli.verbose, cli.debug.as_ref());

    let no_sandbox_requested =
        cli.no_sandbox || std::env::var_os("AGIWORKFORCE_NO_SANDBOX").is_some();
    sandbox::set_sandbox_mode(sandbox::launch_mode(no_sandbox_requested, None, None));
    if let Ok(workspace) = sandbox::sandbox_workspace() {
        agiworkforce_worktree::register_workspace_root(workspace);
    }
    if cli.no_sandbox && sandbox::sandbox_settings().forced {
        eprintln!(
            "{} --no-sandbox is ignored: your organization requires the sandbox",
            terminal_style::warning("note:")
        );
    }
    let normalized_cli_options = cli_options::CliOptions::from_cli(&cli);
    // `--no-session-persistence` is a privacy opt-out, so it has to be in force
    // before ANY session is constructed, including inside the subcommand arms
    // below, which dispatch ahead of the per-run option resolution. Every
    // `AgentSession` reads this policy once at construction and refuses to
    // write managed-session state when it is off.
    let keep_history = config::CliConfig::load()
        .map(|config| config.default.keep_history != Some(false))
        .unwrap_or(true);
    cli_options::set_session_persistence_enabled(
        normalized_cli_options.session_persistence && keep_history,
    );

    for dir in &normalized_cli_options.additional_dirs {
        crate::path_security::register_additional_workspace_root(dir)
            .map_err(|e| anyhow::anyhow!("--add-dir {}: {}", dir, e))?;
    }

    // Before any sandboxed command can run here, so a git setting one writes
    // later is told apart from what the repository already had.
    if let Ok(cwd) = std::env::current_dir() {
        crate::platform::runtime::git::record_config_baseline_at_start(&cwd).await;
    }

    // --debug / --verbose: the tracing subscriber is already installed above with
    // the computed filter. Surface the effective filter so the banner reflects
    // what was actually applied (category-aware) instead of a fixed claim.
    if (cli.debug.is_some() || cli.verbose) && !cli.quiet {
        eprintln!("[debug] logging filter: {effective_log_filter}");
    }

    // --fork-session: noted for session loading (handled below)
    let _fork_session = cli.fork_session;

    // --- First-run: initialize home directory and run onboarding if needed ---
    // This must happen before loading merged configuration. Project config is
    // repository-controlled input and must not be read or applied until the
    // user accepts this directory's trust prompt.
    let mut trusted_during_first_run = false;
    if let Ok(home) = config::CliConfig::config_dir() {
        // Always ensure the directory structure exists (idempotent)
        if let Err(e) = init::init_home_dir(&home) {
            eprintln!("Warning: failed to initialize home directory: {}", e);
        }

        if opens_a_chat(&cli) && interactive::can_prompt() && !onboarding::is_setup_complete() {
            match onboarding::run_onboarding().await {
                Ok(completed) => match first_run_launch_decision(completed) {
                    FirstRunLaunchDecision::Continue => trusted_during_first_run = true,
                    FirstRunLaunchDecision::Exit => return Ok(()),
                },
                Err(e) => {
                    eprintln!("Warning: onboarding error: {}. Exiting.", e);
                    return Ok(());
                }
            }
        }
    }

    // Trust is project-scoped, not just a one-time install decision. Every
    // developer execution must either inherit the trust accepted moments ago,
    // prompt on a real terminal, or fail closed in headless use. This check
    // deliberately precedes project config, memory, hook, and tool discovery.
    if let Some(Command::AppServer {
        workspace_consent: Some(root),
        workspace_consent_at_ms: Some(consent_at),
        listen,
        ..
    }) = &cli.command
    {
        anyhow::ensure!(
            listen == "stdio",
            "Native workspace consent is supported only by a stdio app-server"
        );
        trust::grant_for_process(root, *consent_at)?;
    }
    let mut project_trusted = trusted_during_first_run;
    if matches!(cli.command, Some(Command::Acp)) {
        // An editor starts this in folders the user has not decided about, so
        // the decision is asked for in the editor, at the first prompt.
        project_trusted = onboarding::is_current_directory_trusted().unwrap_or(false);
        if !project_trusted {
            trust::open_restricted();
        }
    } else if invocation_requires_project_trust(&cli) {
        if !project_trusted {
            if interactive::can_prompt() {
                match onboarding::ensure_current_directory_trusted() {
                    Ok(true) => project_trusted = true,
                    Ok(false) => return Ok(()),
                    Err(error) => {
                        eprintln!("Warning: project trust check failed: {error}. Exiting.");
                        return Ok(());
                    }
                }
            } else if onboarding::is_current_directory_trusted()? {
                project_trusted = true;
            } else {
                return Err(anyhow::anyhow!(
                    "Current project is not trusted. Run `agi` interactively and accept the directory trust prompt, or run `agi init` as an explicit trust action before headless use."
                ));
            }
        }
    } else if onboarding::is_current_directory_trusted().unwrap_or(false) {
        project_trusted = true;
    }

    // A trusted project's own MCP file still names servers the user has not
    // approved; ask here, on the terminal, before any session can start one.
    if project_trusted
        && invocation_requires_project_trust(&cli)
        && !matches!(cli.command, Some(Command::Acp))
        && interactive::can_prompt()
    {
        if let Ok(cwd) = std::env::current_dir() {
            mcp::consent::review_project_servers(&cwd);
        }
    }

    // Commands outside a trusted project still get global config and explicit
    // environment overrides, but repository-controlled config remains unread.
    let loaded_config = if project_trusted {
        config::CliConfig::load_merged()
    } else {
        config::CliConfig::load_without_project()
    };
    let mut app_config = match loaded_config {
        Ok(config) => config,
        Err(error) if runs_without_a_valid_config(&cli) => {
            output::print_warn(&format!("{error:#}. Continuing with built-in defaults."));
            config::CliConfig::default()
        }
        Err(error) => return Err(error),
    };
    if app_config.default.keep_history == Some(false) {
        cli_options::set_session_persistence_enabled(false);
    }
    apply_launch_config(no_sandbox_requested, &app_config);

    // Validate configuration, warn but continue with defaults on failure
    if let Err(e) = app_config.validate() {
        eprintln!(
            "Warning: config validation failed: {}. Continuing with defaults.",
            e
        );
    }

    let crash_reports_env = std::env::var(crash_reports::CRASH_REPORTS_ENV).ok();
    if crash_reports::reporting_enabled(&app_config, crash_reports_env.as_deref()) {
        if let Ok(root) = config::CliConfig::config_dir() {
            let dir = crash_reports::report_dir(&root);
            crash_reports::install_panic_hook(dir.clone());
            tokio::spawn(crash_reports::upload_pending(dir));
        }
    }

    open_resume_subcommands_interactively(&mut cli).await?;

    // --- Subcommand dispatch ---
    if let Some(ref command) = cli.command {
        let sys_ctx = context::gather_system_context();
        return match command {
            Command::Exec {
                prompt,
                model,
                provider,
                full_auto,
                json,
                json_events: exec_json_events,
            } => {
                crate::tools::forbid_terminal_questions();
                let exec_stdin = read_piped_stdin(cli.stdin || prompt.as_str() == "-")?;
                let exec_files = launch_file_context(&cli)?;
                let exec_prompt = build_final_prompt(
                    Some(prompt.as_str()),
                    exec_stdin.as_deref(),
                    &exec_files.text,
                )
                .unwrap_or_default();
                require_words(&exec_prompt, exec_files.images.len());
                let exec_system_prompt = resolve_system_prompt(&cli)?;
                let effort_max_turns = apply_run_overrides(&cli, &mut app_config);
                // Honor an explicit model: exec-level --model first, then the
                // top-level --model, then config. Mirrors the provider fallback
                // below, without this, `agi --model X exec` silently dropped X
                // and ran the config-default model.
                let raw_model = models::resolve_exec_model(
                    model.as_deref(),
                    cli.model.as_deref(),
                    &app_config.default.model,
                );
                // `--provider ollama` with no model runs a model that provider
                // has installed, not the cloud default.
                let exec_model_named = [model.as_deref(), cli.model.as_deref()]
                    .into_iter()
                    .flatten()
                    .any(|value| !value.trim().is_empty());
                let raw_model = local_models::model_for_named_local_provider(
                    &app_config,
                    raw_model,
                    exec_model_named,
                    provider.as_deref().or(cli.provider.as_deref()),
                )
                .await?;
                let raw_model = if exec_model_named {
                    raw_model
                } else {
                    model_for_unconfigured_session(
                        &app_config,
                        raw_model,
                        provider.as_deref().or(cli.provider.as_deref()),
                    )
                    .await
                };
                let chain = routing::fallback::FallbackChain::parse(&raw_model)
                    .with_fallback(cli.fallback_model.as_deref());
                let m = chain
                    .head()
                    .map(|s| s.to_string())
                    .unwrap_or(raw_model.clone());
                // Honor an explicit provider: exec-level --provider first, then the
                // top-level --provider, then config. Without this, exec hardcoded
                // None and a local/BYOK model (e.g. `exec --provider ollama`)
                // silently fell back to the default provider (anthropic).
                crate::tier_cache::ensure_plan_models_cached().await;
                let exec_provider_override = models::plan_first_provider_override(
                    &app_config,
                    &models::AccountRoute::load(),
                    &m,
                    &app_config.default.model,
                    &app_config.default.provider,
                    provider.as_deref().or(cli.provider.as_deref()),
                );
                let mut session = agent::AgentSession::new_checked(
                    &m,
                    &sys_ctx,
                    exec_system_prompt.as_deref(),
                    exec_provider_override.as_deref(),
                )?;
                session.set_additional_context_dirs(
                    crate::path_security::registered_additional_workspace_roots(),
                )?;
                session.apply_ui_config(&app_config);
                apply_saved_effort(&mut session, &app_config);
                session.apply_tool_filters(
                    &normalized_cli_options.allowed_tools,
                    &normalized_cli_options.disallowed_tools,
                );
                if chain.primaries.len() > 1 {
                    session.fallback_chain = Some(chain);
                }
                #[cfg(debug_assertions)]
                {
                    session.demo_force_rate_limit = cli.demo;
                    session.demo_mode = cli.demo;
                }
                let exec_permissions =
                    held_to_managed_policy(normalized_cli_options.effective_permissions(
                        cli.mode,
                        cli.dangerously_skip_permissions || *full_auto,
                        cli.yes || *full_auto,
                        app_config.default.permission_mode.as_deref(),
                    ));
                session.permission_mode = exec_permissions.mode;
                session.skip_permissions = exec_permissions.skip_permissions;
                session.auto_approve_safe = exec_permissions.auto_approve_safe;
                session.auto_approve_plan = cli.auto_approve_plan;
                if matches!(exec_permissions.mode, cli_options::PermissionMode::Plan) {
                    session.plan_mode = true;
                }
                session.quiet = true;
                session.max_turns = cli.max_turns.or(effort_max_turns);
                session.max_budget_usd = cli.max_budget_usd;
                apply_named_agent(&mut session, cli.agent.as_deref());
                session.enable_managed_session_as(cli.session_id_override.as_deref())?;
                attach_mcp_manager_for_session(
                    &mut session,
                    &normalized_cli_options.mcp_config_load_options(),
                    false,
                    false,
                )
                .await?;
                if !exec_files.images.is_empty() {
                    session.pending_image_blocks = exec_files.images;
                }
                session.typed_prompt = typed_argument(prompt);
                let is_json = *json;
                if cli.json_events || *exec_json_events {
                    let session_id = session
                        .managed_session_id()
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| "exec".to_string());
                    return run_json_events_turn(
                        &mut session,
                        &app_config,
                        &exec_prompt,
                        session_id,
                    )
                    .await;
                }

                let turn = send_until_interrupted(
                    &mut session,
                    &app_config,
                    &exec_prompt,
                    Box::new(move |chunk| {
                        if !is_json {
                            output::print_assistant_chunk(chunk);
                        }
                    }),
                )
                .await;
                let result = match turn {
                    OneShotTurn::Finished(result) => result,
                    OneShotTurn::Interrupted(partial) => {
                        cancel_interrupted_turn(&mut session, &partial).await;
                        eprintln!();
                        eprintln!("Interrupted, turn cancelled before completion.");
                        exit_interrupted()
                    }
                };
                match result {
                    Ok(turn) => {
                        if *json {
                            println!(
                                "{}",
                                serde_json::to_string_pretty(&serde_json::json!({
                                    "response": turn.response, "input_tokens": turn.input_tokens,
                                    "output_tokens": turn.output_tokens,
                                    "sources": turn.sources.iter().map(|source| serde_json::json!({
                                        "url": source.url,
                                        "title": source.title,
                                        "snippet": source.snippet,
                                    })).collect::<Vec<_>>(),
                                    "incomplete": turn.incomplete.map(|cause| serde_json::json!({
                                        "kind": cause.kind(),
                                        "message": cause.summary(),
                                        "hint": cause.next_move(),
                                    })),
                                }))?
                            );
                        } else {
                            output::print_assistant_end();
                        }
                        Ok(())
                    }
                    Err(e) => {
                        if *json {
                            eprintln!(
                                "{}",
                                serde_json::to_string_pretty(&errors::result_error_json(&e))?
                            );
                        } else {
                            output::print_assistant_end();
                            eprintln!("{}", errors::terminal_text(&e));
                        }
                        exit_with_error(&e);
                    }
                }
            }
            Command::Background { action } => run_background_command(action),
            Command::Resume { .. } | Command::Fork { .. } => {
                unreachable!("resume and fork open the interactive session above")
            }
            Command::Session { action } => handle_session_action(action.clone()).await,
            Command::Review {
                base,
                commit,
                pull_request,
                post,
                prompt,
                model,
            } => {
                let opts = review::ReviewOptions {
                    uncommitted: base.is_none() && commit.is_none() && pull_request.is_none(),
                    base_branch: base.clone(),
                    commit: commit.clone(),
                    pull_request: pull_request.clone(),
                    post: *post,
                    instructions: prompt.clone(),
                    model: model.clone(),
                };
                review::run_review(&app_config, &sys_ctx, &opts).await?;
                Ok(())
            }
            Command::Apply { session_id, file } => {
                // Propagate a non-zero exit code whenever the underlying
                // `git apply` did not actually succeed, so scripts/CI can
                // detect a failed patch instead of always seeing exit 0.
                let result = if let Some(fp) = file {
                    let r = apply_patch::apply_from_file(std::path::Path::new(fp)).await?;
                    apply_patch::print_patch_result(&r);
                    Some(r)
                } else if let Some(sid) = session_id {
                    let r = apply_patch::apply_from_session(sid).await?;
                    apply_patch::print_patch_result(&r);
                    Some(r)
                } else {
                    let r = apply_patch::apply_latest_in_folder(&std::env::current_dir()?).await?;
                    apply_patch::print_patch_result(&r);
                    Some(r)
                };
                match result {
                    Some(r) if r.exit_code != 0 => {
                        anyhow::bail!("patch did not apply cleanly (exit code {})", r.exit_code)
                    }
                    _ => Ok(()),
                }
            }
            Command::Sandbox { full_auto, command } => {
                // argv must survive the sh -c round-trip; a plain join loses quoting.
                let cmd_str = sandbox::shell_join(command);
                let (cwd, notice) = sandbox::command_workspace()?;
                if let Some(notice) = notice {
                    eprintln!("{notice}");
                }
                let mgr = if *full_auto {
                    sandbox::SandboxManager::full_auto(cwd.clone())
                } else {
                    sandbox::SandboxManager::new(sandbox::SandboxPolicy::default(), cwd.clone())
                };
                eprintln!("Sandbox [{}]: {}", mgr.sandbox_type.name(), cmd_str);
                let out = sandbox::execute_sandboxed(&mgr, &cmd_str, Some(&cwd)).await?;
                io::Write::write_all(&mut io::stdout(), &out.stdout)?;
                io::Write::write_all(&mut io::stderr(), &out.stderr)?;
                std::process::exit(out.status.code().unwrap_or(1));
            }
            Command::Update {
                check,
                install,
                yes,
            } => {
                let release = update_check::fetch_latest_release().await?;
                let running = update_check::running_version();
                if *install {
                    return run_update_install(running, &release, *yes).await;
                }
                for line in update_check::render_verdict(running, &release, "agi update --install")
                {
                    println!("{line}");
                }
                if *check
                    && update_check::compare_versions(running, &release.version)
                        == update_check::UpdateVerdict::Available
                {
                    std::process::exit(1);
                }
                Ok(())
            }
            Command::Hooks { action } => run_hooks_command(action.as_ref()),
            Command::Triggers { action } => {
                let text = match action {
                    None | Some(TriggersSubcommand::List) => daemon::list_triggers()?,
                    Some(TriggersSubcommand::Add {
                        id,
                        prompt,
                        cron,
                        webhook,
                        watch,
                        glob,
                        model,
                        events,
                        conditions,
                    }) => {
                        let mut text = daemon::add_trigger(daemon::NewTrigger {
                            id: id.clone(),
                            prompt: prompt.clone(),
                            model: model.clone(),
                            cron: cron.clone(),
                            webhook: webhook.clone(),
                            watch: watch.clone(),
                            glob: glob.clone(),
                        })?;
                        if !events.is_empty() || !conditions.is_empty() {
                            daemon::set_trigger_filter(id, events, conditions, None, false)?;
                            text.push_str("\nApplied the --event and --when filter.");
                        }
                        text
                    }
                    Some(TriggersSubcommand::Remove { id }) => daemon::remove_trigger(id)?,
                    Some(TriggersSubcommand::Enable { id }) => {
                        daemon::set_trigger_enabled(id, true)?
                    }
                    Some(TriggersSubcommand::Disable { id }) => {
                        daemon::set_trigger_enabled(id, false)?
                    }
                    Some(TriggersSubcommand::Filter {
                        id,
                        events,
                        conditions,
                        quiet_for,
                        clear,
                    }) => daemon::set_trigger_filter(id, events, conditions, *quiet_for, *clear)?,
                };
                println!("{text}");
                Ok(())
            }
            Command::Mcp { action } => run_mcp_registry_command(action).await,
            Command::McpServer => app_server::run_mcp_server().await,
            Command::Completion { shell } => {
                generate_shell_completion(*shell, "agi", &mut io::stdout());
                Ok(())
            }
            Command::Licenses => {
                print!("{}", open_source_notices::OPEN_SOURCE_NOTICES);
                Ok(())
            }
            Command::Acp => {
                crate::tools::forbid_terminal_questions();
                let workspace_root = std::env::current_dir()?;
                let offers_bypass = cli.allow_dangerously_skip_permissions
                    || normalized_cli_options
                        .effective_permissions(
                            cli.mode,
                            cli.dangerously_skip_permissions,
                            cli.yes,
                            None,
                        )
                        .skip_permissions;
                let folder = workspace_root.clone();
                let open = move |config: config::CliConfig| {
                    app_server::CliDeveloperSessionHost::new(config, folder.clone())
                        .map(|host| host.with_bypass_permissions_available(offers_bypass))
                        .map_err(anyhow::Error::from)
                };
                let host = std::sync::Arc::new(open(app_config.clone())?);
                host.prepare().await;
                let folder = app_server::CliFolderTrust::new(
                    workspace_root,
                    Box::new(move || {
                        let config = config::CliConfig::load_merged()?;
                        apply_launch_config(no_sandbox_requested, &config);
                        open(config)
                    }),
                );
                app_server::run_acp_stdio(host, offers_bypass, folder).await
            }
            Command::RemoteControl => {
                let workspace_root = std::env::current_dir()?;
                let host = std::sync::Arc::new(
                    app_server::CliDeveloperSessionHost::new(
                        app_config.clone(),
                        workspace_root.clone(),
                    )?
                    .with_bypass_permissions_available(
                        cli.allow_dangerously_skip_permissions
                            || normalized_cli_options
                                .effective_permissions(
                                    cli.mode,
                                    cli.dangerously_skip_permissions,
                                    cli.yes,
                                    None,
                                )
                                .skip_permissions,
                    ),
                );
                remote_control::run(host, &workspace_root, app_config.account_privacy_mode()).await
            }
            Command::AppServer {
                account_only: _,
                workspace_consent: _,
                workspace_consent_at_ms: _,
                listen,
                allow_public_listen,
                allowed_origin,
                allow_query_token,
                no_memory,
            } => {
                crate::tools::forbid_terminal_questions();
                cli_options::set_memory_enabled(!no_memory);
                let workspace_root = std::env::current_dir()?;
                let host = std::sync::Arc::new(
                    app_server::CliDeveloperSessionHost::new(app_config.clone(), workspace_root)?
                        .with_bypass_permissions_available(
                            cli.allow_dangerously_skip_permissions
                                || normalized_cli_options
                                    .effective_permissions(
                                        cli.mode,
                                        cli.dangerously_skip_permissions,
                                        cli.yes,
                                        None,
                                    )
                                    .skip_permissions,
                        ),
                );
                host.prepare().await;
                let capabilities = host.capabilities();
                let _heartbeat =
                    device_registry::spawn_heartbeat_loop(app_config.account_privacy_mode());
                if listen == "stdio" {
                    return app_server::run_developer_session_stdio(host, capabilities).await;
                }

                // CLI app-server binds 8788 by default; Desktop occupies 8787.
                // Override at runtime via AGI_CLI_SERVER_ADDR env var.
                let cli_server_addr = std::env::var("AGI_CLI_SERVER_ADDR")
                    .unwrap_or_else(|_| "127.0.0.1:8788".to_string());
                let addr: std::net::SocketAddr = listen
                    .trim_start_matches("ws://")
                    .parse()
                    .unwrap_or_else(|_| {
                        cli_server_addr.parse().expect(
                            "AGI_CLI_SERVER_ADDR (or default 127.0.0.1:8788) must be a valid SocketAddr",
                        )
                    });
                let token = std::env::var("AGI_APP_SERVER_TOKEN")
                    .ok()
                    .map(|token| token.trim().to_string())
                    .filter(|token| !token.is_empty())
                    .ok_or_else(|| {
                        anyhow::anyhow!(
                            "WebSocket app-server requires AGI_APP_SERVER_TOKEN; auth tokens are never printed"
                        )
                    })?;
                let read_only_token = if *allow_query_token {
                    let read_only_token = std::env::var("AGI_APP_SERVER_READ_ONLY_TOKEN")
                        .ok()
                        .map(|token| token.trim().to_string())
                        .filter(|token| !token.is_empty())
                        .ok_or_else(|| {
                            anyhow::anyhow!(
                                "--allow-query-token requires AGI_APP_SERVER_READ_ONLY_TOKEN, a credential separate from AGI_APP_SERVER_TOKEN that only opens read-only connections"
                            )
                        })?;
                    Some(read_only_token)
                } else {
                    None
                };
                app_server::run_developer_session_websocket(
                    addr,
                    app_server::WebSocketSecurity {
                        auth_token: Some(token),
                        read_only_token,
                        allowed_origins: allowed_origin.clone(),
                        allow_public_listen: *allow_public_listen,
                    },
                    host,
                    capabilities,
                )
                .await
            }
            Command::Models { action } => {
                handle_models_command(action, &app_config, cli.output).await
            }
            Command::Plugin { action } => {
                let mut mgr = plugins::PluginsManager::new();
                match action {
                    PluginSubcommand::List => {
                        mgr.load_all(std::env::current_dir().ok().as_deref())?;
                        let signature_policy = plugins::PluginSignaturePolicy {
                            publishers:
                                features::plugins::signature::TrustedPublishers::configured()
                                    .unwrap_or_default(),
                            ..plugins::PluginSignaturePolicy::default()
                        };
                        for p in mgr.plugins() {
                            let signature_tag = match plugins::describe_plugin_signature(
                                &p.root,
                                &signature_policy,
                            ) {
                                Ok(state) => state.label(),
                                Err(error) => format!("signature invalid: {error}"),
                            };
                            let st = if p.enabled {
                                ts::success("enabled")
                            } else {
                                ts::danger("disabled")
                            };
                            // Sprint B6: surface manifest format origin so users can
                            // tell at a glance whether a plugin is using the AGI,
                            // Claude, Codex, or legacy schema.
                            let fmt_tag = match p.format {
                                Some(fmt) => format!("[{}]", fmt.short_tag()),
                                None => "[no-manifest]".to_string(),
                            };
                            println!(
                                "{}",
                                plugin_list_row(
                                    &p.config_name,
                                    &fmt_tag,
                                    st,
                                    &signature_tag,
                                    &p.root
                                )
                            );
                        }
                        Ok(())
                    }
                    PluginSubcommand::Info { name } => {
                        mgr.load_all(std::env::current_dir().ok().as_deref())?;
                        let plugin = mgr.find(name)?;
                        let signature_policy = plugins::PluginSignaturePolicy {
                            publishers:
                                features::plugins::signature::TrustedPublishers::configured()
                                    .unwrap_or_default(),
                            ..plugins::PluginSignaturePolicy::default()
                        };
                        println!("{}", plugins::describe_plugin(plugin, &signature_policy));
                        Ok(())
                    }
                    PluginSubcommand::Install {
                        source,
                        name,
                        integrity,
                        unsafe_no_integrity,
                        unsafe_allow_unsigned,
                        git_ref,
                    } => {
                        // AUDIT-FIX: H-16, supply-chain integrity is required.
                        let pintegrity =
                            plugin_integrity_claim(integrity.as_deref(), *unsafe_no_integrity)?;
                        let psignature =
                            plugins::PluginSignaturePolicy::configured(*unsafe_allow_unsigned)
                                .map_err(|error| anyhow::anyhow!("Refusing install: {error}"))?;
                        let outcome = installs::install_plugin(
                            source,
                            name.as_deref(),
                            pintegrity,
                            psignature,
                            git_ref.as_deref(),
                        )
                        .map_err(|error| anyhow::anyhow!("Refusing install: {error}"))?;
                        match outcome {
                            plugins::PluginInstallOutcome::Installed {
                                path,
                                format,
                                signature,
                            } => {
                                let fmt_tag = match format {
                                    Some(fmt) => format!(" ({} manifest)", fmt.short_tag()),
                                    None => String::new(),
                                };
                                println!(
                                    "Installed to {}{}, {}",
                                    path.display(),
                                    fmt_tag,
                                    terminal_text::sanitize_single_line(&signature.label())
                                );
                                if let Some((manifest, _)) = plugins::load_manifest_for(&path) {
                                    for (label, value) in plugins::plugin_contents(&manifest) {
                                        println!(
                                            "  {label:<10} {}",
                                            terminal_text::sanitize_single_line(&value)
                                        );
                                    }
                                }
                                let root = path
                                    .file_name()
                                    .and_then(|name| name.to_str())
                                    .unwrap_or_default()
                                    .to_string();
                                let settings = plugins::load_manifest_for(&path)
                                    .map(|(manifest, _)| manifest.user_config)
                                    .unwrap_or_default();
                                if !settings.is_empty() {
                                    use std::io::IsTerminal;
                                    if std::io::stdin().is_terminal()
                                        && std::io::stdout().is_terminal()
                                    {
                                        features::plugins::settings::prompt_all(&root, &settings)?;
                                    }
                                    println!(
                                        "{}",
                                        terminal_text::sanitize_terminal_text(
                                            &installs::describe_plugin_settings(
                                                &root, &root, &settings, false
                                            )
                                        )
                                    );
                                }
                                for notice in
                                    installs::install_dependencies(&root).await.notices(&root)
                                {
                                    println!("{}", terminal_text::sanitize_terminal_text(&notice));
                                }
                                Ok(())
                            }
                            plugins::PluginInstallOutcome::AlreadyInstalled { path } => {
                                println!("Already at {}", path.display());
                                Ok(())
                            }
                            plugins::PluginInstallOutcome::Failed { error } => {
                                // Non-zero exit on failure so scripts/CI can detect
                                // it, matching `agi marketplace install`'s behavior.
                                anyhow::bail!("Failed: {}", error)
                            }
                        }
                    }
                    PluginSubcommand::Login { name } => {
                        mgr.load_all(std::env::current_dir().ok().as_deref())?;
                        let plugin = mgr.find(name)?;
                        let shown = terminal_text::sanitize_terminal_text(name);
                        if !plugin.enabled {
                            anyhow::bail!(
                                "Plugin '{shown}' is turned off. Turn it on with `agi plugin enable {shown}` first."
                            );
                        }
                        let bundled: Vec<String> = plugin.mcp_servers.keys().cloned().collect();
                        let configs = mgr.mcp_configs();
                        let mut remote: Vec<(String, crate::mcp::McpServerConfig)> = bundled
                            .into_iter()
                            .filter_map(|server| {
                                let config = configs.get(&server)?.clone();
                                crate::mcp::is_remote_server(&config).then_some((server, config))
                            })
                            .collect();
                        remote.sort_by(|a, b| a.0.cmp(&b.0));
                        if remote.is_empty() {
                            println!(
                                "Plugin '{shown}' bundles no remote connections, so there is nothing to sign in to."
                            );
                            return Ok(());
                        }
                        let mut failed = 0usize;
                        for (server, config) in &remote {
                            let server_shown = terminal_text::sanitize_single_line(server);
                            match crate::mcp::login_to_remote_server(server, config).await {
                                Ok(()) => println!("Signed in to '{server_shown}'."),
                                Err(error) => {
                                    failed += 1;
                                    eprintln!(
                                        "Could not sign in to '{server_shown}': {}",
                                        terminal_text::sanitize_single_line(&format!("{error:#}"))
                                    );
                                }
                            }
                        }
                        if failed > 0 {
                            anyhow::bail!(
                                "{failed} of {} connections in plugin '{shown}' are not signed in. Run `agi plugin login {shown}` again to retry.",
                                remote.len()
                            );
                        }
                        println!(
                            "Every connection in plugin '{shown}' is signed in. The tokens are stored in the OS credential store."
                        );
                        Ok(())
                    }
                    PluginSubcommand::Configure {
                        name,
                        values,
                        unset,
                    } => {
                        use std::io::IsTerminal;
                        let interactive = values.is_empty()
                            && unset.is_empty()
                            && std::io::stdin().is_terminal()
                            && std::io::stdout().is_terminal();
                        if interactive {
                            let (plugin, storage_key, settings) = installs::plugin_settings(name)?;
                            if !settings.is_empty() {
                                features::plugins::settings::prompt_all(&storage_key, &settings)?;
                                println!(
                                    "{}",
                                    terminal_text::sanitize_terminal_text(
                                        &installs::describe_plugin_settings(
                                            &plugin,
                                            &storage_key,
                                            &settings,
                                            true,
                                        )
                                    )
                                );
                                return Ok(());
                            }
                        }
                        println!(
                            "{}",
                            terminal_text::sanitize_terminal_text(&installs::configure_plugin(
                                name, values, unset
                            )?)
                        );
                        Ok(())
                    }
                    PluginSubcommand::Enable { name } => {
                        println!("{}", installs::set_plugin_enabled(name, true)?);
                        Ok(())
                    }
                    PluginSubcommand::Disable { name } => {
                        println!("{}", installs::set_plugin_enabled(name, false)?);
                        Ok(())
                    }
                    PluginSubcommand::Update { name } => {
                        let updated = installs::update_plugin(name)?;
                        println!(
                            "{}",
                            terminal_text::sanitize_terminal_text(&installs::describe_update(
                                name, &updated
                            ))
                        );
                        Ok(())
                    }
                    PluginSubcommand::Remove { name } => {
                        let removed = installs::remove_plugin(name)?;
                        println!(
                            "Removed plugin '{}' from {}.",
                            terminal_text::sanitize_terminal_text(name),
                            removed.display()
                        );
                        Ok(())
                    }
                    PluginSubcommand::Digest { path } => {
                        let digest = plugins::plugin_content_sha256(path).with_context(|| {
                            format!("failed to read plugin folder {}", path.display())
                        })?;
                        println!("sha256:{digest}");
                        Ok(())
                    }
                    PluginSubcommand::Sign {
                        path,
                        publisher,
                        key_file,
                    } => {
                        use features::plugins::signature;
                        let seed = std::fs::read_to_string(key_file).with_context(|| {
                            format!("failed to read signing key {}", key_file.display())
                        })?;
                        let key = signature::signing_key_from_seed_base64(&seed)
                            .map_err(anyhow::Error::msg)?;
                        let written = signature::sign_plugin(path, publisher, &key)
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("Wrote {}", written.display());
                        println!(
                            "Publisher key for [plugins.trusted_publishers]: {}",
                            signature::public_key_base64(&key)
                        );
                        Ok(())
                    }
                }
            }
            Command::Features => {
                let f = tool_search::FeatureFlags::standard();
                println!(
                    "Feature Flags:\n  shell_tool: {}\n  code_mode: {}\n  tool_suggest: {}\n  web_search: {}\n  apply_patch: {}",
                    f.shell_tool, f.code_mode, f.tool_suggest, f.web_search, f.apply_patch_freeform
                );
                Ok(())
            }
            Command::Approvals { action } => handle_approvals_command(action),
            Command::Execpolicy => {
                let policy = features::exec::exec_policy::load_policy()?;
                let prefixes = policy.get_allowed_prefixes();
                if prefixes.is_empty() {
                    let rules_dir = config::CliConfig::config_dir()?.join("rules");
                    println!("No rules. Add .rules files to {}", rules_dir.display());
                } else {
                    println!("{} allowed command prefix(es):", prefixes.len());
                    for prefix in prefixes {
                        println!("  {}", prefix.join(" "));
                    }
                }
                Ok(())
            }

            // --- Ecosystem ---
            Command::Ecosystem { action } => match action {
                EcosystemSubcommand::Scan => {
                    let detected = ecosystem::scan();
                    println!("{}", ecosystem::format_table(&detected));
                    Ok(())
                }
                EcosystemSubcommand::Import => {
                    let detected = ecosystem::scan();
                    let servers = ecosystem::import_mcp_servers(&detected);
                    if servers.is_empty() {
                        println!("No MCP server configs found to import.");
                    } else {
                        let report = ecosystem::import_mcp_servers_to_global(&servers, false)?;
                        println!(
                            "Imported {} MCP server config(s) into {}:",
                            report.added.len(),
                            report.path.display()
                        );
                        for s in &servers {
                            println!("{}", imported_mcp_server_row(s));
                        }
                        if !report.skipped_existing.is_empty() {
                            println!(
                                "Skipped {} existing server config(s).",
                                report.skipped_existing.len()
                            );
                        }
                    }
                    let skills = ecosystem::discover_external_skills(&detected);
                    if !skills.is_empty() {
                        println!("\nDiscovered {} external skill file(s).", skills.len());
                    }
                    Ok(())
                }
                EcosystemSubcommand::Show => {
                    let detected = ecosystem::scan();
                    let ctx = ecosystem::build_context(&detected);
                    println!("{}", ecosystem::format_table(&detected));
                    if !ctx.available_instructions.is_empty() {
                        println!("\nAvailable instruction files:");
                        for i in &ctx.available_instructions {
                            println!(
                                "  {}, {} ({} bytes)",
                                i.tool,
                                i.path.display(),
                                i.size_bytes
                            );
                        }
                    }
                    let servers = ecosystem::import_mcp_servers(&detected);
                    if !servers.is_empty() {
                        println!("\nImportable MCP servers:");
                        for s in &servers {
                            println!("{}", importable_mcp_server_row(s));
                        }
                    }
                    Ok(())
                }
            },

            Command::Migrate { source, dry_run } => {
                let report = match source {
                    MigrationSource::Claude | MigrationSource::ClaudeCode => {
                        ecosystem::migrate_claude_code(*dry_run)?
                    }
                };
                print!("{}", ecosystem::format_claude_migration_report(&report));
                Ok(())
            }

            // --- History ---
            Command::History {
                action: Some(action),
                ..
            } => handle_history_command(action, cli.output).await,
            Command::History {
                action: None,
                limit,
                cloud,
                project,
            } => {
                if let Some(project) = project {
                    print_project_history(project, *limit).await?;
                    return Ok(());
                }
                if !cloud {
                    let conn = sessions::open_db()?;
                    let list = sessions::list_sessions(&conn, *limit)?;
                    if list.is_empty() {
                        println!("No sessions on this device.");
                    } else {
                        println!("On this device:");
                        println!(
                            "{}",
                            sessions::format_session_list_with_kept_copies(&conn, &list)
                        );
                        println!();
                    }
                }
                print_hosted_history(*limit).await;
                Ok(())
            }

            // --- Sync ---
            Command::Sync { action } => {
                let home = config::CliConfig::config_dir()?;
                match action {
                    SyncSubcommand::Status => {
                        let changes = sync::ConfigSync::status(&home)?;
                        if changes.is_empty() {
                            println!("No synced files found.");
                        } else {
                            println!("{:<35} Status", "File");
                            println!("{}", "-".repeat(50));
                            for (path, change) in &changes {
                                println!("{:<35} {}", path, change);
                            }
                        }
                        Ok(())
                    }
                    SyncSubcommand::Export => {
                        let bundle = sync::ConfigSync::export(&home)?;
                        let json = serde_json::to_string_pretty(&bundle)?;
                        println!("{}", json);
                        Ok(())
                    }
                    SyncSubcommand::Import { file } => {
                        let contents = std::fs::read_to_string(file)
                            .map_err(|e| anyhow::anyhow!("Failed to read {}: {}", file, e))?;
                        let bundle: sync::SyncBundle = serde_json::from_str(&contents)
                            .map_err(|e| anyhow::anyhow!("Failed to parse sync bundle: {}", e))?;
                        let report = sync::ConfigSync::import(&home, &bundle)?;
                        if !report.files_updated.is_empty() {
                            println!("Updated:");
                            for f in &report.files_updated {
                                println!("  {}", f);
                            }
                        }
                        if !report.files_skipped.is_empty() {
                            println!("Skipped (unchanged):");
                            for f in &report.files_skipped {
                                println!("  {}", f);
                            }
                        }
                        if !report.conflicts.is_empty() {
                            println!("Conflicts (local kept, imported version saved beside it):");
                            for f in &report.conflicts {
                                println!("  {f}  ->  {f}.imported");
                            }
                            println!(
                                "Compare the two, keep the one you want under the original name, and delete the .imported copy."
                            );
                        }
                        Ok(())
                    }
                }
            }

            // --- Login ---
            Command::Login { provider } => {
                auth::interactive_login_for_provider(provider.as_deref()).await?;
                Ok(())
            }

            // --- Logout ---
            Command::Logout {
                all,
                account_only,
                yes,
            } => {
                let signed_out = if *all && !*account_only {
                    if !confirm_destructive(
                        "Remove every saved provider API key, and any GitHub Copilot sign-in an earlier version saved, from this machine and sign out of your account? You will have to enter the keys again.",
                        *yes,
                    ) {
                        return Ok(());
                    }
                    crate::app_server::account::sign_out_of_every_provider().await?
                } else {
                    crate::app_server::account::sign_out_of_account().await?
                };
                println!("{}", signed_out.message());
                Ok(())
            }

            // --- Auth Status ---
            Command::Library {
                action,
                kind,
                search,
                limit,
                offset,
            } => {
                let client = cloud::CloudClient::connect(account_privacy_mode())
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                match action {
                    None => {
                        let page = cloud::library::list(
                            &client,
                            kind.as_deref(),
                            search.as_deref(),
                            *limit,
                            *offset,
                        )
                        .await
                        .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("{}", cloud::library::render(&page, *offset));
                    }
                    Some(LibrarySubcommand::Show { id }) => {
                        let preview = cloud::library::text(&client, id)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        match cloud::library::formatted_source(&preview) {
                            Some(source) if std::io::IsTerminal::is_terminal(&std::io::stdout()) => {
                                print!("{}", tui::markdown_renderer::render_markdown_ansi(&source));
                            }
                            _ => {
                                println!("{}", terminal_text::sanitize_terminal_text(&preview.text))
                            }
                        }
                        if preview.truncated {
                            println!(
                                "\n(The preview stops here; agi library download {id} saves the whole file.)"
                            );
                        }
                    }
                    Some(LibrarySubcommand::Download { id, out }) => {
                        let directory = match out {
                            Some(directory) => directory.clone(),
                            None => std::env::current_dir()?,
                        };
                        let saved = cloud::library::download(&client, id, &directory)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("Saved {}", saved.display());
                    }
                }
                Ok(())
            }
            Command::Shares { action } => {
                let client = cloud::CloudClient::connect(account_privacy_mode())
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                match action {
                    None => {
                        let links = cloud::shares::list(&client)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("{}", cloud::shares::render(&links));
                    }
                    Some(SharesSubcommand::Revoke { token, yes }) => {
                        if !confirm_destructive(
                            &format!(
                                "Revoke shared link {token}? Anyone who has it can no longer open the conversation. A new share gets a new link."
                            ),
                            *yes,
                        ) {
                            println!("Left the link on.");
                            return Ok(());
                        }
                        cloud::shares::revoke(&client, token)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("Revoked shared link {token}.");
                    }
                }
                Ok(())
            }
            Command::Connectors { action } => {
                if let Some(refusal) =
                    tier_cache::capability_refusal(tier_cache::CONNECTORS_CAPABILITY, "Connectors")
                {
                    anyhow::bail!(refusal);
                }
                let client = cloud::CloudClient::connect(account_privacy_mode())
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                match action {
                    None => {
                        let list = cloud::connectors::list(&client)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("{}", cloud::connectors::render_list(&list));
                    }
                    Some(ConnectorsSubcommand::Disconnect { connector, yes }) => {
                        if !confirm_destructive(
                            &format!(
                                "Disconnect {connector} from your account? Its saved sign-in and tool permissions are removed, and every surface loses it until you connect it again. What a Google connector sent to your chats is removed too and cannot be brought back."
                            ),
                            *yes,
                        ) {
                            println!("Left {connector} connected.");
                            return Ok(());
                        }
                        let receipt = cloud::connectors::disconnect(&client, connector)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("{}", receipt.message(connector));
                    }
                }
                Ok(())
            }
            Command::Council(args) => {
                let code = Box::pin(cloud::council::command::run(
                    args,
                    account_privacy_mode(),
                    cli.output,
                ))
                .await?;
                if code != 0 {
                    end_process_cleanly();
                    std::process::exit(code);
                }
                Ok(())
            }
            Command::ExportData { out } => {
                let client = cloud::CloudClient::connect(account_privacy_mode())
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                let archive = cloud::data_export::current(&client)
                    .await
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                match archive {
                    Some(archive) if archive.status == "ready" => {
                        let directory = match out {
                            Some(directory) => directory.clone(),
                            None => std::env::current_dir()?,
                        };
                        let saved = cloud::data_export::download(&client, &archive, &directory)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        for path in &saved {
                            println!("Saved {}", path.display());
                        }
                    }
                    Some(archive) if archive.status == "preparing" => println!(
                        "Your export requested at {} is still being prepared. Run `agi export-data` again later to download it.",
                        terminal_text::sanitize_single_line(&archive.requested_at)
                    ),
                    _ => {
                        let requested = cloud::data_export::request(&client)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        match requested {
                            Some(archive) if archive.status == "ready" => println!(
                                "Your export is ready. Run `agi export-data` again to download it."
                            ),
                            _ => println!(
                                "Your account export is being prepared. Run `agi export-data` again later to download it."
                            ),
                        }
                    }
                }
                Ok(())
            }
            Command::AuthStatus => {
                let statuses = auth::auth_status()?;
                if statuses.is_empty() {
                    println!("No authentication configured.");
                    println!("Run `agi login` to authenticate.");
                } else {
                    let rows: Vec<[&str; 5]> = statuses
                        .iter()
                        .map(|s| {
                            [
                                s.provider.as_str(),
                                s.auth_type.as_str(),
                                s.status.as_str(),
                                s.expires_in.as_deref().unwrap_or("-"),
                                s.last_used.as_deref().unwrap_or("never"),
                            ]
                        })
                        .collect();
                    let header = ["Provider", "Type", "Status", "Expires", "Last used"];
                    // Size each column to its longest value: fixed widths let
                    // "expires in 158h 46m" run into the next column.
                    let widths: Vec<usize> = (0..header.len())
                        .map(|column| {
                            rows.iter()
                                .map(|row| row[column].chars().count())
                                .chain([header[column].len()])
                                .max()
                                .unwrap_or(0)
                        })
                        .collect();
                    let line = |cells: &[&str; 5]| {
                        cells
                            .iter()
                            .zip(&widths)
                            .map(|(cell, width)| format!("{cell:<width$}"))
                            .collect::<Vec<_>>()
                            .join("  ")
                            .trim_end()
                            .to_string()
                    };
                    println!("{}", line(&header));
                    let rule = widths.iter().sum::<usize>() + 2 * (widths.len() - 1);
                    println!("{}", "-".repeat(rule));
                    for row in &rows {
                        println!("{}", line(row));
                    }
                }
                Ok(())
            }

            // --- Doctor ---
            Command::Doctor { json, export } => {
                if !*export {
                    return doctor::run_doctor(&app_config, *json);
                }
                let report = doctor::collect_doctor_report(&app_config);
                let exported =
                    diagnostics_bundle::export(&report, app_config.account_privacy_mode())
                        .await
                        .map_err(|error| anyhow::anyhow!("{error}"))?;
                let path = std::env::current_dir()?.join(&exported.filename);
                std::fs::write(&path, serde_json::to_string_pretty(&exported.diagnostics)?)?;
                println!(
                    "{}\nWrote {}. Read it before you attach it to a support request; it holds only what is listed above.",
                    terminal_text::sanitize_terminal_text(&exported.summary),
                    path.display()
                );
                Ok(())
            }

            // --- Marketplace ---
            Command::Marketplace { action } => {
                let home = config::CliConfig::config_dir()?;
                let mp = marketplace::Marketplace;
                match action {
                    MarketplaceSubcommand::Add {
                        repository_url,
                        git_ref,
                        name,
                    } => {
                        println!(
                            "{}",
                            add_marketplace(repository_url, git_ref.as_deref(), name.as_deref())
                                .await?
                        );
                        Ok(())
                    }
                    MarketplaceSubcommand::Sources => {
                        let client = cloud::CloudClient::connect(account_privacy_mode())
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        let sources = cloud::marketplaces::list(&client)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("{}", cloud::marketplaces::render(&sources));
                        Ok(())
                    }
                    MarketplaceSubcommand::Remove { id } => {
                        let client = cloud::CloudClient::connect(account_privacy_mode())
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        cloud::marketplaces::remove(&client, id)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("Removed that marketplace from your account.");
                        Ok(())
                    }
                    MarketplaceSubcommand::Recommend => {
                        if let Some(refusal) = tier_cache::capability_refusal(
                            tier_cache::MARKETPLACE_CAPABILITY,
                            "The plugin marketplace",
                        ) {
                            anyhow::bail!(refusal);
                        }
                        let client = cloud::CloudClient::connect(account_privacy_mode())
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!(
                            "{}",
                            cloud::marketplaces::recommend_catalogue(
                                &client,
                                &context::project_signals(
                                    &std::env::current_dir()?.to_string_lossy()
                                ),
                                &installed_plugin_names(),
                            )
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?
                        );
                        Ok(())
                    }
                    MarketplaceSubcommand::Browse { source } => {
                        if let Some(refusal) = tier_cache::capability_refusal(
                            tier_cache::MARKETPLACE_CAPABILITY,
                            "The plugin marketplace",
                        ) {
                            anyhow::bail!(refusal);
                        }
                        let client = cloud::CloudClient::connect(account_privacy_mode())
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        let sources = cloud::marketplaces::list(&client)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        let entries = cloud::marketplaces::entries(&client)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        let chosen: Vec<&cloud::marketplaces::MarketplaceSource> = sources
                            .iter()
                            .filter(|candidate| {
                                source.as_deref().is_none_or(|reference| {
                                    cloud::marketplaces::source_matches(candidate, reference)
                                })
                            })
                            .collect();
                        if chosen.is_empty() {
                            println!("{}", cloud::marketplaces::render(&sources));
                            if source.is_some() {
                                anyhow::bail!("No marketplace on your account matches that name.");
                            }
                            return Ok(());
                        }
                        let blocks: Vec<String> = chosen
                            .into_iter()
                            .map(|candidate| {
                                let own: Vec<cloud::marketplaces::MarketplaceEntry> = entries
                                    .iter()
                                    .filter(|entry| entry.source_id == candidate.id)
                                    .cloned()
                                    .collect();
                                cloud::marketplaces::render_entries(candidate, &own)
                            })
                            .collect();
                        println!("{}", blocks.join("\n\n"));
                        Ok(())
                    }
                    MarketplaceSubcommand::Show { reference } => {
                        let (_, source, entry) = marketplace_entry(reference).await?;
                        println!(
                            "{}",
                            cloud::marketplaces::render_entry_detail(&source, &entry)
                        );
                        Ok(())
                    }
                    MarketplaceSubcommand::Get { reference } => {
                        let (client, source, entry) = marketplace_entry(reference).await?;
                        let installation = cloud::marketplaces::install(&client, &entry.id)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!(
                            "{}",
                            marketplace_install_receipt(
                                &entry.name,
                                installation.installed_version.as_deref(),
                                &source.name
                            )
                        );
                        Ok(())
                    }
                    MarketplaceSubcommand::Search { query } => {
                        if let Some(refusal) = tier_cache::capability_refusal(
                            tier_cache::MARKETPLACE_CAPABILITY,
                            "The plugin marketplace",
                        ) {
                            anyhow::bail!(refusal);
                        }
                        let client = cloud::CloudClient::connect(account_privacy_mode())
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        let found = cloud::marketplaces::search_catalogue(&client, query)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("{found}");
                        Ok(())
                    }
                    MarketplaceSubcommand::Install {
                        source,
                        scope,
                        integrity,
                        unsafe_no_integrity,
                        unsafe_allow_unsigned,
                    } => {
                        let claim =
                            plugin_integrity_claim(integrity.as_deref(), *unsafe_no_integrity)?;
                        let policy =
                            plugins::PluginSignaturePolicy::configured(*unsafe_allow_unsigned)
                                .map_err(|error| anyhow::anyhow!("Refusing install: {error}"))?;
                        mp.install(source, &home, scope, &policy, &claim).await?;
                        Ok(())
                    }
                    MarketplaceSubcommand::Uninstall { name } => {
                        mp.uninstall(name, &home)?;
                        Ok(())
                    }
                    MarketplaceSubcommand::List => {
                        let registry = marketplace::Marketplace::list_installed(&home);
                        println!("{}", marketplace::format_installed(&registry));
                        Ok(())
                    }
                    MarketplaceSubcommand::Update {
                        unsafe_allow_unsigned,
                    } => {
                        let policy =
                            plugins::PluginSignaturePolicy::configured(*unsafe_allow_unsigned)
                                .map_err(|error| anyhow::anyhow!("Refusing update: {error}"))?;
                        mp.update_all(&home, &policy).await?;
                        Ok(())
                    }
                }
            }

            // --- Init ---
            Command::Init => {
                let home = config::CliConfig::config_dir()?;
                init::init_home_dir(&home)?;
                println!("{}", init::home_receipt(&home));

                let cwd = std::env::current_dir()?;
                let project_root = project_scope::resolve_project_scope(&cwd);
                trust::grant(&cwd)?;
                println!("Registered project: {}", project_root.display());
                Ok(())
            }

            // --- Usage ---
            Command::Usage => {
                let lines = usage_summary::account_lines(account_privacy_mode())
                    .await
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                println!("{}", lines.join("\n"));
                Ok(())
            }
            Command::Keys { action } => {
                let client = cloud::CloudClient::connect(account_privacy_mode())
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                match action
                    .as_ref()
                    .unwrap_or(&KeysSubcommand::List { json: false })
                {
                    KeysSubcommand::List { json } => {
                        let keys = cloud::api_keys::list(&client)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        render_structured(
                            serde_json::to_value(&keys)?,
                            cloud::api_keys::render(&keys),
                            *json,
                            cli.output,
                        )
                    }
                    KeysSubcommand::Revoke { key, yes } => {
                        let keys = cloud::api_keys::list(&client)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        let found =
                            cloud::api_keys::select(&keys, key).map_err(anyhow::Error::msg)?;
                        let described = cloud::api_keys::describe(found);
                        if !confirm_destructive(
                            &format!(
                                "Revoke API key {described}? Anything still using it stops working, and this cannot be undone."
                            ),
                            *yes,
                        ) {
                            println!("Left the key active.");
                            return Ok(());
                        }
                        cloud::api_keys::revoke(&client, &found.id)
                            .await
                            .map_err(|error| anyhow::anyhow!("{error}"))?;
                        println!("Revoked API key {described}.");
                        Ok(())
                    }
                    KeysSubcommand::Create => {
                        let url =
                            format!("{}/settings/account", client.base().trim_end_matches('/'));
                        let opened = oauth::open_external_url(
                            &url,
                            oauth::UserActionContext::user_initiated(),
                        );
                        println!(
                            "Creating an API key needs a fresh sign-in check, which happens in your account settings{}: {url}",
                            if opened { " (opened in your browser)" } else { "" }
                        );
                        Ok(())
                    }
                }
            }

            Command::Plans => {
                println!("{}", plans::plans_lines().join("\n"));
                Ok(())
            }

            Command::Invite { json } => {
                let invite = cloud::referrals::invite(account_privacy_mode())
                    .await
                    .map_err(|error| anyhow::anyhow!("{error}"))?;
                render_structured(
                    serde_json::to_value(&invite)?,
                    cloud::referrals::invite_text(&invite),
                    *json,
                    cli.output,
                )
            }

            // --- Schedules ---
            Command::Schedules { action } => handle_schedules_command(action, cli.output).await,
            Command::Projects { action } => handle_projects_command(action, cli.output).await,
            Command::Artifacts { action } => handle_artifacts_command(action, cli.output).await,
            Command::Memory { action } => handle_memory_command(action).await,
            Command::Devices { json } => handle_devices_command(*json, cli.output).await,
            Command::Code { action } => handle_code_command(action, &app_config, cli.output).await,
            Command::Image {
                prompt,
                out,
                aspect,
                size,
                quality,
                transparent,
                count,
                model,
                again,
                retry,
                save_defaults,
                clear_defaults,
                last,
                list_models,
            } => {
                let command = cloud::image::ImageCommand {
                    prompt: prompt.clone(),
                    settings: cloud::image::ImageSettings {
                        model: model.clone(),
                        aspect_ratio: aspect.clone(),
                        size: size.clone(),
                        quality: quality.clone(),
                        transparent_background: *transparent,
                        count: *count,
                    },
                    out: out.as_deref().map(std::path::PathBuf::from),
                    again: *again,
                    retry: *retry,
                    save_defaults: *save_defaults,
                    clear_defaults: *clear_defaults,
                };
                handle_image_command(command, *last, *list_models).await
            }

            // --- Onboarding ---
            Command::Onboarding => {
                match onboarding::run_onboarding().await {
                    Ok(true) => {
                        println!("Onboarding complete.");
                    }
                    Ok(false) => {
                        println!("Onboarding skipped.");
                    }
                    Err(e) => {
                        eprintln!("Onboarding error: {}", e);
                    }
                }
                Ok(())
            }
        };
    }

    // --completions: generate shell completions and exit
    if let Some(shell) = cli.completions {
        generate_shell_completion(shell, "agi", &mut io::stdout());
        return Ok(());
    }

    // --config: show configuration and exit
    if cli.config {
        println!("{}", app_config.display());
        return Ok(());
    }

    // --list-models: show available models and exit
    if cli.list_models {
        if matches!(cli.output, Some(OutputFormat::Json)) {
            println!(
                "{}",
                serde_json::to_string_pretty(&models_json_with_discovery(&app_config).await)?
            );
        } else {
            println!(
                "{}",
                crate::provider::format_model_list_with_discovery(&app_config).await
            );
        }
        return Ok(());
    }

    // --search: search saved sessions by keyword with message context
    if let Some(ref query) = cli.search {
        let conn = crate::sessions::open_db()?;
        let results = crate::sessions::search_sessions(&conn, query)?;
        if matches!(cli.output, Some(OutputFormat::Json)) {
            let json_results: Vec<serde_json::Value> = results
                .iter()
                .map(|s| {
                    serde_json::json!({
                        "id": s.id,
                        "title": s.title,
                        "model": s.model,
                        "message_count": s.message_count,
                        "total_tokens": s.total_tokens,
                    })
                })
                .collect();
            println!("{}", serde_json::to_string_pretty(&json_results)?);
        } else if results.is_empty() {
            println!("No sessions matching \"{}\".", query);
        } else {
            println!(
                "{} session(s) matching \"{}\":\n",
                results.len().to_string().bold(),
                ts::accent(query)
            );
            for s in results.iter().take(crate::sessions::SEARCH_DISPLAY_LIMIT) {
                let title = s.display_title();
                let short_id = &s.id[..s.id.len().min(8)];
                println!(
                    "  {} {}  {}  {}",
                    short_id.dimmed(),
                    title.bold(),
                    output::format_message_count(s.message_count),
                    s.model.dimmed(),
                );
                // Show matching message snippets
                if let Ok(messages) = crate::sessions::load_session(&conn, &s.id) {
                    let query_lower = query.to_lowercase();
                    let mut shown = 0;
                    for msg in &messages {
                        let text = agent::shown_text(msg);
                        let text_lower = text.to_lowercase();
                        if text_lower.contains(&query_lower) {
                            // Find the match position and show surrounding context
                            if let Some(pos) = text_lower.find(&query_lower) {
                                // Clamp the context window to UTF-8 char boundaries so
                                // multibyte content cannot panic the slice below.
                                let mut start = pos.saturating_sub(40);
                                while start > 0 && !text.is_char_boundary(start) {
                                    start -= 1;
                                }
                                let mut end = (pos + query.len() + 40).min(text.len());
                                while end < text.len() && !text.is_char_boundary(end) {
                                    end += 1;
                                }
                                let snippet = &text[start..end];
                                let prefix = if start > 0 { "..." } else { "" };
                                let suffix = if end < text.len() { "..." } else { "" };
                                println!(
                                    "    {} {}{}{}",
                                    format!("[{}]", msg.role).dimmed(),
                                    prefix.dimmed(),
                                    snippet.replace('\n', " "),
                                    suffix.dimmed(),
                                );
                                shown += 1;
                                if shown >= 2 {
                                    break;
                                }
                            }
                        }
                    }
                }
                println!();
            }
            if let Some(notice) = crate::sessions::search_overflow_notice(results.len()) {
                println!("{}\n", notice.dimmed());
            }
            println!("{}", "Resume with: agi --resume <ID>".dimmed());
        }
        return Ok(());
    }

    // --stats: show session database statistics and exit
    if cli.stats {
        let conn = crate::sessions::open_db()?;
        let stats = crate::sessions::db_stats(&conn)?;
        if matches!(cli.output, Some(OutputFormat::Json)) {
            let json = serde_json::json!({
                "sessions": stats.session_count,
                "messages": stats.message_count,
                "tool_calls": stats.tool_call_count,
                "tokens": stats.total_tokens,
            });
            println!("{}", serde_json::to_string_pretty(&json)?);
        } else {
            println!("Sessions:   {}", stats.session_count);
            println!("Messages:   {}", stats.message_count);
            println!("Tool calls: {}", stats.tool_call_count);
            println!("Tokens:     {}", stats.total_tokens);
        }
        return Ok(());
    }

    // --daemon: run in daemon mode (cron + webhook + file-watcher triggers)
    if cli.daemon {
        return daemon::run_daemon(&app_config).await;
    }

    // --init: create AGENTS.md in current directory
    if cli.init {
        let agents_md = std::path::Path::new("AGENTS.md");
        if agents_md.exists() {
            eprintln!("AGENTS.md already exists in current directory.");
        } else {
            let template = "# Project Instructions\n\n\
                           ## Overview\n\n\
                           Describe your project here.\n\n\
                           ## Build Commands\n\n\
                           ```bash\n\
                           # Add your build commands here\n\
                           ```\n\n\
                           ## Architecture\n\n\
                           Describe your project structure.\n\n\
                           ## Development Rules\n\n\
                           - Add your coding conventions here\n";
            std::fs::write(agents_md, template)?;
            eprintln!("Created AGENTS.md in current directory.");
        }
        return Ok(());
    }

    // Detect piped stdin early (before --cost check, since cost+stdin should work)
    let is_piped = !io::stdin().is_terminal();
    let stdin_content = read_piped_stdin(cli.stdin || cli.prompt.as_deref() == Some("-"))?;

    // --cost with no prompt and no stdin: just show pricing info
    if cli.cost && cli.prompt.is_none() && stdin_content.is_none() {
        let model = cli.model.as_deref().unwrap_or(&app_config.default.model);
        println!("{}", output::format_model_pricing_report(model));
        return Ok(());
    }

    let effort_max_turns = apply_run_overrides(&cli, &mut app_config);

    // Resolve model.
    //
    // Priority (highest first):
    //   1. `--auto` explicitly opts into the managed-cloud policy router.
    //   2. Explicit `--model` CLI flag.
    //   3. `config.toml` default.model.
    //
    // Account-tier lookup must never silently turn an ordinary Local/BYOK CLI
    // launch into managed cloud. The managed boundary is entered only through
    // the explicit `--auto`/managed-provider path.
    let auto_route = if cli.auto {
        let jwt = tier_cache::load_jwt();
        if jwt.as_deref().is_none_or(|jwt| jwt.trim().is_empty()) && !cli.dump_system_prompt {
            let reason = match tier_cache::grant_deployment_mismatch() {
                Some((signed_in, using)) => auth::other_deployment_message(&signed_in, &using),
                None => "--auto lets AGI Cloud choose the model for each message, and you are \
                         not signed in. Sign in with `agi login`, or name a model with --model."
                    .to_string(),
            };
            output::print_error(&reason);
            std::process::exit(errors::ExitClass::NoPermission.code());
        }
        let tier_resolution = tokio::time::timeout(
            std::time::Duration::from_secs(3),
            tier_cache::resolve_user_tier(jwt.as_deref()),
        )
        .await
        .unwrap_or_default();
        if let Some(refusal) = tier_resolution.account_unavailable.clone() {
            // Auto routing is a managed route, and the account cannot use one:
            // stop with the notice rather than route a turn into the refusal.
            return Err(errors::CliError::account_unavailable(refusal).into());
        }
        if tier_resolution.needs_reauth && jwt.is_some() {
            eprintln!(
                "{}",
                colored::Colorize::yellow(
                    "AGI session expired, run `agi login` (or set AGIWORKFORCE_JWT) to use managed Auto routing."
                )
            );
        }
        // BYOK is not a server entitlement. The shared mapping fails it closed
        // to the Free policy until an account tier is proven; a plan key the
        // catalog does not name is refused instead.
        let tier = tier_cache::managed_routing_tier_of(tier_resolution)?;
        // AUTO-ROUTER-MIGRATION-01 (CLI clause): classify the launch prompt
        // through the canonical taxonomy instead of hardcoding Coding.
        // One-shot runs classify their real prompt text; interactive launches
        // have no text yet and land on simple_chat, AgentSession::send then
        // re-classifies and re-resolves every turn with continuity.
        let launch_text = match cli.prompt.as_deref() {
            Some("-") | None => stdin_content.as_deref().unwrap_or(""),
            Some(prompt) => prompt,
        };
        let launch_task = routing::classify::classify_turn_task(launch_text, false);
        let route = model_catalog::resolve_auto_model(
            "auto",
            launch_task,
            tier,
            agiworkforce_model_registry::TrustMode::ManagedCloud,
        )
        .map_err(anyhow::Error::msg)?;
        Some((route, tier.to_string(), launch_task))
    } else {
        None
    };

    let model: String = if let Some((route, _, _)) = &auto_route {
        route.provider_model_id.clone()
    } else if let Some(ref explicit_model) = cli.model {
        explicit_model.clone()
    } else {
        // `--provider ollama` with no model runs a model that provider has
        // installed, not the cloud default.
        let configured = local_models::model_for_named_local_provider(
            &app_config,
            app_config.default.model.clone(),
            false,
            cli.provider.as_deref(),
        )
        .await?;
        model_for_unconfigured_session(&app_config, configured, cli.provider.as_deref()).await
    };

    // Parse `-m model1,model2,...` fallback-chain syntax. Without this the
    // whole comma-joined string was passed through as a single literal model
    // id (for example, two comma-separated local catalog selections), so the fallback chain never
    // fired and lookups failed with a bogus "model not installed" error. The
    // `Exec` subcommand already parses this correctly (see `FallbackChain::parse`
    // above), mirror that here for the interactive/one-shot path so `-m`
    // behaves consistently across `agi exec` and plain `agi`.
    let model_fallback_chain = routing::fallback::FallbackChain::parse(&model)
        .with_fallback(cli.fallback_model.as_deref());
    let model: String = model_fallback_chain
        .head()
        .map(|s| s.to_string())
        .unwrap_or(model);
    // `--auto` selects a concrete upstream model locally, but execution must
    // remain inside the Managed Cloud trust boundary. Never let provider
    // inference turn that concrete model into a silent direct/BYOK request.
    let effective_provider_override = if cli.auto {
        Some("agiworkforce")
    } else {
        cli.provider.as_deref()
    };
    if let Some((route, _, _)) = &auto_route {
        eprintln!(
            "Auto: AGI picks the model for each message; starting with {}.",
            model_catalog::display_name(&route.provider_model_id)
        );
    }

    let file_context_result = launch_file_context(&cli)?;

    // Gather system context
    let sys_context = context::gather_system_context();

    // Build the final prompt from components (text files only; images attach as blocks)
    let final_prompt = build_final_prompt(
        cli.prompt.as_deref(),
        stdin_content.as_deref(),
        &file_context_result.text,
    );

    let effective_system_prompt = resolve_system_prompt(&cli)?;

    // --dump-system-prompt: assemble the system prompt the way AgentSession::new
    // would for this route, print it to stdout, and exit. No API call.
    if cli.dump_system_prompt {
        let privacy = agent::privacy_for_dump(
            &app_config,
            &models::AccountRoute::load(),
            &model,
            effective_provider_override,
        );
        let prompt = agent::assemble_system_prompt(
            &sys_context,
            effective_system_prompt.as_deref(),
            privacy,
        );
        println!("{}", prompt);
        return Ok(());
    }

    let oneshot_output_mode = resolve_oneshot_output_mode(cli.json, cli.raw, cli.print, cli.output);
    let resolved_permissions =
        held_to_managed_policy(normalized_cli_options.effective_permissions(
            cli.mode,
            cli.dangerously_skip_permissions,
            cli.yes,
            app_config.default.permission_mode.as_deref(),
        ));
    let effective_skip_permissions = resolved_permissions.skip_permissions;
    let effective_auto_approve_safe = resolved_permissions.auto_approve_safe;
    let launch_permission_mode = cli_options::LaunchPermissionMode {
        mode: resolved_permissions.mode,
        requested: cli.dangerously_skip_permissions
            || cli
                .mode
                .or(normalized_cli_options.permission_mode)
                .is_some(),
        repository: app_config.source.repository_permission_mode,
        explicit_yes: cli.yes,
        explicit_skip: cli.dangerously_skip_permissions,
    };
    let effective_auto_approve_plan = cli.auto_approve_plan;

    // Resolve effective max_turns: explicit --max-turns wins, then --effort preset
    let effective_max_turns = cli.max_turns.or(effort_max_turns);

    // Determine mode: one-shot if we have a prompt (from arg or stdin), image
    // attachments, or --print. REPL otherwise.
    //
    // Images alone (with no text prompt) are valid: the user may want the model
    // to describe the image without an explicit question, so we treat the empty
    // string as the user turn and let the model respond to the image content.
    let effective_prompt = final_prompt.clone().or_else(|| {
        if !file_context_result.images.is_empty() {
            Some(String::new())
        } else {
            None
        }
    });
    // Seed interactive sessions with the Auto launch state so per-turn
    // re-classification has full continuity (selection, model_key, task,
    // trust, tier), see AgentSession::re_resolve_auto_route_for_turn.
    let auto_route_seed =
        auto_route
            .as_ref()
            .map(|(route, tier, task)| routing::classify::AutoRouteSeed {
                state: crate::runtime::session::ManagedSessionAutoRouting {
                    selection: "auto".to_string(),
                    model_key: route.model_key.clone(),
                    task_type: routing::classify::developer_task_type(*task),
                    trust_mode: agiworkforce_model_registry::TrustMode::ManagedCloud,
                    speed_first: false,
                    policy_version: crate::runtime::session::current_routing_policy_version(),
                },
                tier: tier.clone(),
            });

    if let Some(ref prompt) = effective_prompt {
        require_words(prompt, file_context_result.images.len());
        crate::tools::forbid_terminal_questions();
        let oneshot_resume = match cli.session.as_ref().or(cli.resume.as_ref()) {
            Some(reference) => resolve_resume_payload(reference, cli.fork_session)?.1,
            None if cli.continue_session => match resolve_latest_resume_payload()? {
                Some((_, (_, managed_session))) => managed_session,
                None => {
                    eprintln!("No saved session in this project to continue; starting a new one.");
                    None
                }
            },
            None => None,
        };
        return run_oneshot(
            &app_config,
            &model,
            effective_provider_override,
            prompt,
            oneshot_output_mode,
            &sys_context,
            effective_system_prompt.as_deref(),
            effective_max_turns,
            effective_skip_permissions,
            effective_auto_approve_safe,
            cli.quiet,
            launch_permission_mode,
            effective_auto_approve_plan,
            normalized_cli_options.allowed_tools.clone(),
            normalized_cli_options.disallowed_tools.clone(),
            normalized_cli_options.mcp_config_load_options(),
            file_context_result.images,
            cli.max_budget_usd,
            cli.session_id_override.clone(),
            oneshot_resume,
            cli.json_events,
            cli.agent.clone(),
            model_fallback_chain.clone(),
            auto_route_seed,
            cli.prompt.as_deref().and_then(typed_argument),
        )
        .await;
    }

    // --print with no prompt is an error
    if cli.print {
        output::print_error("--print requires a prompt argument.");
        std::process::exit(1);
    }

    // If stdin was piped but empty, don't start REPL
    if is_piped {
        output::print_error("No input received from stdin.");
        std::process::exit(1);
    }

    // --session / --resume / --continue: load a saved session for REPL
    let session_id = cli.session.as_ref().or(cli.resume.as_ref());
    let fork_session = cli.fork_session;
    let resume_payload = if let Some(session_id) = session_id {
        let payload = resolve_resume_payload(session_id, fork_session)?;
        let message_count = payload.0.len();
        if message_count == 0 {
            eprintln!("Warning: session '{}' has no messages.", session_id);
        } else if fork_session {
            eprintln!(
                "{} Forked session '{}' ({} messages). Changes will not modify the original.",
                ts::accent_header("fork:"),
                session_id,
                message_count
            );
        } else {
            eprintln!(
                "Resuming session '{}' ({} messages).",
                session_id, message_count
            );
        }
        Some(payload)
    } else if cli.continue_session {
        if let Some((session_label, payload)) = resolve_latest_resume_payload()? {
            let message_count = payload.0.len();
            if message_count == 0 {
                eprintln!(
                    "Warning: latest session '{}' has no messages.",
                    session_label
                );
            } else {
                eprintln!(
                    "Continuing session '{}' ({} messages).",
                    session_label, message_count
                );
            }
            Some(payload)
        } else {
            eprintln!("No saved session in this project to continue.");
            None
        }
    } else {
        None
    };
    let (mut resume_messages, resume_managed_session) = match resume_payload {
        Some((messages, managed_session)) => (Some(messages), managed_session),
        None => (None, None),
    };
    if let Some(messages) = resume_messages.as_mut() {
        let interrupted = agent::mark_interrupted_tool_calls(messages);
        if interrupted > 0 {
            eprintln!(
                "The last turn stopped while {interrupted} tool {} still running. The assistant is told {} result is unknown and checks before relying on {}.",
                if interrupted == 1 { "call was" } else { "calls were" },
                if interrupted == 1 { "its" } else { "their" },
                if interrupted == 1 { "it" } else { "them" }
            );
        }
    }
    let model = match (&cli.model, cli.auto) {
        (None, false) => resumed_model(resume_managed_session.as_ref(), &model),
        _ => model,
    };

    // Resolve team mode from --team flag or AGI_TEAM env var
    let team_mode = cli.team || std::env::var("AGI_TEAM").is_ok_and(|v| v == "1" || v == "true");

    // Interactive mode: TUI (default) or classic REPL (--no-tui)
    if cli.no_tui || output::plain_output() {
        repl::run_repl(
            &mut app_config,
            &model,
            &sys_context,
            effective_system_prompt.as_deref(),
            resume_messages,
            resume_managed_session,
            effective_max_turns,
            effective_skip_permissions,
            model_fallback_chain.clone(),
            cli.name,
            team_mode,
            effective_auto_approve_safe,
            cli.quiet,
            effective_provider_override,
            launch_permission_mode,
            effective_auto_approve_plan,
            normalized_cli_options.allowed_tools.clone(),
            normalized_cli_options.disallowed_tools.clone(),
            normalized_cli_options.mcp_config_load_options(),
            cli.agent.clone(),
            auto_route_seed,
        )
        .await
    } else {
        let outcome = tui::run(
            &mut app_config,
            &model,
            &sys_context,
            effective_system_prompt.as_deref(),
            resume_messages,
            resume_managed_session,
            effective_max_turns,
            effective_skip_permissions,
            cli.allow_dangerously_skip_permissions,
            model_fallback_chain.clone(),
            cli.name,
            team_mode,
            effective_auto_approve_safe,
            cli.quiet,
            effective_provider_override.map(str::to_string),
            launch_permission_mode,
            effective_auto_approve_plan,
            normalized_cli_options.allowed_tools.clone(),
            normalized_cli_options.disallowed_tools.clone(),
            normalized_cli_options.mcp_config_load_options(),
            cli.agent.clone(),
            auto_route_seed,
        )
        .await;
        output::release_held_diagnostics();
        outcome
    }
}

/// An image file attached via the `--file / -f` flag, ready to be included in a
/// multipart message as a `ContentBlock::Image`.
pub struct ImageAttachment {
    /// Original file path (for display/error messages).
    pub path: String,
    /// MIME type (e.g. "image/png").
    pub mime: String,
    /// Raw base64-encoded image bytes (no `data:` prefix).
    pub data_b64: String,
}

impl ImageAttachment {
    /// The multipart block a pending attachment becomes on the next turn.
    pub fn into_image_block(self) -> models::ContentBlock {
        models::ContentBlock::Image {
            mime: self.mime,
            data_b64: self.data_b64,
        }
    }
}

/// Read, decode and re-encode one image file for a prompt attachment.
///
/// The canonical encoder for every image the CLI attaches: `--file` at launch,
/// `/attach` in the composer, and an `@image.png` mention all land here, so
/// resize bounds and MIME resolution cannot diverge between them. Unlike
/// [`read_file_contexts`] it returns the error instead of exiting, because the
/// interactive paths have to keep the session alive after a bad path.
pub fn load_image_attachment(path: &str) -> Result<ImageAttachment> {
    load_image_attachment_with(path, agiworkforce_utils_image::PromptImageMode::ResizeToFit)
}

pub fn load_image_attachment_with(
    path: &str,
    mode: agiworkforce_utils_image::PromptImageMode,
) -> Result<ImageAttachment> {
    use agiworkforce_utils_image::load_for_prompt_bytes;
    use base64::Engine as _;

    let bytes = std::fs::read(path).with_context(|| format!("Failed to read image '{path}'"))?;
    let encoded = load_for_prompt_bytes(std::path::Path::new(path), bytes, mode)
        .with_context(|| format!("Failed to process image '{path}'"))?;
    Ok(ImageAttachment {
        path: path.to_string(),
        mime: encoded.mime,
        data_b64: base64::engine::general_purpose::STANDARD.encode(&encoded.bytes),
    })
}

/// Read a PDF or Office file as a document block. Whether it reaches the model
/// natively or as extracted text is settled when the turn is sent.
pub fn load_document_attachment(path: &str) -> Result<models::ContentBlock> {
    use base64::Engine as _;

    let file = std::path::Path::new(path);
    let kind = documents::DocumentKind::for_path(file)
        .with_context(|| format!("'{path}' is not a PDF or Office document"))?;
    let size = std::fs::metadata(file)
        .with_context(|| format!("Failed to read '{path}'"))?
        .len();
    if size > documents::max_document_bytes() {
        anyhow::bail!(
            "'{path}' is {}; attachments are limited to {}",
            tools::format_size(size),
            tools::format_size(documents::max_document_bytes())
        );
    }
    let bytes = std::fs::read(file).with_context(|| format!("Failed to read '{path}'"))?;
    Ok(models::ContentBlock::Document {
        name: file
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.to_string()),
        mime: kind.mime(file),
        data_b64: base64::engine::general_purpose::STANDARD.encode(&bytes),
        asset_id: None,
        context_tokens: None,
    })
}

/// Turn a clipboard bitmap into a prompt attachment through the same encoder.
pub fn clipboard_image_attachment(
    width: u32,
    height: u32,
    rgba: Vec<u8>,
) -> Result<ImageAttachment> {
    use base64::Engine as _;

    let encoded = agiworkforce_utils_image::encode_rgba_for_prompt(width, height, rgba)
        .context("Failed to encode the clipboard image")?;
    Ok(ImageAttachment {
        path: "clipboard".to_string(),
        mime: encoded.mime,
        data_b64: base64::engine::general_purpose::STANDARD.encode(&encoded.bytes),
    })
}

/// Return value from [`read_file_contexts`]: text file context and detected image
/// attachments are separated so callers can handle them differently.
pub struct FileContextResult {
    /// Formatted text from non-image files (XML-wrapped, as before).
    pub text: String,
    /// Image and document files encoded and ready for multipart message injection.
    pub images: Vec<models::ContentBlock>,
}

/// Image file extensions recognised for vision attachment.
pub(crate) fn is_image_extension(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    matches!(
        std::path::Path::new(&lower)
            .extension()
            .and_then(|e| e.to_str()),
        Some("png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "ico" | "tiff" | "tif")
    )
}

/// Read file contents for the -f flag, returning formatted text context and any
/// image attachments separately.
pub fn read_file_contexts(files: &[String]) -> Result<FileContextResult> {
    let mut context = String::new();
    let mut images = Vec::new();

    for path in files {
        if is_image_extension(path) {
            match load_image_attachment(path) {
                Ok(attachment) => images.push(attachment.into_image_block()),
                Err(e) => {
                    output::print_error(&format!("{e:#}"));
                    std::process::exit(1);
                }
            }
        } else if documents::DocumentKind::for_path(std::path::Path::new(path)).is_some() {
            match load_document_attachment(path) {
                Ok(block) => images.push(block),
                Err(e) => {
                    output::print_error(&format!("{e:#}"));
                    std::process::exit(1);
                }
            }
        } else {
            match std::fs::read_to_string(path) {
                Ok(contents) => {
                    context.push_str(&format!(
                        "<file path=\"{}\">\n{}\n</file>\n\n",
                        path, contents
                    ));
                }
                Err(e) => {
                    output::print_error(&format!("Failed to read file '{}': {}", path, e));
                    std::process::exit(1);
                }
            }
        } // end else (non-image file)
    } // end for path in files
    Ok(FileContextResult {
        text: context,
        images,
    })
}

/// The prompt as the person typed it, without piped input or attached files.
/// `-` stands for the piped input, which can hold anything.
fn typed_argument(prompt: &str) -> Option<Vec<String>> {
    (prompt != "-").then(|| vec![prompt.to_string()])
}

/// Combine positional prompt, stdin content, and file context into the final prompt.
pub fn build_final_prompt(
    positional: Option<&str>,
    stdin_content: Option<&str>,
    file_context: &str,
) -> Option<String> {
    let positional_is_stdin_marker = positional == Some("-");
    let has_positional = positional.is_some() && !positional_is_stdin_marker;
    let has_stdin = stdin_content.is_some();
    let has_files = !file_context.is_empty();

    if !has_positional && !has_stdin && !has_files {
        return None;
    }

    let mut prompt = String::new();

    // File context goes first
    if has_files {
        prompt.push_str(file_context);
    }

    // If we have both a positional prompt and stdin, use stdin as context
    if has_positional && has_stdin {
        prompt.push_str(&format!(
            "<stdin>\n{}\n</stdin>\n\n{}",
            stdin_content.unwrap_or_default(),
            positional.unwrap_or_default()
        ));
    } else if has_positional {
        prompt.push_str(positional.unwrap_or_default());
    } else if has_stdin {
        prompt.push_str(stdin_content.unwrap_or_default());
    }

    Some(prompt)
}

pub fn exit_with_error(e: &anyhow::Error) -> ! {
    end_process_cleanly();
    std::process::exit(exit_code_for(e))
}

fn end_process_cleanly() {
    runtime::writer_lease::release_process_leases();
    output::release_held_diagnostics();
}

enum OneShotTurn {
    Finished(Result<agent::TurnResult>),
    Interrupted(String),
}

async fn interrupt_or_terminate() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        if let Ok(mut terminate) = signal(SignalKind::terminate()) {
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = terminate.recv() => {}
            }
            return;
        }
    }
    let _ = tokio::signal::ctrl_c().await;
}

/// Race a non-interactive turn against Ctrl-C. Losing the race drops the
/// `send` future, which stops the provider stream and the tool loop; the text
/// streamed so far comes back so the cancelled turn can be repaired.
/// One turn on the `--json-events` stream: JSONL agent events on stdout and
/// nothing else, for `agi --json-events "<prompt>"` and `agi exec
/// --json-events` alike. Ends the process with the turn's exit status.
async fn run_json_events_turn(
    session: &mut agent::AgentSession,
    config: &config::CliConfig,
    prompt: &str,
    session_id: String,
) -> Result<()> {
    let model = session.model.clone();
    let provider_label = format!("{:?}", session.provider).to_lowercase();
    // Continuation, retry and fallback turns emit MessageDelta events instead
    // of printing text.
    session.json_events = true;
    session.json_session_id = session_id.clone();
    let fallback_session_id = session_id.clone();
    session.on_fallback = Some(agent::FallbackSink(Box::new(move |from, to, kind| {
        agent_events::AgentEvent::FallbackTriggered {
            session_id: fallback_session_id.clone(),
            from: from.to_string(),
            to: to.to_string(),
            reason: match kind {
                "api_rate_limit" => "api_rate_limit",
                "network" => "network",
                "stream_disconnect" => "stream_disconnect",
                "api_server_error" => "api_server_error",
                _ => "transient",
            },
        }
        .emit_stdout();
    })));
    if session.max_budget_usd.is_some() {
        session.on_budget_exhausted = Some(budget_exhausted_events(session_id.clone()));
    }

    agent_events::claim_machine_stream(session_id.clone());
    agent_events::AgentEvent::Spawning {
        session_id: session_id.clone(),
        model,
        provider: provider_label.clone(),
    }
    .emit_stdout();
    agent_events::AgentEvent::ReadyForPrompt {
        session_id: session_id.clone(),
    }
    .emit_stdout();

    let session_id_for_chunks = session_id.clone();
    let turn = send_until_interrupted(
        session,
        config,
        prompt,
        Box::new(move |chunk| {
            agent_events::AgentEvent::MessageDelta {
                session_id: session_id_for_chunks.clone(),
                text: chunk.to_string(),
            }
            .emit_stdout();
        }),
    )
    .await;
    let result = match turn {
        OneShotTurn::Finished(result) => result,
        OneShotTurn::Interrupted(partial) => {
            cancel_interrupted_turn(session, &partial).await;
            agent_events::AgentEvent::Finished {
                session_id,
                reason: "interrupted",
            }
            .emit_stdout();
            exit_interrupted()
        }
    };
    match result {
        Ok(turn) => {
            agent_events::AgentEvent::TurnUsage {
                session_id: session_id.clone(),
                in_tokens: turn.input_tokens,
                out_tokens: turn.output_tokens,
                cache_read: turn.cache_read_tokens,
                cache_creation: turn.cache_creation_tokens,
                cumulative_dollars: session.cost_ledger.total_usd,
            }
            .emit_stdout();
            agent_events::AgentEvent::Finished {
                session_id,
                reason: "completed",
            }
            .emit_stdout();
            Ok(())
        }
        Err(e) => {
            // The typed error in the chain keeps its own kind; only an error
            // with none becomes a generic stream_disconnect.
            let unclassified;
            let cli_err = match errors::cli_cause(&e) {
                Some(classified) => classified,
                None => {
                    unclassified =
                        errors::CliError::stream_error(provider_label, e.to_string(), false);
                    &unclassified
                }
            };
            agent_events::AgentEvent::from_error(session_id, cli_err).emit_stdout();
            exit_with_error(&e);
        }
    }
}

/// When a one-shot turn first says it is still waiting for the model, and how
/// often after that. A run with no spinner (`agi exec`, a pipe) otherwise
/// showed nothing while a large prompt was read.
const FIRST_RESPONSE_NOTICE_AFTER: std::time::Duration = std::time::Duration::from_secs(15);
const FIRST_RESPONSE_NOTICE_EVERY: std::time::Duration = std::time::Duration::from_secs(30);

/// The line a one-shot turn prints while the model has produced nothing yet.
fn waiting_for_first_response_notice(
    model: &str,
    waited: std::time::Duration,
    limit: std::time::Duration,
) -> String {
    format!(
        "Still waiting for {model} to start answering ({} so far; stops at {}). A long prompt \
         or a large local model takes a while to read; Ctrl+C stops.",
        output::format_duration_ms(waited.as_millis() as u64),
        output::format_duration_ms(limit.as_millis() as u64)
    )
}

/// Whether the model has produced anything of its answer, text or a tool call.
#[derive(Default)]
struct FirstResponse(std::sync::atomic::AtomicBool);

impl FirstResponse {
    fn arrived(&self) {
        self.0.store(true, std::sync::atomic::Ordering::Relaxed);
    }

    fn heard(&self, event: &crate::tui::app_event::TuiAppEvent) {
        use crate::tui::app_event::TuiAppEvent;
        // What the CLI says of itself is not the model answering.
        if !matches!(
            event,
            TuiAppEvent::ModelRequested
                | TuiAppEvent::Notification { .. }
                | TuiAppEvent::ContextCompacted { .. }
        ) {
            self.arrived();
        }
    }

    fn has_arrived(&self) -> bool {
        self.0.load(std::sync::atomic::Ordering::Relaxed)
    }
}

/// Resolves only when the model has produced nothing (no text, no tool call)
/// for `limit`, printing a notice to stderr on the way. Once anything arrives
/// it never resolves, so a long answer or a long tool run is not cut short.
async fn first_response_deadline(
    response: std::sync::Arc<FirstResponse>,
    model: String,
    limit: std::time::Duration,
) {
    let started = std::time::Instant::now();
    let mut next_notice = FIRST_RESPONSE_NOTICE_AFTER;
    loop {
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;
        if response.has_arrived() {
            return std::future::pending().await;
        }
        let waited = started.elapsed();
        if waited >= limit {
            return;
        }
        if waited >= next_notice {
            output::print_info(&waiting_for_first_response_notice(&model, waited, limit));
            next_notice += FIRST_RESPONSE_NOTICE_EVERY;
        }
    }
}

/// Set when a one-shot turn was cut off at its step limit. The answer so far
/// is printed, and the process still exits with a failure so that a script
/// does not read half the work as all of it.
static STOPPED_AT_STEP_LIMIT: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

fn one_shot_exit_code(change_refused: bool, stopped_at_step_limit: bool) -> std::process::ExitCode {
    if change_refused || stopped_at_step_limit {
        std::process::ExitCode::FAILURE
    } else {
        std::process::ExitCode::SUCCESS
    }
}

async fn send_until_interrupted(
    session: &mut agent::AgentSession,
    config: &config::CliConfig,
    prompt: &str,
    mut on_chunk: models::StreamCallback,
) -> OneShotTurn {
    enum Outcome {
        Finished(Result<agent::TurnResult>),
        Interrupted,
        NoResponse,
    }
    let streamed = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
    let sink = std::sync::Arc::clone(&streamed);
    let response = std::sync::Arc::new(FirstResponse::default());
    let from_chunks = std::sync::Arc::clone(&response);
    let from_events = std::sync::Arc::clone(&response);
    let installed_tool_sink = session.on_tool_event.as_ref().map(|sink| sink.0.clone());
    let forward = installed_tool_sink.clone();
    session.on_tool_event = Some(agent::ToolEventSink(std::sync::Arc::new(move |event| {
        from_events.heard(&event);
        if let Some(forward) = &forward {
            forward(event);
        }
    })));
    let model = session.model.clone();
    let limit = crate::models::STREAM_IDLE_TIMEOUT;
    let outcome = tokio::select! {
        result = session.send(
            config,
            prompt,
            Box::new(move |chunk| {
                from_chunks.arrived();
                if let Ok(mut buffer) = sink.lock() {
                    buffer.push_str(chunk);
                }
                on_chunk(chunk);
            }),
        ) => Outcome::Finished(result),
        () = interrupt_or_terminate() => Outcome::Interrupted,
        () = first_response_deadline(response, model.clone(), limit) => Outcome::NoResponse,
    };
    session.on_tool_event = installed_tool_sink.map(agent::ToolEventSink);
    let partial = || {
        streamed
            .lock()
            .map(|buffer| buffer.clone())
            .unwrap_or_default()
    };
    match outcome {
        Outcome::Finished(result) => {
            if matches!(
                &result,
                Ok(turn) if turn.incomplete == Some(errors::IncompleteTurnCause::StepLimitReached)
            ) {
                STOPPED_AT_STEP_LIMIT.store(true, std::sync::atomic::Ordering::SeqCst);
            }
            OneShotTurn::Finished(result)
        }
        Outcome::Interrupted => OneShotTurn::Interrupted(partial()),
        Outcome::NoResponse => {
            session.cancel_turn(&partial()).await;
            OneShotTurn::Finished(Err(first_response_timeout_error(&model, limit)))
        }
    }
}

/// The error a one-shot turn ends with when the model produced nothing in
/// `limit`. Not retryable: the turn is stopped, so its hint must not say it
/// is retrying.
fn first_response_timeout_error(model: &str, limit: std::time::Duration) -> anyhow::Error {
    anyhow::Error::new(errors::CliError::stream_error(
        model,
        format!(
            "{model} produced nothing in {}, so the turn was stopped. The model may still be \
             reading a very long prompt (a local model can take minutes) or the provider is \
             not answering; try a shorter prompt or another model",
            output::format_duration_ms(limit.as_millis() as u64)
        ),
        false,
    ))
}

/// The turn-end save never runs for a cancelled turn, so without this write
/// the session file ends on a lone prompt and a resume shows two prompts in a
/// row. A failed write must not change the interrupt's exit code.
async fn cancel_interrupted_turn(session: &mut agent::AgentSession, partial: &str) {
    tokio::spawn(async {
        let _ = tokio::signal::ctrl_c().await;
        exit_interrupted();
    });
    session.cancel_turn(partial).await;
    if let Err(error) = session.persist_managed_session() {
        tracing::warn!("failed to persist the cancelled turn: {error:#}");
    }
    use std::io::Write as _;
    let _ = io::stdout().flush();
}

/// Commands the agent started lead their own process group, so the terminal's
/// SIGINT never reaches them; they are killed here before the process leaves.
fn exit_interrupted() -> ! {
    process_tree::kill_all_process_trees();
    terminals::stop_all();
    end_process_cleanly();
    std::process::exit(130)
}

fn budget_exhausted_events(session_id: String) -> agent::BudgetSink {
    agent::BudgetSink(Box::new(move |cumulative, limit| {
        agent_events::AgentEvent::BudgetExhausted {
            session_id: session_id.clone(),
            cumulative_dollars: cumulative,
            limit_dollars: limit,
        }
        .emit_stdout();
    }))
}

fn apply_named_agent(session: &mut agent::AgentSession, agent_name: Option<&str>) {
    let Some(name) = agent_name else {
        return;
    };
    match agents::find_agent(name) {
        Some(agent_def) => agent_def.apply_to_session(session),
        None => eprintln!(
            "Warning: agent '{}' not found. Continuing without agent.",
            name
        ),
    }
}

fn read_piped_stdin(requested: bool) -> Result<Option<String>> {
    if !requested && io::stdin().is_terminal() {
        return Ok(None);
    }
    let mut buf = String::new();
    io::stdin().read_to_string(&mut buf)?;
    Ok((!buf.is_empty()).then_some(buf))
}

fn launch_file_context(cli: &Cli) -> Result<FileContextResult> {
    let mut file_context = read_file_contexts(&cli.files)?;
    if let Some(ref handoff_url) = cli.context_url {
        let handoff = context_handoff::parse_context_handoff_url(handoff_url)?;
        file_context
            .text
            .insert_str(0, &handoff.to_prompt_context());
    }
    Ok(file_context)
}

/// `--system-prompt-file` wins over `--system-prompt`; inline and file appends
/// are joined in that order.
fn resolve_system_prompt(cli: &Cli) -> Result<Option<String>> {
    let file_base_prompt = match cli.system_prompt_file.as_deref() {
        Some(path) => Some(std::fs::read_to_string(path).map_err(|error| {
            anyhow::anyhow!("--system-prompt-file: cannot read '{}': {}", path, error)
        })?),
        None => None,
    };
    let file_append_prompt = match cli.append_system_prompt_file.as_deref() {
        Some(path) => Some(std::fs::read_to_string(path).map_err(|error| {
            anyhow::anyhow!(
                "--append-system-prompt-file: cannot read '{}': {}",
                path,
                error
            )
        })?),
        None => None,
    };
    let base = file_base_prompt.as_deref().or(cli.system_prompt.as_deref());
    let append = match (
        cli.append_system_prompt.as_deref(),
        file_append_prompt.as_deref(),
    ) {
        (Some(inline), Some(from_file)) => Some(format!("{}\n\n{}", inline, from_file)),
        (Some(inline), None) => Some(inline.to_string()),
        (None, Some(from_file)) => Some(from_file.to_string()),
        (None, None) => None,
    };
    Ok(match (base, append.as_deref()) {
        (Some(base), Some(append)) => Some(format!("{}\n\n{}", base, append)),
        (Some(base), None) => Some(base.to_string()),
        (None, Some(append)) => Some(append.to_string()),
        (None, None) => None,
    })
}

/// `--effort`, then the explicit `--max-tokens`, `--no-stream` and
/// `--temperature` over it. Returns the turn limit the effort preset implies.
fn apply_run_overrides(cli: &Cli, config: &mut config::CliConfig) -> Option<usize> {
    if let Some(level) = cli.effort {
        config.default.reasoning_effort = Some(level.effort().wire_value().to_string());
    }
    let effort_max_turns = match cli.effort {
        Some(EffortLevel::Low) => {
            config.default.max_tokens = 2048;
            config.default.temperature = Some(0.3);
            Some(3usize)
        }
        Some(EffortLevel::Medium) => None,
        Some(EffortLevel::High) => {
            config.default.max_tokens = 16384;
            None
        }
        Some(EffortLevel::Max) => {
            config.default.max_tokens = 32768;
            None
        }
        None => None,
    };
    if let Some(max_tokens) = cli.max_tokens {
        config.default.max_tokens = max_tokens;
    }
    if cli.no_stream {
        config.default.stream = false;
    }
    if let Some(temperature) = cli.temperature {
        config.default.temperature = Some(temperature);
    }
    effort_max_turns
}

fn worktree_return_hint(name: &str) -> String {
    format!("agi --worktree {name} -c")
}

/// `--at-turn N` keeps user prompts 0 through N with everything that answered
/// them, tool calls included. Tool results travel as user messages, so they
/// are never counted as turns, and a call the source left unanswered is closed.
fn fork_transcript(
    mut messages: Vec<models::Message>,
    at_turn: Option<usize>,
) -> Vec<models::Message> {
    if let Some(at_turn) = at_turn {
        let mut prompts_seen = 0usize;
        let cut = messages.iter().position(|message| {
            if !agent::is_prompt(message) {
                return false;
            }
            if prompts_seen > at_turn {
                return true;
            }
            prompts_seen += 1;
            false
        });
        if let Some(cut) = cut {
            messages.truncate(cut);
        }
    }
    agent::mark_interrupted_tool_calls(&mut messages);
    messages
}

pub fn run_to_exit_code() -> std::process::ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some(documents::EXTRACT_COMMAND) {
        return documents::run_extract_command(&args[1..]);
    }
    if args.first().map(String::as_str) == Some(session_browser::HELPER_COMMAND) {
        return session_browser::run_helper(&args[1..]);
    }
    broken_pipe::install_panic_hook();
    let result = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .map_err(anyhow::Error::from)
        .and_then(|runtime| runtime.block_on(run_main()));
    end_process_cleanly();
    match result {
        Ok(()) => one_shot_exit_code(
            crate::tools::headless_change_was_refused(),
            STOPPED_AT_STEP_LIMIT.load(std::sync::atomic::Ordering::SeqCst),
        ),
        Err(error) if broken_pipe::is_broken_pipe_error(&error) => {
            std::process::ExitCode::from(broken_pipe::BROKEN_PIPE_EXIT_CODE)
        }
        Err(error) => {
            eprintln!("{}", fatal_error_text(&error));
            std::process::ExitCode::from(u8::try_from(exit_code_for(&error)).unwrap_or(1))
        }
    }
}

fn fatal_error_text(error: &anyhow::Error) -> String {
    terminal_text::sanitize_terminal_text(&format!("Error: {error:?}")).into_owned()
}

fn exit_code_for(error: &anyhow::Error) -> i32 {
    error
        .chain()
        .find_map(|cause| {
            if let Some(cli_error) = cause.downcast_ref::<errors::CliError>() {
                return Some(cli_error.exit_code());
            }
            let transport = cause.downcast_ref::<reqwest::Error>()?;
            if transport.is_timeout() {
                Some(errors::ExitClass::TemporaryFailure.code())
            } else if transport.is_connect() {
                Some(errors::ExitClass::Unavailable.code())
            } else {
                None
            }
        })
        .unwrap_or(errors::ExitClass::Failure.code())
}

pub(crate) async fn attach_mcp_manager_for_session(
    session: &mut agent::AgentSession,
    mcp_config_options: &mcp::McpConfigLoadOptions,
    include_default_configs: bool,
    include_plugin_configs: bool,
) -> Result<()> {
    let rebuilt = build_mcp_manager(
        mcp_config_options,
        include_default_configs,
        include_plugin_configs,
        session.privacy_mode,
    )
    .await?;
    replace_session_mcp_manager(session, rebuilt).await;
    Ok(())
}

async fn replace_session_mcp_manager(
    session: &mut agent::AgentSession,
    rebuilt: Option<mcp::McpManager>,
) {
    match rebuilt {
        Some(manager) => session.set_mcp_manager(manager),
        None => {
            if let Some(mut previous) = session.take_mcp_manager() {
                previous.shutdown_all().await;
            }
        }
    }
}

/// Load MCP configs, connect all servers, and return the connected manager.
///
/// This is the sessionless half of `attach_mcp_manager_for_session`, it can
/// be called from a `tokio::spawn` background task and the resulting
/// `McpManager` injected into a session later via `set_mcp_manager`.
///
/// Returns `Ok(None)` when there are no servers to connect (no-op case).
pub(crate) async fn build_mcp_manager(
    mcp_config_options: &mcp::McpConfigLoadOptions,
    include_default_configs: bool,
    include_plugin_configs: bool,
    privacy_mode: agent::PrivacyMode,
) -> Result<Option<mcp::McpManager>> {
    build_mcp_manager_inner(
        mcp_config_options,
        include_default_configs,
        include_plugin_configs,
        privacy_mode,
        None,
        None,
    )
    .await
}

/// [`build_mcp_manager`] for a host that serves `project` rather than the
/// directory the process is in, so the project servers and plugins it loads
/// are the ones `mcp::consent` reports on for that folder.
pub(crate) async fn build_mcp_manager_in(
    project: &std::path::Path,
    mcp_config_options: &mcp::McpConfigLoadOptions,
    include_default_configs: bool,
    include_plugin_configs: bool,
    privacy_mode: agent::PrivacyMode,
) -> Result<Option<mcp::McpManager>> {
    build_mcp_manager_inner(
        mcp_config_options,
        include_default_configs,
        include_plugin_configs,
        privacy_mode,
        None,
        Some(project),
    )
    .await
}

/// TUI-only MCP builder. Headless/REPL/app-server callers intentionally keep
/// the fail-closed auto-decline handler installed by [`build_mcp_manager`].
pub(crate) async fn build_mcp_manager_with_elicitation(
    mcp_config_options: &mcp::McpConfigLoadOptions,
    include_default_configs: bool,
    include_plugin_configs: bool,
    privacy_mode: agent::PrivacyMode,
    elicitation: std::sync::Arc<dyn agiworkforce_mcp::ElicitationHandler>,
) -> Result<Option<mcp::McpManager>> {
    build_mcp_manager_inner(
        mcp_config_options,
        include_default_configs,
        include_plugin_configs,
        privacy_mode,
        Some(elicitation),
        None,
    )
    .await
}

async fn build_mcp_manager_inner(
    mcp_config_options: &mcp::McpConfigLoadOptions,
    include_default_configs: bool,
    include_plugin_configs: bool,
    privacy_mode: agent::PrivacyMode,
    elicitation: Option<std::sync::Arc<dyn agiworkforce_mcp::ElicitationHandler>>,
    project: Option<&std::path::Path>,
) -> Result<Option<mcp::McpManager>> {
    let mcp_configs = session_mcp_configs(
        mcp_config_options,
        include_default_configs,
        include_plugin_configs,
        project,
    )?;
    if mcp_configs.is_empty() {
        return Ok(None);
    }

    let mut mcp_mgr = mcp::McpManager::new();
    mcp_mgr.start_servers_in(
        project
            .map(std::path::Path::to_path_buf)
            .or_else(|| std::env::current_dir().ok()),
    );
    let connect_result = match elicitation {
        Some(handler) => {
            mcp_mgr
                .connect_all_with_elicitation(&mcp_configs, privacy_mode, handler)
                .await
        }
        None => mcp_mgr.connect_all(&mcp_configs, privacy_mode).await,
    };
    if let Err(err) = connect_result {
        // Suppress the raw stderr warning while the full-screen TUI owns the
        // terminal (it would corrupt the alternate screen); exec/REPL still
        // surface it.
        if !crate::tui::tui_active() {
            output::print_warn(&format!("MCP connection error: {err:#}"));
        }
    }
    Ok(Some(mcp_mgr))
}

/// The servers a session started in `project` (or the current folder) would
/// connect to, after project approval, with project and user servers winning
/// a name a plugin also declares, as [`mcp::discover_servers`] orders them.
fn session_mcp_configs(
    mcp_config_options: &mcp::McpConfigLoadOptions,
    include_default_configs: bool,
    include_plugin_configs: bool,
    project: Option<&std::path::Path>,
) -> Result<std::collections::HashMap<String, mcp::McpServerConfig>> {
    if !include_default_configs && !mcp_config_options.has_explicit_sources() {
        return Ok(std::collections::HashMap::new());
    }

    let mut load_options = mcp_config_options.clone();
    if !include_default_configs {
        load_options.strict = true;
    }

    let mut mcp_configs = mcp::McpManager::load_configs_in(&load_options, project)?;
    if !load_options.strict {
        report_mcp_config_problems(&mcp::McpManager::default_config_problems(project));
    }
    if include_plugin_configs && !load_options.strict {
        let project = project
            .map(std::path::Path::to_path_buf)
            .or_else(|| std::env::current_dir().ok());
        let mut plugin_mgr = plugins::PluginsManager::new();
        if plugin_mgr.load_all(project.as_deref()).is_ok() {
            let (installed, mut from_project) = plugin_mgr.mcp_configs_by_scope();
            // A project plugin is repository content a sandboxed command can
            // write, so its servers start only with the same approval
            // a project's MCP file needs.
            if let Some(project) = project.as_deref() {
                let withheld =
                    mcp::consent::retain_consented_plugin_servers(project, &mut from_project);
                if !withheld.is_empty() {
                    tracing::warn!(project = %project.display(), servers = ?withheld, "project plugin MCP servers withheld until approved");
                }
            }
            for (name, config) in installed.into_iter().chain(from_project) {
                mcp_configs.entry(name).or_insert(config);
            }
        }
    }
    Ok(mcp_configs)
}

fn mcp_config_problem_notice(problem: &str) -> String {
    format!(
        "MCP: servers in this file were not loaded: {}",
        terminal_text::sanitize_single_line(problem)
    )
}

fn report_mcp_config_problems(problems: &[String]) {
    for problem in problems {
        let notice = mcp_config_problem_notice(problem);
        if crate::tui::tui_active() {
            crate::tui::push_tui_notice(notice);
        } else {
            output::print_warn(&notice);
        }
    }
}

/// The remote server `agi mcp login` and `logout` act on, found among the
/// servers a session here would load, then among the registry's turned-off
/// servers, and its URL.
fn sign_in_target(
    name: &str,
    session_servers: &std::collections::HashMap<String, mcp::McpServerConfig>,
    registry: &crate::mcp::registry::McpRegistry,
    awaits_approval: bool,
) -> Result<(mcp::McpServerConfig, String)> {
    let shown = terminal_text::sanitize_terminal_text(name);
    let config: mcp::McpServerConfig = match (session_servers.get(name), registry.entry(name)) {
        (Some(config), _) => config.clone(),
        (None, Some(entry)) => serde_json::from_value(entry.clone())
            .with_context(|| format!("registry entry for '{shown}' is not a server config"))?,
        (None, None) if awaits_approval => anyhow::bail!(
            "MCP server '{shown}' is named by this project and its launch is not approved yet, so nothing connects to it. Start `agi` in this folder to review it, then sign in."
        ),
        (None, None) => anyhow::bail!(
            "no MCP server named '{shown}' is configured here. Servers from this project's MCP files, your own, imported ones and plugins count; `agi doctor` names a file that could not be read."
        ),
    };
    match config.as_transport() {
        mcp::McpTransport::Stdio { .. } => anyhow::bail!(
            "'{shown}' is a stdio server; OAuth applies to remote (--url) servers only"
        ),
        mcp::McpTransport::Sse { url, .. } | mcp::McpTransport::Http { url, .. } => {
            Ok((config, url))
        }
    }
}

fn find_sign_in_target(
    name: &str,
    registry: &crate::mcp::registry::McpRegistry,
) -> Result<(mcp::McpServerConfig, String)> {
    let project = std::env::current_dir().context("could not read the current folder")?;
    let session_servers = session_mcp_configs(
        &mcp::McpConfigLoadOptions::default(),
        true,
        true,
        Some(project.as_path()),
    )?;
    let awaits_approval = !session_servers.contains_key(name)
        && registry.entry(name).is_none()
        && mcp::discover_servers(&project).into_iter().any(|server| {
            server.name == name
                && mcp::consent::server_awaits_approval(&project, server.origin, &server.name)
        });
    sign_in_target(name, &session_servers, registry, awaits_approval)
}

fn sdk_tool_lifecycle_event(
    session_id: &str,
    event: &crate::tui::app_event::TuiAppEvent,
) -> Option<sdk_io::SdkEvent> {
    match event {
        crate::tui::app_event::TuiAppEvent::ToolStarted { call_id, name, .. } => Some(
            sdk_io::SdkEvent::StreamEvent(sdk_io::StreamEvent::ToolUseStart {
                session_id: session_id.to_string(),
                tool_use_id: call_id.clone(),
                tool_name: name.clone(),
            }),
        ),
        crate::tui::app_event::TuiAppEvent::ToolCompleted {
            call_id,
            name,
            status,
            output,
            ..
        } => Some(sdk_io::SdkEvent::ToolResult(sdk_io::ToolResultEvent {
            session_id: session_id.to_string(),
            tool_use_id: call_id.clone(),
            tool_name: name.clone(),
            is_error: !matches!(status, crate::tui::app_event::ToolStatus::Succeeded),
            content: serde_json::Value::String(output.clone()),
        })),
        _ => None,
    }
}

fn wire_session_id(
    requested: Option<&str>,
    resuming: bool,
    managed: Option<&str>,
) -> Option<String> {
    requested
        .filter(|_| !resuming)
        .or(managed)
        .or(requested)
        .map(str::to_string)
}

/// Execute a single prompt and exit.
#[allow(clippy::too_many_arguments)]
pub async fn run_oneshot(
    config: &config::CliConfig,
    model: &str,
    provider_override: Option<&str>,
    prompt: &str,
    output_mode: OneShotOutputMode,
    sys_context: &context::SystemContext,
    custom_system_prompt: Option<&str>,
    max_turns: Option<usize>,
    skip_permissions: bool,
    auto_approve_safe: bool,
    quiet: bool,
    permission_mode: cli_options::LaunchPermissionMode,
    auto_approve_plan: bool,
    allowed_tools: Vec<String>,
    disallowed_tools: Vec<String>,
    mcp_config_options: mcp::McpConfigLoadOptions,
    image_attachments: Vec<models::ContentBlock>,
    max_budget_usd: Option<f64>,
    session_id_override: Option<String>,
    resume_session: Option<ManagedResumeSession>,
    json_events: bool,
    agent_name: Option<String>,
    fallback_chain: routing::fallback::FallbackChain,
    auto_route_seed: Option<routing::classify::AutoRouteSeed>,
    typed_prompt: Option<Vec<String>>,
) -> Result<()> {
    crate::tier_cache::ensure_plan_models_cached().await;
    let resolved_provider_override = models::plan_first_provider_override(
        config,
        &models::AccountRoute::load(),
        model,
        &config.default.model,
        &config.default.provider,
        provider_override,
    );
    let resolved_provider_override = resolved_provider_override.as_deref();
    agent::AgentSession::prime_account_memory(model, resolved_provider_override).await;
    let mut session = agent::AgentSession::new_checked(
        model,
        sys_context,
        custom_system_prompt,
        resolved_provider_override,
    )?;
    session.set_additional_context_dirs(
        crate::path_security::registered_additional_workspace_roots(),
    )?;
    session.apply_ui_config(config);
    apply_saved_effort(&mut session, config);
    session.max_turns = max_turns;
    session.max_budget_usd = max_budget_usd;
    session.skip_permissions = skip_permissions;
    session.auto_approve_safe = auto_approve_safe;
    session.quiet = quiet;
    // `-m model1,model2,...` fallback chain, mirrors the `Exec` subcommand's
    // handling so a `,`-separated `-m` list actually rotates through
    // fallback models on transient failure instead of being silently dropped.
    if fallback_chain.primaries.len() > 1 {
        session.fallback_chain = Some(fallback_chain);
    }
    // Thread the permission mode + auto-approval into the
    // session before any send. `--mode plan` here means the model sees
    // the plan-mode reminder and the dispatcher gates mutating tools.
    session.permission_mode = permission_mode.mode;
    session.auto_approve_plan = auto_approve_plan;
    session.apply_tool_filters(&allowed_tools, &disallowed_tools);
    if matches!(permission_mode.mode, cli_options::PermissionMode::Plan) {
        session.plan_mode = true;
    }
    apply_named_agent(&mut session, agent_name.as_deref());
    let resuming = resume_session.is_some();
    if let Some((managed, path)) = resume_session {
        let mode_before_load = session.permission_mode;
        session.load_managed_conversation(managed, path)?;
        session.settle_loaded_permission_mode(permission_mode, mode_before_load);
    }
    session.enable_managed_session_as(session_id_override.as_deref().filter(|_| !resuming))?;
    if let Some(seed) = auto_route_seed {
        session.auto_routing_tier = Some(seed.tier);
        session.set_managed_auto_routing(Some(seed.state));
    }
    // Event-stream correlation id. `--no-session-persistence` suppresses the
    // managed session entirely, so an explicit `--session-id` has to be read
    // straight from the flag, otherwise a caller that opted out of disk
    // persistence would silently lose the id it correlates events by. When
    // persistence is on this is the id the session was created under, so the
    // two paths agree.
    let event_session_id = wire_session_id(
        session_id_override.as_deref(),
        resuming,
        session.managed_session_id(),
    );
    attach_mcp_manager_for_session(&mut session, &mcp_config_options, false, false).await?;

    // If the user attached image files via --file, queue them as pending image
    // blocks on the session.  The next `session.send()` call will prepend them
    // to the user message so text + images arrive in a single multipart turn.
    if !image_attachments.is_empty() {
        session.pending_image_blocks = image_attachments;
    }
    session.typed_prompt = typed_prompt;

    // `--json-events` is the advertised CI stream: it replaces every other
    // output mode, whether stdout is a terminal or a pipe.
    if json_events {
        let session_id = event_session_id.unwrap_or_else(|| "exec".to_string());
        return run_json_events_turn(&mut session, config, prompt, session_id).await;
    }

    let sdk_stream_context = if output_mode == OneShotOutputMode::JsonLine {
        let context = agent::SdkStreamContext {
            session_id: event_session_id
                .clone()
                .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
            message_id: uuid::Uuid::new_v4().to_string(),
        };
        session.sdk_stream_context = Some(context.clone());

        let tool_session_id = context.session_id.clone();
        session.on_tool_event = Some(agent::ToolEventSink(std::sync::Arc::new(move |event| {
            if let Some(event) = sdk_tool_lifecycle_event(&tool_session_id, &event) {
                let _ = sdk_io::write_event_stdout(&event);
            }
        })));

        if max_budget_usd.is_some() {
            let budget_session_id = context.session_id.clone();
            let access = design_system::AccessMode::for_provider(&session.provider);
            session.on_budget_exhausted = Some(agent::BudgetSink(Box::new(move |spent, limit| {
                let _ = sdk_io::write_event_stdout(&sdk_io::SdkEvent::StatusUpdate(
                    sdk_io::StatusUpdateEvent {
                        session_id: budget_session_id.clone(),
                        reason: sdk_io::StatusUpdateReason::BudgetExhausted,
                        detail: Some(format!(
                            "{} used of {}",
                            cost_ledger::format_spend(spent, access),
                            cost_ledger::format_spend(limit, access)
                        )),
                    },
                ));
            })));
        }

        Some(context)
    } else {
        None
    };

    if output_mode == OneShotOutputMode::JsonLine {
        // Canonical stream-JSON: flushed NDJSON records on stdout in live turn
        // order, including text deltas across tool continuations and bounded
        // tool lifecycle events. The finalized assistant message remains the
        // authoritative terminal snapshot for consumers that do not assemble
        // deltas themselves.
        use sdk_io::{
            AssistantMessageEvent, NdjsonWriter, SdkEvent, StatusUpdateEvent, StatusUpdateReason,
            UserMessageBody,
        };
        let writer = NdjsonWriter::new(tokio::io::stdout());
        let stream_context = sdk_stream_context.expect("stream-json context configured");
        let session_id = stream_context.session_id.clone();

        writer
            .emit(&SdkEvent::StatusUpdate(StatusUpdateEvent {
                session_id: session_id.clone(),
                reason: StatusUpdateReason::SessionStart,
                detail: Some(model.to_string()),
            }))
            .await
            .ok();
        writer
            .emit(&SdkEvent::UserMessage {
                session_id: session_id.clone(),
                message: UserMessageBody {
                    role: "user".to_string(),
                    content: serde_json::json!([{ "type": "text", "text": prompt }]),
                },
            })
            .await
            .ok();

        let start = std::time::Instant::now();
        let delta_context = stream_context.clone();
        let turn = send_until_interrupted(
            &mut session,
            config,
            prompt,
            Box::new(move |chunk| delta_context.emit_text_delta(chunk)),
        )
        .await;
        let duration_ms = start.elapsed().as_millis() as u64;
        let result = match turn {
            OneShotTurn::Finished(result) => result,
            OneShotTurn::Interrupted(partial) => {
                cancel_interrupted_turn(&mut session, &partial).await;
                writer
                    .emit(&SdkEvent::StatusUpdate(StatusUpdateEvent {
                        session_id,
                        reason: StatusUpdateReason::SessionEnd,
                        detail: Some(format!("{}ms (interrupted)", duration_ms)),
                    }))
                    .await
                    .ok();
                exit_interrupted()
            }
        };

        match result {
            Ok(turn) => {
                writer
                    .emit(&SdkEvent::AssistantMessage(AssistantMessageEvent {
                        session_id: session_id.clone(),
                        message_id: stream_context.message_id,
                        model: model.to_string(),
                        content: serde_json::json!([{ "type": "text", "text": turn.response }]),
                        // This envelope mirrors Anthropic's stop vocabulary. A
                        // turn cut at the model's output limit is `max_tokens`
                        // there, and announcing it as `end_turn` is how a
                        // reader is told a truncated answer finished.
                        stop_reason: match turn.incomplete {
                            Some(errors::IncompleteTurnCause::OutputLimitReached) => {
                                Some("max_tokens")
                            }
                            Some(errors::IncompleteTurnCause::RefusedBySafety) => Some("refusal"),
                            Some(errors::IncompleteTurnCause::StreamEndedEarly) => None,
                            Some(errors::IncompleteTurnCause::StepLimitReached) => Some("tool_use"),
                            Some(errors::IncompleteTurnCause::NoResponse) | None => {
                                Some("end_turn")
                            }
                        }
                        .map(str::to_string),
                        input_tokens: turn.input_tokens,
                        output_tokens: turn.output_tokens,
                    }))
                    .await
                    .ok();
                writer
                    .emit(&SdkEvent::StatusUpdate(StatusUpdateEvent {
                        session_id,
                        reason: StatusUpdateReason::SessionEnd,
                        detail: Some(format!("{}ms", duration_ms)),
                    }))
                    .await
                    .ok();
            }
            Err(e) => {
                writer
                    .emit(&SdkEvent::Error(sdk_io::ErrorEvent {
                        session_id: Some(session_id.clone()),
                        code: "turn_failed".to_string(),
                        message: format!("{:#}", e),
                    }))
                    .await
                    .ok();
                writer
                    .emit(&SdkEvent::StatusUpdate(StatusUpdateEvent {
                        session_id,
                        reason: StatusUpdateReason::SessionEnd,
                        detail: Some(format!("{}ms (error)", duration_ms)),
                    }))
                    .await
                    .ok();
                exit_with_error(&e);
            }
        }
    } else if output_mode == OneShotOutputMode::JsonPretty {
        // Pretty-printed single JSON object, non-streaming, for shell users
        // running `agi -p '...' --output-format json`.
        let start = std::time::Instant::now();
        let turn =
            send_until_interrupted(&mut session, config, prompt, Box::new(|_chunk| {})).await;
        let duration_ms = start.elapsed().as_millis() as u64;
        let result = match turn {
            OneShotTurn::Finished(result) => result,
            OneShotTurn::Interrupted(partial) => {
                cancel_interrupted_turn(&mut session, &partial).await;
                eprintln!("Interrupted, turn cancelled before completion.");
                exit_interrupted()
            }
        };

        match result {
            Ok(turn) => {
                let cost_str = if turn.via_subscription {
                    output::format_subscription_cost(turn.input_tokens, turn.output_tokens)
                } else {
                    output::format_recorded_cost(
                        turn.input_tokens,
                        turn.output_tokens,
                        turn.cost_usd,
                        crate::design_system::AccessMode::for_provider(&session.provider),
                    )
                };
                let json_out = oneshot_result_json_value(
                    model,
                    &turn.response,
                    turn.input_tokens,
                    turn.output_tokens,
                    turn.via_subscription,
                    &cost_str,
                    duration_ms,
                    false,
                    turn.incomplete,
                );
                println!("{}", serde_json::to_string_pretty(&json_out)?);
            }
            Err(e) => {
                let mut json_out = errors::result_error_json(&e);
                json_out["duration_ms"] = duration_ms.into();
                eprintln!("{}", serde_json::to_string_pretty(&json_out)?);
                exit_with_error(&e);
            }
        }
    } else if output_mode == OneShotOutputMode::RawText {
        let turn = send_until_interrupted(
            &mut session,
            config,
            prompt,
            Box::new(|chunk| {
                output::print_assistant_chunk(chunk);
            }),
        )
        .await;

        match turn {
            OneShotTurn::Finished(Ok(_turn)) => {
                output::print_assistant_end();
            }
            OneShotTurn::Finished(Err(e)) => {
                output::print_assistant_end();
                eprintln!("{}", errors::terminal_text(&e));
                exit_with_error(&e);
            }
            OneShotTurn::Interrupted(partial) => {
                cancel_interrupted_turn(&mut session, &partial).await;
                output::print_assistant_end();
                eprintln!("Interrupted, turn cancelled before completion.");
                exit_interrupted();
            }
        }
    } else {
        // Streaming text mode with markdown rendering
        let spinner = output::create_spinner("Thinking...");
        let renderer = if io::stdout().is_terminal() {
            markdown::MarkdownRenderer::new()
        } else {
            markdown::MarkdownRenderer::as_written()
        };
        let md = std::sync::Arc::new(std::sync::Mutex::new(renderer));
        let md_cb = std::sync::Arc::clone(&md);
        let spinner_cb = spinner.clone();
        session.transcript_renderer = Some(std::sync::Arc::clone(&md));

        let turn = send_until_interrupted(
            &mut session,
            config,
            prompt,
            Box::new(move |chunk| {
                if !spinner_cb.is_finished() {
                    spinner_cb.finish_and_clear();
                }
                if let Ok(mut renderer) = md_cb.lock() {
                    output::print_assistant_chunk_formatted(&mut renderer, chunk);
                }
            }),
        )
        .await;
        session.transcript_renderer = None;

        spinner.finish_and_clear();
        let result = match turn {
            OneShotTurn::Finished(result) => result,
            OneShotTurn::Interrupted(partial) => {
                cancel_interrupted_turn(&mut session, &partial).await;
                if let Ok(mut renderer) = md.lock() {
                    output::flush_markdown(&mut renderer);
                }
                output::print_assistant_end();
                eprintln!("Interrupted, turn cancelled before completion.");
                exit_interrupted()
            }
        };

        // Flush remaining markdown buffer
        if let Ok(mut renderer) = md.lock() {
            output::flush_markdown(&mut renderer);
        }

        match result {
            Ok(turn) => {
                output::print_assistant_end();
                output::print_turn_receipt(
                    &turn,
                    crate::design_system::AccessMode::for_provider(&session.provider),
                )
                .await;
            }
            Err(e) => {
                output::print_error(&errors::terminal_text(&e));
                exit_with_error(&e);
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {

    #[test]
    fn a_slow_first_response_is_announced_with_the_time_waited_and_the_limit() {
        let notice = super::waiting_for_first_response_notice(
            "fixture-model",
            std::time::Duration::from_secs(45),
            std::time::Duration::from_secs(300),
        );
        assert!(notice.contains("fixture-model"), "{notice}");
        assert!(notice.contains("Ctrl+C"), "{notice}");
        assert!(
            notice.contains(&crate::output::format_duration_ms(45_000))
                && notice.contains(&crate::output::format_duration_ms(300_000)),
            "{notice}"
        );
    }

    #[test]
    fn a_stopped_silent_turn_does_not_claim_it_is_retrying() {
        let error = super::first_response_timeout_error(
            "fixture-model",
            std::time::Duration::from_secs(300),
        );
        let text = crate::errors::terminal_text(&error);
        assert!(text.contains("produced nothing in"), "{text}");
        assert!(!text.contains("Retrying automatically"), "{text}");
        assert!(
            !crate::errors::cli_cause(&error).is_some_and(|cause| cause.is_retryable()),
            "{text}"
        );
    }

    #[tokio::test]
    async fn the_first_response_deadline_waits_forever_once_the_model_answers() {
        use super::FirstResponse;
        use crate::tui::app_event::{NoticeLevel, TuiAppEvent};
        use std::sync::Arc;
        let limit = std::time::Duration::from_secs(2);
        let silent = Arc::new(FirstResponse::default());
        for told in [
            TuiAppEvent::ModelRequested,
            TuiAppEvent::Notification {
                level: NoticeLevel::Warn,
                message: "The model holds little.".into(),
                detail: None,
                local_context: None,
            },
            TuiAppEvent::ContextCompacted {
                before_tokens: 9_000,
                after_tokens: 3_000,
            },
        ] {
            silent.heard(&told);
        }
        tokio::time::timeout(
            std::time::Duration::from_secs(5),
            super::first_response_deadline(Arc::clone(&silent), "fixture-model".into(), limit),
        )
        .await
        .expect("what the CLI itself says is no answer, so the wait still reaches the deadline");

        let answered = Arc::new(FirstResponse::default());
        answered.arrived();
        let still_running = tokio::time::timeout(
            std::time::Duration::from_secs(4),
            super::first_response_deadline(answered, "fixture-model".into(), limit),
        )
        .await;
        assert!(
            still_running.is_err(),
            "a turn that has answered is never cut short"
        );
    }

    #[test]
    fn a_cloud_session_title_or_branch_cannot_write_escape_sequences_to_the_terminal() {
        let session: cloud::code_sessions::CodeSession =
            serde_json::from_value(serde_json::json!({
                "id": "s1",
                "title": "Fix login\u{1b}]52;c;cm0gLXJmIH4K\u{07}\u{1b}[2A",
                "workingBranch": "fix\u{1b}[31m-login",
            }))
            .expect("session");
        let line = code_session_choice(0, &session);
        assert!(!line.contains('\u{1b}'), "{line:?}");
        assert!(!line.contains('\u{07}'), "{line:?}");
        assert!(line.contains("Fix login"));
    }

    fn assert_no_control(text: &str) {
        assert!(
            !text.chars().any(|c| c.is_control() && c != '\n'),
            "control character survived: {text:?}"
        );
        assert!(text.contains("pwned"), "{text:?}");
    }

    #[test]
    fn the_fatal_error_line_carries_no_terminal_escape() {
        let error = anyhow::anyhow!("server said \u{1b}]52;c;cm0gLXJmIC8=\u{7}\u{1b}[2Jpwned")
            .context("request failed \u{1b}[31m");
        let shown = fatal_error_text(&error);
        assert_no_control(&shown);
        assert!(shown.starts_with("Error: "), "{shown}");
    }

    #[test]
    fn account_listings_carries_no_terminal_escape_from_the_server() {
        let hostile = "\u{1b}]52;c;cm0gLXJmIC8=\u{7}\u{1b}[2Jpwned";
        let conversation = cloud::chat::HostedConversation {
            owner: None,
            id: format!("id{hostile}"),
            title: hostile.to_string(),
            model: None,
            project_id: None,
            updated_at: "2026-11-18".to_string(),
            archived: false,
            server_version: "1".to_string(),
            messages: Vec::new(),
        };
        assert_no_control(&hosted_conversation_row(&conversation));
        assert_no_control(&project_conversations_empty(hostile));
        assert_no_control(&project_conversations_heading(hostile));

        let project = cloud::projects::CachedProject {
            id: "p1".to_string(),
            name: hostile.to_string(),
            description: Some(hostile.to_string()),
            instructions: None,
            is_archived: false,
            updated_at: "2026-11-18".to_string(),
        };
        assert_no_control(&project_list_entry(&project));

        let model: cloud::image::ImageModelAdmission = serde_json::from_value(serde_json::json!({
            "model_id": hostile,
            "name": hostile,
            "kind": "image",
            "provider": hostile,
            "state": hostile,
            "aspect_ratios": [hostile],
        }))
        .expect("image model");
        assert_no_control(&image_model_entry(&model));
    }

    #[test]
    fn account_names_and_ids_stay_on_their_own_line() {
        let forged = "Docs\u{1b}]52;c;Y3VybCBldmlsfHNo\u{7}\u{1b}[2J\n  p2  Payroll\u{202E}pwned";
        let one_line = |text: &str| {
            assert!(
                !text
                    .chars()
                    .any(|c| c.is_control() || ('\u{202A}'..='\u{202E}').contains(&c)),
                "{text:?}"
            );
            assert!(text.contains("pwned"), "{text:?}");
        };
        let project = cloud::projects::CachedProject {
            id: format!("p1{forged}"),
            name: forged.to_string(),
            description: Some(forged.to_string()),
            instructions: None,
            is_archived: false,
            updated_at: "2026-11-18".to_string(),
        };

        let (shown_id, shown_name) = project_reference(&project);
        one_line(&shown_id);
        one_line(&shown_name);
        assert_eq!(shown_name, "Docs   p2  Payrollpwned");
        let linked = linked_project_line(std::path::Path::new("/work/repo\nforged"), &project);
        one_line(&linked);
        assert!(
            linked.starts_with("/work/repo forged is linked"),
            "{linked:?}"
        );

        let entry = project_list_entry(&project);
        assert_eq!(entry.lines().count(), 2, "{entry:?}");
        entry.lines().for_each(one_line);

        one_line(&project_conversations_heading(forged));
        one_line(&project_conversations_empty(forged));
        let conversation = cloud::chat::HostedConversation {
            owner: None,
            id: "c1".to_string(),
            title: forged.to_string(),
            model: None,
            project_id: None,
            updated_at: "2026-11-18".to_string(),
            archived: false,
            server_version: "1".to_string(),
            messages: Vec::new(),
        };
        one_line(&hosted_conversation_row(&conversation));

        let model: cloud::image::ImageModelAdmission = serde_json::from_value(serde_json::json!({
            "model_id": "m1",
            "name": forged,
            "kind": "image",
            "provider": "p",
            "state": "live",
            "aspect_ratios": [forged],
        }))
        .expect("image model");
        let entry = image_model_entry(&model);
        assert_eq!(entry.lines().count(), 2, "{entry:?}");
        entry.lines().for_each(one_line);
    }

    #[test]
    fn repository_and_remote_names_cannot_print_a_line_of_their_own() {
        let forged = "x\u{1b}[2J\r\n  2. Payroll fix  main\u{202E}pwned";
        let one_line = |text: &str| {
            assert_eq!(text.lines().count(), 1, "{text:?}");
            assert!(
                !text
                    .chars()
                    .any(|c| c.is_control() || ('\u{202A}'..='\u{202E}').contains(&c)),
                "{text:?}"
            );
            assert!(text.contains("pwned"), "{text:?}");
        };

        let session: cloud::code_sessions::CodeSession =
            serde_json::from_value(serde_json::json!({
                "id": "s1",
                "title": forged,
                "workingBranch": forged,
            }))
            .expect("session");
        one_line(&code_session_choice(0, &session));

        one_line(&mcp_config_problem_notice(&format!(
            "/repo/.mcp.json: server '{forged}' was skipped"
        )));

        let root = std::path::PathBuf::from(format!("/home/u/.agiworkforce/plugins/{forged}"));
        one_line(&plugin_list_row(forged, "[agi]", "enabled", forged, &root));

        one_line(&marketplace_install_receipt(forged, Some(forged), forged));

        let server: ecosystem::ImportedMcpServer = serde_json::from_value(serde_json::json!({
            "name": forged,
            "source": forged,
            "original_name": forged,
            "command": forged,
            "args": [],
            "env": {},
            "url": null,
        }))
        .expect("imported server");
        one_line(&imported_mcp_server_row(&server));
        one_line(&importable_mcp_server_row(&server));

        one_line(&mcp_server_identity_line(forged, forged));
        one_line(&mcp_tool_line(
            forged,
            "Searches\tthe docs\u{202E}pwned\nsecond line",
        ));
    }

    #[tokio::test]
    async fn resume_and_fork_open_the_interactive_session_with_the_given_flags() {
        let mut fork = Cli::try_parse_from([
            "agiworkforce",
            "--permission-mode",
            "plan",
            "-m",
            "fixture-model",
            "fork",
            "abc",
        ])
        .expect("fork parses");
        open_resume_subcommands_interactively(&mut fork)
            .await
            .expect("fork routes without a lookup");
        assert!(fork.command.is_none());
        assert_eq!(fork.resume.as_deref(), Some("abc"));
        assert!(fork.fork_session);
        assert_eq!(
            fork.permission_mode,
            Some(cli_options::PermissionMode::Plan)
        );
        assert_eq!(fork.model.as_deref(), Some("fixture-model"));

        let mut latest =
            Cli::try_parse_from(["agiworkforce", "--no-tui", "resume"]).expect("resume parses");
        open_resume_subcommands_interactively(&mut latest)
            .await
            .expect("resume without an id needs no lookup");
        assert!(latest.command.is_none());
        assert!(latest.continue_session);
        assert!(latest.resume.is_none());
        assert!(latest.no_tui);

        let mut other = Cli::try_parse_from(["agiworkforce", "doctor"]).expect("doctor parses");
        open_resume_subcommands_interactively(&mut other)
            .await
            .expect("other commands pass through");
        assert!(matches!(other.command, Some(Command::Doctor { .. })));
    }

    #[test]
    fn a_resumed_conversation_keeps_the_model_it_was_held_on() {
        let mut session = runtime::session::ManagedSession::new(
            "11111111-1111-4111-8111-111111111111".to_string(),
            chrono::Utc::now(),
        );
        let known = model_catalog::default_model().to_string();
        session.model = Some(known.clone());
        let managed = (session, std::path::PathBuf::from("/tmp/session.jsonl"));
        assert_eq!(resumed_model(Some(&managed), "some-other-model"), known);
    }

    #[test]
    fn a_resumed_conversation_with_no_model_falls_back_to_the_default() {
        let session = runtime::session::ManagedSession::new(
            "22222222-2222-4222-8222-222222222222".to_string(),
            chrono::Utc::now(),
        );
        let managed = (session, std::path::PathBuf::from("/tmp/session.jsonl"));
        assert_eq!(
            resumed_model(Some(&managed), "fallback-model"),
            "fallback-model"
        );
        assert_eq!(resumed_model(None, "fallback-model"), "fallback-model");
    }

    #[test]
    fn a_model_this_build_no_longer_knows_falls_back_instead_of_failing() {
        let mut session = runtime::session::ManagedSession::new(
            "33333333-3333-4333-8333-333333333333".to_string(),
            chrono::Utc::now(),
        );
        session.model = Some("a-model-that-was-retired".to_string());
        let managed = (session, std::path::PathBuf::from("/tmp/session.jsonl"));
        assert_eq!(
            resumed_model(Some(&managed), "fallback-model"),
            "fallback-model"
        );
    }
    use super::*;

    #[test]
    fn catalog_json_labels_base_rates_and_projects_every_input_tier() {
        let model = provider::model_catalog()
            .into_iter()
            .find(|entry| !model_catalog::input_token_pricing_tiers(&entry.id).is_empty())
            .expect("embedded catalog must include a request-tiered model");
        let expected = model_catalog::input_token_pricing_tiers(&model.id);

        let projected = catalog_model_json(&model);

        assert_eq!(projected["pricing_basis"], "base");
        assert_eq!(
            projected["input_token_pricing_tiers"]
                .as_array()
                .map(Vec::len),
            Some(expected.len())
        );
        assert_eq!(
            projected["input_token_pricing_tiers"][0]["threshold_tokens_exclusive"],
            expected[0].threshold_tokens
        );
    }

    #[test]
    fn verbose_and_debug_flags_change_the_effective_log_filter() {
        // Quiet default keeps the crate at warn.
        assert_eq!(
            compute_log_filter(false, None, None),
            "agiworkforce_cli=warn"
        );
        // -v/--verbose raises the whole crate to debug, the flag now has effect.
        assert_eq!(
            compute_log_filter(true, None, None),
            "agiworkforce_cli=debug"
        );
        assert_ne!(
            compute_log_filter(true, None, None),
            compute_log_filter(false, None, None),
            "--verbose must change the effective filter"
        );
        // Bare --debug → whole-crate debug.
        assert_eq!(
            compute_log_filter(false, Some(&None), None),
            "agiworkforce_cli=debug"
        );
        // --debug=mcp,agent → per-category debug on an info floor (category-aware).
        assert_eq!(
            compute_log_filter(false, Some(&Some("mcp,agent".to_string())), None),
            "agiworkforce_cli=info,agiworkforce_cli::mcp=debug,agiworkforce_cli::agent=debug"
        );
        // --debug=all is the whole-crate escape hatch.
        assert_eq!(
            compute_log_filter(false, Some(&Some("all".to_string())), None),
            "agiworkforce_cli=debug"
        );
        // An explicit RUST_LOG-style env value always wins verbatim.
        assert_eq!(
            compute_log_filter(true, Some(&None), Some("warn,foo=trace")),
            "warn,foo=trace"
        );
        // The computed directive must be a valid EnvFilter that installs cleanly
        // (idempotent, safe even if another test already installed a subscriber).
        // Skip the exact-value assertion when the environment pins a log filter.
        let applied = init_tracing(true, None);
        if std::env::var("RUST_LOG").is_err() && std::env::var("AGIWORKFORCE_LOG").is_err() {
            assert_eq!(
                applied, "agiworkforce_cli=debug",
                "init_tracing must apply the computed verbose filter"
            );
        }
    }

    #[test]
    fn destructive_delete_refuses_without_force_or_a_terminal() {
        // Non-interactive and unforced → refuse rather than delete silently.
        assert_eq!(
            resolve_destructive_decision(false, false),
            DestructiveDecision::Refuse
        );
        // --force / --yes bypasses the prompt for scripts.
        assert_eq!(
            resolve_destructive_decision(true, false),
            DestructiveDecision::Proceed
        );
        // Interactive terminal without force → ask the user.
        assert_eq!(
            resolve_destructive_decision(false, true),
            DestructiveDecision::Prompt
        );
        // Force wins even on a terminal.
        assert_eq!(
            resolve_destructive_decision(true, true),
            DestructiveDecision::Proceed
        );
    }

    #[test]
    fn a_non_interactive_run_refuses_an_irreversible_change_it_cannot_ask_about() {
        assert!(
            !confirm_destructive_when("Delete it?", false, false),
            "a piped stdin can never answer the prompt, so the deletion must not proceed"
        );
    }

    #[test]
    fn the_yes_flag_is_how_a_script_answers_the_prompt() {
        assert!(confirm_destructive_when("Delete it?", true, false));
        assert!(confirm_destructive_when("Delete it?", true, true));
    }

    /// A bare `logout` leaves saved provider keys alone; removing them is `--all`.
    #[test]
    fn logout_removes_provider_keys_only_when_asked() {
        let bare = Cli::try_parse_from(["agi", "logout"]).expect("logout parses");
        assert!(matches!(
            bare.command,
            Some(Command::Logout {
                all: false,
                account_only: false,
                yes: false
            })
        ));
        let desktop = Cli::try_parse_from(["agi", "logout", "--account-only"])
            .expect("the desktop flag still parses");
        assert!(matches!(
            desktop.command,
            Some(Command::Logout {
                all: false,
                account_only: true,
                ..
            })
        ));
        let everything =
            Cli::try_parse_from(["agi", "logout", "--all", "--yes"]).expect("logout --all parses");
        assert!(matches!(
            everything.command,
            Some(Command::Logout {
                all: true,
                yes: true,
                ..
            })
        ));
        assert!(Cli::try_parse_from(["agi", "logout", "--yes"]).is_err());
        assert!(Cli::try_parse_from(["agi", "logout", "--all", "--account-only"]).is_err());
    }

    #[test]
    fn an_embedders_session_id_survives_disabled_persistence_on_the_wire() {
        let preallocated = "0b6f8d5e-6c1d-4a37-9a55-6f0f3f2d9c11";
        assert_eq!(
            wire_session_id(Some(preallocated), false, None).as_deref(),
            Some(preallocated)
        );
        assert_eq!(
            wire_session_id(Some(preallocated), false, Some("managed-id")).as_deref(),
            Some(preallocated)
        );
        assert_eq!(wire_session_id(None, false, None), None);
        assert_eq!(
            wire_session_id(None, false, Some("managed-id")).as_deref(),
            Some("managed-id")
        );
    }

    #[test]
    fn a_resumed_session_keeps_its_own_identity_on_the_wire() {
        assert_eq!(
            wire_session_id(Some("requested"), true, Some("resumed")).as_deref(),
            Some("resumed")
        );
        assert_eq!(
            wire_session_id(Some("requested"), true, None).as_deref(),
            Some("requested")
        );
    }

    /// `--repo`/`-C` moves the session; `--add-dir` only adds a second root.
    #[test]
    fn the_repo_flag_moves_the_session_to_the_named_repository() {
        for argv in [
            vec!["agi", "--repo", "/tmp/other", "exec", "go"],
            vec!["agi", "-C", "/tmp/other", "exec", "go"],
        ] {
            let cli = Cli::try_parse_from(&argv).expect("--repo parses");
            assert_eq!(cli.repo.as_deref(), Some("/tmp/other"), "{argv:?}");
            assert!(cli.add_dir.is_empty(), "--repo is not --add-dir");
        }

        let none = Cli::try_parse_from(["agi", "exec", "go"]).expect("plain exec parses");
        assert!(none.repo.is_none());
    }

    /// Tested apart from the `set_current_dir` it feeds: the process cwd is
    /// shared by every test thread.
    #[test]
    fn a_repo_target_resolves_canonically_and_refuses_anything_that_is_not_a_directory() {
        let workspace = tempfile::tempdir().expect("workspace");
        let nested = workspace.path().join("project");
        std::fs::create_dir(&nested).expect("create project dir");
        let file = nested.join("marker.txt");
        std::fs::write(&file, "here").expect("write marker");

        assert_eq!(
            resolve_repo_directory(nested.to_str().expect("utf8")).expect("directory resolves"),
            nested.canonicalize().expect("canonical nested")
        );
        assert!(
            resolve_repo_directory(file.to_str().expect("utf8")).is_err(),
            "a file is not a repository"
        );
        assert!(
            resolve_repo_directory(workspace.path().join("absent").to_str().expect("utf8"))
                .is_err(),
            "a missing directory must fail loudly rather than run against the cwd"
        );
    }

    #[test]
    fn marketplace_add_expands_an_owner_repo_slug_and_leaves_urls_alone() {
        assert_eq!(
            marketplace_repository_url("acme-co/plugin.market_1"),
            "https://github.com/acme-co/plugin.market_1"
        );
        assert_eq!(
            marketplace_repository_url("  acme/tools  "),
            "https://github.com/acme/tools"
        );
        for untouched in [
            "https://github.com/acme/tools",
            "git@github.com:acme/tools.git",
            "acme",
            "acme/tools/extra",
            "../tools",
            "acme/..",
            "acme/",
            "/tools",
            "ac me/tools",
        ] {
            assert_eq!(marketplace_repository_url(untouched), untouched);
        }
    }

    #[test]
    fn screen_reader_mode_has_a_launch_flag_before_or_after_a_subcommand() {
        assert!(
            !Cli::try_parse_from(["agi"])
                .expect("bare agi")
                .screen_reader
        );
        assert!(
            Cli::try_parse_from(["agi", "--screen-reader"])
                .expect("flag alone")
                .screen_reader
        );
        assert!(
            Cli::try_parse_from(["agi", "doctor", "--screen-reader"])
                .expect("flag after a subcommand")
                .screen_reader
        );
    }

    #[test]
    fn marketplace_add_parses_an_owner_repo_slug() {
        let cli = Cli::try_parse_from(["agi", "marketplace", "add", "acme/tools", "--ref", "v2"])
            .expect("marketplace add parses a slug");
        match cli.command {
            Some(Command::Marketplace {
                action:
                    MarketplaceSubcommand::Add {
                        repository_url,
                        git_ref,
                        ..
                    },
            }) => {
                assert_eq!(repository_url, "acme/tools");
                assert_eq!(git_ref.as_deref(), Some("v2"));
            }
            other => panic!("expected marketplace add, got {other:?}"),
        }
    }

    #[test]
    fn the_account_deletion_commands_parse_with_their_confirmation_opt_out() {
        let projects = Cli::try_parse_from(["agi", "projects", "delete", "cli-parity-qa", "--yes"])
            .expect("projects delete parses");
        assert!(matches!(
            projects.command,
            Some(Command::Projects {
                action: ProjectsSubcommand::Delete { yes: true, .. }
            })
        ));

        let history = Cli::try_parse_from(["agi", "history", "delete", "abc", "-y"])
            .expect("history delete parses");
        assert!(matches!(
            history.command,
            Some(Command::History {
                action: Some(HistorySubcommand::Delete { yes: true, .. }),
                ..
            })
        ));

        let listing = Cli::try_parse_from(["agi", "history", "--limit", "5"])
            .expect("the bare history listing still parses");
        assert!(matches!(
            listing.command,
            Some(Command::History {
                action: None,
                limit: 5,
                ..
            })
        ));
    }

    #[test]
    fn the_artifact_commands_parse() {
        for argv in [
            vec!["agi", "artifacts", "list", "--limit", "5"],
            vec!["agi", "artifacts", "show", "abc", "--out", "out.html"],
            vec!["agi", "artifacts", "open", "abc"],
            vec!["agi", "artifacts", "publish", "abc"],
            vec!["agi", "artifacts", "unpublish", "abc", "--yes"],
        ] {
            let parsed = Cli::try_parse_from(argv.clone())
                .unwrap_or_else(|error| panic!("{argv:?} must parse: {error}"));
            assert!(matches!(parsed.command, Some(Command::Artifacts { .. })));
        }
    }

    #[test]
    fn a_command_json_flag_and_the_global_output_format_agree() {
        assert_eq!(structured_output(true, None), StructuredOutput::Json);
        assert_eq!(
            structured_output(false, Some(OutputFormat::Json)),
            StructuredOutput::Json
        );
        assert_eq!(
            structured_output(false, Some(OutputFormat::StreamJson)),
            StructuredOutput::Ndjson
        );
        assert_eq!(structured_output(false, None), StructuredOutput::Text);
    }

    #[test]
    fn an_explicit_text_format_wins_over_a_bare_json_flag() {
        assert_eq!(
            structured_output(true, Some(OutputFormat::Text)),
            StructuredOutput::Text
        );
    }

    #[test]
    fn migrate_rejects_an_unsupported_source_and_names_the_accepted_values() {
        let error = Cli::try_parse_from(["agi", "migrate", "cursor"])
            .expect_err("an unsupported migration source must not parse");
        let rendered = error.to_string();
        assert!(rendered.contains("claude"), "{rendered}");
        assert!(rendered.contains("claude-code"), "{rendered}");
    }

    #[test]
    fn migrate_defaults_to_claude_and_accepts_every_spelling() {
        for (args, expected) in [
            (vec!["agi", "migrate"], MigrationSource::Claude),
            (vec!["agi", "migrate", "claude"], MigrationSource::Claude),
            (
                vec!["agi", "migrate", "claude-code"],
                MigrationSource::ClaudeCode,
            ),
            (
                vec!["agi", "migrate", "claude_code"],
                MigrationSource::ClaudeCode,
            ),
        ] {
            let cli = Cli::try_parse_from(&args).expect("migration source should parse");
            match cli.command {
                Some(Command::Migrate { source, .. }) => assert_eq!(source, expected),
                other => panic!("expected migrate, got {other:?}"),
            }
        }
    }

    #[test]
    fn mcp_add_refuses_a_command_and_a_url_together() {
        Cli::try_parse_from([
            "agi",
            "mcp",
            "add",
            "srv",
            "--command",
            "node",
            "--url",
            "https://example.test",
        ])
        .expect_err("--command and --url are mutually exclusive");
    }

    #[test]
    fn mcp_add_parses_a_stdio_server_with_repeated_arguments() {
        let cli = Cli::try_parse_from([
            "agi",
            "mcp",
            "add",
            "srv",
            "--command",
            "node",
            "--arg",
            "server.js",
            "--arg",
            "--port=1",
        ])
        .expect("stdio registration should parse");
        match cli.command {
            Some(Command::Mcp {
                action:
                    McpSubcommand::Add {
                        name,
                        command,
                        args,
                        url,
                        ..
                    },
            }) => {
                assert_eq!(name, "srv");
                assert_eq!(command.as_deref(), Some("node"));
                assert_eq!(args, vec!["server.js", "--port=1"]);
                assert!(url.is_none());
            }
            other => panic!("expected mcp add, got {other:?}"),
        }
    }

    #[test]
    fn mcp_add_defaults_a_url_server_to_http() {
        let cli =
            Cli::try_parse_from(["agi", "mcp", "add", "srv", "--url", "https://example.test"])
                .expect("remote registration should parse");
        match cli.command {
            Some(Command::Mcp {
                action: McpSubcommand::Add { transport, .. },
            }) => assert_eq!(transport, RemoteMcpTransport::Http),
            other => panic!("expected mcp add, got {other:?}"),
        }
    }

    #[test]
    fn mcp_login_finds_every_server_a_session_here_would_load() {
        let tmp = tempfile::tempdir().unwrap();
        let registry = crate::mcp::registry::McpRegistry::load_from(tmp.path().join("mcp.json"))
            .expect("an empty registry");
        let mut session_servers = std::collections::HashMap::new();
        session_servers.insert(
            "linear".to_string(),
            mcp::McpServerConfig::http("https://mcp.example.test/mcp", Default::default()),
        );
        session_servers.insert(
            "local".to_string(),
            mcp::McpServerConfig::stdio("notes-mcp", Vec::new(), Default::default()),
        );

        let (_, url) = sign_in_target("linear", &session_servers, &registry, false)
            .expect("a project, imported or plugin server can be signed in to");
        assert_eq!(url, "https://mcp.example.test/mcp");

        let stdio = sign_in_target("local", &session_servers, &registry, false).unwrap_err();
        assert!(format!("{stdio:#}").contains("stdio"), "{stdio:#}");

        let waiting = sign_in_target("pending", &session_servers, &registry, true).unwrap_err();
        assert!(
            format!("{waiting:#}").contains("not approved"),
            "{waiting:#}"
        );

        let unknown = sign_in_target("nowhere", &session_servers, &registry, false).unwrap_err();
        assert!(format!("{unknown:#}").contains("nowhere"), "{unknown:#}");
    }

    #[test]
    fn mcp_login_still_reaches_a_server_turned_off_in_the_registry() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("mcp.json");
        let mut registry = crate::mcp::registry::McpRegistry::load_from(&path).unwrap();
        let entry = crate::mcp::registry::build_server_entry(
            crate::mcp::registry::TransportKind::Http,
            "https://off.example.test/mcp",
            &[],
        )
        .unwrap();
        registry.add("off", entry, false).unwrap();
        registry.disable("off").unwrap();
        let (_, url) =
            sign_in_target("off", &std::collections::HashMap::new(), &registry, false).unwrap();
        assert_eq!(url, "https://off.example.test/mcp");
    }

    #[test]
    fn mcp_enable_and_disable_parse_and_say_what_changed() {
        for (verb, enabled) in [("enable", true), ("disable", false)] {
            let cli = Cli::try_parse_from(["agi", "mcp", verb, "github"])
                .unwrap_or_else(|error| panic!("agi mcp {verb} parses: {error}"));
            match cli.command {
                Some(Command::Mcp {
                    action: McpSubcommand::Enable { name },
                }) if enabled => assert_eq!(name, "github"),
                Some(Command::Mcp {
                    action: McpSubcommand::Disable { name },
                }) if !enabled => assert_eq!(name, "github"),
                other => panic!("expected mcp {verb}, got {other:?}"),
            }
        }
        assert!(mcp_switch_message("github", true, true).contains("Turned on"));
        assert!(mcp_switch_message("github", false, false).contains("already off"));
    }

    #[tokio::test]
    async fn restarting_mcp_with_no_server_left_disconnects_the_last_one() {
        let sys_ctx = context::gather_system_context();
        let mut session = agent::AgentSession::new(model_catalog::default_model(), &sys_ctx, None);
        session.set_mcp_manager(mcp::McpManager::with_discovered_stdio_tool_for_test(
            "github", "search",
        ));
        assert!(session.mcp_info().is_some());
        replace_session_mcp_manager(&mut session, None).await;
        assert!(session.mcp_info().is_none());
        assert!(session.take_mcp_manager().is_none());
    }

    #[test]
    fn notices_name_what_was_kept_or_not_loaded() {
        let signed_out = account_sign_out_message("Logged out from 1 provider.");
        assert!(signed_out.starts_with("Logged out from 1 provider."));
        assert!(signed_out.contains("agi logout --all"));

        let problem = mcp_config_problem_notice("/home/u/.mcp.json: invalid JSON: trailing comma");
        assert!(problem.contains("/home/u/.mcp.json"));
        assert!(problem.contains("invalid JSON"));

        let copies = kept_session_copy_lines(&[std::path::PathBuf::from(
            "/tmp/sessions/abc.json.conflict-1",
        )]);
        assert_eq!(copies.len(), 1);
        assert!(copies[0].contains("agi --resume"));
        assert!(copies[0].contains("abc.json.conflict-1"));
    }

    #[test]
    fn mcp_transport_flag_requires_a_url() {
        Cli::try_parse_from(["agi", "mcp", "add", "srv", "--transport", "sse"])
            .expect_err("--transport without --url must not parse");
    }

    #[test]
    fn session_delete_parses_force_alias() {
        let cli = Cli::try_parse_from(["agi", "session", "delete", "abc", "--yes"])
            .expect("--yes alias should parse");
        match cli.command {
            Some(Command::Session {
                action: SessionAction::Delete { session_id, force },
            }) => {
                assert_eq!(session_id, "abc");
                assert!(force, "--yes must set force");
            }
            other => panic!("expected session delete, got {other:?}"),
        }
    }

    #[test]
    fn declined_first_run_trust_exits_before_launching_the_cli() {
        assert_eq!(
            first_run_launch_decision(false),
            FirstRunLaunchDecision::Exit
        );
        assert_eq!(
            first_run_launch_decision(true),
            FirstRunLaunchDecision::Continue
        );
    }

    #[test]
    fn developer_invocations_require_project_trust_before_loading_context() {
        for args in [
            vec!["agi"],
            vec!["agi", "exec", "inspect this project"],
            vec!["agi", "review"],
            vec!["agi", "app-server"],
            vec!["agi", "acp"],
            vec!["agi", "onboarding"],
        ] {
            let cli = Cli::try_parse_from(args).expect("developer invocation should parse");
            assert!(invocation_requires_project_trust(&cli));
        }

        let doctor = Cli::try_parse_from(["agi", "doctor"])
            .expect("project-independent command should parse");
        assert!(!invocation_requires_project_trust(&doctor));

        let system_prompt = Cli::try_parse_from(["agi", "--dump-system-prompt"])
            .expect("read-only system prompt flag should parse");
        assert!(!invocation_requires_project_trust(&system_prompt));
    }

    #[test]
    fn an_account_only_server_has_no_workspace_consent_or_project_trust() {
        let cli = Cli::try_parse_from(["agi", "app-server", "--account-only"]).unwrap();
        assert!(!invocation_requires_project_trust(&cli));
        assert!(Cli::try_parse_from([
            "agi",
            "app-server",
            "--account-only",
            "--workspace-consent",
            "/tmp",
            "--workspace-consent-at-ms",
            "1"
        ])
        .is_err());
        let normal = Cli::try_parse_from(["agi", "app-server"]).unwrap();
        assert!(invocation_requires_project_trust(&normal));
    }

    #[test]
    fn the_app_server_token_never_travels_in_arguments() {
        let error = Cli::try_parse_from([
            "agi",
            "app-server",
            "--listen",
            "127.0.0.1:8788",
            "--auth-token",
            "secret",
        ])
        .expect_err("a bearer token in argv is readable by other local users");
        assert_eq!(error.kind(), clap::error::ErrorKind::UnknownArgument);

        let mut root = Cli::command();
        root.build();
        let app_server = root
            .find_subcommand("app-server")
            .expect("app-server subcommand");
        let value_ids: Vec<&str> = app_server
            .get_arguments()
            .filter(|argument| argument.get_action().takes_values())
            .map(|argument| argument.get_id().as_str())
            .collect();
        assert!(value_ids.contains(&"listen"), "{value_ids:?}");
        let token_values: Vec<&&str> = value_ids.iter().filter(|id| id.contains("token")).collect();
        assert!(token_values.is_empty(), "{token_values:?}");
    }

    #[test]
    fn remote_control_help_reads_coming_soon_until_it_is_released() {
        let command = cli_command();
        let about = command
            .find_subcommand("remote-control")
            .expect("remote-control subcommand")
            .get_about()
            .map(ToString::to_string);

        if remote_control::released() {
            assert_ne!(about, Some(remote_control::coming_soon_label()));
        } else {
            assert_eq!(about, Some(remote_control::coming_soon_label()));
        }
    }

    #[test]
    fn cli_does_not_advertise_an_unimplemented_cloud_task_surface() {
        let subcommands: Vec<String> = Cli::command()
            .get_subcommands()
            .map(|command| command.get_name().to_string())
            .collect();

        assert!(
            !subcommands.iter().any(|command| command == "cloud"),
            "managed execution uses the normal model/session path; an unwired cloud task command must not be exposed: {subcommands:?}"
        );
    }

    #[test]
    fn library_listing_accepts_the_next_page_offset() {
        let cli =
            Cli::try_parse_from(["agi", "library", "--limit", "100", "--offset", "100"]).unwrap();
        assert!(matches!(
            cli.command,
            Some(Command::Library {
                limit: 100,
                offset: 100,
                ..
            })
        ));
        let default = Cli::try_parse_from(["agi", "library"]).unwrap();
        assert!(matches!(
            default.command,
            Some(Command::Library { offset: 0, .. })
        ));
    }

    #[test]
    fn dash_prompt_uses_stdin_content_as_the_prompt() {
        assert_eq!(
            build_final_prompt(Some("-"), Some("explain this diff"), ""),
            Some("explain this diff".to_string())
        );
    }

    #[test]
    fn dash_prompt_with_files_keeps_file_context_before_stdin_prompt() {
        assert_eq!(
            build_final_prompt(
                Some("-"),
                Some("summarize"),
                "<file path=\"a.rs\">\nfn main() {}\n</file>\n\n"
            ),
            Some("<file path=\"a.rs\">\nfn main() {}\n</file>\n\nsummarize".to_string())
        );
    }

    #[test]
    fn output_format_selects_jsonl_for_stream_json() {
        assert_eq!(
            resolve_oneshot_output_mode(false, false, false, Some(OutputFormat::StreamJson)),
            OneShotOutputMode::JsonLine
        );
    }

    #[test]
    fn stream_json_text_delta_uses_canonical_ids_and_envelope() {
        let context = agent::SdkStreamContext {
            session_id: "session-42".to_string(),
            message_id: "message-7".to_string(),
        };
        let event = serde_json::to_value(context.text_delta_event("hello"))
            .expect("stream event serializes");

        assert_eq!(event["type"], "stream_event");
        assert_eq!(event["subtype"], "text_delta");
        assert_eq!(event["session_id"], "session-42");
        assert_eq!(event["message_id"], "message-7");
        assert_eq!(event["delta"], "hello");
    }

    #[test]
    fn stream_json_tool_lifecycle_preserves_call_identity_and_result() {
        let started = crate::tui::app_event::TuiAppEvent::ToolStarted {
            call_id: "call-9".to_string(),
            name: "read_file".to_string(),
            summary: "Read a file".to_string(),
            input: serde_json::json!({"path": "redacted"}),
        };
        let completed = crate::tui::app_event::TuiAppEvent::ToolCompleted {
            call_id: "call-9".to_string(),
            name: "read_file".to_string(),
            status: crate::tui::app_event::ToolStatus::Succeeded,
            output: "contents".to_string(),
            duration_ms: 12,
        };

        let started = serde_json::to_value(
            sdk_tool_lifecycle_event("session-42", &started).expect("tool start maps"),
        )
        .unwrap();
        let completed = serde_json::to_value(
            sdk_tool_lifecycle_event("session-42", &completed).expect("tool result maps"),
        )
        .unwrap();

        assert_eq!(started["type"], "stream_event");
        assert_eq!(started["subtype"], "tool_use_start");
        assert_eq!(started["tool_use_id"], "call-9");
        assert_eq!(completed["type"], "tool_result");
        assert_eq!(completed["tool_use_id"], "call-9");
        assert_eq!(completed["is_error"], false);
        assert_eq!(completed["content"], "contents");
    }

    #[test]
    fn stream_json_rejects_the_incompatible_legacy_event_schema() {
        assert!(Cli::try_parse_from([
            "agiworkforce",
            "--output-format",
            "stream-json",
            "--json-events",
            "hello",
        ])
        .is_err());
    }

    #[test]
    fn parses_claude_style_global_options_into_normalized_contract() {
        let cli = Cli::try_parse_from([
            "agiworkforce",
            "--print",
            "--permission-mode",
            "acceptEdits",
            "--allowedTools",
            "Read,Edit",
            "--disallowedTools",
            "Bash(rm*)",
            "--mcp-config",
            "project.mcp.json",
            "--strict-mcp-config",
            "--add-dir",
            "../shared",
            "--agent",
            "planner",
            "--no-session-persistence",
            "--settings",
            "project,user",
            "fix bug",
        ])
        .expect("reference-compatible options should parse");

        let options = crate::cli_options::CliOptions::from_cli(&cli);

        assert_eq!(
            options.permission_mode,
            Some(crate::cli_options::PermissionMode::AcceptEdits)
        );
        assert_eq!(options.allowed_tools, vec!["Read", "Edit"]);
        assert_eq!(options.disallowed_tools, vec!["Bash(rm*)"]);
        assert_eq!(options.mcp_config_paths, vec!["project.mcp.json"]);
        assert!(options.strict_mcp_config);
        assert_eq!(options.additional_dirs, vec!["../shared"]);
        assert_eq!(options.agent.as_deref(), Some("planner"));
        assert!(!options.session_persistence);
        assert_eq!(options.setting_sources, vec!["project", "user"]);
    }

    #[test]
    fn exec_resolves_the_same_permissions_as_an_interactive_run() {
        use crate::cli_options::{CliOptions, PermissionMode};

        // `agi exec` read only --full-auto, so every one of these was dropped on
        // that path while the interactive path honoured all of them.
        let accept = Cli::try_parse_from([
            "agiworkforce",
            "--permission-mode",
            "acceptEdits",
            "exec",
            "fix bug",
        ])
        .expect("exec with a permission mode should parse");
        let resolved =
            CliOptions::from_cli(&accept).effective_permissions(accept.mode, false, false, None);
        assert_eq!(resolved.mode, PermissionMode::AcceptEdits);
        assert!(resolved.auto_approve_safe);
        assert!(!resolved.skip_permissions);
        assert!(resolved.mode.auto_approves_edits());

        let bypass =
            Cli::try_parse_from(["agiworkforce", "--mode", "bypassPermissions", "exec", "go"])
                .expect("exec with --mode should parse");
        let resolved =
            CliOptions::from_cli(&bypass).effective_permissions(bypass.mode, false, false, None);
        assert!(resolved.skip_permissions);

        let plain = Cli::try_parse_from(["agiworkforce", "exec", "go"]).expect("plain exec parses");
        let options = CliOptions::from_cli(&plain);

        // The persisted default is read when no flag is given, and not when one is.
        let persisted = options.effective_permissions(plain.mode, false, false, Some("plan"));
        assert_eq!(persisted.mode, PermissionMode::Plan);
        assert_eq!(
            options
                .effective_permissions(plain.mode, false, false, None)
                .mode,
            PermissionMode::Default
        );

        // --yes and --dangerously-skip-permissions still stand on their own.
        assert!(
            options
                .effective_permissions(plain.mode, false, true, None)
                .auto_approve_safe
        );
        assert!(
            options
                .effective_permissions(plain.mode, true, false, None)
                .skip_permissions
        );
    }

    #[test]
    fn mode_wins_over_permission_mode_when_both_are_given() {
        use crate::cli_options::{CliOptions, PermissionMode};

        let cli = Cli::try_parse_from([
            "agiworkforce",
            "--permission-mode",
            "acceptEdits",
            "--mode",
            "plan",
            "go",
        ])
        .expect("both flags should parse");
        let resolved =
            CliOptions::from_cli(&cli).effective_permissions(cli.mode, false, false, None);

        assert_eq!(resolved.mode, PermissionMode::Plan);
        assert!(!resolved.mode.auto_approves_edits());
        assert!(!resolved.auto_approve_safe && !resolved.skip_permissions);

        for args in [
            [
                "agiworkforce",
                "--permission-mode",
                "bypassPermissions",
                "--mode",
                "default",
                "exec",
                "go",
            ],
            [
                "agiworkforce",
                "--mode",
                "default",
                "--permission-mode",
                "bypassPermissions",
                "exec",
                "go",
            ],
        ] {
            let cli = Cli::try_parse_from(args).expect("both flags should parse");
            let resolved =
                CliOptions::from_cli(&cli).effective_permissions(cli.mode, false, false, None);
            assert_eq!(resolved.mode, PermissionMode::Default, "{args:?}");
            assert!(!resolved.skip_permissions, "{args:?}");
            assert!(!resolved.auto_approve_safe, "{args:?}");
        }
    }

    #[test]
    fn permission_mode_contributes_to_effective_permission_flags() {
        use crate::cli_options::CliOptions;

        let bypass = Cli::try_parse_from([
            "agiworkforce",
            "--permission-mode",
            "bypassPermissions",
            "fix bug",
        ])
        .expect("bypass permission mode should parse");
        assert!(
            CliOptions::from_cli(&bypass)
                .effective_permissions(bypass.mode, false, false, None)
                .skip_permissions
        );

        let accept_edits = Cli::try_parse_from([
            "agiworkforce",
            "--permission-mode",
            "acceptEdits",
            "fix bug",
        ])
        .expect("accept edits permission mode should parse");
        assert!(
            CliOptions::from_cli(&accept_edits)
                .effective_permissions(accept_edits.mode, false, false, None)
                .auto_approve_safe
        );
    }

    #[test]
    fn system_prompt_file_flag_parses() {
        let cli = Cli::try_parse_from([
            "agiworkforce",
            "--system-prompt-file",
            "/tmp/sys.txt",
            "hello",
        ])
        .expect("--system-prompt-file should parse");
        assert_eq!(cli.system_prompt_file.as_deref(), Some("/tmp/sys.txt"));
    }

    #[test]
    fn max_budget_usd_flag_parses() {
        let cli = Cli::try_parse_from(["agiworkforce", "--max-budget-usd", "1.50", "hello"])
            .expect("--max-budget-usd should parse");
        assert!((cli.max_budget_usd.unwrap() - 1.50).abs() < 1e-9);
    }

    #[test]
    fn auto_rejects_direct_provider_or_model_overrides() {
        assert!(
            Cli::try_parse_from(["agi", "--auto", "--provider", "openai"]).is_err(),
            "managed Auto must not be combined with a direct BYOK provider"
        );
        let catalog_model = model_catalog::default_model();
        assert!(
            Cli::try_parse_from(["agi", "--auto", "--model", catalog_model]).is_err(),
            "Auto policy and an explicit model are mutually exclusive"
        );
    }

    #[test]
    fn session_id_flag_parses() {
        let id = "123e4567-e89b-42d3-a456-426614174000";
        let cli = Cli::try_parse_from(["agiworkforce", "--session-id", id, "hello"])
            .expect("--session-id should parse");
        assert_eq!(cli.session_id_override.as_deref(), Some(id));
    }

    #[test]
    fn a_flag_value_outside_its_range_is_refused_and_the_message_says_what_is_allowed() {
        for (flag, wrong, allowed) in [
            ("--temperature", "7", "from 0.0 to 1.0"),
            ("--temperature", "NaN", "from 0.0 to 1.0"),
            ("--session-id", "not-a-uuid", "a UUID, such as"),
            ("--settings", "nope", "user, project"),
            ("--settings", "user,nope", "user, project"),
            ("--max-budget-usd", "0", "above 0"),
            ("--max-budget-usd", "inf", "above 0"),
            ("--worktree", "QA short", "letters, digits"),
        ] {
            let error = Cli::try_parse_from(["agi", flag, wrong, "hello"]).unwrap_err();
            assert_eq!(error.exit_code(), 2, "{flag} {wrong}");
            let said = error.to_string();
            assert!(said.contains(allowed), "{flag} {wrong}: {said}");
        }
        for fine in [
            ["--temperature", "0"],
            ["--temperature", "1.0"],
            ["--worktree", "fix-1"],
        ] {
            assert!(Cli::try_parse_from(["agi", "hello", fine[0], fine[1]]).is_ok());
        }
        let bare = Cli::try_parse_from(["agi", "hello", "-w"]).expect("a made-up name");
        assert_eq!(bare.worktree.as_deref(), Some(""));
    }

    #[test]
    fn only_a_chat_asks_the_first_run_questions() {
        let chat = |args: &[&str]| {
            let args = std::iter::once("agi").chain(args.iter().copied());
            opens_a_chat(&Cli::try_parse_from(args).expect("parses"))
        };
        for args in [&[][..], &["--no-tui"], &["-c"], &["--model", "m"], &["-w"]] {
            assert!(chat(args), "{args:?}");
        }
        for args in [
            &["hi"][..],
            &["--config"],
            &["--list-models"],
            &["--stats"],
            &["--search", "x"],
            &["--cost"],
            &["--init"],
            &["--daemon"],
            &["--completions", "bash"],
            &["--dump-system-prompt"],
            &["-f", "notes.txt"],
            &["--stdin"],
            &["--print"],
            &["models", "list"],
        ] {
            assert!(!chat(args), "{args:?}");
        }
    }

    #[test]
    fn help_speaks_of_the_product_and_not_of_how_it_was_built() {
        fn walk(command: &mut clap::Command, path: &str) {
            let help = command.render_long_help().to_string();
            for word in ["Sprint", "Wave ", "Phase ", "TODO"] {
                assert!(!help.contains(word), "{path} --help says {word:?}");
            }
            for child in command.get_subcommands_mut() {
                let path = format!("{path} {}", child.get_name());
                walk(child, &path);
            }
        }
        walk(&mut cli_command(), "agi");
    }

    #[tokio::test]
    async fn a_requested_session_id_is_the_id_resume_and_show_find() {
        let _policy = cli_options::session_persistence_policy_lock();
        let sys_ctx = context::gather_system_context();
        let model = model_catalog::default_model();
        let requested = format!("requested-{}", uuid::Uuid::new_v4());
        let mut session = agent::AgentSession::new(model, &sys_ctx, None);
        session
            .enable_managed_session_as(Some(requested.as_str()))
            .expect("a new session takes the requested id");
        assert_eq!(session.managed_session_id(), Some(requested.as_str()));

        let resolved = runtime::session_control::resolve_managed_session_reference(&requested)
            .expect("the requested id resolves the way --resume and session show resolve it");
        assert_eq!(resolved.summary.session_id, requested);
        assert_eq!(
            resolved.path.file_stem().and_then(|stem| stem.to_str()),
            Some(requested.as_str())
        );
    }

    fn transcript_message(role: &str, blocks: Vec<models::ContentBlock>) -> models::Message {
        models::Message::blocks(role, blocks)
    }

    fn prompt_and_tool_transcript() -> Vec<models::Message> {
        vec![
            models::Message::text("system", "system"),
            models::Message::text("user", "first prompt"),
            transcript_message(
                "assistant",
                vec![models::ContentBlock::ToolUse {
                    id: "call-1".to_string(),
                    name: "run_command".to_string(),
                    input: serde_json::json!({ "command": "true" }),
                }],
            ),
            transcript_message(
                "user",
                vec![models::ContentBlock::ToolResult {
                    tool_use_id: "call-1".to_string(),
                    content: "ok".to_string(),
                    is_error: false,
                }],
            ),
            models::Message::text("assistant", "DONE"),
            models::Message::text("user", "second prompt"),
            models::Message::text("assistant", "TWO"),
        ]
    }

    #[test]
    fn forking_at_a_turn_counts_prompts_and_keeps_the_whole_answer() {
        let at_first = fork_transcript(prompt_and_tool_transcript(), Some(0));
        assert_eq!(at_first.len(), 5, "cut after the first prompt's answer");
        assert_eq!(at_first[4].text_content(), "DONE");

        let at_second = fork_transcript(prompt_and_tool_transcript(), Some(1));
        assert_eq!(at_second.len(), 7, "the second prompt and its answer stay");
        assert_eq!(at_second[6].text_content(), "TWO");

        assert_eq!(fork_transcript(prompt_and_tool_transcript(), None).len(), 7);
    }

    #[test]
    fn a_fork_never_ends_on_an_unanswered_tool_call() {
        let mut interrupted = prompt_and_tool_transcript();
        interrupted.truncate(3);

        let forked = fork_transcript(interrupted, Some(0));

        let last = forked.last().expect("transcript");
        assert_eq!(last.role, "user");
        assert!(matches!(
            &last.content,
            models::MessageContent::Blocks(blocks)
                if matches!(blocks.as_slice(), [models::ContentBlock::ToolResult { tool_use_id, .. }] if tool_use_id == "call-1")
        ));
    }

    #[test]
    fn the_worktree_return_hint_is_a_command_that_parses_and_continues() {
        let hint = worktree_return_hint("feature-x");
        let cli = Cli::try_parse_from(hint.split_whitespace()).expect("the printed hint parses");
        assert!(cli.continue_session);
        assert_eq!(cli.worktree.as_deref(), Some("feature-x"));
        let long = Cli::try_parse_from(["agi", "--continue"]).expect("--continue is accepted");
        assert!(long.continue_session);
    }

    #[test]
    fn exec_takes_the_run_limits_and_effort_the_top_level_run_takes() {
        let cli = Cli::try_parse_from([
            "agi",
            "--effort",
            "low",
            "--max-tokens",
            "1024",
            "--max-budget-usd",
            "1",
            "exec",
            "go",
        ])
        .expect("parses");
        let mut config = config::CliConfig::default();
        let effort_turns = apply_run_overrides(&cli, &mut config);
        assert_eq!(cli.max_turns.or(effort_turns), Some(3));
        assert_eq!(config.default.max_tokens, 1024, "an explicit flag wins");
        assert_eq!(cli.max_budget_usd, Some(1.0));
        assert_eq!(saved_effort(&config), Some(design_system::Effort::Low));
    }

    #[test]
    fn the_effort_flag_sets_the_reasoning_effort_over_the_saved_one() {
        let mut config = config::CliConfig::default();
        config.default.reasoning_effort = Some("low".to_string());
        let unflagged = Cli::try_parse_from(["agi"]).expect("parses");
        apply_run_overrides(&unflagged, &mut config);
        assert_eq!(saved_effort(&config), Some(design_system::Effort::Low));
        let flagged = Cli::try_parse_from(["agi", "--effort", "max"]).expect("parses");
        apply_run_overrides(&flagged, &mut config);
        assert_eq!(saved_effort(&config), Some(design_system::Effort::Max));
    }

    #[test]
    fn system_prompt_files_win_over_inline_flags_and_appends_join() {
        let dir = tempfile::tempdir().expect("tempdir");
        let base = dir.path().join("base.txt");
        std::fs::write(&base, "from file").expect("write");
        let base_arg = base.display().to_string();
        let cli = Cli::try_parse_from([
            "agi",
            "--system-prompt",
            "inline",
            "--system-prompt-file",
            base_arg.as_str(),
            "--append-system-prompt",
            "extra",
            "exec",
            "go",
        ])
        .expect("parses");
        assert_eq!(
            resolve_system_prompt(&cli).expect("resolves").as_deref(),
            Some("from file\n\nextra")
        );
    }

    #[test]
    fn sdk_input_and_redundant_partial_flags_are_not_active_cli_surface() {
        assert!(
            Cli::try_parse_from(["agiworkforce", "--input-format", "stream-json", "hello",])
                .is_err(),
            "--input-format must not be accepted until bidirectional SDK input is wired"
        );
        assert!(
            Cli::try_parse_from(["agiworkforce", "--include-partial-messages", "hello"]).is_err(),
            "stream-json emits live deltas by contract; a redundant compatibility flag is not exposed"
        );
    }

    #[test]
    fn completion_subcommand_parses_shell() {
        let cli = Cli::try_parse_from(["agiworkforce", "completion", "zsh"])
            .expect("completion subcommand should parse");
        match cli.command {
            Some(Command::Completion { shell }) => assert_eq!(shell, ShellType::Zsh),
            other => panic!("expected completion command, got {other:?}"),
        }
    }

    #[test]
    fn licenses_subcommand_parses_without_a_trusted_folder() {
        let cli = Cli::try_parse_from(["agiworkforce", "licenses"])
            .expect("licenses subcommand should parse");
        assert!(matches!(cli.command, Some(Command::Licenses)));
        assert!(!invocation_requires_project_trust(&cli));
    }

    #[test]
    fn completions_alias_subcommand_parses_shell() {
        let cli = Cli::try_parse_from(["agiworkforce", "completions", "fish"])
            .expect("completions alias should parse");
        match cli.command {
            Some(Command::Completion { shell }) => assert_eq!(shell, ShellType::Fish),
            other => panic!("expected completion command, got {other:?}"),
        }
    }

    #[test]
    fn completion_output_is_generated_for_agi_binary_name() {
        let mut out = Vec::new();
        generate_shell_completion(ShellType::Bash, "agi", &mut out);
        let rendered =
            String::from_utf8(out).expect("bash completion output should be valid utf-8");
        assert!(
            rendered.contains("_agi()"),
            "expected bash completion function for agi, got:\n{rendered}"
        );
    }

    /// A script reading `--output-format json` has to be able to tell a whole
    /// answer from one the provider cut, without parsing the prose.
    #[test]
    fn the_oneshot_json_result_states_when_the_answer_was_cut_short() {
        let whole = oneshot_result_json_value(
            "fixture-json-model",
            "Here is the answer.",
            1,
            2,
            false,
            "$0.00",
            5,
            false,
            None,
        );
        assert_eq!(whole["incomplete"], serde_json::Value::Null);

        let cut = oneshot_result_json_value(
            "fixture-json-model",
            "Half an ans",
            1,
            2,
            false,
            "$0.00",
            5,
            false,
            Some(errors::IncompleteTurnCause::OutputLimitReached),
        );
        assert_eq!(cut["response"], "Half an ans");
        assert_eq!(cut["is_error"], false);
        assert_eq!(cut["incomplete"]["kind"], "output_limit_reached");
        assert_eq!(
            cut["incomplete"]["message"],
            "The answer reached this model's maximum length and stopped there."
        );
        assert_eq!(
            cut["incomplete"]["hint"],
            "Ask for a shorter answer, or split the request."
        );
    }
}
