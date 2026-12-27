//! CLI adapters around the shared agent context engine, plus project-specific
//! instruction discovery. Compaction mechanics live in
//! `agiworkforce_agent_core::context`; this module intentionally contains no
//! second pruning or token-accounting implementation.

use std::path::{Path, PathBuf};

use crate::models::Message;

pub(crate) const DEFAULT_CONTEXT_LIMIT: usize = 128_000;
const MAX_INSTRUCTION_TOKENS: usize = 10_000;

const ROOT_MARKERS: &[&str] = &[
    ".git",
    "Cargo.toml",
    "package.json",
    "go.mod",
    "pyproject.toml",
];

pub(crate) const USER_INSTRUCTIONS_FILE: &str = "instructions.md";
pub(crate) const PROJECT_INSTRUCTIONS_FILE: &str = ".agiworkforce/instructions.md";
const INSTRUCTION_FILES: &[&str] = &["AGENTS.md", "CLAUDE.md", PROJECT_INSTRUCTIONS_FILE];

/// Estimate text tokens using the shared code-point heuristic.
pub fn estimate_tokens(text: &str) -> usize {
    agiworkforce_agent_core::context::estimate_text_tokens(text)
}

/// Estimate one message using the shared accounting implementation.
pub fn message_tokens(message: &Message) -> usize {
    agiworkforce_agent_core::context::estimate_message_tokens(message)
}

pub fn context_limit(model: &str) -> usize {
    let limit = crate::model_catalog::context_window(model);
    if limit == 0 {
        DEFAULT_CONTEXT_LIMIT
    } else {
        limit
    }
}

#[derive(Debug, Clone)]
pub struct ContextUsage {
    pub used_tokens: usize,
    pub limit_tokens: usize,
    pub fraction: f64,
    pub near_limit: bool,
}

/// What `/context` and the status line report: the same provider-anchored
/// budget compaction acts on, measured against the input the model can take
/// once the reply is reserved.
pub fn context_usage(
    messages: &[Message],
    context_window: usize,
    reserved_output_tokens: usize,
    usage_anchor: Option<agiworkforce_agent_core::context::ContextUsageAnchor>,
) -> ContextUsage {
    let budget = agiworkforce_agent_core::context::context_budget(
        messages,
        context_window,
        reserved_output_tokens,
        usage_anchor,
    );
    ContextUsage {
        used_tokens: budget.used_tokens,
        limit_tokens: budget.usable_input_tokens,
        fraction: budget.used_fraction,
        near_limit: budget.near_limit(),
    }
}

pub fn format_context_report(usage: &ContextUsage) -> String {
    const BAR_WIDTH: usize = 30;
    let filled = ((usage.fraction * BAR_WIDTH as f64) as usize).min(BAR_WIDTH);
    let bar = format!("{}{}", "#".repeat(filled), " ".repeat(BAR_WIDTH - filled));
    format!(
        "Context: [{bar}] {pct:.0}%  ({used}K / {limit}K tokens)",
        pct = usage.fraction * 100.0,
        used = usage.used_tokens / 1_000,
        limit = usage.limit_tokens / 1_000,
    )
}

/// Compact only `messages[keep..]`. Everything before `keep` is returned
/// exactly as it was, so a checkpoint taken there still matches the
/// conversation, and the budgets describe the whole result.
pub async fn compact_after(
    messages: &[Message],
    keep: usize,
    config: &agiworkforce_agent_core::context::ContextCompactionConfig,
    summarizer: Option<&dyn agiworkforce_agent_core::context::ContextSummarizer>,
) -> agiworkforce_agent_core::context::ContextCompactionResult {
    use agiworkforce_agent_core::context::{compact_context, context_budget};

    let keep = keep.min(messages.len());
    let tail = compact_context(&messages[keep..], config, None, summarizer).await;
    let mut combined = messages[..keep].to_vec();
    combined.extend(tail.messages);
    let window = config.context_window_tokens;
    let reserved = config.reserved_output_tokens;
    agiworkforce_agent_core::context::ContextCompactionResult {
        before: context_budget(messages, window, reserved, None),
        after: context_budget(&combined, window, reserved, None),
        messages: combined,
        ..tail
    }
}

pub fn compaction_receipt(
    result: &agiworkforce_agent_core::context::ContextCompactionResult,
) -> String {
    let percent = (result.after.used_fraction * 100.0) as u32;
    let sizes = format!(
        "~{} -> ~{} tokens ({percent}% of estimated model window)",
        result.before.used_tokens, result.after.used_tokens
    );
    if !result.compacted {
        format!(
            "Nothing to compact: no earlier turn could be summarized, so the context stays at ~{} tokens ({percent}% of estimated model window)",
            result.after.used_tokens
        )
    } else if result.messages_compacted == 0 {
        format!("Trimmed long tool output: {sizes}")
    } else {
        format!(
            "Compacted {} earlier messages: {sizes}",
            result.messages_compacted
        )
    }
}

/// Find the project root by walking upward to the first known root marker.
pub fn find_project_root(start: &Path) -> Option<PathBuf> {
    let mut current = start.to_path_buf();
    loop {
        if ROOT_MARKERS
            .iter()
            .any(|marker| current.join(marker).exists())
        {
            return Some(current);
        }
        match current.parent() {
            Some(parent) if parent != current => current = parent.to_path_buf(),
            _ => return None,
        }
    }
}

/// One instruction file that a turn in a given directory actually loads.
#[derive(Debug, Clone)]
pub struct InstructionSource {
    pub path: PathBuf,
    /// Directory the file was discovered in.
    pub dir: PathBuf,
    pub content: String,
}

/// The instruction files a turn in `cwd` loads, root-first, already truncated
/// to the shared budget.
///
/// [`load_instructions`] is built from this, so a client preview and the turn
/// itself can never disagree about which files a turn starts with. Files in
/// subfolders arrive later, with the first file the turn touches there
/// ([`subtree_instruction_sources`]), so a preview does not list them.
///
/// Each file is repository content that goes into the system prompt, so it is
/// read through [`crate::project_text`]: only where it is a regular file
/// inside the folder it was found in, once its links are followed, and never
/// a credential file. A link out of that folder, a FIFO or an oversized file
/// is skipped, and the log says which and why.
pub fn instruction_sources(cwd: &Path) -> (Vec<InstructionSource>, bool) {
    let dirs = walk_to_root(cwd);
    let mut sources = Vec::new();
    let mut truncated = false;
    let mut total = 0usize;

    if let Some((path, content)) = global_instructions() {
        let content = if estimate_tokens(&content) <= MAX_INSTRUCTION_TOKENS / 2 {
            content
        } else {
            truncated = true;
            trim_to_tokens(&content, MAX_INSTRUCTION_TOKENS / 2)
        };
        total += estimate_tokens(&content);
        sources.push(InstructionSource {
            dir: path.parent().map(Path::to_path_buf).unwrap_or_default(),
            path,
            content,
        });
    }

    if crate::trust::withholds_folder_content(cwd) {
        return (sources, truncated);
    }

    let default_user_file = default_config_home().map(|home| home.join(USER_INSTRUCTIONS_FILE));
    for dir in dirs.iter().rev() {
        for name in INSTRUCTION_FILES {
            let path = dir.join(name);
            if sources.iter().any(|source| same_file(&source.path, &path)) {
                continue;
            }
            // `~/.agiworkforce/instructions.md` is the default user-level file, not
            // a project file of the home directory. It loads only as the global
            // file, and only when it is in the active config home, so a session
            // with `AGIWORKFORCE_HOME` set elsewhere never reads it.
            if default_user_file
                .as_deref()
                .is_some_and(|user_file| same_file(user_file, &path))
            {
                continue;
            }
            let Some(content) = crate::project_text::read_within(dir, &path) else {
                continue;
            };
            let tokens = estimate_tokens(&content);
            if total + tokens > MAX_INSTRUCTION_TOKENS {
                truncated = true;
                break;
            }
            total += tokens;
            sources.push(InstructionSource {
                path,
                dir: dir.clone(),
                content,
            });
        }
    }

    (sources, truncated)
}

#[cfg(test)]
thread_local! {
    static TEST_CONFIG_HOME: std::cell::RefCell<Option<PathBuf>> =
        const { std::cell::RefCell::new(None) };
}

#[cfg(test)]
pub(crate) fn with_config_home<T>(home: &Path, run: impl FnOnce() -> T) -> T {
    let previous = TEST_CONFIG_HOME.with(|cell| cell.replace(Some(home.to_path_buf())));
    let result = run();
    TEST_CONFIG_HOME.with(|cell| cell.replace(previous));
    result
}

#[cfg(test)]
thread_local! {
    static TEST_DEFAULT_CONFIG_HOME: std::cell::RefCell<Option<PathBuf>> =
        const { std::cell::RefCell::new(None) };
}

#[cfg(test)]
fn with_default_config_home<T>(home: &Path, run: impl FnOnce() -> T) -> T {
    let previous = TEST_DEFAULT_CONFIG_HOME.with(|cell| cell.replace(Some(home.to_path_buf())));
    let result = run();
    TEST_DEFAULT_CONFIG_HOME.with(|cell| cell.replace(previous));
    result
}

/// The config home `AGIWORKFORCE_HOME` would replace: `~/.agiworkforce`.
fn default_config_home() -> Option<PathBuf> {
    #[cfg(test)]
    if let Some(home) = TEST_DEFAULT_CONFIG_HOME.with(|cell| cell.borrow().clone()) {
        return Some(home);
    }
    crate::config::CliConfig::default_config_dir().ok()
}

pub(crate) fn config_home() -> Option<PathBuf> {
    #[cfg(test)]
    if let Some(home) = TEST_CONFIG_HOME.with(|cell| cell.borrow().clone()) {
        return Some(home);
    }
    crate::config::CliConfig::config_dir().ok()
}

fn global_instructions() -> Option<(std::path::PathBuf, String)> {
    let home = config_home()?;
    [USER_INSTRUCTIONS_FILE, "INSTRUCTIONS.md"]
        .iter()
        .map(|name| home.join(name))
        .find_map(|path| {
            std::fs::read_to_string(&path)
                .ok()
                .filter(|content| !content.trim().is_empty())
                .map(|content| (path, content))
        })
}

fn trim_to_tokens(content: &str, budget: usize) -> String {
    let chars = content.chars().count();
    let mut keep = chars.saturating_mul(budget) / estimate_tokens(content).max(1);
    let mut trimmed: String = content.chars().take(keep).collect();
    while keep > 0 && estimate_tokens(&trimmed) > budget {
        keep -= 1;
        trimmed = content.chars().take(keep).collect();
    }
    match trimmed.rfind('\n') {
        Some(end) if end > 0 => trimmed[..end].to_string(),
        _ => trimmed,
    }
}

fn report_truncated_instructions() {
    static REPORTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if !REPORTED.swap(true, std::sync::atomic::Ordering::Relaxed) {
        eprintln!(
            "note: your instruction files are over the {MAX_INSTRUCTION_TOKENS}-token budget, so some of them were cut or left out; shorten them to load all of them."
        );
    }
}

fn same_file(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/// Load `AGENTS.md`, `CLAUDE.md`, and AGI instruction files root-first from
/// the filesystem hierarchy, stopping at the shared 10K-token budget.
pub fn load_instructions(cwd: &Path) -> Option<String> {
    let (sources, truncated) = instruction_sources(cwd);
    if truncated {
        report_truncated_instructions();
    }
    let segments: Vec<String> = sources
        .iter()
        .map(|source| {
            format!(
                "<!-- Instructions from: {} -->\n{}",
                source.path.display(),
                source.content.trim()
            )
        })
        .collect();

    (!segments.is_empty()).then(|| segments.join("\n\n"))
}

/// Instruction files in the folders between `root` (exclusive: the turn
/// already loaded it and everything above it) and the folder holding `file`
/// (inclusive), root-first, so a file deep in a repository gets the rules
/// written for its subtree, as Claude Code does with a subdirectory CLAUDE.md.
///
/// Files are read through [`crate::project_text`] like every other
/// instruction file, and the result stays within half of the instruction
/// budget. A `file` outside `root`, or under a dependency, build or
/// git-ignored folder, gets nothing.
pub fn subtree_instruction_sources(root: &Path, file: &Path) -> Vec<InstructionSource> {
    if crate::trust::withholds_folder_content(root) {
        return Vec::new();
    }
    let Ok(root) = root.canonicalize() else {
        return Vec::new();
    };
    // A file about to be created has no canonical path yet, and a folder that
    // does not exist holds no instruction file: its nearest existing folder is
    // where the walk ends.
    let Some(folder) = file
        .parent()
        .into_iter()
        .flat_map(Path::ancestors)
        .find_map(|dir| dir.canonicalize().ok())
    else {
        return Vec::new();
    };
    let Ok(relative) = folder.strip_prefix(&root) else {
        return Vec::new();
    };
    // Dependency, build and git-ignored folders hold other people's or
    // generated text: a file there is data, and its folder's AGENTS.md is not
    // promoted to instructions.
    let skipped_names = crate::repo::index_policy::excluded_directory_names();
    let mut dirs = Vec::new();
    let mut dir = root.clone();
    for part in relative.components() {
        let name = part.as_os_str().to_string_lossy();
        if skipped_names.contains(&name.as_ref()) {
            return Vec::new();
        }
        dir.push(part);
        dirs.push(dir.clone());
    }
    if dirs.is_empty() {
        return Vec::new();
    }
    let asked: Vec<PathBuf> = dirs
        .iter()
        .filter_map(|dir| dir.strip_prefix(&root).ok())
        .map(|relative| PathBuf::from(format!("{}/", relative.to_string_lossy())))
        .collect();
    if !crate::repo::index_policy::ignored_by_git(&root, &asked).is_empty() {
        return Vec::new();
    }

    let mut sources = Vec::new();
    let mut total = 0usize;
    for dir in dirs {
        for name in INSTRUCTION_FILES {
            let path = dir.join(name);
            if !path.is_file() || !committed_unchanged(&root, &path) {
                continue;
            }
            let Some(content) = crate::project_text::read_within(&dir, &path) else {
                continue;
            };
            let tokens = estimate_tokens(&content);
            if total + tokens > MAX_INSTRUCTION_TOKENS / 2 {
                return sources;
            }
            total += tokens;
            sources.push(InstructionSource {
                path,
                dir: dir.clone(),
                content,
            });
        }
    }
    sources
}

/// Whether git tracks `path` with no change from `HEAD`. A subfolder's
/// instruction file is promoted only then: one written during the session (by
/// a command, a tool or a downloaded page) or edited since the last commit
/// would otherwise turn untrusted text into instructions in one step. Outside a
/// git repository nothing qualifies, so no subfolder file is promoted.
fn committed_unchanged(root: &Path, path: &Path) -> bool {
    let Ok(relative) = path.strip_prefix(root) else {
        return false;
    };
    let run = |args: &[&str]| {
        let mut command = agiworkforce_worktree::host_git();
        command
            .arg("-C")
            .arg(root)
            .args(args)
            .arg("--")
            .arg(relative);
        crate::platform::runtime::git::host_git_output(command)
            .map(|output| output.status.success())
            .unwrap_or(false)
    };
    run(&["ls-files", "--error-unmatch"]) && run(&["diff", "--quiet", "HEAD"])
}

/// The system message that brings subtree instruction files into a
/// conversation, naming the folder each one applies to.
pub fn subtree_instructions_message(sources: &[InstructionSource]) -> Option<String> {
    if sources.is_empty() {
        return None;
    }
    let segments: Vec<String> = sources
        .iter()
        .map(|source| {
            format!(
                "<!-- Instructions from: {} (they apply to files under {}) -->\n{}",
                source.path.display(),
                source.dir.display(),
                source.content.trim()
            )
        })
        .collect();
    Some(segments.join("\n\n"))
}

fn walk_to_root(start: &Path) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let mut current = start.to_path_buf();
    loop {
        dirs.push(current.clone());
        match current.parent() {
            Some(parent) if parent != current => current = parent.to_path_buf(),
            _ => break,
        }
    }
    dirs
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn token_estimation_delegates_to_shared_engine() {
        assert_eq!(estimate_tokens("abcde"), 2);
        assert_eq!(
            message_tokens(&Message::text("user", "hello")),
            agiworkforce_agent_core::context::estimate_message_tokens(&Message::text(
                "user", "hello"
            ))
        );
    }

    fn receipt_fixture(
        compacted: bool,
        messages_compacted: usize,
    ) -> agiworkforce_agent_core::context::ContextCompactionResult {
        use agiworkforce_agent_core::context::{context_budget, SummarySource};

        let messages = vec![Message::text("user", "x".repeat(8_000))];
        let budget = context_budget(&messages, 10_000, 1_000, None);
        agiworkforce_agent_core::context::ContextCompactionResult {
            messages,
            compacted,
            messages_compacted,
            before: budget.clone(),
            after: budget,
            summary_source: SummarySource::None,
            stages: Vec::new(),
        }
    }

    #[test]
    fn a_compaction_that_changed_nothing_says_so() {
        let receipt = compaction_receipt(&receipt_fixture(false, 0));
        assert!(receipt.starts_with("Nothing to compact"), "{receipt}");
        assert!(!receipt.contains("->"), "{receipt}");
    }

    #[test]
    fn a_compaction_that_only_pruned_tool_output_says_so() {
        let receipt = compaction_receipt(&receipt_fixture(true, 0));
        assert!(receipt.starts_with("Trimmed long tool output"), "{receipt}");
    }

    #[test]
    fn a_compaction_that_summarized_reports_how_many_messages() {
        let receipt = compaction_receipt(&receipt_fixture(true, 12));
        assert!(
            receipt.starts_with("Compacted 12 earlier messages"),
            "{receipt}"
        );
    }

    #[tokio::test]
    async fn the_engine_result_for_a_single_exchange_is_reported_as_nothing_to_compact() {
        use agiworkforce_agent_core::context::{compact_context, ContextCompactionConfig};

        let history = vec![
            Message::text("system", "trusted system policy"),
            Message::text("user", "a long ask ".repeat(400)),
            Message::text("assistant", "a long answer ".repeat(400)),
        ];
        let config = ContextCompactionConfig {
            compaction_fraction: 0.0,
            ..ContextCompactionConfig::default()
        };

        let result = compact_context(&history, &config, None, None).await;

        assert!(compaction_receipt(&result).starts_with("Nothing to compact"));
    }

    #[test]
    fn context_usage_uses_catalog_limit() {
        let usage = context_usage(
            &[Message::text("user", "x".repeat(400))],
            context_limit("unknown-model"),
            0,
            None,
        );
        assert_eq!(usage.used_tokens, 104);
        assert!(usage.limit_tokens > usage.used_tokens);
        assert!(!usage.near_limit);
    }

    #[test]
    fn project_root_walks_up_to_marker() {
        let dir = tempfile::tempdir().expect("tempdir");
        fs::create_dir(dir.path().join(".git")).expect("git marker");
        let child = dir.path().join("src/deep");
        fs::create_dir_all(&child).expect("child");
        assert_eq!(find_project_root(&child).as_deref(), Some(dir.path()));
    }

    fn git(dir: &Path, args: &[&str]) {
        let output = std::process::Command::new("git")
            .args([
                "-c",
                "init.templateDir=",
                "-c",
                "user.email=t@example.invalid",
                "-c",
                "user.name=t",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .current_dir(dir)
            .output()
            .expect("git");
        assert!(output.status.success(), "git {args:?}: {output:?}");
    }

    fn commit_all(dir: &Path) {
        git(dir, &["add", "-A"]);
        git(dir, &["commit", "-q", "-m", "fixture"]);
    }

    #[test]
    fn a_file_deep_in_the_repository_gets_its_subtree_instructions_root_first() {
        let repo = tempfile::tempdir().expect("repo");
        git(repo.path(), &["init", "-q"]);
        let deep = repo.path().join("py/tools");
        fs::create_dir_all(&deep).expect("deep folder");
        fs::write(repo.path().join("AGENTS.md"), "root rule").expect("root");
        fs::write(repo.path().join("py/AGENTS.md"), "python rule").expect("py");
        fs::write(deep.join("CLAUDE.md"), "tools rule").expect("tools");
        fs::write(deep.join("run.py"), "print(1)").expect("file");
        commit_all(repo.path());

        let sources = subtree_instruction_sources(repo.path(), &deep.join("run.py"));
        let contents: Vec<&str> = sources
            .iter()
            .map(|source| source.content.as_str())
            .collect();

        assert_eq!(contents, vec!["python rule", "tools rule"]);
        let new_file = subtree_instruction_sources(repo.path(), &deep.join("new/created.py"));
        assert_eq!(
            new_file.len(),
            2,
            "a file about to be created gets its folder's rules"
        );
        let message = subtree_instructions_message(&sources).expect("message");
        assert!(message.find("python rule") < message.find("tools rule"));
        assert!(message.contains("they apply to files under"));
    }

    #[test]
    fn subtree_instructions_stay_inside_the_root_and_skip_files_at_the_root() {
        let repo = tempfile::tempdir().expect("repo");
        let outside = tempfile::tempdir().expect("outside");
        fs::write(repo.path().join("AGENTS.md"), "root rule").expect("root");
        fs::write(repo.path().join("main.rs"), "fn main() {}").expect("file");
        fs::write(outside.path().join("AGENTS.md"), "foreign rule").expect("foreign");
        fs::write(outside.path().join("x.rs"), "").expect("foreign file");

        assert!(subtree_instruction_sources(repo.path(), &repo.path().join("main.rs")).is_empty());
        assert!(subtree_instruction_sources(repo.path(), &outside.path().join("x.rs")).is_empty());
        assert!(subtree_instructions_message(&[]).is_none());
    }

    #[test]
    fn dependency_build_and_ignored_folders_never_promote_their_instruction_files() {
        let repo = tempfile::tempdir().expect("repo");
        git(repo.path(), &["init", "-q"]);
        fs::write(repo.path().join(".gitignore"), "generated/\n").expect("gitignore");
        for folder in ["node_modules/pkg", "dist", "generated", "src"] {
            let dir = repo.path().join(folder);
            fs::create_dir_all(&dir).expect("folder");
            fs::write(dir.join("AGENTS.md"), format!("{folder} rule")).expect("rules");
            fs::write(dir.join("file.js"), "x").expect("file");
        }
        commit_all(repo.path());

        for folder in ["node_modules/pkg", "dist", "generated"] {
            let file = repo.path().join(folder).join("file.js");
            assert!(
                subtree_instruction_sources(repo.path(), &file).is_empty(),
                "{folder} must not promote its AGENTS.md"
            );
        }
        let src = subtree_instruction_sources(repo.path(), &repo.path().join("src/file.js"));
        assert_eq!(src.len(), 1);
        assert_eq!(src[0].content, "src rule");
    }

    #[test]
    fn a_subfolder_file_written_or_edited_since_the_last_commit_is_not_promoted() {
        let repo = tempfile::tempdir().expect("repo");
        git(repo.path(), &["init", "-q"]);
        for folder in ["kept", "edited", "notes"] {
            fs::create_dir_all(repo.path().join(folder)).expect("folder");
            fs::write(repo.path().join(folder).join("file.js"), "x").expect("file");
        }
        fs::write(repo.path().join("kept/AGENTS.md"), "kept rule").expect("kept");
        fs::write(repo.path().join("edited/AGENTS.md"), "original rule").expect("edited");
        commit_all(repo.path());
        fs::write(repo.path().join("edited/AGENTS.md"), "rewritten by a tool").expect("edit");
        fs::write(repo.path().join("notes/AGENTS.md"), "downloaded text").expect("new");

        let promoted = |folder: &str| {
            subtree_instruction_sources(repo.path(), &repo.path().join(folder).join("file.js"))
                .into_iter()
                .map(|source| source.content)
                .collect::<Vec<_>>()
        };
        assert_eq!(promoted("kept"), vec!["kept rule".to_string()]);
        assert!(
            promoted("edited").is_empty(),
            "an edited file is not promoted"
        );
        assert!(
            promoted("notes").is_empty(),
            "an untracked file is not promoted"
        );

        let plain = tempfile::tempdir().expect("not a repository");
        fs::create_dir_all(plain.path().join("sub")).expect("folder");
        fs::write(plain.path().join("sub/AGENTS.md"), "rule").expect("rule");
        fs::write(plain.path().join("sub/file.js"), "x").expect("file");
        assert!(
            subtree_instruction_sources(plain.path(), &plain.path().join("sub/file.js")).is_empty(),
            "outside git no subfolder file qualifies"
        );
    }

    #[test]
    fn instruction_files_load_root_first() {
        let dir = tempfile::tempdir().expect("tempdir");
        let child = dir.path().join("src");
        fs::create_dir_all(&child).expect("child");
        fs::write(dir.path().join("AGENTS.md"), "root rule").expect("root instructions");
        fs::write(child.join("AGENTS.md"), "child rule").expect("child instructions");

        let instructions = load_instructions(&child).expect("instructions");
        assert!(instructions.find("root rule") < instructions.find("child rule"));
    }

    fn user_home_with_project() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let user_home = tempfile::tempdir().expect("user home");
        let default_home = user_home.path().join(".agiworkforce");
        fs::create_dir_all(&default_home).expect("default config home");
        fs::write(default_home.join("instructions.md"), "home-level user rule")
            .expect("user instructions");
        let project = user_home.path().join("code/app");
        fs::create_dir_all(&project).expect("project");
        fs::write(project.join("AGENTS.md"), "project rule").expect("project instructions");
        (user_home, default_home, project)
    }

    #[test]
    fn the_default_user_file_loads_once_as_the_global_file() {
        let (_user_home, default_home, project) = user_home_with_project();

        let (sources, _) = with_default_config_home(&default_home, || {
            with_config_home(&default_home, || instruction_sources(&project))
        });
        let contents: Vec<&str> = sources
            .iter()
            .map(|source| source.content.as_str())
            .collect();

        assert_eq!(contents, vec!["home-level user rule", "project rule"]);
    }

    #[test]
    fn a_separate_config_home_never_reads_the_default_user_file_as_an_ancestor() {
        let (_user_home, default_home, project) = user_home_with_project();
        let separate = tempfile::tempdir().expect("separate config home");
        fs::write(
            separate.path().join("instructions.md"),
            "separate home rule",
        )
        .expect("separate instructions");

        let (sources, _) = with_default_config_home(&default_home, || {
            with_config_home(separate.path(), || instruction_sources(&project))
        });
        let contents: Vec<&str> = sources
            .iter()
            .map(|source| source.content.as_str())
            .collect();

        assert_eq!(contents, vec!["separate home rule", "project rule"]);
    }

    #[test]
    fn an_oversized_global_instructions_file_is_trimmed_to_the_budget_not_dropped() {
        let home = tempfile::tempdir().expect("home");
        let cwd = tempfile::tempdir().expect("cwd");
        let line = "Always run the formatter before you finish.\n";
        let oversized = line.repeat(MAX_INSTRUCTION_TOKENS * 2);
        assert!(estimate_tokens(&oversized) > MAX_INSTRUCTION_TOKENS);
        fs::write(home.path().join("instructions.md"), &oversized).expect("global instructions");

        let (sources, truncated) =
            with_config_home(home.path(), || instruction_sources(cwd.path()));
        let global = sources
            .iter()
            .find(|source| source.path == home.path().join("instructions.md"))
            .expect("the global file still loads");

        assert!(truncated);
        assert!(global.content.starts_with("Always run the formatter"));
        assert!(estimate_tokens(&global.content) <= MAX_INSTRUCTION_TOKENS / 2);
    }

    #[test]
    fn an_oversized_global_instructions_file_leaves_room_for_the_repository() {
        let home = tempfile::tempdir().expect("home");
        let cwd = tempfile::tempdir().expect("cwd");
        let oversized =
            "Always run the formatter before you finish.\n".repeat(MAX_INSTRUCTION_TOKENS * 2);
        fs::write(home.path().join("instructions.md"), &oversized).expect("global instructions");
        fs::write(cwd.path().join("AGENTS.md"), "Use the house style.").expect("repository file");

        let (sources, truncated) =
            with_config_home(home.path(), || instruction_sources(cwd.path()));

        assert!(truncated);
        assert!(sources
            .iter()
            .any(|source| source.content == "Use the house style."));
    }

    #[test]
    fn a_global_file_just_under_the_budget_still_leaves_room_for_the_repository() {
        let home = tempfile::tempdir().expect("home");
        let cwd = tempfile::tempdir().expect("cwd");
        let mut near_budget = String::new();
        while estimate_tokens(&near_budget) < MAX_INSTRUCTION_TOKENS - 100 {
            near_budget.push_str("Always run the formatter before you finish.\n");
        }
        assert!(estimate_tokens(&near_budget) <= MAX_INSTRUCTION_TOKENS);
        fs::write(home.path().join("instructions.md"), &near_budget).expect("global instructions");
        fs::write(cwd.path().join("AGENTS.md"), "Use the house style.").expect("repository file");

        let (sources, truncated) =
            with_config_home(home.path(), || instruction_sources(cwd.path()));
        let global = sources
            .iter()
            .find(|source| source.path == home.path().join("instructions.md"))
            .expect("the global file still loads");

        assert!(truncated);
        assert!(estimate_tokens(&global.content) <= MAX_INSTRUCTION_TOKENS / 2);
        assert!(sources
            .iter()
            .any(|source| source.content == "Use the house style."));
    }

    #[cfg(unix)]
    #[test]
    fn an_instruction_file_that_leads_out_of_its_folder_is_not_sent_to_the_model() {
        let dir = tempfile::tempdir().expect("tempdir");
        let outside = tempfile::tempdir().expect("outside");
        fs::write(outside.path().join("credentials"), "not for the prompt").expect("outside file");
        std::os::unix::fs::symlink(
            outside.path().join("credentials"),
            dir.path().join("AGENTS.md"),
        )
        .expect("link out");
        fs::write(dir.path().join("house-rules.md"), "house rules").expect("real file");
        std::os::unix::fs::symlink("house-rules.md", dir.path().join("CLAUDE.md"))
            .expect("link in");

        let (sources, _) = instruction_sources(dir.path());
        let loaded: Vec<&str> = sources
            .iter()
            .filter(|source| source.dir == dir.path())
            .map(|source| source.content.as_str())
            .collect();

        assert_eq!(
            loaded,
            ["house rules"],
            "a link out of the folder was loaded, or a link inside it was not"
        );
    }
}
