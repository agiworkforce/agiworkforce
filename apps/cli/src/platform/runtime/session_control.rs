use anyhow::{bail, Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

use crate::config::CliConfig;
use crate::models::Message;

use super::session::{
    validate_managed_session_id, ManagedSession, ManagedSessionAutoRouting,
    ManagedSessionForkMetadata, ManagedSessionRoutingAuthority, SESSION_KEPT_COPY_MARKER,
};

/// Subdirectory under the CLI config directory where managed sessions live.
pub const MANAGED_SESSION_DIR_NAME: &str = "managed_sessions";

pub const CHECKPOINT_DIR_EXTENSION: &str = "checkpoints";

/// User-facing references accepted by the managed session control helpers.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ManagedSessionReference {
    Latest,
    SessionId(String),
    Path(PathBuf),
}

/// Lightweight metadata returned by session listing and reference resolution.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ManagedSessionSummary {
    pub version: u32,
    pub session_id: String,
    pub path: PathBuf,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub message_count: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace_root: Option<PathBuf>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub client: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub git_branch: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub worktree_root: Option<PathBuf>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repository: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub archived_at: Option<DateTime<Utc>>,
    #[serde(skip)]
    pub(crate) developer_turn_writer: Option<String>,
    #[serde(skip)]
    pub(crate) account_answer: Option<super::account_copy::AccountAnswer>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pinned: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fork: Option<ManagedSessionForkMetadata>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub routing_authority: Option<ManagedSessionRoutingAuthority>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auto_routing: Option<ManagedSessionAutoRouting>,
}

/// Resolved session reference that includes both the original reference and the located session.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ResolvedManagedSessionReference {
    pub reference: ManagedSessionReference,
    pub path: PathBuf,
    pub summary: ManagedSessionSummary,
}

/// One owner for managed developer-session persistence.
///
/// CLI commands and the local IDE app-server use the same store API so file
/// naming, JSON/JSONL compatibility, sorting, deduplication, forking, and
/// archival cannot drift between surfaces.
#[derive(Debug, Clone)]
pub struct ManagedSessionStore {
    base_dir: PathBuf,
}

impl ManagedSessionStore {
    pub fn new(base_dir: PathBuf) -> Self {
        Self { base_dir }
    }

    pub fn user_config() -> Result<Self> {
        Ok(Self::new(CliConfig::config_dir()?))
    }

    pub fn base_dir(&self) -> &Path {
        &self.base_dir
    }

    pub fn create(&self, messages: Vec<Message>) -> Result<ResolvedManagedSessionReference> {
        create_managed_session_in(&self.base_dir, messages)
    }

    pub fn list(&self) -> Result<Vec<ManagedSessionSummary>> {
        list_managed_sessions_in(&self.base_dir)
    }

    /// What a listing offers to resume. An archived session stays on disk and
    /// in search; it just stops being offered.
    pub fn list_active(&self) -> Result<Vec<ManagedSessionSummary>> {
        Ok(self
            .list()?
            .into_iter()
            .filter(|summary| summary.archived_at.is_none())
            .collect())
    }

    pub fn list_active_for_resume(&self) -> Result<Vec<ManagedSessionSummary>> {
        let mut sessions = self.list_active()?;
        for session in &mut sessions {
            session.pinned =
                crate::sessions::session_is_pinned(&self.base_dir, &session.session_id)
                    .unwrap_or_default()
                    .then_some(true);
        }
        sessions.sort_by_key(|session| session.pinned != Some(true));
        Ok(sessions)
    }

    pub(crate) fn set_pinned(
        &self,
        session: &ResolvedManagedSessionReference,
        pinned: bool,
    ) -> Result<()> {
        let _guard = super::writer_lease::lock_arbiter(&session.path)?;
        if !session.path.is_file() {
            bail!("The session was removed before its pin could be changed");
        }
        crate::sessions::set_session_pinned(&self.base_dir, &session.summary.session_id, pinned)
    }

    pub fn resolve(
        &self,
        reference: ManagedSessionReference,
    ) -> Result<ResolvedManagedSessionReference> {
        resolve_managed_session_reference_in(&self.base_dir, reference)
    }

    pub fn load(&self, reference: ManagedSessionReference) -> Result<ManagedSession> {
        load_managed_session_in(&self.base_dir, reference)
    }

    pub fn fork(
        &self,
        reference: ManagedSessionReference,
    ) -> Result<ResolvedManagedSessionReference> {
        fork_managed_session_in(&self.base_dir, reference)
    }

    pub fn fork_redacted_continuation(
        &self,
        reference: ManagedSessionReference,
    ) -> Result<ResolvedManagedSessionReference> {
        fork_redacted_managed_session_in(&self.base_dir, reference)
    }

    pub fn save(&self, session: &ManagedSession) -> Result<PathBuf> {
        save_session_in(&self.base_dir, session)
    }

    /// Saves a session branched from another, with that one's to-do list.
    pub fn save_fork(&self, fork: &ManagedSession) -> Result<PathBuf> {
        save_fork_in(&self.base_dir, fork)
    }

    pub fn contains(&self, session_id: &str) -> Result<bool> {
        let session_id = validate_managed_session_id(session_id)?;
        Ok(find_session_path_in(&self.base_dir, session_id).is_some())
    }

    pub fn archive(&self, reference: ManagedSessionReference) -> Result<()> {
        self.archive_before(reference, None).map(|_| ())
    }

    pub(crate) fn archive_before(
        &self,
        reference: ManagedSessionReference,
        inactive_before: Option<DateTime<Utc>>,
    ) -> Result<bool> {
        let resolved = self.resolve(reference)?;
        let mut session = load_session_from_path(&resolved.path)?;
        if session.archived_at.is_some()
            || inactive_before.is_some_and(|cutoff| session.updated_at >= cutoff)
        {
            return Ok(false);
        }
        session.archived_at = Some(Utc::now());
        session.touch();
        self.save(&session)?;
        Ok(true)
    }

    pub fn unarchive(&self, reference: ManagedSessionReference) -> Result<()> {
        let resolved = match reference {
            ManagedSessionReference::Latest => newest_managed_session_in(&self.base_dir, true)?
                .ok_or_else(|| anyhow::anyhow!("No archived sessions are available"))?,
            reference => self.resolve(reference)?,
        };
        let mut session = load_session_from_path(&resolved.path)?;
        if session.archived_at.is_some() {
            session.archived_at = None;
            session.touch();
            self.save(&session)?;
        }
        Ok(())
    }

    pub fn delete(&self, reference: ManagedSessionReference) -> Result<()> {
        delete_managed_session_in(&self.base_dir, reference)
    }
}

impl ManagedSessionReference {
    /// Parse a user-facing session reference string.
    pub fn parse(input: impl AsRef<str>) -> Result<Self> {
        let input = input.as_ref().trim();
        if input.is_empty() {
            bail!("Managed session reference cannot be empty");
        }

        if matches!(input, "latest" | "@latest" | "last" | "@last" | "newest") {
            return Ok(Self::Latest);
        }

        let path = Path::new(input);
        if path.exists()
            || path.is_absolute()
            || input.contains(std::path::MAIN_SEPARATOR)
            || input.contains('/')
            || input.contains('\\')
            || path.extension().is_some()
        {
            return Ok(Self::Path(PathBuf::from(input)));
        }

        validate_managed_session_id(input)?;
        Ok(Self::SessionId(input.to_string()))
    }
}

impl ManagedSessionSummary {
    pub(crate) fn from_session(session: &ManagedSession, path: PathBuf) -> Self {
        Self {
            version: session.version,
            session_id: session.session_id.clone(),
            path,
            created_at: session.created_at,
            updated_at: session.updated_at,
            message_count: session.messages.len(),
            title: session.title.clone(),
            model: session.model.clone(),
            workspace_root: session.workspace_root.clone(),
            created_by: session.created_by.clone(),
            client: session.client.clone(),
            git_branch: session.git_branch.clone(),
            worktree_root: session.worktree_root.clone(),
            repository: session.repository.clone(),
            archived_at: session.archived_at,
            developer_turn_writer: session.developer_turn_writer.clone(),
            account_answer: session.account_copy.answer().cloned(),
            pinned: None,
            fork: session.fork.clone(),
            routing_authority: session
                .routing_authority
                .as_ref()
                .filter(|authority| authority.validated_provider().is_ok())
                .cloned(),
            auto_routing: session.auto_routing.clone(),
        }
    }
}

fn managed_session_dir_in(base_dir: &Path) -> PathBuf {
    base_dir.join(MANAGED_SESSION_DIR_NAME)
}

fn managed_session_root_dir() -> Result<PathBuf> {
    Ok(managed_session_dir_in(&CliConfig::config_dir()?))
}

fn ensure_managed_session_dir(base_dir: &Path) -> Result<PathBuf> {
    let dir = managed_session_dir_in(base_dir);
    fs::create_dir_all(&dir).with_context(|| {
        format!(
            "Failed to create managed session directory {}",
            dir.display()
        )
    })?;
    Ok(dir)
}

fn managed_session_path_in(base_dir: &Path, session_id: &str, extension: &str) -> PathBuf {
    managed_session_dir_in(base_dir).join(format!("{session_id}.{extension}"))
}

fn candidate_session_paths_in(base_dir: &Path, session_id: &str) -> [PathBuf; 2] {
    [
        managed_session_path_in(
            base_dir,
            session_id,
            super::session::MANAGED_SESSION_JSONL_EXTENSION,
        ),
        managed_session_path_in(base_dir, session_id, "json"),
    ]
}

fn find_session_path_in(base_dir: &Path, session_id: &str) -> Option<PathBuf> {
    if validate_managed_session_id(session_id).is_err() {
        return None;
    }
    candidate_session_paths_in(base_dir, session_id)
        .into_iter()
        .find(|path| path.exists())
}

/// Session listings print shortened ids, so an exact miss falls back to every
/// stored session whose id starts with the reference. The caller decides what a
/// non-unique match means.
fn session_paths_with_prefix_in(base_dir: &Path, prefix: &str) -> Vec<PathBuf> {
    if validate_managed_session_id(prefix).is_err() {
        return Vec::new();
    }
    let mut matches: Vec<PathBuf> = match std::fs::read_dir(managed_session_dir_in(base_dir)) {
        Ok(entries) => entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| {
                matches!(
                    path.extension().and_then(|extension| extension.to_str()),
                    Some("jsonl") | Some("json")
                )
            })
            .filter(|path| {
                path.file_stem()
                    .and_then(|stem| stem.to_str())
                    .is_some_and(|stem| stem.starts_with(prefix))
            })
            .collect(),
        Err(_) => Vec::new(),
    };
    matches.sort();
    matches
}

fn load_session_from_path(path: &Path) -> Result<ManagedSession> {
    ManagedSession::load_from_path(path)
}

fn summary_from_path(path: PathBuf) -> Result<ManagedSessionSummary> {
    let session = load_session_from_path(&path)?;
    Ok(ManagedSessionSummary::from_session(&session, path))
}

fn save_session_in(base_dir: &Path, session: &ManagedSession) -> Result<PathBuf> {
    validate_managed_session_id(&session.session_id)?;
    let dir = ensure_managed_session_dir(base_dir)?;
    let path = dir.join(format!(
        "{}.{}",
        session.session_id,
        super::session::MANAGED_SESSION_JSONL_EXTENSION
    ));
    session.save_to_path(&path)?;
    Ok(path)
}

fn save_fork_in(base_dir: &Path, fork: &ManagedSession) -> Result<PathBuf> {
    let path = save_session_in(base_dir, fork)?;
    if let Some(ancestry) = &fork.fork {
        crate::plan_mode::copy_todos(base_dir, &ancestry.source_session_id, &fork.session_id)?;
    }
    Ok(path)
}

fn reference_from_summary(summary: ManagedSessionSummary) -> ResolvedManagedSessionReference {
    ResolvedManagedSessionReference {
        reference: ManagedSessionReference::Path(summary.path.clone()),
        path: summary.path.clone(),
        summary,
    }
}

fn list_managed_sessions_in(base_dir: &Path) -> Result<Vec<ManagedSessionSummary>> {
    let dir = managed_session_dir_in(base_dir);
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut by_session_id: HashMap<String, ManagedSessionSummary> = HashMap::new();
    for entry in fs::read_dir(&dir)
        .with_context(|| format!("Failed to read managed session directory {}", dir.display()))?
    {
        let path = match entry {
            Ok(entry) => entry.path(),
            Err(error) => {
                eprintln!(
                    "warning: skipped unreadable managed-session directory entry in {}: {error}",
                    dir.display()
                );
                continue;
            }
        };
        let extension = path.extension().and_then(|extension| extension.to_str());
        if !matches!(extension, Some("jsonl") | Some("json")) {
            continue;
        }

        let summary = match summary_from_path(path.clone()) {
            Ok(summary) => summary,
            Err(error) => {
                eprintln!(
                    "warning: skipped invalid managed session {}: {error:#}",
                    path.display()
                );
                continue;
            }
        };
        match by_session_id.get(&summary.session_id) {
            Some(existing)
                if existing.updated_at > summary.updated_at
                    || (existing.updated_at == summary.updated_at
                        && existing.path.extension().and_then(|ext| ext.to_str())
                            == Some("jsonl")
                        && summary.path.extension().and_then(|ext| ext.to_str())
                            == Some("json")) => {}
            _ => {
                by_session_id.insert(summary.session_id.clone(), summary);
            }
        }
    }

    let mut sessions: Vec<_> = by_session_id.into_values().collect();
    sessions.sort_by(|left, right| {
        right
            .updated_at
            .cmp(&left.updated_at)
            .then_with(|| right.created_at.cmp(&left.created_at))
            .then_with(|| left.session_id.cmp(&right.session_id))
    });
    Ok(sessions)
}

fn newest_managed_session_in(
    base_dir: &Path,
    archived: bool,
) -> Result<Option<ResolvedManagedSessionReference>> {
    Ok(list_managed_sessions_in(base_dir)?
        .into_iter()
        .find(|summary| summary.archived_at.is_some() == archived)
        .map(reference_from_summary))
}

pub(crate) fn latest_managed_session_in(
    base_dir: &Path,
) -> Result<Option<ResolvedManagedSessionReference>> {
    newest_managed_session_in(base_dir, false)
}

pub(crate) fn latest_project_session_in(
    base_dir: &Path,
    project_dir: &Path,
) -> Result<Option<ResolvedManagedSessionReference>> {
    let project = crate::project_scope::resolve_project_scope(project_dir);
    Ok(list_managed_sessions_in(base_dir)?
        .into_iter()
        .filter(|summary| summary.archived_at.is_none())
        .find(|summary| {
            summary
                .workspace_root
                .as_deref()
                .is_some_and(|root| crate::project_scope::resolve_project_scope(root) == project)
        })
        .map(reference_from_summary))
}

fn resolve_managed_session_reference_in(
    base_dir: &Path,
    reference: ManagedSessionReference,
) -> Result<ResolvedManagedSessionReference> {
    match reference {
        ManagedSessionReference::Latest => latest_managed_session_in(base_dir)?
            .ok_or_else(|| anyhow::anyhow!("No managed sessions are available")),
        ManagedSessionReference::SessionId(session_id) => {
            validate_managed_session_id(&session_id)?;
            let path = match find_session_path_in(base_dir, &session_id) {
                Some(path) => path,
                None => {
                    let mut matches = session_paths_with_prefix_in(base_dir, &session_id);
                    match matches.len() {
                        1 => matches.remove(0),
                        0 => bail!(
                            "Managed session '{}' was not found in {}",
                            session_id,
                            managed_session_dir_in(base_dir).display()
                        ),
                        _ => bail!(
                            "Managed session id '{}' is ambiguous, it matches {} sessions; pass more of the id",
                            session_id,
                            matches.len()
                        ),
                    }
                }
            };
            let summary = summary_from_path(path.clone())?;
            Ok(ResolvedManagedSessionReference {
                reference: ManagedSessionReference::SessionId(session_id),
                path,
                summary,
            })
        }
        ManagedSessionReference::Path(path) => {
            if !path.exists() {
                bail!("Managed session file {} does not exist", path.display());
            }
            let summary = summary_from_path(path.clone())?;
            Ok(ResolvedManagedSessionReference {
                reference: ManagedSessionReference::Path(path.clone()),
                path,
                summary,
            })
        }
    }
}

fn create_managed_session_in(
    base_dir: &Path,
    messages: Vec<Message>,
) -> Result<ResolvedManagedSessionReference> {
    let now = Utc::now();
    let session = ManagedSession::with_messages(Uuid::new_v4().to_string(), now, messages);
    let path = save_session_in(base_dir, &session)?;
    Ok(reference_from_summary(ManagedSessionSummary::from_session(
        &session, path,
    )))
}

fn load_managed_session_in(
    base_dir: &Path,
    reference: ManagedSessionReference,
) -> Result<ManagedSession> {
    let resolved = resolve_managed_session_reference_in(base_dir, reference)?;
    load_session_from_path(&resolved.path)
}

fn fork_managed_session_in(
    base_dir: &Path,
    reference: ManagedSessionReference,
) -> Result<ResolvedManagedSessionReference> {
    let resolved = resolve_managed_session_reference_in(base_dir, reference)?;
    let source_session = load_session_from_path(&resolved.path)?;
    let forked_at = Utc::now();
    let forked = ManagedSession::forked_from(
        &source_session,
        Uuid::new_v4().to_string(),
        forked_at,
        Some(resolved.path.clone()),
    );
    let path = save_fork_in(base_dir, &forked)?;
    Ok(reference_from_summary(ManagedSessionSummary::from_session(
        &forked, path,
    )))
}

fn fork_redacted_managed_session_in(
    base_dir: &Path,
    reference: ManagedSessionReference,
) -> Result<ResolvedManagedSessionReference> {
    let resolved = resolve_managed_session_reference_in(base_dir, reference)?;
    let source_session = load_session_from_path(&resolved.path)?;
    let forked_at = Utc::now();
    let forked = ManagedSession::redacted_continuation_from(
        &source_session,
        Uuid::new_v4().to_string(),
        forked_at,
        Some(resolved.path.clone()),
    );
    let path = save_session_in(base_dir, &forked)?;
    Ok(reference_from_summary(ManagedSessionSummary::from_session(
        &forked, path,
    )))
}

pub fn checkpoint_dir(session_path: &Path) -> PathBuf {
    let mut name = session_path
        .file_name()
        .map(|name| name.to_os_string())
        .unwrap_or_default();
    name.push(".");
    name.push(CHECKPOINT_DIR_EXTENSION);
    session_path.with_file_name(name)
}

/// The copies kept beside `session_path` when two writers collided on it,
/// oldest name first. Each holds turns the session file does not, and each
/// opens with `agi --resume <path>`.
pub fn kept_copies_of(session_path: &Path) -> Vec<PathBuf> {
    let (Some(dir), Some(file_name)) = (
        session_path.parent(),
        session_path.file_name().and_then(|name| name.to_str()),
    ) else {
        return Vec::new();
    };
    let prefix = format!("{file_name}{SESSION_KEPT_COPY_MARKER}");
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut copies: Vec<PathBuf> = entries
        .flatten()
        .filter(|entry| {
            entry
                .file_name()
                .to_str()
                .is_some_and(|name| name.starts_with(&prefix))
        })
        .map(|entry| entry.path())
        .collect();
    copies.sort();
    copies
}

/// Delete a session file together with what is kept beside it: its writer
/// lease and any copy set aside when two writers collided on it.
fn delete_managed_session_in(base_dir: &Path, reference: ManagedSessionReference) -> Result<()> {
    let resolved = resolve_managed_session_reference_in(base_dir, reference)?;
    fs::remove_file(&resolved.path).with_context(|| {
        format!(
            "Failed to delete managed session {}",
            resolved.path.display()
        )
    })?;
    let checkpoints = checkpoint_dir(&resolved.path);
    if checkpoints.exists() {
        fs::remove_dir_all(&checkpoints)
            .with_context(|| format!("Failed to delete {}", checkpoints.display()))?;
    }
    crate::plan_mode::forget_session(base_dir, &resolved.summary.session_id)?;
    let Some(file_name) = resolved.path.file_name().and_then(|name| name.to_str()) else {
        return Ok(());
    };
    let lease = format!(
        "{file_name}.{}",
        super::writer_lease::WRITER_LEASE_EXTENSION
    );
    let arbiter = format!(
        "{file_name}.{}",
        super::writer_lease::WRITER_LEASE_ARBITER_EXTENSION
    );
    let conflict_prefix = format!("{file_name}{SESSION_KEPT_COPY_MARKER}");
    let Some(dir) = resolved.path.parent() else {
        return Ok(());
    };
    for entry in fs::read_dir(dir)
        .with_context(|| format!("Failed to read managed session directory {}", dir.display()))?
        .flatten()
    {
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name == lease || name == arbiter || name.starts_with(&conflict_prefix) {
            fs::remove_file(entry.path())
                .with_context(|| format!("Failed to delete {}", entry.path().display()))?;
        }
    }
    Ok(())
}

/// Return the managed session store directory.
pub fn managed_session_dir() -> Result<PathBuf> {
    managed_session_root_dir()
}

/// Create a new managed session under the CLI config directory (UUID session id).
pub fn create_managed_session(messages: Vec<Message>) -> Result<ResolvedManagedSessionReference> {
    ManagedSessionStore::user_config()?.create(messages)
}

/// Return true if a managed session with the given id already exists on disk
/// under the CLI config directory. Used to guard destructive overwrite paths
/// (e.g. `agi session fork --as <name>`) before writing.
pub fn managed_session_exists(session_id: impl AsRef<str>) -> Result<bool> {
    let base_dir = CliConfig::config_dir()?;
    let session_id = validate_managed_session_id(session_id.as_ref())?;
    Ok(find_session_path_in(&base_dir, session_id).is_some())
}

/// The managed sessions a listing offers, archived ones left out.
pub fn list_active_managed_sessions() -> Result<Vec<ManagedSessionSummary>> {
    ManagedSessionStore::user_config()?.list_active_for_resume()
}

/// Return the newest managed session that is not archived, if one exists.
pub fn latest_managed_session() -> Result<Option<ResolvedManagedSessionReference>> {
    latest_managed_session_in(&CliConfig::config_dir()?)
}

/// The newest session that is not archived and was started in the same
/// project as `project_dir`.
pub fn latest_project_session(
    project_dir: &Path,
) -> Result<Option<ResolvedManagedSessionReference>> {
    latest_project_session_in(&CliConfig::config_dir()?, project_dir)
}

/// Resolve a session reference string into a specific session file.
pub fn resolve_managed_session_reference(
    reference: impl AsRef<str>,
) -> Result<ResolvedManagedSessionReference> {
    let reference = ManagedSessionReference::parse(reference)?;
    ManagedSessionStore::user_config()?.resolve(reference)
}

/// Load a managed session from a session id, path, or the `latest` alias.
pub fn load_managed_session(reference: impl AsRef<str>) -> Result<ManagedSession> {
    let reference = ManagedSessionReference::parse(reference)?;
    ManagedSessionStore::user_config()?.load(reference)
}

/// Fork a managed session and persist the copy as a new managed session.
pub fn fork_managed_session(reference: impl AsRef<str>) -> Result<ResolvedManagedSessionReference> {
    let reference = ManagedSessionReference::parse(reference)?;
    ManagedSessionStore::user_config()?.fork(reference)
}

/// Delete a managed session by id, path, or the `latest` alias.
pub fn delete_managed_session(reference: impl AsRef<str>) -> Result<()> {
    let reference = ManagedSessionReference::parse(reference)?;
    ManagedSessionStore::user_config()?.delete(reference)
}

/// Archive a managed session by id, path, or the `latest` alias. Idempotent.
pub fn archive_managed_session(reference: impl AsRef<str>) -> Result<()> {
    let reference = ManagedSessionReference::parse(reference)?;
    ManagedSessionStore::user_config()?.archive(reference)
}

/// Unarchive a managed session by id, path, or the `latest` alias, which here
/// names the newest archived session. Idempotent.
pub fn unarchive_managed_session(reference: impl AsRef<str>) -> Result<()> {
    let reference = ManagedSessionReference::parse(reference)?;
    ManagedSessionStore::user_config()?.unarchive(reference)
}

#[cfg(test)]
mod tests {
    use super::fork_managed_session_in;
    use super::latest_managed_session_in;
    use super::list_managed_sessions_in;
    use super::load_managed_session_in;
    use super::managed_session_dir_in;
    use super::resolve_managed_session_reference_in;
    use super::save_session_in;
    use super::ManagedSession;
    use super::ManagedSessionReference;
    use crate::models::Message;
    use chrono::{TimeZone, Utc};
    use tempfile::tempdir;

    fn message(text: &str) -> Message {
        Message::text("user", text)
    }

    fn seed_session(base: &std::path::Path, id: &str) {
        let session = ManagedSession::with_messages(
            id.to_string(),
            Utc.with_ymd_and_hms(2026, 9, 13, 8, 0, 0).unwrap(),
            vec![message("hi")],
        );
        save_session_in(base, &session).unwrap();
    }

    #[test]
    fn continuing_picks_the_newest_live_session_of_this_project_only() {
        let store = tempdir().unwrap();
        let project = tempdir().unwrap();
        let elsewhere = tempdir().unwrap();
        let seed = |id: &str, root: &std::path::Path, minute: u32, archived: bool| {
            let at = Utc.with_ymd_and_hms(2026, 9, 13, 8, minute, 0).unwrap();
            let mut session =
                ManagedSession::with_messages(id.to_string(), at, vec![message("hi")]);
            session.workspace_root = Some(root.to_path_buf());
            if archived {
                session.archived_at = Some(at);
            }
            save_session_in(store.path(), &session).unwrap();
        };
        seed("this-project-older", project.path(), 1, false);
        seed("this-project-newer", project.path(), 2, false);
        seed("this-project-archived", project.path(), 3, true);
        seed("other-project-newest", elsewhere.path(), 4, false);

        let latest = super::latest_project_session_in(store.path(), project.path())
            .unwrap()
            .expect("a session of this project");
        assert_eq!(latest.summary.session_id, "this-project-newer");

        let unrelated = tempdir().unwrap();
        assert!(
            super::latest_project_session_in(store.path(), unrelated.path())
                .unwrap()
                .is_none(),
            "a project with no sessions continues nothing from another project"
        );
    }

    #[test]
    fn the_short_id_a_listing_prints_resolves_to_its_session() {
        let temp_dir = tempdir().unwrap();
        seed_session(temp_dir.path(), "a83b2058-c508-446a-bbd8-a192fd7463c5");
        let resolved = resolve_managed_session_reference_in(
            temp_dir.path(),
            ManagedSessionReference::SessionId("a83b2058".to_string()),
        )
        .expect("a printed short id must resolve");
        assert!(resolved
            .path
            .to_string_lossy()
            .contains("a83b2058-c508-446a-bbd8-a192fd7463c5"));
    }

    #[test]
    fn an_ambiguous_short_id_says_so_instead_of_picking_one() {
        let temp_dir = tempdir().unwrap();
        seed_session(temp_dir.path(), "abcd-one");
        seed_session(temp_dir.path(), "abcd-two");
        let error = resolve_managed_session_reference_in(
            temp_dir.path(),
            ManagedSessionReference::SessionId("abcd".to_string()),
        )
        .expect_err("an ambiguous prefix must not resolve");
        assert!(error.to_string().contains("ambiguous"), "{error}");
    }

    #[test]
    fn an_exact_id_is_preferred_over_a_longer_session_sharing_its_prefix() {
        let temp_dir = tempdir().unwrap();
        seed_session(temp_dir.path(), "abcd");
        seed_session(temp_dir.path(), "abcdef");
        let resolved = resolve_managed_session_reference_in(
            temp_dir.path(),
            ManagedSessionReference::SessionId("abcd".to_string()),
        )
        .expect("an exact id must resolve");
        assert!(resolved.path.to_string_lossy().contains("abcd."));
    }

    #[test]
    fn parse_reference_handles_latest_paths_and_ids() {
        assert_eq!(
            ManagedSessionReference::parse("latest").unwrap(),
            ManagedSessionReference::Latest
        );
        assert_eq!(
            ManagedSessionReference::parse("@latest").unwrap(),
            ManagedSessionReference::Latest
        );
        assert_eq!(
            ManagedSessionReference::parse("@last").unwrap(),
            ManagedSessionReference::Latest
        );
        assert_eq!(
            ManagedSessionReference::parse("newest").unwrap(),
            ManagedSessionReference::Latest
        );
        assert_eq!(
            ManagedSessionReference::parse("session-123").unwrap(),
            ManagedSessionReference::SessionId("session-123".to_string())
        );
        assert!(matches!(
            ManagedSessionReference::parse("sessions/session-123.jsonl").unwrap(),
            ManagedSessionReference::Path(_)
        ));
    }

    #[test]
    fn create_list_latest_load_and_fork_sessions_in_temp_dir() {
        let temp_dir = tempdir().unwrap();
        let base = temp_dir.path();
        let store_dir = managed_session_dir_in(base);

        let first = super::ManagedSession {
            version: super::super::session::MANAGED_SESSION_VERSION,
            session_id: "session-a".to_string(),
            created_at: Utc.with_ymd_and_hms(2025, 1, 1, 10, 0, 0).unwrap(),
            updated_at: Utc.with_ymd_and_hms(2025, 1, 1, 10, 30, 0).unwrap(),
            messages: vec![message("first")],
            fork: None,
            title: None,
            model: None,
            workspace_root: None,
            created_by: None,
            client: None,
            git_branch: None,
            worktree_root: None,
            repository: None,
            approvals: Vec::new(),
            child_transcripts: Vec::new(),
            file_changes: Vec::new(),
            validations: Vec::new(),
            objective: None,
            architecture: None,
            archived_at: None,
            developer_turn_writer: None,
            permission_mode: None,
            plan_mode: None,
            plan_approved: None,
            current_plan: None,
            fast_mode: None,
            output_style: None,
            fallback_model_ids: None,
            auto_routing: None,
            routing_authority: None,
            code: None,
            transcript: None,
            hosted_message_ids: Vec::new(),
            account_copy: Default::default(),
            memory_nonce: None,
            no_step_refused: true,
            persistence: Default::default(),
        };
        let first_path = super::save_session_in(base, &first).unwrap();
        assert!(first_path.starts_with(&store_dir));

        let second = super::ManagedSession {
            version: super::super::session::MANAGED_SESSION_VERSION,
            session_id: "session-b".to_string(),
            created_at: Utc.with_ymd_and_hms(2025, 1, 2, 10, 0, 0).unwrap(),
            updated_at: Utc.with_ymd_and_hms(2025, 1, 2, 11, 0, 0).unwrap(),
            messages: vec![message("second"), message("third")],
            fork: None,
            title: Some("Second session".to_string()),
            model: Some("registry/model-key".to_string()),
            workspace_root: Some(base.to_path_buf()),
            created_by: Some("vscode".to_string()),
            client: None,
            git_branch: None,
            worktree_root: None,
            repository: None,
            approvals: Vec::new(),
            child_transcripts: Vec::new(),
            file_changes: Vec::new(),
            validations: Vec::new(),
            objective: None,
            architecture: None,
            archived_at: None,
            developer_turn_writer: None,
            permission_mode: None,
            plan_mode: None,
            plan_approved: None,
            current_plan: None,
            fast_mode: None,
            output_style: None,
            fallback_model_ids: None,
            auto_routing: None,
            routing_authority: None,
            code: None,
            transcript: None,
            hosted_message_ids: Vec::new(),
            account_copy: Default::default(),
            memory_nonce: None,
            no_step_refused: true,
            persistence: Default::default(),
        };
        let second_path = super::save_session_in(base, &second).unwrap();
        assert!(second_path.starts_with(&store_dir));

        let sessions = list_managed_sessions_in(base).unwrap();
        assert_eq!(sessions.len(), 2);
        assert_eq!(sessions[0].session_id, "session-b");
        assert_eq!(sessions[0].title.as_deref(), Some("Second session"));
        assert_eq!(sessions[0].model.as_deref(), Some("registry/model-key"));
        assert_eq!(sessions[0].workspace_root.as_deref(), Some(base));
        assert_eq!(sessions[0].created_by.as_deref(), Some("vscode"));
        assert_eq!(sessions[1].session_id, "session-a");

        let latest = latest_managed_session_in(base).unwrap().unwrap();
        assert_eq!(latest.summary.session_id, "session-b");

        let resolved = resolve_managed_session_reference_in(
            base,
            ManagedSessionReference::SessionId("session-a".to_string()),
        )
        .unwrap();
        assert_eq!(resolved.summary.session_id, "session-a");
        assert_eq!(resolved.path, first_path);

        let loaded = load_managed_session_in(
            base,
            ManagedSessionReference::SessionId("session-b".to_string()),
        )
        .unwrap();
        assert_eq!(
            serde_json::to_value(&loaded).unwrap(),
            serde_json::to_value(&second).unwrap()
        );

        let todos = |id: &str| base.join("plans").join(format!("{id}.todos.json"));
        std::fs::create_dir_all(base.join("plans")).unwrap();
        std::fs::write(todos("session-b"), "five to-dos").unwrap();
        let forked = fork_managed_session_in(
            base,
            ManagedSessionReference::SessionId("session-b".to_string()),
        )
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(todos(&forked.summary.session_id)).unwrap(),
            "five to-dos"
        );
        let redacted = super::fork_redacted_managed_session_in(
            base,
            ManagedSessionReference::SessionId("session-b".to_string()),
        )
        .unwrap();
        assert!(!todos(&redacted.summary.session_id).exists());
        let forked_loaded = load_managed_session_in(base, forked.reference.clone()).unwrap();
        assert_eq!(forked_loaded.messages.len(), 2);
        assert_eq!(
            forked_loaded
                .fork
                .as_ref()
                .map(|fork| fork.source_session_id.as_str()),
            Some("session-b")
        );
        assert!(!forked.summary.session_id.is_empty());
    }

    #[test]
    fn invalid_neighbors_do_not_hide_valid_session_history() {
        let temp_dir = tempdir().unwrap();
        let base = temp_dir.path();
        let mut valid = ManagedSession::new("valid-neighbor", Utc::now());
        valid.title = Some("Visible history".to_string());
        save_session_in(base, &valid).expect("save valid neighbor");

        let session_dir = managed_session_dir_in(base);
        std::fs::write(session_dir.join("corrupt.jsonl"), "not-json\n")
            .expect("write corrupt neighbor");

        for (filename, field, value) in [
            (
                "bad-title.json",
                "title",
                serde_json::Value::String(
                    "t".repeat(super::super::session::MANAGED_SESSION_TITLE_MAX_UTF16 + 1),
                ),
            ),
            (
                "bad-model.json",
                "model",
                serde_json::Value::String("model\u{0085}injection".to_string()),
            ),
            (
                "bad-id.json",
                "session_id",
                serde_json::Value::String("../../escape".to_string()),
            ),
            (
                "bad-cwd.json",
                "workspace_root",
                serde_json::Value::String(format!(
                    "/{}",
                    "w".repeat(super::super::session::MANAGED_SESSION_CWD_MAX_UTF16 + 1)
                )),
            ),
        ] {
            let mut tampered = serde_json::to_value(ManagedSession::new(
                filename.trim_end_matches(".json"),
                Utc::now(),
            ))
            .expect("serialize session");
            tampered[field] = value;
            std::fs::write(
                session_dir.join(filename),
                serde_json::to_vec(&tampered).expect("serialize tampered neighbor"),
            )
            .expect("write tampered neighbor");
        }

        let listed = list_managed_sessions_in(base).expect("list must isolate bad entries");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].session_id, "valid-neighbor");
        assert_eq!(listed[0].title.as_deref(), Some("Visible history"));
    }

    #[test]
    fn archive_and_unarchive_round_trip_via_store() {
        let temp_dir = tempdir().unwrap();
        let store = super::ManagedSessionStore::new(temp_dir.path().to_path_buf());
        let session = ManagedSession::new("archive-me", Utc::now());
        store.save(&session).expect("save session");

        let reference = || ManagedSessionReference::SessionId("archive-me".to_string());

        // Freshly saved sessions are not archived.
        let listed = store.list().expect("list");
        assert_eq!(listed.len(), 1);
        assert!(listed[0].archived_at.is_none());

        store.archive(reference()).expect("archive");
        let after_archive = store.resolve(reference()).expect("resolve after archive");
        assert!(
            after_archive.summary.archived_at.is_some(),
            "archive must stamp archived_at"
        );

        let first_stamp = after_archive.summary.archived_at;
        store.archive(reference()).expect("archive again");
        let re_resolved = store.resolve(reference()).expect("resolve");
        assert_eq!(re_resolved.summary.archived_at, first_stamp);

        store.unarchive(reference()).expect("unarchive");
        let after_unarchive = store.resolve(reference()).expect("resolve after unarchive");
        assert!(
            after_unarchive.summary.archived_at.is_none(),
            "unarchive must clear archived_at"
        );
    }

    #[test]
    fn resume_list_prefers_pins_without_changing_latest_or_archive_membership() {
        let temp_dir = tempdir().unwrap();
        let store = super::ManagedSessionStore::new(temp_dir.path().to_path_buf());
        let now = Utc::now();
        let older = ManagedSession::new("older-pinned", now - chrono::Duration::days(2));
        let newer = ManagedSession::new("newer-unpinned", now);
        store.save(&older).unwrap();
        store.save(&newer).unwrap();
        let reference = ManagedSessionReference::SessionId(older.session_id.clone());
        let resolved = store.resolve(reference.clone()).unwrap();
        store.set_pinned(&resolved, true).unwrap();

        let sessions = store.list_active_for_resume().unwrap();
        assert_eq!(sessions[0].session_id, older.session_id);
        assert_eq!(sessions[0].pinned, Some(true));
        assert_eq!(sessions[0].updated_at, older.updated_at);
        assert_eq!(
            store
                .resolve(ManagedSessionReference::Latest)
                .unwrap()
                .summary
                .session_id,
            newer.session_id
        );

        store.archive(reference.clone()).unwrap();
        assert_eq!(store.list_active_for_resume().unwrap().len(), 1);
        store.unarchive(reference.clone()).unwrap();
        assert_eq!(
            store.list_active_for_resume().unwrap()[0].pinned,
            Some(true)
        );
        let resolved = store.resolve(reference).unwrap();
        store.set_pinned(&resolved, false).unwrap();
        assert!(store
            .list_active_for_resume()
            .unwrap()
            .iter()
            .all(|row| row.pinned.is_none()));
    }

    #[test]
    fn the_copies_kept_beside_a_session_are_its_own_and_no_neighbour_s() {
        let temp_dir = tempdir().unwrap();
        seed_session(temp_dir.path(), "shared-1a2b");
        seed_session(temp_dir.path(), "shared-1a2b-other");
        let dir = managed_session_dir_in(temp_dir.path());
        let own = dir.join("shared-1a2b.jsonl.conflict-abc123");
        std::fs::write(&own, "kept").unwrap();
        std::fs::write(dir.join("shared-1a2b-other.jsonl.conflict-def456"), "kept").unwrap();

        assert_eq!(
            super::kept_copies_of(&dir.join("shared-1a2b.jsonl")),
            vec![own]
        );
        assert!(super::kept_copies_of(&dir.join("missing.jsonl")).is_empty());
    }

    #[test]
    fn deleting_a_session_removes_its_lease_and_collision_copies_but_no_neighbour() {
        let temp_dir = tempdir().unwrap();
        let store = super::ManagedSessionStore::new(temp_dir.path().to_path_buf());
        seed_session(temp_dir.path(), "doomed-4f1c");
        seed_session(temp_dir.path(), "neighbour");
        let dir = managed_session_dir_in(temp_dir.path());
        let session_path = dir.join("doomed-4f1c.jsonl");
        let writer = super::super::writer_lease::WriterIdentity {
            id: "writer".to_string(),
            label: "writer".to_string(),
        };
        super::super::writer_lease::claim(&session_path, &writer).expect("lease");
        std::fs::write(
            dir.join("doomed-4f1c.jsonl.conflict-20260917T000000.000"),
            "kept",
        )
        .unwrap();
        let plans = temp_dir.path().join("plans");
        std::fs::create_dir_all(&plans).unwrap();
        for name in [
            "doomed-4f1c.md",
            "doomed-4f1c.todos.json",
            "neighbour.todos.json",
        ] {
            std::fs::write(plans.join(name), "{}").unwrap();
        }

        assert!(
            resolve_managed_session_reference_in(
                temp_dir.path(),
                ManagedSessionReference::SessionId("doomed".to_string()),
            )
            .is_ok(),
            "a lease or collision copy beside a session must not make its short id ambiguous"
        );

        store
            .delete(ManagedSessionReference::SessionId(
                "doomed-4f1c".to_string(),
            ))
            .expect("delete");

        let remaining: Vec<String> = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name != super::super::session::SESSION_SAVE_LOCK_FILE)
            .collect();
        assert_eq!(remaining, vec!["neighbour.jsonl".to_string()]);
        let plans: Vec<String> = std::fs::read_dir(&plans)
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(plans, vec!["neighbour.todos.json".to_string()]);
        assert!(
            dir.join(super::super::session::SESSION_SAVE_LOCK_FILE)
                .exists(),
            "the directory-wide save lock is shared by every session and must outlive any one of them"
        );
    }

    #[test]
    fn session_id_traversal_is_rejected_before_path_resolution_or_save() {
        let temp_dir = tempdir().unwrap();
        let base = temp_dir.path().join("config");
        std::fs::create_dir_all(&base).expect("create config root");
        let traversal = "../../outside";
        let session = ManagedSession::new(traversal, Utc::now());

        assert!(save_session_in(&base, &session).is_err());
        assert!(resolve_managed_session_reference_in(
            &base,
            ManagedSessionReference::SessionId(traversal.to_string()),
        )
        .is_err());
        assert!(!temp_dir.path().join("outside.jsonl").exists());
    }
}
