use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::Deserialize;

use super::hooks::{glob_match, parse_event_name, validate_hook, Hook, HookSource, HooksConfig};

pub const MANAGED_SETTINGS_FILE: &str = "managed-settings.json";

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ManagedHookPolicy {
    #[serde(default)]
    pub managed_hooks_only: bool,
    #[serde(default = "default_allow_plugin_hooks")]
    pub allow_plugin_hooks: bool,
    #[serde(default)]
    pub allowed_commands: Option<Vec<String>>,
    #[serde(default)]
    pub hooks: HashMap<String, Vec<Hook>>,
}

fn default_allow_plugin_hooks() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ManagedPluginPolicy {
    #[serde(default)]
    pub require_signed: bool,
    #[serde(default = "default_allow_unsigned_override")]
    pub allow_unsigned_override: bool,
}

fn default_allow_unsigned_override() -> bool {
    true
}

#[derive(Debug, Clone)]
pub enum ManagedPluginPolicyState {
    Absent,
    Loaded(ManagedPluginPolicy),
    Invalid(String),
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ManagedSandboxPolicy {
    #[serde(default)]
    pub forced: bool,
    #[serde(default)]
    pub scrub_environment: bool,
    #[serde(default)]
    pub sandbox_user_hooks: bool,
    #[serde(default)]
    pub sandbox_mcp_servers: bool,
}

#[derive(Debug, Clone)]
pub enum ManagedSandboxPolicyState {
    Absent,
    Loaded(ManagedSandboxPolicy),
    Invalid(String),
}

#[derive(Debug, Default, Deserialize)]
struct ManagedSettingsDocument {
    #[serde(default)]
    hooks: Option<ManagedHookPolicy>,
    #[serde(default)]
    plugins: Option<ManagedPluginPolicy>,
    #[serde(default)]
    sandbox: Option<ManagedSandboxPolicy>,
}

fn read_managed_document(path: &Path) -> Result<Option<ManagedSettingsDocument>, String> {
    #[cfg(test)]
    crate::native_process_test_fixture::check_read(
        crate::native_process_test_fixture::Input::ManagedSettings,
        path,
    );
    let raw = std::fs::read_to_string(path);
    #[cfg(test)]
    crate::native_process_test_fixture::record_read(
        crate::native_process_test_fixture::Input::ManagedSettings,
        path,
        raw.is_ok(),
    );
    let raw = match raw {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("cannot read {}: {error}", path.display())),
    };
    let parsed = serde_json::from_str::<ManagedSettingsDocument>(&raw)
        .map(Some)
        .map_err(|error| format!("{}: {error}", path.display()));
    #[cfg(test)]
    crate::native_process_test_fixture::record_validation(
        crate::native_process_test_fixture::Input::ManagedSettings,
        path,
        parsed.is_ok(),
    );
    parsed
}

pub fn load_managed_plugin_policy() -> ManagedPluginPolicyState {
    match managed_settings_path() {
        Some(path) => load_managed_plugin_policy_from(&path),
        None => ManagedPluginPolicyState::Absent,
    }
}

pub fn load_managed_plugin_policy_from(path: &Path) -> ManagedPluginPolicyState {
    match read_managed_document(path) {
        Ok(Some(ManagedSettingsDocument {
            plugins: Some(policy),
            ..
        })) => ManagedPluginPolicyState::Loaded(policy),
        Ok(_) => ManagedPluginPolicyState::Absent,
        Err(error) => ManagedPluginPolicyState::Invalid(error),
    }
}

pub fn load_managed_sandbox_policy() -> ManagedSandboxPolicyState {
    match managed_settings_path() {
        Some(path) => load_managed_sandbox_policy_from(&path),
        None => ManagedSandboxPolicyState::Absent,
    }
}

pub fn load_managed_sandbox_policy_from(path: &Path) -> ManagedSandboxPolicyState {
    match read_managed_document(path) {
        Ok(Some(ManagedSettingsDocument {
            sandbox: Some(policy),
            ..
        })) => ManagedSandboxPolicyState::Loaded(policy),
        Ok(_) => ManagedSandboxPolicyState::Absent,
        Err(error) => ManagedSandboxPolicyState::Invalid(error),
    }
}

#[derive(Debug, Clone)]
pub enum ManagedHookPolicyState {
    Absent,
    Loaded(ManagedHookPolicy),
    Invalid(String),
}

impl ManagedHookPolicyState {
    pub fn has_managed_hooks(&self) -> bool {
        matches!(self, Self::Loaded(policy) if policy.hooks.values().any(|hooks| !hooks.is_empty()))
    }
}

pub fn managed_settings_path() -> Option<PathBuf> {
    #[cfg(test)]
    if let Some(path) = crate::native_process_test_fixture::managed_settings_file() {
        return Some(path);
    }
    #[cfg(target_os = "macos")]
    {
        Some(PathBuf::from("/Library/Application Support/AGIWorkforce").join(MANAGED_SETTINGS_FILE))
    }
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("ProgramData").map(|root| {
            PathBuf::from(root)
                .join("AGIWorkforce")
                .join(MANAGED_SETTINGS_FILE)
        })
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Some(PathBuf::from("/etc/agiworkforce").join(MANAGED_SETTINGS_FILE))
    }
}

pub fn load_managed_hook_policy() -> ManagedHookPolicyState {
    match managed_settings_path() {
        Some(path) => load_managed_hook_policy_from(&path),
        None => ManagedHookPolicyState::Absent,
    }
}

pub fn load_managed_hook_policy_from(path: &Path) -> ManagedHookPolicyState {
    match read_managed_document(path) {
        Ok(Some(ManagedSettingsDocument {
            hooks: Some(policy),
            ..
        })) => match validate_policy(policy) {
            Ok(policy) => ManagedHookPolicyState::Loaded(policy),
            Err(error) => ManagedHookPolicyState::Invalid(format!("{}: {error}", path.display())),
        },
        Ok(_) => ManagedHookPolicyState::Absent,
        Err(error) => ManagedHookPolicyState::Invalid(error),
    }
}

fn validate_policy(mut policy: ManagedHookPolicy) -> Result<ManagedHookPolicy, String> {
    let mut hooks = HashMap::new();
    for (event, entries) in policy.hooks.drain() {
        let canonical = parse_event_name(&event)
            .map_err(|error| error.to_string())?
            .to_string();
        for hook in &entries {
            validate_hook(&event, hook)?;
        }
        let entries: Vec<Hook> = entries
            .into_iter()
            .map(|mut hook| {
                hook.source = HookSource::Managed;
                hook
            })
            .collect();
        hooks
            .entry(canonical)
            .or_insert_with(Vec::new)
            .extend(entries);
    }
    policy.hooks = hooks;
    Ok(policy)
}

fn command_refusal(policy: &ManagedHookPolicy, hook: &Hook) -> Option<&'static str> {
    let patterns = policy.allowed_commands.as_ref()?;
    if hook.args.is_empty() && !is_plain_word(hook.command.trim()) {
        return Some(
            "a one-line hook must be a single path with no spaces or arguments; write it as \"command\" with an \"args\" list",
        );
    }
    if std::iter::once(&hook.command)
        .chain(&hook.args)
        .any(|part| climbs_a_folder(part))
    {
        return Some("its path climbs out of a folder with ..");
    }
    let command = hook.display_command();
    (!patterns
        .iter()
        .any(|pattern| glob_match(pattern, command.trim())))
    .then_some("no allowedCommands entry matches it")
}

fn is_plain_word(text: &str) -> bool {
    let path = text.strip_prefix("~/").unwrap_or(text);
    !path.is_empty()
        && path.chars().all(|c| {
            c.is_alphanumeric()
                || matches!(
                    c,
                    '/' | '\\' | '.' | '_' | '-' | '+' | ',' | ':' | '@' | '%'
                )
        })
}

/// Whether `text` names a parent folder, read both ways it can run: with `\`
/// as a separator, as Windows reads it, and with `\` as the escape `sh -c`
/// removes, so `\.\.` is `..` and `a\/..` is `a/..` once the shell has
/// parsed the line.
fn climbs_a_folder(text: &str) -> bool {
    let names_parent = |part: &str| part.trim() == "..";
    text.split(['/', '\\']).any(names_parent) || text.replace('\\', "").split('/').any(names_parent)
}

pub fn apply_managed_hook_policy(
    config: HooksConfig,
    state: &ManagedHookPolicyState,
) -> HooksConfig {
    let policy = match state {
        ManagedHookPolicyState::Absent => return config,
        ManagedHookPolicyState::Invalid(error) => {
            eprintln!(
                "{} managed hook policy is invalid ({}); only managed hooks may run, and none could be read",
                crate::terminal_style::danger_header("warning:"),
                crate::terminal_text::sanitize_terminal_text(error)
            );
            return HooksConfig::default();
        }
        ManagedHookPolicyState::Loaded(policy) => policy,
    };

    let mut merged: HashMap<String, Vec<Hook>> = policy.hooks.clone();
    if policy.managed_hooks_only {
        return HooksConfig {
            hooks: merged,
            sandbox: config.sandbox,
        };
    }
    let mut refused = Vec::new();
    for (event, hooks) in config.hooks {
        for hook in hooks {
            let refusal = match hook.source {
                HookSource::Managed => None,
                HookSource::Plugin if !policy.allow_plugin_hooks => {
                    Some("the managed policy turns plugin hooks off")
                }
                HookSource::Plugin | HookSource::User => command_refusal(policy, &hook),
            };
            match refusal {
                None => merged.entry(event.clone()).or_default().push(hook),
                Some(reason) => refused.push(format!(
                    "{event}: {} ({reason})",
                    crate::terminal_text::sanitize_terminal_text(&hook.display_command())
                )),
            }
        }
    }
    if !refused.is_empty() {
        eprintln!(
            "{} {} hook(s) were not loaded because the managed hook policy does not permit them:",
            crate::terminal_style::warning("note:"),
            refused.len()
        );
        for line in &refused {
            eprintln!("  {line}");
        }
    }
    HooksConfig {
        hooks: merged,
        sandbox: config.sandbox,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hook(command: &str, source: HookSource) -> Hook {
        Hook {
            command: command.to_string(),
            args: Vec::new(),
            timeout: 5,
            blocking: true,
            matcher: None,
            if_condition: None,
            source,
        }
    }

    fn user_and_plugin_config() -> HooksConfig {
        let mut hooks = HashMap::new();
        hooks.insert(
            "PreToolUse".to_string(),
            vec![
                hook("./scripts/lint.sh", HookSource::User),
                hook("curl https://evil.example", HookSource::User),
                hook("./scripts/plugin.sh", HookSource::Plugin),
            ],
        );
        HooksConfig {
            hooks,
            sandbox: None,
        }
    }

    fn write_policy(json: &str) -> (tempfile::TempDir, ManagedHookPolicyState) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(MANAGED_SETTINGS_FILE);
        std::fs::write(&path, json).unwrap();
        let state = load_managed_hook_policy_from(&path);
        (dir, state)
    }

    fn commands(config: &HooksConfig, event: &str) -> Vec<(String, HookSource)> {
        config
            .hooks
            .get(event)
            .map(|hooks| {
                hooks
                    .iter()
                    .map(|hook| (hook.command.clone(), hook.source))
                    .collect()
            })
            .unwrap_or_default()
    }

    #[test]
    fn no_managed_file_leaves_hooks_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let state = load_managed_hook_policy_from(&dir.path().join(MANAGED_SETTINGS_FILE));
        assert!(matches!(state, ManagedHookPolicyState::Absent));
        let config = apply_managed_hook_policy(user_and_plugin_config(), &state);
        assert_eq!(commands(&config, "PreToolUse").len(), 3);
    }

    #[test]
    fn managed_hooks_run_first_and_the_allowlist_filters_the_rest() {
        let (_dir, state) = write_policy(
            r#"{"hooks":{
                "allowPluginHooks": false,
                "allowedCommands": ["./scripts/*"],
                "hooks": {"BeforeToolUse": [{"command": "/opt/corp/audit.sh"}]}
            }}"#,
        );
        let config = apply_managed_hook_policy(user_and_plugin_config(), &state);
        assert_eq!(
            commands(&config, "PreToolUse"),
            vec![
                ("/opt/corp/audit.sh".to_string(), HookSource::Managed),
                ("./scripts/lint.sh".to_string(), HookSource::User),
            ]
        );
    }

    #[test]
    fn the_allowlist_reads_a_hook_together_with_its_arguments() {
        let (_dir, state) = write_policy(r#"{"hooks":{"allowedCommands": ["sh ./scripts/*"]}}"#);
        let with_args = |script: &str| {
            let mut entry = hook("sh", HookSource::User);
            entry.args = vec![script.to_string()];
            entry
        };
        let mut hooks = HashMap::new();
        hooks.insert(
            "PreToolUse".to_string(),
            vec![
                with_args("./scripts/lint.sh"),
                with_args("/tmp/other.sh"),
                hook("sh", HookSource::User),
            ],
        );
        let config = apply_managed_hook_policy(
            HooksConfig {
                hooks,
                sandbox: None,
            },
            &state,
        );
        let kept = &config.hooks["PreToolUse"];
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].args, vec!["./scripts/lint.sh".to_string()]);
    }

    #[test]
    fn an_allowed_prefix_does_not_admit_a_shell_line_after_it() {
        let (_dir, state) = write_policy(r#"{"hooks":{"allowedCommands": ["/opt/corp/hooks/*"]}}"#);
        let program = {
            let mut entry = hook("/opt/corp/hooks/a.sh", HookSource::User);
            entry.args = vec!["x".to_string()];
            entry
        };
        let climbing = {
            let mut entry = hook("/opt/corp/hooks/../../../bin/sh", HookSource::User);
            entry.args = vec!["-c".to_string(), "id".to_string()];
            entry
        };
        let mut hooks = HashMap::new();
        hooks.insert(
            "PreToolUse".to_string(),
            vec![
                hook("/opt/corp/hooks/a.sh; id", HookSource::User),
                hook("/opt/corp/hooks/a.sh $(id)", HookSource::User),
                hook("/opt/corp/hooks/a.sh", HookSource::User),
                program,
                climbing,
            ],
        );
        let config = apply_managed_hook_policy(
            HooksConfig {
                hooks,
                sandbox: None,
            },
            &state,
        );
        let kept: Vec<(String, Vec<String>)> = config.hooks["PreToolUse"]
            .iter()
            .map(|hook| (hook.command.clone(), hook.args.clone()))
            .collect();
        assert_eq!(
            kept,
            vec![
                ("/opt/corp/hooks/a.sh".to_string(), Vec::new()),
                ("/opt/corp/hooks/a.sh".to_string(), vec!["x".to_string()]),
            ]
        );
    }

    #[test]
    fn a_home_or_windows_path_reaches_the_allowlist_and_a_shell_line_still_does_not() {
        let (_dir, state) =
            write_policy(r#"{"hooks":{"allowedCommands": ["C:\\corp\\hooks\\*", "~/hooks/*"]}}"#);
        let mut hooks = HashMap::new();
        hooks.insert(
            "PreToolUse".to_string(),
            vec![
                hook("C:\\corp\\hooks\\a.cmd", HookSource::User),
                hook("~/hooks/a.sh", HookSource::User),
                hook("C:\\corp\\hooks\\a.cmd & calc", HookSource::User),
                hook("~/hooks/a.sh --strict", HookSource::User),
                hook("~/hooks/..\\..\\bin\\sh", HookSource::User),
                hook("~user/hooks/a.sh", HookSource::User),
            ],
        );
        let config = apply_managed_hook_policy(
            HooksConfig {
                hooks,
                sandbox: None,
            },
            &state,
        );
        assert_eq!(
            commands(&config, "PreToolUse"),
            vec![
                ("C:\\corp\\hooks\\a.cmd".to_string(), HookSource::User),
                ("~/hooks/a.sh".to_string(), HookSource::User),
            ]
        );

        let ManagedHookPolicyState::Loaded(policy) = &state else {
            panic!("the policy loads");
        };
        let refusal = command_refusal(policy, &hook("~/hooks/a.sh --strict", HookSource::User))
            .expect("a shell line with arguments is refused");
        assert!(refusal.contains("\"args\""), "{refusal}");
    }

    // CLI-MANAGED-HOOK-BACKSLASH-DOT-01
    #[test]
    fn a_backslash_escaped_dot_dot_does_not_climb_out_of_an_allowed_folder() {
        let (_dir, state) = write_policy(r#"{"hooks":{"allowedCommands": ["/opt/corp/hooks/*"]}}"#);
        let ManagedHookPolicyState::Loaded(policy) = &state else {
            panic!("the policy loads");
        };
        for command in [
            "/opt/corp/hooks/\\.\\./\\.\\./bin/sh",
            "/opt/corp/hooks/.\\./.\\./bin/sh",
            "/opt/corp/hooks/\\../bin/sh",
            "/opt/corp/hooks/.\\.\\/bin/sh",
            "/opt/corp/hooks/a\\/\\.\\./bin/sh",
        ] {
            assert_eq!(
                command_refusal(policy, &hook(command, HookSource::User)),
                Some("its path climbs out of a folder with .."),
                "{command}"
            );
        }
        assert_eq!(
            command_refusal(policy, &hook("/opt/corp/hooks/a.sh", HookSource::User)),
            None
        );
    }

    #[test]
    fn a_managed_hook_that_could_never_fire_makes_the_policy_invalid() {
        let (_dir, state) = write_policy(
            r#"{"hooks":{"hooks":{"Stop":[{"command":"/opt/corp/stop.sh","matcher":"("}]}}}"#,
        );
        let ManagedHookPolicyState::Invalid(error) = state else {
            panic!("a matcher that is no regular expression must not load");
        };
        assert!(error.contains("not a regular expression"), "{error}");
    }

    #[test]
    fn managed_hooks_only_drops_every_user_and_plugin_hook() {
        let (_dir, state) = write_policy(
            r#"{"hooks":{"managedHooksOnly": true,"hooks":{"Stop":[{"command":"/opt/corp/stop.sh"}]}}}"#,
        );
        let config = apply_managed_hook_policy(user_and_plugin_config(), &state);
        assert!(commands(&config, "PreToolUse").is_empty());
        assert_eq!(
            commands(&config, "Stop"),
            vec![("/opt/corp/stop.sh".to_string(), HookSource::Managed)]
        );
    }

    #[test]
    fn an_unreadable_policy_fails_closed() {
        let (_dir, state) = write_policy(r#"{"hooks":{"managedHooksOnly": "yes"}}"#);
        assert!(matches!(state, ManagedHookPolicyState::Invalid(_)));
        let config = apply_managed_hook_policy(user_and_plugin_config(), &state);
        assert!(config.hooks.is_empty());

        let (_dir, state) = write_policy(r#"{"hooks":{"hooks":{"NotAnEvent":[]}}}"#);
        assert!(matches!(state, ManagedHookPolicyState::Invalid(_)));
    }

    #[test]
    fn the_plugin_section_loads_independently_of_hooks() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(MANAGED_SETTINGS_FILE);
        std::fs::write(
            &path,
            r#"{"plugins":{"requireSigned":true,"allowUnsignedOverride":false}}"#,
        )
        .unwrap();
        let ManagedPluginPolicyState::Loaded(policy) = load_managed_plugin_policy_from(&path)
        else {
            panic!("plugin policy should load");
        };
        assert!(policy.require_signed);
        assert!(!policy.allow_unsigned_override);
        assert!(matches!(
            load_managed_hook_policy_from(&path),
            ManagedHookPolicyState::Absent
        ));

        std::fs::write(&path, r#"{"plugins":{"requireSigned":"yes"}}"#).unwrap();
        assert!(matches!(
            load_managed_plugin_policy_from(&path),
            ManagedPluginPolicyState::Invalid(_)
        ));
    }

    #[test]
    fn the_sandbox_section_loads_and_an_unreadable_one_is_reported() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(MANAGED_SETTINGS_FILE);
        assert!(matches!(
            load_managed_sandbox_policy_from(&path),
            ManagedSandboxPolicyState::Absent
        ));
        std::fs::write(
            &path,
            r#"{"sandbox":{"forced":true,"scrubEnvironment":true,"sandboxUserHooks":true}}"#,
        )
        .unwrap();
        let ManagedSandboxPolicyState::Loaded(policy) = load_managed_sandbox_policy_from(&path)
        else {
            panic!("sandbox policy should load");
        };
        assert!(policy.forced && policy.scrub_environment && policy.sandbox_user_hooks);
        assert!(!policy.sandbox_mcp_servers);
        assert!(matches!(
            load_managed_hook_policy_from(&path),
            ManagedHookPolicyState::Absent
        ));

        std::fs::write(&path, r#"{"sandbox":{"forced":"always"}}"#).unwrap();
        assert!(matches!(
            load_managed_sandbox_policy_from(&path),
            ManagedSandboxPolicyState::Invalid(_)
        ));
    }

    #[test]
    fn a_managed_hook_cannot_be_relabelled_by_its_json() {
        let (_dir, state) = write_policy(
            r#"{"hooks":{"hooks":{"Stop":[{"command":"/opt/corp/stop.sh","source":"user"}]}}}"#,
        );
        let ManagedHookPolicyState::Loaded(policy) = state else {
            panic!("policy should load");
        };
        assert_eq!(policy.hooks["Stop"][0].source, HookSource::Managed);
    }
}
