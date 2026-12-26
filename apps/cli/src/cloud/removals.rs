//! What is still to leave the account, written down so that a removal goes on
//! after the program that began it was closed.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use futures_util::FutureExt;
use tokio::sync::Notify;

use super::chat::{self, REMOVALS_PER_SYNC};
use super::client::CloudClient;
use crate::config::CliConfig;
use crate::platform::runtime::account_copy::TakenBack;
use crate::platform::runtime::session::PrivacyMode;

/// How often what did not get through is asked for again, and how many times
/// in a row without getting anywhere before it is left for the next start.
const INTERVAL: Duration = Duration::from_secs(60);
const TRIES: usize = 10;

/// The rows of each conversation, by its id.
type Chats = BTreeMap<String, Vec<TakenBack>>;

fn list_path(config_dir: &Path) -> PathBuf {
    super::cloud_dir(config_dir).join("removals.json")
}

/// What waits to leave the account of `owner`.
pub(super) fn waiting(config_dir: &Path, owner: &str) -> Chats {
    let mut accounts: BTreeMap<String, Chats> = super::read_cache(&list_path(config_dir));
    accounts.remove(owner).unwrap_or_default()
}

fn change(config_dir: &Path, owner: &str, change: impl FnOnce(&mut Chats)) -> std::io::Result<()> {
    let path = list_path(config_dir);
    let _lock = super::state::lock_beside(&path)?;
    let mut accounts: BTreeMap<String, Chats> = super::read_cache(&path);
    let chats = accounts.entry(owner.to_string()).or_default();
    let before = chats.clone();
    change(chats);
    if *chats == before {
        return Ok(());
    }
    accounts.retain(|_, chats| !chats.is_empty());
    super::write_cache(&path, &accounts)
}

pub(super) fn note(
    config_dir: &Path,
    owner: &str,
    conversation_id: &str,
    rows: Vec<TakenBack>,
) -> std::io::Result<()> {
    change(config_dir, owner, |chats| {
        let kept = chats.entry(conversation_id.to_string()).or_default();
        for row in rows {
            if !kept.iter().any(|other| other.id == row.id) {
                kept.push(row);
            }
        }
    })
}

pub(super) fn settled(
    config_dir: &Path,
    owner: &str,
    conversation_id: &str,
    rows: &[String],
) -> std::io::Result<()> {
    change(config_dir, owner, |chats| {
        if let Some(kept) = chats.get_mut(conversation_id) {
            kept.retain(|row| !rows.contains(&row.id));
            if kept.is_empty() {
                chats.remove(conversation_id);
            }
        }
    })
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum Round {
    /// Nothing waits, or nothing that may be asked for.
    Done,
    /// It got further, and there is more.
    Moved,
    /// The account did not answer.
    Stopped,
}

/// Ask the account once for what waits.
///
/// A row the account must keep is not asked for again from here: the chat's
/// next sync tells the person why. Nor are the rows of a conversation the
/// account does not show, which that chat still has written down itself.
pub(super) async fn round(client: &CloudClient, config_dir: &Path) -> std::io::Result<Round> {
    let mut left = REMOVALS_PER_SYNC;
    for (conversation_id, rows) in waiting(config_dir, client.owner()) {
        if left == 0 {
            return Ok(Round::Moved);
        }
        let removal = chat::remove_messages(client, &conversation_id, &rows, left).await;
        let shown = removal.stopped_by.is_some() || !removal.settled.is_empty();
        let done = if shown {
            removal.settled
        } else {
            rows.iter().map(|row| row.id.clone()).collect()
        };
        left = left.saturating_sub(done.len());
        settled(config_dir, client.owner(), &conversation_id, &done)?;
        match removal.stopped_by {
            Some(error) if error.is_boundary() => return Ok(Round::Done),
            Some(_) => return Ok(Round::Stopped),
            None => {}
        }
    }
    Ok(if waiting(config_dir, client.owner()).is_empty() {
        Round::Done
    } else {
        Round::Moved
    })
}

static RUNNING: AtomicBool = AtomicBool::new(false);
static ASKED: Notify = Notify::const_new();

/// Work through what waits without anyone waiting for it. One task does this in
/// a program, however many chats ask, so that a long rewind stays inside the
/// rate the account allows.
pub(super) fn start(privacy: PrivacyMode) {
    let Ok(runtime) = tokio::runtime::Handle::try_current() else {
        return;
    };
    ASKED.notify_one();
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    runtime.spawn(async move {
        loop {
            work(privacy).await;
            RUNNING.store(false, Ordering::SeqCst);
            // Someone may have asked between the last look and the line above.
            if ASKED.notified().now_or_never().is_none() || RUNNING.swap(true, Ordering::SeqCst) {
                return;
            }
        }
    });
}

/// Whether this program is working through the list. A chat's own sync then
/// leaves its removals alone, or both together would ask for more in a minute
/// than the account allows.
pub(super) fn is_running() -> bool {
    RUNNING.load(Ordering::SeqCst)
}

async fn work(privacy: PrivacyMode) {
    let Ok(config_dir) = CliConfig::config_dir() else {
        return;
    };
    let mut tries = 0;
    while tries < TRIES {
        ASKED.notified().now_or_never();
        let Ok(client) = CloudClient::connect(privacy) else {
            return;
        };
        match round(&client, &config_dir).await {
            Ok(Round::Done) => return,
            Ok(Round::Moved) => {
                tries = 0;
                // This minute's share is used, whoever asks for more.
                tokio::time::sleep(INTERVAL).await;
                continue;
            }
            Ok(Round::Stopped) => tries += 1,
            Err(error) => {
                tracing::warn!("could not keep track of messages to remove: {error}");
                return;
            }
        }
        tokio::select! {
            () = tokio::time::sleep(INTERVAL) => {}
            () = ASKED.notified() => {}
        }
    }
}
