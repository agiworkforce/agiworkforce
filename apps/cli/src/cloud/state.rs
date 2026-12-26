//! Per-account sync bookkeeping: pull cursors and the last server version this
//! device saw for every record it has pushed.
//!
//! The file is a cache, never the record of truth. Losing it costs a full
//! re-pull and a re-push that the hosted side treats as idempotent; it never
//! loses a local conversation, project or memory.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

pub const INITIAL_CURSOR: &str = "0";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SyncSection {
    #[serde(default = "initial_cursor")]
    pub cursor: String,
    #[serde(default)]
    pub versions: BTreeMap<String, String>,
}

/// Hand-written so an unset cursor is the hosted "from the beginning" value and
/// never an empty string, which every sync endpoint rejects.
impl Default for SyncSection {
    fn default() -> Self {
        Self {
            cursor: initial_cursor(),
            versions: BTreeMap::new(),
        }
    }
}

fn initial_cursor() -> String {
    INITIAL_CURSOR.to_string()
}

impl SyncSection {
    /// The base version to send for `id`: the version this device last saw, or
    /// `0`, which the hosted side reads as "insert this record".
    pub fn base_version(&self, id: &str) -> String {
        self.versions
            .get(id)
            .cloned()
            .unwrap_or_else(initial_cursor)
    }

    pub fn record(&mut self, id: &str, server_version: &str) {
        self.versions
            .insert(id.to_string(), server_version.to_string());
    }

    fn take_changes(&mut self, before: &Self, after: &Self) {
        if after.cursor != before.cursor {
            self.cursor.clone_from(&after.cursor);
        }
        self.versions
            .retain(|id, _| after.versions.contains_key(id) || !before.versions.contains_key(id));
        for (id, version) in &after.versions {
            if before.versions.get(id) != Some(version) {
                self.record(id, version);
            }
        }
    }

    pub fn advance(&mut self, cursor: &str) {
        if version_greater(cursor, &self.cursor) {
            self.cursor = cursor.to_string();
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct SyncState {
    #[serde(default)]
    pub owner: String,
    #[serde(default)]
    pub conversations: SyncSection,
    #[serde(default)]
    pub messages: SyncSection,
    #[serde(default)]
    pub projects: SyncSection,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub projects_scope: Option<String>,
    #[serde(default)]
    pub memories: SyncSection,
}

impl SyncState {
    /// Load the state for `owner`. State belonging to a different account is
    /// discarded rather than reused: its versions describe rows this account
    /// cannot see.
    pub fn load(config_dir: &Path, owner: &str) -> Self {
        let path = state_path(config_dir);
        let loaded = std::fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<SyncState>(&raw).ok());
        match loaded {
            Some(state) if state.owner == owner => state,
            _ => SyncState {
                owner: owner.to_string(),
                ..SyncState::default()
            },
        }
    }

    /// Write what changed since `loaded`. A sync waits for the network while
    /// another chat's, or another program's, writes this file, so the whole of
    /// it is not this one's to write back.
    pub fn save_changes(&self, loaded: &SyncState, config_dir: &Path) -> std::io::Result<()> {
        if self == loaded {
            return Ok(());
        }
        let _lock = lock_beside(&state_path(config_dir))?;
        let mut current = Self::load(config_dir, &self.owner);
        for (section, before, after) in [
            (
                &mut current.conversations,
                &loaded.conversations,
                &self.conversations,
            ),
            (&mut current.messages, &loaded.messages, &self.messages),
            (&mut current.projects, &loaded.projects, &self.projects),
            (&mut current.memories, &loaded.memories, &self.memories),
        ] {
            section.take_changes(before, after);
        }
        if self.projects_scope != loaded.projects_scope {
            current.projects_scope.clone_from(&self.projects_scope);
        }
        current.save(config_dir)
    }

    pub fn save(&self, config_dir: &Path) -> std::io::Result<()> {
        let path = state_path(config_dir);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let serialized = serde_json::to_string_pretty(self)
            .map_err(|error| std::io::Error::other(error.to_string()))?;
        let temp = path.with_extension("json.tmp");
        std::fs::write(&temp, serialized)?;
        std::fs::rename(&temp, &path)
    }
}

/// Wait for, and take, the lock that goes with the file at `path`. It is held
/// until the answer is dropped.
pub(super) fn lock_beside(path: &Path) -> std::io::Result<std::fs::File> {
    let path = path.with_extension("lock");
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let lock = std::fs::File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(path)?;
    lock.lock()?;
    Ok(lock)
}

pub fn pull_frontier(section: &SyncSection, cached_through: Option<&str>) -> String {
    let cached_through = cached_through.unwrap_or(INITIAL_CURSOR);
    if version_greater(&section.cursor, cached_through) {
        cached_through.to_string()
    } else {
        section.cursor.clone()
    }
}

pub fn state_path(config_dir: &Path) -> PathBuf {
    config_dir.join("cloud").join("sync-state.json")
}

/// Compare two hosted `server_version` values, which are bigints carried as
/// decimal strings and so cannot be compared lexically.
pub fn version_greater(a: &str, b: &str) -> bool {
    let left = a.trim_start_matches('0');
    let right = b.trim_start_matches('0');
    if left.len() != right.len() {
        return left.len() > right.len();
    }
    left > right
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_unseen_record_pushes_as_an_insert() {
        let section = SyncSection::default();
        assert_eq!(section.base_version("anything"), INITIAL_CURSOR);
    }

    #[test]
    fn two_syncs_at_once_keep_what_each_of_them_learned() {
        let dir = tempfile::tempdir().unwrap();
        let mut first = SyncState::load(dir.path(), "me");
        first.conversations.record("kept", "1");
        first.conversations.record("forgotten", "1");
        first.projects.advance("5");
        first.save(dir.path()).unwrap();

        let loaded = SyncState::load(dir.path(), "me");
        let (mut one, mut other) = (loaded.clone(), loaded.clone());
        one.conversations.record("new chat", "7");
        one.conversations.versions.remove("forgotten");
        other.messages.record("row", "8");
        other.conversations.record("kept", "9");
        one.save_changes(&loaded, dir.path()).unwrap();
        other.save_changes(&loaded, dir.path()).unwrap();

        let both = SyncState::load(dir.path(), "me");
        assert_eq!(both.conversations.base_version("new chat"), "7");
        assert_eq!(both.conversations.base_version("kept"), "9");
        assert_eq!(both.conversations.base_version("forgotten"), INITIAL_CURSOR);
        assert_eq!(both.messages.base_version("row"), "8");
        assert_eq!(both.projects.cursor, "5");
    }

    #[test]
    fn a_seen_record_pushes_the_version_the_server_returned() {
        let mut section = SyncSection::default();
        section.record("a", "42");
        assert_eq!(section.base_version("a"), "42");
    }

    #[test]
    fn versions_compare_as_numbers_not_as_text() {
        assert!(version_greater("100", "99"));
        assert!(!version_greater("99", "100"));
        assert!(version_greater(
            "9223372036854775807",
            "9223372036854775806"
        ));
        assert!(!version_greater("7", "7"));
        assert!(version_greater("0007", "6"));
    }

    #[test]
    fn an_unset_cursor_is_the_hosted_beginning_not_an_empty_string() {
        assert_eq!(SyncSection::default().cursor, INITIAL_CURSOR);
        let state = SyncState::default();
        for cursor in [
            &state.conversations.cursor,
            &state.messages.cursor,
            &state.projects.cursor,
            &state.memories.cursor,
        ] {
            assert_eq!(cursor.as_str(), INITIAL_CURSOR);
        }
    }

    #[test]
    fn a_cursor_never_moves_backwards() {
        let mut section = SyncSection::default();
        section.advance("30");
        section.advance("12");
        assert_eq!(section.cursor, "30");
    }

    #[test]
    fn state_from_another_account_is_not_reused() {
        let dir = tempfile::tempdir().expect("temp dir");
        let mut mine = SyncState::load(dir.path(), "user_a");
        mine.memories.record("m1", "5");
        mine.memories.advance("5");
        mine.save(dir.path()).expect("save");

        let same = SyncState::load(dir.path(), "user_a");
        assert_eq!(same.memories.base_version("m1"), "5");

        let other = SyncState::load(dir.path(), "user_b");
        assert_eq!(other.memories.base_version("m1"), INITIAL_CURSOR);
        assert_eq!(other.memories.cursor, INITIAL_CURSOR);
    }

    #[test]
    fn a_corrupt_state_file_starts_clean_instead_of_failing() {
        let dir = tempfile::tempdir().expect("temp dir");
        std::fs::create_dir_all(dir.path().join("cloud")).expect("dir");
        std::fs::write(state_path(dir.path()), "{ not json").expect("write");
        let state = SyncState::load(dir.path(), "user_a");
        assert_eq!(state.owner, "user_a");
        assert_eq!(state.conversations.cursor, INITIAL_CURSOR);
    }

    #[test]
    fn a_pull_resumes_from_what_the_durable_cache_holds() {
        let mut section = SyncSection::default();
        section.advance("11");
        assert_eq!(pull_frontier(&section, Some("10")), "10");
        assert_eq!(pull_frontier(&section, Some("11")), "11");
        assert_eq!(pull_frontier(&section, Some("12")), "11");
        assert_eq!(pull_frontier(&section, None), INITIAL_CURSOR);
    }
}
