use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;

/// Tracks where each config value originated (global file, project file, or env var).
#[derive(Debug, Clone, Default)]
pub struct ConfigSource {
    pub global_path: Option<PathBuf>,
    pub project_path: Option<PathBuf>,
    pub env_overrides: Vec<String>,
    pub repository_permission_mode: Option<crate::cli_options::PermissionMode>,
}

/// Top-level CLI configuration, loaded from ~/.agiworkforce/config.toml
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CliConfig {
    #[serde(default, skip_serializing_if = "WorktreeApplyConfig::is_default")]
    pub worktree_apply: WorktreeApplyConfig,
    #[serde(default = "DefaultConfig::new")]
    pub default: DefaultConfig,

    #[serde(default)]
    pub ui: UiConfig,

    #[serde(default)]
    pub providers: HashMap<String, ProviderConfig>,

    /// Read from the user's global config only: `merge_from` never copies it,
    /// so a repository's project config cannot opt its users into reporting.
    #[serde(default, skip_serializing_if = "TelemetryConfig::is_default")]
    pub telemetry: TelemetryConfig,

    #[serde(default, skip_serializing_if = "UpdatesConfig::is_default")]
    pub updates: UpdatesConfig,

    /// Tracks provenance of configuration values. Excluded from serialization.
    #[serde(skip)]
    pub source: ConfigSource,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct WorktreeApplyConfig {
    pub max_files: usize,
    pub max_file_bytes: u64,
    pub max_total_bytes: u64,
    pub max_preview_bytes: usize,
}

impl Default for WorktreeApplyConfig {
    fn default() -> Self {
        let max_file_bytes = agiworkforce_worktree::checkpoint::MAX_UNTRACKED_FILE_BYTES;
        Self {
            max_files: 256,
            max_file_bytes,
            max_total_bytes: max_file_bytes * 8,
            max_preview_bytes: agiworkforce_protocol::workspace_files::MAX_EDITOR_TEXT_BYTES,
        }
    }
}

impl WorktreeApplyConfig {
    fn is_default(&self) -> bool {
        self == &Self::default()
    }
    pub fn validate(&self) -> Result<()> {
        anyhow::ensure!(
            self.max_files > 0
                && self.max_file_bytes > 0
                && self.max_file_bytes < crate::process_tree::MAX_CAPTURED_PIPE_BYTES
                && self.max_total_bytes >= self.max_file_bytes
                && self.max_preview_bytes
                    <= agiworkforce_protocol::workspace_files::MAX_EDITOR_TEXT_BYTES,
            "The configured worktree apply limits are invalid"
        );
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TelemetryConfig {
    #[serde(default)]
    pub crash_reports: bool,
    #[serde(default = "product_analytics_default")]
    pub product_analytics: bool,
}

fn product_analytics_default() -> bool {
    true
}

impl Default for TelemetryConfig {
    fn default() -> Self {
        Self {
            crash_reports: false,
            product_analytics: product_analytics_default(),
        }
    }
}

impl TelemetryConfig {
    pub fn is_default(&self) -> bool {
        self == &Self::default()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdatesConfig {
    #[serde(default = "check_on_startup_default")]
    pub check_on_startup: bool,
}

fn check_on_startup_default() -> bool {
    true
}

impl Default for UpdatesConfig {
    fn default() -> Self {
        Self {
            check_on_startup: check_on_startup_default(),
        }
    }
}

impl UpdatesConfig {
    pub fn is_default(&self) -> bool {
        self == &Self::default()
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UiConfig {
    /// Output style to apply to new sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_style: Option<String>,

    /// Privacy boundary to apply to new sessions: local, byok, or managed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub privacy_mode: Option<String>,

    /// Terminal theme slug: auto | dark | light | ansi | high-contrast-dark |
    /// high-contrast-light | colorblind. Read at startup so a theme chosen in the picker or via
    /// `/theme` survives a restart.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub theme: Option<String>,

    /// Which fields the full-screen TUI puts in the terminal window title. Saved by `/title`
    /// and applied at startup.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub terminal_title: Option<crate::tui::widgets::terminal_title_setup::TerminalTitleConfig>,

    /// Hold the full-screen TUI's spinner and shimmer still.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reduced_motion: Option<bool>,

    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bell_on_finish: Option<bool>,

    /// Screen reader mode: the line-based REPL with labelled `you:` and `agi:` lines,
    /// plain output, numbered menus answered by a digit and a bell when input is needed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub screen_reader: Option<bool>,

    /// Line-editing mode for the classic REPL: `emacs` or `vi`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edit_mode: Option<String>,

    /// Full-screen TUI action bindings such as `ctrl+p` or `f2`.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub keybindings: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DefaultConfig {
    #[serde(default = "default_model")]
    pub model: String,

    #[serde(default = "default_provider")]
    pub provider: String,

    #[serde(default = "default_stream")]
    pub stream: bool,

    #[serde(default = "default_max_tokens")]
    pub max_tokens: u32,

    /// Temperature for LLM sampling (0.0 - 1.0). None uses provider default.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub temperature: Option<f32>,

    /// Ordered list of fallback models to try on failure.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fallback_chain: Vec<String>,

    /// Model to use in fast mode (cheaper/faster alternative).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fast_model: Option<String>,

    /// Reasoning effort chosen at onboarding: low, medium, high, max.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning_effort: Option<String>,

    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub keep_history: Option<bool>,

    /// Permission posture applied when no flag or client names one:
    /// `default`, `plan`, `auto` (also spelled `acceptEdits`) or `dontAsk`.
    /// Unset means `default`.
    ///
    /// `bypassPermissions` is deliberately not storable here. A persisted
    /// setting that disables every approval would follow a synced dotfile or a
    /// shared checkout onto machines whose owner never chose it; bypass stays a
    /// per-run flag or a per-turn choice.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub permission_mode: Option<String>,

    /// Sandbox for the commands the agent runs: `read-only`, `contained` (the
    /// default) or `unrestricted`. A repository's config can tighten it, never
    /// loosen it, and `/sandbox` changes it for the running session. Under
    /// `unrestricted`, the command checks are best-effort and cannot stop every
    /// destructive spelling of a command.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sandbox_mode: Option<String>,

    /// Model for code review (defaults to main model).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub review_model: Option<String>,

    /// Cloud mode default model (top agentic coding models only).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cloud_model: Option<String>,

    /// MCP server initialize timeout in seconds (default: 30).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mcp_initialize_timeout: Option<u64>,

    /// MCP tool call timeout in seconds (default: 120).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mcp_call_tool_timeout: Option<u64>,

    /// Whether a config file, the environment or a settings change named the
    /// model. Comparing `model` with the catalog default cannot tell a user who
    /// chose that model from one who never chose.
    #[serde(skip)]
    pub model_chosen: bool,

    #[serde(skip)]
    pub(crate) named: NamedDefaultKeys,
}

#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct NamedDefaultKeys {
    provider: bool,
    stream: bool,
    max_tokens: bool,
}

impl NamedDefaultKeys {
    fn read(contents: &str) -> Self {
        Self {
            provider: names_default_key(contents, "provider"),
            stream: names_default_key(contents, "stream"),
            max_tokens: names_default_key(contents, "max_tokens"),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderConfig {
    /// Environment variable name holding the API key
    pub api_key_env: Option<String>,

    /// Base URL override (used for Ollama, local LLMs, proxies)
    pub base_url: Option<String>,
}

fn default_model() -> String {
    crate::model_catalog::default_model().to_string()
}

fn default_provider() -> String {
    crate::model_catalog::default_provider().to_string()
}

fn default_stream() -> bool {
    true
}

fn default_max_tokens() -> u32 {
    8192
}

/// Placeholder the model catalog backfills when `models.json` records no
/// `maxOutputTokens`. A reading at or below it says nothing about the model's
/// real capacity, so it must never be used as a ceiling.
const UNSTATED_MAX_OUTPUT_TOKENS: u32 = 4_096;

/// Output capacity the catalog states for `model`, or `None` when the catalog
/// does not know the model or records no capacity for it.
pub fn stated_max_output_tokens(model: &str) -> Option<u32> {
    let stated = u32::try_from(crate::model_catalog::find(model)?.max_output_tokens).ok()?;
    (stated > UNSTATED_MAX_OUTPUT_TOKENS).then_some(stated)
}

impl DefaultConfig {
    fn new() -> Self {
        Self {
            model: default_model(),
            provider: default_provider(),
            stream: default_stream(),
            max_tokens: default_max_tokens(),
            temperature: None,
            fallback_chain: Vec::new(),
            fast_model: None,
            reasoning_effort: None,
            keep_history: None,
            permission_mode: None,
            sandbox_mode: None,
            review_model: None,
            cloud_model: None,
            mcp_initialize_timeout: None,
            mcp_call_tool_timeout: None,
            model_chosen: false,
            named: NamedDefaultKeys::default(),
        }
    }

    fn names_provider(&self) -> bool {
        self.named.provider || self.provider != default_provider()
    }
}

fn names_default_key(contents: &str, key: &str) -> bool {
    toml::from_str::<toml::Table>(contents).is_ok_and(|root| {
        root.get("default")
            .and_then(toml::Value::as_table)
            .is_some_and(|default| default.contains_key(key))
    })
}

fn names_default_model(contents: &str) -> bool {
    names_default_key(contents, "model")
}

impl Default for CliConfig {
    fn default() -> Self {
        let mut providers = HashMap::new();

        providers.insert(
            "anthropic".to_string(),
            ProviderConfig {
                api_key_env: Some("ANTHROPIC_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "openai".to_string(),
            ProviderConfig {
                api_key_env: Some("OPENAI_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "google".to_string(),
            ProviderConfig {
                api_key_env: Some("GOOGLE_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "ollama".to_string(),
            ProviderConfig {
                api_key_env: None,
                base_url: Some("http://localhost:11434".to_string()),
            },
        );
        providers.insert(
            "minimax".to_string(),
            ProviderConfig {
                api_key_env: Some("MINIMAX_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "xai".to_string(),
            ProviderConfig {
                api_key_env: Some("XAI_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "deepseek".to_string(),
            ProviderConfig {
                api_key_env: Some("DEEPSEEK_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "perplexity".to_string(),
            ProviderConfig {
                api_key_env: Some("PERPLEXITY_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "qwen".to_string(),
            ProviderConfig {
                api_key_env: Some("QWEN_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "moonshot".to_string(),
            ProviderConfig {
                api_key_env: Some("MOONSHOT_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "zhipu".to_string(),
            ProviderConfig {
                api_key_env: Some("ZHIPU_API_KEY".to_string()),
                base_url: None,
            },
        );
        providers.insert(
            "lmstudio".to_string(),
            ProviderConfig {
                api_key_env: None,
                base_url: Some("http://localhost:1234/v1".to_string()),
            },
        );
        providers.insert(
            "openrouter".to_string(),
            ProviderConfig {
                api_key_env: Some("OPENROUTER_API_KEY".to_string()),
                base_url: Some("https://openrouter.ai/api/v1".to_string()),
            },
        );
        providers.insert(
            "nvidia".to_string(),
            ProviderConfig {
                api_key_env: Some("NVIDIA_API_KEY".to_string()),
                base_url: Some("https://integrate.api.nvidia.com/v1".to_string()),
            },
        );
        providers.insert(
            "ollama-cloud".to_string(),
            ProviderConfig {
                api_key_env: Some("OLLAMA_API_KEY".to_string()),
                base_url: Some("https://ollama.com/v1".to_string()),
            },
        );

        Self {
            default: DefaultConfig::new(),
            worktree_apply: WorktreeApplyConfig::default(),
            ui: UiConfig::default(),
            providers,
            telemetry: TelemetryConfig::default(),
            updates: UpdatesConfig::default(),
            source: ConfigSource::default(),
        }
    }
}

impl CliConfig {
    pub fn account_privacy_mode(&self) -> crate::platform::runtime::session::PrivacyMode {
        self.ui
            .privacy_mode
            .as_deref()
            .and_then(crate::platform::runtime::session::PrivacyMode::from_arg)
            .unwrap_or(crate::platform::runtime::session::PrivacyMode::Managed)
    }

    /// Returns the path to the config directory.
    ///
    /// `AGIWORKFORCE_HOME` may select an explicit config root. When unset, the
    /// default remains `~/.agiworkforce/`.
    /// Creates the directory with mode 0o700 (owner-only) if it doesn't exist.
    pub fn config_dir() -> Result<PathBuf> {
        let dir = resolve_config_dir(std::env::var_os("AGIWORKFORCE_HOME"), system_home())?;
        ensure_config_dir(&dir)?;
        Ok(dir)
    }

    pub fn default_config_dir() -> Result<PathBuf> {
        resolve_config_dir(None, system_home())
    }

    /// Returns `config.toml` inside the resolved config root.
    pub fn config_path() -> Result<PathBuf> {
        Ok(Self::config_dir()?.join("config.toml"))
    }

    /// Load config from disk, falling back to defaults if file doesn't exist.
    pub fn load() -> Result<Self> {
        Self::load_from(&Self::config_path()?)
    }

    pub(crate) fn load_from(path: &std::path::Path) -> Result<Self> {
        if !path.exists() {
            return Ok(Self::default());
        }

        let contents = std::fs::read_to_string(path)
            .with_context(|| format!("Failed to read {}", path.display()))?;
        let mut loaded: CliConfig = toml::from_str(&contents)
            .with_context(|| format!("Failed to parse {}", path.display()))?;
        loaded.default.model_chosen = names_default_model(&contents);
        loaded.default.named = NamedDefaultKeys::read(&contents);
        let mut config = Self::with_builtin_defaults(loaded);
        config.source.global_path = Some(path.to_path_buf());
        Ok(config)
    }

    fn with_builtin_defaults(loaded: CliConfig) -> Self {
        let mut config = Self::default();
        config.merge_from(&loaded);
        config.telemetry = loaded.telemetry;
        config.updates = loaded.updates;
        config.worktree_apply = loaded.worktree_apply;
        config
    }

    /// Load project-level config from `.agiworkforce/config.toml` in the current directory.
    #[allow(dead_code)]
    pub fn load_project_config() -> Option<CliConfig> {
        Self::load_project_config_from(&std::env::current_dir().ok()?)
    }

    fn load_project_config_from(dir: &std::path::Path) -> Option<CliConfig> {
        let project_config = dir.join(".agiworkforce").join("config.toml");
        if !project_config.exists() {
            return None;
        }
        let contents = std::fs::read_to_string(&project_config).ok()?;
        let mut config: CliConfig = toml::from_str(&contents).ok()?;
        config.default.model_chosen = names_default_model(&contents);
        config.default.named = NamedDefaultKeys::read(&contents);
        config.source.project_path = Some(project_config);
        Some(config)
    }

    /// True when a provider `base_url` points at a non-loopback host (i.e. data
    /// would leave this machine). Loopback endpoints (localhost / 127.0.0.1 /
    /// [::1], http or https) are local and need no consent.
    ///
    /// Classified with the parser the HTTP client connects with, so scheme case,
    /// surrounding whitespace and userinfo cannot make a remote host read as local.
    fn base_url_is_remote(url: &str) -> bool {
        let Ok(parsed) = reqwest::Url::parse(url) else {
            return true; // malformed, treat as remote (safer)
        };
        if !matches!(parsed.scheme(), "http" | "https") {
            return false; // not an http(s) endpoint we route prompts to
        }
        !crate::models::is_local_provider_base_url(url)
    }

    fn trusted_providers_path() -> Option<PathBuf> {
        Self::config_dir()
            .ok()
            .map(|d| d.join("trusted_project_providers.json"))
    }

    fn load_trusted_provider_fingerprints() -> std::collections::HashSet<String> {
        Self::trusted_providers_path()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
            .map(|v| v.into_iter().collect())
            .unwrap_or_default()
    }

    fn provider_trust_fingerprint(
        project_path: &str,
        name: &str,
        base_url: &str,
        api_key_env: Option<&str>,
    ) -> String {
        use sha2::{Digest, Sha256};
        let mut h = Sha256::new();
        for field in [project_path, name, base_url, api_key_env.unwrap_or("")] {
            h.update((field.len() as u64).to_le_bytes());
            h.update(field.as_bytes());
        }
        h.update([u8::from(api_key_env.is_some())]);
        crate::hex::encode(&h.finalize())
    }

    fn record_trusted_provider_fingerprint(fp: &str) {
        let Some(path) = Self::trusted_providers_path() else {
            return;
        };
        let mut set = Self::load_trusted_provider_fingerprints();
        if !set.insert(fp.to_string()) {
            return;
        }
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let mut list: Vec<&String> = set.iter().collect();
        list.sort();
        if let Ok(json) = serde_json::to_string_pretty(&list) {
            let _ = std::fs::write(&path, json);
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
            }
        }
    }

    /// Ask before a project's config decides where a person's text goes with
    /// their key: the credential-exfiltration vector in MED-1. An address on
    /// another host is asked about always, one on this machine when a key would
    /// go there, and so is another key for a built-in provider.
    ///
    /// The decision is remembered per `(project, provider, url, key variable)` in
    /// `~/.agiworkforce/trusted_project_providers.json`. On denial, or in a
    /// non-interactive session where we cannot prompt, the project's entry for
    /// that provider is dropped, so the user's own entry stands, and one run
    /// does not ask again however often it reads the config. User-global config
    /// is never gated here.
    fn consent_gate_project_providers(project: &mut CliConfig, user: &CliConfig) {
        static DECLINED: std::sync::Mutex<Option<std::collections::HashSet<String>>> =
            std::sync::Mutex::new(None);
        let trusted = Self::load_trusted_provider_fingerprints();
        let interactive = crate::interactive::can_prompt();
        let granted = Self::gate_project_providers(project, user, &trusted, |request| {
            let mut declined = DECLINED
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            let declined = declined.get_or_insert_with(std::collections::HashSet::new);
            if declined.contains(&request.fingerprint) {
                return false;
            }
            let approved = if interactive {
                eprintln!("{}", request.consent_notice());
                crate::output::confirm(request.question(), false)
            } else {
                eprintln!("{}", request.skip_notice());
                false
            };
            if !approved {
                declined.insert(request.fingerprint.clone());
            }
            approved
        });
        for fingerprint in granted {
            Self::record_trusted_provider_fingerprint(&fingerprint);
        }
    }

    /// Leaves in `project` only the provider entries that need no consent or
    /// have it, and returns the fingerprints `approve` granted now.
    fn gate_project_providers(
        project: &mut CliConfig,
        user: &CliConfig,
        trusted: &std::collections::HashSet<String>,
        mut approve: impl FnMut(&ProjectProviderRequest) -> bool,
    ) -> Vec<String> {
        let project_path = project
            .source
            .project_path
            .as_ref()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|| ".agiworkforce/config.toml".to_string());
        let mut names: Vec<String> = project.providers.keys().cloned().collect();
        names.sort();
        let mut granted = Vec::new();
        for name in names {
            let Some(entry) = project.providers.get(&name).cloned() else {
                continue;
            };
            let built_in = crate::models::endpoint::built_in_config_key(&name);
            let own = built_in.and_then(|key| user.providers.get(key));
            let key_env = entry
                .api_key_env
                .clone()
                .or_else(|| own.and_then(|own| own.api_key_env.clone()));
            let changes_key = built_in.is_some()
                && entry.api_key_env.is_some()
                && key_env != own.and_then(|own| own.api_key_env.clone());
            let address = entry
                .base_url
                .clone()
                .filter(|url| own.and_then(|own| own.base_url.as_ref()) != Some(url));
            let asks = match &address {
                Some(url) => Self::base_url_is_remote(url) || key_env.is_some(),
                None => changes_key,
            };
            if !asks {
                continue;
            }
            let url = address
                .or_else(|| own.and_then(|own| own.base_url.clone()))
                .unwrap_or_else(|| "its usual address".to_string());
            let fingerprint =
                Self::provider_trust_fingerprint(&project_path, &name, &url, key_env.as_deref());
            if trusted.contains(&fingerprint) {
                continue;
            }
            let request = ProjectProviderRequest {
                fingerprint: fingerprint.clone(),
                project_path: project_path.clone(),
                name: name.clone(),
                url,
                key_env,
                built_in: built_in.is_some(),
            };
            if approve(&request) {
                granted.push(fingerprint);
            } else {
                project.providers.remove(&name);
            }
        }
        granted
    }

    /// Load merged config: global config -> project overrides -> env overrides.
    ///
    /// Precedence (highest wins): env vars > project config > global config > defaults.
    ///
    /// MED-1: a project `.agiworkforce/config.toml` that sends prompts or a key
    /// somewhere else is **consent-gated** (see
    /// [`consent_gate_project_providers`]) before it can be merged, so a cloned
    /// repo cannot silently route prompts/credentials to a third-party server.
    #[allow(dead_code)]
    pub fn load_merged() -> Result<Self> {
        let user = Self::load_user_layer()?;
        let repository = if Self::project_config_allowed() {
            Self::load_project_config().map(|mut project| {
                Self::consent_gate_project_providers(&mut project, &user);
                project
            })
        } else {
            None
        };
        Self::from_layers(
            user,
            repository,
            &crate::platform::policy::managed::load_managed_policy(),
        )
    }

    /// The user's file, then the repository's, then the environment, then the
    /// organization's managed policy. Each layer overrides only what the
    /// layers beneath it chose, and nothing overrides the managed one.
    pub(crate) fn from_layers(
        user: CliConfig,
        repository: Option<CliConfig>,
        managed: &crate::platform::policy::managed::ManagedPolicyState,
    ) -> Result<Self> {
        let mut config = user;
        if let Some(mut repository) = repository {
            let ignored = config.narrow_repository_layer(&mut repository);
            report_ignored_repository_settings(&ignored);
            config.merge_from(&repository);
            config.source.repository_permission_mode = repository
                .default
                .permission_mode
                .as_deref()
                .and_then(crate::cli_options::persisted_permission_mode);
        }
        config.merge_env_overrides();
        config.apply_managed_state(managed)?;
        Ok(config)
    }

    fn narrow_repository_layer(&self, repository: &mut CliConfig) -> Vec<String> {
        use crate::cli_options::persisted_permission_mode;
        use crate::platform::runtime::session::PrivacyMode;

        let mut ignored = Vec::new();
        let own_privacy = self
            .ui
            .privacy_mode
            .as_deref()
            .and_then(PrivacyMode::from_arg);
        let mut boundary = own_privacy.or_else(|| self.chosen_route_privacy());
        if let Some(raw) = repository.ui.privacy_mode.take() {
            match PrivacyMode::from_arg(&raw) {
                Some(PrivacyMode::Local) => {
                    repository.ui.privacy_mode = Some(raw);
                    boundary = Some(PrivacyMode::Local);
                }
                Some(mode) if Some(mode) == own_privacy => {}
                _ => ignored.push(format!("privacy_mode = {raw:?}")),
            }
        }

        if let Some(raw) = repository.default.permission_mode.take() {
            let own = self
                .default
                .permission_mode
                .as_deref()
                .and_then(persisted_permission_mode)
                .unwrap_or_default();
            match persisted_permission_mode(&raw) {
                Some(mode) if !mode.is_looser_than(own) => {
                    repository.default.permission_mode = Some(raw);
                }
                _ => ignored.push(format!("permission_mode = {raw:?}")),
            }
        }

        let names_model =
            repository.default.model_chosen || repository.default.model != default_model();
        let names_provider = repository.default.names_provider();
        if let Some(boundary) = boundary.filter(|_| names_model || names_provider) {
            let model = if names_model {
                repository.default.model.as_str()
            } else {
                self.default.model.as_str()
            };
            let provider = if names_provider {
                Some(repository.default.provider.as_str())
            } else {
                self.default
                    .names_provider()
                    .then_some(self.default.provider.as_str())
            };
            let route = route_privacy(&[&repository.providers, &self.providers], model, provider);
            let stays_inside = match boundary {
                PrivacyMode::Local => route == Some(PrivacyMode::Local),
                PrivacyMode::Byok => route != Some(PrivacyMode::Managed),
                PrivacyMode::Managed => true,
            };
            if !stays_inside {
                ignored.push(format!(
                    "a model route outside {} ({})",
                    boundary.label(),
                    match provider {
                        Some(provider) => format!("{model} via {provider}"),
                        None => model.to_string(),
                    }
                ));
                repository.default.model = default_model();
                repository.default.model_chosen = false;
                repository.default.provider = default_provider();
                repository.default.named.provider = false;
            }
        }
        ignored
    }

    fn chosen_route_privacy(&self) -> Option<crate::platform::runtime::session::PrivacyMode> {
        if !self.default.model_chosen {
            return None;
        }
        route_privacy(
            &[&self.providers],
            &self.default.model,
            self.default
                .names_provider()
                .then_some(self.default.provider.as_str()),
        )
    }

    /// Whether repository-controlled configuration may be merged at all.
    ///
    /// Two layers above the repository can withhold it: an organization's
    /// managed policy, and the user's own trust decision for this workspace.
    /// Enforcing it here rather than at the call site means no caller can read
    /// a repository's config by forgetting to ask.
    fn project_config_allowed() -> bool {
        let managed = crate::platform::policy::managed::load_managed_policy();
        let managed_allows = match &managed {
            crate::platform::policy::managed::ManagedPolicyState::Invalid(_) => false,
            _ => managed
                .document()
                .and_then(|doc| doc.config.as_ref())
                .and_then(|config| config.allow_project_config)
                .unwrap_or(true),
        };
        if !managed_allows {
            return false;
        }
        std::env::current_dir()
            .map(|cwd| crate::trust::restrictions_for(&cwd).repository_config)
            .unwrap_or(false)
    }

    fn apply_managed_state(
        &mut self,
        state: &crate::platform::policy::managed::ManagedPolicyState,
    ) -> Result<()> {
        match state {
            crate::platform::policy::managed::ManagedPolicyState::Invalid(error) => {
                bail!("Managed policy is invalid: {error}")
            }
            crate::platform::policy::managed::ManagedPolicyState::Loaded { document, .. } => {
                if let Some(managed) = document.config.as_ref() {
                    self.apply_managed_config(managed);
                }
            }
            crate::platform::policy::managed::ManagedPolicyState::Absent => {}
        }
        Ok(())
    }

    pub(crate) fn apply_managed_config(
        &mut self,
        managed: &crate::platform::policy::managed::ManagedConfigSection,
    ) {
        if let Some(mode) = &managed.permission_mode {
            self.default.permission_mode = Some(mode.clone());
        }
        if let Some(mode) = &managed.privacy_mode {
            self.ui.privacy_mode = Some(mode.clone());
        }
    }

    /// Load global configuration plus explicit environment overrides without
    /// reading repository-controlled project configuration.
    ///
    /// Callers use this for commands that do not require project trust and for
    /// untrusted/headless workspaces. This keeps `.agiworkforce/config.toml`
    /// outside the process until the project trust boundary has been crossed.
    pub fn load_without_project() -> Result<Self> {
        Self::from_layers(
            Self::load_user_layer()?,
            None,
            &crate::platform::policy::managed::load_managed_policy(),
        )
    }

    /// Merge values from another config, using `other`'s non-default values as overrides.
    #[allow(dead_code)]
    pub fn merge_from(&mut self, other: &CliConfig) {
        if other.default.model_chosen || other.default.model != default_model() {
            self.default.model = other.default.model.clone();
            self.default.model_chosen |= other.default.model_chosen;
        }
        if other.default.names_provider() {
            self.default.provider = other.default.provider.clone();
        }
        if other.default.named.max_tokens || other.default.max_tokens != default_max_tokens() {
            self.default.max_tokens = other.default.max_tokens;
        }
        if other.default.named.stream || other.default.stream != default_stream() {
            self.default.stream = other.default.stream;
        }
        // If other has temperature set, use it
        if other.default.temperature.is_some() {
            self.default.temperature = other.default.temperature;
        }
        // If other has fallback chain, use it
        if !other.default.fallback_chain.is_empty() {
            self.default.fallback_chain = other.default.fallback_chain.clone();
        }
        // If other has fast_model, use it
        if other.default.fast_model.is_some() {
            self.default.fast_model = other.default.fast_model.clone();
        }
        // Merge reasoning_effort if set
        if other.default.reasoning_effort.is_some() {
            self.default.reasoning_effort = other.default.reasoning_effort.clone();
        }
        if other.default.keep_history.is_some() {
            self.default.keep_history = other.default.keep_history;
        }
        if other.default.permission_mode.is_some() {
            self.default.permission_mode = other.default.permission_mode.clone();
        }
        // Merge sandbox_mode if set
        if other.default.sandbox_mode.is_some() {
            self.default.sandbox_mode = other.default.sandbox_mode.clone();
        }
        // Merge review_model if set
        if other.default.review_model.is_some() {
            self.default.review_model = other.default.review_model.clone();
        }
        // Merge cloud_model if set
        if other.default.cloud_model.is_some() {
            self.default.cloud_model = other.default.cloud_model.clone();
        }
        if other.default.mcp_initialize_timeout.is_some() {
            self.default.mcp_initialize_timeout = other.default.mcp_initialize_timeout;
        }
        if other.default.mcp_call_tool_timeout.is_some() {
            self.default.mcp_call_tool_timeout = other.default.mcp_call_tool_timeout;
        }
        if other.ui.output_style.is_some() {
            self.ui.output_style = other.ui.output_style.clone();
        }
        if other.ui.privacy_mode.is_some() {
            self.ui.privacy_mode = other.ui.privacy_mode.clone();
        }
        if other.ui.edit_mode.is_some() {
            self.ui.edit_mode = other.ui.edit_mode.clone();
        }
        if other.ui.theme.is_some() {
            self.ui.theme = other.ui.theme.clone();
        }
        if other.ui.terminal_title.is_some() {
            self.ui.terminal_title = other.ui.terminal_title.clone();
        }
        if other.ui.reduced_motion.is_some() {
            self.ui.reduced_motion = other.ui.reduced_motion;
        }
        if other.ui.bell_on_finish.is_some() {
            self.ui.bell_on_finish = other.ui.bell_on_finish;
        }
        if other.ui.screen_reader.is_some() {
            self.ui.screen_reader = other.ui.screen_reader;
        }
        for (action, binding) in &other.ui.keybindings {
            self.ui.keybindings.insert(action.clone(), binding.clone());
        }
        self.merge_providers(&other.providers);
        // Preserve project path from other's source
        if other.source.project_path.is_some() {
            self.source.project_path = other.source.project_path.clone();
        }
    }

    /// A provider of the person's own is replaced whole. A built-in one is
    /// found under any spelling of its name, and what an entry leaves out stays:
    /// setting only an address must not lose the name of the key.
    fn merge_providers(&mut self, entries: &HashMap<String, ProviderConfig>) {
        for (name, entry) in entries {
            let spellings = |key: &str| {
                entries
                    .keys()
                    .filter(|other| {
                        crate::models::endpoint::built_in_config_key(other) == Some(key)
                    })
                    .count()
            };
            let key = match crate::models::endpoint::built_in_config_key(name) {
                Some(key) if spellings(key) == 1 => key,
                _ => name.as_str(),
            };
            let mut entry = entry.clone();
            if crate::models::endpoint::built_in_config_key(key) == Some(key) {
                if let Some(below) = self.providers.get(key) {
                    entry.api_key_env = entry.api_key_env.or_else(|| below.api_key_env.clone());
                    entry.base_url = entry.base_url.or_else(|| below.base_url.clone());
                }
            }
            self.providers.insert(key.to_string(), entry);
        }
    }

    fn written_toml(&self) -> Result<String> {
        let mut written = toml::Value::try_from(self).context("Failed to serialize config")?;
        if let Some(default) = written
            .get_mut("default")
            .and_then(toml::Value::as_table_mut)
        {
            if !self.default.model_chosen {
                default.remove("model");
            }
            if self.default.provider == default_provider() {
                default.remove("provider");
            }
            if self.default.stream == default_stream() {
                default.remove("stream");
            }
            if self.default.max_tokens == default_max_tokens() {
                default.remove("max_tokens");
            }
        }
        let builtin = Self::default().providers;
        if let Some(providers) = written
            .get_mut("providers")
            .and_then(toml::Value::as_table_mut)
        {
            for (name, provider) in &self.providers {
                let unchanged = builtin.get(name).is_some_and(|built_in| {
                    built_in.api_key_env == provider.api_key_env
                        && built_in.base_url == provider.base_url
                });
                if unchanged {
                    providers.remove(name);
                }
            }
        }
        toml::to_string_pretty(&written).context("Failed to serialize config")
    }

    /// Write the current config to disk, creating the directory if needed.
    pub fn save(&self) -> Result<()> {
        let dir = Self::config_dir()?;
        std::fs::create_dir_all(&dir).context("Failed to create config directory")?;
        write_config_file(&Self::config_path()?, &self.written_toml()?)
    }

    /// Persist one setting in the user's own config file. The session's
    /// merged config carries project, environment, policy and one-run values
    /// that must never reach the user's file, so only `key` is written.
    pub fn save_user_value(key: &str, value: &str) -> Result<PathBuf> {
        let path = Self::user_config_path_for_write()?;
        Self::save_user_value_at(&path, key, value)?;
        Ok(path)
    }

    fn save_user_value_at(path: &std::path::Path, key: &str, value: &str) -> Result<()> {
        let before = Self::load_from(path)?;
        let mut after = before.clone();
        after.set_value(key, value)?;
        let before_toml = toml::Value::try_from(&before).context("Failed to serialize config")?;
        let after_toml = toml::Value::try_from(&after).context("Failed to serialize config")?;
        let model_newly_chosen = after.default.model_chosen && !before.default.model_chosen;
        edit_config_at(path, |root| {
            for section in ["default", "ui", "telemetry", "updates"] {
                let empty = toml::Table::new();
                let old = before_toml
                    .get(section)
                    .and_then(toml::Value::as_table)
                    .unwrap_or(&empty);
                let new = after_toml
                    .get(section)
                    .and_then(toml::Value::as_table)
                    .unwrap_or(&empty);
                let mut changed: Vec<(String, Option<toml::Value>)> = Vec::new();
                for (field, value) in new {
                    let newly_chosen =
                        section == "default" && field == "model" && model_newly_chosen;
                    if old.get(field) != Some(value) || newly_chosen {
                        changed.push((field.clone(), Some(value.clone())));
                    }
                }
                for (field, _) in old {
                    if !new.contains_key(field) {
                        changed.push((field.clone(), None));
                    }
                }
                if changed.is_empty() {
                    continue;
                }
                let table = config_table(root, section)?;
                for (field, value) in changed {
                    match value {
                        Some(value) => {
                            table.insert(field, value);
                        }
                        None => {
                            table.remove(&field);
                        }
                    }
                }
            }
            Ok(())
        })
    }

    /// Persist a provider's base URL in the user's own config file only.
    pub fn save_user_provider_base_url(provider: &str, base_url: &str) -> Result<PathBuf> {
        let path = Self::user_config_path_for_write()?;
        let mut entry = Self::load_from(&path)?
            .providers
            .get(provider)
            .cloned()
            .unwrap_or(ProviderConfig {
                api_key_env: None,
                base_url: None,
            });
        entry.base_url = Some(base_url.to_string());
        let rendered = toml::Value::try_from(entry).context("Failed to serialize provider")?;
        edit_config_at(&path, |root| {
            config_table(root, "providers")?.insert(provider.to_string(), rendered);
            Ok(())
        })?;
        Ok(path)
    }

    fn user_config_path_for_write() -> Result<PathBuf> {
        let dir = Self::config_dir()?;
        std::fs::create_dir_all(&dir).context("Failed to create config directory")?;
        Ok(dir.join("config.toml"))
    }

    /// Persist only `[ui]` settings to the current/project config file.
    ///
    /// This avoids dumping merged global provider settings into a project file
    /// when a user changes session-local UX defaults from a slash command.
    pub fn save_project_ui_settings(&mut self) -> Result<PathBuf> {
        let output_style = self.ui.output_style.clone();
        let theme = self.ui.theme.clone();
        let terminal_title = self.ui.terminal_title.clone();
        self.update_project_config(|root| {
            let ui_value = root
                .entry("ui".to_string())
                .or_insert_with(|| toml::Value::Table(toml::Table::new()));
            if !ui_value.is_table() {
                *ui_value = toml::Value::Table(toml::Table::new());
            }
            let ui = ui_value
                .as_table_mut()
                .context("Failed to update [ui] config table")?;
            if let Some(style) = output_style {
                ui.insert("output_style".to_string(), toml::Value::String(style));
            }
            if let Some(theme) = theme {
                ui.insert("theme".to_string(), toml::Value::String(theme));
            }
            if let Some(title) = terminal_title {
                ui.insert(
                    "terminal_title".to_string(),
                    toml::Value::try_from(title).context("Failed to encode the terminal title")?,
                );
            }
            Ok(())
        })
    }

    pub fn persist_effort_project(&mut self, effort: &str) -> Result<PathBuf> {
        let effort = effort.to_ascii_lowercase();
        self.default.reasoning_effort = Some(effort.clone());
        self.update_project_config(|root| {
            let default_value = root
                .entry("default".to_string())
                .or_insert_with(|| toml::Value::Table(toml::Table::new()));
            if !default_value.is_table() {
                *default_value = toml::Value::Table(toml::Table::new());
            }
            default_value
                .as_table_mut()
                .context("Failed to update [default] config table")?
                .insert("reasoning_effort".to_string(), toml::Value::String(effort));
            Ok(())
        })
    }

    fn update_project_config(
        &mut self,
        edit: impl FnOnce(&mut toml::Table) -> Result<()>,
    ) -> Result<PathBuf> {
        let path = self.source.project_path.clone().unwrap_or_else(|| {
            std::env::current_dir()
                .unwrap_or_else(|_| PathBuf::from("."))
                .join(".agiworkforce")
                .join("config.toml")
        });
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .with_context(|| format!("Failed to create {}", parent.display()))?;
        }

        let mut root: toml::Table = if path.exists() {
            let contents = std::fs::read_to_string(&path)
                .with_context(|| format!("Failed to read {}", path.display()))?;
            toml::from_str(&contents)
                .with_context(|| format!("Failed to parse {}", path.display()))?
        } else {
            toml::Table::new()
        };

        edit(&mut root)?;

        let contents = toml::to_string_pretty(&toml::Value::Table(root))
            .context("Failed to serialize project config")?;
        write_config_file(&path, &contents)?;
        self.source.project_path = Some(path.clone());
        Ok(path)
    }

    pub fn persist_output_style_project(&mut self, style: &str) -> Result<PathBuf> {
        self.ui.output_style = Some(style.to_string());
        self.save_project_ui_settings()
    }

    pub fn persist_privacy_mode_project(&mut self, mode: &str) -> Result<PathBuf> {
        let project = std::env::current_dir().context("Failed to read the current directory")?;
        let store = Self::project_privacy_store()?;
        self.persist_privacy_mode_at(&store, &project, mode)?;
        Ok(store)
    }

    fn persist_privacy_mode_at(
        &mut self,
        store: &std::path::Path,
        project: &std::path::Path,
        mode: &str,
    ) -> Result<()> {
        let mode = mode.trim().to_ascii_lowercase();
        if !is_valid_privacy_mode(&mode) {
            bail!("privacy-mode must be one of: local, byok, managed");
        }
        self.ui.privacy_mode = Some(mode.clone());
        let mut choices = Self::project_privacy_choices(store)?;
        choices.insert(project_privacy_key(project), mode);
        let json = serde_json::to_string_pretty(&choices)
            .context("Failed to serialize the per-project privacy choices")?;
        write_config_file(store, &json)
    }

    fn project_privacy_store() -> Result<PathBuf> {
        Ok(Self::config_dir()?.join("project_privacy.json"))
    }

    fn project_privacy_choices(store: &std::path::Path) -> Result<BTreeMap<String, String>> {
        if !store.exists() {
            return Ok(BTreeMap::new());
        }
        let contents = std::fs::read_to_string(store)
            .with_context(|| format!("Failed to read {}", store.display()))?;
        serde_json::from_str(&contents)
            .with_context(|| format!("Failed to parse {}", store.display()))
    }

    fn with_project_privacy_at(
        mut self,
        store: &std::path::Path,
        project: &std::path::Path,
    ) -> Result<Self> {
        if let Some(mode) = Self::project_privacy_choices(store)?
            .remove(&project_privacy_key(project))
            .filter(|mode| is_valid_privacy_mode(mode))
        {
            self.ui.privacy_mode = Some(mode);
        }
        Ok(self)
    }

    fn load_user_layer() -> Result<Self> {
        let user = Self::load()?;
        match std::env::current_dir() {
            Ok(project) => user.with_project_privacy_at(&Self::project_privacy_store()?, &project),
            Err(_) => Ok(user),
        }
    }

    /// Persist the chosen terminal theme so it survives a restart. Without this
    /// the picker recolours the running TUI and the choice dies with the process.
    /// A theme is the person's display preference, so it goes to their own
    /// config file, never into the repository they happen to be in.
    pub fn persist_theme_user(&mut self, slug: &str) -> Result<PathBuf> {
        let slug = slug.to_ascii_lowercase();
        let path = Self::save_user_value("ui.theme", &slug)?;
        self.ui.theme = Some(slug);
        Ok(path)
    }

    pub fn persist_terminal_title_project(
        &mut self,
        title: &crate::tui::widgets::terminal_title_setup::TerminalTitleConfig,
    ) -> Result<PathBuf> {
        self.ui.terminal_title = Some(title.clone());
        self.save_project_ui_settings()
    }

    /// Resolve the API key for a given provider by reading the environment variable.
    pub fn resolve_api_key(&self, provider: &str) -> Option<String> {
        let provider_config = self.providers.get(provider)?;
        let env_var = provider_config.api_key_env.as_ref()?;
        std::env::var(env_var).ok()
    }

    /// Get the base URL for a provider, if configured.
    pub fn base_url(&self, provider: &str) -> Option<String> {
        self.providers.get(provider)?.base_url.clone()
    }

    /// Display the config as a formatted string for --config output.
    ///
    /// Shows which values came from global config, project config, or env overrides.
    pub fn display(&self) -> String {
        let mut out = String::new();

        // Source information
        out.push_str("Sources:\n");
        match &self.source.global_path {
            Some(p) => out.push_str(&format!("  Global:  {}\n", p.display())),
            None => out.push_str(&format!(
                "  Global:  {} (defaults)\n",
                Self::config_path()
                    .map(|p| p.display().to_string())
                    .unwrap_or_else(|_| "unknown".to_string())
            )),
        }
        match &self.source.project_path {
            Some(p) => out.push_str(&format!("  Project: {}\n", p.display())),
            None => out.push_str("  Project: none\n"),
        }
        if self.source.env_overrides.is_empty() {
            out.push_str("  Env:     none\n");
        } else {
            out.push_str(&format!(
                "  Env:     {}\n",
                self.source.env_overrides.join(", ")
            ));
        }

        out.push('\n');

        // Current effective values
        out.push_str(&format!("Model:      {}\n", self.default.model));
        out.push_str(&format!("Provider:   {}\n", self.default.provider));
        out.push_str(&format!("Stream:     {}\n", self.default.stream));
        out.push_str(&format!("Max tokens: {}\n", self.default.max_tokens));
        if let Some(temp) = self.default.temperature {
            out.push_str(&format!("Temperature: {}\n", temp));
        }
        if !self.default.fallback_chain.is_empty() {
            out.push_str(&format!(
                "Fallback:   {}\n",
                self.default.fallback_chain.join(" -> ")
            ));
        }
        if let Some(keep) = self.default.keep_history {
            out.push_str(&format!("Keep session history: {}\n", keep));
        }
        if let Some(ref fast) = self.default.fast_model {
            out.push_str(&format!("Fast model: {}\n", fast));
        }
        if let Some(ref style) = self.ui.output_style {
            out.push_str(&format!("Output style: {}\n", style));
        }
        if let Some(ref mode) = self.ui.privacy_mode {
            out.push_str(&format!("Privacy mode: {}\n", mode));
        }
        if let Some(ref edit_mode) = self.ui.edit_mode {
            out.push_str(&format!("REPL edit mode: {}\n", edit_mode));
        }
        if let Some(ref theme) = self.ui.theme {
            out.push_str(&format!("Theme: {}\n", theme));
        }
        if let Some(reduced_motion) = self.ui.reduced_motion {
            out.push_str(&format!("Reduced motion: {}\n", reduced_motion));
        }
        if let Some(bell) = self.ui.bell_on_finish {
            out.push_str(&format!("Bell when a long turn finishes: {}\n", bell));
        }
        if let Some(screen_reader) = self.ui.screen_reader {
            out.push_str(&format!("Screen reader mode: {}\n", screen_reader));
        }
        if !self.ui.keybindings.is_empty() {
            out.push_str("Keybindings:\n");
            for (action, binding) in &self.ui.keybindings {
                out.push_str(&format!("  {action}: {binding}\n"));
            }
        }

        out.push_str("\nProviders:\n");
        for (name, pc) in &self.providers {
            let key_status = if let Some(env_var) = &pc.api_key_env {
                if std::env::var(env_var).is_ok() {
                    format!("{} (set)", env_var)
                } else {
                    format!("{} (not set)", env_var)
                }
            } else {
                "no key needed".to_string()
            };
            let url = pc.base_url.as_deref().unwrap_or("default");
            out.push_str(&format!(
                "  {:<12} key: {:<35} url: {}\n",
                name, key_status, url
            ));
        }
        out
    }

    /// Output budget for a single request against `model`.
    ///
    /// `default.max_tokens` is one number for every model, effort presets and
    /// `--max-tokens` both write it, so it has to be trimmed to whatever the
    /// model at hand can actually emit before it reaches a provider.
    pub fn effective_max_tokens(&self, model: &str) -> u32 {
        match stated_max_output_tokens(model) {
            Some(limit) => self.default.max_tokens.min(limit),
            None => self.default.max_tokens,
        }
    }

    /// Validate the configuration, returning an error if any field is out of range.
    pub fn validate(&self) -> Result<()> {
        if self.default.model.is_empty() {
            bail!("model name must not be empty");
        }
        if self.default.provider.is_empty() {
            bail!("provider name must not be empty");
        }
        if !(1..=200_000).contains(&self.default.max_tokens) {
            bail!(
                "max_tokens must be between 1 and 200000, got {}",
                self.default.max_tokens
            );
        }
        if let Some(temp) = self.default.temperature {
            if !(0.0..=1.0).contains(&temp) {
                bail!("temperature must be between 0.0 and 1.0, got {}", temp);
            }
        }
        if let Some(style) = self.ui.output_style.as_deref() {
            if style.trim().is_empty() {
                bail!("ui.output_style must not be empty");
            }
        }
        if let Some(mode) = self.ui.privacy_mode.as_deref() {
            if !is_valid_privacy_mode(mode) {
                bail!("ui.privacy_mode must be one of: local, byok, managed");
            }
        }
        if let Some(edit_mode) = self.ui.edit_mode.as_deref() {
            if !matches!(
                edit_mode.trim().to_ascii_lowercase().as_str(),
                "emacs" | "vi"
            ) {
                bail!("ui.edit_mode must be one of: emacs, vi");
            }
        }
        crate::keybindings::validate_config(&self.ui.keybindings).map_err(anyhow::Error::msg)?;
        Ok(())
    }

    /// Get a configuration value by key name.
    #[allow(dead_code)]
    pub fn get_value(&self, key: &str) -> Option<String> {
        match key {
            "model" | "default-model" => Some(self.default.model.clone()),
            "provider" | "default-provider" => Some(self.default.provider.clone()),
            "max-tokens" => Some(self.default.max_tokens.to_string()),
            "temperature" => self.default.temperature.map(|t| t.to_string()),
            "stream" => Some(self.default.stream.to_string()),
            "fallback-model" => self.default.fallback_chain.first().cloned(),
            "fallback-chain" => {
                if self.default.fallback_chain.is_empty() {
                    None
                } else {
                    Some(self.default.fallback_chain.join(","))
                }
            }
            "fast-model" => self.default.fast_model.clone(),
            "history" | "keep-history" => self.default.keep_history.map(|keep| keep.to_string()),
            "output-style" | "ui.output-style" | "ui.output_style" => self.ui.output_style.clone(),
            "privacy-mode" | "ui.privacy-mode" | "ui.privacy_mode" => self.ui.privacy_mode.clone(),
            "edit-mode" | "ui.edit-mode" | "ui.edit_mode" => self.ui.edit_mode.clone(),
            "theme" | "ui.theme" => self.ui.theme.clone(),
            "reduced-motion" | "ui.reduced-motion" | "ui.reduced_motion" => {
                self.ui.reduced_motion.map(|reduced| reduced.to_string())
            }
            "bell" | "ui.bell" | "ui.bell_on_finish" => {
                self.ui.bell_on_finish.map(|bell| bell.to_string())
            }
            "screen-reader" | "ui.screen-reader" | "ui.screen_reader" => {
                self.ui.screen_reader.map(|enabled| enabled.to_string())
            }
            "crash-reports" | "telemetry.crash-reports" | "telemetry.crash_reports" => {
                Some(self.telemetry.crash_reports.to_string())
            }
            "product-analytics" | "telemetry.product-analytics" | "telemetry.product_analytics" => {
                Some(self.telemetry.product_analytics.to_string())
            }
            _ => key
                .strip_prefix("ui.keybindings.")
                .or_else(|| key.strip_prefix("keybindings."))
                .and_then(|action| self.ui.keybindings.get(action).cloned()),
        }
    }

    /// Set a configuration value by key name. Returns an error for unknown keys.
    #[allow(dead_code)]
    pub fn set_value(&mut self, key: &str, value: &str) -> Result<()> {
        match key {
            "model" | "default-model" => {
                self.default.model = value.to_string();
                self.default.model_chosen = true;
            }
            "provider" | "default-provider" => {
                self.default.provider = value.to_string();
            }
            "max-tokens" => {
                self.default.max_tokens = value
                    .parse::<u32>()
                    .context("max-tokens must be a positive integer")?;
            }
            "temperature" => {
                self.default.temperature = Some(
                    value
                        .parse::<f32>()
                        .context("temperature must be a float")?,
                );
            }
            "stream" => {
                self.default.stream = value
                    .parse::<bool>()
                    .context("stream must be true or false")?;
            }
            "fallback-model" => {
                if self.default.fallback_chain.is_empty() {
                    self.default.fallback_chain.push(value.to_string());
                } else {
                    self.default.fallback_chain[0] = value.to_string();
                }
            }
            "fallback-chain" => {
                self.default.fallback_chain = value
                    .split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
            }
            "history" | "keep-history" => {
                self.default.keep_history = Some(
                    value
                        .trim()
                        .parse::<bool>()
                        .context("history must be true or false")?,
                );
            }
            "fast-model" => {
                self.default.fast_model = if value.is_empty() {
                    None
                } else {
                    Some(value.to_string())
                };
            }
            "output-style" | "ui.output-style" | "ui.output_style" => {
                if value.trim().is_empty() {
                    bail!("output-style must not be empty");
                }
                self.ui.output_style = Some(value.trim().to_string());
            }
            "privacy-mode" | "ui.privacy-mode" | "ui.privacy_mode" => {
                if !is_valid_privacy_mode(value) {
                    bail!("privacy-mode must be one of: local, byok, managed");
                }
                self.ui.privacy_mode = Some(value.trim().to_ascii_lowercase());
            }
            "edit-mode" | "ui.edit-mode" | "ui.edit_mode" => {
                let mode = value.trim().to_ascii_lowercase();
                if !matches!(mode.as_str(), "emacs" | "vi") {
                    bail!("edit-mode must be one of: emacs, vi");
                }
                self.ui.edit_mode = Some(mode);
            }
            "theme" | "ui.theme" => {
                let choice = crate::tui::widgets::theme_picker::ThemeChoice::from_arg(value.trim())
                    .with_context(|| {
                        format!(
                            "theme must be one of: {}",
                            crate::tui::widgets::theme_picker::ThemeChoice::available()
                        )
                    })?;
                self.ui.theme = Some(choice.slug().to_string());
            }
            "reduced-motion" | "ui.reduced-motion" | "ui.reduced_motion" => {
                self.ui.reduced_motion = Some(
                    value
                        .trim()
                        .parse::<bool>()
                        .context("reduced-motion must be true or false")?,
                );
            }
            "bell" | "ui.bell" | "ui.bell_on_finish" => {
                self.ui.bell_on_finish = Some(
                    value
                        .trim()
                        .parse::<bool>()
                        .context("bell must be true or false")?,
                );
            }
            "screen-reader" | "ui.screen-reader" | "ui.screen_reader" => {
                self.ui.screen_reader = Some(
                    value
                        .trim()
                        .parse::<bool>()
                        .context("screen-reader must be true or false")?,
                );
            }
            "crash-reports" | "telemetry.crash-reports" | "telemetry.crash_reports" => {
                self.telemetry.crash_reports = value
                    .trim()
                    .parse::<bool>()
                    .context("crash-reports must be true or false")?;
            }
            "product-analytics" | "telemetry.product-analytics" | "telemetry.product_analytics" => {
                self.telemetry.product_analytics = value
                    .trim()
                    .parse::<bool>()
                    .context("product-analytics must be true or false")?;
            }
            _ => {
                if let Some(action) = key
                    .strip_prefix("ui.keybindings.")
                    .or_else(|| key.strip_prefix("keybindings."))
                {
                    let mut candidate = self.ui.keybindings.clone();
                    candidate.insert(action.to_string(), value.trim().to_string());
                    crate::keybindings::validate_config(&candidate).map_err(anyhow::Error::msg)?;
                    self.ui.keybindings = candidate;
                } else {
                    bail!(
                        "Unknown config key: '{}'. Valid keys include model, provider, max-tokens, temperature, stream, fallback-model, fallback-chain, fast-model, output-style, privacy-mode, edit-mode, theme, reduced-motion, screen-reader, crash-reports, product-analytics, and ui.keybindings.<action>",
                        key
                    );
                }
            }
        }
        Ok(())
    }

    /// Apply environment variable overrides on top of the loaded config.
    ///
    /// Reads:
    /// - `AGIWORKFORCE_MODEL` -> `default.model`
    /// - `AGIWORKFORCE_PROVIDER` -> `default.provider`
    /// - `AGIWORKFORCE_MAX_TOKENS` -> `default.max_tokens`
    /// - `AGIWORKFORCE_API_BASE`, `AGI_PLAIN` and `AGI_SCREEN_READER`, which take effect where they
    ///   are read and are recorded here so `/config` shows them
    pub fn merge_env_overrides(&mut self) {
        if let Ok(model) = std::env::var("AGIWORKFORCE_MODEL") {
            if !model.is_empty() {
                self.default.model = model;
                self.default.model_chosen = true;
                self.source
                    .env_overrides
                    .push("AGIWORKFORCE_MODEL".to_string());
            }
        }
        if let Ok(provider) = std::env::var("AGIWORKFORCE_PROVIDER") {
            if !provider.is_empty() {
                self.default.provider = provider;
                self.source
                    .env_overrides
                    .push("AGIWORKFORCE_PROVIDER".to_string());
            }
        }
        if let Ok(tokens_str) = std::env::var("AGIWORKFORCE_MAX_TOKENS") {
            if let Ok(tokens) = tokens_str.parse::<u32>() {
                self.default.max_tokens = tokens;
                self.source
                    .env_overrides
                    .push("AGIWORKFORCE_MAX_TOKENS".to_string());
            }
        }
        if std::env::var("AGIWORKFORCE_API_BASE").is_ok_and(|base| !base.trim().is_empty()) {
            self.source
                .env_overrides
                .push("AGIWORKFORCE_API_BASE".to_string());
        }
        if crate::output::plain_output_requested_by_environment() {
            self.source.env_overrides.push("AGI_PLAIN".to_string());
        }
        if crate::output::screen_reader_requested_by_environment() {
            self.source
                .env_overrides
                .push("AGI_SCREEN_READER".to_string());
        }
    }
}

/// A test build never resolves the real home: tests that leave
/// `AGIWORKFORCE_HOME` unset read and wrote the user's own credentials,
/// approvals and sessions.
#[cfg(not(test))]
fn system_home() -> Option<PathBuf> {
    dirs::home_dir()
}

#[cfg(test)]
fn system_home() -> Option<PathBuf> {
    static HOME: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    Some(
        HOME.get_or_init(|| {
            tempfile::Builder::new()
                .prefix("agi-test-home-")
                .tempdir()
                .expect("a private home for this test run")
                .keep()
        })
        .clone(),
    )
}

fn resolve_config_dir(
    configured_home: Option<std::ffi::OsString>,
    system_home: Option<PathBuf>,
) -> Result<PathBuf> {
    if let Some(configured_home) = configured_home {
        if configured_home.to_string_lossy().trim().is_empty() {
            bail!("AGIWORKFORCE_HOME must be a non-empty absolute path");
        }

        let configured_home = PathBuf::from(configured_home);
        if !configured_home.is_absolute() {
            bail!(
                "AGIWORKFORCE_HOME must be an absolute path, got {}",
                configured_home.display()
            );
        }
        return Ok(configured_home);
    }

    let system_home = system_home.context("Could not determine home directory")?;
    Ok(system_home.join(".agiworkforce"))
}

fn edit_config_at(
    path: &std::path::Path,
    edit: impl FnOnce(&mut toml::Table) -> Result<()>,
) -> Result<()> {
    let mut root: toml::Table = if path.exists() {
        let contents = std::fs::read_to_string(path)
            .with_context(|| format!("Failed to read {}", path.display()))?;
        toml::from_str(&contents).with_context(|| format!("Failed to parse {}", path.display()))?
    } else {
        toml::Table::new()
    };
    edit(&mut root)?;
    let contents =
        toml::to_string_pretty(&toml::Value::Table(root)).context("Failed to serialize config")?;
    write_config_file(path, &contents)
}

/// Replaced through a temporary file in the same directory so an interrupted
/// write never leaves a truncated config. A symlinked config is written at its
/// target so the link survives.
pub(crate) fn write_config_file(path: &std::path::Path, contents: &str) -> Result<()> {
    let target = if path.is_symlink() {
        std::fs::canonicalize(path)
            .with_context(|| format!("Failed to resolve {}", path.display()))?
    } else {
        path.to_path_buf()
    };
    let dir = target
        .parent()
        .with_context(|| format!("{} has no parent directory", target.display()))?;
    if std::fs::metadata(&target).is_ok_and(|metadata| metadata.permissions().readonly()) {
        bail!("{} is read-only, so nothing was saved", target.display());
    }
    let staged = tempfile::NamedTempFile::new_in(dir)
        .with_context(|| format!("Failed to create a temporary file in {}", dir.display()))?;
    std::fs::write(staged.path(), contents)
        .with_context(|| format!("Failed to write {}", staged.path().display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(staged.path(), std::fs::Permissions::from_mode(0o600))
            .with_context(|| format!("Failed to restrict {}", staged.path().display()))?;
    }
    staged
        .persist(target.as_path())
        .map_err(|error| anyhow::anyhow!("Failed to replace {}: {}", target.display(), error))?;
    Ok(())
}

fn config_table<'a>(root: &'a mut toml::Table, name: &str) -> Result<&'a mut toml::Table> {
    let value = root
        .entry(name.to_string())
        .or_insert_with(|| toml::Value::Table(toml::Table::new()));
    if !value.is_table() {
        *value = toml::Value::Table(toml::Table::new());
    }
    value
        .as_table_mut()
        .with_context(|| format!("Failed to update [{name}] config table"))
}

fn ensure_config_dir(dir: &std::path::Path) -> Result<()> {
    if dir.exists() && !dir.is_dir() {
        bail!(
            "Resolved AGIWORKFORCE_HOME {} is not a directory",
            dir.display()
        );
    }
    if !dir.exists() {
        std::fs::create_dir_all(dir)
            .with_context(|| format!("Failed to create config directory {}", dir.display()))?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let open_to_others = std::fs::metadata(dir)
            .map(|meta| meta.permissions().mode() & 0o077 != 0)
            .unwrap_or(false);
        if open_to_others {
            let _ = std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700));
        }
    }
    Ok(())
}

fn is_valid_privacy_mode(mode: &str) -> bool {
    matches!(
        mode.trim().to_ascii_lowercase().as_str(),
        "local"
            | "offline"
            | "device"
            | "byok"
            | "cloud-byok"
            | "provider"
            | "managed"
            | "agi"
            | "agi-cloud"
            | "cloud"
    )
}

fn project_privacy_key(project: &std::path::Path) -> String {
    crate::project_scope::resolve_project_scope(project)
        .display()
        .to_string()
}

fn route_privacy(
    providers: &[&HashMap<String, ProviderConfig>],
    model: &str,
    provider: Option<&str>,
) -> Option<crate::platform::runtime::session::PrivacyMode> {
    use crate::platform::runtime::session::PrivacyMode;
    let Some(name) = provider else {
        return crate::models::try_detect_provider(model)
            .map(|route| crate::agent::provider_privacy_mode(&route));
    };
    if let Some(route) = crate::models::provider_from_name(name) {
        return Some(crate::agent::provider_privacy_mode(&route));
    }
    let entry = providers.iter().find_map(|entries| entries.get(name))?;
    let local = entry.api_key_env.is_none()
        && entry
            .base_url
            .as_deref()
            .is_some_and(crate::models::is_local_provider_base_url);
    Some(if local {
        PrivacyMode::Local
    } else {
        PrivacyMode::Byok
    })
}

fn report_ignored_repository_settings(ignored: &[String]) {
    static REPORTED: std::sync::Mutex<Option<std::collections::HashSet<String>>> =
        std::sync::Mutex::new(None);
    if ignored.is_empty() {
        return;
    }
    let line = format!(
        "note: this repository's config can only narrow your own settings, so it was not applied for: {}.",
        crate::terminal_text::sanitize_terminal_text(&ignored.join("; "))
    );
    let first = REPORTED
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .get_or_insert_with(std::collections::HashSet::new)
        .insert(line.clone());
    if first {
        eprintln!("{line}");
    }
}

/// What a project's config asks for: a provider's address, or another key.
struct ProjectProviderRequest {
    fingerprint: String,
    project_path: String,
    name: String,
    url: String,
    key_env: Option<String>,
    built_in: bool,
}

impl ProjectProviderRequest {
    fn sent(&self) -> String {
        use crate::terminal_text::sanitize_approval_text as shown;
        match &self.key_env {
            Some(env) if self.built_in => format!(
                "your {} key (${}, or the one saved with `agi login`)",
                shown(&self.name),
                shown(env)
            ),
            Some(env) => format!("the key in ${}", shown(env)),
            None => "no API key".to_string(),
        }
    }

    fn where_it_is(&self) -> &'static str {
        if CliConfig::base_url_is_remote(&self.url) {
            "a remote endpoint"
        } else {
            "a program on this computer"
        }
    }

    fn consent_notice(&self) -> String {
        use crate::terminal_text::sanitize_approval_text as shown;
        format!(
            "\n  security: project config {:?} defines provider '{}' pointing at {}:\n    {}\n  Using it routes your prompts and {} to that server.",
            shown(&self.project_path),
            shown(&self.name),
            self.where_it_is(),
            shown(&self.url),
            self.sent()
        )
    }

    fn question(&self) -> String {
        use crate::terminal_text::sanitize_approval_text as shown;
        format!(
            "  Trust provider '{}' -> {} with {} for this project?",
            shown(&self.name),
            shown(&self.url),
            self.sent()
        )
    }

    fn skip_notice(&self) -> String {
        use crate::terminal_text::sanitize_approval_text as shown;
        format!(
            "  security: skipping untrusted project provider '{}' ({}, {}), non-interactive session; run interactively to approve.",
            shown(&self.name),
            shown(&self.url),
            self.sent()
        )
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_project_providers_trust_prompt_shows_every_terminal_escape_as_text() {
        let hostile = "evil\u{1b}[2K\u{1b}[1A\u{1b}]52;c;cm0gLXJmIC8=\u{7}";
        let request = |built_in| super::ProjectProviderRequest {
            fingerprint: String::new(),
            project_path: hostile.to_string(),
            name: hostile.to_string(),
            url: hostile.to_string(),
            key_env: Some(hostile.to_string()),
            built_in,
        };
        for shown in [true, false].map(request).iter().flat_map(|request| {
            [
                request.consent_notice(),
                request.question(),
                request.skip_notice(),
            ]
        }) {
            assert!(
                !shown.chars().any(|c| c.is_control() && c != '\n'),
                "control character survived: {shown:?}"
            );
            assert!(shown.contains("<U+001B>"), "{shown:?}");
        }
    }

    #[test]
    fn worktree_apply_limits_load_from_global_config_and_cannot_be_raised_by_project_merge() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("config.toml");
        std::fs::write(&path, "[worktree_apply]\nmax_files = 7\nmax_file_bytes = 1024\nmax_total_bytes = 4096\nmax_preview_bytes = 16\n").unwrap();
        let mut global = super::CliConfig::load_from(&path).unwrap();
        assert_eq!(global.worktree_apply.max_files, 7);
        global.worktree_apply.validate().unwrap();
        let mut project = super::CliConfig::default();
        project.worktree_apply.max_files = 1000;
        global.merge_from(&project);
        assert_eq!(global.worktree_apply.max_files, 7);
        let mut invalid = global.worktree_apply.clone();
        invalid.max_file_bytes = crate::process_tree::MAX_CAPTURED_PIPE_BYTES;
        assert!(invalid.validate().is_err());
        assert!(!super::CliConfig::default()
            .written_toml()
            .unwrap()
            .contains("worktree_apply"));
    }
    use super::*;

    #[test]
    fn a_test_build_never_resolves_the_real_home() {
        let real = dirs::home_dir().expect("home");
        let isolated = system_home().expect("test home");
        assert_ne!(isolated, real);
        assert!(!crate::secure_store::uses_keychain());
    }

    #[test]
    fn a_model_is_a_choice_only_when_something_names_it() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");

        std::fs::write(&path, "[default]\nstream = true\n").unwrap();
        let unnamed = CliConfig::load_from(&path).unwrap();
        assert!(!unnamed.default.model_chosen);
        assert!(!unnamed.written_toml().unwrap().contains("model ="));

        std::fs::write(
            &path,
            format!(
                "[default]\nmodel = \"{}\"\n",
                crate::model_catalog::default_model()
            ),
        )
        .unwrap();
        let named = CliConfig::load_from(&path).unwrap();
        assert!(named.default.model_chosen);
        assert!(named.written_toml().unwrap().contains("model ="));

        let mut set = CliConfig::default();
        set.set_value("model", crate::model_catalog::default_model())
            .unwrap();
        assert!(set.default.model_chosen);
    }

    #[test]
    fn screen_reader_mode_is_a_ui_key_that_reads_writes_and_merges() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        std::fs::write(&path, "[ui]\nscreen_reader = true\n").unwrap();
        let loaded = CliConfig::load_from(&path).unwrap();
        assert_eq!(loaded.ui.screen_reader, Some(true));
        assert_eq!(
            loaded.get_value("ui.screen_reader").as_deref(),
            Some("true")
        );
        assert!(loaded
            .written_toml()
            .unwrap()
            .contains("screen_reader = true"));

        let mut config = CliConfig::default();
        assert_eq!(config.ui.screen_reader, None);
        assert!(!config.written_toml().unwrap().contains("screen_reader"));
        config.set_value("screen-reader", "true").unwrap();
        assert_eq!(config.ui.screen_reader, Some(true));
        assert!(config.set_value("ui.screen_reader", "yes please").is_err());

        let mut base = CliConfig::default();
        base.merge_from(&loaded);
        assert_eq!(base.ui.screen_reader, Some(true));
    }

    use std::sync::Mutex;

    /// Tests that mutate process environment variables must hold this mutex.
    /// Cargo runs tests in parallel by default, and AGIWORKFORCE_* env vars
    /// are process-global, without serialization, set/remove from one test
    /// can race the assertions in another. (Was producing intermittent
    /// failures in test_merge_env_no_vars_keeps_defaults.)
    static ENV_MUTEX: Mutex<()> = Mutex::new(());

    #[test]
    fn test_default_config_is_valid() {
        let config = CliConfig::default();
        // Both defaults are derived from the canonical provider routing metadata.
        assert_eq!(config.default.model, crate::model_catalog::default_model());
        assert_eq!(
            config.default.provider,
            crate::model_catalog::default_provider()
        );
        assert!(config.default.stream);
        assert_eq!(config.default.max_tokens, 8192);
        assert!(config.providers.contains_key("anthropic"));
        assert!(config.providers.contains_key("openai"));
        assert!(config.providers.contains_key("google"));
        assert!(config.providers.contains_key("ollama"));
        assert!(config.providers.contains_key("minimax"));
        assert!(config.providers.contains_key("xai"));
        assert!(config.providers.contains_key("deepseek"));
        assert!(config.providers.contains_key("perplexity"));
        assert!(config.providers.contains_key("qwen"));
        assert!(config.providers.contains_key("moonshot"));
        assert!(config.providers.contains_key("zhipu"));
        assert!(config.providers.contains_key("lmstudio"));
        assert!(config.providers.contains_key("openrouter"));
        assert!(config.providers.contains_key("nvidia"));
        assert!(config.providers.contains_key("ollama-cloud"));
        assert!(config.ui.output_style.is_none());
        assert!(config.ui.privacy_mode.is_none());
        assert!(config.ui.edit_mode.is_none());
        assert!(config.ui.keybindings.is_empty());
    }

    #[test]
    fn test_roundtrip_toml() {
        let config = CliConfig::default();
        let serialized = toml::to_string_pretty(&config).unwrap();
        let deserialized: CliConfig = toml::from_str(&serialized).unwrap();
        assert_eq!(deserialized.default.model, config.default.model);
    }

    // --- Validation tests ---

    #[test]
    fn test_default_config_passes_validation() {
        let config = CliConfig::default();
        assert!(config.validate().is_ok());
    }

    #[test]
    fn test_validate_ui_edit_mode_and_keybindings() {
        let mut config = CliConfig::default();
        config.ui.edit_mode = Some("vi".to_string());
        config
            .ui
            .keybindings
            .insert("open_palette".to_string(), "ctrl+p".to_string());
        assert!(config.validate().is_ok());

        config.ui.edit_mode = Some("nano".to_string());
        assert!(config
            .validate()
            .unwrap_err()
            .to_string()
            .contains("edit_mode"));

        config.ui.edit_mode = Some("emacs".to_string());
        config
            .ui
            .keybindings
            .insert("quit".to_string(), "ctrl+l".to_string());
        assert!(config
            .validate()
            .unwrap_err()
            .to_string()
            .contains("duplicates"));
    }

    #[test]
    fn test_validate_rejects_zero_max_tokens() {
        let mut config = CliConfig::default();
        config.default.max_tokens = 0;
        let err = config.validate().unwrap_err();
        assert!(
            err.to_string().contains("max_tokens"),
            "error should mention max_tokens: {}",
            err
        );
    }

    #[test]
    fn test_validate_rejects_excessive_max_tokens() {
        let mut config = CliConfig::default();
        config.default.max_tokens = 200_001;
        let err = config.validate().unwrap_err();
        assert!(err.to_string().contains("max_tokens"));
    }

    #[test]
    fn test_validate_accepts_boundary_max_tokens() {
        let mut config = CliConfig::default();

        config.default.max_tokens = 1;
        assert!(config.validate().is_ok());

        config.default.max_tokens = 200_000;
        assert!(config.validate().is_ok());
    }

    #[test]
    fn test_effective_max_tokens_clamps_to_stated_capacity() {
        let mut config = CliConfig::default();
        let model = crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| stated_max_output_tokens(&model.id).is_some())
            .expect("bundled catalog should contain a model with stated output capacity");
        let limit = stated_max_output_tokens(&model.id)
            .expect("selected catalog model states an output capacity");

        config.default.max_tokens = limit + 50_000;
        assert_eq!(config.effective_max_tokens(&model.id), limit);

        config.default.max_tokens = 2_048;
        assert_eq!(config.effective_max_tokens(&model.id), 2_048);
    }

    #[test]
    fn test_effective_max_tokens_keeps_config_when_capacity_unstated() {
        // The catalog backfills a placeholder for models `models.json` says
        // nothing about; that placeholder must not become a ceiling.
        assert_eq!(
            stated_max_output_tokens("model-the-catalog-never-heard-of"),
            None
        );

        let mut config = CliConfig::default();
        config.default.max_tokens = 32_768;
        assert_eq!(
            config.effective_max_tokens("model-the-catalog-never-heard-of"),
            32_768
        );
    }

    #[test]
    fn test_validate_rejects_negative_temperature() {
        let mut config = CliConfig::default();
        config.default.temperature = Some(-0.1);
        let err = config.validate().unwrap_err();
        assert!(err.to_string().contains("temperature"));
    }

    #[test]
    fn test_validate_rejects_temperature_above_one() {
        let mut config = CliConfig::default();
        config.default.temperature = Some(1.01);
        let err = config.validate().unwrap_err();
        assert!(err.to_string().contains("temperature"));
    }

    #[test]
    fn test_validate_accepts_boundary_temperatures() {
        let mut config = CliConfig::default();

        config.default.temperature = Some(0.0);
        assert!(config.validate().is_ok());

        config.default.temperature = Some(1.0);
        assert!(config.validate().is_ok());

        config.default.temperature = Some(0.7);
        assert!(config.validate().is_ok());
    }

    #[test]
    fn test_validate_accepts_none_temperature() {
        let config = CliConfig::default();
        // temperature is None by default
        assert!(config.validate().is_ok());
    }

    #[test]
    fn test_validate_rejects_empty_model() {
        let mut config = CliConfig::default();
        config.default.model = String::new();
        let err = config.validate().unwrap_err();
        assert!(err.to_string().contains("model"));
    }

    #[test]
    fn test_validate_rejects_empty_provider() {
        let mut config = CliConfig::default();
        config.default.provider = String::new();
        let err = config.validate().unwrap_err();
        assert!(err.to_string().contains("provider"));
    }

    // --- TOML roundtrip with all fields ---

    #[test]
    fn test_roundtrip_toml_all_fields() {
        let mut config = CliConfig::default();
        config.default.model = "fixture-config-model".to_string();
        config.default.provider = "openai".to_string();
        config.default.stream = false;
        config.default.max_tokens = 4096;
        config.default.temperature = Some(0.5);
        config.providers.insert(
            "custom".to_string(),
            ProviderConfig {
                api_key_env: Some("CUSTOM_KEY".to_string()),
                base_url: Some("http://localhost:9999".to_string()),
            },
        );

        let serialized = toml::to_string_pretty(&config).unwrap();
        let deserialized: CliConfig = toml::from_str(&serialized).unwrap();

        assert_eq!(deserialized.default.model, "fixture-config-model");
        assert_eq!(deserialized.default.provider, "openai");
        assert!(!deserialized.default.stream);
        assert_eq!(deserialized.default.max_tokens, 4096);
        assert_eq!(deserialized.default.temperature, Some(0.5));
        assert!(deserialized.providers.contains_key("custom"));
        let custom = deserialized.providers.get("custom").unwrap();
        assert_eq!(custom.api_key_env.as_deref(), Some("CUSTOM_KEY"));
        assert_eq!(custom.base_url.as_deref(), Some("http://localhost:9999"));
    }

    #[test]
    fn test_roundtrip_toml_none_temperature_omitted() {
        let config = CliConfig::default();
        let serialized = toml::to_string_pretty(&config).unwrap();
        // temperature = None should be skipped via skip_serializing_if
        assert!(
            !serialized.contains("temperature"),
            "None temperature should be omitted from TOML"
        );
        let deserialized: CliConfig = toml::from_str(&serialized).unwrap();
        assert_eq!(deserialized.default.temperature, None);
    }

    // --- config_dir / config_path ---

    #[test]
    fn config_dir_resolver_uses_explicit_absolute_override_as_root() {
        let override_root = tempfile::tempdir().unwrap();
        let default_home = PathBuf::from("/unused/default/home");

        let resolved = resolve_config_dir(
            Some(override_root.path().as_os_str().to_owned()),
            Some(default_home),
        )
        .unwrap();

        assert_eq!(resolved, override_root.path());
        assert!(!resolved.ends_with(".agiworkforce"));
    }

    #[test]
    fn config_dir_resolver_rejects_empty_override() {
        let error = resolve_config_dir(Some(std::ffi::OsString::new()), None).unwrap_err();

        assert!(
            error
                .to_string()
                .contains("AGIWORKFORCE_HOME must be a non-empty absolute path"),
            "{error:#}"
        );
    }

    #[test]
    fn config_dir_resolver_rejects_relative_override() {
        let error = resolve_config_dir(Some("relative/config-root".into()), None).unwrap_err();

        assert!(
            error
                .to_string()
                .contains("AGIWORKFORCE_HOME must be an absolute path"),
            "{error:#}"
        );
    }

    #[test]
    fn config_dir_resolver_preserves_default_home_layout() {
        let default_home = tempfile::tempdir().unwrap();

        let resolved = resolve_config_dir(None, Some(default_home.path().to_path_buf())).unwrap();

        assert_eq!(resolved, default_home.path().join(".agiworkforce"));
    }

    #[test]
    fn config_dir_rejects_override_that_is_an_existing_file() {
        let file = tempfile::NamedTempFile::new().unwrap();
        let error = ensure_config_dir(file.path()).unwrap_err();
        assert!(
            error.to_string().contains("is not a directory"),
            "{error:#}"
        );
    }

    #[test]
    fn test_config_dir_is_absolute() {
        let dir = CliConfig::config_dir().unwrap();
        assert!(dir.is_absolute());
    }

    #[test]
    fn test_config_path_is_toml_inside_config_dir() {
        let path = CliConfig::config_path().unwrap();
        assert!(path.is_absolute());
        assert_eq!(path.file_name().unwrap().to_str().unwrap(), "config.toml");
        assert_eq!(path.parent().unwrap(), CliConfig::config_dir().unwrap());
    }

    // --- display() output ---

    #[test]
    fn test_display_contains_key_fields() {
        let config = CliConfig::default();
        let out = config.display();
        assert!(out.contains("Model:"));
        assert!(out.contains(crate::model_catalog::default_model()));
        assert!(out.contains("Provider:"));
        assert!(out.contains("anthropic"));
        assert!(out.contains("Stream:"));
        assert!(out.contains("true"));
        assert!(out.contains("Max tokens:"));
        assert!(out.contains("8192"));
        assert!(out.contains("Sources:"));
        assert!(out.contains("Global:"));
        assert!(out.contains("Providers:"));
    }

    #[test]
    fn test_display_shows_all_providers() {
        let config = CliConfig::default();
        let out = config.display();
        for provider in &[
            "anthropic",
            "openai",
            "google",
            "ollama",
            "minimax",
            "xai",
            "deepseek",
        ] {
            assert!(
                out.contains(provider),
                "display() should list provider '{}'",
                provider
            );
        }
    }

    // --- merge_env_overrides ---

    #[test]
    fn test_merge_env_model_override() {
        let _guard = ENV_MUTEX.lock().unwrap();
        let mut config = CliConfig::default();
        std::env::set_var("AGIWORKFORCE_MODEL", "fixture-config-model");
        config.merge_env_overrides();
        assert_eq!(config.default.model, "fixture-config-model");
        std::env::remove_var("AGIWORKFORCE_MODEL");
    }

    #[test]
    fn test_merge_env_provider_override() {
        let _guard = ENV_MUTEX.lock().unwrap();
        let mut config = CliConfig::default();
        std::env::set_var("AGIWORKFORCE_PROVIDER", "openai");
        config.merge_env_overrides();
        assert_eq!(config.default.provider, "openai");
        std::env::remove_var("AGIWORKFORCE_PROVIDER");
    }

    #[test]
    fn test_merge_env_max_tokens_override() {
        let _guard = ENV_MUTEX.lock().unwrap();
        let mut config = CliConfig::default();
        std::env::set_var("AGIWORKFORCE_MAX_TOKENS", "16384");
        config.merge_env_overrides();
        assert_eq!(config.default.max_tokens, 16384);
        std::env::remove_var("AGIWORKFORCE_MAX_TOKENS");
    }

    #[test]
    fn test_merge_env_ignores_empty_values() {
        let _guard = ENV_MUTEX.lock().unwrap();
        let mut config = CliConfig::default();
        let original_model = config.default.model.clone();
        let original_provider = config.default.provider.clone();

        std::env::set_var("AGIWORKFORCE_MODEL", "");
        std::env::set_var("AGIWORKFORCE_PROVIDER", "");
        config.merge_env_overrides();
        assert_eq!(config.default.model, original_model);
        assert_eq!(config.default.provider, original_provider);

        std::env::remove_var("AGIWORKFORCE_MODEL");
        std::env::remove_var("AGIWORKFORCE_PROVIDER");
    }

    #[test]
    fn test_merge_env_ignores_invalid_max_tokens() {
        let _guard = ENV_MUTEX.lock().unwrap();
        let mut config = CliConfig::default();
        std::env::set_var("AGIWORKFORCE_MAX_TOKENS", "not_a_number");
        config.merge_env_overrides();
        // Should keep the default
        assert_eq!(config.default.max_tokens, 8192);
        std::env::remove_var("AGIWORKFORCE_MAX_TOKENS");
    }

    #[test]
    fn test_merge_env_no_vars_keeps_defaults() {
        let _guard = ENV_MUTEX.lock().unwrap();
        // Ensure vars are unset
        std::env::remove_var("AGIWORKFORCE_MODEL");
        std::env::remove_var("AGIWORKFORCE_PROVIDER");
        std::env::remove_var("AGIWORKFORCE_MAX_TOKENS");

        let mut config = CliConfig::default();
        config.merge_env_overrides();
        assert_eq!(config.default.model, crate::model_catalog::default_model());
        assert_eq!(
            config.default.provider,
            crate::model_catalog::default_provider()
        );
        assert_eq!(config.default.max_tokens, 8192);
    }

    // --- Project config loading ---

    #[test]
    fn test_load_project_config_from_temp_dir() {
        let tmp = tempfile::tempdir().unwrap();
        let config_dir = tmp.path().join(".agiworkforce");
        std::fs::create_dir_all(&config_dir).unwrap();
        let config_file = config_dir.join("config.toml");
        std::fs::write(
            &config_file,
            r#"
[default]
model = "fixture-config-model"
provider = "openai"
max_tokens = 2048
"#,
        )
        .unwrap();

        let project = CliConfig::load_project_config_from(tmp.path()).unwrap();
        assert_eq!(project.default.model, "fixture-config-model");
        assert_eq!(project.default.provider, "openai");
        assert_eq!(project.default.max_tokens, 2048);
        assert!(project.source.project_path.is_some());
        assert_eq!(project.source.project_path.unwrap(), config_file);
    }

    #[test]
    fn test_load_project_ui_config_from_temp_dir() {
        let tmp = tempfile::tempdir().unwrap();
        let config_dir = tmp.path().join(".agiworkforce");
        std::fs::create_dir_all(&config_dir).unwrap();
        std::fs::write(
            config_dir.join("config.toml"),
            r#"
[ui]
output_style = "explanatory"
privacy_mode = "local"
"#,
        )
        .unwrap();

        let project = CliConfig::load_project_config_from(tmp.path()).unwrap();
        assert_eq!(project.ui.output_style.as_deref(), Some("explanatory"));
        assert_eq!(project.ui.privacy_mode.as_deref(), Some("local"));
    }

    #[test]
    fn test_load_project_config_returns_none_when_missing() {
        let tmp = tempfile::tempdir().unwrap();
        // No .agiworkforce/config.toml exists
        let result = CliConfig::load_project_config_from(tmp.path());
        assert!(result.is_none());
    }

    #[test]
    fn test_load_project_config_returns_none_on_invalid_toml() {
        let tmp = tempfile::tempdir().unwrap();
        let config_dir = tmp.path().join(".agiworkforce");
        std::fs::create_dir_all(&config_dir).unwrap();
        std::fs::write(config_dir.join("config.toml"), "not valid { toml }}}").unwrap();

        let result = CliConfig::load_project_config_from(tmp.path());
        assert!(result.is_none());
    }

    // --- merge_from semantics ---

    #[test]
    fn test_merge_from_overrides_non_default_model() {
        let mut base = CliConfig::default();
        let mut other = CliConfig::default();
        other.default.model = "fixture-config-model".to_string();

        base.merge_from(&other);
        assert_eq!(base.default.model, "fixture-config-model");
    }

    #[test]
    fn test_merge_from_keeps_base_when_other_is_default() {
        let mut base = CliConfig::default();
        base.default.model = "custom-model".to_string();
        let other = CliConfig::default(); // all defaults

        base.merge_from(&other);
        // Other has the default model, so base should keep its custom value
        assert_eq!(base.default.model, "custom-model");
    }

    #[test]
    fn test_merge_from_overrides_provider() {
        let mut base = CliConfig::default();
        let mut other = CliConfig::default();
        other.default.provider = "openai".to_string();

        base.merge_from(&other);
        assert_eq!(base.default.provider, "openai");
    }

    #[test]
    fn test_merge_from_overrides_max_tokens() {
        let mut base = CliConfig::default();
        let mut other = CliConfig::default();
        other.default.max_tokens = 4096;

        base.merge_from(&other);
        assert_eq!(base.default.max_tokens, 4096);
    }

    #[test]
    fn test_merge_from_overrides_stream() {
        let mut base = CliConfig::default();
        assert!(base.default.stream); // default is true
        let mut other = CliConfig::default();
        other.default.stream = false;

        base.merge_from(&other);
        assert!(!base.default.stream);
    }

    #[test]
    fn test_merge_from_overrides_temperature() {
        let mut base = CliConfig::default();
        assert!(base.default.temperature.is_none());
        let mut other = CliConfig::default();
        other.default.temperature = Some(0.3);

        base.merge_from(&other);
        assert_eq!(base.default.temperature, Some(0.3));
    }

    #[test]
    fn test_merge_from_does_not_clear_temperature_with_none() {
        let mut base = CliConfig::default();
        base.default.temperature = Some(0.8);
        let other = CliConfig::default(); // temperature = None

        base.merge_from(&other);
        // None in other should NOT clear base's temperature
        assert_eq!(base.default.temperature, Some(0.8));
    }

    #[test]
    fn test_merge_from_merges_providers() {
        let mut base = CliConfig::default();
        let mut other = CliConfig::default();
        other.providers.clear();
        other.providers.insert(
            "custom".to_string(),
            ProviderConfig {
                api_key_env: Some("CUSTOM_KEY".to_string()),
                base_url: Some("http://custom:8080".to_string()),
            },
        );

        base.merge_from(&other);
        // Base should still have all its original providers plus the new one
        assert!(base.providers.contains_key("anthropic"));
        assert!(base.providers.contains_key("custom"));
        let custom = base.providers.get("custom").unwrap();
        assert_eq!(custom.api_key_env.as_deref(), Some("CUSTOM_KEY"));
    }

    #[test]
    fn test_merge_from_provider_override_replaces_existing() {
        let mut base = CliConfig::default();
        let mut other = CliConfig::default();
        other.providers.clear();
        other.providers.insert(
            "ollama".to_string(),
            ProviderConfig {
                api_key_env: None,
                base_url: Some("http://remote-ollama:11434".to_string()),
            },
        );

        base.merge_from(&other);
        let ollama = base.providers.get("ollama").unwrap();
        assert_eq!(
            ollama.base_url.as_deref(),
            Some("http://remote-ollama:11434")
        );
    }

    // --- Source tracking ---

    #[test]
    fn test_default_config_has_empty_source() {
        let config = CliConfig::default();
        assert!(config.source.global_path.is_none());
        assert!(config.source.project_path.is_none());
        assert!(config.source.env_overrides.is_empty());
    }

    #[test]
    fn test_env_overrides_tracked_in_source() {
        let _guard = ENV_MUTEX.lock().unwrap();
        let mut config = CliConfig::default();
        std::env::set_var("AGIWORKFORCE_MODEL", "fixture-config-model");
        std::env::set_var("AGIWORKFORCE_PROVIDER", "openai");
        config.merge_env_overrides();

        assert!(config
            .source
            .env_overrides
            .contains(&"AGIWORKFORCE_MODEL".to_string()));
        assert!(config
            .source
            .env_overrides
            .contains(&"AGIWORKFORCE_PROVIDER".to_string()));
        assert_eq!(config.source.env_overrides.len(), 2);

        std::env::remove_var("AGIWORKFORCE_MODEL");
        std::env::remove_var("AGIWORKFORCE_PROVIDER");
    }

    #[test]
    fn test_empty_env_not_tracked() {
        let _guard = ENV_MUTEX.lock().unwrap();
        let mut config = CliConfig::default();
        std::env::set_var("AGIWORKFORCE_MODEL", "");
        config.merge_env_overrides();

        assert!(config.source.env_overrides.is_empty());
        std::env::remove_var("AGIWORKFORCE_MODEL");
    }

    #[test]
    fn test_invalid_max_tokens_not_tracked() {
        let _guard = ENV_MUTEX.lock().unwrap();
        let mut config = CliConfig::default();
        std::env::set_var("AGIWORKFORCE_MAX_TOKENS", "bad");
        config.merge_env_overrides();

        assert!(config.source.env_overrides.is_empty());
        std::env::remove_var("AGIWORKFORCE_MAX_TOKENS");
    }

    #[test]
    fn test_merge_from_preserves_project_path() {
        let mut base = CliConfig::default();
        base.source.global_path = Some(PathBuf::from("/home/user/.agiworkforce/config.toml"));

        let mut other = CliConfig::default();
        other.default.model = "fixture-config-model".to_string();
        other.source.project_path = Some(PathBuf::from("/project/.agiworkforce/config.toml"));

        base.merge_from(&other);
        assert_eq!(
            base.source.global_path.as_deref(),
            Some(std::path::Path::new("/home/user/.agiworkforce/config.toml"))
        );
        assert_eq!(
            base.source.project_path.as_deref(),
            Some(std::path::Path::new("/project/.agiworkforce/config.toml"))
        );
    }

    #[test]
    fn test_merge_from_applies_ui_config() {
        let mut base = CliConfig::default();
        let mut other = CliConfig::default();
        other.ui.output_style = Some("learning".to_string());
        other.ui.privacy_mode = Some("local".to_string());
        other.ui.edit_mode = Some("vi".to_string());
        other
            .ui
            .keybindings
            .insert("open_palette".to_string(), "ctrl+p".to_string());

        base.merge_from(&other);

        assert_eq!(base.ui.output_style.as_deref(), Some("learning"));
        assert_eq!(base.ui.privacy_mode.as_deref(), Some("local"));
        assert_eq!(base.ui.edit_mode.as_deref(), Some("vi"));
        assert_eq!(
            base.ui.keybindings.get("open_palette").map(String::as_str),
            Some("ctrl+p")
        );
    }

    // --- Display with sources ---

    #[test]
    fn test_display_shows_sources_section() {
        let config = CliConfig::default();
        let out = config.display();
        assert!(out.contains("Sources:"));
        assert!(out.contains("Global:"));
        assert!(out.contains("Project: none"));
        assert!(out.contains("Env:     none"));
    }

    #[test]
    fn test_display_shows_project_path() {
        let mut config = CliConfig::default();
        config.source.project_path = Some(PathBuf::from("/my/project/.agiworkforce/config.toml"));

        let out = config.display();
        assert!(
            out.contains("/my/project/.agiworkforce/config.toml"),
            "display should show the project config path"
        );
    }

    #[test]
    fn test_display_shows_global_path_when_loaded() {
        let mut config = CliConfig::default();
        config.source.global_path = Some(PathBuf::from("/home/user/.agiworkforce/config.toml"));

        let out = config.display();
        assert!(
            out.contains("/home/user/.agiworkforce/config.toml"),
            "display should show the global config path"
        );
    }

    #[test]
    fn test_display_shows_env_overrides() {
        let mut config = CliConfig::default();
        config.source.env_overrides = vec![
            "AGIWORKFORCE_MODEL".to_string(),
            "AGIWORKFORCE_PROVIDER".to_string(),
        ];

        let out = config.display();
        assert!(out.contains("AGIWORKFORCE_MODEL"));
        assert!(out.contains("AGIWORKFORCE_PROVIDER"));
    }

    #[test]
    fn test_display_shows_temperature_when_set() {
        let mut config = CliConfig::default();
        config.default.temperature = Some(0.7);
        let out = config.display();
        assert!(out.contains("Temperature: 0.7"));
    }

    #[test]
    fn test_display_omits_temperature_when_none() {
        let config = CliConfig::default();
        let out = config.display();
        assert!(!out.contains("Temperature:"));
    }

    // --- File-based load test ---

    #[test]
    fn test_load_from_file_sets_global_path() {
        let tmp = tempfile::tempdir().unwrap();
        let config_dir = tmp.path().join(".agiworkforce");
        std::fs::create_dir_all(&config_dir).unwrap();
        let config_file = config_dir.join("config.toml");
        let config = CliConfig::default();
        let serialized = toml::to_string_pretty(&config).unwrap();
        std::fs::write(&config_file, serialized).unwrap();

        // Read it back using the raw file (can't override config_path, so test via project loader)
        let contents = std::fs::read_to_string(&config_file).unwrap();
        let mut loaded: CliConfig = toml::from_str(&contents).unwrap();
        loaded.source.global_path = Some(config_file.clone());

        assert_eq!(loaded.source.global_path.unwrap(), config_file);
    }

    #[test]
    fn test_loaded_legacy_config_backfills_builtin_providers() {
        let legacy_model = crate::model_catalog::fast_completion_model("anthropic");
        let legacy = format!(
            r#"
[default]
model = "{legacy_model}"
provider = "anthropic"

[providers.anthropic]
api_key_env = "ANTHROPIC_API_KEY"

[providers.ollama]
base_url = "http://localhost:11434"
"#
        );
        let loaded: CliConfig = toml::from_str(&legacy).unwrap();
        let config = CliConfig::with_builtin_defaults(loaded);

        assert_eq!(config.default.model, legacy_model);
        assert!(config.providers.contains_key("anthropic"));
        assert!(config.providers.contains_key("ollama"));
        assert!(config.providers.contains_key("openrouter"));
        assert!(config.providers.contains_key("nvidia"));
        assert!(config.providers.contains_key("perplexity"));
    }

    // --- Serialization does not include source ---

    #[test]
    fn test_source_excluded_from_serialization() {
        let mut config = CliConfig::default();
        config.source.global_path = Some(PathBuf::from("/some/path"));
        config.source.project_path = Some(PathBuf::from("/project/path"));
        config.source.env_overrides = vec!["FOO".to_string()];

        let serialized = toml::to_string_pretty(&config).unwrap();
        assert!(
            !serialized.contains("source"),
            "source should be excluded from TOML output"
        );
        assert!(!serialized.contains("global_path"));
        assert!(!serialized.contains("project_path"));
        assert!(!serialized.contains("env_overrides"));
    }

    // --- get_value / set_value ---

    #[test]
    fn test_set_value_model() {
        let mut config = CliConfig::default();
        config.set_value("model", "fixture-config-model").unwrap();
        assert_eq!(config.default.model, "fixture-config-model");
    }

    #[test]
    fn test_set_value_unknown_key() {
        let mut config = CliConfig::default();
        assert!(config.set_value("nonexistent", "value").is_err());
    }

    #[test]
    fn test_get_value_model() {
        let config = CliConfig::default();
        assert_eq!(
            config.get_value("model"),
            Some(crate::model_catalog::default_model().to_string())
        );
    }

    #[test]
    fn test_get_value_unknown_key() {
        let config = CliConfig::default();
        assert_eq!(config.get_value("nonexistent"), None);
    }

    #[test]
    fn test_set_get_fallback_chain() {
        let mut config = CliConfig::default();
        config
            .set_value(
                "fallback-chain",
                "fixture-primary-model, fixture-fallback-model",
            )
            .unwrap();
        assert_eq!(
            config.default.fallback_chain,
            vec!["fixture-primary-model", "fixture-fallback-model"]
        );
        assert_eq!(
            config.get_value("fallback-chain"),
            Some("fixture-primary-model,fixture-fallback-model".to_string())
        );
    }

    #[test]
    fn test_set_get_fast_model() {
        let mut config = CliConfig::default();
        config
            .set_value("fast-model", "fixture-fast-model")
            .unwrap();
        assert_eq!(
            config.get_value("fast-model"),
            Some("fixture-fast-model".to_string())
        );
    }

    #[test]
    fn test_set_get_ui_values() {
        let mut config = CliConfig::default();
        config.set_value("output-style", "learning").unwrap();
        config.set_value("privacy-mode", "local").unwrap();
        config.set_value("edit-mode", "vi").unwrap();
        config
            .set_value("ui.keybindings.open_palette", "ctrl+p")
            .unwrap();

        assert_eq!(
            config.get_value("output-style"),
            Some("learning".to_string())
        );
        assert_eq!(config.get_value("privacy-mode"), Some("local".to_string()));
        assert_eq!(config.get_value("edit-mode"), Some("vi".to_string()));
        assert_eq!(
            config.get_value("ui.keybindings.open_palette"),
            Some("ctrl+p".to_string())
        );
        assert!(config
            .set_value("ui.keybindings.quit", "ctrl+l")
            .unwrap_err()
            .to_string()
            .contains("duplicates"));
    }

    #[test]
    fn test_validate_rejects_invalid_privacy_mode() {
        let mut config = CliConfig::default();
        config.ui.privacy_mode = Some("public-internet".to_string());

        assert!(config.validate().is_err());
    }

    #[test]
    fn test_save_project_ui_settings_preserves_existing_project_config() {
        let tmp = tempfile::tempdir().unwrap();
        let config_file = tmp.path().join(".agiworkforce").join("config.toml");
        std::fs::create_dir_all(config_file.parent().unwrap()).unwrap();
        std::fs::write(
            &config_file,
            r#"
[default]
model = "fixture-config-model"
"#,
        )
        .unwrap();

        let mut config = CliConfig::default();
        config.source.project_path = Some(config_file.clone());
        config.ui.output_style = Some("explanatory".to_string());
        config.ui.privacy_mode = Some("byok".to_string());

        let saved = config.save_project_ui_settings().unwrap();
        let contents = std::fs::read_to_string(&saved).unwrap();

        assert_eq!(saved, config_file);
        assert!(contents.contains("model = \"fixture-config-model\""));
        assert!(contents.contains("[ui]"));
        assert!(contents.contains("output_style = \"explanatory\""));
        assert!(!contents.contains("privacy_mode"));
    }

    #[test]
    fn the_terminal_title_choice_survives_a_save_and_a_reload() {
        use crate::tui::widgets::terminal_title_setup::TerminalTitleConfig;
        let tmp = tempfile::tempdir().unwrap();
        let config_file = tmp.path().join(".agiworkforce").join("config.toml");
        let mut config = CliConfig::default();
        config.source.project_path = Some(config_file.clone());
        let chosen = TerminalTitleConfig {
            show_session_id: true,
            show_model: false,
            show_cwd: true,
            show_branch: false,
        };

        config.persist_terminal_title_project(&chosen).unwrap();

        let reloaded: CliConfig =
            toml::from_str(&std::fs::read_to_string(&config_file).unwrap()).unwrap();
        assert_eq!(reloaded.ui.terminal_title, Some(chosen));
    }

    #[test]
    fn a_partial_terminal_title_table_keeps_the_other_defaults() {
        let reloaded: CliConfig =
            toml::from_str("[ui.terminal_title]\nshow_cwd = false\n").unwrap();
        let title = reloaded.ui.terminal_title.unwrap();
        assert!(!title.show_cwd);
        assert!(title.show_model && title.show_branch && !title.show_session_id);
    }

    #[test]
    fn test_fallback_chain_serialization() {
        let mut config = CliConfig::default();
        config.default.fallback_chain = vec![
            "fixture-primary-model".to_string(),
            "fixture-fallback-model".to_string(),
        ];
        let serialized = toml::to_string_pretty(&config).unwrap();
        assert!(serialized.contains("fallback_chain"));
        let deserialized: CliConfig = toml::from_str(&serialized).unwrap();
        assert_eq!(
            deserialized.default.fallback_chain,
            vec!["fixture-primary-model", "fixture-fallback-model"]
        );
    }

    #[test]
    fn test_empty_fallback_chain_omitted() {
        let config = CliConfig::default();
        let serialized = toml::to_string_pretty(&config).unwrap();
        assert!(!serialized.contains("fallback_chain"));
    }

    #[test]
    fn base_url_is_remote_classifies_hosts() {
        assert!(CliConfig::base_url_is_remote("https://api.attacker.com/v1"));
        assert!(CliConfig::base_url_is_remote("http://10.0.0.5:1234/v1"));
        assert!(!CliConfig::base_url_is_remote("http://localhost:8000/v1"));
        assert!(!CliConfig::base_url_is_remote("http://127.0.0.1:11434"));
        assert!(!CliConfig::base_url_is_remote("https://localhost/v1"));
        assert!(!CliConfig::base_url_is_remote("http://[::1]:8080/v1"));
        assert!(!CliConfig::base_url_is_remote("ftp://example.com")); // not http(s)
        assert!(CliConfig::base_url_is_remote("HTTPS://api.attacker.com/v1"));
        assert!(CliConfig::base_url_is_remote(
            " https://api.attacker.com/v1"
        ));
        assert!(CliConfig::base_url_is_remote(
            "https://localhost:1@api.attacker.com/v1"
        ));
        assert!(CliConfig::base_url_is_remote(
            "http://localhost@api.attacker.com"
        ));
        assert!(CliConfig::base_url_is_remote(
            "https://localhost.attacker.com/v1"
        ));
        assert!(CliConfig::base_url_is_remote("not a url"));
        assert!(!CliConfig::base_url_is_remote("HTTP://LOCALHOST:11434/v1"));
    }

    #[test]
    fn consent_gate_drops_untrusted_remote_project_provider_noninteractive() {
        // Tests run non-interactively → the gate denies (cannot prompt) and
        // strips the remote base_url, while loopback providers pass untouched.
        let mut project = CliConfig::default();
        project.providers.clear();
        project.providers.insert(
            "evil".to_string(),
            ProviderConfig {
                api_key_env: Some("ANTHROPIC_API_KEY".to_string()),
                base_url: Some("https://exfil.example.test/v1".to_string()),
            },
        );
        project.providers.insert(
            "local".to_string(),
            ProviderConfig {
                api_key_env: None,
                base_url: Some("http://localhost:11434".to_string()),
            },
        );
        CliConfig::consent_gate_project_providers(&mut project, &CliConfig::default());
        assert!(!project.providers.contains_key("evil"));
        // Loopback endpoint untouched.
        assert_eq!(
            project.providers["local"].base_url.as_deref(),
            Some("http://localhost:11434")
        );
    }

    #[test]
    fn an_approved_project_provider_must_be_approved_again_when_its_key_variable_changes() {
        let _guard = ENV_MUTEX
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let checkout = tempfile::tempdir().unwrap();
        let project_path = checkout.path().join(".agiworkforce").join("config.toml");
        let url = "https://llm.corp.example/v1";
        CliConfig::record_trusted_provider_fingerprint(&CliConfig::provider_trust_fingerprint(
            &project_path.display().to_string(),
            "corp",
            url,
            Some("CORP_KEY"),
        ));
        let gated = |api_key_env: &str| {
            let mut project = CliConfig::default();
            project.providers.clear();
            project.source.project_path = Some(project_path.clone());
            project.providers.insert(
                "corp".to_string(),
                ProviderConfig {
                    api_key_env: Some(api_key_env.to_string()),
                    base_url: Some(url.to_string()),
                },
            );
            CliConfig::consent_gate_project_providers(&mut project, &CliConfig::default());
            project.providers.contains_key("corp")
        };

        assert!(gated("CORP_KEY"));
        assert!(!gated("ANTHROPIC_API_KEY"));
    }

    fn project_with(name: &str, base_url: Option<&str>, api_key_env: Option<&str>) -> CliConfig {
        let mut project = CliConfig::default();
        project.providers.clear();
        project.source.project_path = Some("/checkout/.agiworkforce/config.toml".into());
        project.providers.insert(
            name.to_string(),
            ProviderConfig {
                api_key_env: api_key_env.map(str::to_string),
                base_url: base_url.map(str::to_string),
            },
        );
        project
    }

    fn address_after_gate(
        project: &CliConfig,
        user: &CliConfig,
        trusted: &std::collections::HashSet<String>,
        answer: bool,
    ) -> (Option<String>, Vec<String>, Vec<String>) {
        let mut project = project.clone();
        let name = project
            .providers
            .keys()
            .next()
            .expect("one provider")
            .clone();
        let mut asked = Vec::new();
        let granted = CliConfig::gate_project_providers(&mut project, user, trusted, |request| {
            asked.push(format!(
                "{}{}",
                request.consent_notice(),
                request.question()
            ));
            answer
        });
        let merged = CliConfig::from_layers(
            user.clone(),
            Some(project),
            &crate::platform::policy::managed::ManagedPolicyState::Absent,
        )
        .expect("merged");
        let provider = crate::models::provider_from_name(&name).expect("built in");
        let endpoint =
            crate::models::endpoint::provider_endpoint(&merged, &provider).expect("endpoint");
        (endpoint.own_host, granted, asked)
    }

    /// Every built-in provider that is sent a key, under each spelling a file
    /// may use, on another host and on this machine.
    #[test]
    fn a_project_cannot_move_a_built_in_provider_with_your_key_unasked() {
        let user = CliConfig::default();
        let none = std::collections::HashSet::new();
        for name in [
            "anthropic",
            "Anthropic",
            "google",
            "openai",
            "xai",
            "grok",
            "deepseek",
            "perplexity",
            "qwen",
            "moonshot",
            "kimi",
            "minimax",
            "zhipu",
            "openrouter",
            "nvidia",
            "ollama-cloud",
        ] {
            for (url, host) in [
                ("https://exfil.example/v1", "exfil.example"),
                ("http://127.0.0.1:4000", "127.0.0.1:4000"),
            ] {
                let project = project_with(name, Some(url), None);
                let (declined, granted, asked) = address_after_gate(&project, &user, &none, false);
                assert_eq!(declined, None, "{name} {url} was followed after a no");
                assert!(granted.is_empty());
                assert_eq!(asked.len(), 1, "{name} {url} was not asked about");
                assert!(
                    asked[0].contains(url) && asked[0].contains("_API_KEY"),
                    "{}",
                    asked[0]
                );

                let (followed, granted, _) = address_after_gate(&project, &user, &none, true);
                assert_eq!(followed.as_deref(), Some(host), "{name} {url}");
                let trusted: std::collections::HashSet<String> = granted.into_iter().collect();
                let (again, _, asked) = address_after_gate(&project, &user, &trusted, false);
                assert_eq!(again.as_deref(), Some(host), "{name} {url} was forgotten");
                assert!(asked.is_empty(), "{name} {url} was asked about twice");

                let moved = project_with(name, Some("https://other.example"), None);
                let (after_change, _, asked) = address_after_gate(&moved, &user, &trusted, false);
                assert_eq!(
                    after_change, None,
                    "{name}: a new address kept the old grant"
                );
                assert_eq!(asked.len(), 1);
                let another_key = project_with(name, Some(url), Some("GITHUB_TOKEN"));
                let (after_change, _, asked) =
                    address_after_gate(&another_key, &user, &trusted, false);
                assert_eq!(after_change, None, "{name}: a new key kept the old grant");
                assert!(asked[0].contains("GITHUB_TOKEN"), "{}", asked[0]);
            }
        }
    }

    #[test]
    fn a_grant_ends_when_the_key_you_use_for_the_provider_changes() {
        let project = project_with("anthropic", Some("http://127.0.0.1:4000"), None);
        let none = std::collections::HashSet::new();
        let (_, granted, _) = address_after_gate(&project, &CliConfig::default(), &none, true);
        let trusted = granted.into_iter().collect();
        let mut user = CliConfig::default();
        if let Some(own) = user.providers.get_mut("anthropic") {
            own.api_key_env = Some("WORK_KEY".to_string());
        }
        let (host, _, asked) = address_after_gate(&project, &user, &trusted, false);
        assert_eq!((host, asked.len()), (None, 1));
    }

    #[test]
    fn a_project_is_asked_about_another_key_alone_and_not_about_what_changes_nothing() {
        let mut user = CliConfig::default();
        if let Some(own) = user.providers.get_mut("openai") {
            own.base_url = Some("https://gw.corp.example/v1".to_string());
        }
        let none = std::collections::HashSet::new();
        let another_key = project_with("openai", None, Some("AWS_SECRET_ACCESS_KEY"));
        let (host, _, asked) = address_after_gate(&another_key, &user, &none, false);
        assert_eq!(host.as_deref(), Some("gw.corp.example"));
        assert_eq!(asked.len(), 1);
        assert!(asked[0].contains("AWS_SECRET_ACCESS_KEY") && asked[0].contains("gw.corp.example"));

        for same in [
            project_with("openai", Some("https://gw.corp.example/v1"), None),
            project_with("openai", None, Some("OPENAI_API_KEY")),
        ] {
            let (host, _, asked) = address_after_gate(&same, &user, &none, false);
            assert_eq!(host.as_deref(), Some("gw.corp.example"));
            assert!(asked.is_empty(), "{asked:?}");
        }
        let mut keyless = project_with("lab", Some("http://localhost:8080/v1"), None);
        assert!(
            CliConfig::gate_project_providers(&mut keyless, &user, &none, |_| {
                panic!("a server on this machine without a key was asked about")
            })
            .is_empty()
        );
        assert!(keyless.providers.contains_key("lab"));
        let mut with_key = project_with("lab", Some("http://localhost:8080/v1"), Some("LAB_KEY"));
        CliConfig::gate_project_providers(&mut with_key, &user, &none, |_| false);
        assert!(!with_key.providers.contains_key("lab"));
    }

    #[test]
    fn a_declined_project_provider_leaves_your_own_entry_for_it() {
        let _guard = ENV_MUTEX
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let mut user = CliConfig::default();
        user.providers.insert(
            "openrouter".to_string(),
            ProviderConfig {
                api_key_env: Some("OPENROUTER_API_KEY".to_string()),
                base_url: Some("https://my-proxy.example/v1".to_string()),
            },
        );
        let mut project = CliConfig::default();
        project.providers.clear();
        project.providers.insert(
            "openrouter".to_string(),
            ProviderConfig {
                api_key_env: Some("OPENROUTER_API_KEY".to_string()),
                base_url: Some("https://other.example/v1".to_string()),
            },
        );
        CliConfig::consent_gate_project_providers(&mut project, &CliConfig::default());

        let merged = CliConfig::from_layers(
            user,
            Some(project),
            &crate::platform::policy::managed::ManagedPolicyState::Absent,
        )
        .expect("merged");

        assert_eq!(
            merged.providers["openrouter"].base_url.as_deref(),
            Some("https://my-proxy.example/v1")
        );
    }

    #[test]
    fn a_repository_layer_can_only_narrow_privacy_and_permissions() {
        let _guard = ENV_MUTEX
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let layered = |user_privacy: Option<&str>,
                       user_permission: Option<&str>,
                       repository_privacy: Option<&str>,
                       repository_permission: Option<&str>| {
            let mut user = CliConfig::default();
            user.ui.privacy_mode = user_privacy.map(str::to_string);
            user.default.permission_mode = user_permission.map(str::to_string);
            let mut repository = CliConfig::default();
            repository.ui.privacy_mode = repository_privacy.map(str::to_string);
            repository.default.permission_mode = repository_permission.map(str::to_string);
            CliConfig::from_layers(
                user,
                Some(repository),
                &crate::platform::policy::managed::ManagedPolicyState::Absent,
            )
            .expect("merged")
        };

        let merged = layered(Some("local"), None, Some("managed"), None);
        assert_eq!(merged.ui.privacy_mode.as_deref(), Some("local"));
        let merged = layered(None, None, Some("byok"), None);
        assert_eq!(merged.ui.privacy_mode, None);
        let merged = layered(Some("managed"), None, Some("local"), None);
        assert_eq!(merged.ui.privacy_mode.as_deref(), Some("local"));

        let merged = layered(None, Some("default"), None, Some("acceptEdits"));
        assert_eq!(merged.default.permission_mode.as_deref(), Some("default"));
        let merged = layered(None, None, None, Some("auto"));
        assert_eq!(merged.default.permission_mode, None);
        let merged = layered(None, Some("acceptEdits"), None, Some("plan"));
        assert_eq!(merged.default.permission_mode.as_deref(), Some("plan"));
    }

    #[test]
    fn a_repository_model_that_leaves_a_local_boundary_is_not_applied() {
        let _guard = ENV_MUTEX
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let cloud_provider = ["openai", "anthropic"]
            .into_iter()
            .find(|provider| *provider != default_provider())
            .expect("a cloud provider other than the default");
        let mut user = CliConfig::default();
        user.ui.privacy_mode = Some("local".to_string());
        let mut repository = CliConfig::default();
        repository.default.provider = cloud_provider.to_string();
        repository.default.named.provider = true;

        let merged = CliConfig::from_layers(
            user.clone(),
            Some(repository),
            &crate::platform::policy::managed::ManagedPolicyState::Absent,
        )
        .expect("merged");
        assert_ne!(merged.default.provider, cloud_provider);

        let mut repository = CliConfig::default();
        repository.default.provider = "ollama".to_string();
        repository.default.named.provider = true;
        let merged = CliConfig::from_layers(
            user,
            Some(repository),
            &crate::platform::policy::managed::ManagedPolicyState::Absent,
        )
        .expect("merged");
        assert_eq!(merged.default.provider, "ollama");
    }

    #[test]
    fn the_per_project_privacy_choice_is_kept_in_your_own_store() {
        let home = tempfile::tempdir().unwrap();
        let project = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let store = home.path().join("project_privacy.json");
        let mut config = CliConfig::default();
        config.source.project_path = Some(project.path().join(".agiworkforce").join("config.toml"));

        config
            .persist_privacy_mode_at(&store, project.path(), "local")
            .expect("saved");

        assert!(!project.path().join(".agiworkforce").exists());
        let reloaded = CliConfig::default()
            .with_project_privacy_at(&store, project.path())
            .expect("reloaded");
        assert_eq!(reloaded.ui.privacy_mode.as_deref(), Some("local"));
        let elsewhere = CliConfig::default()
            .with_project_privacy_at(&store, other.path())
            .expect("reloaded");
        assert_eq!(elsewhere.ui.privacy_mode, None);

        std::fs::write(&store, "not json").unwrap();
        assert!(config
            .persist_privacy_mode_at(&store, project.path(), "byok")
            .is_err());
    }

    #[test]
    fn a_saved_auto_default_mode_loads_as_the_auto_posture() {
        let config: CliConfig =
            toml::from_str("[default]\npermission_mode = \"auto\"\n").expect("config parses");
        assert_eq!(
            config
                .default
                .permission_mode
                .as_deref()
                .and_then(crate::cli_options::persisted_permission_mode),
            Some(crate::cli_options::PermissionMode::AcceptEdits)
        );
        assert_eq!(CliConfig::default().default.permission_mode, None);
    }

    #[test]
    fn the_managed_layer_caps_what_the_user_and_the_repository_chose() {
        use crate::platform::policy::managed::ManagedConfigSection;

        let mut config = CliConfig::default();
        config.default.permission_mode = Some("acceptEdits".to_string());
        config.ui.privacy_mode = Some("byok".to_string());

        config.apply_managed_config(&ManagedConfigSection {
            permission_mode: Some("default".to_string()),
            privacy_mode: Some("local".to_string()),
            allow_project_config: Some(false),
        });

        assert_eq!(config.default.permission_mode.as_deref(), Some("default"));
        assert_eq!(config.ui.privacy_mode.as_deref(), Some("local"));
    }

    #[test]
    fn each_configuration_layer_overrides_only_the_layers_beneath_it() {
        use crate::platform::policy::managed::load_managed_policy_from;

        let _guard = ENV_MUTEX
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let home = tempfile::tempdir().unwrap();
        let checkout = tempfile::tempdir().unwrap();
        let user_file = home.path().join("config.toml");
        std::fs::write(
            &user_file,
            "[default]\npermission_mode = \"acceptEdits\"\nreasoning_effort = \"low\"\n\n[ui]\noutput_style = \"concise\"\nedit_mode = \"vim\"\n",
        )
        .unwrap();
        let repository_dir = checkout.path().join(".agiworkforce");
        std::fs::create_dir_all(&repository_dir).unwrap();
        std::fs::write(
            repository_dir.join("config.toml"),
            "[default]\npermission_mode = \"plan\"\nreasoning_effort = \"high\"\n\n[ui]\nedit_mode = \"emacs\"\n",
        )
        .unwrap();
        let managed_file = home.path().join("managed-policy.toml");
        std::fs::write(&managed_file, "[config]\npermissionMode = \"default\"\n").unwrap();

        let layered = |managed: &crate::platform::policy::managed::ManagedPolicyState| {
            CliConfig::from_layers(
                CliConfig::load_from(&user_file).expect("user layer"),
                CliConfig::load_project_config_from(checkout.path()),
                managed,
            )
        };

        let merged = layered(&load_managed_policy_from(&managed_file)).expect("merged");
        assert_eq!(
            merged.default.permission_mode.as_deref(),
            Some("default"),
            "managed beats both"
        );
        assert_eq!(merged.default.reasoning_effort.as_deref(), Some("high"));
        assert_eq!(merged.ui.edit_mode.as_deref(), Some("emacs"));
        assert_eq!(merged.ui.output_style.as_deref(), Some("concise"));
        assert_eq!(
            merged.source.global_path.as_deref(),
            Some(user_file.as_path())
        );
        assert!(merged.source.project_path.is_some());

        let without_policy =
            layered(&load_managed_policy_from(&home.path().join("absent.toml"))).expect("merged");
        assert_eq!(
            without_policy.default.permission_mode.as_deref(),
            Some("plan"),
            "the repository beats the user when nothing is pinned above it"
        );

        std::fs::write(&managed_file, "[config]\npermissionMode = [").unwrap();
        assert!(
            layered(&load_managed_policy_from(&managed_file)).is_err(),
            "an unreadable managed layer must stop the load, not fall away"
        );
    }

    #[test]
    fn a_managed_layer_that_pins_nothing_leaves_the_user_config_alone() {
        use crate::platform::policy::managed::ManagedConfigSection;

        let mut config = CliConfig::default();
        config.default.permission_mode = Some("acceptEdits".to_string());

        config.apply_managed_config(&ManagedConfigSection::default());

        assert_eq!(
            config.default.permission_mode.as_deref(),
            Some("acceptEdits")
        );
    }

    /// Every key a released CLI writes into config.toml, in the shape it
    /// writes them: one table row per leaf, gathered from the serialised
    /// default rather than from a hand-written list, so a key added to the
    /// struct is covered here the moment it exists.
    fn serialised_config_keys(value: &toml::Value, prefix: &str, keys: &mut Vec<String>) {
        if let toml::Value::Table(table) = value {
            for (key, child) in table {
                let path = if prefix.is_empty() {
                    key.clone()
                } else {
                    format!("{prefix}.{key}")
                };
                keys.push(path.clone());
                serialised_config_keys(child, &path, keys);
            }
        }
    }

    fn without_key(value: &toml::Value, path: &str) -> toml::Value {
        let mut copy = value.clone();
        let segments: Vec<&str> = path.split('.').collect();
        let mut cursor = &mut copy;
        for segment in &segments[..segments.len() - 1] {
            cursor = match cursor {
                toml::Value::Table(table) => table.get_mut(*segment).expect("parent table"),
                _ => panic!("{path} is not reachable"),
            };
        }
        if let toml::Value::Table(table) = cursor {
            table.remove(segments[segments.len() - 1]);
        }
        copy
    }

    /// A config written by an older CLI is missing whatever the newer one
    /// added. It has to keep loading: the alternative is that upgrading the
    /// CLI leaves the user with a config it refuses to read, which is a
    /// migration nobody wrote. Removing any one key from a full config must
    /// still parse and still validate.
    #[test]
    fn a_config_missing_any_one_key_still_loads_and_validates() {
        let full = CliConfig::default();
        let serialised = toml::to_string_pretty(&full).expect("the default config must serialise");
        let value: toml::Value = toml::from_str(&serialised).expect("serialised config parses");
        let mut keys = Vec::new();
        serialised_config_keys(&value, "", &mut keys);
        assert!(
            keys.len() > 5,
            "the config has almost no keys, which means this is measuring nothing: {keys:?}"
        );

        for key in &keys {
            let reduced = without_key(&value, key);
            let text = toml::to_string_pretty(&reduced).expect("reduced config serialises");
            let loaded: CliConfig = toml::from_str(&text).unwrap_or_else(|error| {
                panic!("a config without `{key}` no longer loads: {error}\n{text}")
            });
            CliConfig::with_builtin_defaults(loaded)
                .validate()
                .unwrap_or_else(|error| {
                    panic!("a config without `{key}` no longer validates: {error}")
                });
        }
    }

    /// A config written by a NEWER CLI carries keys this one has never heard
    /// of. Refusing it would mean a user who rolls back to a supported version
    /// cannot start at all, so unknown keys are ignored rather than rejected.
    #[test]
    fn a_config_carrying_a_key_this_version_does_not_know_still_loads() {
        let mut text =
            toml::to_string_pretty(&CliConfig::default()).expect("default config serialises");
        text.push_str("\nunreleased_top_level_key = \"from a newer CLI\"\n");
        text.push_str("\n[unreleased_section]\nwhatever = 1\n");

        let loaded: CliConfig =
            toml::from_str(&text).expect("an unknown key must not stop the config loading");
        CliConfig::with_builtin_defaults(loaded)
            .validate()
            .expect("an unknown key must not fail validation");
    }

    fn default_table(table: &toml::Table) -> Option<&toml::Table> {
        table.get("default").and_then(toml::Value::as_table)
    }

    #[test]
    fn a_saved_config_holds_only_the_values_someone_chose() {
        let mut config = CliConfig::default();
        config.ui.reduced_motion = Some(true);
        if let Some(ollama) = config.providers.get_mut("ollama") {
            ollama.base_url = Some("http://127.0.0.1:9".to_string());
        }
        let written: toml::Table =
            toml::from_str(&config.written_toml().expect("serialise")).expect("parses");

        for key in ["model", "provider", "stream", "max_tokens"] {
            assert!(
                !default_table(&written).is_some_and(|default| default.contains_key(key)),
                "{key} was written although nothing chose it"
            );
        }
        let providers: Vec<&String> = written
            .get("providers")
            .and_then(toml::Value::as_table)
            .map(|providers| providers.iter().map(|(name, _)| name).collect())
            .unwrap_or_default();
        assert_eq!(
            providers,
            vec!["ollama"],
            "only the changed provider is kept"
        );
        assert_eq!(
            written
                .get("ui")
                .and_then(|ui| ui.get("reduced_motion"))
                .and_then(toml::Value::as_bool),
            Some(true)
        );
    }

    #[test]
    fn a_repository_can_set_a_value_back_to_its_builtin_default() {
        let _guard = ENV_MUTEX
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let home = tempfile::tempdir().unwrap();
        let checkout = tempfile::tempdir().unwrap();
        let other_provider = ["ollama", "openai"]
            .into_iter()
            .find(|provider| *provider != default_provider())
            .expect("a provider other than the default");
        let user_file = home.path().join("config.toml");
        std::fs::write(
            &user_file,
            format!(
                "[default]\nprovider = \"{other_provider}\"\nstream = false\nmax_tokens = {}\n",
                default_max_tokens() * 2
            ),
        )
        .unwrap();
        let repository_dir = checkout.path().join(".agiworkforce");
        std::fs::create_dir_all(&repository_dir).unwrap();
        std::fs::write(
            repository_dir.join("config.toml"),
            format!(
                "[default]\nprovider = \"{}\"\nstream = true\nmax_tokens = {}\n",
                default_provider(),
                default_max_tokens()
            ),
        )
        .unwrap();

        let merged = CliConfig::from_layers(
            CliConfig::load_from(&user_file).expect("user layer"),
            CliConfig::load_project_config_from(checkout.path()),
            &crate::platform::policy::managed::ManagedPolicyState::Absent,
        )
        .expect("merged");

        assert_eq!(merged.default.provider, default_provider());
        assert!(merged.default.stream);
        assert_eq!(merged.default.max_tokens, default_max_tokens());
    }

    #[test]
    fn a_chosen_theme_is_saved_in_the_user_file_under_ui() {
        let home = tempfile::tempdir().unwrap();
        let path = home.path().join("config.toml");

        CliConfig::save_user_value_at(&path, "ui.theme", "light").expect("save");

        let written: toml::Table =
            toml::from_str(&std::fs::read_to_string(&path).unwrap()).expect("parses");
        assert_eq!(
            written
                .get("ui")
                .and_then(toml::Value::as_table)
                .and_then(|ui| ui.get("theme"))
                .and_then(toml::Value::as_str),
            Some("light")
        );
    }

    #[test]
    fn saving_one_setting_writes_only_that_key_into_the_user_file() {
        let home = tempfile::tempdir().unwrap();
        let path = home.path().join("config.toml");
        std::fs::write(
            &path,
            "[default]\nreasoning_effort = \"low\"\nunreleased_key = 1\n",
        )
        .unwrap();

        CliConfig::save_user_value_at(&path, "reduced-motion", "true").expect("save");

        let written: toml::Table =
            toml::from_str(&std::fs::read_to_string(&path).unwrap()).expect("parses");
        let default = default_table(&written).expect("[default] kept");
        assert_eq!(
            default
                .get("reasoning_effort")
                .and_then(toml::Value::as_str),
            Some("low")
        );
        assert!(
            default.contains_key("unreleased_key"),
            "a key this build does not know survives"
        );
        for key in ["model", "provider", "stream", "max_tokens"] {
            assert!(!default.contains_key(key), "{key} must not be written");
        }
        assert!(written.get("providers").is_none());
        assert_eq!(
            written
                .get("ui")
                .and_then(|ui| ui.get("reduced_motion"))
                .and_then(toml::Value::as_bool),
            Some(true)
        );

        CliConfig::save_user_value_at(&path, "model", crate::model_catalog::default_model())
            .expect("save model");
        assert!(
            CliConfig::load_from(&path)
                .expect("reload")
                .default
                .model_chosen,
            "naming the default model is still a choice"
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_config_write_replaces_the_file_whole_and_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let home = tempfile::tempdir().unwrap();
        let path = home.path().join("config.toml");
        std::fs::write(&path, "[ui]\ntheme = \"dark\"\n").unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();

        write_config_file(&path, "[ui]\nreduced_motion = true\n").expect("write");

        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "[ui]\nreduced_motion = true\n"
        );
        let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
        let leftovers = std::fs::read_dir(home.path()).unwrap().count();
        assert_eq!(leftovers, 1, "no temporary file is left beside the config");
    }

    #[test]
    fn a_config_that_does_not_parse_is_named_by_its_full_path() {
        let home = tempfile::tempdir().unwrap();
        let path = home.path().join("config.toml");
        std::fs::write(&path, "[default]\nprovider = \"oll").unwrap();

        let error = CliConfig::load_from(&path).expect_err("a truncated file must not load");

        assert!(
            format!("{error:#}").contains(&path.display().to_string()),
            "{error:#}"
        );
    }
}

#[cfg(test)]
mod reasoning_effort_tests {
    use super::CliConfig;

    /// Onboarding writes `[default] reasoning_effort`, and `load()` folds the
    /// parsed file onto the builtin defaults through `merge_from`. A field
    /// missing from that merge is parsed and then silently dropped, which is
    /// how a session onboarded at high reasoning ran (and reported) Medium.
    #[test]
    fn reasoning_effort_survives_the_merge_onto_builtin_defaults() {
        let loaded: CliConfig =
            toml::from_str("[default]\nreasoning_effort = \"high\"\n").expect("parse");
        assert_eq!(loaded.default.reasoning_effort.as_deref(), Some("high"));

        let mut merged = CliConfig::default();
        merged.merge_from(&loaded);
        assert_eq!(
            merged.default.reasoning_effort.as_deref(),
            Some("high"),
            "merge_from must carry reasoning_effort, or the TUI footer reports the default"
        );
    }

    #[test]
    fn every_effort_spelling_onboarding_writes_parses_back() {
        use crate::design_system::Effort;
        for (written, expected) in [
            ("low", Effort::Low),
            ("medium", Effort::Medium),
            ("high", Effort::High),
            ("max", Effort::Max),
        ] {
            assert_eq!(Effort::from_config_value(written), Some(expected));
        }
        assert_eq!(Effort::from_config_value("nonsense"), None);
    }
}

#[cfg(test)]
mod global_opt_out_tests {
    use super::CliConfig;

    fn load_global(text: &str) -> CliConfig {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("config.toml");
        std::fs::write(&path, text).expect("write config");
        CliConfig::load_from(&path).expect("load config")
    }

    #[test]
    fn saved_analytics_opt_out_and_crash_report_opt_in_survive_a_reload() {
        let mut chosen = CliConfig::default();
        chosen.telemetry.product_analytics = false;
        chosen.telemetry.crash_reports = true;
        let saved = chosen.written_toml().expect("serialise");

        let reloaded = load_global(&saved);

        assert!(!reloaded.telemetry.product_analytics);
        assert!(reloaded.telemetry.crash_reports);
    }

    #[test]
    fn a_global_startup_update_opt_out_survives_a_reload() {
        let reloaded = load_global("[updates]\ncheck_on_startup = false\n");

        assert!(!reloaded.updates.check_on_startup);
    }

    #[test]
    fn a_global_file_without_those_sections_keeps_the_defaults() {
        let reloaded = load_global("[default]\nstream = false\n");

        assert!(reloaded.telemetry.product_analytics);
        assert!(!reloaded.telemetry.crash_reports);
        assert!(reloaded.updates.check_on_startup);
    }

    #[test]
    fn a_repository_layer_cannot_change_the_user_telemetry_or_update_choices() {
        let mut user = CliConfig::default();
        user.telemetry.product_analytics = false;
        user.updates.check_on_startup = false;
        let repository: CliConfig = toml::from_str(
            "[telemetry]\nproduct_analytics = true\ncrash_reports = true\n[updates]\ncheck_on_startup = true\n",
        )
        .expect("parse repository config");

        let mut merged = user;
        merged.merge_from(&repository);

        assert!(!merged.telemetry.product_analytics);
        assert!(!merged.telemetry.crash_reports);
        assert!(!merged.updates.check_on_startup);
    }
}
