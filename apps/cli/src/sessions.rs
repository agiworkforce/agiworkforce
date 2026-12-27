//! Managed-session-backed conversation storage compatibility layer.
//!
//! The CLI now persists live sessions as JSON/JSONL files under
//! `~/.agiworkforce/managed_sessions/`, following the same session-first
//! architecture used by the reference runtimes in `~/Desktop/src` and
//! `~/Desktop/claw-code`.
//!
//! This module preserves the older `sessions::*` surface so existing CLI
//! commands keep compiling, but it no longer depends on SQLite.
//!
//! # What reaches the account
//!
//! A session that runs on AGI Cloud is also kept in its person's account, one
//! row for each turn the chat shows (`crate::cloud`). A Local or BYOK session
//! never is. The file here stays the session's own record: the account's copy
//! only ever adds turns to it ([`adopt_hosted_conversation`]).
//!
//! Projects are apart from that: `ProjectSourceSurface::Cli` is a developer
//! session surface, not a synced app surface, which a unit test below holds to.
//! See `crates/agiworkforce-protocol/src/projects.rs`.

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Utc};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use uuid::Uuid;

use crate::models::{ContentBlock, Message, MessageContent};
use crate::runtime::account_copy::{fingerprint, said, shared};
use crate::runtime::session::{
    validate_managed_session_id, validate_summary_text, ManagedSession,
    MANAGED_SESSION_CWD_MAX_UTF16, MANAGED_SESSION_JSONL_EXTENSION,
    MANAGED_SESSION_MODEL_MAX_UTF16, MANAGED_SESSION_TITLE_MAX_UTF16, SESSION_KEPT_COPY_MARKER,
};
use crate::runtime::session_control::{ManagedSessionReference, MANAGED_SESSION_DIR_NAME};

const SESSION_METADATA_DIR_NAME: &str = "managed_session_metadata";
const SESSION_METADATA_MAX_BYTES: u64 = 64 * 1024;

static GITHUB_PR_URL_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:https?://)?(?:www\.)?github\.com/(?P<owner>[a-z0-9_.-]+)/(?P<repo>[a-z0-9_.-]+)/pull/(?P<number>[1-9][0-9]*)",
    )
    .expect("GitHub pull-request URL regex is valid")
});

static GITHUB_PR_SHORTHAND_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?P<owner>[a-z0-9_.-]+)/(?P<repo>[a-z0-9_.-]+)#(?P<number>[1-9][0-9]*)")
        .expect("GitHub pull-request shorthand regex is valid")
});

// ---------------------------------------------------------------------------
// Atomic write helpers (P1-7: concurrent CLI session safety)
// ---------------------------------------------------------------------------

fn atomic_write(target: &Path, contents: &[u8]) -> Result<()> {
    let dir = target
        .parent()
        .ok_or_else(|| anyhow::anyhow!("target path has no parent: {}", target.display()))?;
    let tmp = tempfile::NamedTempFile::new_in(dir)
        .with_context(|| format!("Failed to create tempfile in {}", dir.display()))?;
    fs::write(tmp.path(), contents)
        .with_context(|| format!("Failed to write tempfile {}", tmp.path().display()))?;
    tmp.persist(target)
        .map_err(|e| anyhow::anyhow!("Failed to rename tempfile to {}: {}", target.display(), e))?;
    Ok(())
}

fn lock_session_directory(dir: &Path) -> Result<fs::File> {
    fs::create_dir_all(dir)?;
    let path = dir.join(".write.lock");
    let file = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(&path)
        .with_context(|| format!("Failed to open session lock {}", path.display()))?;
    file.lock()
        .with_context(|| format!("Failed to lock session directory {}", dir.display()))?;
    Ok(file)
}

#[derive(Debug, Clone)]
pub struct Connection {
    base_dir: PathBuf,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct SessionMetadata {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    #[serde(default)]
    custom_title: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cwd: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    git_branch: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    imported_from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pinned: Option<bool>,
}

pub(crate) fn session_is_pinned(base_dir: &Path, session_id: &str) -> Result<bool> {
    Ok(read_metadata(base_dir, session_id)?.and_then(|metadata| metadata.pinned) == Some(true))
}

pub(crate) fn set_session_pinned(base_dir: &Path, session_id: &str, pinned: bool) -> Result<()> {
    validate_managed_session_id(session_id)?;
    let _guard = lock_session_directory(&metadata_dir(base_dir))?;
    let mut metadata = read_metadata(base_dir, session_id)?.unwrap_or_default();
    if metadata.pinned.unwrap_or_default() != pinned {
        metadata.pinned = pinned.then_some(true);
        write_locked_metadata(base_dir, session_id, &metadata)?;
    }
    Ok(())
}

pub fn imported_from(conn: &Connection, session_id: &str) -> Option<String> {
    read_metadata(&conn.base_dir, session_id)
        .ok()
        .flatten()
        .and_then(|metadata| metadata.imported_from)
}

fn validate_metadata(metadata: &SessionMetadata) -> Result<()> {
    if let Some(title) = metadata.title.as_deref() {
        validate_summary_text(title, "metadata title", MANAGED_SESSION_TITLE_MAX_UTF16)?;
    }
    if let Some(model) = metadata.model.as_deref() {
        validate_summary_text(model, "metadata model", MANAGED_SESSION_MODEL_MAX_UTF16)?;
    }
    if let Some(cwd) = metadata.cwd.as_deref() {
        validate_summary_text(cwd, "metadata cwd", MANAGED_SESSION_CWD_MAX_UTF16)?;
    }
    if let Some(git_branch) = metadata.git_branch.as_deref() {
        validate_summary_text(
            git_branch,
            "metadata git_branch",
            MANAGED_SESSION_TITLE_MAX_UTF16,
        )?;
    }
    Ok(())
}

/// Lightweight view of a session returned by list/search queries.
#[derive(Debug, Clone)]
pub struct SessionSummary {
    pub id: String,
    pub title: String,
    pub model: String,
    pub cwd: String,
    pub git_branch: String,
    #[allow(dead_code)]
    pub created_at: i64,
    pub updated_at: i64,
    pub total_tokens: i64,
    pub message_count: i64,
    pub archived: bool,
    pub pinned: bool,
}

impl SessionSummary {
    /// The title a listing shows. An archived session is marked, so a search
    /// result is not mistaken for one the session list still offers.
    pub fn display_title(&self) -> String {
        let title = if self.title.is_empty() {
            "(untitled)"
        } else {
            &self.title
        };
        if self.archived {
            format!("{title} (archived)")
        } else {
            format!("{}{title}", crate::output::session_pin_label(self.pinned))
        }
    }
}

/// High-level session store statistics.
#[derive(Debug, Clone)]
pub struct DbStats {
    pub session_count: i64,
    pub message_count: i64,
    pub tool_call_count: i64,
    pub total_tokens: i64,
}

pub(crate) fn open_db_in(base_dir: impl AsRef<Path>) -> Result<Connection> {
    let base_dir = base_dir.as_ref().to_path_buf();
    fs::create_dir_all(base_dir.join(MANAGED_SESSION_DIR_NAME)).with_context(|| {
        format!(
            "Failed to create managed session directory {}",
            base_dir.join(MANAGED_SESSION_DIR_NAME).display()
        )
    })?;
    fs::create_dir_all(base_dir.join(SESSION_METADATA_DIR_NAME)).with_context(|| {
        format!(
            "Failed to create managed session metadata directory {}",
            base_dir.join(SESSION_METADATA_DIR_NAME).display()
        )
    })?;
    Ok(Connection { base_dir })
}

/// Open the managed session store rooted in the CLI config directory.
pub fn open_db() -> Result<Connection> {
    let base_dir =
        crate::config::CliConfig::config_dir().context("Failed to locate config directory")?;
    open_db_in(base_dir)
}

fn metadata_dir(base_dir: &Path) -> PathBuf {
    base_dir.join(SESSION_METADATA_DIR_NAME)
}

fn metadata_path(base_dir: &Path, session_id: &str) -> PathBuf {
    metadata_dir(base_dir).join(format!("{session_id}.json"))
}

fn managed_sessions_dir(base_dir: &Path) -> PathBuf {
    base_dir.join(MANAGED_SESSION_DIR_NAME)
}

fn session_file_candidates(base_dir: &Path, session_id: &str) -> [PathBuf; 2] {
    [
        managed_sessions_dir(base_dir)
            .join(format!("{session_id}.{}", MANAGED_SESSION_JSONL_EXTENSION)),
        managed_sessions_dir(base_dir).join(format!("{session_id}.json")),
    ]
}

fn find_session_path(base_dir: &Path, session_id: &str) -> Option<PathBuf> {
    if validate_managed_session_id(session_id).is_err() {
        return None;
    }
    session_file_candidates(base_dir, session_id)
        .into_iter()
        .find(|path| path.exists())
}

fn save_session_to_default_path(base_dir: &Path, session: &ManagedSession) -> Result<PathBuf> {
    validate_managed_session_id(&session.session_id)?;
    let path = managed_sessions_dir(base_dir).join(format!(
        "{}.{}",
        session.session_id, MANAGED_SESSION_JSONL_EXTENSION
    ));
    let dir = managed_sessions_dir(base_dir);
    let _lock = lock_session_directory(&dir)?;
    session.save_to_path(&path)?;
    Ok(path)
}

fn read_metadata(base_dir: &Path, session_id: &str) -> Result<Option<SessionMetadata>> {
    validate_managed_session_id(session_id)?;
    let path = metadata_path(base_dir, session_id);
    let metadata_size = match fs::metadata(&path) {
        Ok(metadata) => metadata.len(),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => {
            return Err(error)
                .with_context(|| format!("Failed to inspect session metadata {}", path.display()));
        }
    };
    if metadata_size > SESSION_METADATA_MAX_BYTES {
        bail!(
            "Session metadata {} exceeds the {} byte limit",
            path.display(),
            SESSION_METADATA_MAX_BYTES
        );
    }

    let contents = fs::read_to_string(&path)
        .with_context(|| format!("Failed to read session metadata {}", path.display()))?;
    let metadata: SessionMetadata = serde_json::from_str(&contents)
        .with_context(|| format!("Failed to parse session metadata {}", path.display()))?;
    validate_metadata(&metadata)
        .with_context(|| format!("Invalid session metadata {}", path.display()))?;
    Ok(Some(metadata))
}

fn write_metadata(base_dir: &Path, session_id: &str, metadata: &SessionMetadata) -> Result<()> {
    validate_managed_session_id(session_id)?;
    let _guard = lock_session_directory(&metadata_dir(base_dir))?;
    let mut metadata = metadata.clone();
    metadata.pinned = read_metadata(base_dir, session_id)?.and_then(|current| current.pinned);
    write_locked_metadata(base_dir, session_id, &metadata)
}

fn write_locked_metadata(
    base_dir: &Path,
    session_id: &str,
    metadata: &SessionMetadata,
) -> Result<()> {
    validate_metadata(metadata)?;
    let path = metadata_path(base_dir, session_id);
    let contents =
        serde_json::to_string_pretty(metadata).context("Failed to serialize session metadata")?;
    if contents.len() as u64 > SESSION_METADATA_MAX_BYTES {
        bail!(
            "Session metadata {} exceeds the {} byte limit",
            path.display(),
            SESSION_METADATA_MAX_BYTES
        );
    }
    atomic_write(&path, contents.as_bytes())
        .with_context(|| format!("Failed to write session metadata {}", path.display()))?;
    Ok(())
}

fn infer_title(messages: &[Message]) -> String {
    messages
        .iter()
        .find(|message| crate::agent::is_prompt(message))
        .map(|message| {
            let text = crate::agent::shown_text(message);
            let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ");
            let truncated: String = normalized.chars().take(50).collect();
            if normalized.chars().count() > 50 {
                format!("{truncated}...")
            } else {
                truncated
            }
        })
        .filter(|title| !title.trim().is_empty())
        .unwrap_or_else(|| "Untitled".to_string())
}

fn total_tokens(messages: &[Message]) -> i64 {
    messages
        .iter()
        .map(|message| crate::compaction::message_tokens(message) as i64)
        .sum()
}

fn tool_call_count(messages: &[Message]) -> i64 {
    messages
        .iter()
        .map(|message| match &message.content {
            MessageContent::Text(_) => 0,
            MessageContent::Blocks(blocks) => blocks
                .iter()
                .filter(|block| matches!(block, ContentBlock::ToolUse { .. }))
                .count() as i64,
        })
        .sum()
}

fn load_managed_session_from_path(path: &Path) -> Result<ManagedSession> {
    ManagedSession::load_from_path(path)
}

fn resolve_reference_path(base_dir: &Path, reference: &str) -> Result<PathBuf> {
    let parsed = ManagedSessionReference::parse(reference)?;
    match parsed {
        ManagedSessionReference::Latest => {
            crate::runtime::session_control::latest_managed_session_in(base_dir)?
                .map(|latest| {
                    let id = latest.summary.session_id;
                    find_session_path(base_dir, &id)
                        .ok_or_else(|| anyhow::anyhow!("Managed session '{}' is missing", id))
                })
                .transpose()?
                .ok_or_else(|| anyhow::anyhow!("No managed sessions are available"))
        }
        ManagedSessionReference::SessionId(session_id) => find_session_path(base_dir, &session_id)
            .ok_or_else(|| anyhow::anyhow!("Session '{}' not found", session_id)),
        ManagedSessionReference::Path(path) => {
            let path = if path.is_absolute() {
                path
            } else {
                base_dir.join(path)
            };
            if !path.exists() {
                bail!("Session file {} does not exist", path.display());
            }
            Ok(path)
        }
    }
}

fn load_all_sessions(
    base_dir: &Path,
) -> Result<Vec<(PathBuf, ManagedSession, Option<SessionMetadata>)>> {
    let dir = managed_sessions_dir(base_dir);
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut by_session_id: HashMap<String, (PathBuf, ManagedSession, Option<SessionMetadata>)> =
        HashMap::new();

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
        let extension = path.extension().and_then(|value| value.to_str());
        if !matches!(extension, Some("jsonl") | Some("json")) {
            continue;
        }

        let session = match load_managed_session_from_path(&path) {
            Ok(session) => session,
            Err(error) => {
                eprintln!(
                    "warning: skipped invalid managed session {}: {error:#}",
                    path.display()
                );
                continue;
            }
        };
        let metadata = match read_metadata(base_dir, &session.session_id) {
            Ok(metadata) => metadata,
            Err(error) => {
                eprintln!(
                    "warning: ignored invalid metadata for managed session '{}': {error:#}",
                    session.session_id
                );
                None
            }
        };

        match by_session_id.get(&session.session_id) {
            Some((existing_path, existing_session, _))
                if existing_session.updated_at > session.updated_at
                    || (existing_session.updated_at == session.updated_at
                        && existing_path.extension().and_then(|value| value.to_str())
                            == Some("jsonl")
                        && path.extension().and_then(|value| value.to_str()) == Some("json")) => {}
            _ => {
                by_session_id.insert(session.session_id.clone(), (path, session, metadata));
            }
        }
    }

    let mut sessions: Vec<_> = by_session_id.into_values().collect();
    sessions.sort_by(|left, right| {
        right
            .1
            .updated_at
            .cmp(&left.1.updated_at)
            .then_with(|| right.1.created_at.cmp(&left.1.created_at))
            .then_with(|| left.1.session_id.cmp(&right.1.session_id))
    });
    Ok(sessions)
}

fn summary_from_session(
    path: &Path,
    session: &ManagedSession,
    metadata: Option<&SessionMetadata>,
) -> SessionSummary {
    // Two writers hold a title: `/rename` writes the metadata sidecar, and the
    // developer protocol (thread/start, thread/fork) writes the session header.
    // Reading only the sidecar meant a session named through the protocol
    // listed under a title inferred from its first message instead of the one
    // it was given.
    let title = metadata
        .and_then(|value| value.title.clone())
        .or_else(|| session.title.clone())
        .unwrap_or_else(|| infer_title(&session.messages));
    let model = metadata
        .and_then(|value| value.model.clone())
        .unwrap_or_default();
    let cwd = session
        .workspace_root
        .as_deref()
        .map(|path| path.display().to_string())
        .or_else(|| metadata.and_then(|value| value.cwd.clone()))
        .unwrap_or_default();
    let git_branch = metadata
        .and_then(|value| value.git_branch.clone())
        .unwrap_or_default();

    let _ = path;

    SessionSummary {
        id: session.session_id.clone(),
        title,
        model,
        cwd,
        git_branch,
        created_at: session.created_at.timestamp_millis(),
        updated_at: session.updated_at.timestamp_millis(),
        total_tokens: total_tokens(&session.messages),
        message_count: session.messages.len() as i64,
        archived: session.archived_at.is_some(),
        pinned: metadata.and_then(|value| value.pinned) == Some(true),
    }
}

/// Sessions a listing offers, newest first. Archived ones are left to search.
fn list_sessions_in(base_dir: &Path, limit: usize) -> Result<Vec<SessionSummary>> {
    let sessions = load_all_sessions(base_dir)?;
    Ok(sessions
        .into_iter()
        .filter(|(_, session, _)| session.archived_at.is_none())
        .take(limit)
        .map(|(path, session, metadata)| summary_from_session(&path, &session, metadata.as_ref()))
        .collect())
}

/// Sync metadata for a managed session so list/search output keeps useful
/// information like title and model.
pub fn sync_session_metadata(
    conn: &Connection,
    session_id: &str,
    model: &str,
    cwd: &str,
    git_branch: &str,
    messages: &[Message],
) -> Result<()> {
    let mut metadata = read_metadata(&conn.base_dir, session_id)?.unwrap_or_default();
    if !metadata.custom_title {
        metadata.title = Some(infer_title(messages));
    }
    if !model.trim().is_empty() {
        metadata.model = Some(model.to_string());
    }
    if !cwd.trim().is_empty() {
        metadata.cwd = Some(cwd.to_string());
    }
    if !git_branch.trim().is_empty() {
        metadata.git_branch = Some(git_branch.to_string());
    }
    write_metadata(&conn.base_dir, session_id, &metadata)
}

/// Upsert session metadata and ensure the backing managed session file exists.
pub fn save_session(
    conn: &Connection,
    session_id: &str,
    title: &str,
    model: &str,
    cwd: &str,
    git_branch: &str,
) -> Result<()> {
    let path = find_session_path(&conn.base_dir, session_id);
    let session = if let Some(path) = path {
        let mut session = load_managed_session_from_path(&path)?;
        session.touch();
        session
    } else {
        ManagedSession::new(session_id.to_string(), Utc::now())
    };
    save_session_to_default_path(&conn.base_dir, &session)?;

    let mut metadata = read_metadata(&conn.base_dir, session_id)?.unwrap_or_default();
    if !title.trim().is_empty() {
        metadata.title = Some(title.to_string());
        metadata.custom_title = true;
    } else if !metadata.custom_title {
        metadata.title = Some("Untitled".to_string());
    }
    if !model.trim().is_empty() {
        metadata.model = Some(model.to_string());
    }
    if !cwd.trim().is_empty() {
        metadata.cwd = Some(cwd.to_string());
    }
    if !git_branch.trim().is_empty() {
        metadata.git_branch = Some(git_branch.to_string());
    }
    write_metadata(&conn.base_dir, session_id, &metadata)
}

/// Append a message to a managed session and return a synthetic message id.
pub fn save_message(
    conn: &Connection,
    session_id: &str,
    msg: &Message,
    _tokens: usize,
) -> Result<i64> {
    let path = find_session_path(&conn.base_dir, session_id)
        .ok_or_else(|| anyhow::anyhow!("Session '{}' not found", session_id))?;
    let mut session = load_managed_session_from_path(&path)?;
    session.push_message(msg.clone());
    save_session_to_default_path(&conn.base_dir, &session)?;

    let mut metadata = read_metadata(&conn.base_dir, session_id)?.unwrap_or_default();
    if !metadata.custom_title {
        metadata.title = Some(infer_title(&session.messages));
    }
    write_metadata(&conn.base_dir, session_id, &metadata)?;

    Ok(session.messages.len() as i64)
}

/// Write a conversation that came from the account into the managed session
/// store so the existing resume path can open it.
///
/// The routing authority is Managed because that is the boundary the
/// conversation already lives on: it was pulled from AGI cloud, so resuming it
/// there sends nothing anywhere it has not already been.
pub fn import_hosted_session(
    conn: &Connection,
    session_id: &str,
    title: &str,
    model: Option<&str>,
    messages: Vec<Message>,
    origin: &str,
) -> Result<HostedImport> {
    let existing = find_session_path(&conn.base_dir, session_id)
        .map(|path| load_managed_session_from_path(&path))
        .transpose()?;
    let (mut session, outcome) = match existing {
        None => (
            ManagedSession::new(session_id.to_string(), Utc::now()),
            HostedImport::Created,
        ),
        Some(mut session) => {
            let local = session.account_turns(&session.messages);
            let incoming: Vec<_> = messages
                .iter()
                .filter_map(said)
                .map(|(role, words)| fingerprint(role, &words))
                .collect();
            let shared = shared(&local, &incoming);
            if shared == local.len() {
                (session, HostedImport::Replaced)
            } else if shared == incoming.len() {
                return Ok(HostedImport::KeptLocal);
            } else {
                let local_copy = fork_session(conn, session_id)?;
                session.account_copy.let_go(&local[shared..]);
                (session, HostedImport::PreservedLocal { local_copy })
            }
        }
    };
    session.messages = messages;
    // The person may have refused a step where these messages were written.
    session.no_step_refused = false;
    session.conversation_replaced();
    session.model = model.map(str::to_string);
    session.set_title(Some(title.to_string()));
    session.created_by = Some("cli".to_string());
    session.routing_authority = Some(managed_cloud_authority());
    session.version = crate::platform::runtime::session::MANAGED_SESSION_VERSION;
    session.touch();
    save_session_to_default_path(&conn.base_dir, &session)?;

    let mut metadata = read_metadata(&conn.base_dir, session_id)?.unwrap_or_default();
    metadata.title = Some(title.to_string());
    metadata.custom_title = true;
    metadata.imported_from = Some(origin.to_string());
    if let Some(model) = model {
        metadata.model = Some(model.to_string());
    }
    write_metadata(&conn.base_dir, session_id, &metadata)?;
    Ok(outcome)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HostedImport {
    Created,
    Replaced,
    KeptLocal,
    PreservedLocal { local_copy: String },
}

fn managed_cloud_authority() -> crate::platform::runtime::session::ManagedSessionRoutingAuthority {
    crate::platform::runtime::session::ManagedSessionRoutingAuthority {
        privacy_mode: crate::platform::runtime::session::PrivacyMode::Managed,
        provider: crate::models::provider_persistence_name(&crate::models::Provider::ManagedCloud),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostedAdoption {
    Created,
    Updated,
    /// Local turns the account has not seen are never replaced.
    Kept,
}

pub struct HostedCopy {
    /// The account's own model is often a web-only routing mode.
    pub model: String,
    pub auto_routing: Option<crate::runtime::session::ManagedSessionAutoRouting>,
    /// The account's history carries no system prompt.
    pub preamble: Vec<Message>,
    pub workspace_root: Option<PathBuf>,
}

/// The copy keeps the conversation's id, or turns taken here would sync into a
/// new conversation. Local turns the account has not seen are never replaced.
pub fn adopt_hosted_conversation(
    conn: &Connection,
    conversation: &crate::cloud::chat::HostedConversation,
    copy: HostedCopy,
) -> Result<HostedAdoption> {
    let existing = find_session_path(&conn.base_dir, &conversation.id)
        .map(|path| load_managed_session_from_path(&path))
        .transpose()?;
    let mut account_copy = existing
        .as_ref()
        .map(|session| session.account_copy.clone())
        .unwrap_or_default();
    let mut rows = crate::cloud::chat::rows_of(conversation);
    if let Some(session) = existing.as_ref().filter(|_| account_copy.is_unread()) {
        account_copy.learn(&mut session.account_turns(&session.messages), &rows);
    }
    rows.retain(|row| !account_copy.is_taken_back(&row.id, &row.fingerprint));
    let ids: HashSet<&str> = rows.iter().map(|row| row.id.as_str()).collect();
    let hosted = conversation
        .messages
        .iter()
        .filter(|message| ids.contains(message.id.as_str()))
        .map(|message| Message::text(&message.role, &message.content));

    let (mut session, adoption) = match existing {
        Some(mut session) => {
            let local = session.account_turns(&session.messages);
            let managed = session.routing_authority.as_ref().is_some_and(|authority| {
                authority.privacy_mode == crate::platform::runtime::session::PrivacyMode::Managed
            });
            let news = rows.len() > local.len();
            if !managed
                || !news
                || shared(&local, rows.iter().map(|row| &row.fingerprint)) < local.len()
            {
                return Ok(HostedAdoption::Kept);
            }
            session.messages.extend(hosted.skip(local.len()));
            (session, HostedAdoption::Updated)
        }
        None => {
            let mut session = ManagedSession::new(conversation.id.clone(), Utc::now());
            session.messages = copy.preamble;
            session.messages.extend(hosted);
            session.model = Some(copy.model);
            session.auto_routing = copy.auto_routing;
            session.title = Some(conversation.title.clone());
            session.created_by = Some("cli".to_string());
            session.routing_authority = Some(managed_cloud_authority());
            (session, HostedAdoption::Created)
        }
    };
    if session.workspace_root.is_none() {
        session.workspace_root = copy.workspace_root;
    }
    // The person may have refused a step where these messages were written.
    session.no_step_refused = false;
    account_copy.adopt(rows);
    if let Some(owner) = &conversation.owner {
        account_copy.is_shown_to(owner, conversation.project_id.clone());
    }
    session.account_copy = account_copy;
    session.version = crate::platform::runtime::session::MANAGED_SESSION_VERSION;
    session.touch();
    save_session_to_default_path(&conn.base_dir, &session)?;

    let mut metadata = read_metadata(&conn.base_dir, &conversation.id)?.unwrap_or_default();
    if adoption == HostedAdoption::Created {
        metadata.title = Some(conversation.title.clone());
        metadata.custom_title = true;
        metadata.imported_from = Some("your AGI account".to_string());
        metadata.model = session.model.clone();
    }
    write_metadata(&conn.base_dir, &conversation.id, &metadata)?;
    Ok(adoption)
}

/// List sessions ordered by most-recently-updated, up to `limit` rows.
pub fn list_sessions(conn: &Connection, limit: usize) -> Result<Vec<SessionSummary>> {
    list_sessions_in(&conn.base_dir, limit)
}

fn same_folder(left: &Path, right: &Path) -> bool {
    let canonical = |path: &Path| path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    canonical(left) == canonical(right)
}

/// The newest unarchived session started in exactly `folder`, never one of a
/// sibling folder of the same repository: a patch applied from it names files
/// relative to `folder`. A session saved before the session file carried a
/// workspace root is matched by the `cwd` in its metadata.
pub fn latest_session_in_folder(conn: &Connection, folder: &Path) -> Result<Option<String>> {
    Ok(load_all_sessions(&conn.base_dir)?
        .into_iter()
        .filter(|(_, session, _)| session.archived_at.is_none())
        .find(|(_, session, metadata)| {
            session
                .workspace_root
                .clone()
                .or_else(|| {
                    metadata
                        .as_ref()
                        .and_then(|metadata| metadata.cwd.as_ref())
                        .map(PathBuf::from)
                })
                .is_some_and(|root| same_folder(&root, folder))
        })
        .map(|(_, session, _)| session.session_id))
}

/// The copies kept beside each session file when two processes saved it at
/// once, by session id. Each holds turns the session file does not.
fn kept_copies_in(base_dir: &Path) -> HashMap<String, Vec<PathBuf>> {
    let mut copies: HashMap<String, Vec<PathBuf>> = HashMap::new();
    let Ok(entries) = fs::read_dir(managed_sessions_dir(base_dir)) else {
        return copies;
    };
    for path in entries.flatten().map(|entry| entry.path()) {
        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        let Some((session_file, _)) = name.rsplit_once(SESSION_KEPT_COPY_MARKER) else {
            continue;
        };
        let Some(session_id) = session_file
            .strip_suffix(&format!(".{MANAGED_SESSION_JSONL_EXTENSION}"))
            .or_else(|| session_file.strip_suffix(".json"))
        else {
            continue;
        };
        copies
            .entry(session_id.to_string())
            .or_default()
            .push(path.clone());
    }
    for paths in copies.values_mut() {
        paths.sort();
    }
    copies
}

pub fn kept_copies(conn: &Connection, session_id: &str) -> Vec<PathBuf> {
    kept_copies_in(&conn.base_dir)
        .remove(session_id)
        .unwrap_or_default()
}

fn kept_copy_lines(copies: &[PathBuf], indent: &str) -> String {
    copies
        .iter()
        .map(|copy| {
            format!(
                "{indent}Turns saved by another agi process were kept apart. Open them with: agi --resume {}\n",
                crate::sandbox::shell_quote(&copy.to_string_lossy())
            )
        })
        .collect()
}

/// What to tell a person resuming `session_id` when another process's turns
/// were kept beside it, or `None` when there are none.
pub fn kept_copies_notice(conn: &Connection, session_id: &str) -> Option<String> {
    let copies = kept_copies(conn, session_id);
    (!copies.is_empty()).then(|| kept_copy_lines(&copies, "").trim_end().to_string())
}

/// Load all messages for a managed session in chronological order.
pub fn load_session(conn: &Connection, session_id: &str) -> Result<Vec<Message>> {
    let path = resolve_reference_path(&conn.base_dir, session_id)?;
    let session = load_managed_session_from_path(&path)?;
    Ok(session.messages)
}

/// Rename a session, in both places a title is kept.
///
/// The sidecar is what this command has always written and what the terminal's
/// own list reads. The header inside the session file is what the developer
/// protocol serves, so the editor's thread list kept showing the old name until
/// this wrote there too.
pub fn rename_session(conn: &Connection, session_id: &str, new_title: &str) -> Result<()> {
    rename_open_session(conn, session_id, new_title, None).map(|_| ())
}

/// `rename_session` for a caller that holds the conversation open with `open`
/// as its last known file contents. The renamed session is returned only when
/// the file still held exactly those, so the caller can carry on from it;
/// otherwise another process has added to the file and it must be read again.
///
/// The header goes first because saving validates the title, so an unacceptable
/// one fails before the sidecar has been touched rather than leaving the two
/// disagreeing. The load above remembers the file's fingerprint, so the save
/// below is the same process writing what it just read.
pub(crate) fn rename_open_session(
    conn: &Connection,
    session_id: &str,
    new_title: &str,
    open: Option<&crate::platform::runtime::session::SessionPersistence>,
) -> Result<Option<ManagedSession>> {
    let path = resolve_reference_path(&conn.base_dir, session_id)?;
    let mut session = load_managed_session_from_path(&path)?;
    let unchanged = open.is_some_and(|open| session.follows(open));
    session.set_title(Some(new_title.to_string()));
    session.save_to_path(&path)?;

    let mut metadata = read_metadata(&conn.base_dir, &session.session_id)?.unwrap_or_default();
    metadata.title = Some(new_title.to_string());
    metadata.custom_title = true;
    write_metadata(&conn.base_dir, &session.session_id, &metadata)?;
    Ok(unchanged.then_some(session))
}

fn normalize_for_search(input: &str) -> String {
    input.to_lowercase()
}

fn github_pr_search_keys(input: &str) -> HashSet<String> {
    GITHUB_PR_URL_RE
        .captures_iter(input)
        .chain(GITHUB_PR_SHORTHAND_RE.captures_iter(input))
        .filter_map(|captures| {
            let owner = captures.name("owner")?.as_str().to_ascii_lowercase();
            let repo = captures
                .name("repo")?
                .as_str()
                .trim_end_matches(".git")
                .to_ascii_lowercase();
            let number = captures.name("number")?.as_str();
            Some(format!("{owner}/{repo}#{number}"))
        })
        .collect()
}

/// Full-text search across managed session titles and message content.
pub fn search_sessions(conn: &Connection, query: &str) -> Result<Vec<SessionSummary>> {
    let needle = normalize_for_search(query);
    let query_pr_keys = github_pr_search_keys(query);
    let sessions = load_all_sessions(&conn.base_dir)?;
    Ok(sessions
        .into_iter()
        .filter_map(|(path, session, metadata)| {
            let summary = summary_from_session(&path, &session, metadata.as_ref());
            let title_matches = normalize_for_search(&summary.title).contains(&needle);
            let content_matches = session.messages.iter().any(|message| {
                normalize_for_search(&crate::agent::shown_text(message)).contains(&needle)
            });
            let pr_matches = !query_pr_keys.is_empty()
                && (!github_pr_search_keys(&summary.title).is_disjoint(&query_pr_keys)
                    || session.messages.iter().any(|message| {
                        !github_pr_search_keys(&crate::agent::shown_text(message))
                            .is_disjoint(&query_pr_keys)
                    }));
            (title_matches || content_matches || pr_matches).then_some(summary)
        })
        .collect())
}

pub const SEARCH_DISPLAY_LIMIT: usize = 50;

pub fn search_overflow_notice(total_matches: usize) -> Option<String> {
    (total_matches > SEARCH_DISPLAY_LIMIT).then(|| {
        format!(
            "Showing the {SEARCH_DISPLAY_LIMIT} most recently updated of {total_matches} matching sessions. Narrow the query, or run agi --search <query> --output-format json for every match."
        )
    })
}

/// Fork an existing managed session into a new managed session id.
pub fn fork_session(conn: &Connection, source_id: &str) -> Result<String> {
    let source_path = resolve_reference_path(&conn.base_dir, source_id)?;
    let source_session = load_managed_session_from_path(&source_path)?;
    let new_id = Uuid::new_v4().to_string();
    let forked = ManagedSession::forked_from(&source_session, new_id.clone(), Utc::now(), None);
    save_session_to_default_path(&conn.base_dir, &forked)?;
    crate::plan_mode::copy_todos(&conn.base_dir, &source_session.session_id, &new_id)?;

    let source_metadata = read_metadata(&conn.base_dir, &source_session.session_id)?;
    let source_summary =
        summary_from_session(&source_path, &source_session, source_metadata.as_ref());
    let source_metadata = source_metadata.unwrap_or_default();
    let metadata = SessionMetadata {
        title: Some(format!("(fork) {}", source_summary.title)),
        custom_title: true,
        model: source_metadata.model,
        cwd: source_metadata.cwd,
        git_branch: source_metadata.git_branch,
        imported_from: source_metadata.imported_from,
        pinned: None,
    };
    write_metadata(&conn.base_dir, &new_id, &metadata)?;

    Ok(new_id)
}

/// Aggregate session store statistics.
pub fn db_stats(conn: &Connection) -> Result<DbStats> {
    let sessions = load_all_sessions(&conn.base_dir)?;
    let mut session_count = 0i64;
    let mut message_count = 0i64;
    let mut total_tool_calls = 0i64;
    let mut total_tokens_count = 0i64;

    for (_path, session, _metadata) in sessions {
        session_count += 1;
        message_count += session.messages.len() as i64;
        total_tool_calls += tool_call_count(&session.messages);
        total_tokens_count += total_tokens(&session.messages);
    }

    Ok(DbStats {
        session_count,
        message_count,
        tool_call_count: total_tool_calls,
        total_tokens: total_tokens_count,
    })
}

/// A destination holding only a strict prefix of its legacy source was left
/// by an interrupted import; anything else carries turns of its own.
fn is_unfinished_import(existing: &[Message], legacy: &[Message]) -> bool {
    existing.len() < legacy.len()
        && existing.iter().zip(legacy).all(|(have, source)| {
            have.role == source.role && have.text_content() == source.text_content()
        })
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct MigrationReport {
    pub resumable: usize,
    pub history_only: usize,
}

impl MigrationReport {
    pub fn imported(&self) -> usize {
        self.resumable + self.history_only
    }

    pub fn message(&self) -> String {
        let mut parts = Vec::new();
        if self.resumable > 0 {
            parts.push(format!(
                "Migrated {} conversation(s) that ran on a model on this device; resume them with agi --resume <id>.",
                self.resumable
            ));
        }
        if self.history_only > 0 {
            parts.push(format!(
                "Kept {} conversation(s) as history only: they show in agi history and agi --search, and cannot be resumed, because they do not record which provider and privacy mode they ran on. Start a new session to continue that work.",
                self.history_only
            ));
        }
        if parts.is_empty() {
            "No new conversations to migrate.".to_string()
        } else {
            parts.join("\n")
        }
    }
}

/// The route a legacy conversation may be resumed on: only a model this
/// device runs, because a legacy file does not record whether a hosted model
/// ran on the person's own key or on AGI cloud, and resuming would choose
/// that trust boundary for them.
fn local_route_for_legacy_model(
    model: &str,
) -> Option<crate::platform::runtime::session::ManagedSessionRoutingAuthority> {
    let provider = crate::models::resolve_selected_provider(model, None).ok()?;
    (crate::agent::provider_privacy_mode(&provider)
        == crate::platform::runtime::session::PrivacyMode::Local)
        .then(
            || crate::platform::runtime::session::ManagedSessionRoutingAuthority {
                privacy_mode: crate::platform::runtime::session::PrivacyMode::Local,
                provider: crate::models::provider_persistence_name(&provider),
            },
        )
}

/// Import legacy JSON conversations into the managed session store.
pub fn migrate_json_conversations(conn: &Connection, json_dir: &Path) -> Result<MigrationReport> {
    let mut report = MigrationReport::default();
    if !json_dir.exists() {
        return Ok(report);
    }

    for entry in fs::read_dir(json_dir)
        .with_context(|| format!("Cannot read {}", json_dir.display()))?
        .flatten()
    {
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("json") {
            continue;
        }

        let text = match fs::read_to_string(&path) {
            Ok(contents) => contents,
            Err(_) => continue,
        };

        let json: serde_json::Value = match serde_json::from_str(&text) {
            Ok(value) => value,
            Err(_) => continue,
        };

        let session_id = match json.get("id").and_then(|value| value.as_str()) {
            Some(value) if !value.trim().is_empty() => value,
            _ => continue,
        };

        let legacy_messages: Vec<Message> = json
            .get("messages")
            .and_then(|value| value.as_array())
            .map(|messages| {
                messages
                    .iter()
                    .map(|message| {
                        let role = message
                            .get("role")
                            .and_then(|value| value.as_str())
                            .unwrap_or("user");
                        let content = message
                            .get("content")
                            .and_then(|value| value.as_str())
                            .unwrap_or("");
                        Message::text(role, content)
                    })
                    .collect()
            })
            .unwrap_or_default();

        let mut session = match find_session_path(&conn.base_dir, session_id) {
            None => ManagedSession::new(session_id.to_string(), Utc::now()),
            Some(path) => {
                let Ok(existing) = load_managed_session_from_path(&path) else {
                    continue;
                };
                if !is_unfinished_import(&existing.messages, &legacy_messages) {
                    continue;
                }
                existing
            }
        };

        let title = json
            .get("title")
            .and_then(|value| value.as_str())
            .unwrap_or("Imported session");
        let model = json
            .get("model")
            .and_then(|value| value.as_str())
            .map(str::trim)
            .filter(|model| !model.is_empty());
        let mut metadata = read_metadata(&conn.base_dir, session_id)?.unwrap_or_default();
        metadata.title = Some(title.to_string());
        metadata.custom_title = true;
        metadata.model = Some(model.unwrap_or("unknown").to_string());
        write_metadata(&conn.base_dir, session_id, &metadata)?;

        let route = model.and_then(|model| {
            local_route_for_legacy_model(model).map(|route| (model.to_string(), route))
        });
        let resumable = route.is_some();
        if let Some((model, route)) = route {
            session.model = Some(model);
            session.routing_authority = Some(route);
        }

        let already_imported = session.messages.len();
        for message in legacy_messages.into_iter().skip(already_imported) {
            session.push_message(message);
        }
        // Its file did not say whether the person refused a step.
        session.no_step_refused = false;
        session.touch();
        save_session_to_default_path(&conn.base_dir, &session)?;

        if resumable {
            report.resumable += 1;
        } else {
            report.history_only += 1;
        }
    }

    Ok(report)
}

/// Group sessions by date bucket: "Today", "Yesterday", "This Week", or a date string.
pub fn date_group_sessions(sessions: &[SessionSummary]) -> Vec<(String, Vec<&SessionSummary>)> {
    let now = now_ms();
    let today_start = now - (now % 86_400_000);
    let yesterday_start = today_start - 86_400_000;
    let week_start = today_start - 7 * 86_400_000;

    let mut groups: Vec<(String, Vec<&SessionSummary>)> = Vec::new();

    for session in sessions {
        let label = if session.updated_at >= today_start {
            "Today".to_string()
        } else if session.updated_at >= yesterday_start {
            "Yesterday".to_string()
        } else if session.updated_at >= week_start {
            "This Week".to_string()
        } else {
            format_date_only(session.updated_at)
        };

        if let Some(group) = groups.iter_mut().find(|(existing, _)| *existing == label) {
            group.1.push(session);
        } else {
            groups.push((label, vec![session]));
        }
    }

    groups
}

/// Format a session list for terminal output, grouped by date.
pub fn format_session_list(sessions: &[SessionSummary]) -> String {
    format_session_rows(sessions, &HashMap::new())
}

/// [`format_session_list`], with each session followed by the copies kept
/// beside it when two processes saved it at once.
pub fn format_session_list_with_kept_copies(
    conn: &Connection,
    sessions: &[SessionSummary],
) -> String {
    format_session_rows(sessions, &kept_copies_in(&conn.base_dir))
}

fn format_session_rows(
    sessions: &[SessionSummary],
    kept: &HashMap<String, Vec<PathBuf>>,
) -> String {
    if sessions.is_empty() {
        return "No sessions found.".to_string();
    }

    let groups = date_group_sessions(sessions);
    let mut out = String::new();

    for (label, group) in &groups {
        out.push_str(&format!("  {label}:\n"));
        for session in group {
            let title = session.display_title();
            let short_id: String = session.id.chars().take(8).collect();
            out.push_str(&format!(
                "    {:<40} {:>9}  {}\n",
                format!("{title} [{short_id}]"),
                crate::output::format_message_count(session.message_count),
                if session.model.is_empty() {
                    "unknown"
                } else {
                    &session.model
                },
            ));
            if let Some(copies) = kept.get(&session.id) {
                out.push_str(&kept_copy_lines(copies, "      "));
            }
        }
    }

    out
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn format_date_only(ms: i64) -> String {
    DateTime::<Utc>::from_timestamp_millis(ms)
        .map(|timestamp| timestamp.format("%Y-%m-%d").to_string())
        .unwrap_or_else(|| "1970-01-01".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runtime::account_copy::Whereabouts;
    use chrono::TimeZone;
    use tempfile::tempdir;

    fn temp_connection() -> (tempfile::TempDir, Connection) {
        let tempdir = tempdir().unwrap();
        let conn = open_db_in(tempdir.path()).unwrap();
        (tempdir, conn)
    }

    fn account_conversation(turns: &[(&str, &str)]) -> crate::cloud::chat::HostedConversation {
        crate::cloud::chat::HostedConversation {
            owner: Some("me".to_string()),
            id: "797344c5-5eb4-4e1c-a268-4a01d656c16d".to_string(),
            title: "Started on the web".to_string(),
            model: Some("auto".to_string()),
            project_id: None,
            updated_at: "2026-10-18T00:00:00Z".to_string(),
            archived: false,
            server_version: "9".to_string(),
            messages: turns
                .iter()
                .enumerate()
                .map(
                    |(index, (role, content))| crate::cloud::chat::HostedMessage {
                        id: format!("hosted-{index}"),
                        role: role.to_string(),
                        content: content.to_string(),
                        server_version: (10 + index).to_string(),
                    },
                )
                .collect(),
        }
    }

    fn first_copy(workspace: &Path) -> HostedCopy {
        HostedCopy {
            model: "some-model".to_string(),
            auto_routing: None,
            preamble: vec![Message::text("system", "prompt")],
            workspace_root: Some(workspace.to_path_buf()),
        }
    }

    #[test]
    fn a_web_conversation_becomes_a_thread_of_the_folder_that_opened_it() {
        let (_tempdir, conn) = temp_connection();
        let workspace = tempdir().unwrap();
        let mut conversation = account_conversation(&[("user", "q"), ("assistant", "a")]);
        conversation.project_id = Some("work".to_string());

        let adoption =
            adopt_hosted_conversation(&conn, &conversation, first_copy(workspace.path())).unwrap();

        assert_eq!(adoption, HostedAdoption::Created);
        let session = load_managed_session_from_path(
            &find_session_path(&conn.base_dir, &conversation.id).unwrap(),
        )
        .unwrap();
        assert!(!session.no_step_refused, "nobody here knows that");
        assert_eq!(session.session_id, conversation.id);
        assert_eq!(session.workspace_root.as_deref(), Some(workspace.path()));
        assert_eq!(session.model.as_deref(), Some("some-model"));
        assert_eq!(
            session
                .messages
                .iter()
                .map(|m| m.role.as_str())
                .collect::<Vec<_>>(),
            ["system", "user", "assistant"]
        );
        assert_eq!(held_rows(&session), ["hosted-0", "hosted-1"]);
        let copy = &session.account_copy;
        assert_eq!(copy.project_kept_by("me"), Some("work"));
        assert_eq!(copy.seen_from("another"), Whereabouts::Anothers);
        assert_eq!(
            session.require_routing_authority().unwrap().privacy_mode,
            crate::platform::runtime::session::PrivacyMode::Managed
        );
        assert_eq!(
            imported_from(&conn, &conversation.id).as_deref(),
            Some("your AGI account")
        );
    }

    #[test]
    fn turns_added_on_the_web_extend_the_local_copy_and_keep_its_own_messages() {
        let (_tempdir, conn) = temp_connection();
        let workspace = tempdir().unwrap();
        let first = account_conversation(&[("user", "q"), ("assistant", "a")]);
        adopt_hosted_conversation(&conn, &first, first_copy(workspace.path())).unwrap();
        let later = account_conversation(&[
            ("user", "q"),
            ("assistant", "a"),
            ("user", "asked on the web"),
            ("assistant", "answered on the web"),
        ]);

        let elsewhere = tempdir().unwrap();
        let adoption =
            adopt_hosted_conversation(&conn, &later, first_copy(elsewhere.path())).unwrap();

        assert_eq!(adoption, HostedAdoption::Updated);
        let session =
            load_managed_session_from_path(&find_session_path(&conn.base_dir, &later.id).unwrap())
                .unwrap();
        assert_eq!(session.messages.len(), 5);
        assert_eq!(session.messages[0].role, "system");
        assert_eq!(session.messages[4].text_content(), "answered on the web");
        assert_eq!(held_rows(&session).len(), 4);
        assert_eq!(session.workspace_root.as_deref(), Some(workspace.path()));
    }

    fn held_rows(session: &ManagedSession) -> Vec<String> {
        session
            .account_turns(&session.messages)
            .into_iter()
            .filter(|turn| turn.is_held())
            .map(|turn| turn.id)
            .collect()
    }

    fn rewind(session: &mut ManagedSession, count: usize) {
        let context = session.messages.clone();
        session.taken_back_to(&context, count);
        session.messages.truncate(count);
    }

    #[test]
    fn turns_taken_back_here_stay_gone_while_the_account_still_has_them() {
        let (_tempdir, conn) = temp_connection();
        let workspace = tempdir().unwrap();
        let mut turns = vec![
            ("user", "q"),
            ("assistant", "a"),
            ("user", "cut"),
            ("assistant", "cut answer"),
        ];
        let adopt = |account: &crate::cloud::chat::HostedConversation| {
            let adoption =
                adopt_hosted_conversation(&conn, account, first_copy(workspace.path())).unwrap();
            let path = find_session_path(&conn.base_dir, &account.id).unwrap();
            let session = load_managed_session_from_path(&path).unwrap();
            (adoption, session, path)
        };
        let (_, mut session, path) = adopt(&account_conversation(&turns));
        rewind(&mut session, 3);
        session.save_to_path(&path).unwrap();

        let (adoption, mut session, _) = adopt(&account_conversation(&turns));
        assert_eq!(adoption, HostedAdoption::Kept);
        assert_eq!(session.account_turns(&session.messages).len(), 2);
        let pending = session.account_copy.pending();
        assert_eq!(
            pending
                .iter()
                .map(|row| row.id.as_str())
                .collect::<Vec<_>>(),
            ["hosted-2", "hosted-3"]
        );

        session
            .messages
            .push(Message::text("user", "asked instead"));
        session.save_to_path(&path).unwrap();
        let new_id = session.account_turns(&session.messages)[2].id.clone();
        assert!(!new_id.starts_with("hosted-"), "that row is being removed");

        turns.extend([("user", "asked instead"), ("assistant", "web answer")]);
        let mut account = account_conversation(&turns);
        account.messages[4].id = new_id.clone();
        let (adoption, session, _) = adopt(&account);
        assert_eq!(adoption, HostedAdoption::Updated);
        assert_eq!(
            held_rows(&session),
            ["hosted-0", "hosted-1", new_id.as_str(), "hosted-5"]
        );
        assert_eq!(
            session.messages.last().unwrap().text_content(),
            "web answer"
        );
    }

    #[test]
    fn a_web_chat_rewound_to_its_first_prompt_still_reads_the_account() {
        let (_tempdir, conn) = temp_connection();
        let workspace = tempdir().unwrap();
        let conversation = account_conversation(&[("user", "q"), ("assistant", "a")]);
        adopt_hosted_conversation(&conn, &conversation, first_copy(workspace.path())).unwrap();
        let path = find_session_path(&conn.base_dir, &conversation.id).unwrap();
        let mut session = load_managed_session_from_path(&path).unwrap();
        rewind(&mut session, 1);

        assert!(held_rows(&session).is_empty());
        assert!(session.in_account());
        assert!(!ManagedSession::new("new-chat", Utc::now()).in_account());
    }

    #[test]
    fn a_summary_takes_nothing_back_and_web_turns_still_arrive_after_it() {
        let (_tempdir, conn) = temp_connection();
        let workspace = tempdir().unwrap();
        let mut turns = vec![
            ("user", "ask 1"),
            ("assistant", "answer 1"),
            ("user", "ask 2"),
            ("assistant", "answer 2"),
        ];
        let adopt = |turns: &[(&str, &str)]| {
            adopt_hosted_conversation(
                &conn,
                &account_conversation(turns),
                first_copy(workspace.path()),
            )
            .unwrap()
        };
        adopt(&turns);
        let id = account_conversation(&turns).id;
        let path = find_session_path(&conn.base_dir, &id).unwrap();
        let mut session = load_managed_session_from_path(&path).unwrap();
        let before = session.messages.clone();
        let after = vec![
            before[0].clone(),
            Message::text("assistant", "a summary of everything"),
        ];
        session.record_compaction(&before, &after);
        session.messages = after;
        session.save_to_path(&path).unwrap();

        turns.push(("user", "asked on the web"));
        assert_eq!(adopt(&turns), HostedAdoption::Updated);

        let session = load_managed_session_from_path(&path).unwrap();
        assert!(session.account_copy.pending().is_empty());
        assert_eq!(held_rows(&session).len(), 5);
        assert_eq!(
            session
                .account_turns(&session.messages)
                .iter()
                .map(|turn| turn.words.as_str())
                .collect::<Vec<_>>(),
            ["ask 1", "answer 1", "ask 2", "answer 2", "asked on the web"]
        );
        assert_eq!(
            session.messages.last().unwrap().text_content(),
            "asked on the web",
            "the model reads it too"
        );
    }

    #[test]
    fn an_account_row_with_no_words_does_not_shift_the_ones_after_it() {
        let (_tempdir, conn) = temp_connection();
        let workspace = tempdir().unwrap();
        let conversation =
            account_conversation(&[("user", "draw"), ("assistant", ""), ("user", "again")]);
        adopt_hosted_conversation(&conn, &conversation, first_copy(workspace.path())).unwrap();
        let path = find_session_path(&conn.base_dir, &conversation.id).unwrap();
        let session = load_managed_session_from_path(&path).unwrap();

        assert_eq!(held_rows(&session), ["hosted-0", "hosted-2"]);
        let last = &session.account_turns(&session.messages)[1];
        assert_eq!(
            (last.id.as_str(), last.words.as_str()),
            ("hosted-2", "again")
        );
    }

    #[test]
    fn web_turns_reach_a_chat_whose_prompt_carries_turn_context() {
        let (_tempdir, conn) = temp_connection();
        let workspace = tempdir().unwrap();
        let first = account_conversation(&[("user", "plan it"), ("assistant", "a plan")]);
        adopt_hosted_conversation(&conn, &first, first_copy(workspace.path())).unwrap();
        let path = find_session_path(&conn.base_dir, &first.id).unwrap();
        let mut session = load_managed_session_from_path(&path).unwrap();
        session.messages[1] = Message::text(
            "user",
            crate::agent::with_turn_context("[plan-mode] No edits.", "plan it"),
        );
        session.save_to_path(&path).unwrap();
        let later = account_conversation(&[
            ("user", "plan it"),
            ("assistant", "a plan"),
            ("user", "asked on the web"),
        ]);

        let adoption =
            adopt_hosted_conversation(&conn, &later, first_copy(workspace.path())).unwrap();

        assert_eq!(adoption, HostedAdoption::Updated);
    }

    #[test]
    fn local_turns_the_account_has_not_seen_are_never_replaced() {
        let (_tempdir, conn) = temp_connection();
        let workspace = tempdir().unwrap();
        let conversation = account_conversation(&[("user", "q"), ("assistant", "a")]);
        adopt_hosted_conversation(&conn, &conversation, first_copy(workspace.path())).unwrap();
        let path = find_session_path(&conn.base_dir, &conversation.id).unwrap();
        let mut session = load_managed_session_from_path(&path).unwrap();
        session
            .messages
            .push(Message::text("user", "asked here, not synced yet"));
        session.save_to_path(&path).unwrap();
        let diverged = account_conversation(&[
            ("user", "q"),
            ("assistant", "a"),
            ("user", "asked on the web"),
        ]);

        let adoption =
            adopt_hosted_conversation(&conn, &diverged, first_copy(workspace.path())).unwrap();

        assert_eq!(adoption, HostedAdoption::Kept);
        let kept = load_managed_session_from_path(&path).unwrap();
        assert_eq!(
            kept.messages.last().unwrap().text_content(),
            "asked here, not synced yet"
        );
    }

    const TELEPORTED_ID: &str = "code-5b1e0c3a-8f43-4b0e-9a57-1f7f3e2d9c10";

    fn cloud_turns(turns: &[(&str, &str)]) -> Vec<Message> {
        turns
            .iter()
            .map(|&(role, text)| Message::text(role, text))
            .collect()
    }

    fn teleport(conn: &Connection, turns: &[(&str, &str)]) -> HostedImport {
        import_hosted_session(
            conn,
            TELEPORTED_ID,
            "Fix the build",
            None,
            cloud_turns(turns),
            "the cloud Code session",
        )
        .unwrap()
    }

    fn continue_locally(conn: &Connection, turns: &[(&str, &str)]) {
        let path = find_session_path(&conn.base_dir, TELEPORTED_ID).unwrap();
        let mut session = load_managed_session_from_path(&path).unwrap();
        session.messages.extend(cloud_turns(turns));
        session.save_to_path(&path).unwrap();
    }

    fn texts(conn: &Connection, session_id: &str) -> Vec<String> {
        load_session(conn, session_id)
            .unwrap()
            .iter()
            .map(Message::text_content)
            .collect()
    }

    #[test]
    fn teleporting_an_unchanged_cloud_session_again_keeps_the_local_continuation() {
        let (_tempdir, conn) = temp_connection();
        let cloud = [("user", "goal"), ("assistant", "done in the cloud")];
        assert_eq!(teleport(&conn, &cloud), HostedImport::Created);
        continue_locally(
            &conn,
            &[("user", "continued here"), ("assistant", "answered here")],
        );

        assert_eq!(teleport(&conn, &cloud), HostedImport::KeptLocal);

        assert_eq!(
            texts(&conn, TELEPORTED_ID),
            [
                "goal",
                "done in the cloud",
                "continued here",
                "answered here"
            ]
        );
    }

    #[test]
    fn a_diverged_local_continuation_is_kept_in_its_own_session_before_the_cloud_replaces_it() {
        let (_tempdir, conn) = temp_connection();
        teleport(
            &conn,
            &[("user", "goal"), ("assistant", "done in the cloud")],
        );
        continue_locally(&conn, &[("user", "continued here")]);
        let path = find_session_path(&conn.base_dir, TELEPORTED_ID).unwrap();
        let mut session = load_managed_session_from_path(&path).unwrap();
        let mut turns = session.account_turns(&session.messages);
        for turn in &mut turns {
            turn.standing = crate::runtime::account_copy::Standing::Held;
        }
        session.account_copy.record(&turns);
        session.save_to_path(&path).unwrap();
        let sent = held_rows(&session);

        let imported = teleport(
            &conn,
            &[
                ("user", "goal"),
                ("assistant", "done in the cloud"),
                ("user", "next cloud goal"),
                ("assistant", "next cloud answer"),
            ],
        );

        let HostedImport::PreservedLocal { local_copy } = imported else {
            panic!("expected the local continuation to be preserved, got {imported:?}");
        };
        let replaced = load_managed_session_from_path(&path).unwrap();
        assert_eq!(held_rows(&replaced), sent[..2]);
        assert!(
            replaced.account_copy.pending().is_empty(),
            "nobody took the local turn back, so the account keeps it"
        );
        assert_ne!(local_copy, TELEPORTED_ID);
        assert_eq!(
            texts(&conn, &local_copy),
            ["goal", "done in the cloud", "continued here"]
        );
        assert_eq!(
            texts(&conn, TELEPORTED_ID),
            [
                "goal",
                "done in the cloud",
                "next cloud goal",
                "next cloud answer"
            ]
        );
    }

    #[test]
    fn new_cloud_turns_replace_a_local_copy_with_nothing_of_its_own() {
        let (_tempdir, conn) = temp_connection();
        teleport(
            &conn,
            &[("user", "goal"), ("assistant", "done in the cloud")],
        );

        let imported = teleport(
            &conn,
            &[
                ("user", "goal"),
                ("assistant", "done in the cloud"),
                ("user", "next cloud goal"),
                ("assistant", "next cloud answer"),
            ],
        );

        assert_eq!(imported, HostedImport::Replaced);
        assert_eq!(texts(&conn, TELEPORTED_ID).len(), 4);
        assert_eq!(list_sessions(&conn, 10).unwrap().len(), 1);
    }

    #[test]
    fn renaming_reaches_the_header_the_editor_reads() {
        // The editor's thread list is served from the session header, so a
        // rename that only wrote the sidecar left the old name on screen there.
        let (tempdir, conn) = temp_connection();
        save_session(&conn, "s-rename", "Hello there", "claude", "/tmp", "main").unwrap();

        rename_session(&conn, "s-rename", "Chosen by a person").unwrap();

        let path = resolve_reference_path(&conn.base_dir, "s-rename").unwrap();
        let reloaded = load_managed_session_from_path(&path).unwrap();
        assert_eq!(reloaded.title.as_deref(), Some("Chosen by a person"));

        let summary = summary_from_session(&path, &reloaded, None);
        assert_eq!(summary.title, "Chosen by a person");
        drop(tempdir);
    }

    #[test]
    fn a_rename_the_header_refuses_leaves_the_sidecar_alone() {
        // Saving validates the title, so the two stores must not be left
        // disagreeing: the header is written first for exactly this case.
        let (tempdir, conn) = temp_connection();
        save_session(&conn, "s-bad", "Hello there", "claude", "/tmp", "main").unwrap();
        let overlong = "x".repeat(MANAGED_SESSION_TITLE_MAX_UTF16 + 1);

        let before = read_metadata(&conn.base_dir, "s-bad")
            .unwrap()
            .and_then(|v| v.title);

        assert!(rename_session(&conn, "s-bad", &overlong).is_err());

        let after = read_metadata(&conn.base_dir, "s-bad")
            .unwrap()
            .and_then(|v| v.title);
        assert_eq!(
            after, before,
            "the refused title must not reach the sidecar"
        );
        drop(tempdir);
    }

    #[test]
    fn a_title_set_through_the_developer_protocol_reaches_the_session_list() {
        // Two writers hold a title. `/rename` writes the metadata sidecar and
        // the developer protocol writes the session header, and the list read
        // only the first, so a session named by thread/start or thread/fork
        // listed under a title guessed from its first message.
        let (tempdir, conn) = temp_connection();
        save_session(&conn, "s-named", "Hello there", "claude", "/tmp", "main").unwrap();

        let path = resolve_reference_path(&conn.base_dir, "s-named").unwrap();
        let mut session = load_managed_session_from_path(&path).unwrap();
        session.title = Some("Named by the protocol".to_string());
        let summary = summary_from_session(&path, &session, None);

        assert_eq!(summary.title, "Named by the protocol");
        drop(tempdir);
    }

    #[test]
    fn a_renamed_session_still_wins_over_the_header() {
        // The sidecar is what `/rename` writes, so it stays authoritative; the
        // header is the fallback, not a replacement.
        let (tempdir, conn) = temp_connection();
        save_session(&conn, "s-both", "Hello there", "claude", "/tmp", "main").unwrap();

        let path = resolve_reference_path(&conn.base_dir, "s-both").unwrap();
        let mut session = load_managed_session_from_path(&path).unwrap();
        session.title = Some("From the header".to_string());
        let metadata = SessionMetadata {
            title: Some("From the rename".to_string()),
            ..SessionMetadata::default()
        };

        let summary = summary_from_session(&path, &session, Some(&metadata));

        assert_eq!(summary.title, "From the rename");
        drop(tempdir);
    }

    #[test]
    fn stale_metadata_writes_preserve_the_current_pin() {
        let (_dir, conn) = temp_connection();
        let id = "pin-fixture";
        save_session(&conn, id, "Original title", "model", "/tmp", "main").unwrap();
        let mut stale = read_metadata(&conn.base_dir, id).unwrap().unwrap();
        set_session_pinned(&conn.base_dir, id, true).unwrap();
        stale.title = Some("Updated title".to_string());
        write_metadata(&conn.base_dir, id, &stale).unwrap();
        let stale_pin = read_metadata(&conn.base_dir, id).unwrap().unwrap();
        assert_eq!(stale_pin.pinned, Some(true));
        assert_eq!(stale_pin.title.as_deref(), Some("Updated title"));

        set_session_pinned(&conn.base_dir, id, false).unwrap();
        write_metadata(&conn.base_dir, id, &stale_pin).unwrap();
        assert!(!session_is_pinned(&conn.base_dir, id).unwrap());
    }

    #[test]
    fn save_and_load_managed_session_messages() {
        let (_tempdir, conn) = temp_connection();
        save_session(&conn, "s1", "Hello", "claude", "/tmp", "main").unwrap();
        save_message(&conn, "s1", &Message::text("user", "Hello"), 5).unwrap();
        save_message(&conn, "s1", &Message::text("assistant", "Hi"), 3).unwrap();

        let list = list_sessions(&conn, 10).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, "s1");
        assert_eq!(list[0].title, "Hello");
        assert_eq!(list[0].model, "claude");
        assert_eq!(list[0].message_count, 2);

        let messages = load_session(&conn, "s1").unwrap();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0].role, "user");
        assert_eq!(messages[1].role, "assistant");
    }

    #[test]
    fn only_a_rename_of_what_the_open_conversation_knows_can_be_followed() {
        let (_tempdir, conn) = temp_connection();
        save_session(&conn, "s-open", "Old", "claude", "/", "").unwrap();
        let path = find_session_path(&conn.base_dir, "s-open").unwrap();
        let open = load_managed_session_from_path(&path).unwrap();

        let renamed =
            rename_open_session(&conn, "s-open", "First", Some(&open.persistence)).unwrap();
        assert_eq!(renamed.unwrap().title.as_deref(), Some("First"));

        // `open` has not taken that rename over, as if a terminal had saved it.
        let renamed =
            rename_open_session(&conn, "s-open", "Second", Some(&open.persistence)).unwrap();
        assert!(renamed.is_none());
        assert_eq!(
            load_managed_session_from_path(&path)
                .unwrap()
                .title
                .as_deref(),
            Some("Second")
        );
    }

    #[test]
    fn rename_session_retitles_the_listing() {
        let (_tempdir, conn) = temp_connection();
        save_session(&conn, "s2", "Old", "claude", "/", "").unwrap();
        rename_session(&conn, "s2", "New").unwrap();
        assert_eq!(list_sessions(&conn, 10).unwrap()[0].title, "New");
    }

    #[test]
    fn search_and_stats_use_managed_sessions() {
        let (_tempdir, conn) = temp_connection();
        save_session(&conn, "s3", "Rust debugging", "claude", "/", "").unwrap();
        save_message(
            &conn,
            "s3",
            &Message::text("user", "Investigate Rust search"),
            7,
        )
        .unwrap();
        save_session(
            &conn,
            "s4",
            "Python tutorial",
            "fixture-session-model",
            "/",
            "",
        )
        .unwrap();
        save_message(&conn, "s4", &Message::text("user", "Teach me Python"), 4).unwrap();

        let results = search_sessions(&conn, "rust").unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].id, "s3");

        let stats = db_stats(&conn).unwrap();
        assert_eq!(stats.session_count, 2);
        assert_eq!(stats.message_count, 2);
        assert!(stats.total_tokens >= 11);
    }

    #[test]
    fn search_returns_every_match_and_labels_the_display_bound() {
        let (_tempdir, conn) = temp_connection();
        let total = SEARCH_DISPLAY_LIMIT + 1;
        for index in 0..total {
            save_session(
                &conn,
                &format!("release-{index:03}"),
                &format!("Release notes {index}"),
                "fixture-session-model",
                "/",
                "",
            )
            .unwrap();
        }

        let results = search_sessions(&conn, "release").unwrap();
        assert_eq!(results.len(), total);
        assert!(results.iter().any(|summary| summary.id == "release-000"));

        assert_eq!(search_overflow_notice(SEARCH_DISPLAY_LIMIT), None);
        let notice = search_overflow_notice(results.len()).unwrap();
        assert!(
            notice.contains(&format!(
                "{SEARCH_DISPLAY_LIMIT} most recently updated of {total}"
            )),
            "{notice}"
        );
    }

    #[test]
    fn an_archived_session_leaves_every_listing_and_stays_findable_by_search() {
        use crate::runtime::session_control::ManagedSessionStore;

        let (_tempdir, conn) = temp_connection();
        save_session(&conn, "kept", "Release notes", "", "/", "").unwrap();
        save_message(&conn, "kept", &Message::text("user", "draft the notes"), 3).unwrap();
        save_session(&conn, "shelved", "Importer spike", "", "/", "").unwrap();
        save_message(
            &conn,
            "shelved",
            &Message::text("user", "retry the importer"),
            3,
        )
        .unwrap();
        let store = ManagedSessionStore::new(conn.base_dir.clone());
        store
            .archive(ManagedSessionReference::SessionId("shelved".into()))
            .expect("archive");

        let history: Vec<String> = list_sessions(&conn, 10)
            .unwrap()
            .into_iter()
            .map(|summary| summary.id)
            .collect();
        assert_eq!(history, vec!["kept".to_string()]);
        let offered: Vec<String> = store
            .list_active()
            .unwrap()
            .into_iter()
            .map(|summary| summary.session_id)
            .collect();
        assert_eq!(offered, vec!["kept".to_string()]);
        assert_eq!(
            store.list().unwrap().len(),
            2,
            "archiving deleted a session"
        );
        let latest = resolve_reference_path(&conn.base_dir, "latest").expect("latest");
        assert!(
            latest.to_string_lossy().contains("kept"),
            "latest resolved to an archived session: {}",
            latest.display()
        );

        let found = search_sessions(&conn, "importer").unwrap();
        let shelved = found
            .iter()
            .find(|summary| summary.id == "shelved")
            .expect("an archived session must stay searchable");
        assert!(shelved.archived);
        assert_eq!(shelved.display_title(), "Importer spike (archived)");
        assert!(format_session_list(&found).contains("Importer spike (archived)"));

        store
            .unarchive(ManagedSessionReference::SessionId("shelved".into()))
            .expect("unarchive");
        assert_eq!(list_sessions(&conn, 10).unwrap().len(), 2);
    }

    #[test]
    fn archiving_a_session_leaves_the_work_it_did_in_the_checkout_and_in_its_record() {
        use crate::runtime::session::{ManagedSessionFileChange, ManagedSessionFileChangeKind};
        use crate::runtime::session_control::ManagedSessionStore;

        let (_tempdir, conn) = temp_connection();
        let checkout = tempdir().unwrap();
        let edited = checkout.path().join("importer.rs");
        fs::write(&edited, "fn import() {}\n").unwrap();
        let mut session = ManagedSession::new("worked", Utc::now());
        session.workspace_root = Some(checkout.path().to_path_buf());
        session.file_changes.push(ManagedSessionFileChange {
            path: edited.clone(),
            kind: ManagedSessionFileChangeKind::Modified,
            tool: "edit_file".into(),
            tool_call_id: "call-1".into(),
            changed_at: Utc::now(),
            reason: None,
        });
        let store = ManagedSessionStore::new(conn.base_dir.clone());
        store.save(&session).expect("save");

        store
            .archive(ManagedSessionReference::SessionId("worked".into()))
            .expect("archive");

        assert_eq!(fs::read_to_string(&edited).unwrap(), "fn import() {}\n");
        let archived = store
            .load(ManagedSessionReference::SessionId("worked".into()))
            .expect("load archived");
        assert!(archived.archived_at.is_some());
        assert_eq!(archived.file_changes, session.file_changes);
        assert_eq!(archived.workspace_root, session.workspace_root);
    }

    #[test]
    fn search_normalizes_github_pull_request_urls_and_shorthand() {
        let (_tempdir, conn) = temp_connection();
        save_session(&conn, "pr-shorthand", "Review follow-up", "claude", "/", "").unwrap();
        save_message(
            &conn,
            "pr-shorthand",
            &Message::text("user", "Continue the acme/widgets#417 review"),
            8,
        )
        .unwrap();
        save_session(&conn, "other-repo", "Unrelated review", "claude", "/", "").unwrap();
        save_message(
            &conn,
            "other-repo",
            &Message::text("user", "Review other/widgets#417"),
            8,
        )
        .unwrap();
        save_session(&conn, "pr-url", "URL review", "claude", "/", "").unwrap();
        save_message(
            &conn,
            "pr-url",
            &Message::text(
                "assistant",
                "Opened https://github.com/Acme/Widgets/pull/418 for review.",
            ),
            8,
        )
        .unwrap();

        let from_url = search_sessions(
            &conn,
            "https://github.com/acme/widgets/pull/417/files?diff=split",
        )
        .unwrap();
        assert_eq!(
            from_url
                .iter()
                .map(|session| session.id.as_str())
                .collect::<Vec<_>>(),
            vec!["pr-shorthand"]
        );

        let from_shorthand = search_sessions(&conn, "acme/widgets#418").unwrap();
        assert_eq!(
            from_shorthand
                .iter()
                .map(|session| session.id.as_str())
                .collect::<Vec<_>>(),
            vec!["pr-url"]
        );
    }

    #[test]
    fn format_date_only_uses_real_calendar_dates() {
        let timestamp = chrono::Utc
            .with_ymd_and_hms(2024, 2, 29, 12, 0, 0)
            .unwrap()
            .timestamp_millis();

        assert_eq!(format_date_only(timestamp), "2024-02-29");
    }

    #[test]
    fn migrate_json_conversations_imports_managed_sessions() {
        let (tempdir, conn) = temp_connection();
        let conversations_dir = tempdir.path().join("conversations");
        fs::create_dir_all(&conversations_dir).unwrap();
        fs::write(
            conversations_dir.join("legacy.json"),
            serde_json::json!({
                "id": "legacy-session",
                "title": "Legacy",
                "model": "claude",
                "messages": [
                    { "role": "user", "content": "Hello" },
                    { "role": "assistant", "content": "Hi" }
                ]
            })
            .to_string(),
        )
        .unwrap();

        let imported = migrate_json_conversations(&conn, &conversations_dir).unwrap();
        assert_eq!(
            imported,
            MigrationReport {
                resumable: 0,
                history_only: 1
            }
        );
        assert_eq!(list_sessions(&conn, 10).unwrap()[0].id, "legacy-session");
        assert!(
            imported.message().contains("cannot be resumed"),
            "{}",
            imported.message()
        );
        let session = load_managed_session_from_path(
            &find_session_path(&conn.base_dir, "legacy-session").unwrap(),
        )
        .unwrap();
        assert!(session.require_routing_authority().is_err());
    }

    #[test]
    fn a_migrated_conversation_that_ran_on_this_device_can_be_resumed() {
        let (tempdir, conn) = temp_connection();
        let conversations_dir = tempdir.path().join("conversations");
        fs::create_dir_all(&conversations_dir).unwrap();
        fs::write(
            conversations_dir.join("on-device.json"),
            serde_json::json!({
                "id": "on-device",
                "title": "Local work",
                "model": "fixture-local-model:latest",
                "messages": [
                    { "role": "user", "content": "Hello" },
                    { "role": "assistant", "content": "Hi" }
                ]
            })
            .to_string(),
        )
        .unwrap();

        let report = migrate_json_conversations(&conn, &conversations_dir).unwrap();

        assert_eq!(report.resumable, 1);
        assert_eq!(report.history_only, 0);
        let session =
            ManagedSession::load_from_path(find_session_path(&conn.base_dir, "on-device").unwrap())
                .unwrap();
        let model = session.require_model().unwrap();
        let authority = session.require_routing_authority().unwrap();
        assert_eq!(
            authority.privacy_mode,
            crate::platform::runtime::session::PrivacyMode::Local
        );
        crate::agent::resolve_persisted_session_provider(model, authority, "on-device")
            .expect("the resumed session's provider matches its model and boundary");
    }

    #[test]
    fn copies_kept_when_two_processes_saved_a_session_are_named_in_the_listing() {
        let (_tempdir, conn) = temp_connection();
        save_session(&conn, "shared", "Two terminals", "", "/", "").unwrap();
        save_message(&conn, "shared", &Message::text("user", "mine"), 0).unwrap();
        let path = find_session_path(&conn.base_dir, "shared").unwrap();
        let mut first = load_managed_session_from_path(&path).unwrap();
        let mut second = load_managed_session_from_path(&path).unwrap();
        first.push_message(Message::text("assistant", "from the first terminal"));
        first.save_to_path(&path).unwrap();
        second.push_message(Message::text("assistant", "from the second terminal"));
        second.save_to_path(&path).unwrap();

        let copies = kept_copies(&conn, "shared");
        assert_eq!(copies.len(), 1, "{copies:?}");
        let kept = ManagedSession::load_from_path(&copies[0]).unwrap();
        assert!(kept
            .messages
            .iter()
            .any(|message| message.text_content() == "from the first terminal"));

        let listing =
            format_session_list_with_kept_copies(&conn, &list_sessions(&conn, 10).unwrap());
        let copy = copies[0].to_string_lossy();
        assert!(listing.contains(&*copy), "{listing}");
        assert!(listing.contains("agi --resume"), "{listing}");
        assert!(kept_copies_notice(&conn, "shared").is_some_and(|notice| notice.contains(&*copy)));
        assert_eq!(kept_copies_notice(&conn, "unrelated"), None);
        assert!(!format_session_list(&list_sessions(&conn, 10).unwrap()).contains("agi --resume"));
    }

    #[test]
    fn the_latest_session_of_a_folder_ignores_newer_sessions_of_other_folders() {
        let (_tempdir, conn) = temp_connection();
        let here = tempdir().unwrap();
        let elsewhere = tempdir().unwrap();
        save_session(&conn, "here", "", "", &here.path().to_string_lossy(), "").unwrap();
        save_message(&conn, "here", &Message::text("user", "work here"), 0).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        save_session(
            &conn,
            "elsewhere",
            "",
            "",
            &elsewhere.path().to_string_lossy(),
            "",
        )
        .unwrap();
        save_message(&conn, "elsewhere", &Message::text("user", "work there"), 0).unwrap();

        assert_eq!(
            latest_session_in_folder(&conn, here.path())
                .unwrap()
                .as_deref(),
            Some("here")
        );
        let empty = tempdir().unwrap();
        assert_eq!(latest_session_in_folder(&conn, empty.path()).unwrap(), None);
    }

    #[test]
    fn latest_is_the_same_unarchived_project_session_in_both_session_modules() {
        use crate::runtime::session_control::ManagedSessionStore;

        let (_tempdir, conn) = temp_connection();
        let repository = tempdir().unwrap();
        fs::create_dir_all(repository.path().join(".git")).unwrap();
        let subfolder = repository.path().join("apps").join("cli");
        fs::create_dir_all(&subfolder).unwrap();
        let store = ManagedSessionStore::new(conn.base_dir.clone());
        let seed = |id: &str, minute: u32, archived: bool| {
            let at = Utc.with_ymd_and_hms(2026, 11, 18, 8, minute, 0).unwrap();
            let mut session =
                ManagedSession::with_messages(id.to_string(), at, vec![Message::text("user", id)]);
            session.workspace_root = Some(subfolder.clone());
            if archived {
                session.archived_at = Some(at);
            }
            store.save(&session).unwrap();
        };
        seed("live", 1, false);
        seed("shelved", 2, true);

        let resolved = store.resolve(ManagedSessionReference::Latest).unwrap();
        assert_eq!(resolved.summary.session_id, "live");
        let path = resolve_reference_path(&conn.base_dir, "latest").unwrap();
        assert!(
            path.to_string_lossy().contains("live"),
            "{}",
            path.display()
        );
        let continued = crate::runtime::session_control::latest_project_session_in(
            &conn.base_dir,
            repository.path(),
        )
        .unwrap()
        .expect("a session of this repository");
        assert_eq!(continued.summary.session_id, "live");
        assert_eq!(
            latest_session_in_folder(&conn, &subfolder)
                .unwrap()
                .as_deref(),
            Some("live")
        );

        seed("fresh", 3, false);
        store.unarchive(ManagedSessionReference::Latest).unwrap();
        let restored = store
            .resolve(ManagedSessionReference::SessionId("shelved".into()))
            .unwrap();
        assert!(
            restored.summary.archived_at.is_none(),
            "unarchive latest must restore the newest archived session"
        );
    }

    #[test]
    fn a_session_saved_with_only_a_metadata_folder_is_still_found_in_that_folder() {
        let (_tempdir, conn) = temp_connection();
        let repository = tempdir().unwrap();
        fs::create_dir_all(repository.path().join(".git")).unwrap();
        let subfolder = repository.path().join("apps").join("cli");
        fs::create_dir_all(&subfolder).unwrap();
        save_session(
            &conn,
            "before-roots",
            "",
            "",
            &subfolder.to_string_lossy(),
            "",
        )
        .unwrap();
        let saved =
            crate::runtime::session_control::ManagedSessionStore::new(conn.base_dir.clone())
                .resolve(ManagedSessionReference::SessionId("before-roots".into()))
                .unwrap();
        assert!(saved.summary.workspace_root.is_none());

        assert_eq!(
            latest_session_in_folder(&conn, &subfolder)
                .unwrap()
                .as_deref(),
            Some("before-roots")
        );
        assert_eq!(
            latest_session_in_folder(&conn, repository.path()).unwrap(),
            None
        );
        let elsewhere = tempdir().unwrap();
        assert_eq!(
            latest_session_in_folder(&conn, elsewhere.path()).unwrap(),
            None
        );
    }

    #[test]
    fn the_patch_session_of_a_folder_is_never_one_from_a_sibling_folder_of_the_repository() {
        use crate::runtime::session_control::ManagedSessionStore;

        let (_tempdir, conn) = temp_connection();
        let repository = tempdir().unwrap();
        fs::create_dir_all(repository.path().join(".git")).unwrap();
        let folder_a = repository.path().join("a");
        let folder_b = repository.path().join("b");
        fs::create_dir_all(&folder_a).unwrap();
        fs::create_dir_all(&folder_b).unwrap();
        let store = ManagedSessionStore::new(conn.base_dir.clone());
        for (id, root, minute) in [("in-a", &folder_a, 1), ("in-b", &folder_b, 2)] {
            let at = Utc.with_ymd_and_hms(2026, 11, 18, 9, minute, 0).unwrap();
            let mut session =
                ManagedSession::with_messages(id.to_string(), at, vec![Message::text("user", id)]);
            session.workspace_root = Some(root.clone());
            store.save(&session).unwrap();
        }

        assert_eq!(
            latest_session_in_folder(&conn, &folder_a)
                .unwrap()
                .as_deref(),
            Some("in-a")
        );
        let continued =
            crate::runtime::session_control::latest_project_session_in(&conn.base_dir, &folder_a)
                .unwrap()
                .expect("a session of this repository");
        assert_eq!(continued.summary.session_id, "in-b");
    }

    #[test]
    fn the_latest_session_of_a_folder_is_the_newest_whether_it_has_a_root_or_only_a_metadata_folder(
    ) {
        use crate::runtime::session_control::ManagedSessionStore;

        let (_tempdir, conn) = temp_connection();
        let store = ManagedSessionStore::new(conn.base_dir.clone());
        let save_with_root = |id: &str, root: &Path, at: chrono::DateTime<Utc>, archived: bool| {
            let mut session =
                ManagedSession::with_messages(id.to_string(), at, vec![Message::text("user", id)]);
            session.workspace_root = Some(root.to_path_buf());
            if archived {
                session.archived_at = Some(at);
            }
            store.save(&session).unwrap();
        };
        let save_metadata_only = |id: &str, folder: &Path| {
            save_session(&conn, id, "", "", &folder.to_string_lossy(), "").unwrap();
        };
        let now = Utc::now();

        let legacy_newer = tempdir().unwrap();
        save_with_root(
            "rooted-older",
            legacy_newer.path(),
            now - chrono::Duration::hours(1),
            false,
        );
        save_metadata_only("legacy-newer", legacy_newer.path());
        save_with_root(
            "archived-newest",
            legacy_newer.path(),
            now + chrono::Duration::hours(2),
            true,
        );
        assert_eq!(
            latest_session_in_folder(&conn, legacy_newer.path())
                .unwrap()
                .as_deref(),
            Some("legacy-newer")
        );

        let rooted_newer = tempdir().unwrap();
        save_metadata_only("legacy-older", rooted_newer.path());
        save_with_root(
            "rooted-newer",
            rooted_newer.path(),
            now + chrono::Duration::hours(1),
            false,
        );
        save_with_root(
            "archived-newer",
            rooted_newer.path(),
            now + chrono::Duration::hours(2),
            true,
        );
        assert_eq!(
            latest_session_in_folder(&conn, rooted_newer.path())
                .unwrap()
                .as_deref(),
            Some("rooted-newer")
        );
    }

    fn write_legacy_conversation(dir: &Path, id: &str, turns: &[(&str, &str)]) {
        fs::create_dir_all(dir).unwrap();
        let messages: Vec<_> = turns
            .iter()
            .map(|(role, content)| serde_json::json!({ "role": role, "content": content }))
            .collect();
        fs::write(
            dir.join(format!("{id}.json")),
            serde_json::json!({ "id": id, "title": "Legacy", "messages": messages }).to_string(),
        )
        .unwrap();
    }

    fn turn_texts(conn: &Connection, id: &str) -> Vec<(String, String)> {
        load_session(conn, id)
            .unwrap()
            .into_iter()
            .map(|message| (message.role.clone(), message.text_content()))
            .collect()
    }

    #[test]
    fn rerunning_the_migration_completes_an_interrupted_import() {
        let (tempdir, conn) = temp_connection();
        let conversations_dir = tempdir.path().join("conversations");
        let turns = [("user", "Hello"), ("assistant", "Hi"), ("user", "Bye")];
        write_legacy_conversation(&conversations_dir, "interrupted", &turns);
        save_session(&conn, "interrupted", "Legacy", "", "", "").unwrap();
        save_message(&conn, "interrupted", &Message::text("user", "Hello"), 0).unwrap();

        let imported = migrate_json_conversations(&conn, &conversations_dir).unwrap();

        assert_eq!(
            imported.imported(),
            1,
            "a prefix left by an interrupted run is not a finished import"
        );
        assert_eq!(
            turn_texts(&conn, "interrupted"),
            turns
                .iter()
                .map(|(role, text)| (role.to_string(), text.to_string()))
                .collect::<Vec<_>>()
        );
        assert_eq!(
            migrate_json_conversations(&conn, &conversations_dir)
                .unwrap()
                .imported(),
            0,
            "a completed import is not imported twice"
        );
        assert_eq!(turn_texts(&conn, "interrupted").len(), 3);
    }

    #[test]
    fn the_migration_never_rewrites_a_destination_with_its_own_turns() {
        let (tempdir, conn) = temp_connection();
        let conversations_dir = tempdir.path().join("conversations");
        write_legacy_conversation(
            &conversations_dir,
            "continued",
            &[("user", "Hello"), ("assistant", "Hi"), ("user", "Bye")],
        );
        save_session(&conn, "continued", "Legacy", "", "", "").unwrap();
        save_message(&conn, "continued", &Message::text("user", "Hello"), 0).unwrap();
        save_message(
            &conn,
            "continued",
            &Message::text("user", "local follow-up"),
            0,
        )
        .unwrap();

        assert_eq!(
            migrate_json_conversations(&conn, &conversations_dir)
                .unwrap()
                .imported(),
            0
        );
        assert_eq!(
            turn_texts(&conn, "continued"),
            vec![
                ("user".to_string(), "Hello".to_string()),
                ("user".to_string(), "local follow-up".to_string()),
            ]
        );
    }

    #[test]
    fn cli_surface_is_developer_session_not_synced_app() {
        use agiworkforce_protocol::projects::ProjectSourceSurface;
        // Locked rule: CLI must not sync consumer chat history.
        // ProjectSourceSurface::Cli must be a developer-session surface, never
        // a synced-app surface (Web/Desktop/Mobile).
        assert!(ProjectSourceSurface::Cli.is_developer_session_surface());
        assert!(!ProjectSourceSurface::Cli.is_synced_app_surface());
    }
}
