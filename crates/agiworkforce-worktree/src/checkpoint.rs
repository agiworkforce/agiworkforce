//! Per-turn checkpoints of a session's workspace.
//!
//! Each turn records the workspace twice, as it stood before the turn and as
//! the turn left it, as commits on one private ref per thread:
//!
//! ```text
//! refs/agiworkforce/checkpoints/<thread>   before 1 -> after 1 -> before 2 -> after 2 ...
//! ```
//!
//! Both snapshots stage everything under the session's directory through a
//! private index, so a file changed by a shell command or a subagent is in the
//! checkpoint exactly like one an editing tool wrote. The commits keep the
//! trees alive through `git gc` and never appear on a branch.
//!
//! The private indexes and the refs live in the repository's git directory,
//! which the sandbox keeps read-only to every command a session runs, and
//! every git this module runs is pinned to the git directory the host found
//! when it opened the workspace.

use anyhow::{anyhow, Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::git::{common_dir, work_tree_names_git_dir, Git};
use crate::managed::ARCHIVE_REF_PREFIX;
use crate::runner::{CommandRunner, PinnedRunner};
use crate::snapshot::{
    apply_patch, commit_tree, delete_ref, diff_trees_within, file_patch, index_guard_file,
    resolve_ref, select_hunks, snapshot, update_ref, write_paths_from_tree, ChangeStatus,
    FilePatch, PatchTarget, SnapshotLimits, Snapshotted, TreeChange,
};

const CHECKPOINT_REF_PREFIX: &str = "refs/agiworkforce/checkpoints/";
const REWOUND_REF_PREFIX: &str = "refs/agiworkforce/rewound/";
const METADATA_MARKER: &str = "agiworkforce-checkpoint: ";
const RECORD_SEPARATOR: char = '\u{1e}';
const FIELD_SEPARATOR: char = '\u{1f}';
const SNAPSHOT_INDEX: &str = "snapshot";
const SCRATCH_INDEX: &str = "scratch";
/// The longest session id the CLI's session store accepts, in bytes.
const MAX_THREAD_ID_BYTES: usize = 200;
/// An untracked file larger than this stays out of a checkpoint: copying a
/// dataset or a build artifact into the object store on every turn costs more
/// than rewinding it is worth. The checkpoint names every file it left out.
pub const MAX_UNTRACKED_FILE_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Before,
    After,
}

/// What the host needs to rewind the conversation along with the files: how
/// many messages the thread held when the turn began, and a fingerprint of
/// them so a transcript compacted since is never cut at the wrong place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationMark {
    pub message_count: usize,
    pub fingerprint: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Metadata {
    turn_id: String,
    turn_index: u32,
    phase: Phase,
    at: DateTime<Utc>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    conversation: Option<ConversationMark>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    skipped: Vec<String>,
    /// On an after-snapshot: what the turn's own tools did, so files another
    /// conversation or a person changed in the same window are told apart.
    /// Absent on checkpoints recorded before attribution existed, which
    /// count every change in the window as the turn's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    attribution: Option<Attribution>,
    /// The work tree the snapshot was taken of, so a thread checkpointing
    /// another worktree of the same repository is not counted as running
    /// beside this one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    work_tree: Option<String>,
}

/// When each turn of the other threads checkpointing the same work tree ran.
#[derive(Debug, Clone, Default)]
pub struct OtherThreads(Vec<OtherTurn>);

/// One turn of another thread over the same work tree: when it ran, and the
/// files its own tools wrote.
#[derive(Debug, Clone, Default)]
struct OtherTurn {
    start: DateTime<Utc>,
    end: DateTime<Utc>,
    written: Vec<String>,
}

/// How long a turn another thread started and never finished still counts as
/// running. Its window may have been closed mid-turn; without a bound it
/// would overlap every later turn and strip their command writes for good.
const UNFINISHED_TURN_HORIZON: chrono::Duration = chrono::Duration::hours(6);

/// What a turn's own tools did to the files, recorded with its
/// after-snapshot.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attribution {
    /// Files the turn's own file tools wrote, relative to the work tree.
    #[serde(default)]
    pub written: Vec<String>,
    /// The turn ran a shell command, whose writes look like anyone else's.
    #[serde(default)]
    pub ran_commands: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Snapshot {
    pub commit: String,
    pub tree: String,
    pub at: DateTime<Utc>,
    /// Untracked files left out for their size.
    pub skipped: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TurnCheckpoint {
    pub turn_id: String,
    /// One-based position of the turn in the thread.
    pub index: u32,
    pub before: Snapshot,
    /// Absent while the turn runs, or when the host stopped before recording it.
    pub after: Option<Snapshot>,
    pub conversation: Option<ConversationMark>,
    /// What the turn's own tools did, when it was recorded.
    pub attribution: Option<Attribution>,
    /// The commit the ref pointed at before this turn's first snapshot.
    previous: Option<String>,
    work_tree: Option<String>,
}

impl TurnCheckpoint {
    /// Every file either snapshot of this turn left out, so neither its review
    /// nor a rewind covers it.
    pub fn skipped(&self) -> Vec<String> {
        let mut skipped: Vec<String> = self
            .before
            .skipped
            .iter()
            .chain(self.after.iter().flat_map(|after| after.skipped.iter()))
            .cloned()
            .collect();
        skipped.sort();
        skipped.dedup();
        skipped
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    pub path: String,
    /// Hunk indices from [`FilePatch::hunks`]; empty means the whole file.
    pub hunks: Vec<usize>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SectionOutcome {
    pub applied: Vec<String>,
    /// Each section git refused, with git's reason.
    pub conflicted: Vec<(String, String)>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RewindOutcome {
    /// Files this conversation's own tools wrote, unchanged since: the
    /// rewind restores them.
    pub files: Vec<String>,
    /// Files that changed while one of the turns ran a shell command, which
    /// may have been the command or a person. Restored unless the caller
    /// names the files to restore itself.
    pub changed_during: Vec<String>,
    /// Files this conversation changed that changed again afterwards. Left
    /// alone unless the caller names them.
    pub changed_since: Vec<String>,
    /// Files another conversation or a person changed, outside this
    /// conversation's own work. Left alone unless the caller names them.
    pub outside: Vec<String>,
    /// What the rewind put back (with `preview`, what it would put back).
    pub restored: Vec<String>,
    /// Untracked files too large to snapshot, which the rewind leaves as they
    /// are.
    pub skipped: Vec<String>,
    /// Where the workspace as it stood before the rewind was kept, when it ran.
    pub recovery_ref: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ForgottenThread {
    /// Checkpoint history and rewind recovery points removed.
    pub removed: Vec<String>,
    /// Archives of worktrees the thread owned, removed because the caller
    /// asked for it.
    pub removed_archives: Vec<String>,
    /// Archives of worktrees the thread owned that were kept. Each may be the
    /// only copy of uncommitted work, so they go only when asked.
    pub kept_archives: Vec<String>,
}

/// A thread id that can sit in a ref name as one path component: the session
/// store's charset (letters, digits, `.`, `-`, `_`) without the spellings git
/// refuses in a ref (a leading or trailing dot, `..`, a `.lock` suffix).
pub(crate) fn is_ref_safe_thread_id(thread_id: &str) -> bool {
    !thread_id.is_empty()
        && thread_id.len() <= MAX_THREAD_ID_BYTES
        && thread_id
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && !thread_id.starts_with('.')
        && !thread_id.ends_with('.')
        && !thread_id.ends_with(".lock")
        && !thread_id.contains("..")
}

/// The private index one thread keeps for one purpose, inside the git
/// directory's `agiworkforce` folder.
fn index_file_name(thread_id: &str, purpose: &str) -> String {
    format!("{thread_id}-{purpose}.index")
}

/// The repository a host's workspace lives in, resolved once. Every later git
/// run for it names this git directory and work tree, so a `.git` that a
/// sandboxed command creates under the workspace afterwards cannot redirect
/// the host's own git to configuration it wrote.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Workspace {
    top: PathBuf,
    git_dir: PathBuf,
    scope: String,
    config_trusted: bool,
}

impl Workspace {
    /// `None` when `dir` is not inside a git working tree: checkpoints are git
    /// trees, and a folder without git has nowhere to keep them.
    pub async fn discover(runner: &dyn CommandRunner, dir: &Path) -> Result<Option<Self>> {
        let output = Git::at(runner, dir)
            .run(
                [
                    "rev-parse",
                    "--is-inside-work-tree",
                    "--show-toplevel",
                    "--absolute-git-dir",
                    "--show-prefix",
                ],
                None,
            )
            .await?;
        if !output.status.success() {
            return Ok(None);
        }
        let text = String::from_utf8_lossy(&output.stdout);
        let mut lines = text.lines();
        if lines.next() != Some("true") {
            return Ok(None);
        }
        let (Some(top), Some(git_dir)) = (lines.next(), lines.next()) else {
            return Ok(None);
        };
        if !work_tree_names_git_dir(Path::new(top), Path::new(git_dir)) {
            return Ok(None);
        }
        Ok(Some(Self {
            top: PathBuf::from(top),
            git_dir: PathBuf::from(git_dir),
            scope: lines.next().unwrap_or_default().to_string(),
            config_trusted: false,
        }))
    }

    /// This workspace with the host's current trust decision for its folder.
    /// Either way, a setting in the repository's configuration that runs code
    /// refuses every host git that would run it unless its baseline holds it;
    /// untrusted, one in the work tree refuses even then. See
    /// [`crate::config_guard::untrusted_settings`].
    pub fn with_config_trusted(mut self, trusted: bool) -> Self {
        self.config_trusted = trusted;
        self
    }

    /// The top of the working tree.
    pub fn top(&self) -> &Path {
        &self.top
    }

    /// The workspace directory relative to [`Self::top`], empty at the top.
    pub fn scope(&self) -> &str {
        &self.scope
    }

    /// The git directory every git run for this workspace names: the
    /// repository's own, or a linked worktree's private one.
    pub(crate) fn git_dir(&self) -> &Path {
        &self.git_dir
    }

    pub(crate) fn runner<'a>(&self, inner: &'a dyn CommandRunner) -> PinnedRunner<'a> {
        PinnedRunner::new(inner, self.git_dir.clone(), self.top.clone())
            .trusting(self.config_trusted)
    }

    /// Whether `other` is a checkout of this same repository: both share one
    /// common git directory, whichever worktree each is.
    pub fn same_repository(&self, other: &Workspace) -> bool {
        let common = |workspace: &Workspace| {
            let common = common_dir(&workspace.git_dir);
            std::fs::canonicalize(&common).unwrap_or(common)
        };
        common(self) == common(other)
    }
}

/// Delete what a deleted thread left in the workspace's repository: its
/// checkpoint history, the recovery points its rewinds kept, and its private
/// snapshot indexes. The archives of worktrees it owned are removed only with
/// `discard_archives`, since one may hold the only copy of uncommitted work.
pub async fn forget_thread(
    runner: &dyn CommandRunner,
    workspace: &Workspace,
    thread_id: &str,
    discard_archives: bool,
) -> Result<ForgottenThread> {
    if !is_ref_safe_thread_id(thread_id) {
        anyhow::bail!("{thread_id:?} cannot name a checkpoint ref");
    }
    let pinned = workspace.runner(runner);
    let git = Git::at(&pinned, &workspace.top);
    let mut removed = refs_named(&git, CHECKPOINT_REF_PREFIX, thread_id).await?;
    removed.extend(refs_named(&git, REWOUND_REF_PREFIX, thread_id).await?);
    let archives = refs_named(&git, ARCHIVE_REF_PREFIX, thread_id).await?;
    let (removed_archives, kept_archives) = if discard_archives {
        (archives, Vec::new())
    } else {
        (Vec::new(), archives)
    };
    if !removed.is_empty() || !removed_archives.is_empty() {
        let commands: String = removed
            .iter()
            .chain(&removed_archives)
            .map(|name| format!("delete {name}\n"))
            .collect();
        crate::config_guard::verify_repository_config(
            &pinned,
            &workspace.top,
            &workspace.top,
            crate::config_guard::ConfigUse::REFS,
        )
        .await?;
        git.ok_with_input(["update-ref", "--stdin"], Some(commands.into_bytes()))
            .await?;
    }

    let indexes = git.git_path("agiworkforce").await?;
    for purpose in [SNAPSHOT_INDEX, SCRATCH_INDEX] {
        let index = indexes.join(index_file_name(thread_id, purpose));
        let mut lock = index.clone().into_os_string();
        lock.push(".lock");
        let _ = std::fs::remove_file(&index);
        let _ = std::fs::remove_file(PathBuf::from(lock));
        let _ = std::fs::remove_file(index_guard_file(&index));
    }
    Ok(ForgottenThread {
        removed,
        removed_archives,
        kept_archives,
    })
}

/// Every ref at `<prefix><thread_id>` or below it.
async fn refs_named(git: &Git<'_>, prefix: &str, thread_id: &str) -> Result<Vec<String>> {
    let pattern = format!("{prefix}{thread_id}");
    let listed = git
        .text(["for-each-ref", "--format=%(refname)", pattern.as_str()])
        .await?;
    Ok(listed
        .lines()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .collect())
}

/// The checkpoints of one thread in one workspace.
pub struct Checkpoints<'a> {
    runner: PinnedRunner<'a>,
    workdir: PathBuf,
    scope: String,
    thread_id: String,
}

impl<'a> Checkpoints<'a> {
    pub fn open(
        runner: &'a dyn CommandRunner,
        workspace: &Workspace,
        thread_id: &str,
    ) -> Result<Self> {
        if !is_ref_safe_thread_id(thread_id) {
            anyhow::bail!("{thread_id:?} cannot name a checkpoint ref");
        }
        Ok(Self {
            runner: workspace.runner(runner),
            workdir: workspace.top.clone(),
            scope: workspace.scope.clone(),
            thread_id: thread_id.to_string(),
        })
    }

    pub fn workdir(&self) -> &Path {
        &self.workdir
    }

    fn git_runner(&self) -> &dyn CommandRunner {
        &self.runner
    }

    fn ref_name(&self) -> String {
        format!("{CHECKPOINT_REF_PREFIX}{}", self.thread_id)
    }

    async fn index_path(&self, purpose: &str) -> Result<PathBuf> {
        Git::at(self.git_runner(), &self.workdir)
            .git_path(&format!(
                "agiworkforce/{}",
                index_file_name(&self.thread_id, purpose)
            ))
            .await
    }

    /// `error`, from a ref update that expected the checkpoint ref at
    /// `expected`, named as `moved` when the ref has moved since: another
    /// recording or rewind of this thread got there first.
    async fn unless_moved(
        &self,
        error: anyhow::Error,
        expected: Option<&str>,
        moved: &str,
    ) -> anyhow::Error {
        match resolve_ref(self.git_runner(), &self.workdir, &self.ref_name()).await {
            Ok(now) if now.as_deref() != expected => anyhow!("{moved}"),
            _ => error,
        }
    }

    /// The session's directory as it stands now, large untracked files aside.
    async fn snapshot(&self) -> Result<Snapshotted> {
        snapshot(
            self.git_runner(),
            &self.workdir,
            &self.index_path(SNAPSHOT_INDEX).await?,
            &SnapshotLimits {
                scope: self.scope.clone(),
                max_untracked_bytes: Some(MAX_UNTRACKED_FILE_BYTES),
            },
        )
        .await
    }

    /// Snapshot the workspace for one phase of one turn.
    pub async fn record(
        &self,
        turn_id: &str,
        phase: Phase,
        conversation: Option<ConversationMark>,
    ) -> Result<Snapshot> {
        let snapshotted = self.snapshot().await?;
        self.commit(turn_id, phase, conversation, None, snapshotted)
            .await
    }

    /// Snapshot the workspace at the end of a turn, with what the turn's own
    /// tools did, so its changes and a rewind leave other conversations' and
    /// people's files alone.
    pub async fn record_after(&self, turn_id: &str, attribution: Attribution) -> Result<Snapshot> {
        let snapshotted = self.snapshot().await?;
        self.commit(turn_id, Phase::After, None, Some(attribution), snapshotted)
            .await
    }

    /// [`Self::record`], giving up when staging the files takes longer than
    /// `limit`: `None` means this phase has no checkpoint. Nothing is written
    /// after the limit passes, so a snapshot that finishes late can never be
    /// recorded as the state before work that has since started.
    pub async fn record_within(
        &self,
        turn_id: &str,
        phase: Phase,
        conversation: Option<ConversationMark>,
        limit: Duration,
    ) -> Result<Option<Snapshot>> {
        let Ok(snapshotted) = tokio::time::timeout(limit, self.snapshot()).await else {
            return Ok(None);
        };
        self.commit(turn_id, phase, conversation, None, snapshotted?)
            .await
            .map(Some)
    }

    async fn commit(
        &self,
        turn_id: &str,
        phase: Phase,
        conversation: Option<ConversationMark>,
        attribution: Option<Attribution>,
        snapshotted: Snapshotted,
    ) -> Result<Snapshot> {
        let Snapshotted { tree, skipped } = snapshotted;
        let parent = resolve_ref(self.git_runner(), &self.workdir, &self.ref_name()).await?;
        let turns = self.list().await?;
        let turn_index = match phase {
            Phase::Before => turns.last().map_or(1, |turn| turn.index + 1),
            Phase::After => turns
                .iter()
                .find(|turn| turn.turn_id == turn_id)
                .map(|turn| turn.index)
                .ok_or_else(|| anyhow!("turn {turn_id} has no before-snapshot to pair with"))?,
        };
        let at = Utc::now();
        let metadata = Metadata {
            turn_id: turn_id.to_string(),
            turn_index,
            phase,
            at,
            conversation,
            skipped: skipped.clone(),
            attribution,
            work_tree: Some(self.work_tree_name()),
        };
        let message = format!(
            "AGI checkpoint: turn {turn_index} {}\n\n{METADATA_MARKER}{}\n",
            match phase {
                Phase::Before => "before",
                Phase::After => "after",
            },
            serde_json::to_string(&metadata)?
        );
        let commit = commit_tree(
            self.git_runner(),
            &self.workdir,
            &tree,
            parent.as_deref(),
            &message,
        )
        .await?;
        if let Err(error) = update_ref(
            self.git_runner(),
            &self.workdir,
            &self.ref_name(),
            &commit,
            parent.as_deref(),
        )
        .await
        {
            return Err(self
                .unless_moved(
                    error,
                    parent.as_deref(),
                    "checkpoint history changed while recording; not recorded",
                )
                .await);
        }
        Ok(Snapshot {
            commit,
            tree,
            at,
            skipped,
        })
    }

    /// Every turn this thread has checkpointed, oldest first.
    pub async fn list(&self) -> Result<Vec<TurnCheckpoint>> {
        self.list_ref(&self.ref_name()).await
    }

    fn work_tree_name(&self) -> String {
        format!(
            "{}/{}",
            self.workdir.display(),
            self.scope.trim_end_matches('/')
        )
    }

    /// When each turn of every other thread with checkpoints in this
    /// repository ran over the same work tree: start, and end when it
    /// finished. A thread recorded before work trees were named counts.
    async fn other_threads_windows(&self) -> Result<Vec<OtherTurn>> {
        let own = self.ref_name();
        let format = "--format=%(refname)";
        let raw = Git::at(self.git_runner(), &self.workdir)
            .ok(["for-each-ref", format, CHECKPOINT_REF_PREFIX])
            .await?;
        let mine = self.work_tree_name();
        let mut windows = Vec::new();
        for reference in String::from_utf8_lossy(&raw).lines().map(str::trim) {
            if reference.is_empty() || reference == own {
                continue;
            }
            let turns = self.list_ref(reference).await?;
            for (position, turn) in turns.iter().enumerate() {
                if turn.work_tree.as_deref().is_some_and(|tree| tree != mine) {
                    continue;
                }
                // An unfinished turn ended when its thread began the next one;
                // the last one counts as running only for a bounded time.
                let end = match (&turn.after, turns.get(position + 1)) {
                    (Some(after), _) => after.at,
                    (None, Some(next)) => next.before.at,
                    (None, None) if Utc::now() - turn.before.at < UNFINISHED_TURN_HORIZON => {
                        Utc::now()
                    }
                    (None, None) => turn.before.at,
                };
                windows.push(OtherTurn {
                    start: turn.before.at,
                    end,
                    written: turn
                        .attribution
                        .as_ref()
                        .map(|attribution| attribution.written.clone())
                        .unwrap_or_default(),
                });
            }
        }
        Ok(windows)
    }

    /// The other threads' turns that ran over this work tree while `turn` did.
    fn overlapping<'o>(
        turn: &TurnCheckpoint,
        others: &'o [OtherTurn],
    ) -> impl Iterator<Item = &'o OtherTurn> {
        let start = turn.before.at;
        let end = turn.after.as_ref().map_or_else(Utc::now, |after| after.at);
        others
            .iter()
            .filter(move |other| other.start < end && other.end > start)
    }

    /// Whether another thread's turn ran over this work tree while `turn` did.
    fn overlapped(turn: &TurnCheckpoint, others: &[OtherTurn]) -> bool {
        Self::overlapping(turn, others).next().is_some()
    }

    async fn list_ref(&self, reference: &str) -> Result<Vec<TurnCheckpoint>> {
        let reference = reference.to_string();
        if resolve_ref(self.git_runner(), &self.workdir, &reference)
            .await?
            .is_none()
        {
            return Ok(Vec::new());
        }
        let format = format!(
            "--format=%H{FIELD_SEPARATOR}%T{FIELD_SEPARATOR}%P{FIELD_SEPARATOR}%B{RECORD_SEPARATOR}"
        );
        let raw = Git::at(self.git_runner(), &self.workdir)
            .ok([
                "log",
                "--first-parent",
                "--reverse",
                format.as_str(),
                reference.as_str(),
                "--",
            ])
            .await?;
        let text = String::from_utf8_lossy(&raw);
        let mut turns: Vec<TurnCheckpoint> = Vec::new();
        for record in text.split(RECORD_SEPARATOR) {
            let mut fields = record.trim_start_matches('\n').splitn(4, FIELD_SEPARATOR);
            let (Some(commit), Some(tree), Some(parents), Some(body)) =
                (fields.next(), fields.next(), fields.next(), fields.next())
            else {
                continue;
            };
            let Some(metadata) = body
                .lines()
                .find_map(|line| line.strip_prefix(METADATA_MARKER))
                .and_then(|json| serde_json::from_str::<Metadata>(json).ok())
            else {
                continue;
            };
            let snapshot = Snapshot {
                commit: commit.to_string(),
                tree: tree.to_string(),
                at: metadata.at,
                skipped: metadata.skipped,
            };
            match metadata.phase {
                Phase::Before => turns.push(TurnCheckpoint {
                    turn_id: metadata.turn_id,
                    index: metadata.turn_index,
                    before: snapshot,
                    after: None,
                    conversation: metadata.conversation,
                    attribution: None,
                    previous: parents.split_whitespace().next().map(str::to_string),
                    work_tree: metadata.work_tree,
                }),
                Phase::After => {
                    if let Some(turn) = turns
                        .iter_mut()
                        .rev()
                        .find(|turn| turn.turn_id == metadata.turn_id)
                    {
                        turn.after = Some(snapshot);
                        turn.attribution = metadata.attribution;
                    }
                }
            }
        }
        Ok(turns)
    }

    pub async fn turn(&self, turn_id: &str) -> Result<TurnCheckpoint> {
        self.list()
            .await?
            .into_iter()
            .find(|turn| turn.turn_id == turn_id)
            .ok_or_else(|| anyhow!("no checkpoint for turn {turn_id} in this thread"))
    }

    fn finished(turn: &TurnCheckpoint) -> Result<&Snapshot> {
        turn.after.as_ref().ok_or_else(|| {
            anyhow!(
                "turn {} has not finished, so it has no changes to review yet",
                turn.index
            )
        })
    }

    /// Everything that changed in the work tree while one turn ran, whoever
    /// changed it.
    async fn window_changes(&self, turn: &TurnCheckpoint) -> Result<Vec<TreeChange>> {
        let after = Self::finished(turn)?;
        diff_trees_within(
            self.git_runner(),
            &self.workdir,
            &turn.before.tree,
            &after.tree,
            &self.scope,
        )
        .await
    }

    /// Whether `path`, changed while `turn` ran, was the turn's own work: a
    /// file its tools wrote, or any change of a turn that ran a command with
    /// no other conversation running beside it, whose writes cannot be told
    /// apart. A checkpoint recorded before attribution counts every change.
    fn attributes(turn: &TurnCheckpoint, overlapped: bool, path: &str) -> bool {
        match &turn.attribution {
            None => true,
            Some(attribution) => {
                attribution.written.iter().any(|written| written == path)
                    || (attribution.ran_commands && !overlapped)
            }
        }
    }

    /// What one turn changed itself, per file: [`Self::window_changes`] less
    /// what another conversation or a person changed at the same time
    /// ([`Self::outside_changes`]).
    pub async fn changes(&self, turn: &TurnCheckpoint) -> Result<Vec<TreeChange>> {
        Ok(self.split_changes(turn, None).await?.0)
    }

    /// What changed while one turn ran that was not the turn's own work.
    pub async fn outside_changes(&self, turn: &TurnCheckpoint) -> Result<Vec<TreeChange>> {
        Ok(self.split_changes(turn, None).await?.1)
    }

    /// When the other threads' turns ran, read once for
    /// [`Self::split_changes`] over many turns.
    pub async fn other_threads(&self) -> Result<OtherThreads> {
        Ok(OtherThreads(self.other_threads_windows().await?))
    }

    /// A turn's own changes and the outside ones, in that order. `others`
    /// saves reading the other threads' history again for each turn.
    pub async fn split_changes(
        &self,
        turn: &TurnCheckpoint,
        others: Option<&OtherThreads>,
    ) -> Result<(Vec<TreeChange>, Vec<TreeChange>)> {
        let changes = self.window_changes(turn).await?;
        if turn.attribution.is_none() {
            return Ok((changes, Vec::new()));
        }
        let overlapped = match others {
            Some(others) => Self::overlapped(turn, &others.0),
            None => Self::overlapped(turn, &self.other_threads_windows().await?),
        };
        Ok(changes
            .into_iter()
            .partition(|change| Self::attributes(turn, overlapped, &change.path)))
    }

    /// One turn's patch for every file it changed.
    pub async fn patches(&self, turn: &TurnCheckpoint) -> Result<Vec<FilePatch>> {
        let after = Self::finished(turn)?;
        let mut patches = Vec::new();
        for change in self.changes(turn).await? {
            patches.push(
                file_patch(
                    self.git_runner(),
                    &self.workdir,
                    &turn.before.tree,
                    &after.tree,
                    &change,
                )
                .await?,
            );
        }
        Ok(patches)
    }

    /// The bytes of `path`, one of the files `turn` changed itself, as they
    /// stood before the turn: `None` when the turn created it. A path the turn
    /// did not change is refused, so this reads nothing else from the history.
    pub async fn before_contents(
        &self,
        turn: &TurnCheckpoint,
        path: &str,
    ) -> Result<Option<Vec<u8>>> {
        let change = self
            .changes(turn)
            .await?
            .into_iter()
            .find(|change| change.path == path)
            .ok_or_else(|| anyhow!("turn {} did not change {path}", turn.index))?;
        if change.status == ChangeStatus::Added {
            return Ok(None);
        }
        let spec = format!("{}:{path}", turn.before.tree);
        Git::at(self.git_runner(), &self.workdir)
            .ok(["cat-file", "blob", spec.as_str()])
            .await
            .map(Some)
    }

    async fn section_patches(
        &self,
        turn: &TurnCheckpoint,
        sections: &[Section],
    ) -> Result<Vec<(String, String)>> {
        let patches = self.patches(turn).await?;
        sections
            .iter()
            .map(|section| {
                let patch = patches
                    .iter()
                    .find(|patch| patch.path == section.path)
                    .ok_or_else(|| {
                        anyhow!("turn {} did not change {}", turn.index, section.path)
                    })?;
                Ok((section.path.clone(), select_hunks(patch, &section.hunks)?))
            })
            .collect()
    }

    async fn apply_sections(
        &self,
        turn_id: &str,
        sections: &[Section],
        reverse: bool,
        target: PatchTarget,
        preview: bool,
    ) -> Result<SectionOutcome> {
        let turn = self.turn(turn_id).await?;
        let mut outcome = SectionOutcome::default();
        for (path, patch) in self.section_patches(&turn, sections).await? {
            let checked = apply_patch(
                self.git_runner(),
                &self.workdir,
                &patch,
                reverse,
                target,
                true,
            )
            .await;
            let result = match (checked, preview) {
                (Ok(()), false) => {
                    apply_patch(
                        self.git_runner(),
                        &self.workdir,
                        &patch,
                        reverse,
                        target,
                        false,
                    )
                    .await
                }
                (checked, _) => checked,
            };
            match result {
                Ok(()) => outcome.applied.push(path),
                Err(error) => outcome.conflicted.push((path, error.to_string())),
            }
        }
        Ok(outcome)
    }

    /// Undo chosen sections of one turn in the files on disk. A section the
    /// files have moved on from since is reported as a conflict and left alone.
    pub async fn revert_sections(
        &self,
        turn_id: &str,
        sections: &[Section],
        preview: bool,
    ) -> Result<SectionOutcome> {
        self.apply_sections(turn_id, sections, true, PatchTarget::WorkingTree, preview)
            .await
    }

    /// Stage chosen sections of one turn in the repository's index.
    pub async fn stage_sections(
        &self,
        turn_id: &str,
        sections: &[Section],
        preview: bool,
    ) -> Result<SectionOutcome> {
        self.apply_sections(turn_id, sections, false, PatchTarget::Index, preview)
            .await
    }

    /// Put every file in the session's directory back as it stood before
    /// `turn_id` began, and drop that turn and every later one from the
    /// checkpoint history.
    ///
    /// With `preview` nothing changes and the outcome names exactly the files
    /// a rewind would replace or delete: everything that differs from the
    /// before-snapshot now, whoever changed it. Untracked files too large to
    /// snapshot now, or when either snapshot of the turn was taken, are named
    /// apart, and a rewind leaves them alone, even where the before-snapshot
    /// holds an older copy or none at all: the recovery ref cannot hold their
    /// content, so replacing or deleting one could not be undone. Otherwise
    /// the current workspace is kept under a recovery ref first, so the rewind
    /// itself can be undone.
    pub async fn rewind(&self, turn_id: &str, preview: bool) -> Result<RewindOutcome> {
        self.rewind_choosing(turn_id, preview, None).await
    }

    /// [`Self::rewind`], restoring only what this conversation's own turns
    /// wrote unless told otherwise. Each file that differs from the
    /// before-snapshot now falls in one group of the outcome:
    /// [`RewindOutcome::files`], written by this conversation's own tools and
    /// unchanged since, always restored; [`RewindOutcome::changed_during`],
    /// changed while a turn of it ran a command, restored when `chosen` is
    /// `None` or names it; [`RewindOutcome::changed_since`] and
    /// [`RewindOutcome::outside`], restored only when `chosen` names them.
    /// So a file another conversation wrote, or a person changed after the
    /// turn, is never reverted unseen.
    pub async fn rewind_choosing(
        &self,
        turn_id: &str,
        preview: bool,
        chosen: Option<&[String]>,
    ) -> Result<RewindOutcome> {
        let turns = self.list().await?;
        let position = turns
            .iter()
            .position(|turn| turn.turn_id == turn_id)
            .ok_or_else(|| anyhow!("no checkpoint for turn {turn_id} in this thread"))?;
        let turn = turns[position].clone();
        let current = self.snapshot().await?;
        let mut skipped = turn.skipped();
        skipped.extend(current.skipped.iter().cloned());
        skipped.sort();
        skipped.dedup();
        let candidates: Vec<TreeChange> = diff_trees_within(
            self.git_runner(),
            &self.workdir,
            &current.tree,
            &turn.before.tree,
            &self.scope,
        )
        .await?
        .into_iter()
        .filter(|change| !skipped.contains(&change.path))
        .collect();

        let others = self.other_threads_windows().await?;
        let mut windows: Vec<(&TurnCheckpoint, std::collections::HashSet<String>, bool)> =
            Vec::new();
        // Files another conversation's own tools wrote while one of these turns
        // ran: never restored unseen, even when this conversation wrote them too.
        let mut written_elsewhere: std::collections::HashSet<String> =
            std::collections::HashSet::new();
        for later in &turns[position..] {
            if later.after.is_none() {
                continue;
            }
            let paths = self
                .window_changes(later)
                .await?
                .into_iter()
                .map(|change| change.path)
                .collect();
            windows.push((later, paths, Self::overlapped(later, &others)));
            for other in Self::overlapping(later, &others) {
                written_elsewhere.extend(other.written.iter().cloned());
            }
        }
        let mut since_by_tree: std::collections::HashMap<
            String,
            std::collections::HashSet<String>,
        > = std::collections::HashMap::new();
        let (mut files, mut changed_during, mut changed_since, mut outside) =
            (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        for change in &candidates {
            let path = &change.path;
            let Some((owner, _, overlapped)) = windows
                .iter()
                .rev()
                .find(|(_, paths, _)| paths.contains(path))
            else {
                outside.push(path.clone());
                continue;
            };
            let after_tree = &owner.after.as_ref().expect("finished turns only").tree;
            if !since_by_tree.contains_key(after_tree) {
                let differs = diff_trees_within(
                    self.git_runner(),
                    &self.workdir,
                    after_tree,
                    &current.tree,
                    &self.scope,
                )
                .await?
                .into_iter()
                .map(|change| change.path)
                .collect();
                since_by_tree.insert(after_tree.clone(), differs);
            }
            let written = owner
                .attribution
                .as_ref()
                .is_none_or(|attribution| attribution.written.iter().any(|w| w == path));
            if since_by_tree[after_tree].contains(path) {
                changed_since.push(path.clone());
            } else if written_elsewhere.contains(path) {
                outside.push(path.clone());
            } else if written {
                files.push(path.clone());
            } else if owner
                .attribution
                .as_ref()
                .is_some_and(|attribution| attribution.ran_commands)
                && !overlapped
            {
                changed_during.push(path.clone());
            } else {
                outside.push(path.clone());
            }
        }
        let picked = |path: &String| chosen.is_none_or(|chosen| chosen.contains(path));
        let restored: Vec<String> = files
            .iter()
            .chain(changed_during.iter().filter(|path| picked(path)))
            .chain(
                changed_since
                    .iter()
                    .chain(outside.iter())
                    .filter(|path| chosen.is_some_and(|chosen| chosen.contains(path))),
            )
            .cloned()
            .collect();
        let (write, remove): (Vec<TreeChange>, Vec<TreeChange>) = candidates
            .into_iter()
            .filter(|change| restored.contains(&change.path))
            .partition(|change| change.status != ChangeStatus::Deleted);
        if preview {
            return Ok(RewindOutcome {
                files,
                changed_during,
                changed_since,
                outside,
                restored,
                skipped,
                recovery_ref: None,
            });
        }

        let head = resolve_ref(self.git_runner(), &self.workdir, &self.ref_name()).await?;
        let recovery_ref = format!(
            "{REWOUND_REF_PREFIX}{}/{}",
            self.thread_id,
            Utc::now().timestamp_millis()
        );
        let recovery = commit_tree(
            self.git_runner(),
            &self.workdir,
            &current.tree,
            head.as_deref(),
            &format!(
                "AGI rewind: workspace before rewinding to turn {}\n",
                turn.index
            ),
        )
        .await?;
        update_ref(
            self.git_runner(),
            &self.workdir,
            &recovery_ref,
            &recovery,
            None,
        )
        .await?;

        write_paths_from_tree(
            self.git_runner(),
            &self.workdir,
            &turn.before.tree,
            &write
                .into_iter()
                .map(|change| change.path)
                .collect::<Vec<_>>(),
            &remove
                .into_iter()
                .map(|change| change.path)
                .collect::<Vec<_>>(),
            &self.index_path(SCRATCH_INDEX).await?,
        )
        .await
        .context("restore the files to their state before the turn")?;

        let trimmed = match (&turn.previous, head.as_deref()) {
            (Some(previous), head) => {
                update_ref(
                    self.git_runner(),
                    &self.workdir,
                    &self.ref_name(),
                    previous,
                    head,
                )
                .await
            }
            (None, Some(head)) => {
                delete_ref(self.git_runner(), &self.workdir, &self.ref_name(), head).await
            }
            (None, None) => Ok(()),
        };
        if let Err(error) = trimmed {
            return Err(self
                .unless_moved(
                    error,
                    head.as_deref(),
                    "checkpoint history changed during the rewind; the files were restored but \
                     the history was left as it is",
                )
                .await);
        }
        Ok(RewindOutcome {
            files,
            changed_during,
            changed_since,
            outside,
            restored,
            skipped,
            recovery_ref: Some(recovery_ref),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::test_support::{git, init_repo};
    use crate::runner::TokioCommandRunner;

    async fn open(repo: &Path, thread: &str) -> Checkpoints<'static> {
        let workspace = Workspace::discover(&TokioCommandRunner, repo)
            .await
            .unwrap()
            .expect("a repository has a workspace");
        Checkpoints::open(&TokioCommandRunner, &workspace, thread).unwrap()
    }

    fn mark(count: usize) -> Option<ConversationMark> {
        Some(ConversationMark {
            message_count: count,
            fingerprint: format!("fp-{count}"),
        })
    }

    #[tokio::test]
    async fn a_turn_records_every_change_including_ones_no_editing_tool_made() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let checkpoints = open(repo.path(), "thread-1").await;

        checkpoints
            .record("turn-a", Phase::Before, mark(0))
            .await
            .unwrap();
        std::fs::write(repo.path().join("README.md"), "edited by a shell command\n").unwrap();
        std::fs::write(repo.path().join("generated.txt"), "made by a subagent\n").unwrap();
        checkpoints
            .record("turn-a", Phase::After, None)
            .await
            .unwrap();

        let turns = checkpoints.list().await.unwrap();
        assert_eq!(turns.len(), 1);
        assert_eq!(turns[0].index, 1);
        assert_eq!(turns[0].conversation, mark(0));
        let changes = checkpoints.changes(&turns[0]).await.unwrap();
        let paths: Vec<_> = changes.iter().map(|change| change.path.as_str()).collect();
        assert_eq!(paths, vec!["README.md", "generated.txt"]);
        assert_eq!(git(repo.path(), &["branch", "--list"]), "* main");
        assert_eq!(git(repo.path(), &["diff", "--cached", "--name-only"]), "");
    }

    fn wrote(paths: &[&str], ran_commands: bool) -> Attribution {
        Attribution {
            written: paths.iter().map(ToString::to_string).collect(),
            ran_commands,
        }
    }

    fn paths(changes: &[TreeChange]) -> Vec<&str> {
        changes.iter().map(|change| change.path.as_str()).collect()
    }

    /// G2: two conversations working in one folder at the same time. Each
    /// turn's changes and its rewind cover its own files only.
    #[tokio::test]
    async fn overlapping_turns_of_two_threads_keep_to_their_own_files() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let a = open(repo.path(), "thread-a").await;
        let b = open(repo.path(), "thread-b").await;
        a.record("turn-a", Phase::Before, mark(0)).await.unwrap();
        b.record("turn-b", Phase::Before, mark(0)).await.unwrap();
        std::fs::write(repo.path().join("alpha.txt"), "ALPHA\n").unwrap();
        std::fs::write(repo.path().join("beta.txt"), "BETA\n").unwrap();
        a.record_after("turn-a", wrote(&["alpha.txt"], false))
            .await
            .unwrap();
        b.record_after("turn-b", wrote(&["beta.txt"], true))
            .await
            .unwrap();

        let turn_a = a.turn("turn-a").await.unwrap();
        assert_eq!(paths(&a.changes(&turn_a).await.unwrap()), vec!["alpha.txt"]);
        assert_eq!(
            paths(&a.outside_changes(&turn_a).await.unwrap()),
            vec!["beta.txt"]
        );
        let turn_b = b.turn("turn-b").await.unwrap();
        assert_eq!(
            paths(&b.changes(&turn_b).await.unwrap()),
            vec!["beta.txt"],
            "a command turn that overlapped another conversation claims only its tools' writes"
        );

        let preview = a.rewind("turn-a", true).await.unwrap();
        assert_eq!(preview.files, vec!["alpha.txt"]);
        assert_eq!(preview.outside, vec!["beta.txt"]);
        assert_eq!(preview.restored, vec!["alpha.txt"]);
        let before = std::fs::read(repo.path().join("beta.txt")).unwrap();
        a.rewind("turn-a", false).await.unwrap();
        assert!(!repo.path().join("alpha.txt").exists());
        assert_eq!(
            std::fs::read(repo.path().join("beta.txt")).unwrap(),
            before,
            "the other conversation's file is byte-identical"
        );
    }

    #[tokio::test]
    async fn another_threads_abandoned_turn_does_not_overlap_later_turns() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let a = open(repo.path(), "thread-live").await;
        let b = open(repo.path(), "thread-closed").await;
        // B's window closed mid-turn: a before-snapshot and no after, then B
        // began another turn and finished it, both before A's turn.
        b.record("turn-b1", Phase::Before, mark(0)).await.unwrap();
        b.record("turn-b2", Phase::Before, mark(2)).await.unwrap();
        b.record_after("turn-b2", wrote(&[], false)).await.unwrap();
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        a.record("turn-a", Phase::Before, mark(0)).await.unwrap();
        std::fs::write(repo.path().join("made.txt"), "by a command\n").unwrap();
        a.record_after("turn-a", wrote(&[], true)).await.unwrap();

        let turn = a.turn("turn-a").await.unwrap();
        assert_eq!(
            paths(&a.changes(&turn).await.unwrap()),
            vec!["made.txt"],
            "the command turn still owns what its command wrote"
        );
    }

    #[tokio::test]
    async fn a_file_another_conversation_created_is_asked_about_even_after_this_one_edited_it() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let a = open(repo.path(), "thread-editor").await;
        let b = open(repo.path(), "thread-creator").await;
        a.record("turn-a", Phase::Before, mark(0)).await.unwrap();
        b.record("turn-b", Phase::Before, mark(0)).await.unwrap();
        std::fs::write(repo.path().join("shared.txt"), "from b\n").unwrap();
        b.record_after("turn-b", wrote(&["shared.txt"], false))
            .await
            .unwrap();
        std::fs::write(repo.path().join("shared.txt"), "from b\nand a\n").unwrap();
        a.record_after("turn-a", wrote(&["shared.txt"], false))
            .await
            .unwrap();

        let preview = a.rewind("turn-a", true).await.unwrap();
        assert_eq!(preview.outside, vec!["shared.txt"]);
        assert!(preview.restored.is_empty(), "never deleted unseen");
        a.rewind("turn-a", false).await.unwrap();
        assert!(repo.path().join("shared.txt").exists());
    }

    #[tokio::test]
    async fn a_persons_edit_during_a_turn_without_commands_is_kept() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let checkpoints = open(repo.path(), "thread-user").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        std::fs::write(repo.path().join("fix.txt"), "agent\n").unwrap();
        std::fs::write(repo.path().join("README.md"), "the person's own note\n").unwrap();
        checkpoints
            .record_after("turn-1", wrote(&["fix.txt"], false))
            .await
            .unwrap();

        let rewound = checkpoints.rewind("turn-1", false).await.unwrap();
        assert_eq!(rewound.restored, vec!["fix.txt"]);
        assert_eq!(rewound.outside, vec!["README.md"]);
        assert!(!repo.path().join("fix.txt").exists());
        assert_eq!(
            std::fs::read_to_string(repo.path().join("README.md")).unwrap(),
            "the person's own note\n"
        );
    }

    #[tokio::test]
    async fn a_single_command_turn_still_restores_what_its_commands_wrote() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let checkpoints = open(repo.path(), "thread-cmd").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        std::fs::write(repo.path().join("generated.txt"), "made by a command\n").unwrap();
        checkpoints
            .record_after("turn-1", wrote(&[], true))
            .await
            .unwrap();
        let turn = checkpoints.turn("turn-1").await.unwrap();
        assert_eq!(
            paths(&checkpoints.changes(&turn).await.unwrap()),
            vec!["generated.txt"]
        );

        let preview = checkpoints.rewind("turn-1", true).await.unwrap();
        assert_eq!(preview.changed_during, vec!["generated.txt"]);
        assert_eq!(
            preview.restored,
            vec!["generated.txt"],
            "restored by default"
        );
        let unticked = checkpoints
            .rewind_choosing("turn-1", true, Some(&[]))
            .await
            .unwrap();
        assert!(unticked.restored.is_empty(), "unticked, it is left alone");
        checkpoints.rewind("turn-1", false).await.unwrap();
        assert!(!repo.path().join("generated.txt").exists());
    }

    #[tokio::test]
    async fn a_file_changed_after_the_turn_is_named_and_kept_unless_chosen() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let checkpoints = open(repo.path(), "thread-later").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        std::fs::write(repo.path().join("README.md"), "agent\n").unwrap();
        checkpoints
            .record_after("turn-1", wrote(&["README.md"], false))
            .await
            .unwrap();
        std::fs::write(
            repo.path().join("README.md"),
            "agent\nand the person after\n",
        )
        .unwrap();

        let preview = checkpoints.rewind("turn-1", true).await.unwrap();
        assert_eq!(preview.changed_since, vec!["README.md"]);
        assert!(preview.restored.is_empty());
        checkpoints.rewind("turn-1", false).await.unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.path().join("README.md")).unwrap(),
            "agent\nand the person after\n",
            "never reverted unseen"
        );
    }

    #[tokio::test]
    async fn a_file_both_conversations_wrote_is_left_to_the_person() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let a = open(repo.path(), "thread-x").await;
        let b = open(repo.path(), "thread-y").await;
        a.record("turn-a", Phase::Before, mark(0)).await.unwrap();
        std::fs::write(repo.path().join("shared.txt"), "from a\n").unwrap();
        a.record_after("turn-a", wrote(&["shared.txt"], false))
            .await
            .unwrap();
        b.record("turn-b", Phase::Before, mark(0)).await.unwrap();
        std::fs::write(repo.path().join("shared.txt"), "from a\nfrom b\n").unwrap();
        b.record_after("turn-b", wrote(&["shared.txt"], false))
            .await
            .unwrap();

        let preview = a.rewind("turn-a", true).await.unwrap();
        assert_eq!(preview.changed_since, vec!["shared.txt"]);
        assert!(preview.restored.is_empty());
        let chosen = a
            .rewind_choosing("turn-a", false, Some(&["shared.txt".to_string()]))
            .await
            .unwrap();
        assert_eq!(chosen.restored, vec!["shared.txt"]);
        assert!(
            !repo.path().join("shared.txt").exists(),
            "restored once the person chose it"
        );
    }

    #[tokio::test]
    async fn a_turns_file_reads_back_as_it_stood_before_the_turn_and_nothing_else_does() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let checkpoints = open(repo.path(), "thread-before").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        std::fs::write(repo.path().join("README.md"), "changed\n").unwrap();
        std::fs::write(repo.path().join("new.txt"), "new\n").unwrap();
        checkpoints
            .record_after("turn-1", wrote(&["README.md", "new.txt"], false))
            .await
            .unwrap();
        let turn = checkpoints.turn("turn-1").await.unwrap();

        assert_eq!(
            checkpoints
                .before_contents(&turn, "README.md")
                .await
                .unwrap(),
            Some(b"hello\n".to_vec())
        );
        assert_eq!(
            checkpoints.before_contents(&turn, "new.txt").await.unwrap(),
            None
        );
        assert!(checkpoints
            .before_contents(&turn, "untouched.txt")
            .await
            .is_err());
    }

    #[tokio::test]
    async fn rewinding_restores_the_files_names_them_first_and_keeps_a_recovery_ref() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let checkpoints = open(repo.path(), "thread-2").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        std::fs::write(repo.path().join("one.txt"), "1\n").unwrap();
        checkpoints
            .record("turn-1", Phase::After, None)
            .await
            .unwrap();
        checkpoints
            .record("turn-2", Phase::Before, mark(2))
            .await
            .unwrap();
        std::fs::write(repo.path().join("README.md"), "turn two\n").unwrap();
        checkpoints
            .record("turn-2", Phase::After, None)
            .await
            .unwrap();

        let preview = checkpoints.rewind("turn-2", true).await.unwrap();
        assert_eq!(preview.files, vec!["README.md"]);
        assert_eq!(
            std::fs::read_to_string(repo.path().join("README.md")).unwrap(),
            "turn two\n"
        );

        let rewound = checkpoints.rewind("turn-2", false).await.unwrap();
        assert_eq!(
            std::fs::read_to_string(repo.path().join("README.md")).unwrap(),
            "hello\n"
        );
        assert!(repo.path().join("one.txt").exists());
        let recovery = rewound.recovery_ref.expect("a recovery ref");
        assert_eq!(
            git(repo.path(), &["show", &format!("{recovery}:README.md")]),
            "turn two"
        );
        let left: Vec<_> = checkpoints
            .list()
            .await
            .unwrap()
            .into_iter()
            .map(|turn| turn.turn_id)
            .collect();
        assert_eq!(left, vec!["turn-1"]);
    }

    #[tokio::test]
    async fn one_hunk_of_a_turn_reverts_and_a_moved_on_file_conflicts() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let lines: String = (1..=30).map(|n| format!("line {n}\n")).collect();
        std::fs::write(repo.path().join("long.txt"), &lines).unwrap();
        git(repo.path(), &["add", "."]);
        git(repo.path(), &["commit", "-q", "-m", "long"]);
        let checkpoints = open(repo.path(), "thread-3").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        let edited = lines
            .replace("line 2\n", "line two\n")
            .replace("line 28\n", "line twenty-eight\n");
        std::fs::write(repo.path().join("long.txt"), &edited).unwrap();
        std::fs::write(repo.path().join("README.md"), "agent\n").unwrap();
        checkpoints
            .record("turn-1", Phase::After, None)
            .await
            .unwrap();
        std::fs::write(repo.path().join("README.md"), "the user moved on\n").unwrap();

        let outcome = checkpoints
            .revert_sections(
                "turn-1",
                &[
                    Section {
                        path: "long.txt".into(),
                        hunks: vec![1],
                    },
                    Section {
                        path: "README.md".into(),
                        hunks: vec![],
                    },
                ],
                false,
            )
            .await
            .unwrap();

        assert_eq!(outcome.applied, vec!["long.txt"]);
        assert_eq!(outcome.conflicted.len(), 1);
        assert_eq!(outcome.conflicted[0].0, "README.md");
        let now = std::fs::read_to_string(repo.path().join("long.txt")).unwrap();
        assert!(now.contains("line two\n"));
        assert!(now.contains("line 28\n"));
        assert_eq!(
            std::fs::read_to_string(repo.path().join("README.md")).unwrap(),
            "the user moved on\n"
        );
    }

    #[tokio::test]
    async fn forgetting_a_thread_removes_its_refs_and_leaves_other_threads_alone() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        for thread in ["gone", "kept"] {
            let checkpoints = open(repo.path(), thread).await;
            checkpoints
                .record("turn-1", Phase::Before, mark(0))
                .await
                .unwrap();
            checkpoints
                .record("turn-1", Phase::After, None)
                .await
                .unwrap();
            checkpoints.rewind("turn-1", false).await.unwrap();
            checkpoints
                .record("turn-2", Phase::Before, mark(0))
                .await
                .unwrap();
        }
        let head = git(repo.path(), &["rev-parse", "HEAD"]);
        git(
            repo.path(),
            &[
                "update-ref",
                &format!("{ARCHIVE_REF_PREFIX}gone/0a1b2c3d"),
                &head,
            ],
        );

        let workspace = Workspace::discover(&TokioCommandRunner, repo.path())
            .await
            .unwrap()
            .unwrap();
        let forgotten = forget_thread(&TokioCommandRunner, &workspace, "gone", false)
            .await
            .unwrap();

        assert_eq!(forgotten.removed.len(), 2, "{forgotten:?}");
        assert_eq!(
            forgotten.kept_archives,
            vec![format!("{ARCHIVE_REF_PREFIX}gone/0a1b2c3d")]
        );
        let left = git(
            repo.path(),
            &["for-each-ref", "--format=%(refname)", "refs/agiworkforce"],
        );
        assert!(!left.contains("checkpoints/gone"), "{left}");
        assert!(!left.contains("rewound/gone"), "{left}");
        assert!(left.contains("worktree-archive/gone/"), "{left}");
        assert!(left.contains("checkpoints/kept"), "{left}");
        assert!(left.contains("rewound/kept/"), "{left}");

        let confirmed = forget_thread(&TokioCommandRunner, &workspace, "gone", true)
            .await
            .unwrap();
        assert!(confirmed.removed.is_empty());
        assert_eq!(
            confirmed.removed_archives,
            vec![format!("{ARCHIVE_REF_PREFIX}gone/0a1b2c3d")]
        );
        assert!(confirmed.kept_archives.is_empty());
    }

    #[tokio::test]
    async fn a_bare_layout_planted_in_a_work_tree_is_not_a_workspace() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let planted = repo.path().join("planted");
        git(repo.path(), &["init", "-q", "--bare", "planted"]);
        git(&planted, &["config", "core.bare", "false"]);
        git(&planted, &["config", "core.worktree", ".."]);
        assert!(Workspace::discover(&TokioCommandRunner, &planted)
            .await
            .unwrap()
            .is_none());
        assert!(Workspace::discover(&TokioCommandRunner, repo.path())
            .await
            .unwrap()
            .is_some());
    }

    #[tokio::test]
    async fn a_folder_without_git_has_no_checkpoints() {
        let folder = tempfile::tempdir().unwrap();
        assert!(Workspace::discover(&TokioCommandRunner, folder.path())
            .await
            .unwrap()
            .is_none());
    }

    #[tokio::test]
    async fn a_session_in_a_subdirectory_checkpoints_and_rewinds_only_that_directory() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        std::fs::create_dir_all(repo.path().join("app")).unwrap();
        let checkpoints = open(&repo.path().join("app"), "thread-scope").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        std::fs::write(repo.path().join("app/made.txt"), "agent\n").unwrap();
        std::fs::write(repo.path().join("README.md"), "someone else\n").unwrap();
        checkpoints
            .record("turn-1", Phase::After, None)
            .await
            .unwrap();

        let turn = checkpoints.turn("turn-1").await.unwrap();
        let changes = checkpoints.changes(&turn).await.unwrap();
        let paths: Vec<_> = changes.iter().map(|change| change.path.as_str()).collect();
        assert_eq!(paths, vec!["app/made.txt"]);

        let preview = checkpoints.rewind("turn-1", true).await.unwrap();
        assert_eq!(preview.files, vec!["app/made.txt"]);
        checkpoints.rewind("turn-1", false).await.unwrap();
        assert!(!repo.path().join("app/made.txt").exists());
        assert_eq!(
            std::fs::read_to_string(repo.path().join("README.md")).unwrap(),
            "someone else\n"
        );
    }

    #[tokio::test]
    async fn a_large_untracked_file_is_named_and_left_alone_by_a_rewind() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let checkpoints = open(repo.path(), "thread-large").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        let size = usize::try_from(MAX_UNTRACKED_FILE_BYTES).unwrap() + 1;
        std::fs::write(repo.path().join("dataset.bin"), vec![0u8; size]).unwrap();
        checkpoints
            .record("turn-1", Phase::After, None)
            .await
            .unwrap();

        let turn = checkpoints.turn("turn-1").await.unwrap();
        assert_eq!(turn.skipped(), vec!["dataset.bin"]);
        assert!(checkpoints.changes(&turn).await.unwrap().is_empty());
        let rewound = checkpoints.rewind("turn-1", false).await.unwrap();
        assert_eq!(rewound.skipped, vec!["dataset.bin"]);
        assert!(rewound.files.is_empty());
        assert!(repo.path().join("dataset.bin").exists());
    }

    #[tokio::test]
    async fn a_rewind_never_replaces_a_file_too_large_to_keep_a_recovery_copy_of() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        std::fs::write(repo.path().join("model.bin"), "small\n").unwrap();
        let checkpoints = open(repo.path(), "thread-grown").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        let size = usize::try_from(MAX_UNTRACKED_FILE_BYTES).unwrap() + 1;
        std::fs::write(repo.path().join("model.bin"), vec![7u8; size]).unwrap();
        checkpoints
            .record("turn-1", Phase::After, None)
            .await
            .unwrap();

        let preview = checkpoints.rewind("turn-1", true).await.unwrap();
        assert!(preview.files.is_empty(), "{:?}", preview.files);
        assert_eq!(preview.skipped, vec!["model.bin"]);
        let rewound = checkpoints.rewind("turn-1", false).await.unwrap();
        assert!(rewound.files.is_empty());
        assert_eq!(
            std::fs::metadata(repo.path().join("model.bin"))
                .unwrap()
                .len(),
            u64::try_from(size).unwrap()
        );
    }

    #[tokio::test]
    async fn a_large_file_that_existed_before_the_turn_survives_a_rewind() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let size = usize::try_from(MAX_UNTRACKED_FILE_BYTES * 2).unwrap();
        std::fs::write(repo.path().join("dataset.bin"), vec![1u8; size]).unwrap();
        let checkpoints = open(repo.path(), "thread-shrunk").await;
        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();
        std::fs::write(repo.path().join("dataset.bin"), "trimmed\n").unwrap();
        checkpoints
            .record("turn-1", Phase::After, None)
            .await
            .unwrap();

        let preview = checkpoints.rewind("turn-1", true).await.unwrap();
        assert!(preview.files.is_empty(), "{:?}", preview.files);
        assert_eq!(preview.skipped, vec!["dataset.bin"]);
        let rewound = checkpoints.rewind("turn-1", false).await.unwrap();
        assert_eq!(rewound.skipped, vec!["dataset.bin"]);
        assert_eq!(
            std::fs::read_to_string(repo.path().join("dataset.bin")).unwrap(),
            "trimmed\n"
        );
    }

    /// Moves the thread's checkpoint ref the moment a commit has been
    /// written for it, as a second recording of the same thread would.
    struct Racing {
        repo: PathBuf,
        reference: String,
    }

    #[async_trait::async_trait]
    impl CommandRunner for Racing {
        async fn output(
            &self,
            command: tokio::process::Command,
            stdin: Option<Vec<u8>>,
            timeout: Option<Duration>,
        ) -> std::io::Result<std::process::Output> {
            let commits = command
                .as_std()
                .get_args()
                .any(|arg| arg == std::ffi::OsStr::new("commit-tree"));
            let output = TokioCommandRunner.output(command, stdin, timeout).await?;
            if commits {
                let head = git(&self.repo, &["rev-parse", "HEAD"]);
                git(&self.repo, &["update-ref", &self.reference, &head]);
            }
            Ok(output)
        }
    }

    #[tokio::test]
    async fn a_recording_that_loses_a_race_for_the_ref_is_refused() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        let workspace = Workspace::discover(&TokioCommandRunner, repo.path())
            .await
            .unwrap()
            .unwrap();
        let racing = Racing {
            repo: repo.path().to_path_buf(),
            reference: format!("{CHECKPOINT_REF_PREFIX}thread-race"),
        };
        let checkpoints = Checkpoints::open(&racing, &workspace, "thread-race").unwrap();

        let error = checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .expect_err("the ref moved under the recording");

        assert!(
            error.to_string().contains("checkpoint history changed"),
            "{error}"
        );
        assert_eq!(
            git(repo.path(), &["rev-parse", &racing.reference]),
            git(repo.path(), &["rev-parse", "HEAD"])
        );
    }

    #[tokio::test]
    async fn forgetting_a_thread_keeps_the_indexes_of_a_thread_its_id_prefixes() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        for thread in ["gone", "gone-2"] {
            open(repo.path(), thread)
                .await
                .record("turn-1", Phase::Before, mark(0))
                .await
                .unwrap();
        }
        let indexes = repo.path().join(".git/agiworkforce");
        assert!(indexes.join("gone-snapshot.index").exists());
        let workspace = Workspace::discover(&TokioCommandRunner, repo.path())
            .await
            .unwrap()
            .unwrap();

        forget_thread(&TokioCommandRunner, &workspace, "gone", false)
            .await
            .unwrap();

        assert!(!indexes.join("gone-snapshot.index").exists());
        assert!(indexes.join("gone-2-snapshot.index").exists());
    }

    #[tokio::test]
    async fn a_git_directory_planted_later_does_not_redirect_a_pinned_workspace() {
        let repo = tempfile::tempdir().unwrap();
        init_repo(repo.path());
        std::fs::create_dir_all(repo.path().join("app")).unwrap();
        let workspace = Workspace::discover(&TokioCommandRunner, &repo.path().join("app"))
            .await
            .unwrap()
            .unwrap();
        init_repo(&repo.path().join("app"));
        let checkpoints = Checkpoints::open(&TokioCommandRunner, &workspace, "thread-pin").unwrap();

        checkpoints
            .record("turn-1", Phase::Before, mark(0))
            .await
            .unwrap();

        assert!(git(
            repo.path(),
            &["for-each-ref", "--format=%(refname)", "refs/agiworkforce"]
        )
        .contains("checkpoints/thread-pin"));
        assert!(!git(
            &repo.path().join("app"),
            &["for-each-ref", "--format=%(refname)"]
        )
        .contains("refs/agiworkforce"));
    }

    #[test]
    fn thread_ids_take_the_session_charset_but_never_a_spelling_git_refuses() {
        for id in ["thread-1", "a.b_c-d", "sess.2026.10.10", "\u{e9}t\u{e9}"] {
            assert!(is_ref_safe_thread_id(id), "{id}");
        }
        for id in ["", ".hidden", "trailing.", "a..b", "x.lock", "a/b", "a b"] {
            assert!(!is_ref_safe_thread_id(id), "{id:?}");
        }
        assert!(!is_ref_safe_thread_id(&"x".repeat(MAX_THREAD_ID_BYTES + 1)));
    }
}
