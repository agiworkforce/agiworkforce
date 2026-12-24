use std::collections::HashSet;
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use serde::{Deserialize, Serialize};

use crate::agent::PrivacyMode;

/// Guards the one-time legacy global-memory migration notice so it prints at
/// most once per process even if `MemoryManager::new` is called repeatedly
/// (e.g. once per turn to pick up on-disk edits).
static LEGACY_GLOBAL_MEMORY_MIGRATION_WARNED: AtomicBool = AtomicBool::new(false);

// ---------------------------------------------------------------------------
// Memory tier
// ---------------------------------------------------------------------------

/// Which tier a memory entry belongs to.
///
/// Tiers are resolved in priority order: Global (lowest) -> Project -> Local
/// (highest). When building the system prompt, all tiers are concatenated
/// with headers so the LLM sees global defaults first and local overrides
/// last.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum MemoryTier {
    /// The user-wide instructions file of the session's trust boundary, see
    /// [`global_instructions_file`].
    Global,
    /// `<project_root>/CLAUDE.md`, project-level instructions.
    Project,
    /// `<cwd>/CLAUDE.md`, directory-local overrides (only when cwd differs
    /// from the project root).
    Local,
}

impl fmt::Display for MemoryTier {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            MemoryTier::Global => write!(f, "Global"),
            MemoryTier::Project => write!(f, "Project"),
            MemoryTier::Local => write!(f, "Local"),
        }
    }
}

/// The user-wide instructions file for one trust boundary, inside the config
/// directory. The Local file keeps its historical name, so instructions saved
/// before the split count as Local and never reach a BYOK or Managed session.
pub fn global_instructions_file(boundary: PrivacyMode) -> &'static str {
    match boundary {
        PrivacyMode::Local => "CLAUDE.md",
        PrivacyMode::Byok => "CLAUDE.byok.md",
        PrivacyMode::Managed => "CLAUDE.managed.md",
    }
}

// ---------------------------------------------------------------------------
// Memory entry
// ---------------------------------------------------------------------------

/// A single loaded memory file with its contents and provenance.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryEntry {
    pub content: String,
    pub source: MemoryTier,
    pub file_path: PathBuf,
}

// ---------------------------------------------------------------------------
// Memory manager
// ---------------------------------------------------------------------------

/// Discovers and loads hierarchical memory files (CLAUDE.md) from three tiers.
/// The Global tier is the file of one trust boundary: a session never reads or
/// writes another boundary's user-wide instructions.
pub struct MemoryManager {
    /// The boundary's file in the config directory, see
    /// [`global_instructions_file`].
    global_path: PathBuf,
    /// `~/.agi/CLAUDE.md`, undocumented legacy location used by older
    /// builds, and a Local-only fallback: if `global_path` has no content, we
    /// read from here instead of silently ignoring pre-existing user memory.
    /// We never write to or delete this file; `agi migrate` (see
    /// `ecosystem.rs`) is the explicit, user-initiated way to move it.
    legacy_global_path: Option<PathBuf>,
    /// `<project_root>/CLAUDE.md` (None when no project root found)
    project_path: Option<PathBuf>,
    /// `<cwd>/CLAUDE.md` when cwd != project root (None otherwise)
    local_path: Option<PathBuf>,
}

impl MemoryManager {
    /// Create a new `MemoryManager` by discovering memory files at each tier.
    ///
    /// - **Global**: the file for `boundary` in `~/.agiworkforce/` (Local
    ///   falls back to reading the legacy `~/.agi/CLAUDE.md` if the documented
    ///   path has no content).
    /// - **Project**: Walk up from `cwd` to find a project root (`.git`,
    ///   `Cargo.toml`, `package.json`, etc.) and use `<root>/CLAUDE.md`.
    /// - **Local**: `<cwd>/CLAUDE.md` only when cwd differs from the project
    ///   root (avoids double-loading).
    pub fn new(cwd: &Path, boundary: PrivacyMode) -> Self {
        let home_dir = dirs::home_dir()
            .or_else(|| std::env::var("HOME").ok().map(PathBuf::from))
            .unwrap_or_else(|| PathBuf::from("."));
        let config_dir =
            crate::compaction::config_home().unwrap_or_else(|| home_dir.join(".agiworkforce"));
        Self::in_dirs(cwd, boundary, &config_dir, &home_dir)
    }

    fn in_dirs(cwd: &Path, boundary: PrivacyMode, config_dir: &Path, home_dir: &Path) -> Self {
        let global_path = config_dir.join(global_instructions_file(boundary));
        let legacy_global_path =
            (boundary == PrivacyMode::Local).then(|| home_dir.join(".agi").join("CLAUDE.md"));

        // Project, reuse the existing project-root discovery
        let project_root = find_git_root(cwd);
        let project_path = project_root.as_ref().map(|root| root.join("CLAUDE.md"));

        // Local, only set if cwd != project root to avoid duplication.
        let local_path = {
            let cwd_canon = cwd.canonicalize().unwrap_or_else(|_| cwd.to_path_buf());
            let is_same_as_project = project_root.as_ref().is_some_and(|root| {
                let root_canon = root.canonicalize().unwrap_or_else(|_| root.clone());
                cwd_canon == root_canon
            });
            if is_same_as_project {
                None
            } else {
                let candidate = cwd.join("CLAUDE.md");
                // Also skip if the local path equals the project path (edge case)
                let already_covered = project_path.as_ref().is_some_and(|pp| {
                    let pp_canon = pp.canonicalize().unwrap_or_else(|_| pp.clone());
                    let cc_canon = candidate
                        .canonicalize()
                        .unwrap_or_else(|_| candidate.clone());
                    pp_canon == cc_canon
                });
                if already_covered {
                    None
                } else {
                    Some(candidate)
                }
            }
        };

        Self {
            global_path,
            legacy_global_path,
            project_path,
            local_path,
        }
    }

    /// Load all memory entries that exist on disk, ordered Global -> Project
    /// -> Local.
    pub fn load_all(&self) -> Vec<MemoryEntry> {
        let mut entries = Vec::new();

        if let Some(content) = read_if_exists(&self.global_path) {
            entries.push(MemoryEntry {
                content,
                source: MemoryTier::Global,
                file_path: self.global_path.clone(),
            });
        } else if let Some((legacy, content)) = self
            .legacy_global_path
            .as_ref()
            .and_then(|legacy| Some((legacy, read_if_exists(legacy)?)))
        {
            // Read-only fallback: older builds wrote global memory to the
            // undocumented `~/.agi/CLAUDE.md`. Keep loading it so existing
            // user memory isn't silently dropped, but never write to or
            // delete it here, `agi migrate` is the explicit way to move it.
            if LEGACY_GLOBAL_MEMORY_MIGRATION_WARNED
                .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                .is_ok()
            {
                eprintln!(
                    "[memory] Loaded global memory from legacy path {}, this location is undocumented and deprecated. \
Move the file to {} (or run `agi migrate`) to keep using it going forward.",
                    legacy.display(),
                    self.global_path.display()
                );
            }
            entries.push(MemoryEntry {
                content,
                source: MemoryTier::Global,
                file_path: legacy.clone(),
            });
        }

        let folder = self
            .local_path
            .as_deref()
            .or(self.project_path.as_deref())
            .and_then(Path::parent);
        if folder.is_some_and(crate::trust::withholds_folder_content) {
            return entries;
        }

        let project_root = self.project_path.as_deref().and_then(Path::parent);
        if let Some(ref pp) = self.project_path {
            if let Some(content) = read_project_memory(project_root, pp) {
                entries.push(MemoryEntry {
                    content,
                    source: MemoryTier::Project,
                    file_path: pp.clone(),
                });
            }
        }

        if let Some(ref lp) = self.local_path {
            if let Some(content) = read_project_memory(project_root, lp) {
                entries.push(MemoryEntry {
                    content,
                    source: MemoryTier::Local,
                    file_path: lp.clone(),
                });
            }
        }

        entries
    }

    /// Build a combined system prompt section from all memory tiers.
    ///
    /// Returns an empty string if no memory files exist.
    pub fn get_context_prompt(&self) -> String {
        let entries = self.load_all();
        if entries.is_empty() {
            return String::new();
        }

        let mut prompt = String::from("<memory-hierarchy>\n");
        for entry in &entries {
            prompt.push_str(&format!(
                "\n## {} Memory ({})\n\n{}\n",
                entry.source,
                entry.file_path.display(),
                entry.content.trim(),
            ));
        }
        prompt.push_str("\n</memory-hierarchy>");
        prompt
    }

    /// Save (append) content to the specified tier's memory file.
    ///
    /// Creates parent directories and the file itself if they don't exist.
    pub fn save(&self, tier: &MemoryTier, content: &str) -> Result<PathBuf, String> {
        let path = match tier {
            MemoryTier::Global => self.global_path.clone(),
            MemoryTier::Project => self.project_path.clone().ok_or_else(|| {
                "No project root found. Run from a project directory or use /init.".to_string()
            })?,
            MemoryTier::Local => self.local_path.clone().unwrap_or_else(|| {
                // Fallback: if local_path is None because cwd==project root,
                // save to the project CLAUDE.md instead.
                self.project_path
                    .clone()
                    .unwrap_or_else(|| PathBuf::from("CLAUDE.md"))
            }),
        };

        // Ensure parent directory exists
        if let Some(parent) = path.parent() {
            if !parent.exists() {
                std::fs::create_dir_all(parent).map_err(|e| {
                    format!("Failed to create directory {}: {}", parent.display(), e)
                })?;
            }
        }

        // Append to the file
        use std::io::Write;
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .map_err(|e| format!("Failed to open {}: {}", path.display(), e))?;

        writeln!(file, "\n{}", content)
            .map_err(|e| format!("Failed to write to {}: {}", path.display(), e))?;

        Ok(path)
    }

    /// List all memory file locations with their existence status.
    ///
    /// Returns `(tier, path, exists)` tuples for all three tiers.
    pub fn list(&self) -> Vec<(MemoryTier, PathBuf, bool)> {
        let (global_path, global_exists) = self.effective_global_file();
        let mut result = vec![(MemoryTier::Global, global_path, global_exists)];

        if let Some(ref pp) = self.project_path {
            result.push((MemoryTier::Project, pp.clone(), pp.exists()));
        } else {
            result.push((
                MemoryTier::Project,
                PathBuf::from("<no project root found>"),
                false,
            ));
        }

        if let Some(ref lp) = self.local_path {
            result.push((MemoryTier::Local, lp.clone(), lp.exists()));
        } else {
            result.push((
                MemoryTier::Local,
                PathBuf::from("<cwd is project root>"),
                false,
            ));
        }

        result
    }

    /// The Global file `load_all` reads from: the boundary's file when it has
    /// content, else the Local legacy file when that has content. With no
    /// content anywhere, the file that exists, so listings never call an
    /// existing empty file missing.
    fn effective_global_file(&self) -> (PathBuf, bool) {
        let legacy = self.legacy_global_path.as_ref();
        if read_if_exists(&self.global_path).is_some() {
            return (self.global_path.clone(), true);
        }
        if let Some(legacy) = legacy.filter(|path| read_if_exists(path).is_some()) {
            return (legacy.clone(), true);
        }
        if self.global_path.exists() {
            return (self.global_path.clone(), true);
        }
        match legacy.filter(|path| path.exists()) {
            Some(legacy) => (legacy.clone(), true),
            None => (self.global_path.clone(), false),
        }
    }

    /// Get the path for a specific tier.
    pub fn path_for_tier(&self, tier: &MemoryTier) -> Option<&Path> {
        match tier {
            MemoryTier::Global => Some(&self.global_path),
            MemoryTier::Project => self.project_path.as_deref(),
            MemoryTier::Local => self.local_path.as_deref(),
        }
    }
}

// ---------------------------------------------------------------------------
// Glob-matched rules (.agiworkforce/rules/*.md)
// ---------------------------------------------------------------------------

/// Phase 9: semantic type of a memory or rule entry. Different kinds decay
/// differently, feedback should never be silently removed, project memories
/// age out, reference is stable. Optional on each rule; entries without an
/// explicit kind are routed to `<untyped>` for back-compat.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MemoryKind {
    /// User-specific preferences. Survives across projects. Private to the user.
    User,
    /// Direct guidance from the user, never violate without explicit permission.
    /// Memory pipeline must never silently drop feedback entries.
    Feedback,
    /// Project state, ongoing initiatives, current decisions. Decays naturally.
    Project,
    /// Reference material: architectural notes, API patterns. Long-lived.
    Reference,
}

impl MemoryKind {
    /// Human-readable XML tag used to wrap entries of this kind in the
    /// system prompt's `<memory-hierarchy>` block.
    pub fn xml_tag(&self) -> &'static str {
        match self {
            MemoryKind::User => "user-preferences",
            MemoryKind::Feedback => "feedback",
            MemoryKind::Project => "project-context",
            MemoryKind::Reference => "reference",
        }
    }

    /// Parse a `kind:` value from YAML frontmatter, accepting any
    /// case variation (`user`, `User`, `USER`).
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_lowercase().as_str() {
            "user" => Some(MemoryKind::User),
            "feedback" => Some(MemoryKind::Feedback),
            "project" => Some(MemoryKind::Project),
            "reference" => Some(MemoryKind::Reference),
            _ => None,
        }
    }
}

/// A rule loaded from a `.md` file with optional YAML frontmatter `globs`
/// and `kind`.
#[derive(Debug, Clone)]
pub struct Rule {
    /// Glob patterns from YAML frontmatter (empty = always active).
    pub globs: Vec<String>,
    /// Markdown body content (without frontmatter).
    pub body: String,
    /// Source file path.
    pub source: PathBuf,
    /// Phase 9: optional semantic type. None = legacy untyped rule.
    pub kind: Option<MemoryKind>,
}

/// Loads rules from `.agiworkforce/rules/` (project) and `~/.agiworkforce/rules/`.
///
/// Each `.md` file may have YAML frontmatter with a `globs` field:
/// ```yaml
/// ---
/// globs: ["*.rs", "src/**/*.ts"]
/// ---
/// Always use error handling in Rust files.
/// ```
///
/// Rules without a `globs` field are always included.
pub fn load_rules(cwd: &Path) -> Vec<Rule> {
    let mut rules = Vec::new();

    // Project-level rules
    let project_root = find_git_root(cwd).filter(|_| !crate::trust::withholds_folder_content(cwd));
    if let Some(ref root) = project_root {
        load_rules_from_dir(
            &root.join(".agiworkforce").join("rules"),
            Some(root.as_path()),
            &mut rules,
        );
    }

    // Global rules (only .md files, skip .rules which are exec-policy files)
    if let Ok(config_dir) = crate::config::CliConfig::config_dir() {
        load_rules_from_dir(&config_dir.join("rules"), None, &mut rules);
    }

    rules
}

/// Scan a directory for `.md` rule files and parse each one.
///
/// `project` is the project a rules folder belongs to. Its files are
/// repository content, read only where they are regular files inside it.
fn load_rules_from_dir(dir: &Path, project: Option<&Path>, rules: &mut Vec<Rule>) {
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("md") {
            let content = match project {
                Some(root) => crate::project_text::read_within(root, &path),
                None => std::fs::read_to_string(&path).ok(),
            };
            if let Some(rule) = content.and_then(|content| parse_rule(&path, content)) {
                rules.push(rule);
            }
        }
    }
}

#[cfg(test)]
fn parse_rule_file(path: &Path) -> Option<Rule> {
    parse_rule(path, std::fs::read_to_string(path).ok()?)
}

/// Parse the text of one `.md` rule file, extracting YAML frontmatter globs
/// and kind.
fn parse_rule(path: &Path, content: String) -> Option<Rule> {
    if content.trim().is_empty() {
        return None;
    }

    let trimmed = content.trim_start();
    if !trimmed.starts_with("---") {
        // No frontmatter, rule always applies
        return Some(Rule {
            globs: Vec::new(),
            body: content,
            source: path.to_path_buf(),
            kind: None,
        });
    }

    let after_first = trimmed[3..].trim_start_matches('\n');
    let end_pos = after_first.find("\n---")?;
    let frontmatter_str = &after_first[..end_pos];
    let body = after_first[end_pos + 4..]
        .trim_start_matches('\n')
        .to_string();

    if body.trim().is_empty() {
        return None;
    }

    let globs = parse_globs_field(frontmatter_str);
    let kind = parse_kind_field(frontmatter_str);
    Some(Rule {
        globs,
        body,
        source: path.to_path_buf(),
        kind,
    })
}

/// Phase 9: extract the `kind:` field from YAML frontmatter. Returns `None`
/// if the field is missing, malformed, or names an unknown kind.
fn parse_kind_field(frontmatter: &str) -> Option<MemoryKind> {
    for line in frontmatter.lines() {
        let trimmed = line.trim();
        if let Some(value) = trimmed.strip_prefix("kind:") {
            // Strip surrounding quotes if any.
            let cleaned = value.trim().trim_matches('"').trim_matches('\'');
            return MemoryKind::parse(cleaned);
        }
    }
    None
}

/// Extract the `globs` field from YAML frontmatter.
///
/// Supports both inline array (`globs: ["*.rs", "*.ts"]`) and multi-line:
/// ```yaml
/// globs:
///   - "*.rs"
///   - "*.ts"
/// ```
fn parse_globs_field(frontmatter: &str) -> Vec<String> {
    let mut globs = Vec::new();
    let mut in_globs_list = false;

    for line in frontmatter.lines() {
        let trimmed = line.trim();
        if let Some(val) = trimmed.strip_prefix("globs:") {
            let val = val.trim();
            if val.starts_with('[') {
                // Inline array: globs: ["*.rs", "*.ts"]
                let inner = val.trim_start_matches('[').trim_end_matches(']');
                for item in inner.split(',') {
                    let g = item.trim().trim_matches('"').trim_matches('\'').to_string();
                    if !g.is_empty() {
                        globs.push(g);
                    }
                }
                return globs;
            }
            // Multi-line list follows
            in_globs_list = true;
            continue;
        }
        if in_globs_list {
            if let Some(item) = trimmed.strip_prefix("- ") {
                let g = item.trim().trim_matches('"').trim_matches('\'').to_string();
                if !g.is_empty() {
                    globs.push(g);
                }
            } else if !trimmed.is_empty() {
                // End of list (new key)
                break;
            }
        }
    }

    globs
}

fn rule_matches_active_files(rule: &Rule, active_files: &[&str]) -> bool {
    if rule.globs.is_empty() {
        return true;
    }
    rule.globs.iter().any(|pattern| {
        let glob_pat = glob::Pattern::new(pattern).ok();
        glob_pat.is_some_and(|pat| {
            active_files.iter().any(|f| {
                let p = Path::new(f);
                if pat.matches_path(p)
                    || p.file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|n| pat.matches(n))
                {
                    return true;
                }

                // Attached files are canonical absolute paths, while project
                // rules are normally written as `src/**/*.rs`. Match every
                // relative suffix so those forms meet without weakening the
                // glob itself.
                let components: Vec<_> = p.components().collect();
                (0..components.len()).any(|start| {
                    let mut suffix = PathBuf::new();
                    for component in &components[start..] {
                        suffix.push(component.as_os_str());
                    }
                    pat.matches_path(&suffix)
                })
            })
        })
    })
}

fn format_rules_context(matched: &[&Rule]) -> String {
    if matched.is_empty() {
        return String::new();
    }

    // Phase 9: group matched rules by kind. Typed rules go into kind-specific
    // sub-blocks (`<feedback>`, `<user-preferences>`, `<project-context>`,
    // `<reference>`); untyped rules fall through to a generic `<rules>`
    // block at the end. The order is feedback → user → project → reference
    // → untyped to surface the most authoritative guidance first.
    let mut feedback = Vec::new();
    let mut user = Vec::new();
    let mut project = Vec::new();
    let mut reference = Vec::new();
    let mut untyped = Vec::new();
    for rule in matched {
        match rule.kind {
            Some(MemoryKind::Feedback) => feedback.push(*rule),
            Some(MemoryKind::User) => user.push(*rule),
            Some(MemoryKind::Project) => project.push(*rule),
            Some(MemoryKind::Reference) => reference.push(*rule),
            None => untyped.push(*rule),
        }
    }

    fn emit_block(prompt: &mut String, tag: &str, rules: &[&Rule]) {
        if rules.is_empty() {
            return;
        }
        prompt.push_str(&format!("\n<{}>", tag));
        for rule in rules {
            prompt.push_str(&format!(
                "\n## Rule ({})\n\n{}\n",
                rule.source.display(),
                rule.body.trim(),
            ));
        }
        prompt.push_str(&format!("\n</{}>\n", tag));
    }

    let mut prompt = String::from("<rules>\n");
    emit_block(&mut prompt, MemoryKind::Feedback.xml_tag(), &feedback);
    emit_block(&mut prompt, MemoryKind::User.xml_tag(), &user);
    emit_block(&mut prompt, MemoryKind::Project.xml_tag(), &project);
    emit_block(&mut prompt, MemoryKind::Reference.xml_tag(), &reference);
    if !untyped.is_empty() {
        prompt.push_str("\n<untyped>\n");
        for rule in &untyped {
            prompt.push_str(&format!(
                "\n## Rule ({})\n\n{}\n",
                rule.source.display(),
                rule.body.trim(),
            ));
        }
        prompt.push_str("\n</untyped>\n");
    }
    prompt.push_str("\n</rules>");
    prompt
}

/// Build the prompt fragment for every rule that applies to the active files.
///
/// Rules without globs are always included. Callers that add rule context
/// incrementally should use [`activate_matching_rules`] to avoid duplicates.
pub fn rules_context_prompt(rules: &[Rule], active_files: &[&str]) -> String {
    let matched: Vec<&Rule> = rules
        .iter()
        .filter(|rule| rule_matches_active_files(rule, active_files))
        .collect();
    format_rules_context(&matched)
}

/// Build the startup prompt fragment containing only unconditional rules.
pub fn always_on_rules_context(rules: &[Rule]) -> String {
    let always_on: Vec<&Rule> = rules.iter().filter(|rule| rule.globs.is_empty()).collect();
    format_rules_context(&always_on)
}

/// Activate rules matching the supplied files exactly once per session.
///
/// `active_sources` is session-owned state. It should be seeded with the
/// unconditional rule sources already present in the startup system prompt.
pub fn activate_matching_rules(
    rules: &[Rule],
    active_files: &[&str],
    active_sources: &mut HashSet<PathBuf>,
) -> String {
    let newly_matched: Vec<&Rule> = rules
        .iter()
        .filter(|rule| {
            !rule.globs.is_empty()
                && !active_sources.contains(&rule.source)
                && rule_matches_active_files(rule, active_files)
        })
        .collect();

    for rule in &newly_matched {
        active_sources.insert(rule.source.clone());
    }

    format_rules_context(&newly_matched)
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// A memory file a project supplies, read only where it is a regular file
/// inside that project: `root` when one was found, else the folder the file
/// is in. Empty counts as absent.
fn read_project_memory(root: Option<&Path>, path: &Path) -> Option<String> {
    let root = root.or_else(|| path.parent())?;
    crate::project_text::read_within(root, path).filter(|content| !content.trim().is_empty())
}

/// Read a file's contents if it exists and is readable.
fn read_if_exists(path: &Path) -> Option<String> {
    if !path.exists() {
        return None;
    }
    match std::fs::read_to_string(path) {
        Ok(s) if s.trim().is_empty() => None,
        Ok(s) => Some(s),
        Err(_) => None,
    }
}

/// Find the git root by running `git rev-parse --show-toplevel`.
///
/// Falls back to walking up looking for `.git` if git is unavailable.
fn find_git_root(start: &Path) -> Option<PathBuf> {
    // Try git command first (most accurate)
    let mut command = agiworkforce_worktree::host_git();
    command
        .args(["rev-parse", "--show-toplevel"])
        .current_dir(start);
    let output = crate::platform::runtime::git::host_git_output(command).ok();

    if let Some(out) = output {
        if out.status.success() {
            let root = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !root.is_empty() {
                return Some(PathBuf::from(root));
            }
        }
    }

    // Fallback: walk up looking for root markers
    let markers = [
        ".git",
        "Cargo.toml",
        "package.json",
        "go.mod",
        "pyproject.toml",
    ];
    let mut current = start.to_path_buf();
    loop {
        for marker in &markers {
            if current.join(marker).exists() {
                return Some(current);
            }
        }
        match current.parent() {
            Some(parent) if parent != current => current = parent.to_path_buf(),
            _ => return None,
        }
    }
}

/// Format a content preview (first N lines, truncated).
pub fn content_preview(content: &str, max_lines: usize) -> String {
    let lines: Vec<&str> = content.lines().take(max_lines + 1).collect();
    if lines.len() > max_lines {
        let preview: Vec<&str> = lines[..max_lines].to_vec();
        format!(
            "{}\n  ... ({} more lines)",
            preview.join("\n"),
            content.lines().count() - max_lines
        )
    } else {
        lines.join("\n")
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// Helper: create a temp dir, returning its canonical path.
    fn tmp_dir() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().expect("create tempdir");
        let path = dir.path().canonicalize().expect("canonicalize");
        (dir, path)
    }

    #[test]
    fn test_memory_tier_display() {
        assert_eq!(format!("{}", MemoryTier::Global), "Global");
        assert_eq!(format!("{}", MemoryTier::Project), "Project");
        assert_eq!(format!("{}", MemoryTier::Local), "Local");
    }

    /// Phase 9: each MemoryKind round-trips through parse() and emits a
    /// stable XML tag.
    #[test]
    fn test_memory_kind_parse_and_xml_tag() {
        assert_eq!(MemoryKind::parse("user"), Some(MemoryKind::User));
        assert_eq!(MemoryKind::parse("FEEDBACK"), Some(MemoryKind::Feedback));
        assert_eq!(MemoryKind::parse(" Project "), Some(MemoryKind::Project));
        assert_eq!(MemoryKind::parse("reference"), Some(MemoryKind::Reference));
        assert_eq!(MemoryKind::parse("unknown"), None);

        assert_eq!(MemoryKind::User.xml_tag(), "user-preferences");
        assert_eq!(MemoryKind::Feedback.xml_tag(), "feedback");
        assert_eq!(MemoryKind::Project.xml_tag(), "project-context");
        assert_eq!(MemoryKind::Reference.xml_tag(), "reference");
    }

    /// Phase 9: parse_rule_file extracts both globs and kind from
    /// frontmatter; rules without kind round-trip with `None`.
    #[test]
    fn test_parse_rule_with_kind_frontmatter() {
        let (_d, dir) = tmp_dir();
        let path = dir.join("rule.md");
        fs::write(
            &path,
            "---\nkind: feedback\nglobs: [\"*.rs\"]\n---\nNever use sudo.",
        )
        .unwrap();
        let rule = parse_rule_file(&path).expect("rule should parse");
        assert_eq!(rule.kind, Some(MemoryKind::Feedback));
        assert_eq!(rule.globs, vec!["*.rs".to_string()]);
        assert!(rule.body.contains("Never use sudo"));
    }

    #[test]
    fn test_parse_rule_without_kind_keeps_none() {
        let (_d, dir) = tmp_dir();
        let path = dir.join("rule.md");
        fs::write(&path, "---\nglobs: [\"*.rs\"]\n---\nUse cargo fmt.").unwrap();
        let rule = parse_rule_file(&path).expect("rule should parse");
        assert_eq!(rule.kind, None);
    }

    #[test]
    fn test_activate_matching_rules_handles_absolute_paths_once() {
        let conditional_source = PathBuf::from("/rules/rust.md");
        let rules = vec![
            Rule {
                globs: Vec::new(),
                body: "Always active.".to_string(),
                source: PathBuf::from("/rules/always.md"),
                kind: None,
            },
            Rule {
                globs: vec!["src/**/*.rs".to_string()],
                body: "Run rustfmt before finishing.".to_string(),
                source: conditional_source.clone(),
                kind: Some(MemoryKind::Project),
            },
        ];
        let mut active_sources = HashSet::from([PathBuf::from("/rules/always.md")]);

        let first = activate_matching_rules(
            &rules,
            &["/workspace/project/src/core/main.rs"],
            &mut active_sources,
        );
        assert!(first.contains("Run rustfmt before finishing."));
        assert!(!first.contains("Always active."));
        assert!(active_sources.contains(&conditional_source));

        let repeated = activate_matching_rules(&rules, &["src/core/main.rs"], &mut active_sources);
        assert!(repeated.is_empty());
    }

    /// Phase 9: rules_context_prompt groups by kind and emits the
    /// authoritative-first ordering (feedback → user → project → reference
    /// → untyped).
    #[test]
    fn test_rules_context_prompt_groups_by_kind() {
        let rule_with = |kind: Option<MemoryKind>, body: &str| Rule {
            globs: Vec::new(),
            body: body.to_string(),
            source: PathBuf::from("/test/rule.md"),
            kind,
        };
        let rules = vec![
            rule_with(Some(MemoryKind::Project), "project body"),
            rule_with(Some(MemoryKind::Feedback), "feedback body"),
            rule_with(None, "untyped body"),
            rule_with(Some(MemoryKind::User), "user body"),
        ];
        let out = rules_context_prompt(&rules, &[]);
        // feedback emits first, then user, then project, then untyped.
        let feedback_pos = out.find("feedback body").unwrap();
        let user_pos = out.find("user body").unwrap();
        let project_pos = out.find("project body").unwrap();
        let untyped_pos = out.find("untyped body").unwrap();
        assert!(feedback_pos < user_pos);
        assert!(user_pos < project_pos);
        assert!(project_pos < untyped_pos);
        // XML tags present:
        assert!(out.contains("<feedback>"));
        assert!(out.contains("<user-preferences>"));
        assert!(out.contains("<project-context>"));
        assert!(out.contains("<untyped>"));
    }

    #[test]
    fn test_read_if_exists_missing_file() {
        assert!(read_if_exists(Path::new("/nonexistent/path/CLAUDE.md")).is_none());
    }

    #[test]
    fn test_read_if_exists_empty_file() {
        let (_d, path) = tmp_dir();
        let file = path.join("CLAUDE.md");
        fs::write(&file, "   \n  ").unwrap();
        assert!(read_if_exists(&file).is_none());
    }

    #[test]
    fn test_read_if_exists_with_content() {
        let (_d, path) = tmp_dir();
        let file = path.join("CLAUDE.md");
        fs::write(&file, "# Project Instructions").unwrap();
        let content = read_if_exists(&file);
        assert!(content.is_some());
        assert!(content.unwrap().contains("Project Instructions"));
    }

    #[test]
    fn test_content_preview_short() {
        let content = "line 1\nline 2\nline 3";
        let preview = content_preview(content, 5);
        assert_eq!(preview, "line 1\nline 2\nline 3");
    }

    #[test]
    fn test_content_preview_truncated() {
        let content = "line 1\nline 2\nline 3\nline 4\nline 5\nline 6";
        let preview = content_preview(content, 3);
        assert!(preview.contains("line 1"));
        assert!(preview.contains("line 2"));
        assert!(preview.contains("line 3"));
        assert!(preview.contains("3 more lines"));
    }

    #[test]
    fn test_memory_manager_load_all_empty() {
        let (_d, path) = tmp_dir();
        let mgr = MemoryManager::new(&path, PrivacyMode::Local);
        let entries = mgr.load_all();
        // No CLAUDE.md files in temp dir, global may or may not exist
        // Just verify it doesn't panic
        for entry in &entries {
            assert!(!entry.content.trim().is_empty());
        }
    }

    #[test]
    fn test_memory_manager_list() {
        let (_d, path) = tmp_dir();
        let mgr = MemoryManager::new(&path, PrivacyMode::Local);
        let list = mgr.list();
        assert_eq!(list.len(), 3); // always 3 tiers
        assert_eq!(list[0].0, MemoryTier::Global);
        assert_eq!(list[1].0, MemoryTier::Project);
        assert_eq!(list[2].0, MemoryTier::Local);
    }

    #[test]
    fn test_memory_manager_save_and_load() {
        let (_d, path) = tmp_dir();
        // Create a .git marker so the dir is treated as project root
        fs::create_dir_all(path.join(".git")).unwrap();

        let mgr = MemoryManager::new(&path, PrivacyMode::Local);
        let saved = mgr.save(&MemoryTier::Project, "test instruction");
        assert!(saved.is_ok());

        let entries = mgr.load_all();
        let project_entries: Vec<&MemoryEntry> = entries
            .iter()
            .filter(|e| e.source == MemoryTier::Project)
            .collect();
        assert_eq!(project_entries.len(), 1);
        assert!(project_entries[0].content.contains("test instruction"));
    }

    #[test]
    fn test_get_context_prompt_empty() {
        let (_d, path) = tmp_dir();
        let mgr = MemoryManager::new(&path, PrivacyMode::Local);
        // Filter out global if it happens to exist on the test machine
        let prompt = mgr.get_context_prompt();
        // The prompt should be empty or contain content from user's real global
        // This is fine, just verify no panic.
        let _ = prompt;
    }

    #[test]
    fn test_get_context_prompt_with_content() {
        let (_d, path) = tmp_dir();
        fs::create_dir_all(path.join(".git")).unwrap();
        fs::write(path.join("CLAUDE.md"), "# My Project\nBuild with cargo.").unwrap();

        let mgr = MemoryManager::new(&path, PrivacyMode::Local);
        let prompt = mgr.get_context_prompt();
        assert!(prompt.contains("<memory-hierarchy>"));
        assert!(prompt.contains("## Project Memory"));
        assert!(prompt.contains("My Project"));
        assert!(prompt.contains("</memory-hierarchy>"));
    }

    #[test]
    fn test_save_creates_parent_dirs() {
        let (_d, path) = tmp_dir();
        let mgr = MemoryManager {
            global_path: path.join("subdir").join("deep").join("CLAUDE.md"),
            legacy_global_path: None,
            project_path: None,
            local_path: None,
        };

        let result = mgr.save(&MemoryTier::Global, "hello");
        assert!(result.is_ok());
        let saved_path = result.unwrap();
        assert!(saved_path.exists());
        let content = fs::read_to_string(saved_path).unwrap();
        assert!(content.contains("hello"));
    }

    #[test]
    fn the_users_own_preferences_reach_every_project_ahead_of_its_memory() {
        let (_home_dir, home) = tmp_dir();
        let preferences = home.join(".agiworkforce").join("CLAUDE.md");
        fs::create_dir_all(preferences.parent().expect("parent")).unwrap();
        fs::write(&preferences, "Prefer early returns.\n").unwrap();

        let (_alpha_dir, alpha) = tmp_dir();
        let (_beta_dir, beta) = tmp_dir();
        let mut prompts = Vec::new();
        for (project, note) in [(&alpha, "Alpha ships weekly."), (&beta, "Beta is frozen.")] {
            fs::create_dir_all(project.join(".git")).unwrap();
            fs::write(project.join("CLAUDE.md"), note).unwrap();
            let discovered = MemoryManager::new(project, PrivacyMode::Local);
            assert!(
                !discovered.global_path.starts_with(project),
                "the user's preferences were looked for inside the project"
            );
            let manager = MemoryManager {
                global_path: preferences.clone(),
                legacy_global_path: Some(home.join(".agi").join("CLAUDE.md")),
                ..discovered
            };
            let prompt = manager.get_context_prompt();
            let own = prompt.find("Prefer early returns.").expect("preferences");
            let project_note = prompt.find(note).expect("project memory");
            assert!(own < project_note, "{prompt}");
            assert!(prompt.contains("## Global Memory"), "{prompt}");
            prompts.push(prompt);
        }
        assert!(!prompts[0].contains("Beta is frozen."));
        assert!(!prompts[1].contains("Alpha ships weekly."));
    }

    #[test]
    fn test_no_local_when_cwd_is_project_root() {
        let (_d, path) = tmp_dir();
        fs::create_dir_all(path.join(".git")).unwrap();

        let mgr = MemoryManager::new(&path, PrivacyMode::Local);
        // local_path should be None since cwd == project root
        assert!(mgr.local_path.is_none());
    }

    #[test]
    fn test_local_when_cwd_is_subdir() {
        let (_d, path) = tmp_dir();
        fs::create_dir_all(path.join(".git")).unwrap();
        let subdir = path.join("src").join("lib");
        fs::create_dir_all(&subdir).unwrap();

        let mgr = MemoryManager::new(&subdir, PrivacyMode::Local);
        // local_path should be set since cwd != project root
        assert!(mgr.local_path.is_some());
        assert!(mgr.local_path.as_ref().unwrap().ends_with("CLAUDE.md"));
    }

    fn write_boundary_instructions(config: &Path, boundary: PrivacyMode, text: &str) {
        fs::create_dir_all(config).unwrap();
        fs::write(config.join(global_instructions_file(boundary)), text).unwrap();
    }

    const BOUNDARIES: [PrivacyMode; 3] =
        [PrivacyMode::Local, PrivacyMode::Byok, PrivacyMode::Managed];

    #[test]
    fn every_boundary_has_its_own_global_instructions_file() {
        let names: HashSet<&str> = BOUNDARIES
            .into_iter()
            .map(global_instructions_file)
            .collect();
        assert_eq!(names.len(), 3);
        assert_eq!(global_instructions_file(PrivacyMode::Local), "CLAUDE.md");
    }

    #[test]
    fn a_session_reads_only_its_own_boundarys_global_instructions() {
        let (_config_dir, config) = tmp_dir();
        let (_home_dir, home) = tmp_dir();
        let (_project_dir, project) = tmp_dir();
        for boundary in BOUNDARIES {
            write_boundary_instructions(
                &config,
                boundary,
                &format!("rule for {}", boundary.label()),
            );
        }
        for boundary in BOUNDARIES {
            let prompt =
                MemoryManager::in_dirs(&project, boundary, &config, &home).get_context_prompt();
            assert!(
                prompt.contains(&format!("rule for {}", boundary.label())),
                "{prompt}"
            );
            for other in BOUNDARIES.into_iter().filter(|other| *other != boundary) {
                assert!(
                    !prompt.contains(&format!("rule for {}", other.label())),
                    "{} instructions reached a {} session: {prompt}",
                    other.label(),
                    boundary.label()
                );
            }
        }
    }

    #[test]
    fn an_instruction_saved_in_one_boundary_reaches_no_other() {
        let (_config_dir, config) = tmp_dir();
        let (_home_dir, home) = tmp_dir();
        let (_project_dir, project) = tmp_dir();
        for saved_in in BOUNDARIES {
            let saved = MemoryManager::in_dirs(&project, saved_in, &config, &home)
                .save(
                    &MemoryTier::Global,
                    &format!("- saved in {}", saved_in.label()),
                )
                .unwrap();
            assert_eq!(saved, config.join(global_instructions_file(saved_in)));
        }
        for boundary in BOUNDARIES {
            let entries = MemoryManager::in_dirs(&project, boundary, &config, &home).load_all();
            let global: Vec<&MemoryEntry> = entries
                .iter()
                .filter(|entry| entry.source == MemoryTier::Global)
                .collect();
            assert_eq!(global.len(), 1);
            assert_eq!(
                global[0].content.trim(),
                format!("- saved in {}", boundary.label())
            );
        }
    }

    #[test]
    fn instructions_saved_before_the_split_count_as_local() {
        let (_config_dir, config) = tmp_dir();
        let (_home_dir, home) = tmp_dir();
        let (_project_dir, project) = tmp_dir();
        fs::write(config.join("CLAUDE.md"), "written before the split").unwrap();
        let carries = |boundary| {
            MemoryManager::in_dirs(&project, boundary, &config, &home)
                .get_context_prompt()
                .contains("written before the split")
        };
        assert!(carries(PrivacyMode::Local));
        assert!(!carries(PrivacyMode::Byok));
        assert!(!carries(PrivacyMode::Managed));
    }

    #[test]
    fn the_legacy_global_file_is_local_only() {
        let (_config_dir, config) = tmp_dir();
        let (_home_dir, home) = tmp_dir();
        let (_project_dir, project) = tmp_dir();
        fs::create_dir_all(home.join(".agi")).unwrap();
        fs::write(home.join(".agi").join("CLAUDE.md"), "legacy rule").unwrap();
        let listed =
            |boundary| MemoryManager::in_dirs(&project, boundary, &config, &home).list()[0].2;
        for boundary in BOUNDARIES {
            let prompt =
                MemoryManager::in_dirs(&project, boundary, &config, &home).get_context_prompt();
            assert_eq!(
                prompt.contains("legacy rule"),
                boundary == PrivacyMode::Local,
                "{prompt}"
            );
            assert_eq!(listed(boundary), boundary == PrivacyMode::Local);
        }
    }

    #[test]
    fn the_listed_global_file_is_the_one_whose_content_is_loaded() {
        let legacy_line = "- Prefer concise answers";
        for (current, legacy, expect_legacy) in [
            (None, Some(legacy_line), true),
            (Some("  \n"), Some(legacy_line), true),
            (Some("- current rule"), Some(legacy_line), false),
            (Some("  \n"), None, false),
            (None, Some("  \n"), true),
        ] {
            let (_config_dir, config) = tmp_dir();
            let (_home_dir, home) = tmp_dir();
            let (_project_dir, project) = tmp_dir();
            let current_path = config.join(global_instructions_file(PrivacyMode::Local));
            let legacy_path = home.join(".agi").join("CLAUDE.md");
            if let Some(text) = current {
                fs::write(&current_path, text).unwrap();
            }
            if let Some(text) = legacy {
                fs::create_dir_all(home.join(".agi")).unwrap();
                fs::write(&legacy_path, text).unwrap();
            }
            let manager = MemoryManager::in_dirs(&project, PrivacyMode::Local, &config, &home);
            let (tier, listed, exists) = manager.list().remove(0);
            assert_eq!(tier, MemoryTier::Global);
            assert!(exists, "{current:?} {legacy:?}");
            let expected = if expect_legacy {
                &legacy_path
            } else {
                &current_path
            };
            assert_eq!(&listed, expected, "{current:?} {legacy:?}");
            if let Some(loaded) = manager
                .load_all()
                .into_iter()
                .find(|entry| entry.source == MemoryTier::Global)
            {
                assert_eq!(loaded.file_path, listed, "{current:?} {legacy:?}");
            }
        }
    }

    #[test]
    fn a_boundarys_instructions_file_is_not_its_neighbours() {
        let (_config_dir, config) = tmp_dir();
        let (_home_dir, home) = tmp_dir();
        let (_project_dir, project) = tmp_dir();
        let paths: HashSet<PathBuf> = BOUNDARIES
            .into_iter()
            .map(|boundary| {
                MemoryManager::in_dirs(&project, boundary, &config, &home)
                    .path_for_tier(&MemoryTier::Global)
                    .unwrap()
                    .to_path_buf()
            })
            .collect();
        assert_eq!(paths.len(), 3);
    }
}
