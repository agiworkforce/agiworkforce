//! Pure-text renderers for the parity slash-command overlays.
//!
//! Each function returns a multi-line `String` shaped like the corresponding
//! Claude Code v2.1.128 screen in the 2026-05-13 agent-platform reference
//! capture run (held outside the repository).
//!
//! Until M8 lands a full Ratatui overlay state machine, these renderers are
//! dispatched from `tui::tui_app.rs` as `SlashResult::SystemMessage` and
//! covered by inline snapshot tests so any drift from the captures fails CI.
//!
//! The output is intentionally identical for every render; dynamic content
//! (discovered agents, skills, mcp servers, permission rules) is passed in
//! by the caller so the renderer stays pure and snapshot-friendly.
//!
//! Most renderers are exercised by the inline snapshot tests; some have live
//! dispatch sites in `tui_app.rs`. Items that are structurally complete but not
//! yet wired carry per-item `#[allow(dead_code)]` annotations.

use std::path::Path;

use crate::tui::{display_width, pad_to_cols};

// Sized to fit the common-minimum 80-column terminal: these screens render as
// chat `SystemMessage`s that get a 4-space indent and sit inside the chat block's
// L/R borders, so a wider rule wraps and breaks the layout. 72 + indent + borders
// stays within 80 cols; on wider terminals it reads as a header rule.
const DIVIDER_WIDTH: usize = 72;

fn divider() -> String {
    "─".repeat(DIVIDER_WIDTH)
}

fn frame(title_line: String, body_lines: &[String], footer: &str) -> String {
    let mut out = String::new();
    out.push_str(&divider());
    out.push('\n');
    out.push_str("  ");
    out.push_str(&title_line);
    out.push('\n');
    out.push('\n');
    for line in body_lines {
        out.push_str(line);
        out.push('\n');
    }
    if !body_lines.is_empty() {
        out.push('\n');
    }
    out.push_str("  ");
    out.push_str(footer);
    out
}

/// True when `text` looks like a `frame()`-rendered slash-command "dialog"
/// (an ASCII box opening with the `divider()` rule and closing with a footer
/// hint that mentions `Esc`), as opposed to a plain system message.
///
/// These renderers pre-date the M8 Ratatui overlay state machine (see module
/// docs above): every one of them is dispatched as a plain
/// `SlashResult::SystemMessage` chat entry rather than a real overlay
/// registered with `TuiApp::open_overlay`, so the global key handler has no
/// overlay to intercept `Esc` and instead falls through to the app-quit
/// binding, even though the rendered footer tells the user "Esc to
/// cancel"/"Esc to close"/"Esc to back". Until the real overlay lands, the
/// TUI's `Esc` handler uses this check to dismiss the dialog message instead
/// of quitting. Structural (shape-based) rather than string-matching a
/// specific footer so it covers every `frame()` caller, not just `/mcp` and
/// `/plugin`.
pub fn is_dialog_frame(text: &str) -> bool {
    let mut lines = text.lines();
    match lines.next() {
        Some(first) if first == divider() => {}
        _ => return false,
    }
    text.lines()
        .rev()
        .find(|line| !line.trim().is_empty())
        .map(|footer| footer.contains("Esc"))
        .unwrap_or(false)
}

#[cfg(test)]
mod dialog_frame_tests {
    use super::*;

    #[test]
    fn detects_frame_shaped_dialog_text() {
        let text = frame(
            "Title".to_string(),
            &["  a body line".to_string()],
            "Esc to close",
        );
        assert!(is_dialog_frame(&text));
    }

    #[test]
    fn rejects_plain_system_messages() {
        assert!(!is_dialog_frame("Session forked."));
        assert!(!is_dialog_frame("Switched to gpt (openai)"));
        assert!(!is_dialog_frame(""));
    }

    #[test]
    fn rejects_frame_shaped_text_without_esc_footer() {
        // Defensive: a frame()-shaped block whose footer never mentions Esc
        // should not be treated as a dismissible dialog.
        let text = frame("Title".to_string(), &[], "Enter to confirm");
        assert!(!is_dialog_frame(&text));
    }
}

// ---------------------------------------------------------------------------
// /mcp, scoped server list with status glyphs (captures 602, 603)
// ---------------------------------------------------------------------------

/// One server entry in the rendered list.
#[derive(Debug, Clone)]
pub struct McpServerSummary {
    pub name: String,
    pub status: McpStatus,
    pub tool_count: Option<usize>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(dead_code)] // Disabled / NeedsAuth / Failed constructed only from M7 plugin sources for now.
pub enum McpStatus {
    Connected,
    Disabled,
    NeedsAuth,
    Failed,
    Blocked,
    Starting,
}

impl McpStatus {
    fn glyph(self) -> &'static str {
        match self {
            McpStatus::Connected => "✔ connected",
            McpStatus::Disabled => "◯ disabled",
            McpStatus::NeedsAuth => "△ needs authentication",
            McpStatus::Failed => "✘ failed",
            McpStatus::Blocked => "⊘ blocked by your workspace",
            McpStatus::Starting => "… starting",
        }
    }
}

/// One scope group in the MCP list.
#[derive(Debug, Clone)]
pub struct McpScope {
    pub label: String,
    pub servers: Vec<McpServerSummary>,
}

fn count_of(count: usize, one: &str, many: &str) -> String {
    format!("{count} {}", if count == 1 { one } else { many })
}

pub fn render_mcp_list(scopes: &[McpScope]) -> String {
    let total: usize = scopes.iter().map(|s| s.servers.len()).sum();
    let mut body: Vec<String> = Vec::new();
    body.push(format!("  {}", count_of(total, "server", "servers")));
    body.push(String::new());

    for (i, scope) in scopes.iter().enumerate() {
        body.push(format!("    {}", scope.label));
        for (j, server) in scope.servers.iter().enumerate() {
            let cursor = if i == 0 && j == 0 { "❯ " } else { "  " };
            let tools = match server.tool_count {
                Some(n) if matches!(server.status, McpStatus::Connected) => {
                    format!(" · {}", count_of(n, "tool", "tools"))
                }
                _ => String::new(),
            };
            body.push(format!(
                "  {}{} · {}{}",
                cursor,
                server.name,
                server.status.glyph(),
                tools
            ));
        }
        body.push(String::new());
    }

    let any_failed = scopes
        .iter()
        .flat_map(|scope| &scope.servers)
        .any(|server| matches!(server.status, McpStatus::Failed));
    if any_failed {
        body.push("  ※ Run `agi --debug` to see error logs".to_string());
    }
    body.push(format!(
        "  {} for help",
        crate::usage_summary::web_link("/integrations")
    ));

    frame(
        "Manage MCP servers".to_string(),
        &body,
        "↑↓ to navigate · Enter to confirm · Esc to cancel",
    )
}

/// MCP detail view (capture 603, single server, e.g. "Apify MCP Server").
/// Wired from a future `/mcp <server-name>` arg; currently exercised only by
/// the snapshot tests in this module.
#[allow(dead_code)]
pub fn render_mcp_detail(
    server_name: &str,
    status: McpStatus,
    command: &str,
    args: &[String],
    config_location: &str,
) -> String {
    let mut body = vec![
        format!("  {} MCP Server", capitalize_first(server_name)),
        String::new(),
        format!("    Status:          {}", status.glyph()),
        format!(
            "    Command:         {}",
            if command.is_empty() {
                "(none)"
            } else {
                command
            }
        ),
        format!(
            "    Args:            {}",
            if args.is_empty() {
                "(none)".to_string()
            } else {
                args.join(" ")
            }
        ),
        format!("    Config location: {}", config_location),
        String::new(),
    ];
    if status == McpStatus::Blocked {
        body.push("  Your workspace policy prevents starting this server.".to_string());
    } else {
        let action = match status {
            McpStatus::Disabled => "Enable",
            McpStatus::Connected => "Disable",
            McpStatus::NeedsAuth => "Authenticate",
            McpStatus::Failed => "Retry connection",
            McpStatus::Starting => "Wait for it to connect",
            McpStatus::Blocked => unreachable!(),
        };
        body.push(format!("  ❯ 1. {action}"));
    }
    frame(
        "MCP server".to_string(),
        &body,
        "↑↓ navigate · Enter confirm · Esc back",
    )
}

#[allow(dead_code)]
fn capitalize_first(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        Some(c) => c.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

// ---------------------------------------------------------------------------
// /agents, Agents / Running / Library tabs (captures 619, 620)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AgentsTab {
    /// Overview: running count + library summary.
    Agents,
    Running,
    Library,
}

#[derive(Debug, Clone)]
pub struct AgentSummary {
    pub name: String,
    pub model: String,
    pub source_label: String,
}

/// Renders the three-tab strip with `[Active]` bracket notation for the
/// selected tab, matching Claude Code v2.1.128 captures 619 and 620.
fn agents_tab_strip(tab: AgentsTab) -> String {
    let tabs = [
        ("Agents", AgentsTab::Agents),
        ("Running", AgentsTab::Running),
        ("Library", AgentsTab::Library),
    ];
    tabs.iter()
        .map(|(label, t)| {
            if *t == tab {
                format!("[{}]", label)
            } else {
                label.to_string()
            }
        })
        .collect::<Vec<_>>()
        .join("   ")
}

pub fn render_agents(
    tab: AgentsTab,
    agents: &[AgentSummary],
    running: &[String],
    project_root: Option<&Path>,
) -> String {
    let title_line = agents_tab_strip(tab);

    let project: Vec<&AgentSummary> = agents
        .iter()
        .filter(|a| a.source_label.starts_with("project"))
        .collect();
    let builtin: Vec<&AgentSummary> = agents
        .iter()
        .filter(|a| !a.source_label.starts_with("project"))
        .collect();

    let mut body: Vec<String> = Vec::new();
    match tab {
        AgentsTab::Agents => {
            body.push(format!(
                "  Running subagents:  {}",
                if running.is_empty() {
                    "none".to_string()
                } else {
                    running.len().to_string()
                }
            ));
            body.push(String::new());
            body.push(format!("  Project agents:     {}", project.len()));
            body.push(format!("  Built-in agents:    {}", builtin.len()));
            body.push(String::new());
            body.push("  Use ←/→ to switch to Running or Library tabs.".to_string());
        }
        AgentsTab::Running => {
            if running.is_empty() {
                body.push("  No subagents are currently running.".to_string());
            } else {
                body.push(format!("  {} subagent(s) running", running.len()));
                body.push(String::new());
                for r in running {
                    body.push(format!("    • {}", r));
                }
            }
        }
        AgentsTab::Library => {
            body.push("    Create new agent".to_string());
            body.push(String::new());

            let project_label = project_root
                .map(|p| {
                    format!(
                        "    Project agents ({})",
                        p.join(".agiworkforce").join("agents").display()
                    )
                })
                .unwrap_or_else(|| "    Project agents".to_string());
            body.push(project_label);
            if project.is_empty() {
                body.push("    (none, add .md files with frontmatter to .agiworkforce/agents/, .claude/agents/, or .codex/agents/)".to_string());
            } else {
                for a in &project {
                    body.push(format!("    {} · {}", a.name, a.model));
                }
            }
            body.push(String::new());
            body.push("    Built-in agents (always available)".to_string());
            if builtin.is_empty() {
                body.push("    (none registered)".to_string());
            } else {
                for a in &builtin {
                    body.push(format!("    {} · {}", a.name, a.model));
                }
            }
        }
    }

    frame(
        title_line,
        &body,
        "←/→ switch tabs · ↑↓ navigate · Enter select · Esc close",
    )
}

// ---------------------------------------------------------------------------
// /skills, single screen with project + plugin discovery (capture 621)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub struct SkillSummary {
    pub name: String,
    pub description: String,
}

pub fn render_skills(skills: &[SkillSummary]) -> String {
    let body = if skills.is_empty() {
        vec![
            "  No skills found.".to_string(),
            "  Create skills in .agiworkforce/skills/ or ~/.agiworkforce/skills/.".to_string(),
        ]
    } else {
        let mut b = vec![
            format!("  {} skill(s) available.", skills.len()),
            String::new(),
        ];
        for s in skills {
            b.push(format!(
                "    {} {}",
                pad_to_cols(&s.name, 28),
                s.description
            ));
        }
        b
    };
    frame(
        "Skills".to_string(),
        &body,
        "↑↓ navigate · Enter select · Esc close",
    )
}

// ---------------------------------------------------------------------------
// /permissions, 5-tab overlay (capture 627)
// ---------------------------------------------------------------------------

#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PermissionsTab {
    RecentlyDenied,
    Allow,
    Ask,
    Deny,
    Workspace,
}

pub fn render_permissions(
    tab: PermissionsTab,
    allow: &[String],
    deny: &[String],
    workspace: &[String],
    recently_denied: &[String],
) -> String {
    let title_line = format!(
        "Permissions:  Recently denied   Allow   Ask   Deny   Workspace  (current: {})",
        match tab {
            PermissionsTab::RecentlyDenied => "Recently denied",
            PermissionsTab::Allow => "Allow",
            PermissionsTab::Ask => "Ask",
            PermissionsTab::Deny => "Deny",
            PermissionsTab::Workspace => "Workspace",
        }
    );

    let mut body = vec![
        "  AGI won't ask before using allowed tools.".to_string(),
        "  ╭──────────────────────────────────────────────────────────────────────────────────────────────────────────────╮"
            .to_string(),
        "  │ ⌕ Search…                                                                                                    │"
            .to_string(),
        "  ╰──────────────────────────────────────────────────────────────────────────────────────────────────────────────╯"
            .to_string(),
        String::new(),
        "    1.   Add a new rule…".to_string(),
    ];

    let rules: &[String] = match tab {
        PermissionsTab::Allow => allow,
        PermissionsTab::Deny => deny,
        PermissionsTab::Workspace => workspace,
        PermissionsTab::RecentlyDenied => recently_denied,
        PermissionsTab::Ask => &[],
    };

    if rules.is_empty() {
        body.push("    (no rules in this category)".to_string());
    } else {
        for (i, rule) in rules.iter().enumerate() {
            body.push(format!("    {}.   {}", i + 2, rule));
        }
    }

    frame(title_line, &body, "←/→ tab switch · ↓ return · Esc cancel")
}

// ---------------------------------------------------------------------------
// /plugin, 4-tab overlay (captures 622–625)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PluginTab {
    Discover,
    Installed,
    Marketplaces,
    Errors,
}

#[derive(Debug, Clone)]
pub struct PluginSummary {
    pub name: String,
    pub status_glyph: &'static str,
    pub source_group: PluginGroup,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PluginGroup {
    NeedsAttention,
    Project,
    User,
}

pub fn render_plugin(tab: PluginTab, installed: &[PluginSummary], errors: &[String]) -> String {
    let title_line = format!(
        "Plugins  {}",
        PluginTab::ALL
            .iter()
            .map(|candidate| {
                if *candidate == tab {
                    format!("[{}]", candidate.label())
                } else {
                    format!(" {} ", candidate.label())
                }
            })
            .collect::<Vec<_>>()
            .join(" ")
    );

    let body = match tab {
        PluginTab::Discover => vec![
            "  Discover plugins".to_string(),
            String::new(),
            "  Browse what your account's marketplaces offer: agi marketplace browse".to_string(),
            "  Install one on your account: agi marketplace get <plugin>@<marketplace>".to_string(),
            "  Search the plugin directory: agi marketplace search <query>".to_string(),
            "  No marketplace yet? Add one from the Marketplaces tab.".to_string(),
        ],
        PluginTab::Installed => {
            let mut b = Vec::new();
            let needs: Vec<&PluginSummary> = installed
                .iter()
                .filter(|p| p.source_group == PluginGroup::NeedsAttention)
                .collect();
            let project: Vec<&PluginSummary> = installed
                .iter()
                .filter(|p| p.source_group == PluginGroup::Project)
                .collect();
            let user: Vec<&PluginSummary> = installed
                .iter()
                .filter(|p| p.source_group == PluginGroup::User)
                .collect();
            if !needs.is_empty() {
                b.push("    Needs attention".to_string());
                for p in &needs {
                    b.push(format!("    {} · {}", p.status_glyph, p.name));
                }
                b.push(String::new());
            }
            if !project.is_empty() {
                b.push("    Project".to_string());
                for p in &project {
                    b.push(format!("    {} · {}", p.status_glyph, p.name));
                }
                b.push(String::new());
            }
            if !user.is_empty() {
                b.push("    User".to_string());
                for p in &user {
                    b.push(format!("    {} · {}", p.status_glyph, p.name));
                }
            }
            if installed.is_empty() {
                b.push("  No plugins installed.".to_string());
            }
            b
        }
        PluginTab::Marketplaces => vec![
            "  Marketplaces".to_string(),
            String::new(),
            "  Add a publisher's marketplace to your account:".to_string(),
            "    agi marketplace add <github url>".to_string(),
            "  See the ones you added: agi marketplace sources".to_string(),
        ],
        PluginTab::Errors => {
            if errors.is_empty() {
                vec!["  No plugin errors".to_string()]
            } else {
                let mut b = vec![format!("  {} plugin error(s)", errors.len()), String::new()];
                for e in errors {
                    b.push(format!("    ✘ {}", e));
                }
                b
            }
        }
    };

    frame(
        title_line,
        &body,
        "←/→ switch tabs · agi plugin enable|disable <name> · Esc close",
    )
}

impl PluginTab {
    pub const ALL: [PluginTab; 4] = [
        PluginTab::Discover,
        PluginTab::Installed,
        PluginTab::Marketplaces,
        PluginTab::Errors,
    ];

    pub fn label(self) -> &'static str {
        match self {
            PluginTab::Discover => "Discover",
            PluginTab::Installed => "Installed",
            PluginTab::Marketplaces => "Marketplaces",
            PluginTab::Errors => "Errors",
        }
    }

    pub fn parse(name: &str) -> Option<PluginTab> {
        PluginTab::ALL
            .into_iter()
            .find(|tab| tab.label().eq_ignore_ascii_case(name.trim()))
    }

    fn step(self, forward: bool) -> PluginTab {
        let index = PluginTab::ALL
            .iter()
            .position(|tab| *tab == self)
            .unwrap_or(0);
        let len = PluginTab::ALL.len();
        let next = if forward {
            (index + 1) % len
        } else {
            (index + len - 1) % len
        };
        PluginTab::ALL[next]
    }
}

pub struct PluginTabsView {
    tab: PluginTab,
    installed: Vec<PluginSummary>,
    errors: Vec<String>,
    done: bool,
}

impl PluginTabsView {
    pub fn new(tab: PluginTab, installed: Vec<PluginSummary>, errors: Vec<String>) -> Self {
        Self {
            tab,
            installed,
            errors,
            done: false,
        }
    }
}

impl super::interactive::InteractiveView for PluginTabsView {
    fn render(&self) -> String {
        render_plugin(self.tab, &self.installed, &self.errors)
    }

    fn handle_key(&mut self, key: super::interactive::KeyAction) -> super::interactive::ViewAction {
        use super::interactive::{KeyAction, ViewAction};
        match key {
            KeyAction::Right | KeyAction::Tab => {
                self.tab = self.tab.step(true);
                ViewAction::Continue
            }
            KeyAction::Left | KeyAction::ShiftTab => {
                self.tab = self.tab.step(false);
                ViewAction::Continue
            }
            KeyAction::Esc | KeyAction::Enter => {
                self.done = true;
                ViewAction::Close
            }
            _ => ViewAction::Continue,
        }
    }

    fn is_done(&self) -> bool {
        self.done
    }

    fn title(&self) -> Option<&str> {
        Some("Plugins")
    }
}

// `/chrome` has no overlay here on purpose. The CLI ships no browser-control
// tool, and both the TUI and the REPL answer `/chrome` from
// `crate::claude_parity::render_chrome`, which points at the Chrome extension +
// Desktop native-messaging host that actually own page actions. The overlay
// that used to live here was a copy of another CLI's screen: it advertised
// navigation, form filling, screenshots and GIF recording "directly from the
// AGI CLI", plus a hardcoded "Status: Enabled / Extension: Installed" and
// `agi --chrome` flags that do not exist.

// ---------------------------------------------------------------------------
// /ide, IDE selection dialog (capture 601)
// ---------------------------------------------------------------------------

pub fn render_ide(available_ides: &[String]) -> String {
    let body = if available_ides.is_empty() {
        vec![
            "  Connect to an IDE for integrated development features.".to_string(),
            String::new(),
            "  No available IDEs detected. Make sure your IDE has the AGI extension or".to_string(),
            "  plugin installed and is running.".to_string(),
        ]
    } else {
        let mut b = vec![
            "  Connect to an IDE for integrated development features.".to_string(),
            String::new(),
        ];
        for ide in available_ides {
            b.push(format!("    • {}", ide));
        }
        b
    };
    frame(
        "Select IDE".to_string(),
        &body,
        "↑/↓ select · Enter confirm · Esc cancel",
    )
}

// ---------------------------------------------------------------------------
// /usage, token + cost summary (M11, audit-driven Claude Code parity)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Default)]
pub struct UsageSummary {
    pub input_tokens: u32,
    pub output_tokens: u32,
    pub cache_read_tokens: u32,
    pub cache_write_tokens: u32,
    pub estimated_cost_usd: f64,
    pub by_model: Vec<(String, f64)>,
    pub turn_count: u32,
    pub model: String,
    pub account_lines: Vec<String>,
    /// A Free account sees the plan and Upgrade only: no session credit
    /// estimate or other figure beside it (D-2026-12-02-06).
    pub upgrade_only: bool,
    /// A Managed session states its plan in percent, never in credits (owner
    /// decision 2026-12-02), so it shows no credit estimate for the session.
    pub managed: bool,
}

pub fn render_usage(usage: &UsageSummary) -> String {
    let mut body: Vec<String> = usage
        .account_lines
        .iter()
        .map(|line| format!("  {line}"))
        .collect();
    if usage.upgrade_only {
        return frame("Usage".to_string(), &body, "Esc to close");
    }
    if !body.is_empty() {
        body.push(String::new());
    }
    let estimate_start = body.len();
    body.push(if usage.managed {
        "  This session".to_string()
    } else {
        "  Session estimate (priced locally, not the billed figure)".to_string()
    });
    body.extend(vec![
        format!(
            "    Input tokens:        {:>9}",
            fmt_number(usage.input_tokens as u64)
        ),
        format!(
            "    Output tokens:       {:>9}",
            fmt_number(usage.output_tokens as u64)
        ),
        format!(
            "    Cache read tokens:   {:>9}",
            fmt_number(usage.cache_read_tokens as u64)
        ),
        format!(
            "    Cache write tokens:  {:>9}",
            fmt_number(usage.cache_write_tokens as u64)
        ),
        format!("    Turn count:          {:>9}", usage.turn_count),
        format!("    Model:               {}", usage.model),
    ]);
    if !usage.managed {
        body.insert(
            estimate_start + 5,
            format!(
                "    Estimated credits:   {:>9}",
                crate::cost_ledger::format_usd_as_credits(usage.estimated_cost_usd)
            ),
        );
        body.extend(
            crate::usage_summary::session_model_lines(&usage.by_model)
                .into_iter()
                .map(|line| format!("    {line}")),
        );
    }
    body.extend([
        String::new(),
        format!(
            "  Tip: see {} for plan details.",
            crate::usage_summary::web_link(crate::usage_summary::PRICING_PATH)
        ),
    ]);
    frame("Usage".to_string(), &body, "Esc to close")
}

fn fmt_number(n: u64) -> String {
    let s = n.to_string();
    let bytes = s.as_bytes();
    let mut out = String::with_capacity(s.len() + s.len() / 3);
    for (i, b) in bytes.iter().enumerate() {
        if i > 0 && (bytes.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(*b as char);
    }
    out
}

// ---------------------------------------------------------------------------
// /sandbox, sandbox-policy mode display (M11)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SandboxMode {
    ReadOnly,
    Contained,
    Unrestricted,
}

impl SandboxMode {
    fn label(self) -> &'static str {
        match self {
            SandboxMode::ReadOnly => "read-only",
            SandboxMode::Contained => "contained",
            SandboxMode::Unrestricted => "unrestricted",
        }
    }

    fn description(self) -> (&'static str, &'static str) {
        match self {
            SandboxMode::ReadOnly => (
                "read_file, search_files, list_directory, web_search, web_fetch, glob, grep_files",
                "write_file, edit_file, run_command, apply_patch, multiedit",
            ),
            SandboxMode::Contained => (
                "read-only ops + write_file & edit_file (with confirmation), run_command (with confirmation)",
                "apply_patch without confirmation, raw shell beyond cwd",
            ),
            SandboxMode::Unrestricted => (
                "all built-in tools, all MCP tools",
                "(nothing, useful only inside an isolated VM or container)",
            ),
        }
    }
}

pub fn render_sandbox(mode: SandboxMode) -> String {
    let (allowed, blocked) = mode.description();
    let body = vec![
        format!("    Mode:    {}", mode.label()),
        String::new(),
        format!("    Allowed: {}", allowed),
        format!("    Blocked: {}", blocked),
        String::new(),
        "    Set via:     --permission-mode <auto|approve|skip> at startup".to_string(),
        "                 or --no-sandbox to disable OS-level sandbox".to_string(),
        "    Enforced by: agiworkforce-sandbox-policy (macOS Seatbelt / bwrap)".to_string(),
    ];
    frame("Sandbox".to_string(), &body, "Esc to close")
}

// ---------------------------------------------------------------------------
// /doctor, diagnostic health check (M11)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub struct DoctorCheck {
    pub label: String,
    pub status: DoctorStatus,
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DoctorStatus {
    Ok,
    Warn,
    Fail,
    Info,
}

impl DoctorStatus {
    fn glyph(self) -> &'static str {
        match self {
            DoctorStatus::Ok => "✔",
            DoctorStatus::Warn => "⚠",
            DoctorStatus::Fail => "✘",
            DoctorStatus::Info => "·",
        }
    }
}

pub fn render_doctor(checks: &[DoctorCheck]) -> String {
    let mut body: Vec<String> = Vec::new();
    let width = checks
        .iter()
        .map(|c| display_width(&c.label))
        .max()
        .unwrap_or(0)
        + 2;
    for c in checks {
        body.push(format!(
            "    {} {} {}",
            c.status.glyph(),
            pad_to_cols(&format!("{}:", c.label), width),
            c.detail
        ));
    }
    let any_fail = checks.iter().any(|c| c.status == DoctorStatus::Fail);
    let any_warn = checks.iter().any(|c| c.status == DoctorStatus::Warn);
    body.push(String::new());
    body.push(match (any_fail, any_warn) {
        (true, _) => {
            "  ✘ One or more checks failed. Run with --debug for verbose logs.".to_string()
        }
        (false, true) => "  ⚠ Warnings detected. Run with --debug for verbose logs.".to_string(),
        _ => "  ✔ All checks passed.".to_string(),
    });
    frame(
        "Doctor, diagnostic checks".to_string(),
        &body,
        "Esc to close",
    )
}

// ---------------------------------------------------------------------------
// /recap, recent turn summary (M11)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub struct RecapEntry {
    pub role: String,      // "User" / "Assistant" / "Tool"
    pub age_label: String, // "just now" / "2 turns ago"
    pub summary: String,
}

pub fn render_recap(entries: &[RecapEntry], turn_count: u32, recent_edits: &[String]) -> String {
    let mut body: Vec<String> = Vec::new();
    if entries.is_empty() {
        body.push("  (session is empty, no turns to recap)".to_string());
    } else {
        for e in entries {
            body.push(format!(
                "    {} {} {}",
                pad_to_cols(&e.role, 12),
                pad_to_cols(&e.age_label, 14),
                e.summary
            ));
        }
    }
    body.push(String::new());
    body.push(format!("    Turn count:        {}", turn_count));
    if !recent_edits.is_empty() {
        body.push(format!(
            "    Recent file edits: {}",
            recent_edits.join(", ")
        ));
    }
    frame("Session recap".to_string(), &body, "Esc to close")
}

// ---------------------------------------------------------------------------
// /release-notes, show CHANGELOG entry for the current version (M11)
// ---------------------------------------------------------------------------

pub fn render_release_notes(version: &str, notes: &str) -> String {
    let mut body: Vec<String> = vec![format!("    Version: {}", version), String::new()];
    if notes.trim().is_empty() {
        body.push("  (no release notes available, check CHANGELOG.md in the repo)".to_string());
    } else {
        for line in notes.lines() {
            body.push(format!("    {}", line));
        }
    }
    frame("Release notes".to_string(), &body, "Esc to close")
}

// ---------------------------------------------------------------------------
// /keybindings, static reference (M11)
// ---------------------------------------------------------------------------

pub fn render_keybindings() -> String {
    let body = vec![
        "    Global".to_string(),
        "      Ctrl+C       Cancel current turn / interrupt".to_string(),
        format!("      Ctrl+D       Exit {}", crate::PRODUCT_NAME),
        "      Ctrl+L       Redraw the screen (preserve session)".to_string(),
        "      Tab          Toggle plan mode".to_string(),
        "      Shift+Tab    Cycle plan / accept / reject".to_string(),
        String::new(),
        "    Slash palette".to_string(),
        "      /            Open palette".to_string(),
        "      ↑/↓          Navigate commands".to_string(),
        "      Enter        Run selected command".to_string(),
        "      Tab          Fill the composer without running".to_string(),
        "      Esc          Close palette".to_string(),
        "      type         Filter commands".to_string(),
        String::new(),
        "    Overlays".to_string(),
        "      ←/→          Switch tabs".to_string(),
        "      ↑/↓          Navigate items".to_string(),
        "      Enter        Confirm / open detail".to_string(),
        "      Esc          Close overlay".to_string(),
        String::new(),
        "    Editor".to_string(),
        "      Ctrl+E       Open external editor for current input".to_string(),
        "      Enter        Send message".to_string(),
        "      Ctrl+J       Insert newline (multiline)".to_string(),
        "      Shift+Enter  Insert newline, where the terminal sends it".to_string(),
        "      Ctrl+U       Delete to line start".to_string(),
    ];
    frame("Keybindings".to_string(), &body, "Esc to close")
}

// ---------------------------------------------------------------------------
// Snapshot tests anchored to captures
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn divider_line() -> String {
        super::divider()
    }

    #[test]
    fn mcp_empty_list_renders_zero_servers() {
        let s = render_mcp_list(&[]);
        assert!(s.starts_with(&divider_line()));
        assert!(s.contains("Manage MCP servers"));
        assert!(s.contains("0 servers"));
        assert!(s.contains("↑↓ to navigate · Enter to confirm · Esc to cancel"));
    }

    #[test]
    fn mcp_with_scopes_renders_group_labels_and_glyphs() {
        let scopes = vec![
            McpScope {
                label: "Project MCPs (.mcp.json)".into(),
                servers: vec![
                    McpServerSummary {
                        name: "apify".into(),
                        status: McpStatus::Disabled,
                        tool_count: None,
                    },
                    McpServerSummary {
                        name: "hunter-remote-mcp".into(),
                        status: McpStatus::Connected,
                        tool_count: Some(34),
                    },
                ],
            },
            McpScope {
                label: "Built-in MCPs (always available)".into(),
                servers: vec![McpServerSummary {
                    name: "agi-in-chrome".into(),
                    status: McpStatus::Connected,
                    tool_count: Some(20),
                }],
            },
        ];
        let s = render_mcp_list(&scopes);
        assert!(s.contains("3 servers"));
        assert!(s.contains("    Project MCPs (.mcp.json)"));
        assert!(s.contains("❯ apify · ◯ disabled"));
        assert!(s.contains("hunter-remote-mcp · ✔ connected · 34 tools"));
        assert!(s.contains("    Built-in MCPs (always available)"));
        assert!(s.contains("agi-in-chrome · ✔ connected · 20 tools"));
    }

    #[test]
    fn mcp_list_counts_one_server_and_tool_in_the_singular() {
        let scopes = vec![McpScope {
            label: "Configured servers".into(),
            servers: vec![McpServerSummary {
                name: "qa-inventory".into(),
                status: McpStatus::Connected,
                tool_count: Some(1),
            }],
        }];
        let s = render_mcp_list(&scopes);
        assert!(s.contains("  1 server\n"), "{s}");
        assert!(s.contains("qa-inventory · ✔ connected · 1 tool"), "{s}");
        assert!(!s.contains("agi --debug"), "{s}");
        let failed = vec![McpScope {
            label: "Configured servers".into(),
            servers: vec![McpServerSummary {
                name: "broken".into(),
                status: McpStatus::Failed,
                tool_count: None,
            }],
        }];
        assert!(render_mcp_list(&failed).contains("agi --debug"));
    }

    #[test]
    fn mcp_detail_shows_action_for_each_status() {
        let s = render_mcp_detail("apify", McpStatus::Disabled, "", &[], "/path/to/.mcp.json");
        assert!(s.contains("Apify MCP Server"));
        assert!(s.contains("Status:          ◯ disabled"));
        assert!(s.contains("❯ 1. Enable"));

        let s = render_mcp_detail("foo", McpStatus::Connected, "node", &["x.js".into()], "/p");
        assert!(s.contains("❯ 1. Disable"));

        let s = render_mcp_detail("bar", McpStatus::NeedsAuth, "", &[], "/p");
        assert!(s.contains("❯ 1. Authenticate"));

        let s = render_mcp_detail("baz", McpStatus::Failed, "", &[], "/p");
        assert!(s.contains("❯ 1. Retry connection"));
    }

    #[test]
    fn workspace_mcp_blocked_detail_has_no_start_action() {
        let text = render_mcp_detail("fixture", McpStatus::Blocked, "", &[], "/fixture");
        assert!(text.contains("blocked by your workspace"));
        assert!(text.contains("workspace policy prevents starting"));
        assert!(!text.contains("❯ 1."));
    }

    #[test]
    fn agents_running_tab_shows_empty_state() {
        let s = render_agents(AgentsTab::Running, &[], &[], None);
        assert!(s.contains("Running"));
        assert!(s.contains("Library"));
        assert!(s.contains("No subagents are currently running."));
        assert!(s.contains("←/→ switch tabs · ↑↓ navigate · Enter select · Esc close"));
    }

    #[test]
    fn agents_library_tab_groups_project_and_builtin() {
        let agents = vec![
            AgentSummary {
                name: "researcher".into(),
                model: "fixture-render-model".into(),
                source_label: "project".into(),
            },
            AgentSummary {
                name: "explorer".into(),
                model: "haiku".into(),
                source_label: "builtin".into(),
            },
        ];
        let s = render_agents(
            AgentsTab::Library,
            &agents,
            &[],
            Some(Path::new("/home/me/project")),
        );
        let agent_dir = Path::new("/home/me/project")
            .join(".agiworkforce")
            .join("agents");
        assert!(s.contains(&format!("Project agents ({})", agent_dir.display())));
        assert!(s.contains("researcher · fixture-render-model"));
        assert!(s.contains("Built-in agents (always available)"));
        assert!(s.contains("explorer · haiku"));
        assert!(s.contains("Create new agent"));
    }

    #[test]
    fn agents_tab_strip_brackets_active_tab() {
        let running_strip = agents_tab_strip(AgentsTab::Running);
        assert!(running_strip.contains("[Running]"));
        assert!(!running_strip.contains("[Agents]"));
        assert!(!running_strip.contains("[Library]"));

        let library_strip = agents_tab_strip(AgentsTab::Library);
        assert!(library_strip.contains("[Library]"));
        assert!(!library_strip.contains("[Running]"));

        let agents_strip = agents_tab_strip(AgentsTab::Agents);
        assert!(agents_strip.contains("[Agents]"));
        assert!(!agents_strip.contains("[Running]"));
    }

    #[test]
    fn agents_overview_tab_shows_counts() {
        let agents = vec![
            AgentSummary {
                name: "cli-engineer".into(),
                model: "sonnet".into(),
                source_label: "project".into(),
            },
            AgentSummary {
                name: "explore".into(),
                model: "haiku".into(),
                source_label: "builtin".into(),
            },
            AgentSummary {
                name: "plan".into(),
                model: "inherit".into(),
                source_label: "builtin".into(),
            },
        ];
        let running = vec!["subagent: explore".to_string()];
        let s = render_agents(AgentsTab::Agents, &agents, &running, None);
        assert!(s.contains("Running subagents:  1"));
        assert!(s.contains("Project agents:     1"));
        assert!(s.contains("Built-in agents:    2"));
        assert!(s.contains("[Agents]"));
    }

    #[test]
    fn agents_overview_tab_zero_state() {
        let s = render_agents(AgentsTab::Agents, &[], &[], None);
        assert!(s.contains("Running subagents:  none"));
        assert!(s.contains("Project agents:     0"));
        assert!(s.contains("Built-in agents:    0"));
    }

    #[test]
    fn skills_empty_state_references_alias_paths() {
        let s = render_skills(&[]);
        assert!(s.contains("No skills found."));
        assert!(s.contains(".agiworkforce/skills/"));
        assert!(s.contains("~/.agiworkforce/skills/"));
    }

    #[test]
    fn skills_with_entries_lists_each() {
        let skills = vec![SkillSummary {
            name: "rust-reviewer".into(),
            description: "Review Rust code".into(),
        }];
        let s = render_skills(&skills);
        assert!(s.contains("1 skill(s) available."));
        assert!(s.contains("rust-reviewer"));
        assert!(s.contains("Review Rust code"));
    }

    #[test]
    fn permissions_shows_5_tabs_and_search_box() {
        let s = render_permissions(
            PermissionsTab::Allow,
            &["Bash(cargo *)".into(), "Bash(cat *)".into()],
            &[],
            &[],
            &[],
        );
        assert!(s.contains("Recently denied"));
        assert!(s.contains("Allow"));
        assert!(s.contains("Ask"));
        assert!(s.contains("Deny"));
        assert!(s.contains("Workspace"));
        assert!(s.contains("(current: Allow)"));
        assert!(s.contains("⌕ Search…"));
        assert!(s.contains("1.   Add a new rule…"));
        assert!(s.contains("2.   Bash(cargo *)"));
        assert!(s.contains("3.   Bash(cat *)"));
        assert!(s.contains("←/→ tab switch · ↓ return · Esc cancel"));
    }

    #[test]
    fn plugin_discover_shows_marketplace_first_hint() {
        let s = render_plugin(PluginTab::Discover, &[], &[]);
        assert!(s.contains("Plugins"));
        assert!(s.contains("Discover"));
        assert!(s.contains("Installed"));
        assert!(s.contains("Marketplaces"));
        assert!(s.contains("Errors"));
        assert!(s.contains("agi marketplace browse"));
        assert!(s.contains("Add one from the Marketplaces tab."));
    }

    #[test]
    fn plugin_installed_groups_needs_attention_and_project() {
        let plugins = vec![
            PluginSummary {
                name: "auth-needed".into(),
                status_glyph: "△",
                source_group: PluginGroup::NeedsAttention,
            },
            PluginSummary {
                name: "mine".into(),
                status_glyph: "✔",
                source_group: PluginGroup::Project,
            },
        ];
        let s = render_plugin(PluginTab::Installed, &plugins, &[]);
        assert!(s.contains("Needs attention"));
        assert!(s.contains("△ · auth-needed"));
        assert!(s.contains("Project"));
        assert!(s.contains("✔ · mine"));
    }

    #[test]
    fn plugin_marketplaces_offers_add_action() {
        let s = render_plugin(PluginTab::Marketplaces, &[], &[]);
        assert!(s.contains("agi marketplace add <github url>"));
    }

    #[test]
    fn plugin_errors_empty_and_populated_states() {
        let empty = render_plugin(PluginTab::Errors, &[], &[]);
        assert!(empty.contains("No plugin errors"));

        let with_errors = render_plugin(
            PluginTab::Errors,
            &[],
            &["plugin foo: invalid manifest".into()],
        );
        assert!(with_errors.contains("1 plugin error(s)"));
        assert!(with_errors.contains("✘ plugin foo: invalid manifest"));
    }

    #[test]
    fn ide_empty_state_explains_missing_extension() {
        let s = render_ide(&[]);
        assert!(s.contains("Select IDE"));
        assert!(s.contains("No available IDEs detected"));
        assert!(s.contains("AGI extension"));
    }

    #[test]
    fn ide_with_detected_lists_them() {
        let s = render_ide(&["VS Code".to_string(), "Cursor".to_string()]);
        assert!(s.contains("• VS Code"));
        assert!(s.contains("• Cursor"));
    }

    #[test]
    fn every_render_function_emits_the_divider() {
        let divider = divider_line();
        assert!(render_mcp_list(&[]).contains(&divider));
        assert!(render_mcp_detail("foo", McpStatus::Disabled, "", &[], "/p").contains(&divider));
        assert!(render_agents(AgentsTab::Running, &[], &[], None).contains(&divider));
        assert!(render_skills(&[]).contains(&divider));
        assert!(render_permissions(PermissionsTab::Allow, &[], &[], &[], &[]).contains(&divider));
        assert!(render_plugin(PluginTab::Discover, &[], &[]).contains(&divider));
        assert!(render_ide(&[]).contains(&divider));
        // M11 additions:
        assert!(render_usage(&UsageSummary::default()).contains(&divider));
        assert!(render_sandbox(SandboxMode::Contained).contains(&divider));
        assert!(render_doctor(&[]).contains(&divider));
        assert!(render_recap(&[], 0, &[]).contains(&divider));
        assert!(render_release_notes("0.0.0", "").contains(&divider));
        assert!(render_keybindings().contains(&divider));
    }

    // M11, audit-driven parity additions

    #[test]
    fn a_free_usage_screen_is_the_plan_and_upgrade_only() {
        let usage = UsageSummary {
            input_tokens: 12_345,
            output_tokens: 8_910,
            estimated_cost_usd: 0.2347,
            turn_count: 15,
            model: "fixture-render-model".into(),
            account_lines: vec![
                "Account usage".into(),
                "  Plan: Free".into(),
                "  Upgrade: https://agiworkforce.com/pricing".into(),
            ],
            upgrade_only: true,
            ..UsageSummary::default()
        };
        let s = render_usage(&usage);
        assert!(s.contains("Plan: Free"), "{s}");
        assert!(
            s.contains("Upgrade: https://agiworkforce.com/pricing"),
            "{s}"
        );
        for forbidden in [
            "Session estimate",
            "Estimated credits",
            "46.94",
            "tokens",
            "Tip:",
        ] {
            assert!(!s.contains(forbidden), "{forbidden}: {s}");
        }
    }

    #[test]
    fn a_managed_usage_screen_states_the_plan_in_percent_and_no_session_credits() {
        let usage = UsageSummary {
            input_tokens: 12_345,
            output_tokens: 8_910,
            estimated_cost_usd: 0.2347,
            by_model: vec![("fixture-render-model".to_string(), 0.2347)],
            turn_count: 15,
            model: "fixture-render-model".into(),
            account_lines: vec![
                "Account usage".into(),
                "  Plan: Premium".into(),
                "  This week: 8% used, resets in 1d 12h".into(),
            ],
            managed: true,
            ..UsageSummary::default()
        };
        let s = render_usage(&usage);
        assert!(s.contains("This week: 8% used"), "{s}");
        assert!(s.contains("Input tokens:"), "{s}");
        for forbidden in ["credit", "46.94", "By model", "priced locally"] {
            assert!(!s.contains(forbidden), "{forbidden}: {s}");
        }
    }

    #[test]
    fn the_plan_windows_lead_the_usage_screen() {
        let usage = UsageSummary {
            account_lines: vec![
                "Account usage".into(),
                "  Plan: Premium".into(),
                "  This week: 8% used".into(),
            ],
            managed: true,
            ..UsageSummary::default()
        };
        let s = render_usage(&usage);
        let weekly = s.find("This week: 8% used").expect("windows shown");
        let session = s.find("This session").expect("session shown");
        assert!(weekly < session, "{s}");
    }

    #[test]
    fn usage_renders_tokens_cost_and_model() {
        let usage = UsageSummary {
            input_tokens: 12_345,
            output_tokens: 8_910,
            cache_read_tokens: 5_432,
            cache_write_tokens: 1_234,
            estimated_cost_usd: 0.2347,
            by_model: Vec::new(),
            turn_count: 15,
            model: "fixture-render-model".into(),
            account_lines: vec![
                "Account usage".into(),
                "  Plan: Ultra".into(),
                "  This week: 18% used, resets in 1d 12h".into(),
            ],
            upgrade_only: false,
            managed: false,
        };
        let s = render_usage(&usage);
        assert!(s.contains("Usage"));
        assert!(s.contains("Account usage"));
        assert!(s.contains("Plan: Ultra"));
        assert!(s.contains("18% used"));
        assert!(s.contains("Session estimate"));
        assert!(s.contains("Input tokens:"));
        assert!(s.contains("12,345"));
        assert!(s.contains("Output tokens:"));
        assert!(s.contains("8,910"));
        assert!(s.contains("Cache read"));
        assert!(s.contains("5,432"));
        assert!(s.contains("46.94 credits"));
        assert!(s.contains("Turn count:"));
        assert!(s.contains("15"));
        assert!(s.contains("fixture-render-model"));
        assert!(s.contains("agiworkforce.com/pricing"));
    }

    #[test]
    fn fmt_number_inserts_thousand_separators() {
        assert_eq!(fmt_number(0), "0");
        assert_eq!(fmt_number(42), "42");
        assert_eq!(fmt_number(1_000), "1,000");
        assert_eq!(fmt_number(1_234_567), "1,234,567");
        assert_eq!(fmt_number(12_345_678_901), "12,345,678,901");
    }

    #[test]
    fn sandbox_modes_each_have_label_and_descriptions() {
        for mode in [
            SandboxMode::ReadOnly,
            SandboxMode::Contained,
            SandboxMode::Unrestricted,
        ] {
            let s = render_sandbox(mode);
            assert!(s.contains("Sandbox"));
            assert!(s.contains(mode.label()));
            assert!(s.contains("Allowed:"));
            assert!(s.contains("Blocked:"));
            assert!(s.contains("--permission-mode"));
            assert!(s.contains("agiworkforce-sandbox-policy"));
        }
    }

    #[test]
    fn doctor_passes_when_all_ok() {
        let checks = vec![
            DoctorCheck {
                label: "Version".into(),
                status: DoctorStatus::Info,
                detail: "1.1.0".into(),
            },
            DoctorCheck {
                label: "Models.json".into(),
                status: DoctorStatus::Ok,
                detail: "found".into(),
            },
        ];
        let s = render_doctor(&checks);
        assert!(s.contains("Doctor"));
        assert!(s.contains("Version"));
        assert!(s.contains("Models.json"));
        assert!(s.contains("All checks passed"));
    }

    #[test]
    fn doctor_flags_failures_in_summary() {
        let checks = vec![DoctorCheck {
            label: "MCP server".into(),
            status: DoctorStatus::Fail,
            detail: "auth required".into(),
        }];
        let s = render_doctor(&checks);
        assert!(s.contains("✘"));
        assert!(s.contains("One or more checks failed"));
    }

    #[test]
    fn doctor_flags_warnings_in_summary() {
        let checks = vec![DoctorCheck {
            label: "Plugin".into(),
            status: DoctorStatus::Warn,
            detail: "deprecated manifest format".into(),
        }];
        let s = render_doctor(&checks);
        assert!(s.contains("⚠"));
        assert!(s.contains("Warnings detected"));
    }

    #[test]
    fn recap_empty_session_shows_helpful_message() {
        let s = render_recap(&[], 0, &[]);
        assert!(s.contains("Session recap"));
        assert!(s.contains("session is empty"));
    }

    #[test]
    fn recap_with_entries_shows_role_age_summary() {
        let entries = vec![
            RecapEntry {
                role: "User".into(),
                age_label: "just now".into(),
                summary: "asked about /usage".into(),
            },
            RecapEntry {
                role: "Assistant".into(),
                age_label: "2 turns ago".into(),
                summary: "ran cargo test".into(),
            },
        ];
        let s = render_recap(&entries, 15, &["agent.rs".into(), "lib.rs".into()]);
        assert!(s.contains("User"));
        assert!(s.contains("just now"));
        assert!(s.contains("asked about /usage"));
        assert!(s.contains("Assistant"));
        assert!(s.contains("2 turns ago"));
        assert!(s.contains("Turn count:"));
        assert!(s.contains("15"));
        assert!(s.contains("Recent file edits:"));
        assert!(s.contains("agent.rs, lib.rs"));
    }

    #[test]
    fn release_notes_empty_state_directs_to_changelog() {
        let s = render_release_notes("1.1.0", "");
        assert!(s.contains("Release notes"));
        assert!(s.contains("1.1.0"));
        assert!(s.contains("no release notes available"));
        assert!(s.contains("CHANGELOG.md"));
    }

    #[test]
    fn release_notes_renders_provided_text() {
        let s = render_release_notes("1.1.0", "## Highlights\n- 6 new commands");
        assert!(s.contains("Release notes"));
        assert!(s.contains("1.1.0"));
        assert!(s.contains("## Highlights"));
        assert!(s.contains("6 new commands"));
    }

    #[test]
    fn keybindings_lists_global_palette_and_overlay_groups() {
        let s = render_keybindings();
        assert!(s.contains("Keybindings"));
        assert!(s.contains("Global"));
        assert!(s.contains("Ctrl+C"));
        assert!(s.contains("Slash palette"));
        assert!(s.contains("Overlays"));
        assert!(s.contains("Editor"));
        assert!(s.contains("Tab"));
        assert!(s.contains("Esc"));
    }
}
