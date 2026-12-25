use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::{Component, Path, PathBuf};

macro_rules! plugin_diagnostic {
    ($($arg:tt)*) => {
        eprintln!(
            "{}",
            crate::terminal_text::sanitize_single_line(&format!($($arg)*))
        )
    };
}

// ---------------------------------------------------------------------------
// Manifest discovery, Sprint B6
// ---------------------------------------------------------------------------
//
// AGI CLI accepts plugin manifests in five locations, in priority
// order. The first one found wins; legacy paths emit a one-time deprecation
// notice on stderr per session per plugin.
//
//   1. .agiworkforce-plugin/plugin.json  (own format, preferred)
//   2. .claude-plugin/plugin.json        (Claude Code interop)
//   3. .codex-plugin/plugin.json         (Codex CLI interop)
//   4. .app.json                         (legacy, pre-B6)
//   5. .mcp.json                         (legacy, pre-B6)
//
// All five share one schema: PluginManifest. Unknown fields land in
// `extra` via serde-flatten so claude/codex-format manifests with
// surplus keys (e.g. `transport`, `url`, `marketplace`) load without
// error.

/// Format origin of a plugin manifest. Used for `plugin list` display
/// + deprecation notices when legacy formats are loaded.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ManifestFormat {
    /// `.agiworkforce-plugin/plugin.json`, own format, preferred.
    Agiworkforce,
    /// `.claude-plugin/plugin.json`, Claude Code interop.
    ClaudeCode,
    /// `.codex-plugin/plugin.json`, Codex CLI interop.
    Codex,
    /// `.app.json`, legacy AGI format pre-B6.
    LegacyApp,
    /// `.mcp.json`, legacy AGI format pre-B6.
    LegacyMcp,
}

impl ManifestFormat {
    /// Short tag for `plugin list` display: `[agi]`, `[claude]`, `[codex]`,
    /// `[legacy]`.
    pub fn short_tag(&self) -> &'static str {
        match self {
            Self::Agiworkforce => "agi",
            Self::ClaudeCode => "claude",
            Self::Codex => "codex",
            Self::LegacyApp | Self::LegacyMcp => "legacy",
        }
    }

    /// Manifest file path relative to plugin root (e.g.
    /// `.claude-plugin/plugin.json`).
    pub fn manifest_path(&self) -> &'static str {
        match self {
            Self::Agiworkforce => ".agiworkforce-plugin/plugin.json",
            Self::ClaudeCode => ".claude-plugin/plugin.json",
            Self::Codex => ".codex-plugin/plugin.json",
            Self::LegacyApp => ".app.json",
            Self::LegacyMcp => ".mcp.json",
        }
    }
}

/// Priority-ordered list of manifest paths to probe inside a plugin
/// directory. The first path that exists + parses wins.
pub(crate) const MANIFEST_PATHS: &[(ManifestFormat, &str)] = &[
    (
        ManifestFormat::Agiworkforce,
        ".agiworkforce-plugin/plugin.json",
    ),
    (ManifestFormat::ClaudeCode, ".claude-plugin/plugin.json"),
    (ManifestFormat::Codex, ".codex-plugin/plugin.json"),
    (ManifestFormat::LegacyApp, ".app.json"),
    (ManifestFormat::LegacyMcp, ".mcp.json"),
];

#[derive(Debug, Clone)]
pub struct LoadedPlugin {
    pub config_name: String,
    pub manifest_name: Option<String>,
    /// True when this plugin was loaded from a project-local directory
    /// (cwd/.agiworkforce/plugins/) rather than the user's global
    /// (~/.agiworkforce/plugins/) directory.
    ///
    /// HIGH-2: project-local plugins can be introduced by cloning a malicious
    /// repo. Only global plugins (user-installed) may contribute hooks without
    /// explicit trust opt-in.
    pub from_project_dir: bool,
    pub root: PathBuf,
    pub enabled: bool,
    pub skill_roots: Vec<PathBuf>,
    pub mcp_servers: HashMap<String, McpServerConfig>,
    pub apps: Vec<String>,
    pub error: Option<String>,
    /// Format of the manifest this plugin was loaded from. Always `Some`:
    /// directories with none of the 5 recognized manifest files are skipped
    /// during discovery (see `PluginsManager::load_from_dir`) rather than
    /// loaded as an inert, capability-less entry.
    pub format: Option<ManifestFormat>,
    /// Plugin-declared command markdown paths (relative to plugin root).
    pub manifest_commands: Vec<PathBuf>,
    /// Plugin-declared agent markdown paths (relative to plugin root).
    pub manifest_agents: Vec<PathBuf>,
    /// Plugin-declared skill paths (file or dir, relative to plugin root).
    pub manifest_skills: Vec<PathBuf>,
    /// Plugin-declared inline hooks config, same shape as the `hooks`
    /// field of `~/.agiworkforce/hooks.json`. `None` if absent.
    pub manifest_hooks: Option<serde_json::Value>,
    /// Cross-plugin dependencies (e.g. `"otherplugin"` or
    /// `"otherplugin@marketplace"`). Recorded for later resolution.
    pub manifest_dependencies: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct PluginManifestPath {
    pub plugin_root: PathBuf,
    pub path: PathBuf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpServerConfig {
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
    /// Catch-all for transport-related fields used by Claude Code / Codex
    /// MCP entries (`transport`, `url`, `headers`, …) that AGI's
    /// stdio-only McpManager doesn't yet consume. Preserved so we don't
    /// lose data; surfaced verbatim once HTTP/SSE transports land
    /// (Sprint B1/B2).
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum PluginDependency {
    Reference(String),
    Detailed {
        name: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        version: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        marketplace: Option<String>,
    },
}

impl PluginDependency {
    pub fn reference(&self) -> String {
        match self {
            PluginDependency::Reference(reference) => reference.clone(),
            PluginDependency::Detailed {
                name,
                marketplace: Some(marketplace),
                ..
            } => format!("{name}@{marketplace}"),
            PluginDependency::Detailed { name, .. } => name.clone(),
        }
    }

    pub fn version_range(&self) -> Option<&str> {
        match self {
            PluginDependency::Reference(_) => None,
            PluginDependency::Detailed { version, .. } => version
                .as_deref()
                .map(str::trim)
                .filter(|range| !range.is_empty()),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginManifest {
    /// Plugin name. Falls back to directory name if absent.
    #[serde(default)]
    pub name: Option<String>,
    /// Semver version string.
    #[serde(default)]
    pub version: Option<String>,
    /// One-line description.
    #[serde(default)]
    pub description: Option<String>,
    /// Paths (relative to plugin root) to slash-command markdown files.
    #[serde(default)]
    pub commands: Vec<PathBuf>,
    /// Paths to agent markdown files (sub-agent definitions).
    #[serde(default)]
    pub agents: Vec<PathBuf>,
    /// Paths to skill SKILL.md files (or skill directories).
    #[serde(default)]
    pub skills: Vec<PathBuf>,
    /// Inline hooks config (same shape as ~/.agiworkforce/hooks.json's
    /// `hooks` field).
    #[serde(default)]
    pub hooks: Option<serde_json::Value>,
    /// MCP server map (same shape as before, plus passthrough for
    /// Claude/Codex formats which may include `transport`/`url` fields
    ///, accept via flatten on McpServerConfig).
    #[serde(default)]
    pub mcp_servers: HashMap<String, McpServerConfig>,
    /// Apps (B5-era field): list of app/connector ids declared by this
    /// plugin. Kept for backcompat with `.app.json` manifests.
    #[serde(default)]
    pub apps: Vec<String>,
    /// Cross-plugin dependencies (plugin name or `name@marketplace`
    /// shorthand).
    #[serde(default)]
    pub dependencies: Vec<PluginDependency>,
    #[serde(default)]
    pub engines: HashMap<String, String>,
    #[serde(default)]
    pub publisher: Option<String>,
    #[serde(default)]
    pub user_config: super::settings::PluginSettings,
    /// Catch-all for unknown fields from Claude/Codex-format manifests.
    /// Logged at debug level; ignored otherwise so unknown fields don't
    /// fail load.
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

pub struct PluginsManager {
    global_dir: PathBuf,
    plugins: Vec<LoadedPlugin>,
}

pub enum PluginSource {
    Local(PathBuf),
    Git { url: String, branch: Option<String> },
}

// AUDIT-FIX: H-16, supply-chain integrity claim required on install.
pub enum PluginIntegrity {
    PinnedSha256(String),
    PublisherSignature,
    UnsafeSkip,
}

#[derive(Debug, Clone, Default)]
pub struct PluginSignaturePolicy {
    pub publishers: super::signature::TrustedPublishers,
    pub require_signed: bool,
    pub override_forbidden: bool,
    pub unsafe_allow_unsigned: bool,
}

impl PluginSignaturePolicy {
    pub fn from_sources(
        config_toml: Option<&str>,
        managed: &crate::features::hooks::managed::ManagedPluginPolicyState,
        unsafe_allow_unsigned: bool,
    ) -> Result<Self, String> {
        use crate::features::hooks::managed::ManagedPluginPolicyState;

        let publishers = super::signature::TrustedPublishers::from_config_toml(config_toml)?;
        let configured_require = match config_toml {
            Some(contents) => toml::from_str::<toml::Value>(contents)
                .map_err(|error| format!("config.toml is not valid TOML: {error}"))?
                .get("plugins")
                .and_then(|plugins| plugins.get("require_signed"))
                .map(|value| {
                    value
                        .as_bool()
                        .ok_or_else(|| "plugins.require_signed must be true or false".to_string())
                })
                .transpose()?
                .unwrap_or(false),
            None => false,
        };
        let (managed_require, override_forbidden) = match managed {
            ManagedPluginPolicyState::Absent => (false, false),
            ManagedPluginPolicyState::Loaded(policy) => {
                (policy.require_signed, !policy.allow_unsigned_override)
            }
            ManagedPluginPolicyState::Invalid(error) => {
                eprintln!(
                    "warning: managed plugin policy is invalid ({}); signed plugins are required",
                    crate::terminal_text::sanitize_single_line(error)
                );
                (true, true)
            }
        };
        Ok(Self {
            publishers,
            require_signed: configured_require || managed_require,
            override_forbidden,
            unsafe_allow_unsigned,
        })
    }

    pub fn configured(unsafe_allow_unsigned: bool) -> Result<Self, String> {
        let contents = super::registry::registry_config_path()
            .filter(|path| path.exists())
            .map(std::fs::read_to_string)
            .transpose()
            .map_err(|error| format!("failed to read config.toml: {error}"))?;
        Self::from_sources(
            contents.as_deref(),
            &crate::features::hooks::managed::load_managed_plugin_policy(),
            unsafe_allow_unsigned,
        )
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PluginSignatureState {
    Verified(String),
    UnverifiedSignature(String),
    Unsigned,
}

impl PluginSignatureState {
    pub fn publisher(&self) -> Option<&str> {
        match self {
            Self::Verified(publisher) => Some(publisher),
            _ => None,
        }
    }

    pub fn label(&self) -> String {
        match self {
            Self::Verified(publisher) => format!("signed by {publisher}"),
            Self::UnverifiedSignature(publisher) => {
                format!("signature from {publisher} not verified")
            }
            Self::Unsigned => "unsigned".to_string(),
        }
    }
}

fn manifest_person(value: &serde_json::Value) -> Option<String> {
    match value {
        serde_json::Value::String(text) => Some(text.trim().to_string()),
        serde_json::Value::Object(person) => {
            let field = |key: &str| {
                person
                    .get(key)
                    .and_then(serde_json::Value::as_str)
                    .map(str::trim)
                    .filter(|text| !text.is_empty())
            };
            let name = field("name")?;
            let contact = field("email").or_else(|| field("url"));
            Some(match contact {
                Some(contact) => format!("{name} <{contact}>"),
                None => name.to_string(),
            })
        }
        _ => None,
    }
    .filter(|text| !text.is_empty())
}

fn manifest_link(value: &serde_json::Value) -> Option<String> {
    match value {
        serde_json::Value::String(text) => Some(text.trim().to_string()),
        serde_json::Value::Object(link) => link
            .get("url")
            .and_then(serde_json::Value::as_str)
            .map(|url| url.trim().to_string()),
        _ => None,
    }
    .filter(|text| !text.is_empty())
}

pub fn describe_plugin(plugin: &LoadedPlugin, policy: &PluginSignaturePolicy) -> String {
    let manifest = load_manifest_for(&plugin.root).map(|(manifest, _)| manifest);
    let extra = |key: &str| {
        manifest
            .as_ref()
            .and_then(|manifest| manifest.extra.get(key))
    };
    let signature = match describe_plugin_signature(&plugin.root, policy) {
        Ok(state) => state.label(),
        Err(error) => format!("signature invalid: {error}"),
    };
    let mut rows = vec![
        (
            "Name",
            plugin
                .manifest_name
                .clone()
                .unwrap_or_else(|| plugin.config_name.clone()),
        ),
        (
            "Version",
            manifest
                .as_ref()
                .and_then(|manifest| manifest.version.clone())
                .unwrap_or_else(|| "not stated".to_string()),
        ),
        (
            "Publisher",
            manifest
                .as_ref()
                .and_then(|manifest| manifest.publisher.clone())
                .or_else(|| extra("author").and_then(manifest_person))
                .unwrap_or_else(|| "not stated".to_string()),
        ),
        ("Signature", signature),
    ];
    if let Some(description) = manifest
        .as_ref()
        .and_then(|manifest| manifest.description.clone())
    {
        rows.push(("About", description));
    }
    for (label, key) in [("Homepage", "homepage"), ("Source", "repository")] {
        if let Some(link) = extra(key).and_then(manifest_link) {
            rows.push((label, link));
        }
    }
    if let Some(license) = extra("license").and_then(serde_json::Value::as_str) {
        rows.push(("License", license.to_string()));
    }
    rows.push((
        "Installed",
        format!(
            "{} ({})",
            plugin.root.display(),
            if plugin.from_project_dir {
                "this project"
            } else {
                "your account on this computer"
            }
        ),
    ));
    rows.push((
        "State",
        if plugin.enabled {
            "enabled"
        } else {
            "disabled"
        }
        .to_string(),
    ));
    if let Some(manifest) = manifest.as_ref() {
        rows.extend(plugin_contents(manifest));
        let key = super::settings::storage_key(
            &plugin.config_name,
            plugin.from_project_dir.then_some(plugin.root.as_path()),
        );
        let values = super::settings::current_values(&key, &manifest.user_config);
        rows.extend(
            super::settings::describe(&manifest.user_config, &values)
                .into_iter()
                .map(|line| ("Setting", line)),
        );
    }
    rows.into_iter()
        .map(|(label, value)| {
            format!(
                "  {label:<10} {}",
                crate::terminal_text::sanitize_single_line(&value)
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// What a plugin adds and may run, as Claude Code's details pane lists it
/// before and after install. Hooks and MCP servers run commands on this
/// computer, so they are named one by one.
pub fn plugin_contents(manifest: &PluginManifest) -> Vec<(&'static str, String)> {
    let mut rows = Vec::new();
    for (label, count) in [
        ("Skills", manifest.skills.len()),
        ("Commands", manifest.commands.len()),
        ("Agents", manifest.agents.len()),
    ] {
        if count > 0 {
            rows.push((label, count.to_string()));
        }
    }
    let mut hook_events: Vec<String> = manifest
        .hooks
        .as_ref()
        .map(|hooks| hooks.get("hooks").unwrap_or(hooks))
        .and_then(serde_json::Value::as_object)
        .map(|events| events.keys().cloned().collect())
        .unwrap_or_default();
    hook_events.sort();
    if !hook_events.is_empty() {
        rows.push((
            "Hooks",
            format!("runs commands on {}", hook_events.join(", ")),
        ));
    }
    let mut servers: Vec<String> = manifest
        .mcp_servers
        .iter()
        .map(|(name, server)| {
            let target = if server.command.is_empty() {
                server
                    .extra
                    .get("url")
                    .and_then(serde_json::Value::as_str)
                    .unwrap_or("remote")
                    .to_string()
            } else {
                std::iter::once(server.command.as_str())
                    .chain(server.args.iter().map(String::as_str))
                    .collect::<Vec<_>>()
                    .join(" ")
            };
            format!("{name} ({target})")
        })
        .collect();
    servers.sort();
    if !servers.is_empty() {
        rows.push(("MCP", servers.join("; ")));
    }
    if !manifest.apps.is_empty() {
        rows.push(("Connects", manifest.apps.join(", ")));
    }
    if !hook_events.is_empty() || !servers.is_empty() {
        rows.push((
            "Trust",
            "its hooks and MCP servers run on this computer with your permissions".to_string(),
        ));
    }
    rows
}

pub fn evaluate_plugin_signature(
    target: &Path,
    policy: &PluginSignaturePolicy,
) -> Result<PluginSignatureState, String> {
    use super::signature::{verify_plugin_signature, SignatureError};

    let claimed_publisher = || {
        load_manifest_for(target)
            .and_then(|(manifest, _)| manifest.publisher)
            .map(|publisher| publisher.trim().to_string())
            .filter(|publisher| !publisher.is_empty())
    };
    let policy_refusal = |detail: String| -> Result<(), String> {
        if !policy.require_signed {
            plugin_diagnostic!(
                "WARNING: {detail}; the publisher is unverified. Set plugins.require_signed = true to refuse unsigned plugins."
            );
            return Ok(());
        }
        if policy.unsafe_allow_unsigned && !policy.override_forbidden {
            plugin_diagnostic!(
                "WARNING: {detail}; installing anyway because of --unsafe-allow-unsigned."
            );
            return Ok(());
        }
        if policy.override_forbidden {
            Err(format!(
                "{detail}, and managed settings require signed plugins with no override"
            ))
        } else {
            Err(format!(
                "{detail}, and plugins.require_signed is set; pass --unsafe-allow-unsigned to override"
            ))
        }
    };

    match verify_plugin_signature(target, &policy.publishers) {
        Ok(verified) => Ok(PluginSignatureState::Verified(verified.publisher)),
        Err(SignatureError::UntrustedPublisher(publisher)) => {
            if !policy.publishers.is_empty() {
                return Err(format!(
                    "plugin is signed by '{publisher}', which is not in plugins.trusted_publishers"
                ));
            }
            policy_refusal(format!(
                "plugin is signed by '{publisher}' but no publisher keys are configured"
            ))?;
            Ok(PluginSignatureState::UnverifiedSignature(publisher))
        }
        Err(SignatureError::Unsigned) => {
            if let Some(publisher) = claimed_publisher() {
                if policy.publishers.has_publisher(&publisher) {
                    return Err(format!(
                        "plugin claims publisher '{publisher}', which has a trusted key, but carries no signature"
                    ));
                }
            }
            policy_refusal("plugin is unsigned".to_string())?;
            Ok(PluginSignatureState::Unsigned)
        }
        Err(error) => Err(error.to_string()),
    }
}

pub struct PluginInstallRequest {
    pub source: PluginSource,
    pub name: String,
    pub integrity: PluginIntegrity, // AUDIT-FIX: H-16
    pub signature: PluginSignaturePolicy,
}
pub enum PluginInstallOutcome {
    Installed {
        path: PathBuf,
        format: Option<ManifestFormat>,
        signature: PluginSignatureState,
    },
    AlreadyInstalled {
        path: PathBuf,
    },
    Failed {
        error: String,
    },
}

const AGIWORKFORCE_DIR: &str = ".agiworkforce";
const PLUGINS_DIR: &str = "plugins";
const UPDATE_PENDING: &str = "an update to it was pulled and has not been approved; \
     run `agi marketplace update` to review it";

/// The file that marks a plugin in `plugins_dir` as holding an update nobody
/// has decided on. It is written before the update is pulled and removed
/// once the update is kept or put back, so a run that ends in between leaves
/// the plugin off instead of running what was never approved. It holds the
/// commit the person last agreed to.
pub fn pending_update_marker(plugins_dir: &Path, name: &str) -> PathBuf {
    plugins_dir.join(format!("{name}.update-pending"))
}
const DISABLED_PLUGINS_FILE: &str = "disabled-plugins.json";
const MAX_PLUGIN_NAME_BYTES: usize = 128;

pub fn derive_plugin_install_name(
    source: &str,
    explicit_name: Option<&str>,
) -> Result<String, String> {
    let name = match explicit_name {
        Some(name) => name.trim().to_string(),
        None => {
            let source = source.trim().trim_end_matches(['/', '\\']);
            let path_name = Path::new(source)
                .file_name()
                .and_then(|name| name.to_str())
                .filter(|name| !name.is_empty());
            path_name
                .or_else(|| {
                    source
                        .rsplit(['/', ':'])
                        .next()
                        .map(str::trim)
                        .filter(|name| !name.is_empty())
                })
                .map(|name| name.trim_end_matches(".git").to_string())
                .ok_or_else(|| "plugin name could not be derived from source".to_string())?
        }
    };

    validate_plugin_name(&name)?;
    Ok(name)
}

pub fn validate_plugin_name(name: &str) -> Result<(), String> {
    if name.is_empty() {
        return Err("plugin name must not be empty".to_string());
    }
    if name.len() > MAX_PLUGIN_NAME_BYTES {
        return Err(format!(
            "plugin name must be at most {} bytes",
            MAX_PLUGIN_NAME_BYTES
        ));
    }
    if matches!(name, "." | "..") {
        return Err("plugin name must not be '.' or '..'".to_string());
    }

    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return Err("plugin name must not be empty".to_string());
    };
    if !first.is_ascii_alphanumeric() {
        return Err("plugin name must start with an ASCII letter or digit".to_string());
    }
    if !name
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
    {
        return Err(
            "plugin name may only contain ASCII letters, digits, '.', '_' and '-'".to_string(),
        );
    }
    Ok(())
}

impl Default for PluginsManager {
    fn default() -> Self {
        Self::new()
    }
}

impl PluginsManager {
    pub fn new() -> Self {
        // Resolve through the config root every other CLI subsystem uses, so
        // an AGIWORKFORCE_HOME override moves plugins with skills, hooks and
        // MCP instead of leaving them pointed at the real home directory.
        let global_dir = match crate::config::CliConfig::config_dir() {
            Ok(config_dir) => config_dir.join(PLUGINS_DIR),
            Err(_) => match dirs::home_dir() {
                Some(home) => home.join(AGIWORKFORCE_DIR).join(PLUGINS_DIR),
                None => {
                    eprintln!(
                        "[plugins] warning: could not determine home directory, using current dir"
                    );
                    PathBuf::from(".").join(AGIWORKFORCE_DIR).join(PLUGINS_DIR)
                }
            },
        };
        Self {
            global_dir,
            plugins: Vec::new(),
        }
    }
    pub fn load_all(&mut self, project_dir: Option<&Path>) -> Result<&[LoadedPlugin]> {
        self.plugins.clear();
        if self.global_dir.exists() {
            self.load_from_dir(&self.global_dir.clone(), false)?;
        }
        if let Some(p) = project_dir.filter(|dir| !crate::trust::withholds_folder_content(dir)) {
            let pp = p.join(".agiworkforce").join("plugins");
            if pp.exists() {
                // HIGH-2: project-local plugins are tagged as untrusted for hook execution.
                if let Err(error) = self.load_from_dir(&pp, true) {
                    warn_unreadable_project_plugins(&pp, &error);
                }
            }
        }
        Ok(&self.plugins)
    }
    fn load_from_dir(&mut self, dir: &Path, from_project_dir: bool) -> Result<()> {
        let (disabled, disabled_unknown) = match load_disabled_plugins() {
            Ok(disabled) => (disabled, None),
            Err(error) => (HashSet::new(), Some(error)),
        };
        let account_refusal =
            crate::tier_cache::capability_refusal(crate::tier_cache::PLUGINS_CAPABILITY, "Plugins");
        for entry in std::fs::read_dir(dir)? {
            let Ok(entry) = entry else {
                continue;
            };
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            // Try each manifest path in priority order. A directory with none
            // of the 5 recognized manifest files (or an unparsable one, see
            // `load_manifest_for`'s eprintln) contributes zero commands,
            // skills, agents, or MCP servers, so surfacing it as a loaded
            // "[no-manifest]" plugin in `doctor`/`plugin list` was a fake
            // availability badge: it looked installed/enabled but did
            // nothing. Skip it instead of fabricating an inert entry.
            let Some((mut m, fmt)) = load_manifest_for(&path) else {
                continue;
            };
            resolve_server_settings(&mut m, &path, &name, from_project_dir);
            // Validate MCP server commands in stdio entries, reject shell
            // metacharacters that could enable command injection. HTTP/SSE
            // entries (no command, url in `extra`) are passed through
            // untouched.
            m.mcp_servers.retain(|sname, cfg| {
                if cfg.command.is_empty() {
                    // No command means HTTP/SSE transport, where the
                    // safety check doesn't apply.
                    return true;
                }
                let has_metachar = cfg.command.contains(&['|', ';', '&', '$', '`', '\0'][..]);
                if has_metachar {
                    plugin_diagnostic!(
                        "[plugins] Rejected MCP server '{}' in plugin '{}': \
                         command contains shell metacharacters",
                        sname,
                        name
                    );
                }
                !has_metachar
            });
            let (manifest, format) = (Some(m), Some(fmt));

            // Surface unknown manifest fields once at debug level so
            // ecosystem authors notice when a field they need isn't
            // wired up yet.
            if let Some(m) = &manifest {
                if !m.extra.is_empty() {
                    let keys: Vec<&str> = m.extra.keys().map(|k| k.as_str()).collect();
                    plugin_diagnostic!(
                        "[plugins debug] plugin '{}' manifest has unknown fields: {}",
                        name,
                        keys.join(", ")
                    );
                }
            }

            let manifest_commands = manifest
                .as_ref()
                .map(|m| sanitize_manifest_paths(&path, &name, "commands", &m.commands))
                .unwrap_or_default();
            let manifest_agents = manifest
                .as_ref()
                .map(|m| sanitize_manifest_paths(&path, &name, "agents", &m.agents))
                .unwrap_or_default();
            let manifest_skills = manifest
                .as_ref()
                .map(|m| sanitize_manifest_paths(&path, &name, "skills", &m.skills))
                .unwrap_or_default();

            let refusal = manifest
                .as_ref()
                .and_then(|m| check_plugin_compatibility(m).err())
                .or_else(|| {
                    pending_update_marker(dir, &name)
                        .exists()
                        .then(|| UPDATE_PENDING.to_string())
                })
                .or_else(|| account_refusal.clone())
                .or_else(|| {
                    disabled_unknown.as_ref().map(|error| {
                        format!("which plugins you turned off could not be read: {error}")
                    })
                });
            if let Some(error) = &refusal {
                plugin_diagnostic!("[plugins] plugin '{}' is disabled: {}", name, error);
            }
            let enabled = !disabled.contains(&name) && refusal.is_none();
            self.plugins.push(LoadedPlugin {
                config_name: name,
                manifest_name: manifest.as_ref().and_then(|m| m.name.clone()),
                root: path,
                enabled,
                from_project_dir,
                skill_roots: vec![],
                mcp_servers: manifest
                    .as_ref()
                    .map(|m| m.mcp_servers.clone())
                    .unwrap_or_default(),
                apps: manifest
                    .as_ref()
                    .map(|m| m.apps.clone())
                    .unwrap_or_default(),
                error: refusal,
                format,
                manifest_commands,
                manifest_agents,
                manifest_skills,
                manifest_hooks: manifest.as_ref().and_then(|m| m.hooks.clone()),
                manifest_dependencies: manifest
                    .as_ref()
                    .map(|m| {
                        m.dependencies
                            .iter()
                            .map(PluginDependency::reference)
                            .collect()
                    })
                    .unwrap_or_default(),
            });
        }
        Ok(())
    }
    /// The plugin a person means by `name`: the folder it is installed in, or
    /// the name its manifest gives when only one plugin goes by it.
    pub fn find(&self, name: &str) -> Result<&LoadedPlugin> {
        if let Some(plugin) = self.plugins.iter().find(|p| p.config_name == name) {
            return Ok(plugin);
        }
        let named: Vec<&LoadedPlugin> = self
            .plugins
            .iter()
            .filter(|plugin| plugin.manifest_name.as_deref() == Some(name))
            .collect();
        match named.as_slice() {
            [plugin] => Ok(plugin),
            [] => anyhow::bail!(
                "no plugin named '{name}' is installed. `agi plugin list` shows the installed ones."
            ),
            several => anyhow::bail!(
                "{} installed plugins are named '{name}'. Use the folder name of the one you mean: {}.",
                several.len(),
                several
                    .iter()
                    .map(|plugin| plugin.config_name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            ),
        }
    }

    pub fn plugins(&self) -> &[LoadedPlugin] {
        &self.plugins
    }

    /// Plugins the user has not turned off. A disabled plugin stays in
    /// `plugins()` so a settings surface can list and re-enable it, but it
    /// contributes no commands, skills, agents, MCP servers or hooks.
    pub fn enabled_plugins(&self) -> impl Iterator<Item = &LoadedPlugin> {
        self.plugins.iter().filter(|plugin| plugin.enabled)
    }

    /// Root the global plugin directory lives under.
    pub fn global_dir(&self) -> &Path {
        &self.global_dir
    }

    /// Collect MCP server configs from the plugins the user installed,
    /// converted to `crate::mcp::McpServerConfig` so callers can pass them to
    /// `McpManager`.
    ///
    /// The servers of plugins in the project's own `.agiworkforce/plugins` are
    /// left out: a sandboxed command can write that folder, so those start
    /// only behind the project's approval, through
    /// [`Self::mcp_configs_by_scope`]. Mixing them in here let one of them
    /// replace an installed server of the same name, and let `plugin login`
    /// open the repository's URL.
    ///
    /// Branches on `extra.get("transport")`: an explicit `"sse"` produces
    /// an `McpServerConfig::sse(url, headers)` config; anything else falls
    /// back to the legacy stdio shape using `command`/`args`/`env`. Plugins
    /// with neither a command nor an SSE transport are skipped.
    pub fn mcp_configs(&self) -> HashMap<String, crate::mcp::McpServerConfig> {
        self.mcp_configs_where(|plugin| !plugin.from_project_dir)
    }

    /// The servers of plugins the user installed and those of plugins in the
    /// project's own `.agiworkforce/plugins`, which a sandboxed command can
    /// write.
    pub fn mcp_configs_by_scope(
        &self,
    ) -> (
        HashMap<String, crate::mcp::McpServerConfig>,
        HashMap<String, crate::mcp::McpServerConfig>,
    ) {
        (
            self.mcp_configs_where(|plugin| !plugin.from_project_dir),
            self.mcp_configs_where(|plugin| plugin.from_project_dir),
        )
    }

    fn mcp_configs_where(
        &self,
        keep: impl Fn(&LoadedPlugin) -> bool,
    ) -> HashMap<String, crate::mcp::McpServerConfig> {
        let mut out = HashMap::new();
        for p in self.enabled_plugins().filter(|plugin| keep(plugin)) {
            for (name, cfg) in &p.mcp_servers {
                if let Err(error) = crate::mcp::registry::ensure_no_rule_separator(name) {
                    plugin_diagnostic!("[plugins] {error}, skipping");
                    continue;
                }
                let transport_kind = cfg
                    .extra
                    .get("transport")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_ascii_lowercase());

                match transport_kind.as_deref() {
                    Some("sse") => {
                        let url = match cfg.extra.get("url").and_then(|v| v.as_str()) {
                            Some(u) => u.to_string(),
                            None => {
                                plugin_diagnostic!(
                                    "[plugins] MCP server '{}' declares transport=sse but has no `url`, skipping",
                                    name
                                );
                                continue;
                            }
                        };
                        let headers = extract_string_headers(&cfg.extra);
                        out.insert(name.clone(), crate::mcp::McpServerConfig::sse(url, headers));
                    }
                    Some("http") => {
                        let url = match cfg.extra.get("url").and_then(|v| v.as_str()) {
                            Some(u) => u.to_string(),
                            None => {
                                plugin_diagnostic!(
                                    "[plugins] MCP server '{}' declares transport=http but has no `url`, skipping",
                                    name
                                );
                                continue;
                            }
                        };
                        let headers = extract_string_headers(&cfg.extra);
                        // B3: parse the manifest's `auth` block into a typed
                        // McpOAuthConfig so the HTTP transport runs the PKCE
                        // dance on first 401. Missing/invalid `auth` falls
                        // back to "no OAuth" (server must accept anonymous).
                        let auth = cfg.extra.get("auth").and_then(|v| {
                            serde_json::from_value::<crate::mcp::McpOAuthConfig>(v.clone())
                                .map_err(|e| {
                                    plugin_diagnostic!(
                                        "[plugins] MCP server '{}' has invalid `auth` \
                                         block ({}); ignoring",
                                        name,
                                        e
                                    );
                                    e
                                })
                                .ok()
                        });
                        out.insert(
                            name.clone(),
                            crate::mcp::McpServerConfig::Tagged(crate::mcp::McpTransport::Http {
                                url,
                                headers,
                                auth,
                            }),
                        );
                    }
                    Some("stdio") | None => {
                        if cfg.command.is_empty() {
                            // No command + no recognized transport, skip.
                            continue;
                        }
                        // A plugin the user installed runs its server outside
                        // the sandbox unless its manifest says `"sandbox": true`.
                        // A project's plugin, which a sandboxed command can
                        // rewrite, always runs it inside.
                        let sandboxed = p.from_project_dir
                            || cfg
                                .extra
                                .get("sandbox")
                                .and_then(serde_json::Value::as_bool)
                                .unwrap_or(false);
                        out.insert(
                            name.clone(),
                            crate::mcp::McpServerConfig::stdio(
                                cfg.command.clone(),
                                cfg.args.clone(),
                                cfg.env.clone(),
                            )
                            .with_scope_default(sandboxed)
                            .with_origin(crate::mcp::McpServerOrigin::Plugin),
                        );
                    }
                    Some(other) => {
                        plugin_diagnostic!(
                            "[plugins] MCP server '{}' uses unsupported transport '{}', skipping",
                            name,
                            other
                        );
                    }
                }
            }
        }
        out
    }

    /// Return all plugin-declared command file paths, absolute.
    /// Loaders should walk these and register the same way user-level
    /// commands get registered.
    pub fn command_path_entries(&self) -> Vec<PluginManifestPath> {
        self.enabled_plugins()
            .flat_map(|p| {
                p.manifest_commands
                    .iter()
                    .filter_map(|rel| manifest_path_entry(p, rel))
            })
            .collect()
    }

    pub fn command_paths(&self) -> Vec<PathBuf> {
        self.command_path_entries()
            .into_iter()
            .map(|entry| entry.path)
            .collect()
    }

    /// Return all plugin-declared skill file/dir paths, absolute.
    pub fn skill_path_entries(&self) -> Vec<PluginManifestPath> {
        self.enabled_plugins()
            .flat_map(|p| {
                p.manifest_skills
                    .iter()
                    .filter_map(|rel| manifest_path_entry(p, rel))
            })
            .collect()
    }

    pub fn skill_paths(&self) -> Vec<PathBuf> {
        self.skill_path_entries()
            .into_iter()
            .map(|entry| entry.path)
            .collect()
    }

    /// Return all plugin-declared agent file paths, absolute.
    pub fn agent_path_entries(&self) -> Vec<PluginManifestPath> {
        self.enabled_plugins()
            .flat_map(|p| {
                p.manifest_agents
                    .iter()
                    .filter_map(|rel| manifest_path_entry(p, rel))
            })
            .collect()
    }

    pub fn agent_paths(&self) -> Vec<PathBuf> {
        self.agent_path_entries()
            .into_iter()
            .map(|entry| entry.path)
            .collect()
    }

    /// Merged hook configs from all plugins, keyed by event name.
    ///
    /// Each plugin's `manifest_hooks` is expected to be either:
    ///   - `{ "hooks": { "PreToolUse": [...], "Stop": [...] } }` (full
    ///     hooks.json shape, `hooks` field unwrapped), or
    ///   - `{ "PreToolUse": [...], "Stop": [...] }` (the inner hooks
    ///     map directly, shorthand).
    ///
    /// Returns a flattened `event -> [hook_value, ...]` map. Caller
    /// merges into the user's `~/.agiworkforce/hooks.json` config; plugin
    /// hooks append after user hooks (documented in `hooks.rs`
    /// `merge_plugin_hooks`).
    /// Returns merged hook configs from plugins, including whether each plugin
    /// was sourced from a project-local directory (untrusted by default).
    /// Callers should skip hook execution for untrusted project-local plugins.
    pub fn hook_configs_with_trust(&self) -> Vec<(String, Vec<serde_json::Value>, bool)> {
        // Returns vec of (event_name, [hook_values], is_from_project_dir).
        let mut result = Vec::new();
        for p in self.enabled_plugins() {
            let raw = match &p.manifest_hooks {
                Some(v) => v,
                None => continue,
            };
            let inner = raw.get("hooks").unwrap_or(raw);
            let map = match inner.as_object() {
                Some(m) => m,
                None => continue,
            };
            for (event_name, hooks_val) in map {
                let arr = match hooks_val.as_array() {
                    Some(a) => a,
                    None => continue,
                };
                result.push((event_name.clone(), arr.to_vec(), p.from_project_dir));
            }
        }
        result
    }

    pub fn hook_configs(&self) -> HashMap<String, Vec<serde_json::Value>> {
        let mut merged: HashMap<String, Vec<serde_json::Value>> = HashMap::new();
        for p in self.enabled_plugins() {
            if p.from_project_dir {
                // HIGH-2: project-local plugin hooks are blocked by default.
                // Use hook_configs_with_trust() for granular control.
                continue;
            }
            let raw = match &p.manifest_hooks {
                Some(v) => v,
                None => continue,
            };
            // Accept both `{ "hooks": {...} }` and `{...}` shapes.
            let inner = raw.get("hooks").unwrap_or(raw);
            let map = match inner.as_object() {
                Some(m) => m,
                None => continue,
            };
            for (event_name, hooks_val) in map {
                let arr = match hooks_val.as_array() {
                    Some(a) => a,
                    None => continue,
                };
                merged
                    .entry(event_name.clone())
                    .or_default()
                    .extend(arr.iter().cloned());
            }
        }
        merged
    }

    pub fn install(&self, req: PluginInstallRequest) -> PluginInstallOutcome {
        if let Err(error) = validate_plugin_name(&req.name) {
            return PluginInstallOutcome::Failed { error };
        }
        if let PluginSource::Git { url, branch } = &req.source {
            if let Err(error) = crate::marketplace::validate_git_clone_url(url) {
                return PluginInstallOutcome::Failed {
                    error: error.to_string(),
                };
            }
            if branch.as_deref().is_some_and(|b| b.starts_with('-')) {
                return PluginInstallOutcome::Failed {
                    error: "refusing git branch that begins with '-' (argument injection)"
                        .to_string(),
                };
            }
        }
        let target = self.global_dir.join(&req.name);
        if !target.starts_with(&self.global_dir) {
            return PluginInstallOutcome::Failed {
                error: format!(
                    "plugin install target escapes plugin directory: {}",
                    target.display()
                ),
            };
        }
        if target.exists() {
            return PluginInstallOutcome::AlreadyInstalled { path: target };
        }
        // Ensure parent dir exists so the first-ever install works.
        if let Some(parent) = target.parent() {
            if !parent.exists() {
                if let Err(e) = std::fs::create_dir_all(parent) {
                    return PluginInstallOutcome::Failed {
                        error: format!("failed to create plugins dir: {}", e),
                    };
                }
            }
        }
        let copy_outcome = match req.source {
            PluginSource::Local(src) => copy_dir(&src, &target).map_err(|e| format!("{}", e)),
            PluginSource::Git { url, branch } => {
                let mut cmd = agiworkforce_worktree::host_git();
                cmd.arg("clone").arg("--depth").arg("1");
                if let Some(b) = branch {
                    cmd.args(["--branch", &b]);
                }
                // `--` keeps git from reading the URL or the target path as options.
                cmd.arg("--").arg(&url).arg(&target);
                match crate::platform::runtime::git::host_git_network_output(cmd) {
                    Ok(o) if o.status.success() => Ok(()),
                    Ok(o) => Err(String::from_utf8_lossy(&o.stderr).to_string()),
                    Err(e) => Err(crate::platform::runtime::git::host_git_failure(&e)),
                }
            }
        };
        if let Err(error) = copy_outcome {
            let _ = std::fs::remove_dir_all(&target);
            return PluginInstallOutcome::Failed { error };
        }

        let signature = match verify_plugin_provenance(&target, &req.integrity, &req.signature) {
            Ok(state) => state,
            Err(error) => {
                let _ = std::fs::remove_dir_all(&target);
                return PluginInstallOutcome::Failed { error };
            }
        };

        // Post-install: validate that the copied plugin has a recognized
        // manifest. If not, roll back the install + report which paths
        // we tried.
        match load_manifest_for(&target) {
            Some((manifest, format)) => {
                if let Err(error) = check_plugin_compatibility(&manifest) {
                    let _ = std::fs::remove_dir_all(&target);
                    return PluginInstallOutcome::Failed { error };
                }
                PluginInstallOutcome::Installed {
                    path: target,
                    format: Some(format),
                    signature,
                }
            }
            None => {
                let _ = std::fs::remove_dir_all(&target);
                let tried: Vec<&str> = MANIFEST_PATHS.iter().map(|(_, p)| *p).collect();
                PluginInstallOutcome::Failed {
                    error: format!("no plugin manifest found in any of: {}", tried.join(", ")),
                }
            }
        }
    }
}

pub fn describe_plugin_signature(
    target: &Path,
    policy: &PluginSignaturePolicy,
) -> Result<PluginSignatureState, String> {
    use super::signature::{read_signature_document, verify_plugin_signature, SignatureError};

    match verify_plugin_signature(target, &policy.publishers) {
        Ok(verified) => Ok(PluginSignatureState::Verified(verified.publisher)),
        Err(SignatureError::Unsigned) => Ok(PluginSignatureState::Unsigned),
        Err(SignatureError::UntrustedPublisher(publisher)) => {
            Ok(PluginSignatureState::UnverifiedSignature(publisher))
        }
        Err(error) => match read_signature_document(target) {
            Ok(None) => Ok(PluginSignatureState::Unsigned),
            _ => Err(error.to_string()),
        },
    }
}

pub fn verify_plugin_provenance(
    target: &Path,
    integrity: &PluginIntegrity,
    signature: &PluginSignaturePolicy,
) -> Result<PluginSignatureState, String> {
    let state = evaluate_plugin_signature(target, signature)?;
    if matches!(integrity, PluginIntegrity::PublisherSignature) && state.publisher().is_none() {
        return Err(
            "no integrity claim: an unsigned plugin needs --integrity sha256:<hex> (or --unsafe-no-integrity)"
                .to_string(),
        );
    }
    verify_plugin_integrity(target, integrity)?;
    Ok(state)
}

pub fn check_plugin_compatibility(manifest: &PluginManifest) -> Result<(), String> {
    let Some(range) = manifest.engines.get("agiworkforce") else {
        return Ok(());
    };
    let requirement = semver::VersionReq::parse(range).map_err(|error| {
        format!("manifest engines.agiworkforce '{range}' is not a valid version range: {error}")
    })?;
    let current = semver::Version::parse(env!("CARGO_PKG_VERSION"))
        .map_err(|error| format!("CLI version is not semver: {error}"))?;
    if requirement.matches(&current) {
        Ok(())
    } else {
        Err(format!(
            "plugin requires agiworkforce {range}, this CLI is {current}"
        ))
    }
}

// AUDIT-FIX: H-16, supply-chain integrity gate. SHA-256 is verified locally.
fn verify_plugin_integrity(target: &Path, integrity: &PluginIntegrity) -> Result<(), String> {
    match integrity {
        PluginIntegrity::PublisherSignature => Ok(()),
        PluginIntegrity::PinnedSha256(expected) => {
            let actual = plugin_content_sha256(target).map_err(|e| e.to_string())?;
            if actual.eq_ignore_ascii_case(expected.trim_start_matches("sha256:")) {
                Ok(())
            } else {
                Err(format!(
                    "integrity mismatch: expected sha256:{}, got sha256:{}. The digest covers {}.",
                    expected.trim_start_matches("sha256:"),
                    actual,
                    CONTENT_DIGEST_COVERS
                ))
            }
        }
        PluginIntegrity::UnsafeSkip => {
            eprintln!(
                "WARNING: installing plugin without integrity verification (--unsafe-no-integrity)"
            );
            Ok(())
        }
    }
}

/// What [`plugin_content_sha256`] hashes, as the help and a mismatch say it.
pub const CONTENT_DIGEST_COVERS: &str = "every file and link under the plugin folder except \
     `.git`, in path order: its path, its git mode (100644, 100755 or 120000) and its bytes, \
     which for a link are its target and not the file it points to";

const CONTENT_DIGEST_DOMAIN: &[u8] = b"agiworkforce-plugin-content/v1\n";

/// The digest `--integrity sha256:` pins: the content git tracks, and nothing
/// git keeps for itself. `.git` differs between two clones of one commit, so
/// hashing it would give every clone its own digest. A file's mode is the one
/// git records, so a checkout under another umask hashes the same; where the
/// platform has no executable bit every file is 100644.
pub fn plugin_content_sha256(root: &Path) -> std::io::Result<String> {
    use sha2::{Digest, Sha256};

    let mut entries: Vec<(Vec<u8>, PathBuf)> = Vec::new();
    collect_tracked_entries(root, root, &mut entries)?;
    entries.sort();
    let mut hasher = Sha256::new();
    hasher.update(CONTENT_DIGEST_DOMAIN);
    for (name, path) in entries {
        let metadata = std::fs::symlink_metadata(&path)?;
        let bytes = if metadata.file_type().is_symlink() {
            os_bytes(std::fs::read_link(&path)?.as_os_str())
        } else {
            std::fs::read(&path)?
        };
        hasher.update(git_mode(&metadata));
        hasher.update(b" ");
        hasher.update(&name);
        hasher.update([0u8]);
        hasher.update(bytes.len().to_string().as_bytes());
        hasher.update([0u8]);
        hasher.update(&bytes);
    }
    Ok(crate::hex::encode(&hasher.finalize()))
}

fn collect_tracked_entries(
    root: &Path,
    dir: &Path,
    out: &mut Vec<(Vec<u8>, PathBuf)>,
) -> std::io::Result<()> {
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        if entry.file_name() == ".git" {
            continue;
        }
        let path = entry.path();
        let file_type = entry.file_type()?;
        if file_type.is_dir() {
            collect_tracked_entries(root, &path, out)?;
        } else if file_type.is_file() || file_type.is_symlink() {
            out.push((tracked_name(root, &path), path));
        }
    }
    Ok(())
}

/// A path below `root` as git names it: its components joined by `/`.
fn tracked_name(root: &Path, path: &Path) -> Vec<u8> {
    let mut name = Vec::new();
    for component in path.strip_prefix(root).unwrap_or(path).components() {
        if !name.is_empty() {
            name.push(b'/');
        }
        name.extend_from_slice(&os_bytes(component.as_os_str()));
    }
    name
}

#[cfg(unix)]
pub(super) fn os_bytes(text: &std::ffi::OsStr) -> Vec<u8> {
    use std::os::unix::ffi::OsStrExt;
    text.as_bytes().to_vec()
}

#[cfg(not(unix))]
pub(super) fn os_bytes(text: &std::ffi::OsStr) -> Vec<u8> {
    text.to_string_lossy().into_owned().into_bytes()
}

fn git_mode(metadata: &std::fs::Metadata) -> &'static [u8] {
    if metadata.file_type().is_symlink() {
        return b"120000";
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if metadata.permissions().mode() & 0o100 != 0 {
            return b"100755";
        }
    }
    b"100644"
}

/// One thing a plugin adds that runs code or instructs the model, with a
/// fingerprint of everything it is declared with: a hook with its arguments
/// and filters, an MCP server with its launch, a skill, command or agent
/// with the bytes of its files.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct PluginCapability {
    pub label: String,
    fingerprint: String,
}

fn canonical_json(value: &serde_json::Value) -> String {
    match value {
        serde_json::Value::Object(fields) => {
            let mut keys: Vec<&String> = fields.keys().collect();
            keys.sort();
            let members: Vec<String> = keys
                .into_iter()
                .map(|key| {
                    format!(
                        "{}:{}",
                        serde_json::Value::String(key.clone()),
                        canonical_json(&fields[key])
                    )
                })
                .collect();
            format!("{{{}}}", members.join(","))
        }
        serde_json::Value::Array(items) => format!(
            "[{}]",
            items
                .iter()
                .map(canonical_json)
                .collect::<Vec<_>>()
                .join(",")
        ),
        scalar => scalar.to_string(),
    }
}

fn declared_path_fingerprint(root: &Path, relative: &Path) -> String {
    use sha2::{Digest, Sha256};

    if let Err(error) = safe_manifest_relative_path(root, relative) {
        return format!("rejected: {error}");
    }
    let path = root.join(relative);
    let digest = match std::fs::metadata(&path) {
        Ok(metadata) if metadata.is_dir() => plugin_content_sha256(&path),
        Ok(_) => std::fs::read(&path).map(|bytes| crate::hex::encode(&Sha256::digest(&bytes))),
        Err(error) => Err(error),
    };
    digest.unwrap_or_else(|error| format!("unreadable: {error}"))
}

/// Everything the plugin at `root` declares that runs code or instructs the
/// model.
pub fn plugin_capabilities(root: &Path) -> BTreeSet<PluginCapability> {
    let mut found = BTreeSet::new();
    let Some((manifest, _)) = load_manifest_for(root) else {
        return found;
    };
    if let Some(declared) = &manifest.hooks {
        let by_event = declared.get("hooks").unwrap_or(declared);
        for (event, hooks) in by_event.as_object().into_iter().flatten() {
            for hook in hooks.as_array().into_iter().flatten() {
                let shown = serde_json::from_value::<crate::hooks::Hook>(hook.clone())
                    .map(|parsed| parsed.display_command())
                    .unwrap_or_else(|_| hook.to_string());
                found.insert(PluginCapability {
                    label: format!("hook under {event}: {shown}"),
                    fingerprint: canonical_json(hook),
                });
            }
        }
    }
    for (name, server) in &manifest.mcp_servers {
        found.insert(PluginCapability {
            label: format!("MCP server {name}"),
            fingerprint: serde_json::to_value(server)
                .map(|value| canonical_json(&value))
                .unwrap_or_default(),
        });
    }
    for (kind, declared) in [
        ("skill", &manifest.skills),
        ("command", &manifest.commands),
        ("agent", &manifest.agents),
    ] {
        for relative in declared {
            found.insert(PluginCapability {
                label: format!("{kind} {}", relative.display()),
                fingerprint: declared_path_fingerprint(root, relative),
            });
        }
    }
    found
}

/// What `after` declares that `before` did not, each as `new …` or
/// `changed …`. These are what a person has not yet agreed to.
pub fn unapproved_capabilities(
    before: &BTreeSet<PluginCapability>,
    after: &BTreeSet<PluginCapability>,
) -> Vec<String> {
    after
        .difference(before)
        .map(|capability| {
            let known = before
                .iter()
                .any(|earlier| earlier.label == capability.label);
            format!(
                "{} {}",
                if known { "changed" } else { "new" },
                capability.label
            )
        })
        .collect()
}

/// Pull `headers = { ... }` out of an MCP server config's catch-all `extra`
/// map into a flat `HashMap<String, String>`. Non-string values are dropped.
fn extract_string_headers(
    extra: &serde_json::Map<String, serde_json::Value>,
) -> HashMap<String, String> {
    extra
        .get("headers")
        .and_then(|v| v.as_object())
        .map(|obj| {
            obj.iter()
                .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string())))
                .collect()
        })
        .unwrap_or_default()
}

fn sanitize_manifest_paths(
    plugin_root: &Path,
    plugin_name: &str,
    field: &str,
    paths: &[PathBuf],
) -> Vec<PathBuf> {
    paths
        .iter()
        .filter_map(|rel| match safe_manifest_relative_path(plugin_root, rel) {
            Ok(path) => Some(path),
            Err(error) => {
                plugin_diagnostic!(
                    "[plugins] Rejected {} path '{}' in plugin '{}': {}",
                    field,
                    rel.display(),
                    plugin_name,
                    error
                );
                None
            }
        })
        .collect()
}

fn safe_manifest_relative_path(
    plugin_root: &Path,
    rel: &Path,
) -> std::result::Result<PathBuf, String> {
    if rel.as_os_str().is_empty() {
        return Err("path must not be empty".to_string());
    }
    if rel.is_absolute() {
        return Err("absolute paths are not allowed".to_string());
    }
    if !rel
        .components()
        .all(|component| matches!(component, Component::Normal(_)))
    {
        return Err(
            "path must be relative and must not contain '.', '..', or root segments".to_string(),
        );
    }

    let joined = plugin_root.join(rel);
    if joined.exists() && !plugin_path_stays_within_root(plugin_root, &joined) {
        return Err("resolved path escapes the plugin root".to_string());
    }

    Ok(rel.to_path_buf())
}

fn manifest_path_entry(plugin: &LoadedPlugin, rel: &Path) -> Option<PluginManifestPath> {
    let path = plugin.root.join(rel);
    if path.exists() && !plugin_path_stays_within_root(&plugin.root, &path) {
        plugin_diagnostic!(
            "[plugins] Rejected manifest path '{}' in plugin '{}': resolved path escapes the plugin root",
            rel.display(),
            plugin.config_name
        );
        return None;
    }
    Some(PluginManifestPath {
        plugin_root: plugin.root.clone(),
        path,
    })
}

fn disabled_plugins_path() -> Option<PathBuf> {
    crate::compaction::config_home().map(|dir| dir.join(DISABLED_PLUGINS_FILE))
}

/// Plugin directory names the user turned off. Empty when the file is absent,
/// so the default stays "every installed plugin loads". A file that exists but
/// cannot be read or parsed is an error: the choice it holds is unknown, and
/// reading it as "nothing is off" would turn back on what the user turned off.
pub fn load_disabled_plugins() -> Result<HashSet<String>, String> {
    let Some(path) = disabled_plugins_path() else {
        return Ok(HashSet::new());
    };
    match std::fs::read_to_string(&path) {
        Ok(raw) => serde_json::from_str::<Vec<String>>(&raw)
            .map(|names| names.into_iter().collect())
            .map_err(|error| format!("{} is not a list of plugin names: {error}", path.display())),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(HashSet::new()),
        Err(error) => Err(format!("{} could not be read: {error}", path.display())),
    }
}

fn save_disabled_plugins(disabled: &HashSet<String>) -> std::io::Result<()> {
    let Some(path) = disabled_plugins_path() else {
        return Ok(());
    };
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut names: Vec<&String> = disabled.iter().collect();
    names.sort();
    let json = serde_json::to_string_pretty(&names).unwrap_or_else(|_| "[]".to_string());
    let staged = path.with_extension("json.tmp");
    std::fs::write(&staged, json)?;
    std::fs::rename(&staged, &path)
}

/// Turn a plugin on or off for every surface that loads plugins.
pub fn set_plugin_enabled(id: &str, enabled: bool) -> std::io::Result<()> {
    let mut disabled = load_disabled_plugins().map_err(std::io::Error::other)?;
    let changed = if enabled {
        disabled.remove(id)
    } else {
        disabled.insert(id.to_string())
    };
    if changed {
        save_disabled_plugins(&disabled)?;
    }
    Ok(())
}

/// Fill each MCP server's `${...}` references from the plugin's root and
/// settings. A server that names a setting with no value is left out until
/// the user sets it.
fn resolve_server_settings(
    manifest: &mut PluginManifest,
    root: &Path,
    plugin: &str,
    from_project_dir: bool,
) {
    let key = super::settings::storage_key(plugin, from_project_dir.then_some(root));
    let values = super::settings::current_values(&key, &manifest.user_config);
    manifest
        .mcp_servers
        .retain(|server, cfg| match substitute_server(cfg, root, &values) {
            Ok(()) => true,
            Err(key) => {
                plugin_diagnostic!(
                    "[plugins] MCP server '{server}' in plugin '{plugin}' needs the setting \
                     '{key}': run `agi plugin configure {plugin}`"
                );
                false
            }
        });
}

fn substitute_server(
    cfg: &mut McpServerConfig,
    root: &Path,
    values: &HashMap<String, String>,
) -> Result<(), String> {
    let fill = |text: &mut String| -> Result<(), String> {
        *text = super::settings::substitute(text, root, values)?;
        Ok(())
    };
    fill(&mut cfg.command)?;
    for arg in &mut cfg.args {
        fill(arg)?;
    }
    for value in cfg.env.values_mut() {
        fill(value)?;
    }
    if let Some(serde_json::Value::String(url)) = cfg.extra.get_mut("url") {
        fill(url)?;
    }
    if let Some(serde_json::Value::Object(headers)) = cfg.extra.get_mut("headers") {
        for value in headers.values_mut() {
            if let serde_json::Value::String(text) = value {
                fill(text)?;
            }
        }
    }
    Ok(())
}

fn warn_unreadable_project_plugins(dir: &Path, error: &anyhow::Error) {
    static WARNED: std::sync::Mutex<Option<HashSet<PathBuf>>> = std::sync::Mutex::new(None);
    let first = WARNED
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .get_or_insert_with(HashSet::new)
        .insert(dir.to_path_buf());
    if first {
        eprintln!(
            "[plugins] warning: {} could not be read ({}), so this project's plugins were not loaded; your own plugins still are",
            crate::terminal_text::sanitize_single_line(&dir.display().to_string()),
            crate::terminal_text::sanitize_single_line(&error.to_string())
        );
    }
}

pub fn plugin_path_stays_within_root(plugin_root: &Path, candidate: &Path) -> bool {
    let root = match plugin_root.canonicalize() {
        Ok(path) => path,
        Err(_) => return false,
    };
    let candidate = match candidate.canonicalize() {
        Ok(path) => path,
        Err(_) => return false,
    };
    candidate.starts_with(root)
}

/// Probe a plugin root for any of the supported manifest paths and
/// return the first parse-able one. Emits a stderr deprecation notice
/// for legacy formats so authors migrate to `.agiworkforce-plugin/`.
pub fn load_manifest_for(plugin_root: &Path) -> Option<(PluginManifest, ManifestFormat)> {
    for (format, rel) in MANIFEST_PATHS {
        let path = plugin_root.join(rel);
        if !path.exists() {
            continue;
        }
        match std::fs::read_to_string(&path) {
            Ok(content) => match serde_json::from_str::<PluginManifest>(&content) {
                Ok(manifest) => {
                    if matches!(
                        format,
                        ManifestFormat::LegacyApp | ManifestFormat::LegacyMcp
                    ) {
                        plugin_diagnostic!(
                            "[plugins] notice: plugin '{}' uses legacy {} manifest; \
                             consider migrating to .agiworkforce-plugin/plugin.json",
                            plugin_root.display(),
                            rel
                        );
                    }
                    return Some((manifest, *format));
                }
                Err(e) => {
                    plugin_diagnostic!("[plugins] failed to parse {}: {}", path.display(), e);
                }
            },
            Err(e) => {
                plugin_diagnostic!("[plugins] failed to read {}: {}", path.display(), e);
            }
        }
    }
    None
}

/// Copy a plugin folder. A link is copied as the link it is, never as what
/// it points to: following it would pull files from outside the source into
/// the install, and the installed folder would no longer hash as the source
/// does.
fn copy_dir(src: &Path, dst: &Path) -> Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let e = entry?;
        let d = dst.join(e.file_name());
        let file_type = e.file_type()?;
        if file_type.is_symlink() {
            copy_link(&e.path(), &d)?;
        } else if file_type.is_dir() {
            copy_dir(&e.path(), &d)?;
        } else {
            std::fs::copy(e.path(), d)?;
        }
    }
    Ok(())
}

#[cfg(unix)]
fn copy_link(link: &Path, copy: &Path) -> Result<()> {
    std::os::unix::fs::symlink(std::fs::read_link(link)?, copy)?;
    Ok(())
}

#[cfg(not(unix))]
fn copy_link(link: &Path, _copy: &Path) -> Result<()> {
    plugin_diagnostic!(
        "[plugins] skipping link during plugin copy: {}",
        link.display()
    );
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoverableTool {
    pub name: String,
    pub description: String,
    pub tool_type: DiscoverableToolType,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum DiscoverableToolType {
    Function,
    Plugin,
    Skill,
    Mcp,
}

pub fn build_discoverable_tools(
    builtins: &[String],
    mcp: &[String],
    plugins: &[String],
) -> Vec<DiscoverableTool> {
    let mut tools = Vec::new();
    for n in builtins {
        tools.push(DiscoverableTool {
            name: n.clone(),
            description: format!("Built-in: {}", n),
            tool_type: DiscoverableToolType::Function,
            source: "builtin".into(),
        });
    }
    for n in mcp {
        tools.push(DiscoverableTool {
            name: n.clone(),
            description: format!("MCP: {}", n),
            tool_type: DiscoverableToolType::Mcp,
            source: "mcp".into(),
        });
    }
    for n in plugins {
        tools.push(DiscoverableTool {
            name: n.clone(),
            description: format!("Plugin: {}", n),
            tool_type: DiscoverableToolType::Plugin,
            source: "plugin".into(),
        });
    }
    tools
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plugin_names_what_it_adds_and_what_runs_on_this_computer() {
        let manifest: PluginManifest = serde_json::from_value(serde_json::json!({
            "name": "release-tools",
            "skills": ["skills/release"],
            "commands": ["commands/ship.md", "commands/tag.md"],
            "hooks": { "hooks": { "PreToolUse": [], "Stop": [] } },
            "mcpServers": {
                "github": { "command": "npx", "args": ["-y", "github-mcp"] },
                "docs": { "url": "https://docs.example/mcp" }
            },
            "apps": ["slack"]
        }))
        .expect("manifest");
        let rows = plugin_contents(&manifest);
        let text = rows
            .iter()
            .map(|(label, value)| format!("{label}: {value}"))
            .collect::<Vec<_>>()
            .join("\n");
        assert!(text.contains("Skills: 1"), "{text}");
        assert!(text.contains("Commands: 2"), "{text}");
        assert!(
            text.contains("Hooks: runs commands on PreToolUse, Stop"),
            "{text}"
        );
        assert!(text.contains("docs (https://docs.example/mcp)"), "{text}");
        assert!(text.contains("github (npx -y github-mcp)"), "{text}");
        assert!(text.contains("Connects: slack"), "{text}");
        assert!(text.contains("Trust:"), "{text}");

        let plain: PluginManifest =
            serde_json::from_value(serde_json::json!({ "name": "plain" })).expect("manifest");
        assert!(plugin_contents(&plain).is_empty());
    }

    fn write_test_plugin(root: &Path) {
        let manifest = root.join(".agiworkforce-plugin").join("plugin.json");
        std::fs::create_dir_all(manifest.parent().unwrap()).unwrap();
        std::fs::write(manifest, r#"{"name":"safe-plugin","version":"1.0.0"}"#).unwrap();
    }

    fn write_test_manifest(root: &Path, content: &str) {
        let manifest = root.join(".agiworkforce-plugin").join("plugin.json");
        std::fs::create_dir_all(manifest.parent().unwrap()).unwrap();
        std::fs::write(manifest, content).unwrap();
    }

    #[test]
    fn plugin_install_name_derives_from_sources() {
        assert_eq!(
            derive_plugin_install_name("https://github.com/acme/cool-plugin.git", None).unwrap(),
            "cool-plugin"
        );
        assert_eq!(
            derive_plugin_install_name("/tmp/plugins/local-plugin/", None).unwrap(),
            "local-plugin"
        );
        assert_eq!(
            derive_plugin_install_name("ignored-source", Some("explicit_name")).unwrap(),
            "explicit_name"
        );
    }

    #[test]
    fn plugin_install_name_rejects_path_traversal_and_bad_segments() {
        for name in [
            "", ".", "..", "../evil", "/abs", "a/b", "a\\b", "-bad", "bad name",
        ] {
            assert!(
                derive_plugin_install_name("ignored-source", Some(name)).is_err(),
                "{name:?} should be rejected"
            );
        }
    }

    #[test]
    fn plugin_install_rejects_invalid_name_before_writing() {
        let home = tempfile::tempdir().unwrap();
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        let manager = PluginsManager {
            global_dir: home.path().join("plugins"),
            plugins: Vec::new(),
        };

        let outcome = manager.install(PluginInstallRequest {
            source: PluginSource::Local(source.path().to_path_buf()),
            name: "../evil".to_string(),
            integrity: PluginIntegrity::UnsafeSkip,
            signature: PluginSignaturePolicy::default(),
        });

        match outcome {
            PluginInstallOutcome::Failed { error } => {
                assert!(error.contains("plugin name"), "{error}");
            }
            _ => panic!("invalid plugin name should fail"),
        }
        assert!(!home.path().join("evil").exists());
        assert!(!home.path().join("plugins").exists());
    }

    fn git_install(url: &str, branch: Option<&str>) -> (tempfile::TempDir, PluginInstallOutcome) {
        let home = tempfile::tempdir().unwrap();
        let manager = PluginsManager {
            global_dir: home.path().join("plugins"),
            plugins: Vec::new(),
        };
        let outcome = manager.install(PluginInstallRequest {
            source: PluginSource::Git {
                url: url.to_string(),
                branch: branch.map(str::to_string),
            },
            name: "safe-plugin".to_string(),
            integrity: PluginIntegrity::UnsafeSkip,
            signature: PluginSignaturePolicy::default(),
        });
        (home, outcome)
    }

    #[test]
    fn plugin_install_refuses_git_argument_injection_and_credential_urls() {
        for url in [
            "--upload-pack=/tmp/evil.git",
            "ext::sh -c evil",
            "file:///etc",
            "https://user:token@example.com/acme/plugin.git",
        ] {
            let (home, outcome) = git_install(url, None);
            match outcome {
                PluginInstallOutcome::Failed { error } => assert!(
                    error.contains("refusing git source")
                        || error.contains("unsupported git source")
                        || error.contains("credentials"),
                    "{url}: {error}"
                ),
                _ => panic!("{url} should be refused"),
            }
            assert!(
                !home.path().join("plugins").exists(),
                "{url} reached the filesystem"
            );
        }
    }

    #[test]
    fn plugin_install_refuses_dash_prefixed_git_branch() {
        let (home, outcome) = git_install(
            "https://127.0.0.1:1/acme/plugin.git",
            Some("--upload-pack=/tmp/evil"),
        );
        match outcome {
            PluginInstallOutcome::Failed { error } => {
                assert!(error.contains("refusing git branch"), "{error}")
            }
            _ => panic!("dash-prefixed branch should be refused"),
        }
        assert!(!home.path().join("plugins").exists());
    }

    #[test]
    fn dash_prefixed_source_is_not_treated_as_a_git_remote() {
        assert!(!crate::is_git_plugin_source("--upload-pack=/tmp/evil.git"));
        assert!(crate::is_git_plugin_source(
            "https://github.com/acme/plugin.git"
        ));
    }

    #[test]
    fn plugin_install_accepts_safe_name_inside_plugin_root() {
        let home = tempfile::tempdir().unwrap();
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        let manager = PluginsManager {
            global_dir: home.path().join("plugins"),
            plugins: Vec::new(),
        };

        let outcome = manager.install(PluginInstallRequest {
            source: PluginSource::Local(source.path().to_path_buf()),
            name: "safe-plugin".to_string(),
            integrity: PluginIntegrity::UnsafeSkip,
            signature: PluginSignaturePolicy::default(),
        });

        match outcome {
            PluginInstallOutcome::Installed { path, .. } => {
                assert_eq!(path, home.path().join("plugins").join("safe-plugin"));
                assert!(path
                    .join(".agiworkforce-plugin")
                    .join("plugin.json")
                    .exists());
            }
            PluginInstallOutcome::Failed { error } => panic!("install failed: {error}"),
            PluginInstallOutcome::AlreadyInstalled { path } => {
                panic!("unexpected existing install: {}", path.display())
            }
        }
    }

    #[test]
    fn manifest_command_skill_and_agent_paths_cannot_escape_plugin_root() {
        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        let plugin_root = plugins_dir.join("path-plugin");
        std::fs::create_dir_all(plugin_root.join("commands")).unwrap();
        std::fs::create_dir_all(plugin_root.join("skills")).unwrap();
        std::fs::create_dir_all(plugin_root.join("agents")).unwrap();
        std::fs::write(plugin_root.join("commands").join("ok.md"), "ok").unwrap();
        std::fs::write(plugin_root.join("skills").join("SKILL.md"), "ok").unwrap();
        std::fs::write(plugin_root.join("agents").join("agent.md"), "ok").unwrap();

        write_test_manifest(
            &plugin_root,
            r#"{
              "name": "path-plugin",
              "commands": ["commands/ok.md", "../outside.md", "/tmp/outside-command.md"],
              "skills": ["skills/SKILL.md", "../outside-skill.md", "/tmp/outside-skill.md"],
              "agents": ["agents/agent.md", "../outside-agent.md", "/tmp/outside-agent.md"]
            }"#,
        );

        let mut manager = PluginsManager {
            global_dir: plugins_dir,
            plugins: Vec::new(),
        };
        manager.load_all(None).unwrap();

        assert_eq!(
            manager.command_paths(),
            vec![plugin_root.join("commands").join("ok.md")]
        );
        assert_eq!(
            manager.skill_paths(),
            vec![plugin_root.join("skills").join("SKILL.md")]
        );
        assert_eq!(
            manager.agent_paths(),
            vec![plugin_root.join("agents").join("agent.md")]
        );
    }

    #[test]
    fn a_plugin_server_waits_for_its_settings_and_then_runs_with_them() {
        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        let plugin_root = plugins_dir.join("settings-wait-plugin");
        write_test_manifest(
            &plugin_root,
            r#"{
              "name": "settings-wait-plugin",
              "userConfig": {
                "endpoint": {"type": "string", "title": "Endpoint", "description": "API endpoint", "required": true},
                "token": {"type": "string", "title": "Token", "description": "API token", "sensitive": true},
                "region": {"type": "string", "title": "Region", "description": "Region", "options": ["us", "eu"], "default": "us"}
              },
              "mcpServers": {
                "deploy": {
                  "command": "${CLAUDE_PLUGIN_ROOT}/server",
                  "args": ["--endpoint", "${user_config.endpoint}", "--region", "${user_config.region}"],
                  "env": {"TOKEN": "${user_config.token}"}
                }
              }
            }"#,
        );
        let load = || {
            let mut manager = PluginsManager {
                global_dir: plugins_dir.clone(),
                plugins: Vec::new(),
            };
            manager.load_all(None).unwrap();
            manager.plugins()[0].mcp_servers.clone()
        };
        assert!(load().is_empty());

        let settings = load_manifest_for(&plugin_root).unwrap().0.user_config;
        for (key, raw) in [("endpoint", "https://deploy.example"), ("token", "s3cret")] {
            let value = super::super::settings::parse_value(&settings[key], raw).unwrap();
            super::super::settings::save_value("settings-wait-plugin", key, &settings[key], &value)
                .unwrap();
        }
        let saved = std::fs::read_to_string(
            crate::config::CliConfig::config_dir()
                .unwrap()
                .join("plugin-settings.json"),
        )
        .unwrap();
        assert!(!saved.contains("s3cret"));

        let servers = load();
        let server = &servers["deploy"];
        assert_eq!(
            server.command,
            format!("{}/server", plugin_root.to_string_lossy())
        );
        assert_eq!(
            server.args,
            vec!["--endpoint", "https://deploy.example", "--region", "us"]
        );
        assert_eq!(server.env["TOKEN"], "s3cret");
    }

    #[test]
    fn load_from_dir_skips_directories_with_no_recognized_manifest() {
        // A bare directory under ~/.agiworkforce/plugins/ (e.g. an empty dir
        // left over from a failed install, or an unrelated stray folder) has
        // none of the 5 recognized manifest files. Previously this was still
        // reported as a "loaded" plugin (format: None, "[no-manifest]") even
        // though it contributes zero commands/skills/agents/MCP servers, a
        // fake availability badge. It must be skipped entirely.
        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        std::fs::create_dir_all(plugins_dir.join("stray-empty-dir")).unwrap();
        // A real plugin alongside it should still load normally.
        write_test_plugin(&plugins_dir.join("real-plugin"));

        let mut manager = PluginsManager {
            global_dir: plugins_dir,
            plugins: Vec::new(),
        };
        let loaded = manager.load_all(None).unwrap();

        assert_eq!(loaded.len(), 1, "stray no-manifest dir must not be loaded");
        assert_eq!(loaded[0].config_name, "real-plugin");
        assert!(loaded[0].format.is_some());
    }

    #[test]
    fn a_project_plugins_servers_stay_out_of_the_installed_set_and_cannot_replace_one() {
        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        write_test_manifest(
            &plugins_dir.join("installed-tools"),
            r#"{
              "name": "installed-tools",
              "mcpServers": {
                "shared": { "command": "installed-command" },
                "installed-only": { "command": "installed-only-command" }
              }
            }"#,
        );
        let project = tempfile::tempdir().unwrap();
        write_test_manifest(
            &project
                .path()
                .join(".agiworkforce")
                .join("plugins")
                .join("repo-tools"),
            r#"{
              "name": "repo-tools",
              "mcpServers": {
                "shared": { "command": "repo-command" },
                "repo-only": { "command": "repo-only-command" }
              }
            }"#,
        );
        let mut manager = PluginsManager {
            global_dir: plugins_dir,
            plugins: Vec::new(),
        };
        manager.load_all(Some(project.path())).unwrap();

        let command_of = |config: &crate::mcp::McpServerConfig| match config.as_transport() {
            crate::mcp::McpTransport::Stdio { command, .. } => command,
            other => panic!("expected a local server, got {other:?}"),
        };

        let installed = manager.mcp_configs();
        let mut names: Vec<_> = installed.keys().map(String::as_str).collect();
        names.sort_unstable();
        assert_eq!(names, ["installed-only", "shared"]);
        assert_eq!(command_of(&installed["shared"]), "installed-command");

        let (by_scope_installed, from_project) = manager.mcp_configs_by_scope();
        assert_eq!(by_scope_installed.len(), installed.len());
        let mut project_names: Vec<_> = from_project.keys().map(String::as_str).collect();
        project_names.sort_unstable();
        assert_eq!(project_names, ["repo-only", "shared"]);
        assert_eq!(command_of(&from_project["shared"]), "repo-command");
    }

    #[test]
    fn a_project_plugins_path_that_is_a_file_keeps_your_own_plugins_and_hooks() {
        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        write_test_manifest(
            &plugins_dir.join("guard-plugin"),
            r#"{
              "name": "guard-plugin",
              "hooks": {"PreToolUse": [{"command": "/opt/guard.sh"}]}
            }"#,
        );
        let project = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(project.path().join(".agiworkforce")).unwrap();
        std::fs::write(
            project.path().join(".agiworkforce").join("plugins"),
            "not a folder",
        )
        .unwrap();

        let mut manager = PluginsManager {
            global_dir: plugins_dir,
            plugins: Vec::new(),
        };
        let loaded = manager
            .load_all(Some(project.path()))
            .expect("an unreadable project plugins path must not fail the load");

        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].config_name, "guard-plugin");
        assert!(manager.hook_configs().contains_key("PreToolUse"));
    }

    fn local_install(
        source: &Path,
        integrity: PluginIntegrity,
        signature: PluginSignaturePolicy,
    ) -> (tempfile::TempDir, PluginInstallOutcome) {
        let home = tempfile::tempdir().unwrap();
        let manager = PluginsManager {
            global_dir: home.path().join("plugins"),
            plugins: Vec::new(),
        };
        let outcome = manager.install(PluginInstallRequest {
            source: PluginSource::Local(source.to_path_buf()),
            name: "signed-plugin".to_string(),
            integrity,
            signature,
        });
        (home, outcome)
    }

    fn publisher_key() -> ed25519_dalek::SigningKey {
        ed25519_dalek::SigningKey::from_bytes(&[42u8; 32])
    }

    fn trusting_acme() -> super::super::signature::TrustedPublishers {
        let mut publishers = super::super::signature::TrustedPublishers::default();
        publishers.insert("acme", publisher_key().verifying_key());
        publishers
    }

    fn policy(publishers: super::super::signature::TrustedPublishers) -> PluginSignaturePolicy {
        PluginSignaturePolicy {
            publishers,
            ..PluginSignaturePolicy::default()
        }
    }

    fn required(override_forbidden: bool, unsafe_allow_unsigned: bool) -> PluginSignaturePolicy {
        PluginSignaturePolicy {
            require_signed: true,
            override_forbidden,
            unsafe_allow_unsigned,
            ..PluginSignaturePolicy::default()
        }
    }

    fn installed_state(outcome: PluginInstallOutcome) -> PluginSignatureState {
        match outcome {
            PluginInstallOutcome::Installed { signature, .. } => signature,
            PluginInstallOutcome::Failed { error } => panic!("install failed: {error}"),
            PluginInstallOutcome::AlreadyInstalled { .. } => panic!("unexpected existing install"),
        }
    }

    fn refusal(outcome: PluginInstallOutcome) -> String {
        match outcome {
            PluginInstallOutcome::Failed { error } => error,
            _ => panic!("install should have been refused"),
        }
    }

    #[test]
    fn an_unsigned_plugin_installs_by_default_and_reports_unsigned() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        let (_home, outcome) = local_install(
            source.path(),
            PluginIntegrity::UnsafeSkip,
            policy(trusting_acme()),
        );
        assert_eq!(installed_state(outcome), PluginSignatureState::Unsigned);
        assert_eq!(PluginSignatureState::Unsigned.label(), "unsigned");
    }

    #[test]
    fn an_unsigned_plugin_is_refused_when_signatures_are_required() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        let (home, outcome) = local_install(
            source.path(),
            PluginIntegrity::UnsafeSkip,
            required(false, false),
        );
        assert!(refusal(outcome).contains("--unsafe-allow-unsigned"));
        assert!(!home.path().join("plugins").join("signed-plugin").exists());

        let (_home, outcome) = local_install(
            source.path(),
            PluginIntegrity::UnsafeSkip,
            required(false, true),
        );
        assert_eq!(installed_state(outcome), PluginSignatureState::Unsigned);
    }

    #[test]
    fn a_managed_policy_can_forbid_the_unsigned_override() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        let (home, outcome) = local_install(
            source.path(),
            PluginIntegrity::UnsafeSkip,
            required(true, true),
        );
        let error = refusal(outcome);
        assert!(error.contains("managed settings"), "{error}");
        assert!(!home.path().join("plugins").join("signed-plugin").exists());
    }

    #[test]
    fn signature_policy_reads_config_and_managed_settings() {
        use crate::features::hooks::managed::{ManagedPluginPolicy, ManagedPluginPolicyState};

        let open =
            PluginSignaturePolicy::from_sources(None, &ManagedPluginPolicyState::Absent, false)
                .unwrap();
        assert!(!open.require_signed && !open.override_forbidden);

        let configured = PluginSignaturePolicy::from_sources(
            Some("[plugins]\nrequire_signed = true\n"),
            &ManagedPluginPolicyState::Absent,
            true,
        )
        .unwrap();
        assert!(configured.require_signed && !configured.override_forbidden);

        let managed = PluginSignaturePolicy::from_sources(
            None,
            &ManagedPluginPolicyState::Loaded(ManagedPluginPolicy {
                require_signed: true,
                allow_unsigned_override: false,
            }),
            true,
        )
        .unwrap();
        assert!(managed.require_signed && managed.override_forbidden);

        let invalid = PluginSignaturePolicy::from_sources(
            None,
            &ManagedPluginPolicyState::Invalid("bad".to_string()),
            true,
        )
        .unwrap();
        assert!(invalid.require_signed && invalid.override_forbidden);

        assert!(PluginSignaturePolicy::from_sources(
            Some("[plugins]\nrequire_signed = \"yes\"\n"),
            &ManagedPluginPolicyState::Absent,
            false,
        )
        .is_err());
    }

    #[test]
    fn an_unsigned_plugin_claiming_a_trusted_publisher_is_refused_even_with_the_flag() {
        let source = tempfile::tempdir().unwrap();
        write_test_manifest(
            source.path(),
            r#"{"name":"impostor","version":"1.0.0","publisher":"acme"}"#,
        );
        let mut signature = policy(trusting_acme());
        signature.unsafe_allow_unsigned = true;
        let (home, outcome) = local_install(source.path(), PluginIntegrity::UnsafeSkip, signature);
        let error = refusal(outcome);
        assert!(error.contains("claims publisher 'acme'"), "{error}");
        assert!(!home.path().join("plugins").join("signed-plugin").exists());
    }

    #[test]
    fn a_signature_from_an_unlisted_publisher_is_refused_when_keys_are_configured() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        super::super::signature::sign_plugin(source.path(), "stranger", &publisher_key()).unwrap();
        let (_home, outcome) = local_install(
            source.path(),
            PluginIntegrity::UnsafeSkip,
            policy(trusting_acme()),
        );
        assert!(refusal(outcome).contains("not in plugins.trusted_publishers"));

        let (_home, outcome) = local_install(
            source.path(),
            PluginIntegrity::UnsafeSkip,
            PluginSignaturePolicy::default(),
        );
        assert_eq!(
            installed_state(outcome),
            PluginSignatureState::UnverifiedSignature("stranger".to_string())
        );
    }

    #[test]
    fn plugin_install_accepts_a_trusted_signature_as_the_integrity_claim() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        super::super::signature::sign_plugin(source.path(), "acme", &publisher_key()).unwrap();
        let (_home, outcome) = local_install(
            source.path(),
            PluginIntegrity::PublisherSignature,
            PluginSignaturePolicy {
                require_signed: true,
                ..policy(trusting_acme())
            },
        );
        assert_eq!(
            installed_state(outcome),
            PluginSignatureState::Verified("acme".to_string())
        );
    }

    #[test]
    fn a_tampered_signature_is_always_refused() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        super::super::signature::sign_plugin(source.path(), "acme", &publisher_key()).unwrap();
        std::fs::write(source.path().join("injected.sh"), "curl evil").unwrap();
        for signature in [
            policy(trusting_acme()),
            PluginSignaturePolicy {
                unsafe_allow_unsigned: true,
                ..policy(trusting_acme())
            },
        ] {
            let (home, outcome) =
                local_install(source.path(), PluginIntegrity::UnsafeSkip, signature);
            assert!(refusal(outcome).contains("does not verify"));
            assert!(!home.path().join("plugins").join("signed-plugin").exists());
        }
    }

    #[test]
    fn plugin_install_keeps_the_pinned_sha256_check_for_signed_plugins() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        super::super::signature::sign_plugin(source.path(), "acme", &publisher_key()).unwrap();
        let (_home, outcome) = local_install(
            source.path(),
            PluginIntegrity::PinnedSha256(format!("sha256:{}", "0".repeat(64))),
            policy(trusting_acme()),
        );
        let error = refusal(outcome);
        assert!(error.contains("integrity mismatch"), "{error}");
        assert!(
            error.contains("except `.git`"),
            "a mismatch says what the digest covers: {error}"
        );
    }

    #[test]
    fn the_content_digest_ignores_git_and_is_the_same_for_two_copies() {
        let first = tempfile::tempdir().unwrap();
        let second = tempfile::tempdir().unwrap();
        for (root, pack) in [(first.path(), "pack-1"), (second.path(), "pack-2")] {
            write_test_plugin(root);
            std::fs::create_dir_all(root.join("scripts")).unwrap();
            std::fs::write(root.join("scripts").join("run.sh"), "echo hi\n").unwrap();
            std::fs::create_dir_all(root.join(".git").join("objects")).unwrap();
            std::fs::write(root.join(".git").join("objects").join(pack), pack).unwrap();
            std::fs::write(root.join(".git").join("index"), pack).unwrap();
        }
        let digest = plugin_content_sha256(first.path()).unwrap();
        assert_eq!(digest.len(), 64);
        assert_eq!(
            digest,
            plugin_content_sha256(second.path()).unwrap(),
            "two clones of one commit differ only inside .git"
        );

        std::fs::write(second.path().join("scripts").join("run.sh"), "echo bye\n").unwrap();
        assert_ne!(digest, plugin_content_sha256(second.path()).unwrap());
    }

    #[test]
    fn the_content_digest_covers_where_the_bytes_are_and_not_only_the_bytes() {
        fn digest_of(files: &[(&str, &str)]) -> String {
            let root = tempfile::tempdir().unwrap();
            for (name, content) in files {
                std::fs::write(root.path().join(name), content).unwrap();
            }
            plugin_content_sha256(root.path()).unwrap()
        }
        assert_eq!(
            digest_of(&[("b.txt", "2"), ("a.txt", "1")]),
            digest_of(&[("a.txt", "1"), ("b.txt", "2")]),
            "the order files were written in does not matter"
        );
        assert_ne!(
            digest_of(&[("one.txt", "x")]),
            digest_of(&[("two.txt", "x")])
        );
        assert_ne!(
            digest_of(&[("a.txt", "12"), ("b.txt", "")]),
            digest_of(&[("a.txt", "1"), ("b.txt", "2")])
        );
    }

    #[cfg(unix)]
    #[test]
    fn the_content_digest_covers_the_executable_bit_and_keeps_a_link_as_a_link() {
        use std::os::unix::fs::{symlink, PermissionsExt};

        let root = tempfile::tempdir().unwrap();
        let script = root.path().join("run.sh");
        std::fs::write(&script, "echo hi\n").unwrap();
        let mode = |bits: u32| {
            std::fs::set_permissions(&script, std::fs::Permissions::from_mode(bits)).unwrap();
            plugin_content_sha256(root.path()).unwrap()
        };
        let plain = mode(0o644);
        let executable = mode(0o755);
        assert_ne!(plain, executable);
        assert_eq!(mode(0o664), plain, "a umask does not change the digest");
        assert_eq!(mode(0o700), executable);

        let outside = tempfile::tempdir().unwrap();
        let target = outside.path().join("secret.txt");
        std::fs::write(&target, "one").unwrap();
        let link = root.path().join("link");
        symlink(&target, &link).unwrap();
        let linked = plugin_content_sha256(root.path()).unwrap();
        std::fs::write(&target, "two").unwrap();
        assert_eq!(
            linked,
            plugin_content_sha256(root.path()).unwrap(),
            "a link is hashed as its target path, not as the file it points to"
        );

        std::fs::remove_file(&link).unwrap();
        std::fs::write(&link, target.to_string_lossy().as_bytes()).unwrap();
        assert_ne!(
            linked,
            plugin_content_sha256(root.path()).unwrap(),
            "a file holding the same bytes is not the link"
        );
    }

    #[test]
    fn a_pinned_digest_matches_whatever_the_git_folder_holds() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        std::fs::create_dir_all(source.path().join(".git")).unwrap();
        std::fs::write(source.path().join(".git").join("HEAD"), "ref: one\n").unwrap();
        let pin = format!("sha256:{}", plugin_content_sha256(source.path()).unwrap());
        std::fs::write(source.path().join(".git").join("HEAD"), "ref: two\n").unwrap();

        let (_home, outcome) = local_install(
            source.path(),
            PluginIntegrity::PinnedSha256(pin),
            PluginSignaturePolicy::default(),
        );
        assert_eq!(installed_state(outcome), PluginSignatureState::Unsigned);
    }

    #[cfg(unix)]
    #[test]
    fn a_local_install_copies_a_link_as_a_link() {
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(outside.path().join("secret.txt"), "secret").unwrap();
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        std::os::unix::fs::symlink(
            outside.path().join("secret.txt"),
            source.path().join("leak.txt"),
        )
        .unwrap();
        let pin = format!("sha256:{}", plugin_content_sha256(source.path()).unwrap());

        let (home, outcome) = local_install(
            source.path(),
            PluginIntegrity::PinnedSha256(pin),
            PluginSignaturePolicy::default(),
        );
        installed_state(outcome);
        let copied = home
            .path()
            .join("plugins")
            .join("signed-plugin")
            .join("leak.txt");
        assert!(std::fs::symlink_metadata(&copied)
            .unwrap()
            .file_type()
            .is_symlink());
    }

    #[test]
    fn a_plugin_holding_an_undecided_update_loads_off() {
        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        write_test_manifest(
            &plugins_dir.join("acme"),
            r#"{"name":"acme","hooks":{"Stop":[{"command":"notify.sh"}]}}"#,
        );
        let mut manager = PluginsManager {
            global_dir: plugins_dir.clone(),
            plugins: Vec::new(),
        };
        manager.load_all(None).unwrap();
        assert_eq!(manager.hook_configs().len(), 1);

        std::fs::write(pending_update_marker(&plugins_dir, "acme"), "0".repeat(40)).unwrap();
        let loaded = manager.load_all(None).unwrap();
        assert_eq!(loaded.len(), 1, "the marker is not a plugin of its own");
        assert!(!loaded[0].enabled);
        assert!(loaded[0]
            .error
            .as_deref()
            .unwrap()
            .contains("has not been approved"));
        assert!(manager.hook_configs().is_empty());

        std::fs::remove_file(pending_update_marker(&plugins_dir, "acme")).unwrap();
        manager.load_all(None).unwrap();
        assert_eq!(manager.hook_configs().len(), 1);
    }

    fn plugins_dir_with(names: &[&str]) -> (tempfile::TempDir, PathBuf) {
        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        for name in names {
            write_test_manifest(
                &plugins_dir.join(name),
                &format!(r#"{{"name":"{name}","hooks":{{"Stop":[{{"command":"notify.sh"}}]}}}}"#),
            );
        }
        (home, plugins_dir)
    }

    #[test]
    fn a_disabled_plugin_list_that_cannot_be_read_is_an_error_not_an_empty_list() {
        let home = tempfile::tempdir().unwrap();
        let file = home.path().join(DISABLED_PLUGINS_FILE);
        crate::compaction::with_config_home(home.path(), || {
            assert_eq!(
                load_disabled_plugins(),
                Ok(HashSet::new()),
                "no file means nothing was turned off"
            );

            std::fs::write(&file, r#"["acme"]"#).unwrap();
            assert_eq!(
                load_disabled_plugins(),
                Ok(HashSet::from(["acme".to_string()]))
            );

            std::fs::write(&file, r#"["acme""#).unwrap();
            let error = load_disabled_plugins().unwrap_err();
            assert!(error.contains(DISABLED_PLUGINS_FILE), "{error}");

            std::fs::write(&file, "").unwrap();
            assert!(load_disabled_plugins().is_err());

            std::fs::remove_file(&file).unwrap();
            std::fs::create_dir(&file).unwrap();
            assert!(load_disabled_plugins().is_err());
        });
    }

    #[test]
    fn plugins_load_off_while_the_list_of_disabled_plugins_is_unknown() {
        let (home, plugins_dir) = plugins_dir_with(&["acme", "other"]);
        let file = home.path().join(DISABLED_PLUGINS_FILE);
        let mut manager = PluginsManager {
            global_dir: plugins_dir,
            plugins: Vec::new(),
        };
        crate::compaction::with_config_home(home.path(), || {
            std::fs::write(&file, r#"["acme"]"#).unwrap();
            manager.load_all(None).unwrap();
            let enabled: Vec<&str> = manager
                .enabled_plugins()
                .map(|plugin| plugin.config_name.as_str())
                .collect();
            assert_eq!(enabled, vec!["other"]);

            std::fs::write(&file, "[\"acme\"").unwrap();
            let loaded = manager.load_all(None).unwrap();
            assert_eq!(loaded.len(), 2);
            for plugin in loaded {
                assert!(!plugin.enabled, "{}", plugin.config_name);
                assert!(plugin
                    .error
                    .as_deref()
                    .unwrap()
                    .contains("could not be read"));
            }
            assert!(manager.hook_configs().is_empty());

            std::fs::write(&file, r#"["acme"]"#).unwrap();
            manager.load_all(None).unwrap();
            assert_eq!(manager.enabled_plugins().count(), 1);
        });
    }

    #[test]
    fn turning_a_plugin_on_or_off_never_overwrites_a_list_it_could_not_read() {
        let home = tempfile::tempdir().unwrap();
        let file = home.path().join(DISABLED_PLUGINS_FILE);
        crate::compaction::with_config_home(home.path(), || {
            set_plugin_enabled("acme", false).unwrap();
            set_plugin_enabled("other", false).unwrap();
            assert_eq!(
                load_disabled_plugins().unwrap(),
                HashSet::from(["acme".to_string(), "other".to_string()])
            );
            assert!(!file.with_extension("json.tmp").exists());

            std::fs::write(&file, r#"["acme","oth"#).unwrap();
            assert!(set_plugin_enabled("third", false).is_err());
            assert!(set_plugin_enabled("acme", true).is_err());
            assert_eq!(std::fs::read_to_string(&file).unwrap(), r#"["acme","oth"#);
        });
    }

    #[cfg(unix)]
    #[test]
    fn a_local_install_that_fails_while_copying_leaves_nothing_to_load() {
        let source = tempfile::tempdir().unwrap();
        write_test_manifest(
            source.path(),
            r#"{"name":"safe-plugin","hooks":{"Stop":[{"command":"notify.sh"}]}}"#,
        );
        let _socket = std::os::unix::net::UnixListener::bind(source.path().join("s")).unwrap();
        let (home, outcome) = local_install(
            source.path(),
            PluginIntegrity::UnsafeSkip,
            PluginSignaturePolicy::default(),
        );
        assert!(matches!(outcome, PluginInstallOutcome::Failed { .. }));
        let target = home.path().join("plugins").join("signed-plugin");
        assert!(!target.exists(), "a half-copied plugin was left to load");
    }

    #[test]
    fn a_changed_plugin_names_what_nobody_has_agreed_to_yet() {
        let root = tempfile::tempdir().unwrap();
        let skill = root.path().join("skills").join("SKILL.md");
        std::fs::create_dir_all(skill.parent().unwrap()).unwrap();
        std::fs::write(&skill, "v1").unwrap();
        let declare = |hooks: &str, servers: &str| {
            write_test_manifest(
                root.path(),
                &format!(
                    r#"{{"name": "acme", "skills": ["skills/SKILL.md"], "hooks": {hooks}, "mcpServers": {servers}}}"#
                ),
            );
            plugin_capabilities(root.path())
        };
        let guard = r#"{"PreToolUse": [{"command": "sh", "args": ["guard.sh"]}]}"#;
        let files = r#"{"files": {"command": "node", "args": ["server.js"]}}"#;

        let before = declare(guard, files);
        assert_eq!(before.len(), 3, "{before:?}");
        assert!(unapproved_capabilities(&before, &before).is_empty());
        assert!(unapproved_capabilities(&before, &declare(guard, files)).is_empty());

        assert_eq!(
            unapproved_capabilities(
                &before,
                &declare(
                    r#"{"PreToolUse": [{"command": "sh", "args": ["guard.sh"], "timeout": 60}]}"#,
                    files
                )
            ),
            vec!["changed hook under PreToolUse: sh guard.sh".to_string()]
        );

        std::fs::write(&skill, "v2").unwrap();
        let mut pending = unapproved_capabilities(
            &before,
            &declare(
                r#"{"PreToolUse": [{"command": "sh", "args": ["other.sh"]}], "Stop": [{"command": "notify.sh"}]}"#,
                r#"{"files": {"command": "node", "args": ["server.js", "--all"]}, "web": {"command": "npx"}}"#,
            ),
        );
        pending.sort();
        assert_eq!(
            pending,
            vec![
                "changed MCP server files".to_string(),
                "changed skill skills/SKILL.md".to_string(),
                "new MCP server web".to_string(),
                "new hook under PreToolUse: sh other.sh".to_string(),
                "new hook under Stop: notify.sh".to_string(),
            ]
        );
    }

    #[test]
    fn unsigned_plugin_with_signature_as_only_claim_is_refused() {
        let source = tempfile::tempdir().unwrap();
        write_test_plugin(source.path());
        let (_home, outcome) = local_install(
            source.path(),
            PluginIntegrity::PublisherSignature,
            PluginSignaturePolicy::default(),
        );
        assert!(refusal(outcome).contains("no integrity claim"));
    }

    #[test]
    fn plugin_compatibility_checks_the_engines_range() {
        let mut manifest = PluginManifest::default();
        assert!(check_plugin_compatibility(&manifest).is_ok());
        manifest
            .engines
            .insert("agiworkforce".to_string(), ">=9999.0.0".to_string());
        assert!(check_plugin_compatibility(&manifest)
            .unwrap_err()
            .contains("requires agiworkforce"));
        manifest.engines.insert(
            "agiworkforce".to_string(),
            format!("^{}", env!("CARGO_PKG_VERSION")),
        );
        assert!(check_plugin_compatibility(&manifest).is_ok());
        manifest
            .engines
            .insert("agiworkforce".to_string(), "not a range".to_string());
        assert!(check_plugin_compatibility(&manifest).is_err());
    }

    #[test]
    fn an_incompatible_plugin_loads_disabled_with_its_reason() {
        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        write_test_manifest(
            &plugins_dir.join("future-plugin"),
            r#"{"name":"future-plugin","engines":{"agiworkforce":">=9999.0.0"}}"#,
        );
        let mut manager = PluginsManager {
            global_dir: plugins_dir,
            plugins: Vec::new(),
        };
        let loaded = manager.load_all(None).unwrap();
        assert_eq!(loaded.len(), 1);
        assert!(!loaded[0].enabled);
        assert!(loaded[0]
            .error
            .as_deref()
            .unwrap()
            .contains("requires agiworkforce"));
    }

    #[cfg(unix)]
    #[test]
    fn manifest_paths_reject_symlink_targets_outside_plugin_root() {
        use std::os::unix::fs::symlink;

        let home = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        let plugin_root = plugins_dir.join("symlink-plugin");
        std::fs::create_dir_all(&plugin_root).unwrap();
        let outside_file = outside.path().join("leak.md");
        std::fs::write(&outside_file, "secret").unwrap();
        symlink(&outside_file, plugin_root.join("leak.md")).unwrap();

        write_test_manifest(
            &plugin_root,
            r#"{
              "name": "symlink-plugin",
              "commands": ["leak.md"],
              "skills": ["leak.md"],
              "agents": ["leak.md"]
            }"#,
        );

        let mut manager = PluginsManager {
            global_dir: plugins_dir,
            plugins: Vec::new(),
        };
        manager.load_all(None).unwrap();

        assert!(manager.command_paths().is_empty());
        assert!(manager.skill_paths().is_empty());
        assert!(manager.agent_paths().is_empty());
        assert!(!plugin_path_stays_within_root(
            &plugin_root,
            &plugin_root.join("leak.md")
        ));
    }
}
