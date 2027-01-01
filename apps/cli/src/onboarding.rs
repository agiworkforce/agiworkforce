use anyhow::{bail, Context, Result};

use crate::cli_options::PermissionMode;
use crate::model_catalog;
use crate::models::AccountRoute;
use crate::project_scope::resolve_project_scope;
use crate::terminal_style as ts;

// ─────────────────────────────────────────────────────────────────────────────
// First-run detection
// ─────────────────────────────────────────────────────────────────────────────

/// Check whether first-run onboarding has already completed.
pub fn is_setup_complete() -> bool {
    crate::config::CliConfig::config_dir()
        .map(|dir| dir.join(".setup_complete").exists())
        .unwrap_or(false)
}

pub fn forget_setup() {
    if let Ok(dir) = crate::config::CliConfig::config_dir() {
        let _ = std::fs::remove_file(dir.join(".setup_complete"));
    }
    clear_setup_progress();
}

/// Answers given during a setup that has not finished yet, so a setup stopped
/// part way resumes at the first unanswered question instead of asking again
/// (and a stray Enter on a repeated menu cannot replace an earlier answer).
const SETUP_PROGRESS_FILE: &str = ".setup_progress.json";

#[derive(Debug, Default, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
struct SetupProgress {
    #[serde(default)]
    connection: Option<ConnectionStep>,
    #[serde(default)]
    model_chosen: bool,
    #[serde(default)]
    permission_chosen: bool,
    #[serde(default)]
    bell_chosen: bool,
}

/// The answer to "Choose how to connect", and what the model question that
/// follows it needs to know.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
struct ConnectionStep {
    /// The choice in the words setup says it back with on a resumed run.
    summary: String,
    /// A local model was chosen, so the model question lists installed ones.
    #[serde(default)]
    local: bool,
    #[serde(default)]
    local_provider: Option<String>,
    /// The providers whose models the model question lists.
    #[serde(default)]
    model_providers: Vec<String>,
    /// The plan has no model to choose here.
    #[serde(default)]
    no_model_step: bool,
    /// Turns go to AGI Cloud on the signed-in account, so its plan decides
    /// which models the model question lists.
    #[serde(default)]
    managed: bool,
}

fn setup_dir() -> Option<std::path::PathBuf> {
    crate::config::CliConfig::config_dir().ok()
}

fn load_setup_progress_in(dir: &std::path::Path) -> SetupProgress {
    std::fs::read_to_string(dir.join(SETUP_PROGRESS_FILE))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save_setup_progress_in(dir: &std::path::Path, progress: &SetupProgress) {
    let saved = std::fs::create_dir_all(dir).and_then(|()| {
        let text = serde_json::to_string_pretty(progress).map_err(std::io::Error::other)?;
        std::fs::write(dir.join(SETUP_PROGRESS_FILE), text)
    });
    if let Err(error) = saved {
        tracing::debug!(%error, "could not save setup progress");
    }
}

fn clear_setup_progress_in(dir: &std::path::Path) {
    let _ = std::fs::remove_file(dir.join(SETUP_PROGRESS_FILE));
}

fn load_setup_progress() -> SetupProgress {
    setup_dir()
        .map(|dir| load_setup_progress_in(&dir))
        .unwrap_or_default()
}

fn save_setup_progress(progress: &SetupProgress) {
    if let Some(dir) = setup_dir() {
        save_setup_progress_in(&dir, progress);
    }
}

fn clear_setup_progress() {
    if let Some(dir) = setup_dir() {
        clear_setup_progress_in(&dir);
    }
}

/// Write the .setup_complete marker after onboarding finishes.
fn mark_setup_complete() -> Result<()> {
    mark_setup_complete_in(&crate::config::CliConfig::config_dir()?)
}

fn mark_setup_complete_in(dir: &std::path::Path) -> Result<()> {
    clear_setup_progress_in(dir);
    let marker = dir.join(".setup_complete");
    std::fs::write(
        &marker,
        format!(
            "Setup completed at {}\nVersion: {}\n",
            chrono::Utc::now().to_rfc3339(),
            env!("CARGO_PKG_VERSION"),
        ),
    )?;
    Ok(())
}

// ─────────────────────────────────────────────────────────────────────────────
// ASCII art welcome
// ─────────────────────────────────────────────────────────────────────────────

fn config_folder_label() -> String {
    crate::config::CliConfig::config_dir()
        .map(|dir| dir.display().to_string())
        .unwrap_or_else(|_| "your AGI config folder".to_string())
}

/// What to run when Ollama lists no models. The command in backticks is always
/// runnable: with no catalog model to name it shows a placeholder, never a
/// sentence spliced into the code span.
fn no_ollama_models_advice(suggested_model: Option<&str>) -> String {
    let command = match suggested_model {
        Some(model) => format!("ollama pull {model}"),
        None => "ollama pull <model>".to_string(),
    };
    format!(
        "No installed Ollama models were detected. Start Ollama and run `{command}`, or enter an installed model name."
    )
}

/// Every non-empty line prefixed, so a block printed under a heading lines up
/// with the rest of the setup text.
fn indent_lines(text: &str, prefix: &str) -> String {
    text.lines()
        .map(|line| {
            if line.is_empty() {
                String::new()
            } else {
                format!("{prefix}{line}")
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Columns a menu row never uses: dialoguer's two-column marker, plus two
/// spare so a row never touches the last column.
const MENU_ROW_MARGIN: usize = 4;

/// The terminal width, or 80 where the terminal reports none: a pty with no
/// size set reports 0 columns, which clipped every menu row to nothing.
fn terminal_columns() -> usize {
    crossterm::terminal::size()
        .ok()
        .map(|(columns, _)| usize::from(columns))
        .filter(|columns| *columns > 0)
        .unwrap_or(80)
}

/// Menu rows clipped to one terminal row each. dialoguer clears a finished
/// menu one row per item, so a row that wrapped at 80 columns left its second
/// half and the prompt line behind, printed twice above the answer.
fn fit_menu_rows<S: AsRef<str>>(rows: &[S]) -> Vec<String> {
    fit_menu_rows_to(rows, terminal_columns())
}

fn fit_menu_rows_to<S: AsRef<str>>(rows: &[S], columns: usize) -> Vec<String> {
    let widest = columns.saturating_sub(MENU_ROW_MARGIN);
    rows.iter()
        .map(|row| crate::tui::truncate_cols(row.as_ref(), widest))
        .collect()
}

/// One setup question. Screen reader mode asks it as numbered lines answered by
/// typing the number, with every row whole; the arrow-key menu clips each row
/// to one terminal row.
fn menu<S: AsRef<str>>(prompt: &str, rows: &[S], default: usize) -> Result<usize> {
    if crate::output::screen_reader() {
        return crate::output::choose_required(prompt, rows, default);
    }
    crate::output::choose_required(prompt, &fit_menu_rows(rows), default)
}

fn local_pull_hint() -> String {
    match model_catalog::models_for("ollama").first() {
        Some(model) => format!(
            "pull a model (for example, `ollama pull {}`), or load a model in LM Studio.",
            model.id
        ),
        None => "pull a model in Ollama or load one in LM Studio.".to_string(),
    }
}

/// The folder as the header and the welcome show it: `~` for the home folder
/// and a `~/` path inside it.
pub(crate) fn home_relative_path(cwd: &std::path::Path, home: Option<&std::path::Path>) -> String {
    match home.and_then(|home| cwd.strip_prefix(home).ok()) {
        Some(relative) if relative.as_os_str().is_empty() => "~".to_string(),
        Some(relative) => format!("~{}{}", std::path::MAIN_SEPARATOR, relative.display()),
        None => cwd.display().to_string(),
    }
}

pub(crate) fn current_working_path() -> String {
    std::env::current_dir()
        .map(|cwd| home_relative_path(&cwd, dirs::home_dir().as_deref()))
        .unwrap_or_default()
}

/// What turning fast mode on costs, in the credits every other cost line uses,
/// from the catalog rate of the model it switched to. Nothing for a model that
/// costs nothing to run or has no catalog rate.
pub(crate) fn fast_mode_cost_note(model: &str) -> Option<String> {
    let (input_usd, output_usd) = model_catalog::pricing(model);
    (input_usd > 0.0 || output_usd > 0.0).then(|| {
        format!(
            "{} (input / output)",
            crate::cost_ledger::format_credits_per_million_tokens(input_usd, output_usd)
        )
    })
}

fn welcome_identity_lines(working_path: String) -> Vec<String> {
    let mut lines = vec![format!(
        "{} {}",
        ts::brand_header(format!("Welcome to {}", crate::PRODUCT_NAME)),
        ts::header(format!("v{}", env!("CARGO_PKG_VERSION"))),
    )];
    if !working_path.is_empty() {
        lines.push(ts::muted(working_path).to_string());
    }
    lines
}

fn print_welcome_banner() {
    eprintln!();
    for line in welcome_identity_lines(current_working_path()) {
        eprintln!("  {line}");
    }
    eprintln!();
}

// ─────────────────────────────────────────────────────────────────────────────
// Auth provider selection
// ─────────────────────────────────────────────────────────────────────────────

/// Return whether the current project has a persisted trusted decision.
///
/// This is deliberately fail-closed: a missing/corrupt registry or an
/// unavailable current directory must never be treated as trusted.
pub fn is_current_directory_trusted() -> Result<bool> {
    let cwd = std::env::current_dir().context("Failed to resolve current directory for trust")?;
    Ok(crate::trust::is_trusted(&cwd))
}

/// The choices the trust prompt offers, given whether the organization allows
/// new grants on this device.
pub(crate) fn trust_prompt_choices(grants_allowed: bool) -> Vec<&'static str> {
    let mut choices = Vec::new();
    if grants_allowed {
        choices.push("Yes, trust this directory");
    }
    choices.push("Open restricted, no shell, network, secrets or MCP auto-start");
    choices.push("No, quit");
    choices
}

/// What the selected index means. Restricted and declined both record an
/// untrusted decision; only the last one stops the launch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TrustChoice {
    Grant,
    OpenRestricted,
    Quit,
}

pub(crate) fn trust_choice_for(grants_allowed: bool, index: usize) -> TrustChoice {
    let offset = usize::from(!grants_allowed);
    match index + offset {
        0 => TrustChoice::Grant,
        1 => TrustChoice::OpenRestricted,
        _ => TrustChoice::Quit,
    }
}

/// Require an explicit trust decision for the current project.
///
/// Returns `Ok(false)` only when the user quits. "Open restricted" continues
/// with every untrusted-workspace restriction in force, which each capability
/// checks for itself.
pub fn ensure_current_directory_trusted() -> Result<bool> {
    let cwd = std::env::current_dir().context("Failed to resolve current directory for trust")?;
    let status = crate::trust::status_for(&cwd);
    if status.state.is_trusted() {
        return Ok(true);
    }
    let target = resolve_project_scope(&cwd);

    eprintln!("\n  {}", ts::brand_header("Trust This Directory"));
    eprintln!(
        "  {}\n",
        ts::plain("Working with untrusted code comes with higher prompt-injection risk.")
    );
    eprintln!(
        "  {} {}",
        ts::warning("•"),
        ts::plain(format!("Current directory: {}", cwd.display()))
    );
    if target != cwd {
        eprintln!(
            "  {} {}",
            ts::warning("•"),
            ts::plain(format!(
                "Trust will apply to repository root: {}",
                target.display()
            ))
        );
    }
    if let Some(reason) = &status.reason {
        eprintln!("  {} {}", ts::warning("•"), ts::muted(reason));
    }
    let grants_allowed = crate::trust::grants_allowed();
    if !grants_allowed {
        eprintln!(
            "  {} {}",
            ts::warning("•"),
            ts::muted("Your organization's managed policy does not allow trusting workspaces.")
        );
    }
    eprintln!();

    let choices = trust_prompt_choices(grants_allowed);
    let selection = menu(
        "  Do you trust the contents of this directory?",
        &choices,
        0,
    )
    .context("Failed to display trust prompt")?;

    match trust_choice_for(grants_allowed, selection) {
        TrustChoice::Quit => {
            if let Err(err) = crate::trust::decline(&target) {
                eprintln!(
                    "  {} Failed to record trust decision: {}",
                    ts::warning_header("⚠"),
                    err
                );
            }
            eprintln!(
                "\n  {}",
                ts::muted("Launch canceled. Run AGI again when you trust this directory.")
            );
            Ok(false)
        }
        TrustChoice::OpenRestricted => {
            crate::trust::open_restricted();
            if let Err(err) = crate::trust::decline(&target) {
                eprintln!(
                    "  {} Failed to record trust decision: {}",
                    ts::warning_header("⚠"),
                    err
                );
            }
            eprintln!("\n  {}", ts::warning_header("Restricted session"));
            for item in crate::trust::TrustRestrictions::RESTRICTED.withheld() {
                eprintln!("  {} {}", ts::warning("•"), ts::muted(item));
            }
            eprintln!("  {}", ts::muted("Run /trust grant to lift them."));
            Ok(true)
        }
        TrustChoice::Grant => {
            match crate::trust::grant(&target) {
                Ok(_) => eprintln!(
                    "\n  {} Trusted {}",
                    ts::success_header("✓"),
                    ts::brand_header(target.display().to_string())
                ),
                Err(err) => {
                    eprintln!(
                        "\n  {} Failed to save trust decision: {}",
                        ts::warning_header("⚠"),
                        err
                    );
                    eprintln!(
                        "  {}",
                        ts::muted(
                            "Continuing with every untrusted-workspace restriction in force."
                        )
                    );
                }
            }
            Ok(true)
        }
    }
}

/// The connect menu, in the order `auth_choice_for_index` reads it.
const CONNECT_ROWS: [&str; 5] = [
    "Local model               Run AI locally, no account required",
    "Provide your own API key  Pay for what you use (Anthropic, OpenAI, Google)",
    "Other providers           OpenRouter, NVIDIA, local servers",
    "AGI Cloud                 Sign in to get started, open to everyone",
    "Skip for now              Configure later with /login",
];

fn select_auth_provider() -> Result<AuthChoice> {
    let choices = &CONNECT_ROWS;

    let selection =
        menu("  Choose how to connect", choices, 0).context("Failed to display auth menu")?;

    Ok(auth_choice_for_index(selection))
}

fn select_other_provider() -> Result<AuthChoice> {
    let choices = &[
        "OpenRouter                API key, access 200+ models",
        "NVIDIA NIM                API key, NVIDIA hosted models",
        "Ollama (local)            Connect to locally running Ollama models",
        "LM Studio (local)         Connect to LM Studio's local server",
        "Back",
    ];

    let selection =
        menu("  Select provider", choices, 0).context("Failed to display provider menu")?;

    Ok(other_provider_choice_for_index(selection))
}

/// One row of the local model picker. A model the server holds in memory says
/// so, because it is the one the picker starts on and the one that answers
/// without a load.
fn local_model_row(model: &crate::local_models::DiscoveredLocalModel) -> String {
    let loaded = if model.loaded { ", loaded" } else { "" };
    format!(
        "{}  ({}{loaded}, {})",
        model.id, model.provider, model.base_url
    )
}

/// Choose a local model for the local-only path. Returns
/// `(model_id, provider, has_reasoning)` to match `select_model`, so a
/// local-only first run never lands on a cloud default it cannot run offline.
/// The picker starts where [`crate::local_models::default_model_index`] says,
/// never on whichever model sorts first.
async fn select_local_model(preferred_provider: Option<&str>) -> Result<(String, String, bool)> {
    let config = crate::config::CliConfig::load_merged().unwrap_or_default();
    let probes = crate::local_models::discover_all(&config).await;
    let all_discovered = crate::local_models::discovered_models(&probes);
    let discovered: Vec<_> = match preferred_provider {
        Some(provider) => all_discovered
            .iter()
            .filter(|model| model.provider == provider)
            .cloned()
            .collect(),
        None => all_discovered.clone(),
    };
    if !discovered.is_empty() {
        let labels: Vec<String> = discovered.iter().map(local_model_row).collect();
        let configured = config
            .default
            .model_chosen
            .then_some(config.default.model.as_str());
        let selection = menu(
            "  Choose an installed local model",
            &labels,
            crate::local_models::default_model_index(&discovered, configured),
        )
        .context("Failed to display local model menu")?;
        let chosen = &discovered[selection];
        return Ok((chosen.id.clone(), chosen.provider.clone(), false));
    }

    eprintln!(
        "\n{}",
        ts::muted(indent_lines(
            &crate::local_models::format_probe_report(&probes),
            "  "
        ))
    );

    if matches!(preferred_provider, Some("lmstudio")) {
        let model_id: String = dialoguer::Input::new()
            .with_prompt("  Enter the model ID loaded in LM Studio")
            .interact_text()
            .context("Failed to read LM Studio model ID")?;
        let model_id = model_id.trim();
        if model_id.is_empty() {
            bail!("LM Studio model ID must not be empty");
        }
        return Ok((model_id.to_string(), "lmstudio".to_string(), false));
    }

    let suggested_pull = crate::model_catalog::models_for("ollama")
        .first()
        .map(|m| m.id.clone());
    eprintln!(
        "  {}",
        ts::muted(no_ollama_models_advice(suggested_pull.as_deref()))
    );
    let model_id: String = dialoguer::Input::new()
        .with_prompt("  Enter your installed Ollama model name")
        .interact_text()
        .context("Failed to read Ollama model name")?;
    let model_id = model_id.trim();
    if model_id.is_empty() {
        bail!("Ollama model name must not be empty");
    }
    Ok((model_id.to_string(), "ollama".to_string(), false))
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
enum AuthChoice {
    /// A cloud provider that requires an interactive login (OAuth/API key).
    Provider(&'static str),
    /// A LOCAL provider (Ollama/LM Studio), runs on-device, needs no account,
    /// and must NEVER fall through to the cloud login menu.
    Local(&'static str),
    /// A named provider that stores a BYOK credential in the OS keyring.
    ApiKeyProvider(&'static str),
    ApiKey,
    OtherProviders,
    Skip,
    /// Already signed in to AGI Cloud from an earlier `agi login`; nothing to
    /// choose and nothing to sign in to again.
    SignedIn,
    /// The AGI Cloud sign-in failed and said so; setup carries on without it.
    SignInFailed,
}

/// Pure mapping for the primary login menu (`select_auth_provider`). Index 0 is
/// "Local model, no account required" and resolves to a LOCAL provider, not a
/// cloud login (the v1 local-only first-run must not demand an account).
fn already_signed_in_to_agi(entries: &[crate::auth::AuthStatusEntry]) -> bool {
    entries
        .iter()
        .any(|entry| entry.provider == "agiworkforce" && entry.status == "active")
}

fn auth_choice_for_index(selection: usize) -> AuthChoice {
    match selection {
        0 => AuthChoice::Local("auto"),
        1 => AuthChoice::ApiKey,
        2 => AuthChoice::OtherProviders,
        3 => AuthChoice::Provider("agiworkforce"),
        _ => AuthChoice::Skip,
    }
}

/// The connect menu without AGI Cloud, for an account whose plan does not
/// include it. Index 3 is "Skip for now".
fn auth_choice_without_cloud_for_index(selection: usize) -> AuthChoice {
    match selection {
        0 => AuthChoice::Local("auto"),
        1 => AuthChoice::ApiKey,
        2 => AuthChoice::OtherProviders,
        _ => AuthChoice::Skip,
    }
}

/// The connect menu for a plan that does not include AGI Cloud: the same rows
/// without it. Index 3 is "Skip for now".
fn connect_rows_without_cloud() -> [&'static str; 4] {
    [
        CONNECT_ROWS[0],
        CONNECT_ROWS[1],
        CONNECT_ROWS[2],
        CONNECT_ROWS[4],
    ]
}

fn select_auth_provider_without_cloud() -> Result<AuthChoice> {
    let choices = &connect_rows_without_cloud();
    let selection =
        menu("  Choose how to connect", choices, 0).context("Failed to display auth menu")?;
    Ok(auth_choice_without_cloud_for_index(selection))
}

/// Sign in to AGI Cloud, then say what the plan includes. A plan without Cloud
/// in the CLI is never sent on to a cloud model list or saved with a vendor it
/// holds no key for: it sees its plan, Upgrade, and the Local and own-key
/// choices. Returns the choice setup carries on with and whether the plan was
/// the reason it moved on.
async fn agi_cloud_sign_in(provider: &'static str) -> (AuthChoice, bool) {
    if let Err(e) = crate::auth::interactive_login_for_provider(Some(provider)).await {
        eprintln!("{}", setup_failure_line("Authentication failed", &e));
        eprintln!(
            "  {}",
            ts::muted("You can try again later with /login or `agi login`.")
        );
        return (AuthChoice::SignInFailed, false);
    }
    after_agi_cloud_sign_in()
}

/// What setup says after any sign-in. It is a sign-in to the account, not to
/// Cloud: the plan may not include Cloud in the CLI, or may not have been read
/// yet, and the line must not say otherwise above the plan notice.
const SIGNED_IN_TO_ACCOUNT: &str = "Signed in to your account.";

/// What setup says for an account that was already signed in when setup
/// started: the account and, once read, its plan.
fn already_signed_in_line(plan: Option<&str>) -> String {
    match plan {
        Some(plan) => format!("Signed in to your account · {plan} plan"),
        None => SIGNED_IN_TO_ACCOUNT.to_string(),
    }
}

/// The sign-in line and the plan rows under it, as setup prints them for a plan
/// without Cloud in the CLI.
fn sign_in_without_cloud_report(notice: &str, columns: usize) -> (&'static str, Vec<String>) {
    (SIGNED_IN_TO_ACCOUNT, plan_notice_rows(notice, columns))
}

/// The plan notice as setup prints it: every line word-wrapped to the terminal
/// and indented under the sign-in line. The Upgrade URL is its own word on its
/// own line, so a narrow terminal moves it whole instead of cutting it.
fn plan_notice_rows(notice: &str, columns: usize) -> Vec<String> {
    const INDENT: &str = "  ";
    let width = columns
        .saturating_sub(MENU_ROW_MARGIN + INDENT.len())
        .max(1);
    notice
        .lines()
        .flat_map(|line| crate::tui::markdown_renderer::wrap_cols(line, width))
        .map(|row| format!("{INDENT}{row}"))
        .collect()
}

/// What setup does for an account signed in to AGI Cloud, now or earlier: carry
/// on when its plan includes Cloud in the CLI, otherwise state the plan and
/// offer what does work.
fn after_agi_cloud_sign_in() -> (AuthChoice, bool) {
    let Some(notice) = crate::plans::cloud_in_cli_notice(&crate::models::AccountRoute::load())
    else {
        return (AuthChoice::SignedIn, false);
    };
    let (heading, rows) = sign_in_without_cloud_report(&notice, terminal_columns());
    eprintln!("\n  {} {heading}", ts::success_header("✓"));
    for row in rows {
        eprintln!("{}", ts::muted(row));
    }
    eprintln!(
        "  {}\n",
        ts::muted("A local model or your own API key still works with this plan.")
    );
    match select_auth_provider_without_cloud() {
        Ok(choice) => (choice, true),
        Err(_) => (AuthChoice::Skip, true),
    }
}

fn local_provider_preference(auth_choice: &AuthChoice) -> Option<&'static str> {
    match auth_choice {
        AuthChoice::Local("auto") => None,
        AuthChoice::Local(provider) => Some(*provider),
        _ => None,
    }
}

/// Pure mapping for the "Other providers" submenu (`select_other_provider`).
/// Local submenu entries must resolve to LOCAL providers, never cloud login.
fn other_provider_choice_for_index(selection: usize) -> AuthChoice {
    match selection {
        0 => AuthChoice::ApiKeyProvider("openrouter"),
        1 => AuthChoice::ApiKeyProvider("nvidia"),
        2 => AuthChoice::Local("ollama"),
        3 => AuthChoice::Local("lmstudio"),
        _ => AuthChoice::Skip,
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// API key submenu
// ─────────────────────────────────────────────────────────────────────────────

async fn run_api_key_flow() -> Result<Option<&'static str>> {
    crate::auth::interactive_api_key_login_choice().await
}

fn model_picker_providers_after_key(
    saved: Option<&'static str>,
    current: Vec<&'static str>,
) -> Vec<&'static str> {
    match saved {
        Some(provider)
            if is_catalog_provider(provider)
                || model_catalog::models_for(provider).is_empty()
                    && crate::models::provider_from_name(provider)
                        .is_some_and(|named| crate::models::named::runs_named_models(&named)) =>
        {
            model_picker_providers_for_auth_choice(&AuthChoice::ApiKeyProvider(provider))
        }
        _ => current,
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Model selection (grouped by provider, latest only)
// ─────────────────────────────────────────────────────────────────────────────

struct ModelChoice {
    id: String,
    label: String,
    description: String,
    provider: String,
    has_reasoning: bool,
    is_default: bool,
}

/// Providers shown in the default onboarding model picker, in display order.
const DEFAULT_ONBOARDING_PROVIDERS: &[&str] = &["anthropic", "openai", "google"];

/// Build the onboarding model list from the bundled catalog.
///
/// For each provider we select up to 3 models using this priority order:
///   1. qualityTier == "best"   → shown as the flagship option.
///   2. qualityTier == "balanced" → shown as the everyday option.
///   3. qualityTier == "fast"   → shown as the quick-answers option.
///
/// Model descriptions are derived from qualityTier so they stay accurate as the
/// catalog evolves, no hardcoded model IDs or descriptions.
///
/// With an `account`, turns go to AGI Cloud, so only models its plan runs are
/// listed and the default is the one the plan starts on. A model saved here
/// counts as chosen, so listing one the plan refuses would refuse every turn.
fn onboarding_models(providers: &[&str], account: Option<&AccountRoute>) -> Vec<ModelChoice> {
    let default_id = account.map_or_else(model_catalog::default_model, AccountRoute::start_model);
    let choice = |model: &model_catalog::Model, description: &str| ModelChoice {
        id: model.id.clone(),
        label: if model.id == default_id {
            format!("{} (default)", model.display_name)
        } else {
            model.display_name.clone()
        },
        description: description.to_string(),
        provider: model.provider.clone(),
        has_reasoning: model.supports_reasoning,
        is_default: model.id == default_id,
    };
    let mut choices: Vec<ModelChoice> = Vec::new();

    for &provider in providers {
        let mut provider_models = model_catalog::models_for(provider);
        // Exclude deprecated / inactive models.
        provider_models.retain(|m| {
            m.status == "active" && account.is_none_or(|account| account.runs_managed(&m.id))
        });

        for tier in ["best", "balanced", "fast"] {
            let of_tier = |m: &&model_catalog::Model| {
                model_catalog::quality_tier_for_model(&m.id).as_deref() == Some(tier)
            };
            // The first active model for this provider and tier, or the default
            // when it is one of them.
            let candidate = provider_models
                .iter()
                .copied()
                .filter(of_tier)
                .find(|m| account.is_some() && m.id == default_id)
                .or_else(|| provider_models.iter().copied().find(of_tier));
            if let Some(model) = candidate {
                choices.push(choice(
                    model,
                    match tier {
                        "best" => "Most capable, complex work and research",
                        "fast" => "Fastest, quick answers and simple tasks",
                        _ => "Everyday tasks, quality and speed balanced",
                    },
                ));
            }
        }
        if choices.iter().all(|choice| choice.provider != provider) {
            choices.extend(
                provider_models
                    .iter()
                    .take(3)
                    .map(|model| choice(model, "Catalog model, provider-supplied metadata")),
            );
        }
    }
    if account.is_some_and(|account| account.runs_managed(default_id))
        && !choices.iter().any(|choice| choice.is_default)
    {
        if let Some(model) = model_catalog::find(default_id) {
            choices.insert(0, choice(model, "The model your plan starts on"));
        }
    }
    choices
}

fn provider_header(provider: &str) -> String {
    match provider {
        "anthropic" => "── Anthropic ──".to_string(),
        "openai" => "── OpenAI ──".to_string(),
        "google" => "── Google ──".to_string(),
        "xai" => "── xAI ──".to_string(),
        "openrouter" => "── OpenRouter ──".to_string(),
        "nvidia" => "── NVIDIA NIM ──".to_string(),
        "ollama-cloud" => "── Ollama Cloud ──".to_string(),
        "lmstudio" => "── LM Studio ──".to_string(),
        other => format!("── {other} ──"),
    }
}

fn model_picker_providers_for_auth_choice(auth_choice: &AuthChoice) -> Vec<&'static str> {
    match auth_choice {
        AuthChoice::Local(provider) | AuthChoice::ApiKeyProvider(provider) => vec![*provider],
        AuthChoice::Provider(provider) if is_catalog_provider(provider) => {
            vec![*provider]
        }
        _ => DEFAULT_ONBOARDING_PROVIDERS.to_vec(),
    }
}

fn is_catalog_provider(provider: &str) -> bool {
    model_catalog::providers()
        .iter()
        .any(|known| known.eq_ignore_ascii_case(provider))
}

fn select_model_for_providers(
    providers: &[&str],
    account: Option<&AccountRoute>,
) -> Result<(String, String, bool)> {
    eprintln!("\n  {}", ts::brand_header("Select Model"));
    eprintln!(
        "  {}\n",
        ts::muted("Access other models by running /model or in your config.toml")
    );
    let onboarding_models = onboarding_models(providers, account);
    if let ([provider], true) = (providers, onboarding_models.is_empty()) {
        if let Some(named) = crate::models::provider_from_name(provider)
            .filter(crate::models::named::runs_named_models)
        {
            let label = crate::design_system::provider_label(&named);
            let typed: String = dialoguer::Input::new()
                .with_prompt(format!(
                    "  Name of the model to run at {label}, as {label} writes it"
                ))
                .interact_text()
                .context("Failed to read the model name")?;
            return Ok((
                crate::models::named::session_name(&named, &typed),
                (*provider).to_string(),
                false,
            ));
        }
    }
    if onboarding_models.is_empty() {
        bail!(
            "No active onboarding models are available for {}",
            providers.join(", ")
        );
    }

    // Build display strings grouped by provider
    let mut items: Vec<String> = Vec::new();
    let mut current_provider = "";
    let label_width = onboarding_models
        .iter()
        .map(|model| model.label.chars().count())
        .max()
        .unwrap_or(0);

    for m in &onboarding_models {
        if m.provider != current_provider {
            current_provider = &m.provider;
            // Provider header embedded in the item text
            items.push(provider_header(&m.provider));
        }
        items.push(format!("  {:<label_width$}    {}", m.label, m.description));
    }

    // Map display items back to model indices (skip headers)
    let mut index_to_model: Vec<Option<usize>> = Vec::new();
    let mut current_prov = "";
    for (model_idx, m) in onboarding_models.iter().enumerate() {
        if m.provider != current_prov {
            current_prov = &m.provider;
            index_to_model.push(None); // header row
        }
        index_to_model.push(Some(model_idx));
    }

    // Start on the default, or on the first model (not its header).
    let default_idx = index_to_model
        .iter()
        .position(|index| index.is_some_and(|index| onboarding_models[index].is_default))
        .or_else(|| index_to_model.iter().position(Option::is_some))
        .unwrap_or(0);

    loop {
        let selection = menu("  Choose your default model", &items, default_idx)
            .context("Failed to display model menu")?;

        if let Some(Some(midx)) = index_to_model.get(selection) {
            let chosen = &onboarding_models[*midx];
            return Ok((
                chosen.id.clone(),
                chosen.provider.clone(),
                chosen.has_reasoning,
            ));
        }
        // User selected a header row, re-show
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Reasoning / effort level
// ─────────────────────────────────────────────────────────────────────────────

fn select_reasoning_effort(model_label: &str) -> Result<String> {
    eprintln!(
        "\n  {}",
        ts::brand_header(format!("Select Reasoning Level for {model_label}"))
    );
    eprintln!(
        "  {}\n",
        ts::muted("Press Enter to confirm or Esc to go back.")
    );

    let choices = &[
        "Low              Fast responses with lighter reasoning",
        "Medium           Balances speed and reasoning depth for everyday tasks",
        "High (default)   Greater reasoning depth for complex problems",
        "Extra high       Extra high reasoning depth for complex problems",
    ];

    let selection =
        menu("  Reasoning effort", choices, 2).context("Failed to display reasoning menu")?;

    Ok(match selection {
        0 => "low".to_string(),
        1 => "medium".to_string(),
        3 => "max".to_string(),
        _ => "high".to_string(),
    })
}

// ─────────────────────────────────────────────────────────────────────────────
// Config writer for model + reasoning
// ─────────────────────────────────────────────────────────────────────────────

pub(crate) fn update_config_model(
    model_id: &str,
    provider: &str,
    reasoning: Option<&str>,
) -> Result<()> {
    edit_default_config(|default| {
        default.insert(
            "model".to_string(),
            toml::Value::String(model_id.to_string()),
        );
        default.insert(
            "provider".to_string(),
            toml::Value::String(provider.to_string()),
        );
        match reasoning {
            Some(effort) => {
                default.insert(
                    "reasoning_effort".to_string(),
                    toml::Value::String(effort.to_string()),
                );
            }
            None => {
                default.remove("reasoning_effort");
            }
        }
    })
}

pub(crate) fn update_config_permission_mode(mode: PermissionMode) -> Result<()> {
    edit_default_config(|default| {
        default.remove("approval_mode");
        default.insert(
            "permission_mode".to_string(),
            toml::Value::String(mode.name().to_string()),
        );
    })
}

fn edit_default_config(edit: impl FnOnce(&mut toml::Table)) -> Result<()> {
    let dir = crate::config::CliConfig::config_dir()?;
    std::fs::create_dir_all(&dir)?;
    let config_path = dir.join("config.toml");
    let content = std::fs::read_to_string(&config_path).unwrap_or_default();
    let mut root: toml::Table = if content.trim().is_empty() {
        toml::Table::new()
    } else {
        toml::from_str(&content)
            .with_context(|| format!("Failed to parse {}", config_path.display()))?
    };

    let default_value = root
        .entry("default".to_string())
        .or_insert_with(|| toml::Value::Table(toml::Table::new()));
    if !default_value.is_table() {
        *default_value = toml::Value::Table(toml::Table::new());
    }
    edit(
        default_value
            .as_table_mut()
            .context("Failed to update [default] config table")?,
    );

    let rendered = toml::to_string_pretty(&toml::Value::Table(root))
        .context("Failed to serialize config.toml")?;
    crate::config::write_config_file(&config_path, &rendered)
}

// ─────────────────────────────────────────────────────────────────────────────
// Safety notes + permission mode
// ─────────────────────────────────────────────────────────────────────────────

fn print_safety_notes() {
    eprintln!("\n  {}", ts::brand_header("Before you start:"));
    eprintln!("  {}", ts::muted("─".repeat(50)));
    eprintln!();
    eprintln!("  {}  AGI can make mistakes.", ts::warning("•"));
    eprintln!(
        "      {}",
        ts::muted("Review the code it writes and commands it runs.")
    );
    eprintln!();
    eprintln!(
        "  {}  File edits and shell commands ask for your approval; read-only commands like ls run without asking.",
        ts::warning("•")
    );
    eprintln!(
        "      {}",
        ts::muted("Use Shift+Tab to cycle through autonomy levels.")
    );
    eprintln!();
}

fn permission_mode_choices() -> [String; 3] {
    [
        (
            crate::tui::MODE_DEFAULT,
            "Asks first, except read-only commands like ls (recommended)",
        ),
        (
            crate::tui::MODE_AUTO,
            "Edits and safe commands run, a second model checks other ordinary commands",
        ),
        (crate::tui::MODE_PLAN, "Read-only until you approve a plan"),
    ]
    .map(|(name, meaning)| format!("{name:<15}{meaning}"))
}

fn select_permission_mode() -> Result<PermissionMode> {
    let choices = permission_mode_choices();

    eprintln!(
        "  {}\n",
        ts::muted("Decide how much autonomy you want to grant:")
    );

    let selection =
        menu("  Default permission mode", &choices, 0).context("Failed to display mode menu")?;

    Ok(match selection {
        1 => PermissionMode::AcceptEdits,
        2 => PermissionMode::Plan,
        _ => PermissionMode::Default,
    })
}

// ─────────────────────────────────────────────────────────────────────────────
// Wait for Enter
// ─────────────────────────────────────────────────────────────────────────────

fn wait_for_enter() {
    eprintln!(
        "\n  {} {}",
        ts::brand_header("Press Enter to start..."),
        ts::muted("(or Ctrl+C to quit)")
    );
    let _ = dialoguer::Input::<String>::new()
        .allow_empty(true)
        .interact_text();
}

// ─────────────────────────────────────────────────────────────────────────────
// Main onboarding entry point
// ─────────────────────────────────────────────────────────────────────────────

/// Ask "Choose how to connect" and carry out the choice. `None` when the
/// question was interrupted. The step comes back unanswered (`persist` false)
/// when a sign-in failed, so a later setup asks again.
async fn connection_step() -> Option<(ConnectionStep, bool)> {
    // A config root that already holds an AGI Cloud session (an earlier
    // `agi login`) is not asked to connect again.
    let signed_in = crate::auth::auth_status()
        .ok()
        .is_some_and(|entries| already_signed_in_to_agi(&entries));
    let auth_choice = if signed_in {
        AuthChoice::SignedIn
    } else {
        select_auth_provider().ok()?
    };

    let (auth_choice, plan_ended_cloud) = match auth_choice {
        AuthChoice::Provider(provider)
            if crate::auth::is_agiworkforce_login_provider(Some(provider)) =>
        {
            agi_cloud_sign_in(provider).await
        }
        AuthChoice::SignedIn => {
            crate::tier_cache::ensure_plan_models_cached().await;
            after_agi_cloud_sign_in()
        }
        other => (other, false),
    };
    let auth_choice = match auth_choice {
        AuthChoice::OtherProviders => select_other_provider().unwrap_or(AuthChoice::Skip),
        other => other,
    };

    let mut model_providers = model_picker_providers_for_auth_choice(&auth_choice);
    let summary = match auth_choice {
        AuthChoice::Local(_) => {
            // Local-only path: no account, no cloud login. The cloud login menu
            // must never appear here (the v1 local-only first-run bug).
            eprintln!(
                "\n  {} Local model, no account needed.",
                ts::success_header("✓")
            );
            eprintln!(
                "  {}",
                ts::muted(format!(
                    "Runs on your machine. Start Ollama or LM Studio, then {}",
                    local_pull_hint()
                ))
            );
            "Local model, no account needed".to_string()
        }
        AuthChoice::Provider(provider) => {
            if let Err(e) = crate::auth::interactive_login_for_provider(Some(provider)).await {
                eprintln!("{}", setup_failure_line("Authentication failed", &e));
                eprintln!(
                    "  {}",
                    ts::muted("You can try again later with /login or `agi login`.")
                );
            }
            format!("Connected {provider}")
        }
        AuthChoice::ApiKeyProvider(provider) => {
            if let Err(e) = crate::auth::interactive_api_key_login_for_provider(provider).await {
                eprintln!("{}", setup_failure_line("API key setup failed", &e));
                eprintln!(
                    "  {}",
                    ts::muted("You can try again later with /login or `agi login`.")
                );
            }
            format!("{provider} API key")
        }
        AuthChoice::ApiKey => {
            match run_api_key_flow().await {
                Ok(saved) => {
                    model_providers = model_picker_providers_after_key(
                        saved,
                        std::mem::take(&mut model_providers),
                    );
                }
                Err(e) => {
                    eprintln!("{}", setup_failure_line("API key setup failed", &e));
                    eprintln!(
                        "  {}",
                        ts::muted("You can try again later with /login or `agi login`.")
                    );
                }
            }
            "Your own API key".to_string()
        }
        AuthChoice::SignedIn => {
            let plan = crate::tier_cache::read_tier_cache().map(|cached| cached.status_label());
            let line = already_signed_in_line(plan.as_deref());
            eprintln!("\n  {} {line}", ts::success_header("✓"));
            eprintln!(
                "  {}",
                ts::muted("`agi logout` signs out; /login connects another provider.")
            );
            line
        }
        AuthChoice::SignInFailed => "AGI Cloud sign-in did not finish".to_string(),
        AuthChoice::OtherProviders | AuthChoice::Skip => {
            eprintln!("\n  {} Skipped authentication.", ts::muted("→"));
            eprintln!(
                "  {}",
                ts::muted("Use /login or `agi login` to authenticate later.")
            );
            "Skipped connecting; /login connects later".to_string()
        }
    };
    let step = ConnectionStep {
        summary,
        local: matches!(auth_choice, AuthChoice::Local(_)),
        local_provider: local_provider_preference(&auth_choice).map(str::to_string),
        model_providers: model_providers.iter().map(|p| p.to_string()).collect(),
        // A plan that does not include Cloud in the CLI, with nothing else
        // chosen, has no model to pick here: every one listed would be saved
        // with a vendor it holds no key for.
        no_model_step: plan_ended_cloud && matches!(auth_choice, AuthChoice::Skip),
        managed: matches!(auth_choice, AuthChoice::SignedIn),
    };
    Some((step, !matches!(auth_choice, AuthChoice::SignInFailed)))
}

/// Choose the default model for the connection chosen before it.
async fn model_step(connection: &ConnectionStep) {
    let account = if connection.managed {
        crate::tier_cache::ensure_plan_models_cached().await;
        Some(AccountRoute::load_for_labels())
    } else {
        None
    };
    let model_selection = if connection.no_model_step {
        Err(anyhow::anyhow!("no model is chosen for this plan here"))
    } else if connection.local {
        select_local_model(connection.local_provider.as_deref()).await
    } else {
        let providers: Vec<&str> = connection
            .model_providers
            .iter()
            .map(String::as_str)
            .collect();
        select_model_for_providers(&providers, account.as_ref())
    };
    match model_selection {
        Ok((model_id, provider, has_reasoning)) => {
            let reasoning = if has_reasoning {
                select_reasoning_effort(&model_catalog::display_name(&model_id)).ok()
            } else {
                None
            };

            if let Err(e) = update_config_model(&model_id, &provider, reasoning.as_deref()) {
                eprintln!(
                    "  {} Failed to save model selection: {}",
                    ts::warning_header("⚠"),
                    e
                );
            } else {
                eprintln!(
                    "\n  {} Using {} {}",
                    ts::success_header("✓"),
                    ts::brand_header(model_catalog::display_name(&model_id)),
                    ts::muted(
                        reasoning
                            .as_ref()
                            .map(|r| format!("with {} reasoning", r))
                            .unwrap_or_default()
                    )
                );
            }
        }
        Err(_) if connection.no_model_step => {
            eprintln!("\n  {} No model chosen.", ts::muted("→"));
            eprintln!(
                "  {}",
                ts::muted("Run /model once a local model or your own key is set up.")
            );
        }
        Err(_) if connection.local => {
            eprintln!("\n  {} No local model selected.", ts::muted("→"));
            eprintln!(
                "  {}",
                ts::muted("Leaving the existing model config unchanged. Run `agi models scan` and `agi models set <model>` after starting Ollama or LM Studio.")
            );
        }
        Err(_) => {
            eprintln!(
                "\n  {} Using default model ({}).",
                ts::muted("→"),
                model_catalog::display_name(
                    account
                        .as_ref()
                        .map_or_else(model_catalog::default_model, AccountRoute::start_model)
                )
            );
        }
    }
}

/// The line a resumed setup prints for a question answered on an earlier run.
fn answered_earlier(what: &str) -> String {
    format!("{what} (answered earlier)")
}

fn setup_interrupted() -> Result<bool> {
    eprintln!(
        "\n  {}",
        ts::muted("Setup interrupted. Run agi again to pick up where you left off.")
    );
    Ok(false)
}

/// Run the interactive first-run onboarding wizard.
/// Returns `Ok(true)` if completed, `Ok(false)` if skipped/interrupted.
///
/// Each answer is saved as it is given, so a setup stopped part way resumes at
/// the first question still unanswered. A setup that already finished (an
/// explicit `agi onboarding` or `/onboarding`) asks everything again.
pub async fn run_onboarding() -> Result<bool> {
    // Step 1: Welcome banner
    print_welcome_banner();

    // Step 2: Trust current directory (the trust registry keeps this answer).
    match ensure_current_directory_trusted() {
        Ok(true) => {}
        Ok(false) => return Ok(false),
        Err(_) => return setup_interrupted(),
    }

    let mut progress = if is_setup_complete() {
        clear_setup_progress();
        SetupProgress::default()
    } else {
        load_setup_progress()
    };
    if progress != SetupProgress::default() {
        eprintln!("\n  {}", ts::muted("Picking up setup where you left off."));
    }

    // Steps 3 and 4: how to connect, and the sign-in or key it needs.
    let connection = match progress.connection.clone() {
        Some(connection) => {
            eprintln!(
                "  {} {}",
                ts::success_header("✓"),
                answered_earlier(&connection.summary)
            );
            connection
        }
        None => {
            let Some((connection, persist)) = connection_step().await else {
                return setup_interrupted();
            };
            if persist {
                progress.connection = Some(connection.clone());
                save_setup_progress(&progress);
            }
            connection
        }
    };

    // Step 5: Model selection, local choice picks a local model so a local-only
    // user never ends up with a cloud default they cannot run offline.
    if progress.model_chosen {
        let model = crate::config::CliConfig::load()
            .map(|config| config.default.model)
            .unwrap_or_default();
        if !model.is_empty() {
            eprintln!(
                "  {} {}",
                ts::success_header("✓"),
                answered_earlier(&format!("Model {model}"))
            );
        }
    } else {
        model_step(&connection).await;
        progress.model_chosen = true;
        save_setup_progress(&progress);
    }

    // Step 6: Safety notes + permission mode
    print_safety_notes();

    if let Some(pinned) = crate::permissions::managed_permission_mode() {
        eprintln!(
            "  {}",
            ts::muted(format!(
                "Your organization's policy sets tool approval to {}.",
                pinned.name()
            ))
        );
    } else if progress.permission_chosen {
        eprintln!(
            "  {} {}",
            ts::success_header("✓"),
            answered_earlier("Permission mode")
        );
    } else {
        let Ok(permission_mode) = select_permission_mode() else {
            return setup_interrupted();
        };

        if let Err(e) = update_config_permission_mode(permission_mode) {
            eprintln!(
                "  {} Failed to save permission mode: {}",
                ts::warning_header("⚠"),
                e
            );
        }
        progress.permission_chosen = true;
        save_setup_progress(&progress);
    }

    eprintln!(
        "\n  {}\n  {}",
        ts::accent_header("Memory"),
        ts::muted(format!(
            "Lasting instructions live in {} (one file per mode: Local, Your key and AGI Cloud) and a project's AGENTS.md or CLAUDE.md. Ask the agent to remember something and it saves it there; /memory shows what this session loads.",
            config_folder_label()
        ))
    );
    if !progress.bell_chosen {
        let bell =
            crate::output::confirm("  Ring the terminal bell when a long turn finishes?", false);
        let saved = crate::config::CliConfig::save_user_value("bell", &bell.to_string());
        if let Err(e) = saved {
            eprintln!(
                "  {} Failed to save the notification choice: {}",
                ts::warning_header("⚠"),
                e
            );
        } else if bell {
            eprintln!(
                "  {}",
                ts::muted("Turn it off with /config set bell false.")
            );
        }
        progress.bell_chosen = true;
        save_setup_progress(&progress);
    }

    // Step 7: every question is answered, so setup is complete whether or not
    // the person presses Enter below; a Ctrl+C there quits without undoing it.
    if let Err(e) = mark_setup_complete() {
        eprintln!("  Warning: could not write setup marker: {}", e);
    }

    // Step 8: Wait for Enter
    wait_for_enter();

    let hcfg = crate::hooks::load_hooks_or_default();
    crate::hooks::run_hooks(
        &hcfg,
        crate::hooks::HookEvent::Setup,
        &crate::hooks::HookInput {
            event: "Setup".to_string(),
            session_id: None,
            model: None,
            tool_name: None,
            tool_args: None,
            tool_output: None,
            message: Some("first-run setup complete".to_string()),
            tool_execution: None,
        },
    )
    .await;

    eprintln!();
    Ok(true)
}

#[cfg(test)]
mod setup_progress_tests {
    use super::*;

    // CLI-MANAGED-DEFAULT-MODEL-PLAN-01
    #[test]
    fn setup_lists_only_models_the_signed_in_plan_runs_and_starts_on_its_default() {
        use crate::tier_cache::UserTier;
        for tier in [UserTier::Premium, UserTier::Team, UserTier::Max] {
            let account = AccountRoute::with(true, Some(tier.clone()));
            let choices = onboarding_models(DEFAULT_ONBOARDING_PROVIDERS, Some(&account));
            let refused: Vec<&str> = choices
                .iter()
                .filter(|choice| !account.runs_managed(&choice.id))
                .map(|choice| choice.id.as_str())
                .collect();
            assert!(refused.is_empty(), "{tier:?} would be refused {refused:?}");
            let defaults: Vec<&str> = choices
                .iter()
                .filter(|choice| choice.is_default)
                .map(|choice| choice.id.as_str())
                .collect();
            assert_eq!(defaults, [account.start_model()], "{tier:?}");
        }
    }

    fn local_connection() -> ConnectionStep {
        ConnectionStep {
            summary: "Local model, no account needed".to_string(),
            local: true,
            local_provider: Some("lmstudio".to_string()),
            model_providers: Vec::new(),
            no_model_step: false,
            managed: false,
        }
    }

    #[test]
    fn an_interrupted_setup_keeps_each_answer_for_the_next_launch() {
        let home = tempfile::tempdir().expect("home");
        assert_eq!(
            load_setup_progress_in(home.path()),
            SetupProgress::default()
        );
        let progress = SetupProgress {
            connection: Some(local_connection()),
            model_chosen: true,
            ..SetupProgress::default()
        };
        save_setup_progress_in(home.path(), &progress);
        let resumed = load_setup_progress_in(home.path());
        assert_eq!(resumed, progress);
        assert!(
            !resumed.permission_chosen,
            "the first unanswered question is the one asked next"
        );
        assert!(!home.path().join(".setup_complete").exists());
    }

    #[test]
    fn finishing_setup_starts_the_next_one_from_the_top() {
        let home = tempfile::tempdir().expect("home");
        save_setup_progress_in(
            home.path(),
            &SetupProgress {
                connection: Some(local_connection()),
                ..SetupProgress::default()
            },
        );
        mark_setup_complete_in(home.path()).expect("marker");
        assert!(home.path().join(".setup_complete").exists());
        assert_eq!(
            load_setup_progress_in(home.path()),
            SetupProgress::default()
        );
    }

    #[test]
    fn a_damaged_progress_file_asks_every_question_again() {
        let home = tempfile::tempdir().expect("home");
        std::fs::write(home.path().join(SETUP_PROGRESS_FILE), "{not json").expect("write");
        assert_eq!(
            load_setup_progress_in(home.path()),
            SetupProgress::default()
        );
    }

    #[test]
    fn an_account_already_signed_in_is_named_with_its_plan() {
        assert_eq!(
            already_signed_in_line(Some("Enterprise")),
            "Signed in to your account · Enterprise plan"
        );
        assert_eq!(already_signed_in_line(None), SIGNED_IN_TO_ACCOUNT);
    }
}

#[cfg(test)]
mod trust_prompt_tests {
    use super::{trust_choice_for, trust_prompt_choices, TrustChoice};

    #[test]
    fn the_prompt_offers_a_restricted_open_between_trusting_and_quitting() {
        let choices = trust_prompt_choices(true);
        assert_eq!(choices.len(), 3);
        assert!(choices[1].contains("Open restricted"));
        assert_eq!(trust_choice_for(true, 0), TrustChoice::Grant);
        assert_eq!(trust_choice_for(true, 1), TrustChoice::OpenRestricted);
        assert_eq!(trust_choice_for(true, 2), TrustChoice::Quit);
    }

    #[test]
    fn a_managed_device_that_forbids_grants_offers_only_restricted_or_quit() {
        let choices = trust_prompt_choices(false);
        assert_eq!(choices.len(), 2);
        assert!(choices[0].contains("Open restricted"));
        assert_eq!(trust_choice_for(false, 0), TrustChoice::OpenRestricted);
        assert_eq!(trust_choice_for(false, 1), TrustChoice::Quit);
    }
}

#[cfg(test)]
mod local_first_run_tests {
    use super::{
        already_signed_in_to_agi, auth_choice_for_index, auth_choice_without_cloud_for_index,
        connect_rows_without_cloud, fit_menu_rows_to, indent_lines, no_ollama_models_advice,
        other_provider_choice_for_index, permission_mode_choices, plan_notice_rows,
        trust_prompt_choices, AuthChoice, CONNECT_ROWS,
    };

    #[test]
    fn an_active_agi_session_skips_the_connect_menu() {
        let entry = |provider: &str, status: &str| crate::auth::AuthStatusEntry {
            provider: provider.to_string(),
            auth_type: "AGI OAuth".to_string(),
            status: status.to_string(),
            expires_in: None,
            has_refresh_token: true,
            permissions_secure: true,
            last_used: None,
        };
        assert!(already_signed_in_to_agi(&[entry("agiworkforce", "active")]));
        assert!(!already_signed_in_to_agi(&[entry(
            "agiworkforce",
            "expired"
        )]));
        assert!(!already_signed_in_to_agi(&[entry("anthropic", "active")]));
        assert!(!already_signed_in_to_agi(&[]));
    }

    /// Terminal rows a menu row takes at `columns`, with dialoguer's marker.
    fn rendered_rows(row: &str, columns: usize) -> usize {
        (crate::tui::display_width(row) + 2).div_ceil(columns)
    }

    #[test]
    fn every_first_run_menu_row_fits_one_terminal_row_at_80_columns() {
        let menus: Vec<Vec<String>> = vec![
            CONNECT_ROWS.iter().map(|row| row.to_string()).collect(),
            connect_rows_without_cloud()
                .iter()
                .map(|row| row.to_string())
                .collect(),
            permission_mode_choices().to_vec(),
            trust_prompt_choices(true)
                .iter()
                .map(|row| row.to_string())
                .collect(),
        ];
        for menu in menus {
            for row in fit_menu_rows_to(menu.as_slice(), 80) {
                assert_eq!(rendered_rows(&row, 80), 1, "{row:?} wraps at 80 columns");
            }
        }
    }

    #[test]
    fn no_connect_row_is_clipped_at_80_columns() {
        for row in CONNECT_ROWS {
            let fitted = fit_menu_rows_to(&[row], 80);
            assert_eq!(fitted[0], row, "{row:?} loses words at 80 columns");
        }
    }

    #[test]
    fn the_permission_menu_keeps_its_recommendation_visible_at_80_columns() {
        let rows = fit_menu_rows_to(&permission_mode_choices(), 80);
        assert!(rows[0].contains("(recommended)"), "{:?}", rows[0]);
        assert!(!rows[0].contains('…'), "{:?}", rows[0]);
    }

    #[test]
    fn a_wide_terminal_leaves_menu_rows_untouched() {
        let rows = ["Local model   Run AI locally"];
        assert_eq!(fit_menu_rows_to(&rows, 200), vec![rows[0].to_string()]);
    }

    #[test]
    fn the_ollama_pull_command_is_never_a_sentence() {
        assert_eq!(
            no_ollama_models_advice(Some("llama-fixture")),
            "No installed Ollama models were detected. Start Ollama and run `ollama pull llama-fixture`, or enter an installed model name."
        );
        let without = no_ollama_models_advice(None);
        assert!(without.contains("`ollama pull <model>`"), "{without}");
        assert!(!without.contains("an Ollama model"), "{without}");
    }

    #[test]
    fn a_server_report_is_indented_like_the_setup_text_around_it() {
        assert_eq!(
            indent_lines(
                "Local model servers\n\nollama  not running  url\n  hint\n",
                "  "
            ),
            "  Local model servers\n\n  ollama  not running  url\n    hint"
        );
    }

    #[test]
    fn the_menu_after_a_refused_plan_offers_local_own_key_and_never_cloud() {
        assert_eq!(
            auth_choice_without_cloud_for_index(0),
            AuthChoice::Local("auto")
        );
        assert_eq!(auth_choice_without_cloud_for_index(1), AuthChoice::ApiKey);
        assert_eq!(
            auth_choice_without_cloud_for_index(2),
            AuthChoice::OtherProviders
        );
        assert_eq!(auth_choice_without_cloud_for_index(3), AuthChoice::Skip);
        for index in 0..8 {
            assert_ne!(
                auth_choice_without_cloud_for_index(index),
                AuthChoice::Provider("agiworkforce"),
                "index {index}"
            );
        }
    }

    #[test]
    fn local_model_choice_resolves_to_local_not_cloud_login() {
        // Primary menu index 0 = "Local model, no account required".
        assert_eq!(auth_choice_for_index(0), AuthChoice::Local("auto"));
        // It must NOT route into any cloud login path (the v1 first-run bug).
        assert!(!matches!(
            auth_choice_for_index(0),
            AuthChoice::Provider(_) | AuthChoice::ApiKey | AuthChoice::OtherProviders
        ));
    }

    #[test]
    fn other_providers_ollama_entry_resolves_to_local() {
        assert_eq!(
            other_provider_choice_for_index(2),
            AuthChoice::Local("ollama")
        );
    }

    #[test]
    fn other_providers_lmstudio_entry_resolves_to_local() {
        assert_eq!(
            other_provider_choice_for_index(3),
            AuthChoice::Local("lmstudio")
        );
    }

    #[test]
    fn cloud_providers_still_resolve_to_provider_login() {
        assert_eq!(
            auth_choice_for_index(3),
            AuthChoice::Provider("agiworkforce")
        );
        for index in 0..=4 {
            assert_ne!(
                other_provider_choice_for_index(index),
                AuthChoice::Provider("copilot")
            );
        }
        assert_eq!(other_provider_choice_for_index(4), AuthChoice::Skip);
    }

    #[test]
    fn api_key_providers_do_not_route_to_oauth_login() {
        assert_eq!(
            other_provider_choice_for_index(0),
            AuthChoice::ApiKeyProvider("openrouter")
        );
        assert_eq!(
            other_provider_choice_for_index(1),
            AuthChoice::ApiKeyProvider("nvidia")
        );
    }

    #[test]
    fn the_plan_notice_keeps_the_upgrade_url_whole_on_its_own_row_at_80_and_120_columns() {
        use crate::models::AccountRoute;
        use crate::tier_cache::UserTier;
        let notice =
            crate::plans::cloud_in_cli_notice(&AccountRoute::with(true, Some(UserTier::Free)))
                .expect("Free has no Cloud in the CLI");
        let url = notice
            .lines()
            .last()
            .and_then(|line| line.strip_prefix("Upgrade: "))
            .expect("the notice ends in the Upgrade URL")
            .to_string();
        // A production-length link, whatever the test machine's API base is.
        let long = notice.replace(&url, "https://agiworkforce.example/pricing");
        for columns in [80usize, 120] {
            let rows = plan_notice_rows(&long, columns);
            assert!(
                rows.iter().all(|row| row.chars().count() <= columns - 2),
                "{columns}: {rows:?}"
            );
            let with_url: Vec<&String> =
                rows.iter().filter(|row| row.contains("pricing")).collect();
            assert_eq!(with_url.len(), 1, "{columns}: {rows:?}");
            assert_eq!(
                with_url[0], "  Upgrade: https://agiworkforce.example/pricing",
                "{columns}: {rows:?}"
            );
        }
    }

    // CLI-FREE-SIGNED-IN-TO-CLOUD-COPY-01
    #[test]
    fn a_free_sign_in_does_not_say_signed_in_to_cloud_above_the_notice_that_says_it_has_none() {
        use crate::models::AccountRoute;
        use crate::tier_cache::UserTier;
        let notice =
            crate::plans::cloud_in_cli_notice(&AccountRoute::with(true, Some(UserTier::Free)))
                .expect("Free has no Cloud in the CLI");
        let (heading, rows) = super::sign_in_without_cloud_report(&notice, 80);
        assert_eq!(heading, "Signed in to your account.");
        assert!(!heading.contains("Cloud"), "{heading}");
        assert!(
            rows[0].contains("does not include Cloud in the CLI"),
            "{rows:?}"
        );
    }

    #[test]
    fn the_plan_sentence_wraps_on_words_at_80_columns() {
        let rows = plan_notice_rows(
            "Your Free plan does not include Cloud in the CLI and VS Code; Premium and higher plans do.\nUpgrade: https://example.test/pricing",
            80,
        );
        assert_eq!(
            rows,
            vec![
                "  Your Free plan does not include Cloud in the CLI and VS Code; Premium and",
                "  higher plans do.",
                "  Upgrade: https://example.test/pricing",
            ]
        );
    }

    #[test]
    fn local_choice_carries_a_local_provider_not_a_cloud_default() {
        match auth_choice_for_index(0) {
            AuthChoice::Local(p) => assert_eq!(p, "auto"),
            other => panic!("expected Local, got {other:?}"),
        }
    }
}

fn setup_failure_line(what: &str, error: &anyhow::Error) -> String {
    format!(
        "\n  {} {what}: {}",
        ts::warning_header("⚠"),
        crate::terminal_text::sanitize_terminal_text(&format!("{error:#}"))
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sign_in_failure_carries_no_terminal_escape() {
        let failure = anyhow::anyhow!("server said \u{1b}]52;c;cm0gLXJmIC8=\u{7}\u{1b}[2Jpwned");
        let line = setup_failure_line("Authentication failed", &failure);
        assert!(!line.contains('\u{7}'), "{line:?}");
        assert!(!line.contains("\u{1b}]"), "{line:?}");
        assert!(!line.contains("\u{1b}[2J"), "{line:?}");
        assert!(line.contains("pwned"), "{line:?}");
    }

    #[test]
    fn a_key_for_a_catalog_provider_offers_that_providers_models() {
        let defaults = DEFAULT_ONBOARDING_PROVIDERS.to_vec();
        let keyed = model_catalog::providers()
            .into_iter()
            .find(|provider| {
                crate::auth::is_api_key_provider(provider)
                    && !DEFAULT_ONBOARDING_PROVIDERS.contains(provider)
            })
            .expect("the catalog lists a key provider outside the default picker");
        assert_eq!(
            model_picker_providers_after_key(Some(keyed), defaults.clone()),
            vec![keyed]
        );
        assert!(!is_catalog_provider("brave"));
        assert_eq!(
            model_picker_providers_after_key(Some("brave"), defaults.clone()),
            defaults
        );
        assert_eq!(
            model_picker_providers_after_key(None, defaults.clone()),
            defaults
        );
    }

    #[test]
    fn the_working_path_abbreviates_the_home_directory() {
        let home = std::path::Path::new("/home/dev");
        assert_eq!(
            home_relative_path(std::path::Path::new("/home/dev"), Some(home)),
            "~"
        );
        assert_eq!(
            home_relative_path(std::path::Path::new("/home/dev/code/app"), Some(home)),
            format!("~{}code/app", std::path::MAIN_SEPARATOR)
        );
        assert_eq!(
            home_relative_path(std::path::Path::new("/srv/app"), Some(home)),
            "/srv/app"
        );
        assert_eq!(
            home_relative_path(std::path::Path::new("/srv/app"), None),
            "/srv/app"
        );
    }

    #[test]
    fn the_fast_mode_note_quotes_the_catalog_rate_in_credits() {
        let model = model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.input_price_per_1m > 0.0)
            .expect("the catalog prices at least one model");
        let note = fast_mode_cost_note(&model.id).expect("a priced model has a note");
        assert!(note.contains("credits per 1M tokens"), "{note}");
        assert!(note.ends_with("(input / output)"), "{note}");
        assert!(!note.contains('$'), "{note}");
    }

    #[test]
    fn the_welcome_names_no_model_before_one_is_chosen() {
        let lines = welcome_identity_lines("~/projects/fixture".to_string()).join("\n");
        let default_name = model_catalog::display_name(model_catalog::default_model());
        assert!(!lines.contains(&default_name), "{lines}");
        assert!(lines.contains(crate::PRODUCT_NAME), "{lines}");
        assert!(lines.contains("~/projects/fixture"), "{lines}");
    }

    #[test]
    fn the_second_permission_choice_describes_the_auto_posture() {
        let choices = permission_mode_choices();
        let auto = &choices[1];
        assert!(auto.starts_with("Auto"), "{auto}");
        assert!(auto.contains("safe commands run"), "{auto}");
        assert!(
            auto.contains("a second model checks other ordinary commands"),
            "{auto}"
        );
        assert!(!auto.contains("commands still ask"), "{auto}");
    }

    #[test]
    fn the_default_permission_choice_names_what_runs_without_asking() {
        let choices = permission_mode_choices();
        let ask = &choices[0];
        assert!(ask.starts_with(crate::tui::MODE_DEFAULT), "{ask}");
        assert!(ask.contains("read-only"), "{ask}");
        assert!(!ask.contains("every"), "{ask}");
    }

    #[test]
    fn a_model_the_catalog_does_not_price_has_no_fast_mode_note() {
        assert_eq!(fast_mode_cost_note("no-such-model-in-the-catalog"), None);
    }
}
