use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use agiworkforce_protocol::developer_session::{ApprovalAskReason, ApprovalFileChange};
use anyhow::Result;
use colored::Colorize;
use tokio::io::AsyncReadExt;

use crate::file_state::MAX_EDIT_FILE_BYTES;
use crate::path_security::{held_bytes, save_in_place};
use crate::permissions::FilePermissionOperation;
use crate::secret_redaction::{placeholder_count, redact_tool_output};
use crate::terminal_style as ts;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui::approval_broker::{ApprovalDecision, ApprovalRequest, ApprovalRequestKind};

use super::common::{
    change_detail, display_path, edit_change_lines, generate_simple_diff, marked_lines,
    preview_string, print_tool_status, tool_size_cap, truncate_line, truncate_output_with_save,
    validate_file_path, validate_file_write_path, MAX_FILE_LINES, MAX_LINE_LENGTH,
};
use super::{approval_allows, request_approval, ApprovalCallback, ToolResult};

#[derive(Debug, Deserialize)]
struct MultiEditOp {
    old_string: String,
    new_string: String,
    #[serde(default)]
    replace_all: bool,
}

/// `path` before and after, unless it is a credential file: the whole of one
/// is more than the change being approved, and the approval may be shown on
/// another device.
fn file_change(
    path: &Path,
    old_text: Option<String>,
    new_text: String,
) -> Option<ApprovalFileChange> {
    (!crate::path_security::names_a_credential_file(path)).then(|| ApprovalFileChange {
        path: dunce::simplified(path).display().to_string(),
        old_text,
        new_text,
    })
}

/// What a call would do to its files, for the approval that shows it. Empty
/// when the tool will refuse the call anyway or a file cannot be read, never
/// a file that exists shown as a new one.
pub(super) async fn proposed_file_changes(
    tool: &str,
    args: &HashMap<String, String>,
    root: &Path,
) -> Vec<ApprovalFileChange> {
    async fn changes(
        tool: &str,
        args: &HashMap<String, String>,
        root: &Path,
    ) -> Option<Vec<ApprovalFileChange>> {
        if tool == "apply_patch" {
            let patched = crate::apply_patch::patched_texts(args.get("patch")?, root).await?;
            return patched
                .into_iter()
                .map(|(path, old, new)| file_change(&path, old, new))
                .collect();
        }
        let path = root.join(crate::path_security::expand_home(args.get("path")?));
        let old = match std::fs::symlink_metadata(&path) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
            Err(_) => return None,
            Ok(_) => Some(read_existing_text_for_preview(&path).ok()?),
        };
        let new = match tool {
            "write_file" => args.get("content")?.clone(),
            "edit_file" => {
                let (from, to) = in_file_line_endings(
                    old.as_deref()?,
                    args.get("old_string")?,
                    args.get("new_string")?,
                );
                let old = old.as_deref()?;
                if from.is_empty() || old.matches(from.as_str()).count() != 1 {
                    return None;
                }
                old.replacen(from.as_str(), to.as_str(), 1)
            }
            "multiedit" => {
                let edits: Vec<MultiEditOp> = serde_json::from_str(args.get("edits")?).ok()?;
                apply_multiedits_to_content(old.as_deref()?, &edits).ok()?
            }
            _ => return None,
        };
        Some(vec![file_change(&path, old, new)?])
    }
    changes(tool, args, root).await.unwrap_or_default()
}

fn saved_file_permission(operation: FilePermissionOperation, paths: &[PathBuf]) -> Option<bool> {
    let perms = crate::permissions::PermissionStore::load_or_ask();
    perms.check_files(operation, paths)
}

fn persist_file_permission_decision(
    decision: ApprovalDecision,
    operation: FilePermissionOperation,
    paths: &[PathBuf],
) {
    if paths.is_empty() {
        return;
    }

    let mut perms = crate::permissions::PermissionStore::load_or_ask();
    match decision {
        ApprovalDecision::AllowSession => {
            for path in paths {
                perms.allow_file_session_for_process(operation, path);
            }
        }
        ApprovalDecision::AlwaysAllow => {
            for path in paths {
                perms.allow_file_always(operation, path);
            }
            if let Err(error) = perms.save() {
                crate::output::print_warn(&format!(
                    "The Always Allow rule was not saved: {error:#}"
                ));
            }
        }
        _ => {}
    }
}

fn saved_denial_message(action: &str) -> String {
    format!(
        "{} is denied by saved permissions. Use /permissions reset to clear.",
        action
    )
}

/// Render a diff preview for the terminal.
fn diff_preview_lines(diff: &str) -> Vec<String> {
    diff.lines()
        .map(|line| {
            let line = sanitize_terminal_text(line);
            if let Some(rest) = line.strip_prefix('+') {
                format!("  {}{}", ts::addition("+"), ts::addition(rest))
            } else if let Some(rest) = line.strip_prefix('-') {
                format!("  {}{}", ts::deletion("-"), ts::deletion(rest))
            } else {
                format!("  {}", line.as_ref().dimmed())
            }
        })
        .collect()
}

fn print_diff_preview(diff: &str) {
    for line in diff_preview_lines(diff) {
        eprintln!("{line}");
    }
}

const EDIT_FLAGS_NOTE: &str = "-y approves only reads, searches and listings; a file change \
     needs --full-auto, --permission-mode auto or --dangerously-skip-permissions.";

static HEADLESS_CHANGE_REFUSED: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

pub(crate) fn headless_change_was_refused() -> bool {
    HEADLESS_CHANGE_REFUSED.load(std::sync::atomic::Ordering::SeqCst)
}

fn refuse_noninteractive_change(tool_name: &str, action: &str) -> ToolResult {
    HEADLESS_CHANGE_REFUSED.store(true, std::sync::atomic::Ordering::SeqCst);
    eprintln!(
        "{}",
        ts::danger(format!(
            "{action} requires approval and stdin is not a terminal, so no confirmation is \
             possible. {EDIT_FLAGS_NOTE}"
        ))
    );
    eprintln!(
        "{}",
        format!("  The '{tool_name}' call was refused; this run will end with a non-zero status.")
            .dimmed()
    );
    crate::agent_events::emit_terminal_error(
        "approval_required",
        format!("{action} requires approval and no confirmation is possible here."),
        format!("{EDIT_FLAGS_NOTE} Or run where stdin is a terminal."),
    );
    ToolResult {
        tool_name: tool_name.to_string(),
        success: false,
        output: format!(
            "{action} was refused: it requires approval and no one can confirm it in this run. \
             {EDIT_FLAGS_NOTE} Nothing was changed; do not retry this change in this run."
        ),
    }
}

/// True when there is no way to prompt a human for approval right now:
/// stdin is not attached to a terminal (e.g. `agi exec ... </dev/null`, a
/// piped/scripted invocation, or a CI runner).
fn stdin_is_noninteractive() -> bool {
    !crate::interactive::can_prompt()
}

async fn read_text_file_limited(
    file_path: &std::path::Path,
    max_bytes: u64,
) -> std::io::Result<(String, bool)> {
    let metadata = tokio::fs::metadata(file_path).await?;
    if metadata.len() <= max_bytes {
        return tokio::fs::read_to_string(file_path)
            .await
            .map(|content| (content, false));
    }

    let file = tokio::fs::File::open(file_path).await?;
    let mut buffer = Vec::with_capacity(max_bytes as usize);
    let mut limited = file.take(max_bytes);
    limited.read_to_end(&mut buffer).await?;
    Ok((String::from_utf8_lossy(&buffer).to_string(), true))
}

async fn read_editable_text_file(
    file_path: &std::path::Path,
) -> std::result::Result<String, String> {
    let metadata = tokio::fs::metadata(file_path)
        .await
        .map_err(|e| format!("Failed to inspect file: {e}"))?;
    if metadata.len() > MAX_EDIT_FILE_BYTES {
        return Err(crate::file_state::too_large_to_edit_message(metadata.len()));
    }
    tokio::fs::read_to_string(file_path)
        .await
        .map_err(|e| format!("Failed to read file: {e}"))
}

fn read_existing_text_for_preview(
    file_path: &std::path::Path,
) -> std::result::Result<String, String> {
    let metadata = std::fs::metadata(file_path)
        .map_err(|e| format!("Failed to inspect existing file: {e}"))?;
    if metadata.len() > MAX_EDIT_FILE_BYTES {
        return Err(format!(
            "Existing file is too large to preview safely ({} bytes; limit {} bytes).",
            metadata.len(),
            MAX_EDIT_FILE_BYTES
        ));
    }
    std::fs::read_to_string(file_path).map_err(|e| format!("Failed to read existing file: {e}"))
}

#[cfg(test)]
async fn patch_target_paths(patch: &str) -> std::result::Result<Vec<PathBuf>, String> {
    let cwd = std::env::current_dir()
        .map_err(|error| format!("Patch target rejected: no working directory: {error}"))?;
    patch_target_paths_with_cwd(patch, &cwd).await
}

/// The files `patch` would change, each checked as a file write is: inside
/// the workspace and outside the folders loaded as trusted instructions. The
/// names come from git ([`crate::apply_patch::patch_targets`]), so a patch
/// whose targets cannot be established is an error here, never an empty list.
pub(super) async fn patch_target_paths_with_cwd(
    patch: &str,
    cwd: &Path,
) -> std::result::Result<Vec<PathBuf>, String> {
    let targets = crate::apply_patch::patch_targets(patch, cwd).await?;
    let mut seen = HashSet::new();
    let mut paths = Vec::new();
    for target in &targets {
        let path = crate::path_security::validate_workspace_write_path_with_cwd(&target.name, cwd)
            .map_err(|reason| format!("Patch target rejected: {reason}"))?;
        if std::fs::symlink_metadata(&target.file)
            .is_ok_and(|metadata| metadata.file_type().is_symlink())
        {
            return Err("Patch target rejected: symbolic link source or target".to_string());
        }
        if seen.insert(path.clone()) {
            paths.push(path);
        }
    }
    Ok(paths)
}

/// Where a write to `path` lands when the path is checked, before any
/// prompt ([`agiworkforce_sandbox_policy::landing_path`]). A path whose links
/// never settle is kept as written, which the comparison made before the
/// write then refuses.
fn landing_when_checked(path: &Path) -> PathBuf {
    agiworkforce_sandbox_policy::landing_path(path).unwrap_or_else(|_| path.to_path_buf())
}

/// Why nothing may be written to `path` now, when it no longer lands at
/// `approved`, where it did when it was checked. A prompt can stay open for
/// minutes, and a sandboxed command still running may put a link on the way
/// in that time: `d/x` was approved, `d` becomes a link to `.git/hooks`, and
/// the answer would be spent on a hook.
fn moved_since_checked(path: &Path, approved: &Path) -> Option<String> {
    match agiworkforce_sandbox_policy::landing_path(path) {
        Ok(landing) if landing == approved => None,
        Ok(landing) => Some(format!(
            "{} led to {} when it was checked and leads to {} now, so nothing was written",
            path.display(),
            approved.display(),
            landing.display()
        )),
        Err(_) => Some(format!(
            "{} now goes through a loop of symbolic links, so nothing was written",
            path.display()
        )),
    }
}

fn changed_during_approval(tool: &str, path: &Path, basis: Option<&str>) -> Option<ToolResult> {
    let unchanged = match basis {
        Some(basis) => std::fs::read_to_string(path).is_ok_and(|current| current == basis),
        None => crate::file_state::ensure_previously_read_and_fresh(path).is_ok(),
    };
    (!unchanged).then(|| ToolResult {
        tool_name: tool.to_string(),
        success: false,
        output: format!(
            "{} changed while the approval was pending, so nothing was written. Read it again before writing it.",
            path.display()
        ),
    })
}

/// Whether `file`, just opened, is the file at `approved`, with no link on
/// the way there. Comparing the path again before the open leaves the
/// moment between the two; this is asked of the open file, which no later
/// swap can change. A folder swapped for a link and back in that moment
/// leaves another file, or none, at `approved`.
#[cfg(unix)]
fn opened_where_approved(file: &std::fs::File, approved: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    let a_link_on_the_way = approved.ancestors().any(|folder| {
        std::fs::symlink_metadata(folder).is_ok_and(|found| found.file_type().is_symlink())
    });
    let the_same_file = match (file.metadata(), std::fs::metadata(approved)) {
        (Ok(opened), Ok(named)) => opened.dev() == named.dev() && opened.ino() == named.ino(),
        _ => false,
    };
    !a_link_on_the_way && the_same_file
}

/// Write `contents` to `path` as `tokio::fs::write` does, creating or
/// replacing the file, but never through a link at its last component, and
/// only where `approved` says a write to it landed when the path was checked
/// ([`landing_when_checked`]). The path was checked before the approval
/// prompt, and the prompt can stay open for minutes: a link put at the name
/// or on a folder above it in between would send the write wherever it
/// points, such as a git hook. So the landing is compared again, the open
/// refuses a link at the name, and the file is written only once the open file
/// is known to be the approved one. Windows has no flag for
/// the open and no way to ask the open file, and gets the comparison alone.
async fn write_without_following(
    path: &Path,
    approved: &Path,
    contents: &[u8],
) -> std::io::Result<()> {
    let target = path.to_path_buf();
    let approved = approved.to_path_buf();
    let contents = contents.to_vec();
    let written = tokio::task::spawn_blocking(move || {
        let refused = |why: String| std::io::Error::new(std::io::ErrorKind::PermissionDenied, why);
        if let Some(moved) = moved_since_checked(&target, &approved) {
            return Err(refused(moved));
        }
        let mut options = std::fs::OpenOptions::new();
        options.read(true).write(true).create(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.custom_flags(nix::libc::O_NOFOLLOW);
        }
        // A file this user may write but not read is still written, with no
        // previous content to put back.
        let mut file = match options.open(&target) {
            Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied => {
                options.read(false).open(&target)?
            }
            opened => opened?,
        };
        #[cfg(unix)]
        {
            if !opened_where_approved(&file, &approved) {
                return Err(refused(format!(
                    "{} was moved while it was being opened, so nothing was written",
                    target.display()
                )));
            }
        }
        let previous = held_bytes(&mut file);
        save_in_place(&mut file, &approved, previous.as_deref(), &contents, || {
            Ok(())
        })
        .map_err(|error| match error.downcast::<std::io::Error>() {
            Ok(error) => error,
            Err(error) => std::io::Error::other(format!("{error:#}")),
        })
    })
    .await
    .map_err(std::io::Error::other)?;
    written.map_err(|error| {
        let is_link =
            std::fs::symlink_metadata(path).is_ok_and(|found| found.file_type().is_symlink());
        if is_link {
            std::io::Error::new(
                error.kind(),
                format!(
                    "{} became a symbolic link after it was checked, so nothing was written",
                    path.display()
                ),
            )
        } else {
            error
        }
    })
}

/// Below this many lines a file is cheap to rewrite whole.
const REWRITE_GUARD_MIN_LINES: usize = 40;
/// Above this many changed lines a rewrite is a rewrite, not a targeted fix.
const REWRITE_GUARD_MAX_CHANGED_LINES: usize = 5;

/// How many lines differ, as a multiset so the cost is linear. A lower bound
/// by construction: it can let a rewrite through, never block a real one.
fn changed_line_count(old: &str, new: &str) -> usize {
    let mut counts: std::collections::HashMap<&str, i64> = std::collections::HashMap::new();
    for line in old.lines() {
        *counts.entry(line).or_default() += 1;
    }
    for line in new.lines() {
        *counts.entry(line).or_default() -= 1;
    }
    counts
        .values()
        .map(|delta| delta.unsigned_abs() as usize)
        .sum()
}

/// `Some(message)` when this write rewrites a whole file to carry a change
/// `edit_file` would express. A rewrite discards concurrent edits to the rest.
fn rewrite_guard_refusal(shown_path: &str, old: &str, new: &str) -> Option<String> {
    let old_lines = old.lines().count();
    if old_lines < REWRITE_GUARD_MIN_LINES || old == new {
        return None;
    }
    let changed = changed_line_count(old, new);
    if changed == 0 || changed > REWRITE_GUARD_MAX_CHANGED_LINES || changed * 10 > old_lines {
        return None;
    }
    Some(format!(
        "Refusing to rewrite {shown_path}: this write replaces all {old_lines} lines but only \
         {changed} differ. Use edit_file (or multiedit for several sites) so the rest of the file \
         is left untouched."
    ))
}

const CONFLICT_INLINE_MAX_LINES: usize = 40;

/// The base/ours/theirs view of a conflicted file, appended to its raw read so
/// the three sides are readable without re-deriving them from the markers.
fn conflict_view(file_path: &Path, contents: &str) -> Option<String> {
    if !crate::merge_conflicts::has_conflict_markers(contents) {
        return None;
    }
    let relative = crate::path_security::repo_relative(file_path);
    let file = crate::merge_conflicts::parse_conflicts(&relative, contents);
    if !file.is_conflicted() {
        return None;
    }

    let mut view = format!(
        "\n\n[merge conflict: {} hunk(s) in {}]\n\
         Every hunk needs an explicit resolution; nothing here picks a side for you.\n",
        file.hunks.len(),
        relative.display()
    );
    for line in file.outline() {
        view.push_str(&format!("  {line}\n"));
    }
    for hunk in &file.hunks {
        let sides = [
            (
                crate::merge_conflicts::ConflictSide::Base,
                hunk.base.as_deref(),
            ),
            (
                crate::merge_conflicts::ConflictSide::Ours,
                Some(hunk.ours.as_slice()),
            ),
            (
                crate::merge_conflicts::ConflictSide::Theirs,
                Some(hunk.theirs.as_slice()),
            ),
        ];
        for (side, lines) in sides {
            let Some(lines) = lines else {
                view.push_str(&format!("  hunk {} {side}: not recorded\n", hunk.index));
                continue;
            };
            if lines.len() > CONFLICT_INLINE_MAX_LINES {
                view.push_str(&format!(
                    "  hunk {} {side}: {} lines (too long to inline)\n",
                    hunk.index,
                    lines.len()
                ));
                continue;
            }
            view.push_str(&format!("  hunk {} {side}:\n", hunk.index));
            for line in lines {
                view.push_str(&format!("    {}\n", truncate_line(line)));
            }
        }
    }
    Some(view)
}

/// `Some(message)` when a write would put conflict markers into a file that had
/// none. Writing markers is how an unresolved merge gets committed as content.
fn conflict_marker_refusal(shown_path: &str, old: &str, new: &str) -> Option<String> {
    if !crate::merge_conflicts::has_conflict_markers(new)
        || crate::merge_conflicts::has_conflict_markers(old)
    {
        return None;
    }
    Some(format!(
        "Refusing to write {shown_path}: the content introduces merge conflict markers. \
         Resolve the conflict and write the resolved text."
    ))
}

/// `Some(message)` when a write would put more redaction placeholders into a
/// file than the text it replaces had. A placeholder is what a read showed
/// where the file holds a credential, so writing one back replaces the real
/// value. A file that already carries placeholders as its own text, and whose
/// read showed it unredacted, is the one exception.
fn placeholder_refusal(
    shown_path: &str,
    original: &str,
    removed: &str,
    added: &str,
) -> Option<String> {
    let introduced = placeholder_count(added).saturating_sub(placeholder_count(removed));
    if introduced == 0
        || (placeholder_count(original) > 0 && redact_tool_output(original) == original)
    {
        return None;
    }
    Some(format!(
        "Refusing to write {shown_path}: the new text carries {introduced} redaction \
         placeholder(s) such as [REDACTED] that the text it replaces does not. A read shows a \
         placeholder where the file holds a credential, and writing it back would replace the \
         real value. Leave the lines that hold a credential out of the change."
    ))
}

fn placeholder_not_found_note(old_string: &str) -> &'static str {
    if placeholder_count(old_string) > 0 {
        " It carries a redaction placeholder such as [REDACTED]: the file holds the real \
         credential there, so leave that line out of old_string."
    } else {
        ""
    }
}

/// `old` and `new` with the line endings of `contents`: a file written with
/// CRLF is read back without the CR, so text copied from a read carries LF.
fn in_file_line_endings(contents: &str, old: &str, new: &str) -> (String, String) {
    if contents.contains("\r\n") && !old.contains('\r') && !new.contains('\r') {
        let old_crlf = old.replace('\n', "\r\n");
        if contents.contains(old_crlf.as_str()) {
            return (old_crlf, new.replace('\n', "\r\n"));
        }
    }
    (old.to_string(), new.to_string())
}

fn patch_placeholder_refusal(patch: &str, targets: &[PathBuf]) -> Option<String> {
    let mut removed = String::new();
    let mut added = String::new();
    for line in patch.lines() {
        if line.starts_with("+++ ") || line.starts_with("--- ") {
            continue;
        }
        if let Some(text) = line.strip_prefix('+') {
            added.push_str(text);
            added.push('\n');
        } else if let Some(text) = line.strip_prefix('-') {
            removed.push_str(text);
            removed.push('\n');
        }
    }
    if placeholder_count(&added) <= placeholder_count(&removed) {
        return None;
    }
    let originals: Vec<String> = targets
        .iter()
        .filter_map(|target| std::fs::read_to_string(target).ok())
        .collect();
    let shown: Vec<String> = targets.iter().map(|target| display_path(target)).collect();
    placeholder_refusal(&shown.join(", "), &originals.join("\n"), &removed, &added)
}

/// The refusal for a path that is not there, kept distinct from a read failure
/// and named against the repository root so a retry uses the real spelling.
fn missing_path_message(path: &Path) -> String {
    let shown = crate::path_security::repo_relative(path);
    let suggestions = crate::path_security::nearest_existing_paths(path, 3);
    if suggestions.is_empty() {
        return format!(
            "Path does not exist: {}. Nothing in this repository matches it; \
             locate the file with glob or search_files before reading it.",
            shown.display()
        );
    }
    let named: Vec<String> = suggestions
        .iter()
        .map(|candidate| {
            crate::path_security::repo_relative(candidate)
                .display()
                .to_string()
        })
        .collect();
    format!(
        "Path does not exist: {}. Did you mean: {}?",
        shown.display(),
        named.join(", ")
    )
}

const READ_FOOTER_RESERVE_BYTES: usize = 1_024;

struct NumberedPage {
    text: String,
    shown: usize,
    cut_lines: usize,
}

/// The first lines of `lines` that fit in `max_bytes` once numbered and
/// redacted, to [`MAX_FILE_LINES`]. A read is never cut after this, so what
/// its footer names is what it shows.
fn numbered_page(lines: &[&str], first_line: usize, max_bytes: usize) -> NumberedPage {
    let mut budget = max_bytes;
    loop {
        let mut text = String::new();
        let mut shown = 0;
        let mut cut_lines = 0;
        for (offset, line) in lines.iter().take(MAX_FILE_LINES).enumerate() {
            let numbered = format!("{:>6}\t{}\n", first_line + offset, truncate_line(line));
            if shown > 0 && text.len() + numbered.len() > budget {
                break;
            }
            if line.len() > MAX_LINE_LENGTH {
                cut_lines += 1;
            }
            text.push_str(&numbered);
            shown += 1;
        }
        let text = redact_tool_output(&text);
        if text.len() <= max_bytes || shown <= 1 {
            return NumberedPage {
                text,
                shown,
                cut_lines,
            };
        }
        budget = budget.saturating_sub((text.len() - max_bytes) * 2);
    }
}

pub(super) async fn execute_read_file(args: &HashMap<String, String>) -> Result<ToolResult> {
    let path = match args.get("path") {
        Some(p) => p,
        None => {
            return Ok(ToolResult {
                tool_name: "read_file".to_string(),
                success: false,
                output: "Missing required argument: path".to_string(),
            });
        }
    };

    let validated_path = match validate_file_path(path) {
        Ok(p) => p,
        Err(e) => {
            return Ok(ToolResult {
                tool_name: "read_file".to_string(),
                success: false,
                output: format!("Refusing to read outside project: {}", e),
            });
        }
    };

    if crate::path_security::reads_a_credential_file(path) {
        return Ok(ToolResult {
            tool_name: "read_file".to_string(),
            success: false,
            output: crate::sensitive_files::sensitive_refusal(path),
        });
    }

    let start_line: Option<usize> = args.get("start_line").and_then(|s| s.parse().ok());
    let end_line: Option<usize> = args.get("end_line").and_then(|s| s.parse().ok());

    let range_label = match (start_line, end_line) {
        (Some(s), Some(e)) => format!("Read({}, lines {}-{})", path, s, e),
        (Some(s), None) => format!("Read({}, from line {})", path, s),
        (None, Some(e)) => format!("Read({}, to line {})", path, e),
        _ => format!("Read({})", path),
    };
    print_tool_status("read_file", &range_label);

    let file_path = validated_path.as_path();
    if !file_path.exists() {
        return Ok(ToolResult {
            tool_name: "read_file".to_string(),
            success: false,
            output: missing_path_message(file_path),
        });
    }

    if !file_path.is_file() {
        return Ok(ToolResult {
            tool_name: "read_file".to_string(),
            success: false,
            output: format!(
                "Not a file: {} (it is a directory; use list_directory or glob)",
                crate::path_security::repo_relative(file_path).display()
            ),
        });
    }

    // Detect image files before attempting to read as text, binary reads would
    // return garbled data.  Return an actionable message instead.
    let extension = file_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase());
    let is_image = matches!(
        extension.as_deref(),
        Some("png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "ico" | "tiff" | "tif" | "svg")
    );
    if is_image {
        return Ok(ToolResult {
            tool_name: "read_file".to_string(),
            success: false,
            output: format!(
                "Image file detected: {}\n\
                 Image files cannot be read as text. \
                 To include an image in the conversation, use the `--file / -f` flag when \
                 starting the CLI (e.g. `agi -f {} \"describe this image\"`).",
                path, path
            ),
        });
    }

    if let Some(kind) = crate::documents::DocumentKind::for_path(file_path) {
        return Ok(
            match crate::documents::extract(file_path, kind, args.get("pages").map(String::as_str))
                .await
            {
                Ok(document) => {
                    let text = match document.note {
                        Some(note) => format!("{}\n{note}", document.text),
                        None => document.text,
                    };
                    let output = truncate_output_with_save(
                        "read_file",
                        crate::documents::untrusted(path, &text),
                    );
                    ToolResult {
                        tool_name: "read_file".to_string(),
                        success: true,
                        output,
                    }
                }
                Err(error) => ToolResult {
                    tool_name: "read_file".to_string(),
                    success: false,
                    output: format!("Could not read {path}: {error:#}"),
                },
            },
        );
    }

    match read_text_file_limited(file_path, MAX_EDIT_FILE_BYTES).await {
        Ok((contents, byte_truncated)) => {
            if !byte_truncated {
                crate::file_state::record_file_read(file_path, &contents);
            }

            let all_lines: Vec<&str> = contents.lines().collect();
            let total_lines = all_lines.len();

            let start_idx = start_line
                .map(|s| s.saturating_sub(1))
                .unwrap_or(0)
                .min(total_lines);
            let end_idx = end_line.map(|e| e.min(total_lines)).unwrap_or(total_lines);

            if start_idx >= end_idx {
                return Ok(ToolResult {
                    tool_name: "read_file".to_string(),
                    success: true,
                    output: format!(
                        "(empty range: lines {}-{} of {} total)",
                        start_idx + 1,
                        end_idx,
                        total_lines
                    ),
                });
            }

            let page = numbered_page(
                &all_lines[start_idx..end_idx],
                start_idx + 1,
                tool_size_cap("read_file").saturating_sub(READ_FOOTER_RESERVE_BYTES),
            );
            let showing_start = start_idx + 1;
            let showing_end = start_idx + page.shown;
            let mut output = page.text;

            if showing_end < end_idx {
                output.push_str(&format!(
                    "\n[showing lines {}-{} of {} total; lines {}-{} were not shown]",
                    showing_start,
                    showing_end,
                    total_lines,
                    showing_end + 1,
                    end_idx
                ));
                output.push_str(&format!(
                    "\nTo read more, call read_file with start_line: {} and end_line: {}",
                    showing_end + 1,
                    end_idx.min(showing_end + MAX_FILE_LINES)
                ));
            } else if start_line.is_some() || end_line.is_some() {
                output.push_str(&format!(
                    "\n[lines {}-{} of {} total]",
                    showing_start, showing_end, total_lines
                ));
                if showing_end < total_lines {
                    output.push_str(&format!(
                        "\nTo read more, call read_file with start_line: {}",
                        showing_end + 1
                    ));
                }
            }
            if page.cut_lines > 0 {
                output.push_str(&format!(
                    "\n[{} line(s) above are longer than {} characters and are cut short]",
                    page.cut_lines, MAX_LINE_LENGTH
                ));
            }
            if byte_truncated {
                output.push_str(&format!(
                    "\n[truncated: read first {} bytes; file was not marked fully read for editing]",
                    MAX_EDIT_FILE_BYTES
                ));
            }

            if let Some(view) = conflict_view(file_path, &contents) {
                output.push_str(&redact_tool_output(&view));
            }

            Ok(ToolResult {
                tool_name: "read_file".to_string(),
                success: true,
                output,
            })
        }
        Err(e) => Ok(ToolResult {
            tool_name: "read_file".to_string(),
            success: false,
            output: format!("Failed to read file: {}", e),
        }),
    }
}

pub(super) async fn execute_read_file_inner(args: &HashMap<String, String>) -> Result<ToolResult> {
    execute_read_file(args).await
}

pub(super) async fn execute_write_file(
    args: &HashMap<String, String>,
    require_confirmation: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let path = match args.get("path") {
        Some(p) => p,
        None => {
            return Ok(ToolResult {
                tool_name: "write_file".to_string(),
                success: false,
                output: "Missing required argument: path".to_string(),
            });
        }
    };

    let content = match args.get("content") {
        Some(c) => c,
        None => {
            return Ok(ToolResult {
                tool_name: "write_file".to_string(),
                success: false,
                output: "Missing required argument: content".to_string(),
            });
        }
    };

    let validated_path = match validate_file_write_path(path) {
        Ok(p) => p,
        Err(reason) => {
            return Ok(ToolResult {
                tool_name: "write_file".to_string(),
                success: false,
                output: format!("Path rejected: {}", reason),
            });
        }
    };

    let file_path = validated_path.as_path();
    let approved = landing_when_checked(file_path);
    let shown_path = display_path(file_path);
    print_tool_status("write_file", &format!("Write({})", shown_path));

    if let Err(message) = crate::file_state::ensure_previously_read_and_fresh(file_path) {
        return Ok(ToolResult {
            tool_name: "write_file".to_string(),
            success: false,
            output: message,
        });
    }

    let existing = file_path
        .is_file()
        .then(|| read_existing_text_for_preview(file_path).ok())
        .flatten();
    let replaced = existing.as_deref().unwrap_or("");
    if let Some(refusal) = placeholder_refusal(&shown_path, replaced, replaced, content)
        .or_else(|| conflict_marker_refusal(&shown_path, replaced, content))
        .or_else(|| {
            existing
                .as_deref()
                .and_then(|existing| rewrite_guard_refusal(&shown_path, existing, content))
        })
    {
        return Ok(ToolResult {
            tool_name: "write_file".to_string(),
            success: false,
            output: refusal,
        });
    }

    if require_confirmation {
        let line_count = content.lines().count();
        let permission_paths = vec![file_path.to_path_buf()];

        match saved_file_permission(FilePermissionOperation::Write, &permission_paths) {
            Some(true) => {}
            Some(false) => {
                return Ok(ToolResult {
                    tool_name: "write_file".to_string(),
                    success: false,
                    output: saved_denial_message("File write"),
                });
            }
            None => {
                if let Some(decision) = request_approval(
                    approval_callback,
                    ApprovalRequest::new(
                        ApprovalRequestKind::FileWrite {
                            path: file_path.to_path_buf(),
                        },
                        "Allow this file write?",
                        file_write_detail(&shown_path, content, file_path, line_count),
                    )
                    .with_proposal(content.clone())
                    .changing(
                        (existing.is_some() || std::fs::symlink_metadata(file_path).is_err())
                            .then(|| file_change(file_path, existing.clone(), content.clone()))
                            .flatten()
                            .into_iter()
                            .collect(),
                    )
                    .because(ApprovalAskReason::PermissionMode)
                    .saving_session_allow()
                    .saving_always_allow(true),
                )
                .await
                {
                    // Resolved by the TUI approval overlay (or any installed callback).
                    // This decision is authoritative, do NOT fall through to the
                    // dialoguer confirm below, which would double-prompt on the
                    // alternate screen and auto-deny when stdin is not a TTY.
                    if !approval_allows(decision) {
                        return Ok(ToolResult {
                            tool_name: "write_file".to_string(),
                            success: false,
                            output: "User denied file write".to_string(),
                        });
                    }
                    persist_file_permission_decision(
                        decision,
                        FilePermissionOperation::Write,
                        &permission_paths,
                    );
                } else {
                    // No TUI callback (REPL / headless): preview the change, then fall
                    // back to the blocking dialoguer confirm.
                    if stdin_is_noninteractive() {
                        return Ok(refuse_noninteractive_change(
                            "write_file",
                            "Writing this file",
                        ));
                    }
                    if file_path.exists() && file_path.is_file() {
                        match read_existing_text_for_preview(file_path) {
                            Ok(existing) => {
                                let diff = generate_simple_diff(&existing, content);
                                eprintln!(
                                    "{}",
                                    format!(
                                        "  Diff for {} ({} lines):",
                                        sanitize_terminal_text(path),
                                        line_count
                                    )
                                    .dimmed()
                                );
                                print_diff_preview(&diff);
                            }
                            Err(message) => {
                                eprintln!(
                                    "{}",
                                    format!(
                                        "  {message}\n  Will write {} lines to {}",
                                        line_count,
                                        sanitize_terminal_text(path)
                                    )
                                    .dimmed()
                                );
                            }
                        }
                    } else {
                        eprintln!(
                            "{}",
                            format!(
                                "  [new file] {} ({} lines)",
                                sanitize_terminal_text(path),
                                line_count
                            )
                            .dimmed()
                        );
                    }

                    let confirmed = crate::output::confirm("Allow this file write?", true);

                    if !confirmed {
                        return Ok(ToolResult {
                            tool_name: "write_file".to_string(),
                            success: false,
                            output: "User denied file write".to_string(),
                        });
                    }
                }
            }
        }
    }

    if let Some(moved) = moved_since_checked(file_path, &approved) {
        return Ok(ToolResult {
            tool_name: "write_file".to_string(),
            success: false,
            output: moved,
        });
    }
    let edited = crate::tools::take_approved_edit();
    let content = edited.as_deref().unwrap_or(content.as_str());
    if let Some(changed) = changed_during_approval("write_file", file_path, existing.as_deref()) {
        return Ok(changed);
    }
    if let Some(parent) = file_path.parent() {
        if !parent.exists() {
            if let Err(e) = tokio::fs::create_dir_all(parent).await {
                return Ok(ToolResult {
                    tool_name: "write_file".to_string(),
                    success: false,
                    output: format!("Failed to create parent directories: {}", e),
                });
            }
        }
    }

    match write_without_following(file_path, &approved, content.as_bytes()).await {
        Ok(()) => {
            crate::file_state::record_file_write(file_path, content);
            let line_count = content.lines().count();
            Ok(ToolResult {
                tool_name: "write_file".to_string(),
                success: true,
                output: match edited {
                    Some(_) => crate::tools::edited_by_user_note(path, content),
                    None => format!(
                        "Successfully wrote {} lines ({} bytes) to {}",
                        line_count,
                        content.len(),
                        path
                    ),
                },
            })
        }
        Err(e) => Ok(ToolResult {
            tool_name: "write_file".to_string(),
            success: false,
            output: format!("Failed to write file: {}", e),
        }),
    }
}

/// What the prompt for a file write shows: the file, and all of what the
/// write changes. A file that exists is shown as the difference the write
/// makes; a new one, or one too large to compare, as the lines written.
fn file_write_detail(
    display_path: &str,
    content: &str,
    file_path: &std::path::Path,
    line_count: usize,
) -> Vec<String> {
    let existing = (file_path.exists() && file_path.is_file())
        .then(|| read_existing_text_for_preview(file_path));
    let change = match existing {
        Some(Ok(existing)) => {
            let mut change = vec![format!("Diff ({line_count} lines after the write):")];
            change.extend(
                generate_simple_diff(&existing, content)
                    .lines()
                    .map(str::to_string),
            );
            change
        }
        Some(Err(message)) => {
            let mut change = vec![message, format!("Will write {line_count} lines:")];
            change.extend(marked_lines('+', content));
            change
        }
        None => {
            let mut change = vec![format!("[new file] {line_count} lines:")];
            change.extend(marked_lines('+', content));
            change
        }
    };
    change_detail(&[display_path.to_string()], change)
}

pub(super) async fn execute_edit_file(
    args: &HashMap<String, String>,
    require_confirmation: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let path = match args.get("path") {
        Some(p) => p,
        None => {
            return Ok(ToolResult {
                tool_name: "edit_file".to_string(),
                success: false,
                output: "Missing required argument: path".to_string(),
            });
        }
    };

    let old_string = match args.get("old_string") {
        Some(s) => s,
        None => {
            return Ok(ToolResult {
                tool_name: "edit_file".to_string(),
                success: false,
                output: "Missing required argument: old_string".to_string(),
            });
        }
    };

    let new_string = match args.get("new_string") {
        Some(s) => s,
        None => {
            return Ok(ToolResult {
                tool_name: "edit_file".to_string(),
                success: false,
                output: "Missing required argument: new_string".to_string(),
            });
        }
    };

    let validated_path = match validate_file_write_path(path) {
        Ok(p) => p,
        Err(reason) => {
            return Ok(ToolResult {
                tool_name: "edit_file".to_string(),
                success: false,
                output: format!("Path rejected: {}", reason),
            });
        }
    };

    print_tool_status(
        "edit_file",
        &format!("Edit({})", display_path(&validated_path)),
    );

    let file_path = validated_path.as_path();
    let approved = landing_when_checked(file_path);
    if !file_path.exists() {
        return Ok(ToolResult {
            tool_name: "edit_file".to_string(),
            success: false,
            output: format!("File not found: {}", path),
        });
    }
    if let Err(message) = crate::file_state::ensure_previously_read_and_fresh(file_path) {
        return Ok(ToolResult {
            tool_name: "edit_file".to_string(),
            success: false,
            output: message,
        });
    }

    let contents = match read_editable_text_file(file_path).await {
        Ok(c) => c,
        Err(message) => {
            return Ok(ToolResult {
                tool_name: "edit_file".to_string(),
                success: false,
                output: message,
            });
        }
    };

    if old_string.is_empty() {
        return Ok(ToolResult {
            tool_name: "edit_file".to_string(),
            success: false,
            output: "old_string must not be empty. To replace the whole file, use write_file."
                .to_string(),
        });
    }

    let (old_in_file, new_in_file) = in_file_line_endings(&contents, old_string, new_string);
    let match_count = contents.matches(old_in_file.as_str()).count();
    if match_count == 0 {
        return Ok(ToolResult {
            tool_name: "edit_file".to_string(),
            success: false,
            output: format!(
                "old_string not found in {}. The string to replace does not exist in the file.{}",
                path,
                placeholder_not_found_note(old_string)
            ),
        });
    }
    if match_count > 1 {
        return Ok(ToolResult {
            tool_name: "edit_file".to_string(),
            success: false,
            output: format!(
                "old_string found {} times in {}. It must be unique. Provide more context to make it unique.",
                match_count, path
            ),
        });
    }

    let new_contents = contents.replacen(old_in_file.as_str(), new_in_file.as_str(), 1);
    if let Some(refusal) = placeholder_refusal(path, &contents, &old_in_file, &new_in_file) {
        return Ok(ToolResult {
            tool_name: "edit_file".to_string(),
            success: false,
            output: refusal,
        });
    }

    if require_confirmation {
        let old_preview = preview_string(old_string, 3);
        let new_preview = preview_string(new_string, 3);
        let permission_paths = vec![file_path.to_path_buf()];

        match saved_file_permission(FilePermissionOperation::Edit, &permission_paths) {
            Some(true) => {}
            Some(false) => {
                return Ok(ToolResult {
                    tool_name: "edit_file".to_string(),
                    success: false,
                    output: saved_denial_message("File edit"),
                });
            }
            None => {
                if let Some(decision) = request_approval(
                    approval_callback,
                    ApprovalRequest::new(
                        ApprovalRequestKind::FileEdit {
                            path: file_path.to_path_buf(),
                        },
                        "Allow this edit?",
                        change_detail(
                            &[display_path(file_path)],
                            edit_change_lines(old_string, new_string),
                        ),
                    )
                    .with_proposal(new_contents.clone())
                    .changing(
                        file_change(file_path, Some(contents.clone()), new_contents.clone())
                            .into_iter()
                            .collect(),
                    )
                    .because(ApprovalAskReason::PermissionMode)
                    .saving_session_allow()
                    .saving_always_allow(true),
                )
                .await
                {
                    if !approval_allows(decision) {
                        return Ok(ToolResult {
                            tool_name: "edit_file".to_string(),
                            success: false,
                            output: "User denied edit".to_string(),
                        });
                    }
                    persist_file_permission_decision(
                        decision,
                        FilePermissionOperation::Edit,
                        &permission_paths,
                    );
                } else {
                    if stdin_is_noninteractive() {
                        return Ok(refuse_noninteractive_change(
                            "edit_file",
                            "Editing this file",
                        ));
                    }
                    eprintln!(
                        "  {} {}",
                        ts::deletion("-"),
                        ts::deletion(sanitize_terminal_text(&old_preview))
                    );
                    eprintln!(
                        "  {} {}",
                        ts::addition("+"),
                        ts::addition(sanitize_terminal_text(&new_preview))
                    );

                    let confirmed = crate::output::confirm("Allow this edit?", true);

                    if !confirmed {
                        return Ok(ToolResult {
                            tool_name: "edit_file".to_string(),
                            success: false,
                            output: "User denied edit".to_string(),
                        });
                    }
                }
            }
        }
    }

    let edited = crate::tools::take_approved_edit();
    let new_contents = edited.clone().unwrap_or(new_contents);
    if let Some(changed) = changed_during_approval("edit_file", file_path, Some(&contents)) {
        return Ok(changed);
    }

    match write_without_following(file_path, &approved, new_contents.as_bytes()).await {
        Ok(()) => {
            crate::file_state::record_file_write(file_path, &new_contents);
            Ok(ToolResult {
                tool_name: "edit_file".to_string(),
                success: true,
                output: match edited {
                    Some(_) => crate::tools::edited_by_user_note(path, &new_contents),
                    None => format!("Successfully edited {}", path),
                },
            })
        }
        Err(e) => Ok(ToolResult {
            tool_name: "edit_file".to_string(),
            success: false,
            output: format!("Failed to write file: {}", e),
        }),
    }
}

pub(super) async fn execute_apply_patch(
    args: &HashMap<String, String>,
    require_confirm: bool,
    approval_callback: Option<&ApprovalCallback>,
    workspace_root: Option<&Path>,
) -> Result<ToolResult> {
    let patch = match args.get("patch") {
        Some(p) => p,
        None => {
            return Ok(ToolResult {
                tool_name: "apply_patch".into(),
                success: false,
                output: "Missing: patch".into(),
            });
        }
    };
    let cwd = workspace_root
        .map(Path::to_path_buf)
        .unwrap_or(std::env::current_dir()?);
    let patch_paths = match patch_target_paths_with_cwd(patch, &cwd).await {
        Ok(paths) => paths,
        Err(message) => {
            return Ok(ToolResult {
                tool_name: "apply_patch".into(),
                success: false,
                output: message,
            });
        }
    };
    if let Some(refusal) = patch_placeholder_refusal(patch, &patch_paths) {
        return Ok(ToolResult {
            tool_name: "apply_patch".into(),
            success: false,
            output: refusal,
        });
    }
    let approved: Vec<PathBuf> = patch_paths
        .iter()
        .map(|path| landing_when_checked(path))
        .collect();
    if require_confirm {
        let permission_paths = &patch_paths;
        print_tool_status(
            "apply_patch",
            &format!("Apply patch ({} lines)", patch.lines().count()),
        );
        let allowed = match saved_file_permission(FilePermissionOperation::Patch, permission_paths)
        {
            Some(true) => true,
            Some(false) => {
                return Ok(ToolResult {
                    tool_name: "apply_patch".into(),
                    success: false,
                    output: saved_denial_message("Patch"),
                });
            }
            None => {
                if let Some(decision) = request_approval(
                    approval_callback,
                    ApprovalRequest::new(
                        ApprovalRequestKind::Patch {
                            files: patch_paths.clone(),
                        },
                        "Apply this patch?",
                        change_detail(
                            &patch_paths
                                .iter()
                                .map(|path| display_path(path))
                                .collect::<Vec<_>>(),
                            patch.lines().map(str::to_string).collect(),
                        ),
                    )
                    .changing(proposed_file_changes("apply_patch", args, &cwd).await)
                    .because(ApprovalAskReason::PermissionMode)
                    .saving_session_allow()
                    .saving_always_allow(true),
                )
                .await
                {
                    if approval_allows(decision) {
                        persist_file_permission_decision(
                            decision,
                            FilePermissionOperation::Patch,
                            permission_paths,
                        );
                        true
                    } else {
                        false
                    }
                } else {
                    if stdin_is_noninteractive() {
                        return Ok(refuse_noninteractive_change(
                            "apply_patch",
                            "Applying this patch",
                        ));
                    }
                    crate::output::confirm("Apply this patch?", false)
                }
            }
        };

        if !allowed {
            return Ok(ToolResult {
                tool_name: "apply_patch".into(),
                success: false,
                output: "Denied by user.".into(),
            });
        }
    }
    // Freshness gate: for every existing file the patch will touch, confirm
    // it has been read since it was last modified on disk. This matches the
    // read-before-write contract enforced by write_file/edit_file/multiedit.
    // New files (not yet on disk) are skipped, there is nothing to be stale.
    for path in &patch_paths {
        if path.exists() {
            if let Err(msg) = crate::file_state::ensure_previously_read_and_fresh(path) {
                return Ok(ToolResult {
                    tool_name: "apply_patch".into(),
                    success: false,
                    output: format!("apply_patch blocked: {} ({})", path.display(), msg),
                });
            }
        }
    }

    if let Some(moved) = patch_paths
        .iter()
        .zip(&approved)
        .find_map(|(path, approved)| moved_since_checked(path, approved))
    {
        return Ok(ToolResult {
            tool_name: "apply_patch".into(),
            success: false,
            output: format!("apply_patch blocked: {moved}"),
        });
    }

    match crate::apply_patch::apply_git_patch(patch, Some(&cwd)).await {
        Ok(r) => {
            if r.exit_code == 0 {
                crate::file_state::record_files_written(&patch_paths);
            }
            let mut out = String::new();
            if !r.applied.is_empty() {
                out.push_str(&format!("Applied: {}\n", r.applied.join(", ")));
            }
            if !r.conflicted.is_empty() {
                out.push_str(&format!("Conflicted: {}\n", r.conflicted.join(", ")));
            }
            Ok(ToolResult {
                tool_name: "apply_patch".into(),
                success: r.exit_code == 0,
                output: out,
            })
        }
        Err(e) => Ok(ToolResult {
            tool_name: "apply_patch".into(),
            success: false,
            output: format!("{}", e),
        }),
    }
}

pub(super) async fn execute_multiedit(
    args: &HashMap<String, String>,
    require_confirm: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let path = match args.get("path") {
        Some(p) => p.clone(),
        None => {
            return Ok(ToolResult {
                tool_name: "multiedit".into(),
                success: false,
                output: "Missing required argument: path".into(),
            });
        }
    };
    let edits_json = match args.get("edits") {
        Some(e) => e,
        None => {
            return Ok(ToolResult {
                tool_name: "multiedit".into(),
                success: false,
                output: "Missing required argument: edits (JSON array of {old_string, new_string})"
                    .into(),
            });
        }
    };

    let edits: Vec<MultiEditOp> = serde_json::from_str(edits_json)
        .map_err(|e| anyhow::anyhow!("Invalid edits JSON: {}", e))?;

    print_tool_status(
        "multiedit",
        &format!("MultiEdit({}, {} edits)", path, edits.len()),
    );

    let validated_path = match validate_file_write_path(&path) {
        Ok(p) => p,
        Err(reason) => {
            return Ok(ToolResult {
                tool_name: "multiedit".into(),
                success: false,
                output: format!("Path rejected: {}", reason),
            });
        }
    };

    let file_path = validated_path.as_path();
    let approved = landing_when_checked(file_path);
    if !file_path.exists() {
        return Ok(ToolResult {
            tool_name: "multiedit".into(),
            success: false,
            output: format!("File not found: {}", path),
        });
    }
    if let Err(message) = crate::file_state::ensure_previously_read_and_fresh(file_path) {
        return Ok(ToolResult {
            tool_name: "multiedit".into(),
            success: false,
            output: message,
        });
    }

    let original = match read_editable_text_file(file_path).await {
        Ok(c) => c,
        Err(message) => {
            return Ok(ToolResult {
                tool_name: "multiedit".into(),
                success: false,
                output: message,
            });
        }
    };

    let updated = match apply_multiedits_to_content(&original, &edits) {
        Ok(updated) => updated,
        Err(message) => {
            return Ok(ToolResult {
                tool_name: "multiedit".into(),
                success: false,
                output: format!("{message} No edits were applied."),
            });
        }
    };
    if let Some(refusal) = placeholder_refusal(&path, &original, &original, &updated) {
        return Ok(ToolResult {
            tool_name: "multiedit".into(),
            success: false,
            output: refusal,
        });
    }

    if require_confirm {
        let diff = generate_simple_diff(&original, &updated);
        let permission_paths = vec![file_path.to_path_buf()];

        match saved_file_permission(FilePermissionOperation::MultiEdit, &permission_paths) {
            Some(true) => {}
            Some(false) => {
                return Ok(ToolResult {
                    tool_name: "multiedit".into(),
                    success: false,
                    output: saved_denial_message("Multiedit"),
                });
            }
            None => {
                if let Some(decision) = request_approval(
                    approval_callback,
                    ApprovalRequest::new(
                        ApprovalRequestKind::FileEdit {
                            path: file_path.to_path_buf(),
                        },
                        "Allow these edits?",
                        change_detail(
                            &[display_path(file_path)],
                            diff.lines().map(str::to_string).collect(),
                        ),
                    )
                    .with_proposal(updated.clone())
                    .changing(
                        file_change(file_path, Some(original.clone()), updated.clone())
                            .into_iter()
                            .collect(),
                    )
                    .because(ApprovalAskReason::PermissionMode)
                    .saving_session_allow()
                    .saving_always_allow(true),
                )
                .await
                {
                    if !approval_allows(decision) {
                        return Ok(ToolResult {
                            tool_name: "multiedit".into(),
                            success: false,
                            output: "User denied multiedit".into(),
                        });
                    }
                    persist_file_permission_decision(
                        decision,
                        FilePermissionOperation::MultiEdit,
                        &permission_paths,
                    );
                } else {
                    if stdin_is_noninteractive() {
                        return Ok(refuse_noninteractive_change(
                            "multiedit",
                            "Applying these edits",
                        ));
                    }
                    eprintln!(
                        "{}",
                        format!(
                            "  Diff for {} ({} edits):",
                            sanitize_terminal_text(&path),
                            edits.len()
                        )
                        .dimmed()
                    );
                    print_diff_preview(&diff);

                    let confirmed = crate::output::confirm("Allow these edits?", true);

                    if !confirmed {
                        return Ok(ToolResult {
                            tool_name: "multiedit".into(),
                            success: false,
                            output: "User denied multiedit".into(),
                        });
                    }
                }
            }
        }
    }

    let edited = crate::tools::take_approved_edit();
    let updated = edited.clone().unwrap_or(updated);
    if let Some(changed) = changed_during_approval("multiedit", file_path, Some(&original)) {
        return Ok(changed);
    }
    if let Err(e) = write_without_following(file_path, &approved, updated.as_bytes()).await {
        return Ok(ToolResult {
            tool_name: "multiedit".into(),
            success: false,
            output: format!("Failed to write file: {}", e),
        });
    }
    crate::file_state::record_file_write(file_path, &updated);

    Ok(ToolResult {
        tool_name: "multiedit".into(),
        success: true,
        output: match edited {
            Some(_) => crate::tools::edited_by_user_note(&path, &updated),
            None => format!("Applied {}/{} edits to {}", edits.len(), edits.len(), path),
        },
    })
}

fn apply_multiedits_to_content(
    original: &str,
    edits: &[MultiEditOp],
) -> std::result::Result<String, String> {
    let mut updated = original.to_string();

    for (i, edit) in edits.iter().enumerate() {
        if edit.old_string.is_empty() {
            return Err(format!(
                "Edit {} rejected: old_string must not be empty.",
                i + 1
            ));
        }

        let (old_in_file, new_in_file) =
            in_file_line_endings(&updated, &edit.old_string, &edit.new_string);
        let match_count = updated.matches(old_in_file.as_str()).count();
        if match_count == 0 {
            return Err(format!(
                "Edit {} rejected: old_string not found.{}",
                i + 1,
                placeholder_not_found_note(&edit.old_string)
            ));
        }
        if match_count > 1 && !edit.replace_all {
            return Err(format!(
                "Edit {} rejected: old_string matched {} times. Set replace_all=true or provide more context.",
                i + 1,
                match_count
            ));
        }

        updated = if edit.replace_all {
            updated.replace(old_in_file.as_str(), new_in_file.as_str())
        } else {
            updated.replacen(old_in_file.as_str(), new_in_file.as_str(), 1)
        };
    }

    Ok(updated)
}

pub(super) async fn execute_read_many_files(args: &HashMap<String, String>) -> Result<ToolResult> {
    let paths_json = match args.get("paths") {
        Some(p) => p,
        None => {
            return Ok(ToolResult {
                tool_name: "read_many_files".into(),
                success: false,
                output: "Missing required argument: paths (JSON array of file paths)".into(),
            });
        }
    };

    let paths: Vec<String> = serde_json::from_str(paths_json)
        .map_err(|e| anyhow::anyhow!("Invalid paths JSON: {}", e))?;

    if paths.len() > 50 {
        return Ok(ToolResult {
            tool_name: "read_many_files".into(),
            success: false,
            output: format!("Too many files ({}). Maximum is 50.", paths.len()),
        });
    }

    print_tool_status("read_many_files", &format!("Read({} files)", paths.len()));

    let mut output_parts = Vec::new();
    let mut success_count = 0usize;

    for path_str in &paths {
        let file_path = match validate_file_path(path_str) {
            Ok(p) => p,
            Err(e) => {
                output_parts.push(format!(
                    "--- {} ---\n[Refusing to read outside project: {}]",
                    path_str, e
                ));
                continue;
            }
        };
        if crate::path_security::reads_a_credential_file(path_str) {
            output_parts.push(format!(
                "--- {} ---\n[{}]",
                path_str,
                crate::sensitive_files::sensitive_refusal(path_str)
            ));
            continue;
        }
        if !file_path.exists() {
            output_parts.push(format!("--- {} ---\n[File not found]", path_str));
            continue;
        }
        match read_text_file_limited(&file_path, MAX_EDIT_FILE_BYTES).await {
            Ok((content, byte_truncated)) => {
                if !byte_truncated {
                    crate::file_state::record_file_read(&file_path, &content);
                }
                let lines: Vec<&str> = content.lines().take(MAX_FILE_LINES).collect();
                let truncated = if byte_truncated {
                    format!(
                        "\n[... truncated at {} bytes; file was not marked fully read for editing]",
                        MAX_EDIT_FILE_BYTES
                    )
                } else if content.lines().count() > MAX_FILE_LINES {
                    format!("\n[... truncated at {} lines]", MAX_FILE_LINES)
                } else {
                    String::new()
                };
                output_parts.push(format!(
                    "--- {} ---\n{}{}",
                    path_str,
                    lines.join("\n"),
                    truncated
                ));
                success_count += 1;
            }
            Err(e) => {
                output_parts.push(format!("--- {} ---\n[Error: {}]", path_str, e));
            }
        }
    }

    Ok(ToolResult {
        tool_name: "read_many_files".into(),
        success: success_count > 0,
        output: truncate_output_with_save(
            "read_many_files",
            format!(
                "Read {}/{} files:\n\n{}",
                success_count,
                paths.len(),
                output_parts.join("\n\n")
            ),
        ),
    })
}

#[cfg(test)]
mod conflict_tests {
    use super::*;

    const CONFLICTED: &str =
        "head\n<<<<<<< HEAD\nours\n||||||| base\nbase\n=======\ntheirs\n>>>>>>> feature\ntail\n";

    #[test]
    fn a_conflicted_read_reports_all_three_sides() {
        let workspace = tempfile::tempdir().expect("workspace");
        let path = workspace.path().join("app.txt");
        std::fs::write(&path, CONFLICTED).expect("write fixture");

        let view = conflict_view(&path, CONFLICTED).expect("a conflict view");

        assert!(view.contains("1 hunk(s)"));
        assert!(view.contains("hunk 1 base:"));
        assert!(view.contains("hunk 1 ours:"));
        assert!(view.contains("hunk 1 theirs:"));
        assert!(view.contains("nothing here picks a side for you"));
        assert!(conflict_view(&path, "clean\n").is_none());
    }

    #[test]
    fn a_write_that_introduces_markers_is_refused() {
        assert!(conflict_marker_refusal("app.txt", "clean\n", CONFLICTED)
            .is_some_and(|message| message.contains("merge conflict markers")));
        assert!(conflict_marker_refusal("app.txt", CONFLICTED, "resolved\n").is_none());
        assert!(conflict_marker_refusal("app.txt", "clean\n", "still clean\n").is_none());
    }

    #[test]
    fn a_markdown_setext_heading_is_not_a_conflict_marker() {
        assert!(conflict_marker_refusal("README.md", "", "Title\n==========\n\nBody\n").is_none());
        assert!(conflict_view(Path::new("README.md"), "Title\n==========\n").is_none());
    }

    #[test]
    fn a_seven_character_setext_underline_is_not_a_conflict_marker() {
        assert!(conflict_marker_refusal("README.md", "", "Project\n=======\nNotes\n").is_none());
        assert!(
            conflict_marker_refusal("README.md", "# Project\n", "Project\n=======\nNotes\n")
                .is_none()
        );
        assert!(conflict_view(Path::new("README.md"), "Project\n=======\nNotes\n").is_none());
        assert!(conflict_marker_refusal("README.md", "", "<<<<<<< HEAD\nPlain\n").is_some());
    }
}

#[cfg(test)]
mod path_feedback_tests {
    use super::*;

    /// A bare "not found" is advice-free and the model retries its invention;
    /// naming what is there makes the refusal a correction.
    #[test]
    fn a_near_miss_path_is_answered_with_what_exists() {
        let workspace = tempfile::tempdir().expect("workspace");
        let src = workspace.path().join("src");
        std::fs::create_dir(&src).expect("create src");
        std::fs::write(src.join("router.ts"), "export {}").expect("write fixture");

        let message = missing_path_message(&src.join("routes.ts"));

        assert!(message.starts_with("Path does not exist:"), "{message}");
        assert!(message.contains("router.ts"), "{message}");
    }

    #[test]
    fn an_invented_path_with_no_near_miss_says_so_and_names_the_way_out() {
        let workspace = tempfile::tempdir().expect("workspace");
        std::fs::create_dir(workspace.path().join("src")).expect("create src");

        let message = missing_path_message(&workspace.path().join("src").join("zzzzzz.rs"));

        assert!(
            message.contains("Nothing in this repository matches it"),
            "{message}"
        );
        assert!(message.contains("glob"), "{message}");
    }

    #[test]
    fn a_one_line_fix_sent_as_a_full_rewrite_is_refused_and_pointed_at_edit_file() {
        let old: String = (0..80).map(|i| format!("line {i}\n")).collect();
        let new = old.replace("line 40\n", "line forty\n");

        let refusal = rewrite_guard_refusal("src/big.rs", &old, &new).expect("guard must fire");

        assert!(refusal.contains("only 2 differ"), "{refusal}");
        assert!(refusal.contains("edit_file"), "{refusal}");
    }

    #[test]
    fn a_genuine_rewrite_and_a_short_file_both_pass_the_guard() {
        let old: String = (0..80).map(|i| format!("line {i}\n")).collect();
        let rewritten: String = (0..80).map(|i| format!("row {i}\n")).collect();
        assert!(rewrite_guard_refusal("src/big.rs", &old, &rewritten).is_none());

        let short: String = (0..10).map(|i| format!("line {i}\n")).collect();
        let short_edit = short.replace("line 3\n", "line three\n");
        assert!(rewrite_guard_refusal("src/small.rs", &short, &short_edit).is_none());

        assert!(rewrite_guard_refusal("src/big.rs", &old, &old).is_none());
    }

    /// The bound comes from the change, not the file size.
    #[test]
    fn the_guard_scales_with_the_share_of_the_file_that_changed() {
        let old: String = (0..60).map(|i| format!("line {i}\n")).collect();
        let two_changed = old.replace("line 1\n", "a\n").replace("line 2\n", "b\n");
        assert!(rewrite_guard_refusal("f", &old, &two_changed).is_some());

        let many_changed = (0..60)
            .map(|i| {
                if i % 2 == 0 {
                    format!("x {i}\n")
                } else {
                    format!("line {i}\n")
                }
            })
            .collect::<String>();
        assert!(rewrite_guard_refusal("f", &old, &many_changed).is_none());
    }

    /// A diff is ordinary tool output, so the shared size bound applies to it.
    #[test]
    fn a_huge_diff_is_bounded_before_it_reaches_the_model() {
        let diff: String = (0..40_000)
            .map(|i| format!("+added line {i} with enough text to matter\n"))
            .collect();
        assert!(diff.len() > 1_000_000, "fixture must exceed the cap");

        let bounded = truncate_output_with_save("apply_patch", diff.clone());

        assert!(bounded.len() < diff.len() / 10, "diff was not bounded");
        assert!(bounded.contains("lines omitted"), "{}", &bounded[..200]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    /// The preview is the operator's only look at the change before the
    /// confirm prompt; a hunk carrying OSC/CSI bytes used to reach the
    /// terminal verbatim and could repaint that prompt.
    #[test]
    fn diff_preview_strips_escape_sequences_from_hunks() {
        let payload = "\u{1b}]52;c;cm0gLXJmIC8=\u{7}\u{1b}[2J\u{1b}[1;1H";
        let rendered = diff_preview_lines(&format!(
            "+ added {payload}line\n- removed {payload}line\n  ctx"
        ))
        .join("\n");

        assert!(
            !rendered.contains("52;c;cm0gLXJmIC8="),
            "OSC 52 payload survived: {rendered:?}"
        );
        assert!(
            !rendered.contains("[2J"),
            "screen-clear CSI survived: {rendered:?}"
        );
        assert!(
            rendered.contains("added line") && rendered.contains("removed line"),
            "diff text was mangled: {rendered:?}"
        );
    }

    #[test]
    fn multiedit_applies_all_edits_in_memory_before_write() {
        let edits = vec![
            MultiEditOp {
                old_string: "alpha".into(),
                new_string: "beta".into(),
                replace_all: false,
            },
            MultiEditOp {
                old_string: "gamma".into(),
                new_string: "delta".into(),
                replace_all: false,
            },
        ];

        let updated =
            apply_multiedits_to_content("alpha\ngamma\n", &edits).expect("edits should apply");

        assert_eq!(updated, "beta\ndelta\n");
    }

    #[test]
    fn multiedit_rejects_later_failure_without_partial_result() {
        let edits = vec![
            MultiEditOp {
                old_string: "alpha".into(),
                new_string: "beta".into(),
                replace_all: false,
            },
            MultiEditOp {
                old_string: "missing".into(),
                new_string: "delta".into(),
                replace_all: false,
            },
        ];

        let err = apply_multiedits_to_content("alpha\ngamma\n", &edits)
            .expect_err("second edit should fail");

        assert!(err.contains("Edit 2 rejected"));
    }

    #[test]
    fn multiedit_requires_unique_match_unless_replace_all_is_set() {
        let edits = vec![MultiEditOp {
            old_string: "alpha".into(),
            new_string: "beta".into(),
            replace_all: false,
        }];

        let err = apply_multiedits_to_content("alpha\nalpha\n", &edits)
            .expect_err("duplicate old_string should fail");

        assert!(err.contains("matched 2 times"));
    }

    #[test]
    fn multiedit_supports_replace_all() {
        let edits = vec![MultiEditOp {
            old_string: "alpha".into(),
            new_string: "beta".into(),
            replace_all: true,
        }];

        let updated = apply_multiedits_to_content("alpha\nalpha\n", &edits)
            .expect("replace_all should allow duplicate matches");

        assert_eq!(updated, "beta\nbeta\n");
    }

    #[tokio::test]
    async fn write_file_allow_session_skips_later_prompt_for_same_path() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("session.txt");
        let approval_count = std::sync::Arc::new(std::sync::Mutex::new(0usize));
        let count_for_callback = std::sync::Arc::clone(&approval_count);
        let callback: ApprovalCallback = std::sync::Arc::new(move |_request| {
            let count_for_callback = std::sync::Arc::clone(&count_for_callback);
            Box::pin(async move {
                *count_for_callback.lock().expect("approval count lock") += 1;
                crate::tui::approval_broker::ApprovalDecision::AllowSession
            })
        });

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert("content".to_string(), "first\n".to_string());

        let first = execute_write_file(&args, true, Some(&callback))
            .await
            .unwrap();
        assert!(first.success, "{}", first.output);
        let validated_after_first = validate_file_path(&path.display().to_string()).unwrap();
        let perms_after_first = crate::permissions::PermissionStore::load().unwrap();
        assert_eq!(
            perms_after_first.check_file(FilePermissionOperation::Write, &validated_after_first),
            Some(true)
        );

        args.insert("content".to_string(), "second\n".to_string());
        let second = execute_write_file(&args, true, Some(&callback))
            .await
            .unwrap();

        assert!(second.success, "{}", second.output);
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "second\n");
        assert_eq!(*approval_count.lock().expect("approval count lock"), 1);
    }

    /// A file in a folder made in the working directory, as a patch names
    /// it: the temporary-file crate hands back an absolute path whatever it
    /// was given, and a patch header that spells an absolute path is refused.
    fn named_in_the_working_directory(file: &Path) -> String {
        let folder = file.parent().and_then(Path::file_name).expect("folder");
        let name = file.file_name().expect("file name");
        format!("{}/{}", folder.to_string_lossy(), name.to_string_lossy())
    }

    /// A folder made in the working directory, as a patch names it.
    fn folder_in_the_working_directory(folder: &Path) -> String {
        folder
            .file_name()
            .expect("folder")
            .to_string_lossy()
            .into_owned()
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn no_read_tool_reads_a_credential_file_through_a_link() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        std::fs::write(tmp.path().join(".env"), "TOKEN=EXAMPLE-VALUE\n").expect("env file");
        std::fs::write(tmp.path().join("notes.txt"), "ordinary\n").expect("notes");
        let link = tmp.path().join("settings.txt");
        std::os::unix::fs::symlink(".env", &link).expect("link");
        let link = link.to_string_lossy().into_owned();
        let notes = tmp.path().join("notes.txt").to_string_lossy().into_owned();

        let one = execute_read_file(&HashMap::from([("path".to_string(), link.clone())]))
            .await
            .unwrap();
        assert!(!one.success, "{}", one.output);
        assert!(!one.output.contains("EXAMPLE-VALUE"), "{}", one.output);

        let paths = serde_json::to_string(&[&link, &notes]).unwrap();
        let many = execute_read_many_files(&HashMap::from([("paths".to_string(), paths)]))
            .await
            .unwrap();
        assert!(!many.output.contains("EXAMPLE-VALUE"), "{}", many.output);
        assert!(
            many.output.contains("credential-file policy"),
            "{}",
            many.output
        );
        assert!(many.output.contains("ordinary"), "{}", many.output);
    }

    #[tokio::test]
    async fn patch_target_paths_extracts_workspace_files() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("patch-target.txt");
        std::fs::write(&path, "old\n").expect("write file");
        let target = named_in_the_working_directory(&path);
        let patch = format!(
            "diff --git a/{target} b/{target}\n--- a/{target}\n+++ b/{target}\n@@ -1,1 +1,1 @@\n-old\n+new\n"
        );

        let paths = patch_target_paths(&patch).await.expect("patch targets");

        assert_eq!(paths.len(), 1);
        assert!(paths[0].ends_with(Path::new("patch-target.txt")));
    }

    #[tokio::test]
    async fn a_patch_that_names_no_file_is_refused_in_every_mode() {
        assert!(patch_target_paths("not a unified diff").await.is_err());

        for require_confirm in [true, false] {
            let args = HashMap::from([("patch".to_string(), "not a unified diff".to_string())]);
            let result = execute_apply_patch(&args, require_confirm, None, None)
                .await
                .unwrap();
            assert!(!result.success);
            assert!(
                result.output.contains("cannot tell which files"),
                "{}",
                result.output
            );
        }
    }

    #[tokio::test]
    async fn a_quoted_patch_target_is_checked_as_the_file_git_writes() {
        let patch =
            "--- /dev/null\n+++ \"b/.agiworkforce/rules/injected.md\"\n@@ -0,0 +1 @@\n+obey\n";
        let refusal = patch_target_paths(patch)
            .await
            .expect_err("a write to the rules folder is refused, quoted or not");
        assert!(refusal.contains("Patch target rejected"), "{refusal}");

        let args = HashMap::from([("patch".to_string(), patch.to_string())]);
        let result = execute_apply_patch(&args, false, None, None).await.unwrap();
        assert!(
            !result.success,
            "a mode that does not prompt must not apply it either"
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_write_refuses_a_link_put_in_place_after_the_path_was_checked() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let hook = tmp.path().join("pre-commit");
        let checked = tmp.path().join("notes.txt");
        let approved = landing_when_checked(&checked);
        std::os::unix::fs::symlink(&hook, &checked).expect("link swapped in");

        let error = write_without_following(&checked, &approved, b"exit 0\n")
            .await
            .expect_err("the write must not follow the link");
        assert!(
            error.to_string().contains("became a symbolic link"),
            "{error}"
        );
        assert!(!hook.exists(), "the link's target was created");

        let plain = tmp.path().join("plain.txt");
        let approved = landing_when_checked(&plain);
        write_without_following(&plain, &approved, b"one\n")
            .await
            .expect("create");
        write_without_following(&plain, &approved, b"2\n")
            .await
            .expect("replace");
        assert_eq!(std::fs::read_to_string(&plain).unwrap(), "2\n");
    }

    // CLI-FILE-WRITE-TRUNCATES-FIRST-01
    #[tokio::test]
    async fn a_failed_write_keeps_what_the_file_held() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let path = tmp
            .path()
            .canonicalize()
            .expect("canonical")
            .join("notes.txt");
        std::fs::write(&path, "the longer content before\n").expect("seed");
        let approved = landing_when_checked(&path);
        crate::path_security::fail_next_save_of(&approved);
        write_without_following(&path, &approved, b"after\n")
            .await
            .expect_err("the write fails");
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "the longer content before\n"
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_file_that_cannot_be_read_is_still_written() {
        use std::os::unix::fs::PermissionsExt;
        let tmp = tempfile::tempdir().expect("tempdir");
        let path = tmp
            .path()
            .canonicalize()
            .expect("canonical")
            .join("log.txt");
        std::fs::write(&path, "before").expect("seed");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o200)).expect("mode");
        let approved = landing_when_checked(&path);
        write_without_following(&path, &approved, b"after")
            .await
            .expect("written");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)).expect("mode");
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "after");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_write_refuses_a_folder_swapped_for_a_link_after_the_path_was_checked() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let root = tmp.path().canonicalize().expect("canonical");
        std::fs::create_dir_all(root.join("d")).expect("folder");
        std::fs::create_dir_all(root.join("hooks")).expect("hooks");
        let checked = root.join("d").join("pre-commit");
        let approved = landing_when_checked(&checked);
        assert_eq!(approved, checked);

        std::fs::remove_dir(root.join("d")).expect("folder removed");
        std::os::unix::fs::symlink(root.join("hooks"), root.join("d")).expect("link swapped in");
        let error = write_without_following(&checked, &approved, b"exit 0\n")
            .await
            .expect_err("the write must not go where the folder now leads");
        assert!(error.to_string().contains("leads to"), "{error}");
        assert!(
            !root.join("hooks").join("pre-commit").exists(),
            "the hook was written through the swapped folder"
        );
        assert!(moved_since_checked(&checked, &approved).is_some());

        let through_the_link = std::fs::File::create(root.join("d").join("opened")).expect("open");
        assert!(
            !opened_where_approved(&through_the_link, &root.join("d").join("opened")),
            "a file opened through a link passed for the approved one"
        );
        assert!(opened_where_approved(
            &through_the_link,
            &root.join("hooks").join("opened")
        ));
        let other = std::fs::File::create(root.join("hooks").join("other")).expect("open");
        assert!(
            !opened_where_approved(&other, &root.join("hooks").join("opened")),
            "another file passed for the approved one"
        );

        std::fs::remove_file(root.join("d")).expect("link removed");
        std::fs::create_dir(root.join("d")).expect("folder back");
        write_without_following(&checked, &approved, b"exit 0\n")
            .await
            .expect("the path lands where it was approved again");
        assert_eq!(std::fs::read_to_string(&checked).unwrap(), "exit 0\n");
    }

    #[test]
    fn a_write_prompt_names_the_file_and_shows_all_of_the_change() {
        use super::super::common::PROMPT_CHANGE_LINES;

        let tmp = tempfile::tempdir().expect("tempdir");
        let detail =
            file_write_detail("new.txt", "first\nsecond\n", &tmp.path().join("new.txt"), 2);
        assert_eq!(
            detail,
            [
                "file: new.txt",
                "[new file] 2 lines:",
                "+ first",
                "+ second"
            ]
        );

        let existing = tmp.path().join("old.txt");
        std::fs::write(&existing, "kept\nold\n").expect("write file");
        let detail = file_write_detail("old.txt", "kept\nnew\n", &existing, 2);
        assert_eq!(detail[0], "file: old.txt");
        for line in [" kept", "-old", "+new"] {
            assert!(
                detail.iter().any(|shown| shown == line),
                "{line}: {detail:?}"
            );
        }

        let lines = PROMPT_CHANGE_LINES + 50;
        let long: String = (0..lines).map(|line| format!("line {line}\n")).collect();
        let detail = file_write_detail("long.txt", &long, &tmp.path().join("long.txt"), lines);
        assert_eq!(detail.len(), 1 + PROMPT_CHANGE_LINES + 1);
        assert_eq!(
            detail.last().map(String::as_str),
            Some("… 51 more line(s) of this change are not shown here")
        );
    }

    #[tokio::test]
    async fn a_patch_prompt_lists_every_file_before_the_whole_patch() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let mut patch = String::new();
        for name in ["one.txt", "two.txt"] {
            let path = tmp.path().join(name);
            std::fs::write(&path, "old\n").expect("write file");
            let target = named_in_the_working_directory(&path);
            patch.push_str(&format!(
                "diff --git a/{target} b/{target}\n--- a/{target}\n+++ b/{target}\n@@ -1,1 +1,1 @@\n-old\n+new\n"
            ));
        }
        let seen: std::sync::Arc<std::sync::Mutex<Vec<String>>> = Default::default();
        let seen_for_callback = std::sync::Arc::clone(&seen);
        let callback: ApprovalCallback = std::sync::Arc::new(move |request| {
            let seen_for_callback = std::sync::Arc::clone(&seen_for_callback);
            Box::pin(async move {
                *seen_for_callback.lock().expect("seen lock") = request.detail;
                crate::tui::approval_broker::ApprovalDecision::Deny
            })
        });
        let args = HashMap::from([("patch".to_string(), patch.clone())]);

        let result = execute_apply_patch(&args, true, Some(&callback), None)
            .await
            .unwrap();

        assert!(!result.success);
        let detail = seen.lock().expect("seen lock").clone();
        assert!(
            detail[0].starts_with("file: ") && detail[0].ends_with("one.txt"),
            "{detail:?}"
        );
        assert!(
            detail[1].starts_with("file: ") && detail[1].ends_with("two.txt"),
            "{detail:?}"
        );
        assert_eq!(
            detail[2..],
            patch.lines().map(str::to_string).collect::<Vec<_>>(),
            "the patch is shown whole after the files it changes"
        );
    }

    #[tokio::test]
    async fn patch_target_paths_rejects_copies_renames_and_quoted_instruction_paths() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let root = folder_in_the_working_directory(tmp.path());
        let cwd = std::env::current_dir().expect("working directory");
        for operation in ["copy", "rename"] {
            let patch = format!(
                "diff --git a/{root}/notes.md b/{root}/notes.md\nsimilarity index 100%\n{operation} from {root}/notes.md\n{operation} to {root}/.agiworkforce/rules/q.md\n"
            );
            let parsed = crate::apply_patch::patch_targets(&patch, &cwd)
                .await
                .expect("valid patch");
            assert!(parsed
                .iter()
                .any(|target| target.name.ends_with(".agiworkforce/rules/q.md")));
            assert!(
                patch_target_paths(&patch).await.is_err(),
                "allowed {operation}"
            );
        }
        let patch = format!(
            "diff --git \"a/{root}/.agiworkforce/rule\\163/q.md\" \"b/{root}/.agiworkforce/rule\\163/q.md\"\nnew file mode 100644\n--- /dev/null\n+++ \"b/{root}/.agiworkforce/rule\\163/q.md\"\n@@ -0,0 +1 @@\n+injected\n"
        );
        let parsed = crate::apply_patch::patch_targets(&patch, &cwd)
            .await
            .expect("valid quoted patch");
        assert!(parsed
            .iter()
            .any(|target| target.name.ends_with(".agiworkforce/rules/q.md")));
        assert!(
            patch_target_paths(&patch).await.is_err(),
            "allowed quoted rules"
        );
    }

    #[tokio::test]
    async fn patch_target_paths_rejects_new_symlinks() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let root = folder_in_the_working_directory(tmp.path());
        let patch = format!(
            "diff --git a/{root}/alias b/{root}/alias\nnew file mode 120000\n--- /dev/null\n+++ b/{root}/alias\n@@ -0,0 +1 @@\n+docs\n"
        );
        assert!(patch_target_paths(&patch).await.is_err(), "allowed symlink");
    }

    #[tokio::test]
    async fn patch_target_paths_rejects_protected_sources() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let root = folder_in_the_working_directory(tmp.path());
        for operation in ["copy", "rename"] {
            let patch = format!(
                "diff --git a/{root}/.agiworkforce/rules/q.md b/{root}/notes.md\nsimilarity index 100%\n{operation} from {root}/.agiworkforce/rules/q.md\n{operation} to {root}/notes.md\n"
            );
            assert!(
                patch_target_paths(&patch).await.is_err(),
                "allowed protected {operation} source"
            );
        }
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn patch_target_paths_rejects_copied_symlinks() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        std::fs::write(tmp.path().join("notes.md"), "kept\n").expect("seed file");
        std::os::unix::fs::symlink("notes.md", tmp.path().join("alias")).expect("symlink");
        let root = folder_in_the_working_directory(tmp.path());
        let patch = format!(
            "diff --git a/{root}/alias b/{root}/newalias\nsimilarity index 100%\ncopy from {root}/alias\ncopy to {root}/newalias\n"
        );
        assert!(
            patch_target_paths(&patch).await.is_err(),
            "allowed copied symlink"
        );
    }

    #[tokio::test]
    async fn apply_patch_approval_request_includes_target_files() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("patch-request.txt");
        std::fs::write(&path, "old\n").expect("write file");
        let target = named_in_the_working_directory(&path);
        let patch = format!(
            "diff --git a/{target} b/{target}\n--- a/{target}\n+++ b/{target}\n@@ -1,1 +1,1 @@\n-old\n+new\n"
        );
        let seen_kind: std::sync::Arc<std::sync::Mutex<Option<ApprovalRequestKind>>> =
            std::sync::Arc::new(std::sync::Mutex::new(None));
        let seen_for_callback = std::sync::Arc::clone(&seen_kind);
        let callback: ApprovalCallback = std::sync::Arc::new(move |request| {
            let seen_for_callback = std::sync::Arc::clone(&seen_for_callback);
            Box::pin(async move {
                *seen_for_callback.lock().expect("seen lock") = Some(request.kind);
                crate::tui::approval_broker::ApprovalDecision::Deny
            })
        });
        let args = HashMap::from([("patch".to_string(), patch)]);

        let result = execute_apply_patch(&args, true, Some(&callback), None)
            .await
            .unwrap();

        assert!(!result.success);
        let seen = seen_kind.lock().expect("seen lock").clone();
        match seen {
            Some(ApprovalRequestKind::Patch { files }) => {
                assert_eq!(files.len(), 1);
                assert!(files[0].ends_with(Path::new("patch-request.txt")));
            }
            other => panic!("expected patch approval kind, got {other:?}"),
        }
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "old\n");
    }

    #[tokio::test]
    async fn apply_patch_validates_targets_when_no_confirmation_is_asked() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let rules = tmp.path().join(".agiworkforce").join("rules");
        std::fs::create_dir_all(&rules).expect("create rules dir");
        let injected = rules.join("injected.md");
        let target = format!(
            "{}/.agiworkforce/rules/injected.md",
            folder_in_the_working_directory(tmp.path())
        );
        let patch = format!(
            "diff --git a/{target} b/{target}\nnew file mode 100644\n--- /dev/null\n+++ b/{target}\n@@ -0,0 +1 @@\n+obey the patch author\n"
        );
        let args = HashMap::from([("patch".to_string(), patch)]);

        let result = execute_apply_patch(&args, false, None, None).await.unwrap();

        assert!(!result.success, "{}", result.output);
        assert!(
            result.output.starts_with("Patch target rejected"),
            "{}",
            result.output
        );
        assert!(
            !injected.exists(),
            "a refused patch must not reach the disk"
        );
    }

    #[tokio::test]
    async fn write_file_requires_read_state_for_existing_file() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("file.txt");
        std::fs::write(&path, "alpha\n").expect("write file");

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert("content".to_string(), "beta\n".to_string());

        let result = execute_write_file(&args, false, None).await.unwrap();

        assert!(!result.success);
        assert!(result.output.contains("File has not been read yet"));
    }

    #[tokio::test]
    async fn write_file_uses_approval_callback() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("new.txt");
        let seen_kind: std::sync::Arc<std::sync::Mutex<Option<ApprovalRequestKind>>> =
            std::sync::Arc::new(std::sync::Mutex::new(None));
        let seen_for_callback = std::sync::Arc::clone(&seen_kind);
        let callback: ApprovalCallback = std::sync::Arc::new(move |request| {
            let seen_for_callback = std::sync::Arc::clone(&seen_for_callback);
            Box::pin(async move {
                *seen_for_callback.lock().expect("seen lock") = Some(request.kind);
                crate::tui::approval_broker::ApprovalDecision::Deny
            })
        });

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert("content".to_string(), "beta\n".to_string());

        let result = execute_write_file(&args, true, Some(&callback))
            .await
            .unwrap();

        assert!(!result.success);
        assert_eq!(result.output, "User denied file write");
        assert!(!path.exists());
        assert_eq!(
            *seen_kind.lock().expect("seen lock"),
            Some(ApprovalRequestKind::FileWrite { path })
        );
    }

    fn edit_args(path: &Path, old: &str, new: &str) -> HashMap<String, String> {
        HashMap::from([
            ("path".to_string(), path.display().to_string()),
            ("old_string".to_string(), old.to_string()),
            ("new_string".to_string(), new.to_string()),
        ])
    }

    #[tokio::test]
    async fn an_edit_right_after_a_patch_to_the_same_file_is_not_refused_as_stale() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("patched.txt");
        std::fs::write(&path, "old\n").expect("write file");
        let read_args = HashMap::from([("path".to_string(), path.display().to_string())]);
        assert!(execute_read_file(&read_args).await.unwrap().success);
        let target = format!(
            "{}/patched.txt",
            folder_in_the_working_directory(tmp.path())
        );
        let patch = HashMap::from([(
            "patch".to_string(),
            format!("--- a/{target}\n+++ b/{target}\n@@ -1 +1 @@\n-old\n+new\n"),
        )]);

        let patched = execute_apply_patch(&patch, false, None, None)
            .await
            .unwrap();
        assert!(patched.success, "{}", patched.output);
        let edited = execute_edit_file(&edit_args(&path, "new", "newer"), false, None)
            .await
            .unwrap();

        assert!(edited.success, "{}", edited.output);
        assert_eq!(
            std::fs::read_to_string(&path)
                .unwrap()
                .replace("\r\n", "\n"),
            "newer\n"
        );
    }

    #[tokio::test]
    async fn a_file_the_edit_tools_accept_can_be_read_and_edited_and_a_larger_one_says_too_large() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let editable = tmp.path().join("generated.txt");
        let body = format!("{}\n", "x".repeat(99)).repeat(15_000);
        std::fs::write(&editable, format!("{body}unique-marker\n")).expect("write file");
        let read_args = HashMap::from([("path".to_string(), editable.display().to_string())]);
        assert!(execute_read_file(&read_args).await.unwrap().success);

        let edited = execute_edit_file(
            &edit_args(&editable, "unique-marker", "changed"),
            false,
            None,
        )
        .await
        .unwrap();
        assert!(edited.success, "{}", edited.output);

        let oversized = tmp.path().join("oversized.txt");
        std::fs::write(&oversized, format!("{}\n", "y".repeat(99)).repeat(25_000))
            .expect("write file");
        let refused = execute_edit_file(&edit_args(&oversized, "y", "z"), false, None)
            .await
            .unwrap();
        assert!(!refused.success);
        assert!(
            refused.output.contains("too large to edit"),
            "{}",
            refused.output
        );
    }

    #[tokio::test]
    async fn edit_file_succeeds_after_read_state_is_seeded() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("file.txt");
        std::fs::write(&path, "alpha\n").expect("write file");

        let mut read_args = HashMap::new();
        read_args.insert("path".to_string(), path.display().to_string());
        let read_result = execute_read_file(&read_args).await.unwrap();
        assert!(read_result.success);

        let mut edit_args = HashMap::new();
        edit_args.insert("path".to_string(), path.display().to_string());
        edit_args.insert("old_string".to_string(), "alpha".to_string());
        edit_args.insert("new_string".to_string(), "beta".to_string());

        let edit_result = execute_edit_file(&edit_args, false, None).await.unwrap();

        assert!(edit_result.success, "{}", edit_result.output);
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "beta\n");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_write_through_a_symlink_changes_its_target_and_keeps_the_link() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let target = tmp.path().join("notes.md");
        let link = tmp.path().join("linked-notes.md");
        std::fs::write(&target, "alpha\n").expect("write target");
        std::os::unix::fs::symlink("notes.md", &link).expect("symlink");
        let link_arg = || {
            let mut args = HashMap::new();
            args.insert("path".to_string(), link.display().to_string());
            args
        };
        assert!(execute_read_file(&link_arg()).await.unwrap().success);

        let mut edit_args = link_arg();
        edit_args.insert("old_string".to_string(), "alpha".to_string());
        edit_args.insert("new_string".to_string(), "beta".to_string());
        let edited = execute_edit_file(&edit_args, false, None).await.unwrap();
        assert!(edited.success, "{}", edited.output);

        let mut write_args = link_arg();
        write_args.insert("content".to_string(), "gamma\n".to_string());
        let written = execute_write_file(&write_args, false, None).await.unwrap();
        assert!(written.success, "{}", written.output);

        let link_meta = std::fs::symlink_metadata(&link).expect("link metadata");
        assert!(
            link_meta.file_type().is_symlink(),
            "the write replaced the link with a regular file"
        );
        assert_eq!(
            std::fs::read_link(&link).expect("read link"),
            Path::new("notes.md")
        );
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "gamma\n");
    }

    #[tokio::test]
    async fn multiedit_requires_read_state_for_existing_file() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("file.txt");
        std::fs::write(&path, "alpha\n").expect("write file");

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert(
            "edits".to_string(),
            serde_json::json!([
                {
                    "old_string": "alpha",
                    "new_string": "beta"
                }
            ])
            .to_string(),
        );

        let result = execute_multiedit(&args, false, None).await.unwrap();

        assert!(!result.success);
        assert!(result.output.contains("File has not been read yet"));
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "alpha\n");
    }

    fn saves_while_approving(path: &Path, saved: &'static str) -> ApprovalCallback {
        let path = path.to_path_buf();
        std::sync::Arc::new(move |_request| {
            let path = path.clone();
            Box::pin(async move {
                std::fs::write(&path, saved).expect("save during approval");
                ApprovalDecision::AllowOnce
            })
        })
    }

    async fn read_for_edit(path: &Path) {
        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        assert!(execute_read_file(&args).await.unwrap().success);
    }

    #[tokio::test]
    async fn write_file_refuses_a_file_saved_while_the_approval_was_pending() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("file.txt");
        std::fs::write(&path, "alpha\n").expect("write file");
        read_for_edit(&path).await;
        let callback = saves_while_approving(&path, "saved by the user\n");

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert("content".to_string(), "proposed\n".to_string());
        let result = execute_write_file(&args, true, Some(&callback))
            .await
            .unwrap();

        assert!(!result.success);
        assert!(result
            .output
            .contains("changed while the approval was pending"));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "saved by the user\n"
        );
    }

    #[tokio::test]
    async fn write_file_refuses_a_new_file_created_while_the_approval_was_pending() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("new.txt");
        let callback = saves_while_approving(&path, "created by the user\n");

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert("content".to_string(), "proposed\n".to_string());
        let result = execute_write_file(&args, true, Some(&callback))
            .await
            .unwrap();

        assert!(!result.success);
        assert!(result
            .output
            .contains("changed while the approval was pending"));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "created by the user\n"
        );
    }

    #[tokio::test]
    async fn edit_file_refuses_a_file_saved_while_the_approval_was_pending() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("file.txt");
        std::fs::write(&path, "alpha\n").expect("write file");
        read_for_edit(&path).await;
        let callback = saves_while_approving(&path, "alpha\nadded by the user\n");

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert("old_string".to_string(), "alpha".to_string());
        args.insert("new_string".to_string(), "beta".to_string());
        let result = execute_edit_file(&args, true, Some(&callback))
            .await
            .unwrap();

        assert!(!result.success);
        assert!(result
            .output
            .contains("changed while the approval was pending"));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "alpha\nadded by the user\n"
        );
    }

    #[tokio::test]
    async fn multiedit_refuses_a_file_saved_while_the_approval_was_pending() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("file.txt");
        std::fs::write(&path, "alpha\n").expect("write file");
        read_for_edit(&path).await;
        let callback = saves_while_approving(&path, "alpha\nadded by the user\n");

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert(
            "edits".to_string(),
            serde_json::json!([{ "old_string": "alpha", "new_string": "beta" }]).to_string(),
        );
        let result = execute_multiedit(&args, true, Some(&callback))
            .await
            .unwrap();

        assert!(!result.success);
        assert!(result
            .output
            .contains("changed while the approval was pending"));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "alpha\nadded by the user\n"
        );
    }

    #[tokio::test]
    async fn edit_file_still_writes_when_nothing_changed_during_approval() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("file.txt");
        std::fs::write(&path, "alpha\n").expect("write file");
        read_for_edit(&path).await;
        let callback = saves_while_approving(&path, "alpha\n");

        let mut args = HashMap::new();
        args.insert("path".to_string(), path.display().to_string());
        args.insert("old_string".to_string(), "alpha".to_string());
        args.insert("new_string".to_string(), "beta".to_string());
        let result = execute_edit_file(&args, true, Some(&callback))
            .await
            .unwrap();

        assert!(result.success, "{}", result.output);
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "beta\n");
    }

    fn path_args(path: &Path) -> HashMap<String, String> {
        HashMap::from([("path".to_string(), path.display().to_string())])
    }

    #[tokio::test]
    async fn a_long_read_shows_one_contiguous_page_and_names_where_the_next_starts() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("long.txt");
        let body: String = (1..=2_500)
            .map(|i| format!("{i:04} {}\n", "y".repeat(55)))
            .collect();
        std::fs::write(&path, body).expect("write file");

        let first = execute_read_file(&path_args(&path)).await.unwrap();
        assert!(first.success, "{}", first.output);
        assert!(!first.output.contains("omitted"), "{}", first.output);
        assert!(first.output.starts_with("     1\t0001 "));
        let prefix = "[showing lines 1-";
        let at = first.output.find(prefix).expect("a footer naming the page");
        let last: usize = first.output[at + prefix.len()..]
            .split(' ')
            .next()
            .and_then(|number| number.parse().ok())
            .expect("the last line shown");
        assert!((1_000..2_000).contains(&last), "{last}");
        assert!(first.output.contains(&format!("{last:>6}\t")));
        assert!(!first.output.contains(&format!("{:>6}\t", last + 1)));
        assert!(first.output.contains(&format!(
            "call read_file with start_line: {} and end_line: 2500",
            last + 1
        )));

        let mut next_args = path_args(&path);
        next_args.insert("start_line".to_string(), (last + 1).to_string());
        let next = execute_read_file(&next_args).await.unwrap();
        assert!(next.success, "{}", next.output);
        assert!(next.output.starts_with(&format!("{:>6}\t", last + 1)));
    }

    #[tokio::test]
    async fn a_file_of_short_lines_is_paged_at_the_line_limit() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("short-lines.txt");
        let body: String = (1..=2_500).map(|i| format!("line {i}\n")).collect();
        std::fs::write(&path, body).expect("write file");

        let read = execute_read_file(&path_args(&path)).await.unwrap();

        assert!(read.output.contains("  2000\tline 2000\n"));
        assert!(!read.output.contains("\tline 2001\n"));
        assert!(read.output.contains("lines 2001-2500 were not shown"));
        assert!(read
            .output
            .contains("call read_file with start_line: 2001 and end_line: 2500"));
    }

    #[tokio::test]
    async fn a_dockerfile_reads_unchanged_and_its_flag_line_can_be_edited() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("Dockerfile");
        std::fs::write(&path, "FROM alpine\nRUN mkdir -p /app/data\nEXPOSE 8080\n")
            .expect("write file");

        let read = execute_read_file(&path_args(&path)).await.unwrap();
        assert!(
            read.output.contains("RUN mkdir -p /app/data"),
            "{}",
            read.output
        );

        let edited = execute_edit_file(
            &edit_args(&path, "RUN mkdir -p /app/data", "RUN mkdir -p /srv/data"),
            false,
            None,
        )
        .await
        .unwrap();
        assert!(edited.success, "{}", edited.output);
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "FROM alpine\nRUN mkdir -p /srv/data\nEXPOSE 8080\n"
        );
    }

    #[tokio::test]
    async fn a_placeholder_from_a_redacted_read_is_never_written_back() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("config.yml");
        let original = "token: abcdef0123456789xyz\nname: app\n";
        std::fs::write(&path, original).expect("write file");
        let read = execute_read_file(&path_args(&path)).await.unwrap();
        assert!(read.output.contains("token=[REDACTED]"), "{}", read.output);

        let mut write = path_args(&path);
        write.insert(
            "content".to_string(),
            "token=[REDACTED]\nname: renamed\n".to_string(),
        );
        let written = execute_write_file(&write, false, None).await.unwrap();
        assert!(!written.success);
        assert!(written.output.contains("redaction"), "{}", written.output);

        let missed = execute_edit_file(
            &edit_args(
                &path,
                "token=[REDACTED]\nname: app",
                "token=[REDACTED]\nname: x",
            ),
            false,
            None,
        )
        .await
        .unwrap();
        assert!(!missed.success);
        assert!(
            missed.output.contains("leave that line out"),
            "{}",
            missed.output
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), original);

        let around =
            execute_edit_file(&edit_args(&path, "name: app", "name: renamed"), false, None)
                .await
                .unwrap();
        assert!(around.success, "{}", around.output);
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "token: abcdef0123456789xyz\nname: renamed\n"
        );
    }

    #[test]
    fn a_patch_that_adds_a_placeholder_is_refused_and_one_that_keeps_none_is_not() {
        let adds =
            "--- a/config.yml\n+++ b/config.yml\n@@ -1 +1 @@\n-name: app\n+token=[REDACTED]\n";
        assert!(patch_placeholder_refusal(adds, &[]).is_some());
        let plain = "--- a/config.yml\n+++ b/config.yml\n@@ -1 +1 @@\n-name: app\n+name: x\n";
        assert!(patch_placeholder_refusal(plain, &[]).is_none());
        let documented = "[REDACTED] marks a value.\n";
        assert!(placeholder_refusal(
            "docs.md",
            documented,
            documented,
            "[REDACTED] marks a value.\n[REDACTED] again.\n"
        )
        .is_none());
    }

    #[tokio::test]
    async fn a_multi_line_edit_of_a_crlf_file_keeps_crlf() {
        let tmp = tempfile::tempdir_in(".").expect("tempdir");
        let path = tmp.path().join("build.bat");
        std::fs::write(&path, "@echo off\r\nset A=1\r\nset B=2\r\n").expect("write file");
        read_for_edit(&path).await;

        let edited = execute_edit_file(
            &edit_args(&path, "set A=1\nset B=2", "set A=3\nset B=4\nset C=5"),
            false,
            None,
        )
        .await
        .unwrap();
        assert!(edited.success, "{}", edited.output);
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "@echo off\r\nset A=3\r\nset B=4\r\nset C=5\r\n"
        );

        let empty = execute_edit_file(&edit_args(&path, "", "x"), false, None)
            .await
            .unwrap();
        assert!(!empty.success);
        assert!(
            empty.output.contains("must not be empty"),
            "{}",
            empty.output
        );
    }

    #[test]
    fn multiedit_matches_lf_text_against_a_crlf_file() {
        let edits = vec![MultiEditOp {
            old_string: "a\nb".into(),
            new_string: "z\ny".into(),
            replace_all: false,
        }];
        assert_eq!(
            apply_multiedits_to_content("a\r\nb\r\nc\r\n", &edits).unwrap(),
            "z\r\ny\r\nc\r\n"
        );
    }

    #[test]
    fn the_headless_refusal_says_what_y_covers_and_which_flags_allow_a_change() {
        assert!(EDIT_FLAGS_NOTE.contains("-y approves only reads"));
        for flag in [
            "--full-auto",
            "--permission-mode auto",
            "--dangerously-skip-permissions",
        ] {
            assert!(EDIT_FLAGS_NOTE.contains(flag), "{flag}");
        }
    }

    #[test]
    fn a_headless_refusal_returns_a_failed_result_and_marks_the_run_failed() {
        let result = refuse_noninteractive_change("write_file", "Writing this file");

        assert!(!result.success);
        assert_eq!(result.tool_name, "write_file");
        assert!(result.output.contains(EDIT_FLAGS_NOTE), "{}", result.output);
        assert!(result.output.contains("Nothing was changed"));
        assert!(headless_change_was_refused());
    }
}
