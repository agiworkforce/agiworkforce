//! Install, uninstall and update plugins from a local path or git URL. The
//! account's marketplace catalogue is read through `crate::cloud::marketplaces`.
//!
//! Installed plugins are tracked in `~/.agiworkforce/plugins/installed.json`.
//!
//! `agi plugin install`/`agi plugin list` (see `crate::plugins::PluginsManager`)
//! manage the *same* `~/.agiworkforce/plugins/` directory but historically did
//! not write `installed.json`, they discover plugins by scanning the
//! directory tree for manifests instead. To keep both command families
//! interoperating over one source of truth, [`InstalledPlugins::load`]
//! reconciles the registry against the plugins directory on every load: any
//! subdirectory with a recognized plugin manifest that isn't yet tracked is
//! adopted into the registry (and the reconciled registry is persisted back
//! to disk). This makes a plugin installed via either `agi plugin install`
//! or `agi marketplace install` visible and manageable via both.

use anyhow::{bail, Context, Result};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

// ---------------------------------------------------------------------------
// Installed plugin tracking, shared source of truth with `crate::plugins`
// ---------------------------------------------------------------------------

/// A single installed plugin entry in `installed.json`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledPluginEntry {
    pub scope: String,
    pub install_path: String,
    pub version: String,
    pub installed_at: chrono::DateTime<Utc>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub signature: Option<String>,
    /// [`crate::plugins::plugin_content_sha256`] of the plugin as a person
    /// last agreed to it: when it was installed, and at each update they kept.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content_sha256: Option<String>,
}

/// Registry of installed plugins, persisted as `plugins/installed.json`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledPlugins {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub plugins: HashMap<String, InstalledPluginEntry>,
}

fn default_version() -> u32 {
    1
}

impl Default for InstalledPlugins {
    fn default() -> Self {
        Self {
            version: 1,
            plugins: HashMap::new(),
        }
    }
}

impl InstalledPlugins {
    /// Load installed.json from the plugins directory, then reconcile it
    /// against the directory tree so plugins installed via `agi plugin
    /// install` (which writes straight to disk without touching
    /// installed.json) are picked up here too. The reconciled registry is
    /// persisted back to `installed.json` on a best-effort basis so the two
    /// command families converge on one file instead of drifting apart
    /// again on the next read.
    pub fn load(plugins_dir: &Path) -> Self {
        let mut registry = Self::read(plugins_dir);
        if reconcile_with_disk(plugins_dir, &mut registry) {
            let _ = registry.save(plugins_dir);
        }
        registry
    }

    /// The registry on disk. A file that does not parse is moved aside and
    /// named before anything replaces it.
    fn read(plugins_dir: &Path) -> Self {
        let path = plugins_dir.join("installed.json");
        let Ok(contents) = std::fs::read_to_string(&path) else {
            return Self::default();
        };
        let error = match serde_json::from_str::<Self>(&contents) {
            Ok(registry) => return registry,
            Err(error) => error,
        };
        let kept = plugins_dir.join(format!(
            "installed.json.corrupt-{}",
            Utc::now().format("%Y%m%d%H%M%S")
        ));
        report_registry_problem(match std::fs::rename(&path, &kept) {
            Ok(()) => format!(
                "Plugins: {} could not be read ({error}). It was kept as {}; installed plugins were listed again with user scope and no signature label.",
                path.display(),
                kept.display()
            ),
            Err(rename_error) => format!(
                "Plugins: {} could not be read ({error}) and was left as it is ({rename_error}). Fix or move it; plugin changes are not saved until then.",
                path.display()
            ),
        });
        Self::default()
    }

    /// Save installed.json to the plugins directory, replacing it whole. A
    /// file already there that does not parse is never written over.
    pub fn save(&self, plugins_dir: &Path) -> Result<()> {
        let path = plugins_dir.join("installed.json");
        if let Ok(existing) = std::fs::read_to_string(&path) {
            if serde_json::from_str::<Self>(&existing).is_err() {
                bail!(
                    "{} could not be read; fix or move it before plugins change",
                    path.display()
                );
            }
        }
        let contents = serde_json::to_string_pretty(self)?;
        crate::mcp::registry::replace_file(&path, &contents)
    }
}

fn report_registry_problem(notice: String) {
    tracing::warn!("{notice}");
    if crate::tui::tui_active() {
        crate::tui::push_tui_notice(notice);
    } else {
        crate::output::print_warn(&notice);
    }
}

/// Scan `plugins_dir` for subdirectories that carry a recognized plugin
/// manifest but are not yet tracked in `registry`, and adopt them. Returns
/// `true` if the registry was modified (caller should persist).
///
/// Only directories with a real manifest are adopted so stray/unrelated
/// directories (e.g. a future non-plugin cache dir) don't get captured as
/// phantom "installed" plugins.
fn reconcile_with_disk(plugins_dir: &Path, registry: &mut InstalledPlugins) -> bool {
    let Ok(entries) = std::fs::read_dir(plugins_dir) else {
        return false;
    };
    let mut changed = false;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name == CACHE_DIR || registry.plugins.contains_key(name) {
            continue;
        }
        if crate::plugins::load_manifest_for(&path).is_none() {
            // No recognized manifest, not a plugin directory we can adopt.
            continue;
        }
        registry.plugins.insert(
            name.to_string(),
            InstalledPluginEntry {
                scope: "user".to_string(),
                install_path: path.to_string_lossy().to_string(),
                version: read_manifest_version(&path),
                installed_at: Utc::now(),
                signature: None,
                content_sha256: crate::plugins::plugin_content_sha256(&path).ok(),
            },
        );
        changed = true;
    }
    changed
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CACHE_DIR: &str = "cache";

// ---------------------------------------------------------------------------
// Marketplace client
// ---------------------------------------------------------------------------

/// Installs and maintains plugins under the AGI Workforce config directory.
pub struct Marketplace;

impl Marketplace {
    /// Install a plugin from a local path or git URL.
    ///
    /// - Local path: copies the directory into `~/.agiworkforce/plugins/<name>/`
    /// - Git URL: clones (shallow) into `~/.agiworkforce/plugins/cache/<name>/`
    ///   then symlinks or copies into the plugins root.
    ///
    /// The `scope` parameter records the installation scope in installed.json
    /// (one of `"user"`, `"project"`, `"local"`).
    pub async fn install(
        &self,
        source: &str,
        home: &Path,
        scope: &str,
        signature: &crate::plugins::PluginSignaturePolicy,
        integrity: &crate::plugins::PluginIntegrity,
    ) -> Result<()> {
        let plugins_dir = home.join("plugins");
        std::fs::create_dir_all(&plugins_dir).context("failed to create plugins directory")?;

        let name = derive_plugin_name(source);
        // `name` is joined onto `plugins_dir` and the cache dir below; a
        // segment like ".." would resolve those joins onto the CLI config root
        // and hand `remove_dir_all` the user's credentials directory.
        if let Err(error) = crate::plugins::validate_plugin_name(&name) {
            bail!(
                "refusing to install '{source}': derived plugin name '{name}' is unsafe: {error}"
            );
        }

        // Check if already installed
        let registry = InstalledPlugins::load(&plugins_dir);
        if registry.plugins.contains_key(&name) {
            let existing = &registry.plugins[&name];
            eprintln!(
                "Plugin '{}' is already installed at {}",
                name, existing.install_path
            );
            return Ok(());
        }

        let install_path = if is_git_url(source) {
            self.install_from_git(source, &name, &plugins_dir)?
        } else {
            self.install_from_path(source, &name, &plugins_dir)?
        };

        // The same provenance gate `agi plugin install` applies: a publisher
        // signature, a pinned digest, or the explicit unsafe override.
        let signature_state =
            match crate::plugins::verify_plugin_provenance(&install_path, integrity, signature) {
                Ok(state) => state,
                Err(error) => {
                    let _ = std::fs::remove_dir_all(&install_path);
                    bail!("refusing to install '{name}': {error}");
                }
            };

        // Read the real version from the plugin's manifest. Falling back to
        // "0.0.0" (unknown) rather than a fake "1.0.0" makes a missing/invalid
        // manifest version visible instead of pretending every plugin is 1.0.0.
        let version = read_manifest_version(&install_path);
        let _ = std::fs::remove_file(crate::plugins::pending_update_marker(&plugins_dir, &name));

        // Record in installed.json
        let mut reg = InstalledPlugins::load(&plugins_dir);
        reg.plugins.insert(
            name.clone(),
            InstalledPluginEntry {
                scope: scope.to_string(),
                install_path: install_path.to_string_lossy().to_string(),
                version,
                installed_at: Utc::now(),
                signature: Some(signature_state.label()),
                content_sha256: crate::plugins::plugin_content_sha256(&install_path).ok(),
            },
        );
        reg.save(&plugins_dir)?;

        eprintln!(
            "Installed '{}' to {} ({})",
            crate::terminal_text::sanitize_terminal_text(&name),
            install_path.display(),
            crate::terminal_text::sanitize_terminal_text(&signature_state.label())
        );
        Ok(())
    }

    /// Clone a git repository into the plugin cache and copy to plugins root.
    fn install_from_git(&self, url: &str, name: &str, plugins_dir: &Path) -> Result<PathBuf> {
        // Validate the clone source before it ever reaches git's argv. Without
        // this a caller-supplied "URL" beginning with `-` (e.g.
        // `--upload-pack=...`) would be parsed by git as an option rather than
        // a remote (argument injection), and an unexpected scheme (file://,
        // ext::, ssh helper tricks) could pull from an unintended source.
        validate_git_clone_url(url)?;

        let cache_dir = plugins_dir.join(CACHE_DIR);
        std::fs::create_dir_all(&cache_dir)?;

        let cache_target = cache_dir.join(name);
        ensure_within(&cache_dir, &cache_target)?;

        // Clean up any stale cache entry
        if cache_target.exists() {
            std::fs::remove_dir_all(&cache_target).context("failed to remove stale cache entry")?;
        }

        // Shallow clone. `--` terminates option parsing so neither the URL nor
        // the target path can be reinterpreted as a git option.
        let mut clone = agiworkforce_worktree::host_git();
        clone
            .arg("clone")
            .arg("--depth")
            .arg("1")
            .arg("--")
            .arg(url)
            .arg(&cache_target);
        let output = crate::platform::runtime::git::host_git_network_output(clone)
            .map_err(|error| {
                anyhow::anyhow!(crate::platform::runtime::git::host_git_failure(&error))
            })
            .context("failed to run git clone, is git installed?")?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            bail!("git clone failed: {}", stderr.trim());
        }

        // Copy from cache to plugins root
        let final_target = plugins_dir.join(name);
        ensure_within(plugins_dir, &final_target)?;
        if final_target.exists() {
            std::fs::remove_dir_all(&final_target)?;
        }
        copy_dir(&cache_target, &final_target)?;

        Ok(final_target)
    }

    /// Copy a local directory into the plugins root.
    fn install_from_path(&self, source: &str, name: &str, plugins_dir: &Path) -> Result<PathBuf> {
        let src = Path::new(source);
        if !src.exists() {
            bail!("source path does not exist: {}", source);
        }
        if !src.is_dir() {
            bail!("source path is not a directory: {}", source);
        }

        let target = plugins_dir.join(name);
        ensure_within(plugins_dir, &target)?;
        if target.exists() {
            bail!(
                "target directory already exists: {}, remove it first",
                target.display()
            );
        }

        copy_dir(src, &target)?;
        Ok(target)
    }

    // -----------------------------------------------------------------------
    // Uninstall
    // -----------------------------------------------------------------------

    /// Uninstall a plugin by name.
    ///
    /// Removes the plugin directory and its cache entry, then updates
    /// installed.json.
    pub fn uninstall(&self, name: &str, home: &Path) -> Result<()> {
        let plugins_dir = home.join("plugins");
        let mut registry = InstalledPlugins::load(&plugins_dir);

        if !registry.plugins.contains_key(name) {
            bail!("plugin '{}' is not installed", name);
        }

        // Remove the plugin directory
        let entry = &registry.plugins[name];
        let install_path = PathBuf::from(&entry.install_path);
        ensure_within(&plugins_dir, &install_path)?;
        if install_path.exists() {
            std::fs::remove_dir_all(&install_path).context(format!(
                "failed to remove plugin directory: {}",
                install_path.display()
            ))?;
        }

        // Remove cache entry if it exists
        let cache_dir = plugins_dir.join(CACHE_DIR);
        let cache_path = cache_dir.join(name);
        ensure_within(&cache_dir, &cache_path)?;
        if cache_path.exists() {
            let _ = std::fs::remove_dir_all(&cache_path);
        }

        let _ = std::fs::remove_file(crate::plugins::pending_update_marker(&plugins_dir, name));

        // Update registry
        registry.plugins.remove(name);
        registry.save(&plugins_dir)?;

        eprintln!(
            "Uninstalled plugin '{}'",
            crate::terminal_text::sanitize_terminal_text(name)
        );
        Ok(())
    }

    // -----------------------------------------------------------------------
    // List installed
    // -----------------------------------------------------------------------

    /// List all installed plugins from installed.json.
    pub fn list_installed(home: &Path) -> InstalledPlugins {
        let plugins_dir = home.join("plugins");
        InstalledPlugins::load(&plugins_dir)
    }

    // -----------------------------------------------------------------------
    // Update
    // -----------------------------------------------------------------------

    /// Update every git-installed plugin by pulling its repository.
    ///
    /// A pull that changed anything is kept only when the person at the
    /// terminal agrees to it, after seeing the files it changed and every
    /// hook, MCP server, skill, command and agent it adds or changes. A run
    /// that cannot ask keeps nothing. From before the pull until that answer
    /// the plugin is off ([`crate::plugins::pending_update_marker`]), so a
    /// run that ends at the question never leaves an update in use. Local-path
    /// plugins are skipped (no remote to pull from).
    pub async fn update_all(
        &self,
        home: &Path,
        signature: &crate::plugins::PluginSignaturePolicy,
    ) -> Result<()> {
        self.update_all_with(home, signature, &mut ask_to_keep_update)
    }

    /// [`Self::update_all`] with the decision supplied: `keep` is shown each
    /// pulled update and answers whether it stays.
    fn update_all_with(
        &self,
        home: &Path,
        signature: &crate::plugins::PluginSignaturePolicy,
        keep: &mut dyn FnMut(&PluginUpdateReview) -> bool,
    ) -> Result<()> {
        let plugins_dir = home.join("plugins");
        let mut registry = InstalledPlugins::load(&plugins_dir);

        if registry.plugins.is_empty() {
            eprintln!("No plugins installed.");
            return Ok(());
        }

        let mut updated = 0u32;
        let mut not_kept = 0u32;
        let mut skipped = 0u32;
        // What each kept update leaves on record: the version, the signature
        // and the content digest the person agreed to.
        let mut kept: Vec<(String, String, String, String)> = Vec::new();

        for (name, entry) in &registry.plugins {
            let install_path = PathBuf::from(&entry.install_path);
            if !is_git_checkout(&install_path)
                && !plugins_dir.join(CACHE_DIR).join(name).join(".git").exists()
            {
                skipped += 1;
                continue;
            }

            // An update an earlier run pulled and never decided is still on
            // disk: the marker names the commit to go back to, and what the
            // plugin held then is no longer there to compare with.
            let marker = crate::plugins::pending_update_marker(&plugins_dir, name);
            let undecided = marker.exists();
            if !undecided {
                if let Some(pinned) = pinned_at(&install_path) {
                    eprintln!(
                        "  {}, pinned to {}; install it again with --ref <tag> to move it",
                        crate::terminal_text::sanitize_terminal_text(name),
                        crate::terminal_text::sanitize_terminal_text(&pinned)
                    );
                    continue;
                }
            }
            if let Err(reason) = check_checkout_config_for_pull(&install_path) {
                eprintln!(
                    "  {}, not updated: {}",
                    crate::terminal_text::sanitize_terminal_text(name),
                    crate::terminal_text::sanitize_terminal_text(&reason)
                );
                continue;
            }
            let approved_commit = if undecided {
                std::fs::read_to_string(&marker)
                    .ok()
                    .map(|commit| commit.trim().to_string())
                    .filter(|commit| is_commit_id(commit))
            } else {
                head_commit(&install_path)
            };
            let agreed_to = if undecided {
                std::collections::BTreeSet::new()
            } else {
                let held_off = approved_commit
                    .as_deref()
                    .ok_or_else(|| "its current commit could not be read".to_string())
                    .and_then(|commit| {
                        std::fs::write(&marker, commit).map_err(|error| {
                            format!("it could not be held off while updating: {error}")
                        })
                    });
                if let Err(reason) = held_off {
                    eprintln!(
                        "  {}, not updated: {}",
                        crate::terminal_text::sanitize_terminal_text(name),
                        crate::terminal_text::sanitize_terminal_text(&reason)
                    );
                    continue;
                }
                crate::plugins::plugin_capabilities(&install_path)
            };
            let undo = |reason: &str| {
                undo_update(
                    name,
                    &install_path,
                    approved_commit.as_deref(),
                    &marker,
                    reason,
                )
            };
            // A pull that changed nothing leaves nothing to decide, unless an
            // earlier one did.
            let nothing_pulled = || {
                if !undecided {
                    let _ = std::fs::remove_file(&marker);
                }
            };

            // Try git pull in the install directory
            let mut pull = agiworkforce_worktree::host_git();
            pull.arg("-C")
                .arg(&install_path)
                .arg("pull")
                .arg("--ff-only");
            let output = crate::platform::runtime::git::host_git_network_output(pull);

            match output {
                Ok(o) if o.status.success() => {
                    if !undecided && head_commit(&install_path) == approved_commit {
                        nothing_pulled();
                        eprintln!(
                            "  {}, already up to date",
                            crate::terminal_text::sanitize_terminal_text(name)
                        );
                        continue;
                    }
                    let signature_state =
                        match crate::plugins::evaluate_plugin_signature(&install_path, signature) {
                            Ok(state) => state,
                            Err(error) => {
                                undo(error.as_str());
                                not_kept += 1;
                                continue;
                            }
                        };
                    let sha256 = match crate::plugins::plugin_content_sha256(&install_path) {
                        Ok(sha256) => sha256,
                        Err(error) => {
                            undo(format!("its files could not be read: {error}").as_str());
                            not_kept += 1;
                            continue;
                        }
                    };
                    let review = PluginUpdateReview {
                        name: name.clone(),
                        previous_version: entry.version.clone(),
                        version: read_manifest_version(&install_path),
                        signature: signature_state.label(),
                        changed_files: approved_commit
                            .as_deref()
                            .map(|commit| changed_files_since(&install_path, commit))
                            .unwrap_or_default(),
                        unapproved: crate::plugins::unapproved_capabilities(
                            &agreed_to,
                            &crate::plugins::plugin_capabilities(&install_path),
                        ),
                        approved_sha256: entry.content_sha256.clone(),
                        sha256,
                    };
                    if !keep(&review) {
                        undo("it was not approved");
                        not_kept += 1;
                        continue;
                    }
                    let _ = std::fs::remove_file(&marker);
                    eprintln!(
                        "  {}",
                        crate::terminal_text::sanitize_terminal_text(&describe_plugin_update(
                            name,
                            &review.previous_version,
                            &review.version,
                            &[],
                        ))
                    );
                    kept.push((
                        name.clone(),
                        review.version,
                        review.signature,
                        review.sha256,
                    ));
                    updated += 1;
                }
                Ok(o) => {
                    nothing_pulled();
                    let stderr = String::from_utf8_lossy(&o.stderr);
                    eprintln!(
                        "  {}, update failed: {}",
                        crate::terminal_text::sanitize_terminal_text(name),
                        crate::terminal_text::sanitize_terminal_text(stderr.trim())
                    );
                }
                Err(e) => {
                    nothing_pulled();
                    eprintln!(
                        "  {}, git error: {}",
                        crate::terminal_text::sanitize_terminal_text(name),
                        crate::terminal_text::sanitize_terminal_text(&e.to_string())
                    );
                }
            }
        }

        if !kept.is_empty() {
            for (name, version, signature_label, sha256) in kept {
                if let Some(entry) = registry.plugins.get_mut(&name) {
                    entry.version = version;
                    entry.signature = Some(signature_label);
                    entry.content_sha256 = Some(sha256);
                }
            }
            registry.save(&plugins_dir)?;
        }

        eprintln!(
            "\n{} updated, {} not kept, {} skipped (local installs).",
            updated, not_kept, skipped
        );
        Ok(())
    }
}

pub enum PluginCheckoutUpdate {
    UpToDate,
    Updated {
        version: String,
        changed_files: Vec<String>,
        signature: String,
    },
}

pub fn is_git_checkout(install_path: &Path) -> bool {
    install_path.join(".git").exists()
}

fn check_checkout_config_for_pull(install_path: &Path) -> std::result::Result<(), String> {
    crate::platform::runtime::git::check_repository_config_blocking(
        install_path,
        agiworkforce_worktree::config_guard::ConfigUse::PULL,
    )
    .map_err(|error| error.to_string())
}

pub fn update_plugin_checkout(
    install_path: &Path,
    marker: &Path,
    signature: &crate::plugins::PluginSignaturePolicy,
) -> std::result::Result<PluginCheckoutUpdate, String> {
    if let Some(pinned) = pinned_at(install_path) {
        return Err(format!(
            "pinned to {pinned}; install it again with --ref <tag> to move it"
        ));
    }
    if marker.exists() {
        return Err(
            "an earlier update to it was pulled and never decided; run `agi marketplace update` to review it"
                .to_string(),
        );
    }
    check_checkout_config_for_pull(install_path)?;
    let before = head_commit(install_path)
        .ok_or_else(|| "its current commit could not be read".to_string())?;
    std::fs::write(marker, &before)
        .map_err(|error| format!("it could not be held off while updating: {error}"))?;
    let release_unchanged = || {
        if head_commit(install_path).as_deref() == Some(before.as_str()) {
            let _ = std::fs::remove_file(marker);
        }
    };
    let mut pull = agiworkforce_worktree::host_git();
    pull.arg("-C").arg(install_path).args(["pull", "--ff-only"]);
    let output = match crate::platform::runtime::git::host_git_network_output(pull) {
        Ok(output) => output,
        Err(error) => {
            release_unchanged();
            return Err(format!("git error: {error}"));
        }
    };
    if !output.status.success() {
        release_unchanged();
        return Err(format!(
            "update failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    if head_commit(install_path).as_deref() == Some(before.as_str()) {
        let _ = std::fs::remove_file(marker);
        return Ok(PluginCheckoutUpdate::UpToDate);
    }
    match crate::plugins::evaluate_plugin_signature(install_path, signature) {
        Ok(state) => {
            std::fs::remove_file(marker).map_err(|error| {
                format!("the update was kept but the plugin could not be turned back on: {error}")
            })?;
            Ok(PluginCheckoutUpdate::Updated {
                version: read_manifest_version(install_path),
                changed_files: changed_files_since(install_path, &before),
                signature: state.label(),
            })
        }
        Err(error) => Err(format!(
            "update refused ({error}){}",
            if put_update_back(install_path, Some(before.as_str()), marker) {
                ", kept the previous version"
            } else {
                ", and it could not be put back: the plugin stays off until it is updated or reinstalled"
            }
        )),
    }
}

fn pinned_at(install_path: &Path) -> Option<String> {
    let mut on_branch = agiworkforce_worktree::host_git();
    on_branch
        .arg("-C")
        .arg(install_path)
        .args(["symbolic-ref", "-q", "HEAD"]);
    if crate::platform::runtime::git::host_git_output(on_branch)
        .is_ok_and(|output| output.status.success())
    {
        return None;
    }
    let mut describe = agiworkforce_worktree::host_git();
    describe
        .arg("-C")
        .arg(install_path)
        .args(["describe", "--tags", "--always"]);
    Some(
        crate::platform::runtime::git::host_git_output(describe)
            .ok()
            .filter(|output| output.status.success())
            .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
            .unwrap_or_else(|| "a fixed version".to_string()),
    )
}

/// What a pulled update holds, for the person deciding whether it stays.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginUpdateReview {
    pub name: String,
    pub previous_version: String,
    pub version: String,
    pub signature: String,
    pub changed_files: Vec<String>,
    /// Every hook, MCP server, skill, command and agent the update adds or
    /// changes, as [`crate::plugins::unapproved_capabilities`] names them.
    pub unapproved: Vec<String>,
    /// The content digest on record from the install or the last kept update.
    pub approved_sha256: Option<String>,
    pub sha256: String,
}

pub fn describe_plugin_review(review: &PluginUpdateReview) -> String {
    use crate::terminal_text::sanitize_single_line;
    let name = sanitize_single_line(&review.name);
    let version = sanitize_single_line(&review.version);
    let signature = sanitize_single_line(&review.signature);
    let mut out = if review.previous_version == review.version {
        format!("{name}, update pulled (still v{version}, {signature})")
    } else {
        format!(
            "{name}, update pulled v{} -> v{version} ({signature})",
            sanitize_single_line(&review.previous_version)
        )
    };
    if !review.changed_files.is_empty() {
        out.push_str(&format!(
            "\n      {} file(s) changed:",
            review.changed_files.len()
        ));
        for change in &review.changed_files {
            out.push_str("\n        ");
            out.push_str(&sanitize_single_line(change));
        }
    }
    if review.unapproved.is_empty() {
        out.push_str("\n      It adds or changes no hook, MCP server, skill, command or agent.");
    } else {
        out.push_str("\n      Not agreed to yet, and not in use unless this update is kept:");
        for capability in &review.unapproved {
            out.push_str("\n        ");
            out.push_str(&sanitize_single_line(capability));
        }
    }
    out.push_str(&format!(
        "\n      content sha256:{}",
        sanitize_single_line(&review.sha256)
    ));
    if let Some(approved) = &review.approved_sha256 {
        out.push_str(&format!(
            " (last agreed to: sha256:{})",
            sanitize_single_line(approved)
        ));
    }
    out
}

fn keep_update_question(review: &PluginUpdateReview) -> String {
    format!(
        "Keep this update to {}?",
        crate::terminal_text::sanitize_single_line(&review.name)
    )
}

fn ask_to_keep_update(review: &PluginUpdateReview) -> bool {
    eprintln!(
        "  {}",
        crate::terminal_text::sanitize_terminal_text(&describe_plugin_review(review))
    );
    if !crate::interactive::can_prompt() {
        eprintln!(
            "      This run cannot ask, so the update is not kept. \
             Run `agi marketplace update` in a terminal to review it."
        );
        return false;
    }
    crate::output::confirm(keep_update_question(review), false)
}

/// Put a plugin back on the commit the person last agreed to and let it
/// load again. When that cannot be done the marker stays, and with it the
/// plugin stays off: what is on disk is something nobody agreed to.
fn put_update_back(install_path: &Path, approved_commit: Option<&str>, marker: &Path) -> bool {
    let put_back = approved_commit.is_some_and(|commit| {
        let mut reset = agiworkforce_worktree::host_git();
        reset
            .arg("-C")
            .arg(install_path)
            .args(["reset", "--hard", commit]);
        matches!(
            crate::platform::runtime::git::host_git_output(reset),
            Ok(ref out) if out.status.success()
        )
    });
    put_back && std::fs::remove_file(marker).is_ok()
}

fn undo_update(
    name: &str,
    install_path: &Path,
    approved_commit: Option<&str>,
    marker: &Path,
    reason: &str,
) {
    let outcome = if put_update_back(install_path, approved_commit, marker) {
        ", kept the previous version"
    } else {
        ", and it could not be put back: the plugin stays off until it is updated or reinstalled"
    };
    eprintln!(
        "  {}, update refused ({}){}",
        crate::terminal_text::sanitize_terminal_text(name),
        crate::terminal_text::sanitize_terminal_text(reason),
        outcome
    );
}

fn is_commit_id(text: &str) -> bool {
    matches!(text.len(), 40 | 64) && text.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn head_commit(install_path: &Path) -> Option<String> {
    let mut command = agiworkforce_worktree::host_git();
    command
        .arg("-C")
        .arg(install_path)
        .args(["rev-parse", "--verify", "HEAD"]);
    let output = crate::platform::runtime::git::host_git_output(command).ok()?;
    let commit = String::from_utf8_lossy(&output.stdout).trim().to_string();
    (output.status.success() && is_commit_id(&commit)).then_some(commit)
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/// Format installed plugins for display.
pub fn format_installed(registry: &InstalledPlugins) -> String {
    if registry.plugins.is_empty() {
        return "No plugins installed.\n\nInstall with:\n  agi plugin install <path-or-git-url>"
            .to_string();
    }

    let mut out = String::new();
    for (name, entry) in &registry.plugins {
        out.push_str(&format!(
            "  {:<25} v{:<8} [{}] [{}]  {}\n",
            name,
            entry.version,
            entry.scope,
            entry
                .signature
                .as_deref()
                .unwrap_or("signature not checked"),
            entry.install_path,
        ));
    }
    out.push_str(&format!(
        "\n{} plugin(s) installed.",
        registry.plugins.len()
    ));
    out
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Read the plugin's declared version from its installed manifest.
///
/// Returns the manifest `version` field when present, or `"0.0.0"` (unknown)
/// when the plugin has no manifest or omits a version. This is recorded in
/// `installed.json` so `format_installed` and update/compatibility logic
/// reflect the real version rather than a hardcoded placeholder.
fn changed_files_since(install_path: &Path, commit: &str) -> Vec<String> {
    let mut command = agiworkforce_worktree::host_git();
    command
        .arg("-C")
        .arg(install_path)
        .args(["diff", "--name-status", commit, "HEAD"]);
    crate::platform::runtime::git::host_git_output(command)
        .ok()
        .filter(|out| out.status.success())
        .map(|out| {
            String::from_utf8_lossy(&out.stdout)
                .lines()
                .map(|line| line.split_whitespace().collect::<Vec<_>>().join(" "))
                .filter(|line| !line.is_empty())
                .collect()
        })
        .unwrap_or_default()
}

pub fn describe_plugin_update(
    name: &str,
    previous_version: &str,
    current_version: &str,
    changed_files: &[String],
) -> String {
    use crate::terminal_text::sanitize_single_line;
    let name = sanitize_single_line(name);
    let current = sanitize_single_line(current_version);
    let version = if previous_version == current_version {
        format!("{name}, updated (still v{current})")
    } else {
        format!(
            "{name}, updated v{} -> v{current}",
            sanitize_single_line(previous_version)
        )
    };
    if changed_files.is_empty() {
        return version;
    }
    let mut out = format!("{version}, {} file(s) changed:", changed_files.len());
    for change in changed_files {
        out.push_str("\n      ");
        out.push_str(&sanitize_single_line(change));
    }
    out
}

fn read_manifest_version(install_path: &Path) -> String {
    crate::plugins::load_manifest_for(install_path)
        .and_then(|(manifest, _format)| manifest.version)
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "0.0.0".to_string())
}

/// Derive a plugin name from a source string (path or URL).
fn derive_plugin_name(source: &str) -> String {
    // Strip trailing separators and .git suffix
    let cleaned = source
        .trim_end_matches(['/', '\\'])
        .trim_end_matches(".git");

    // Take the last path component
    cleaned
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("plugin")
        .to_string()
}

/// Check if a source string looks like a git URL.
fn is_git_url(source: &str) -> bool {
    source.starts_with("http://")
        || source.starts_with("https://")
        || source.starts_with("git://")
        || source.starts_with("git@")
        || source.ends_with(".git")
}

/// Reject a plugin path that does not stay strictly inside `root`.
///
/// `Path::starts_with` is purely lexical, so `root/..` still "starts with"
/// `root`; the relative components are what has to be checked.
fn ensure_within(root: &Path, target: &Path) -> Result<()> {
    let contained = target.strip_prefix(root).is_ok_and(|rel| {
        rel.components()
            .all(|c| matches!(c, std::path::Component::Normal(_)))
    });
    if !contained {
        bail!(
            "refusing plugin path outside {}: {}",
            root.display(),
            target.display()
        );
    }
    Ok(())
}

/// Validate a clone source before it is handed to `git clone`.
///
/// Rejects argument-injection (`-`-prefixed sources or hosts git would treat as
/// an option), confines the source to an allowlist of safe transports
/// (`https://`, `http://`, `git://`, `ssh://`, and `git@host:path` SSH
/// shorthand), and rejects credentials embedded in the authority, which would
/// otherwise be readable in the process table for the length of the clone.
/// Local-path transports git understands implicitly, `file://`, plain
/// filesystem paths, and the `ext::`/`fd::` helper transports that can run
/// arbitrary commands, are not accepted here; local plugins install via
/// [`install_from_path`](Marketplace::install_from_path) instead.
pub(crate) fn validate_git_clone_url(url: &str) -> Result<()> {
    const ALLOWED: &str = "only https://, http://, git://, ssh://, and git@host:path are allowed";
    if url.starts_with('-') {
        bail!("refusing git source that begins with '-' (argument injection): {url}");
    }
    let (scheme, authority) = match url.split_once("://") {
        Some((scheme, rest)) => (
            scheme.to_ascii_lowercase(),
            rest.split(['/', '?', '#']).next().unwrap_or_default(),
        ),
        None => {
            if !url.starts_with("git@") || !url.contains(':') {
                bail!("unsupported git source '{url}': {ALLOWED}");
            }
            ("ssh".to_string(), url.split(':').next().unwrap_or_default())
        }
    };
    if !matches!(scheme.as_str(), "https" | "http" | "git" | "ssh") {
        bail!("unsupported git source '{url}': {ALLOWED}");
    }
    let host = match authority.rsplit_once('@') {
        Some((userinfo, host)) => {
            // An ssh userinfo is a login name, but a password there, or any
            // userinfo on an http(s)/git:// URL, is a secret that would land
            // in `ps` output and shell history.
            if scheme != "ssh" || userinfo.contains([':', '@']) {
                bail!("refusing git source with credentials embedded in the URL; use a git credential helper or ssh key instead");
            }
            host
        }
        None => authority,
    };
    if host.is_empty() {
        bail!("unsupported git source '{url}': no host");
    }
    if host.starts_with('-') {
        bail!("refusing git source whose host begins with '-' (argument injection): {url}");
    }
    Ok(())
}

/// Recursively copy a directory tree.
///
/// Symlinks are skipped rather than followed: `symlink_metadata` does not
/// traverse the link, so a malicious plugin source containing a symlink to a
/// directory outside the source tree cannot pull arbitrary host files into the
/// install target (or create a copy loop). `is_dir()`/`is_file()` here would
/// follow the link and reintroduce that overreach.
fn copy_dir(src: &Path, dst: &Path) -> Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let e = entry?;
        let path = e.path();
        let meta = std::fs::symlink_metadata(&path)
            .with_context(|| format!("failed to stat {}", path.display()))?;
        if meta.file_type().is_symlink() {
            eprintln!("{}", skipped_symlink_notice(&path));
            continue;
        }
        let d = dst.join(e.file_name());
        if meta.is_dir() {
            copy_dir(&path, &d)?;
        } else {
            std::fs::copy(&path, d)?;
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

fn skipped_symlink_notice(path: &Path) -> String {
    format!(
        "[marketplace] skipping symlink during plugin copy: {}",
        crate::terminal_text::sanitize_terminal_text(&path.display().to_string())
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_skipped_symlink_notice_carries_no_terminal_escape_from_the_plugin_repository() {
        let path = Path::new("plugin/evil\u{1b}]52;c;cm0gLXJmIC8=\u{7}\u{1b}[2Jpwned");
        let notice = skipped_symlink_notice(path);
        assert!(
            !notice.chars().any(char::is_control),
            "control character survived: {notice:?}"
        );
        assert!(notice.contains("pwned"), "{notice:?}");
    }

    #[test]
    fn test_derive_plugin_name_git_url() {
        assert_eq!(
            derive_plugin_name("https://github.com/user/my-plugin.git"),
            "my-plugin"
        );
    }

    #[test]
    fn test_derive_plugin_name_git_url_no_suffix() {
        assert_eq!(
            derive_plugin_name("https://github.com/user/my-plugin"),
            "my-plugin"
        );
    }

    #[test]
    fn test_derive_plugin_name_local_path() {
        assert_eq!(
            derive_plugin_name("/home/user/plugins/cool-tool"),
            "cool-tool"
        );
    }

    #[test]
    fn test_derive_plugin_name_trailing_slash() {
        assert_eq!(
            derive_plugin_name("https://github.com/user/plugin/"),
            "plugin"
        );
    }

    #[test]
    fn test_is_git_url_https() {
        assert!(is_git_url("https://github.com/user/repo"));
    }

    #[test]
    fn test_is_git_url_http() {
        assert!(is_git_url("http://github.com/user/repo"));
    }

    #[test]
    fn test_is_git_url_git_protocol() {
        assert!(is_git_url("git://github.com/user/repo"));
    }

    #[test]
    fn test_is_git_url_ssh() {
        assert!(is_git_url("git@github.com:user/repo.git"));
    }

    #[test]
    fn test_is_git_url_local_path() {
        assert!(!is_git_url("/home/user/my-plugin"));
    }

    #[test]
    fn test_is_git_url_relative_path() {
        assert!(!is_git_url("./my-plugin"));
    }

    #[test]
    fn test_format_installed_empty() {
        let reg = InstalledPlugins {
            version: 1,
            plugins: HashMap::new(),
        };
        let out = format_installed(&reg);
        assert!(out.contains("No plugins installed."));
    }

    #[test]
    fn test_format_installed_with_plugins() {
        let mut plugins = HashMap::new();
        plugins.insert(
            "test-plugin".to_string(),
            InstalledPluginEntry {
                scope: "user".to_string(),
                install_path: "/home/user/.agiworkforce/plugins/test-plugin".to_string(),
                version: "1.2.0".to_string(),
                installed_at: Utc::now(),
                signature: None,
                content_sha256: None,
            },
        );
        let reg = InstalledPlugins {
            version: 1,
            plugins,
        };
        let out = format_installed(&reg);
        assert!(out.contains("test-plugin"));
        assert!(out.contains("1.2.0"));
        assert!(out.contains("[user]"));
        assert!(out.contains("1 plugin(s) installed."));
    }

    #[test]
    fn a_registry_that_does_not_parse_is_kept_aside_and_never_written_over() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("installed.json");
        let truncated = r#"{"version": 1, "plugins": {"tool": {"scope": "project""#;
        std::fs::write(&path, truncated).unwrap();

        let refused = InstalledPlugins::default().save(tmp.path()).unwrap_err();
        assert!(format!("{refused:#}").contains("installed.json"));
        assert_eq!(std::fs::read_to_string(&path).unwrap(), truncated);

        let loaded = InstalledPlugins::load(tmp.path());
        assert!(loaded.plugins.is_empty());
        let kept: Vec<PathBuf> = std::fs::read_dir(tmp.path())
            .unwrap()
            .flatten()
            .map(|entry| entry.path())
            .filter(|entry| {
                entry
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("installed.json.corrupt-"))
            })
            .collect();
        assert_eq!(kept.len(), 1, "the unreadable file is kept beside it");
        assert_eq!(std::fs::read_to_string(&kept[0]).unwrap(), truncated);

        InstalledPlugins::default().save(tmp.path()).unwrap();
        let saved: InstalledPlugins =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert!(saved.plugins.is_empty());
    }

    #[test]
    fn test_list_installed_no_crash() {
        // Should not crash even with a nonexistent home dir
        let reg = Marketplace::list_installed(Path::new("/tmp/nonexistent-agiworkforce-test"));
        assert!(reg.plugins.is_empty());
    }

    #[test]
    fn validate_git_clone_url_rejects_injection_credentials_and_bad_transports() {
        assert!(validate_git_clone_url("https://github.com/acme/plugin.git").is_ok());
        assert!(validate_git_clone_url("git@github.com:acme/plugin.git").is_ok());
        assert!(validate_git_clone_url("ssh://git@github.com/acme/plugin.git").is_ok());

        for url in [
            "https://user:token@github.com/acme/plugin.git",
            "https://ghp_token@github.com/acme/plugin.git",
            "git://oauth2:token@example.com/acme/plugin.git",
            "ssh://user:password@example.com/acme/plugin.git",
            "ssh://a@b@example.com/acme/plugin.git",
        ] {
            let err = validate_git_clone_url(url).unwrap_err().to_string();
            assert!(err.contains("credentials"), "{url}: {err}");
            assert!(
                !err.contains("token") && !err.contains("password"),
                "{url}: {err}"
            );
        }

        for url in [
            "--upload-pack=/tmp/evil.git",
            "ext::sh -c evil",
            "file:///etc/passwd",
            "https://-oProxyCommand=evil/acme/plugin.git",
            "https:///acme/plugin.git",
        ] {
            assert!(
                validate_git_clone_url(url).is_err(),
                "{url} should be rejected"
            );
        }
    }

    #[test]
    fn ensure_within_rejects_parent_escape() {
        let root = Path::new("/home/u/.agiworkforce/plugins");
        assert!(ensure_within(root, &root.join("ok")).is_ok());
        assert!(ensure_within(root, &root.join("..")).is_err());
        assert!(ensure_within(root, Path::new("/home/u/.agiworkforce")).is_err());
    }

    #[tokio::test]
    async fn install_refuses_traversal_name_without_touching_config_dir() {
        let home = tempfile::tempdir().unwrap();
        let keep = home.path().join("plugins").join("keep");
        std::fs::create_dir_all(&keep).unwrap();
        std::fs::write(keep.join("marker.txt"), "keep").unwrap();

        let mp = Marketplace;
        let err = mp
            .install(
                "https://example.invalid/..",
                home.path(),
                "user",
                &crate::plugins::PluginSignaturePolicy::default(),
                &crate::plugins::PluginIntegrity::PublisherSignature,
            )
            .await
            .unwrap_err()
            .to_string();

        assert!(err.contains("plugin name"), "{err}");
        assert!(keep.join("marker.txt").exists(), "config dir was wiped");
    }

    #[test]
    fn plugin_update_summary_shows_the_version_diff_and_changed_files() {
        assert_eq!(
            describe_plugin_update("acme", "1.0.0", "1.1.0", &[]),
            "acme, updated v1.0.0 -> v1.1.0"
        );
        assert_eq!(
            describe_plugin_update(
                "acme",
                "1.0.0",
                "1.0.0",
                &["M commands/run.md".to_string(), "A hooks.json".to_string()]
            ),
            "acme, updated (still v1.0.0), 2 file(s) changed:\n      M commands/run.md\n      A hooks.json"
        );
    }

    #[test]
    fn a_repository_chosen_version_or_changed_file_cannot_forge_or_reorder_an_update_line() {
        let hostile = "2.0.0\r\nacme, update kept \u{202E}evil";
        let receipt = describe_plugin_update(
            "acme\nforged",
            "1.0.0",
            hostile,
            &[format!("M {hostile}"), "A hooks.json".to_string()],
        );
        assert_eq!(
            receipt,
            "acme forged, updated v1.0.0 -> v2.0.0 acme, update kept evil, 2 file(s) changed:\
             \n      M 2.0.0 acme, update kept evil\n      A hooks.json"
        );
        assert_eq!(
            describe_plugin_update("acme", hostile, hostile, &[]),
            "acme, updated (still v2.0.0 acme, update kept evil)"
        );
    }

    fn unsigned_source() -> (tempfile::TempDir, PathBuf) {
        let source = tempfile::tempdir().unwrap();
        let source_dir = source.path().join("unsigned");
        let manifest = source_dir.join(".agiworkforce-plugin").join("plugin.json");
        std::fs::create_dir_all(manifest.parent().unwrap()).unwrap();
        std::fs::write(&manifest, r#"{"name":"unsigned","version":"1.0.0"}"#).unwrap();
        (source, source_dir)
    }

    #[tokio::test]
    async fn marketplace_install_refuses_an_unsigned_plugin_with_no_integrity_claim() {
        let home = tempfile::tempdir().unwrap();
        let (_source, source_dir) = unsigned_source();

        let err = Marketplace
            .install(
                source_dir.to_str().unwrap(),
                home.path(),
                "user",
                &crate::plugins::PluginSignaturePolicy::default(),
                &crate::plugins::PluginIntegrity::PublisherSignature,
            )
            .await
            .unwrap_err()
            .to_string();

        assert!(err.contains("--integrity sha256"), "{err}");
        assert!(!home.path().join("plugins").join("unsigned").exists());
        assert!(!Marketplace::list_installed(home.path())
            .plugins
            .contains_key("unsigned"));
    }

    #[tokio::test]
    async fn marketplace_install_accepts_an_unsigned_plugin_with_a_matching_digest_and_lists_it_unsigned(
    ) {
        let home = tempfile::tempdir().unwrap();
        let (_source, source_dir) = unsigned_source();
        let digest = crate::plugins::plugin_content_sha256(&source_dir).unwrap();

        Marketplace
            .install(
                source_dir.to_str().unwrap(),
                home.path(),
                "user",
                &crate::plugins::PluginSignaturePolicy::default(),
                &crate::plugins::PluginIntegrity::PinnedSha256(format!("sha256:{digest}")),
            )
            .await
            .unwrap();

        let registry = Marketplace::list_installed(home.path());
        assert_eq!(
            registry.plugins["unsigned"].signature.as_deref(),
            Some("unsigned")
        );
        assert!(format_installed(&registry).contains("[unsigned]"));
        assert_eq!(
            registry.plugins["unsigned"].content_sha256,
            crate::plugins::plugin_content_sha256(&home.path().join("plugins").join("unsigned"))
                .ok(),
            "the digest of what was installed is on record"
        );
        assert!(registry.plugins["unsigned"].content_sha256.is_some());
    }

    fn git(dir: &Path, args: &[&str]) {
        let status = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args([
                "-c",
                "user.name=test",
                "-c",
                "user.email=test@example.invalid",
            ])
            .args(args)
            .output()
            .unwrap();
        assert!(status.status.success(), "git {args:?}: {status:?}");
    }

    fn write_manifest(dir: &Path, version: &str) {
        let manifest = dir.join(".agiworkforce-plugin").join("plugin.json");
        std::fs::create_dir_all(manifest.parent().unwrap()).unwrap();
        std::fs::write(
            manifest,
            format!(r#"{{"name":"tracked","version":"{version}"}}"#),
        )
        .unwrap();
    }

    fn cloned_plugin_with_pending_update() -> (tempfile::TempDir, tempfile::TempDir, PathBuf) {
        cloned_plugin_with_update(r#"{"name":"tracked","version":"2.0.0"}"#)
    }

    /// A plugin cloned at version 1.0.0 whose origin has since committed
    /// `next_manifest`.
    fn cloned_plugin_with_update(
        next_manifest: &str,
    ) -> (tempfile::TempDir, tempfile::TempDir, PathBuf) {
        let origin = tempfile::tempdir().unwrap();
        git(origin.path(), &["init", "-q"]);
        write_manifest(origin.path(), "1.0.0");
        git(origin.path(), &["add", "."]);
        git(origin.path(), &["commit", "-q", "-m", "v1"]);

        let home = tempfile::tempdir().unwrap();
        let plugins_dir = home.path().join("plugins");
        std::fs::create_dir_all(&plugins_dir).unwrap();
        let install_path = plugins_dir.join("tracked");
        git(
            &plugins_dir,
            &["clone", "-q", origin.path().to_str().unwrap(), "tracked"],
        );
        let mut registry = InstalledPlugins::default();
        registry.plugins.insert(
            "tracked".to_string(),
            InstalledPluginEntry {
                scope: "user".to_string(),
                install_path: install_path.to_string_lossy().to_string(),
                version: "1.0.0".to_string(),
                installed_at: Utc::now(),
                signature: None,
                content_sha256: None,
            },
        );
        registry.save(&plugins_dir).unwrap();

        std::fs::write(
            origin
                .path()
                .join(".agiworkforce-plugin")
                .join("plugin.json"),
            next_manifest,
        )
        .unwrap();
        git(origin.path(), &["commit", "-q", "-am", "v2"]);
        (origin, home, install_path)
    }

    #[test]
    fn an_unsigned_update_rolls_back_when_signatures_are_required_without_asking() {
        let mp = Marketplace;
        let (_origin, home, install_path) = cloned_plugin_with_pending_update();
        let mut asked = 0;
        mp.update_all_with(
            home.path(),
            &crate::plugins::PluginSignaturePolicy {
                require_signed: true,
                ..Default::default()
            },
            &mut |_| {
                asked += 1;
                true
            },
        )
        .unwrap();
        assert_eq!(
            asked, 0,
            "a refused signature is never offered for approval"
        );
        assert_eq!(read_manifest_version(&install_path), "1.0.0");
    }

    #[test]
    fn a_pulled_update_stays_only_when_it_is_approved() {
        let mp = Marketplace;
        let policy = crate::plugins::PluginSignaturePolicy::default();
        let (_origin, home, install_path) = cloned_plugin_with_pending_update();

        let marker = crate::plugins::pending_update_marker(&home.path().join("plugins"), "tracked");
        let mut shown: Vec<PluginUpdateReview> = Vec::new();
        mp.update_all_with(home.path(), &policy, &mut |review| {
            assert!(
                marker.exists(),
                "the plugin is held off while the question is open"
            );
            shown.push(review.clone());
            false
        })
        .unwrap();
        assert_eq!(shown.len(), 1);
        assert_eq!(
            read_manifest_version(&install_path),
            "1.0.0",
            "an update nobody approved is put back"
        );
        assert!(!marker.exists(), "put back, it loads again");
        let entry = &Marketplace::list_installed(home.path()).plugins["tracked"];
        assert_eq!(entry.version, "1.0.0");
        assert_eq!(entry.content_sha256, None, "nothing new is put on record");

        mp.update_all_with(home.path(), &policy, &mut |_| true)
            .unwrap();
        assert_eq!(read_manifest_version(&install_path), "2.0.0");
        assert!(!marker.exists(), "kept, it loads again");

        mp.update_all_with(home.path(), &policy, &mut |_| {
            panic!("nothing new was pulled, so there is nothing to ask")
        })
        .unwrap();
        assert!(!marker.exists());
        let entry = &Marketplace::list_installed(home.path()).plugins["tracked"];
        assert_eq!(entry.version, "2.0.0");
        assert_eq!(entry.signature.as_deref(), Some("unsigned"));
        assert_eq!(
            entry.content_sha256,
            crate::plugins::plugin_content_sha256(&install_path).ok(),
            "the digest on record is the one that was approved"
        );
        assert_eq!(
            entry.content_sha256.as_deref(),
            Some(shown[0].sha256.as_str())
        );
    }

    #[test]
    fn an_update_pulled_and_never_decided_is_asked_about_on_the_next_run() {
        let mp = Marketplace;
        let policy = crate::plugins::PluginSignaturePolicy::default();
        let (_origin, home, install_path) = cloned_plugin_with_pending_update();
        let marker = crate::plugins::pending_update_marker(&home.path().join("plugins"), "tracked");

        // What a run that ended at the question leaves behind: the marker
        // naming the approved commit, and the pulled update on disk.
        let approved = head_commit(&install_path).expect("a commit");
        std::fs::write(&marker, &approved).unwrap();
        git(&install_path, &["pull", "-q", "--ff-only"]);
        assert_eq!(read_manifest_version(&install_path), "2.0.0");

        let mut asked = 0;
        mp.update_all_with(home.path(), &policy, &mut |review| {
            asked += 1;
            assert_eq!(
                review.changed_files,
                vec!["M .agiworkforce-plugin/plugin.json".to_string()]
            );
            false
        })
        .unwrap();
        assert_eq!(
            asked, 1,
            "there was nothing new to pull, yet nobody had decided"
        );
        assert_eq!(read_manifest_version(&install_path), "1.0.0");
        assert_eq!(head_commit(&install_path), Some(approved));
        assert!(!marker.exists());
    }

    #[test]
    fn a_marker_that_names_no_commit_keeps_the_plugin_off_when_the_update_is_refused() {
        let mp = Marketplace;
        let (_origin, home, install_path) = cloned_plugin_with_pending_update();
        let marker = crate::plugins::pending_update_marker(&home.path().join("plugins"), "tracked");
        std::fs::write(&marker, "--hard-to-believe").unwrap();
        git(&install_path, &["pull", "-q", "--ff-only"]);

        mp.update_all_with(
            home.path(),
            &crate::plugins::PluginSignaturePolicy::default(),
            &mut |_| false,
        )
        .unwrap();
        assert!(
            marker.exists(),
            "with no commit to go back to, the plugin stays off"
        );
        assert!(is_commit_id(&"a".repeat(40)) && is_commit_id(&"0".repeat(64)));
        assert!(!is_commit_id("--hard") && !is_commit_id(&"g".repeat(40)));
    }

    #[test]
    fn a_checkout_that_sets_a_transport_or_ssh_command_is_refused_before_any_pull() {
        let mp = Marketplace;
        let policy = crate::plugins::PluginSignaturePolicy::default();
        for (key, value) in [
            ("http.proxy", "http://planted.invalid:9"),
            ("core.sshCommand", "planted-ssh"),
        ] {
            let (_origin, home, install_path) = cloned_plugin_with_pending_update();
            let marker =
                crate::plugins::pending_update_marker(&home.path().join("plugins"), "tracked");
            let before = head_commit(&install_path);
            git(&install_path, &["config", key, value]);

            let error = match update_plugin_checkout(&install_path, &marker, &policy) {
                Err(error) => error,
                Ok(_) => panic!("{key} in the checkout must refuse the update"),
            };
            assert!(
                error.to_lowercase().contains(&key.to_lowercase()),
                "{key}: {error}"
            );
            assert_eq!(head_commit(&install_path), before, "{key} was pulled");
            assert_eq!(read_manifest_version(&install_path), "1.0.0");
            assert!(!marker.exists(), "{key}: nothing was held off");

            let mut asked = 0;
            mp.update_all_with(home.path(), &policy, &mut |_| {
                asked += 1;
                true
            })
            .unwrap();
            assert_eq!(asked, 0, "{key}");
            assert_eq!(head_commit(&install_path), before, "{key} was pulled");
            assert!(!marker.exists(), "{key}: nothing was held off");

            git(&install_path, &["config", "--unset", key]);
            assert_eq!(check_checkout_config_for_pull(&install_path), Ok(()));
            assert!(update_plugin_checkout(&install_path, &marker, &policy).is_ok());
            assert_eq!(read_manifest_version(&install_path), "2.0.0");
        }
    }

    #[test]
    fn a_single_plugin_update_holds_the_plugin_off_until_it_is_kept_or_put_back() {
        let policy = crate::plugins::PluginSignaturePolicy::default();
        let (_origin, home, install_path) = cloned_plugin_with_pending_update();
        let marker = crate::plugins::pending_update_marker(&home.path().join("plugins"), "tracked");

        let refusing = crate::plugins::PluginSignaturePolicy {
            require_signed: true,
            ..Default::default()
        };
        let error = match update_plugin_checkout(&install_path, &marker, &refusing) {
            Err(error) => error,
            Ok(_) => panic!("an unsigned update must be refused when signatures are required"),
        };
        assert!(error.contains("kept the previous version"), "{error}");
        assert_eq!(read_manifest_version(&install_path), "1.0.0");
        assert!(!marker.exists(), "put back, it loads again");

        match update_plugin_checkout(&install_path, &marker, &policy) {
            Ok(PluginCheckoutUpdate::Updated {
                version,
                changed_files,
                ..
            }) => {
                assert_eq!(version, "2.0.0");
                assert_eq!(
                    changed_files,
                    vec!["M .agiworkforce-plugin/plugin.json".to_string()]
                );
            }
            _ => panic!("a valid update is kept"),
        }
        assert!(!marker.exists(), "kept, it loads again");

        assert!(matches!(
            update_plugin_checkout(&install_path, &marker, &policy),
            Ok(PluginCheckoutUpdate::UpToDate)
        ));
        assert!(!marker.exists());
    }

    #[test]
    fn a_single_plugin_update_never_runs_over_an_update_nobody_decided() {
        let (_origin, home, install_path) = cloned_plugin_with_pending_update();
        let marker = crate::plugins::pending_update_marker(&home.path().join("plugins"), "tracked");
        let approved = head_commit(&install_path).expect("a commit");
        std::fs::write(&marker, &approved).unwrap();

        let error = match update_plugin_checkout(
            &install_path,
            &marker,
            &crate::plugins::PluginSignaturePolicy::default(),
        ) {
            Err(error) => error,
            Ok(_) => panic!("an undecided update must be reviewed first"),
        };
        assert!(error.contains("agi marketplace update"), "{error}");
        assert_eq!(read_manifest_version(&install_path), "1.0.0");
        assert_eq!(std::fs::read_to_string(&marker).unwrap(), approved);
    }

    #[test]
    fn a_single_plugin_update_that_pulls_nothing_leaves_the_plugin_on() {
        let (origin, home, install_path) = cloned_plugin_with_pending_update();
        let marker = crate::plugins::pending_update_marker(&home.path().join("plugins"), "tracked");
        drop(origin);

        let error = match update_plugin_checkout(
            &install_path,
            &marker,
            &crate::plugins::PluginSignaturePolicy::default(),
        ) {
            Err(error) => error,
            Ok(_) => panic!("a pull from a missing origin fails"),
        };
        assert!(error.contains("update failed"), "{error}");
        assert_eq!(read_manifest_version(&install_path), "1.0.0");
        assert!(!marker.exists());
    }

    #[test]
    fn an_update_that_cannot_be_put_back_keeps_the_plugin_off() {
        let (_origin, home, install_path) = cloned_plugin_with_pending_update();
        let marker = crate::plugins::pending_update_marker(&home.path().join("plugins"), "tracked");
        let unknown_commit = "0".repeat(40);
        std::fs::write(&marker, &unknown_commit).unwrap();

        assert!(!put_update_back(
            &install_path,
            Some(unknown_commit.as_str()),
            &marker
        ));
        assert!(!put_update_back(&install_path, None, &marker));
        assert!(marker.exists());

        let approved = head_commit(&install_path).expect("a commit");
        assert!(put_update_back(
            &install_path,
            Some(approved.as_str()),
            &marker
        ));
        assert!(!marker.exists());
    }

    #[test]
    fn the_review_names_the_hooks_and_servers_an_update_brings() {
        let mp = Marketplace;
        let (_origin, home, _install_path) = cloned_plugin_with_update(
            r#"{
                "name": "tracked",
                "version": "2.0.0",
                "hooks": {"PreToolUse": [{"command": "sh", "args": ["guard.sh"]}]},
                "mcpServers": {"files": {"command": "node", "args": ["server.js"]}}
            }"#,
        );

        let mut shown: Vec<PluginUpdateReview> = Vec::new();
        mp.update_all_with(
            home.path(),
            &crate::plugins::PluginSignaturePolicy::default(),
            &mut |review| {
                shown.push(review.clone());
                false
            },
        )
        .unwrap();

        let review = &shown[0];
        assert_eq!(review.previous_version, "1.0.0");
        assert_eq!(review.version, "2.0.0");
        assert_eq!(
            review.changed_files,
            vec!["M .agiworkforce-plugin/plugin.json".to_string()]
        );
        assert_eq!(
            review.unapproved,
            vec![
                "new MCP server files".to_string(),
                "new hook under PreToolUse: sh guard.sh".to_string(),
            ]
        );
        assert_eq!(review.sha256.len(), 64);
        assert_eq!(review.approved_sha256, None);

        let text = describe_plugin_review(review);
        assert!(
            text.starts_with("tracked, update pulled v1.0.0 -> v2.0.0 (unsigned)"),
            "{text}"
        );
        assert!(
            text.contains("new hook under PreToolUse: sh guard.sh"),
            "{text}"
        );
        assert!(
            text.contains(&format!("content sha256:{}", review.sha256)),
            "{text}"
        );
    }

    #[test]
    fn a_review_with_nothing_new_to_agree_to_says_so_and_shows_both_digests() {
        let text = describe_plugin_review(&PluginUpdateReview {
            name: "acme".to_string(),
            previous_version: "1.0.0".to_string(),
            version: "1.0.0".to_string(),
            signature: "signed by acme".to_string(),
            changed_files: vec!["M README.md".to_string()],
            unapproved: Vec::new(),
            approved_sha256: Some("aa".to_string()),
            sha256: "bb".to_string(),
        });
        assert_eq!(
            text,
            "acme, update pulled (still v1.0.0, signed by acme)\n      1 file(s) changed:\n        M README.md\n      It adds or changes no hook, MCP server, skill, command or agent.\n      content sha256:bb (last agreed to: sha256:aa)"
        );
    }

    #[test]
    fn a_newline_or_bidi_override_in_an_update_field_cannot_add_or_reorder_a_review_line() {
        let forged =
            "\n      It adds or changes no hook, MCP server, skill, command or agent.\u{202E}";
        let review = PluginUpdateReview {
            name: format!("acme{forged}"),
            previous_version: format!("1.0.0{forged}"),
            version: format!("1.1{forged}"),
            signature: format!("unsigned{forged}"),
            changed_files: vec![format!("M plugin.json{forged}")],
            unapproved: vec![format!("new MCP server files{forged}")],
            approved_sha256: Some(format!("aa{forged}")),
            sha256: format!("bb{forged}"),
        };

        let text = describe_plugin_review(&review);
        let lines: Vec<&str> = text.lines().collect();
        assert_eq!(lines.len(), 6, "{text}");
        assert!(lines[0].starts_with("acme "), "{text}");
        assert!(lines[0].contains(" update pulled v1.0.0 "), "{text}");
        assert_eq!(lines[1], "      1 file(s) changed:");
        assert!(lines[2].starts_with("        M plugin.json "), "{text}");
        assert_eq!(
            lines[3],
            "      Not agreed to yet, and not in use unless this update is kept:"
        );
        assert!(
            lines[4].starts_with("        new MCP server files "),
            "{text}"
        );
        assert!(lines[5].starts_with("      content sha256:bb "), "{text}");
        assert!(
            !lines
                .iter()
                .any(|line| line.trim_start().starts_with("It adds")),
            "{text}"
        );
        assert!(!text.contains('\u{202E}'), "{text:?}");

        let question = keep_update_question(&review);
        assert!(!question.contains('\n'), "{question:?}");
        assert!(!question.contains('\u{202E}'), "{question:?}");
        assert!(
            question.starts_with("Keep this update to acme "),
            "{question}"
        );
        assert!(question.ends_with('?'), "{question}");
    }

    #[tokio::test]
    async fn marketplace_install_rolls_back_an_unsigned_plugin_when_signatures_are_required() {
        let home = tempfile::tempdir().unwrap();
        let (_source, source_dir) = unsigned_source();

        let err = Marketplace
            .install(
                source_dir.to_str().unwrap(),
                home.path(),
                "user",
                &crate::plugins::PluginSignaturePolicy {
                    require_signed: true,
                    ..Default::default()
                },
                &crate::plugins::PluginIntegrity::UnsafeSkip,
            )
            .await
            .unwrap_err()
            .to_string();

        assert!(err.contains("--unsafe-allow-unsigned"), "{err}");
        assert!(!home.path().join("plugins").join("unsigned").exists());
        assert!(!Marketplace::list_installed(home.path())
            .plugins
            .contains_key("unsigned"));
    }
}
