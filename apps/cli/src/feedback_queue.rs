//! Reports `/bug` and `/feedback` could not deliver. Each waits in a file only
//! this user can read until the account that wrote it starts a Managed session.

use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::cloud::feedback::{post, refuses_the_report, sent_time, FeedbackReport};
use crate::cloud::CloudClient;
use crate::config::CliConfig;
use crate::platform::runtime::session::PrivacyMode;

const QUEUE_DIR: &str = "unsent-feedback";
const SEND_LOCK_FILE: &str = ".send.lock";
const WAITING_SUFFIX: &str = ".json";
/// Ends the name of a report the server refused for good. It is kept for the
/// person to read and is never sent again.
const REFUSED_SUFFIX: &str = ".refused.json";
pub(crate) const MAX_SAVED_REPORTS: usize = 20;
pub(crate) const MAX_AGE_DAYS: i64 = 14;
/// What a client reports as its account when the token names none. Two such
/// tokens can belong to two people, so nothing is saved or sent for it.
const UNNAMED_ACCOUNT: &str = "unknown";

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct SavedReport {
    account: String,
    deployment: String,
    pub(crate) report: FeedbackReport,
}

impl SavedReport {
    pub(crate) fn of(client: &CloudClient, report: &FeedbackReport) -> Self {
        Self {
            account: client.owner().to_string(),
            deployment: client.base().to_string(),
            report: report.clone(),
        }
    }

    fn read(path: &Path) -> Option<Self> {
        serde_json::from_slice(&std::fs::read(path).ok()?).ok()
    }

    fn belongs_to(&self, client: &CloudClient) -> bool {
        self.account == client.owner() && self.deployment == client.base()
    }

    pub(crate) fn repeats(&self, client: &CloudClient, report: &FeedbackReport) -> bool {
        self.belongs_to(client) && self.report.says_the_same_as(report)
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum SaveOutcome {
    Saved,
    Full,
}

pub(crate) fn queue_dir(config_root: &Path) -> PathBuf {
    config_root.join(QUEUE_DIR)
}

fn file_name(dated: i64, id: &str, suffix: &str) -> String {
    format!("{dated}-{id}{suffix}")
}

/// The time and the report id in a name [`file_name`] made with `suffix`.
fn named(path: &Path, suffix: &str) -> Option<(i64, String)> {
    let stem = path.file_name()?.to_str()?.strip_suffix(suffix)?;
    let (dated, id) = stem.split_once('-')?;
    uuid::Uuid::parse_str(id).ok()?;
    Some((dated.parse().ok()?, id.to_string()))
}

fn dated_files(dir: &Path, suffix: &str) -> Vec<(i64, PathBuf)> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut files: Vec<(i64, PathBuf)> = entries
        .filter_map(|entry| {
            let path = entry.ok()?.path();
            Some((named(&path, suffix)?.0, path))
        })
        .collect();
    files.sort();
    files
}

/// Every report file that waits to be sent, oldest first.
fn report_files(dir: &Path) -> Vec<(i64, PathBuf)> {
    dated_files(dir, WAITING_SUFFIX)
}

fn oldest_kept(now: DateTime<Utc>) -> i64 {
    (now - chrono::Duration::days(MAX_AGE_DAYS)).timestamp_millis()
}

fn waiting_file(dir: &Path, report_id: &str) -> Option<PathBuf> {
    report_files(dir)
        .into_iter()
        .map(|(_, path)| path)
        .find(|path| named(path, WAITING_SUFFIX).is_some_and(|(_, id)| id == report_id))
}

/// A report dated ahead of now was written while the clock was wrong. It takes
/// today's date once, so that it ages from here and not from that day.
fn date_reports_from_the_future(dir: &Path, now: DateTime<Utc>) {
    let now = now.timestamp_millis();
    for suffix in [WAITING_SUFFIX, REFUSED_SUFFIX] {
        for (dated, path) in dated_files(dir, suffix) {
            if dated <= now {
                continue;
            }
            if let Some((_, id)) = named(&path, suffix) {
                let _ = std::fs::rename(&path, dir.join(file_name(now, &id, suffix)));
            }
        }
    }
}

/// Remove what was kept for its full time, and say so. `signed_in` is asked
/// for only when something is removed.
fn remove_expired(
    dir: &Path,
    now: DateTime<Utc>,
    signed_in: impl Fn() -> Option<String>,
) -> Vec<String> {
    let oldest = oldest_kept(now);
    let mut notices = Vec::new();
    for (suffix, what_happened) in [
        (
            WAITING_SUFFIX,
            format!("A saved report could not be sent within {MAX_AGE_DAYS} days and was removed."),
        ),
        (
            REFUSED_SUFFIX,
            format!("A refused report was kept for {MAX_AGE_DAYS} days and was removed."),
        ),
    ] {
        for (dated, path) in dated_files(dir, suffix) {
            if dated >= oldest {
                continue;
            }
            let saved = SavedReport::read(&path);
            if std::fs::remove_file(&path).is_err() {
                continue;
            }
            // Someone else signed in on this machine does not get to read it.
            let words = saved
                .filter(|saved| signed_in().is_none_or(|account| account == saved.account))
                .map(|saved| format!(" \"{}\"", saved.report.subject))
                .unwrap_or_default();
            notices.push(format!("{what_happened}{words}"));
        }
    }
    notices
}

/// Keep `report` for the account and deployment `client` is signed in to. A
/// report that already waits is written over and takes no second place.
pub(crate) fn save(
    dir: &Path,
    client: &CloudClient,
    report: &FeedbackReport,
) -> Result<SaveOutcome> {
    anyhow::ensure!(
        client.owner() != UNNAMED_ACCOUNT,
        "the signed-in account could not be identified"
    );
    let path = match waiting_file(dir, &report.report_id) {
        Some(path) => path,
        None => {
            let oldest = oldest_kept(Utc::now());
            let waiting = report_files(dir)
                .iter()
                .filter(|(dated, _)| *dated >= oldest)
                .count();
            if waiting >= MAX_SAVED_REPORTS {
                return Ok(SaveOutcome::Full);
            }
            let written = DateTime::parse_from_rfc3339(&report.occurred_at)
                .context("the report's time is unreadable")?
                .timestamp_millis();
            dir.join(file_name(written, &report.report_id, WAITING_SUFFIX))
        }
    };
    let body = serde_json::to_vec_pretty(&SavedReport::of(client, report))?;
    crate::secure_store::write_owner_only(&path, &body)?;
    Ok(SaveOutcome::Saved)
}

/// The waiting report of `client`'s account that says what `report` says.
pub(crate) fn waiting_repeat(
    dir: &Path,
    client: &CloudClient,
    report: &FeedbackReport,
) -> Option<SavedReport> {
    let oldest = oldest_kept(Utc::now());
    report_files(dir)
        .into_iter()
        .filter(|(dated, _)| *dated >= oldest)
        .filter_map(|(_, path)| SavedReport::read(&path))
        .find(|saved| saved.repeats(client, report))
}

/// Drop the copy of a report that reached the team another way.
pub(crate) fn drop_sent(dir: &Path, report_id: &str) {
    if let Some(path) = waiting_file(dir, report_id) {
        let _ = std::fs::remove_file(path);
    }
}

/// Stop sending the waiting report `report_id` and keep its words. Returns the
/// file they are in, or `None` when that report was never saved.
pub(crate) fn keep_refused(dir: &Path, report_id: &str) -> Option<PathBuf> {
    let waiting = waiting_file(dir, report_id)?;
    let refused = dir.join(file_name(
        Utc::now().timestamp_millis(),
        report_id,
        REFUSED_SUFFIX,
    ));
    match std::fs::rename(&waiting, &refused) {
        Ok(()) => Some(refused),
        Err(_) => Some(waiting),
    }
}

/// Where the words of a refused report are, for the person who wrote them.
pub(crate) fn kept_words_notice(path: &Path) -> String {
    format!(
        "It will not be sent again. Your text is kept for {MAX_AGE_DAYS} days in {}",
        path.display()
    )
}

/// Erase every report `account` left on this machine, and say how many.
pub(crate) fn erase_account(dir: &Path, account: &str) -> usize {
    [WAITING_SUFFIX, REFUSED_SUFFIX]
        .into_iter()
        .flat_map(|suffix| dated_files(dir, suffix))
        .filter(|(_, path)| {
            SavedReport::read(path).is_some_and(|saved| saved.account == account)
                && std::fs::remove_file(path).is_ok()
        })
        .count()
}

#[derive(Debug, Default, PartialEq, Eq)]
struct Delivery {
    sent: usize,
    refused: Vec<String>,
}

/// Send what `client`'s own account saved. A file is removed once its report
/// is stored and set aside once it is refused for good. Any other failure
/// leaves the rest for the next start, because the next request would meet it
/// too.
async fn deliver(dir: &Path, client: &CloudClient) -> Delivery {
    let mut delivery = Delivery::default();
    if client.owner() == UNNAMED_ACCOUNT {
        return delivery;
    }
    // Terminals opened together all start here; one of them sends.
    let Ok(lock) = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join(SEND_LOCK_FILE))
    else {
        return delivery;
    };
    if lock.try_lock().is_err() {
        return delivery;
    }
    for (dated, path) in report_files(dir) {
        let Some(mut saved) = SavedReport::read(&path) else {
            continue;
        };
        if !saved.belongs_to(client) {
            continue;
        }
        if let Some(written) = DateTime::from_timestamp_millis(dated) {
            saved.report.occurred_at = sent_time(written);
        }
        match post(client, &saved.report).await {
            Ok(()) => {
                delivery.sent += 1;
                let _ = std::fs::remove_file(path);
            }
            Err(error) if refuses_the_report(&error) => {
                let kept = keep_refused(dir, &saved.report.report_id).unwrap_or(path);
                delivery.refused.push(format!(
                    "\"{}\": {error}. {}",
                    saved.report.subject,
                    kept_words_notice(&kept)
                ));
            }
            Err(_) => break,
        }
    }
    // A process started meanwhile holds a copy of the file for a moment, and
    // closing this one alone would leave the lock with that copy.
    let _ = lock.unlock();
    delivery
}

pub(crate) fn counted(count: usize) -> String {
    match count {
        1 => "1 saved report".to_string(),
        count => format!("{count} saved reports"),
    }
}

pub(crate) fn was_or_were(count: usize) -> &'static str {
    if count == 1 {
        "was"
    } else {
        "were"
    }
}

fn delivery_notices(delivery: &Delivery) -> Vec<String> {
    let mut notices = Vec::new();
    if delivery.sent > 0 {
        notices.push(format!(
            "{} {} sent to the AGI Workforce team. Thank you.",
            counted(delivery.sent),
            was_or_were(delivery.sent)
        ));
    }
    for refused in &delivery.refused {
        notices.push(format!("A saved report was refused. {refused}"));
    }
    notices
}

async fn send_saved_in(dir: &Path, privacy: PrivacyMode) -> Vec<String> {
    let now = Utc::now();
    date_reports_from_the_future(dir, now);
    let mut notices = remove_expired(dir, now, crate::cloud::signed_in_owner);
    if report_files(dir).is_empty() {
        return notices;
    }
    // Refuses a Local or BYOK session before any request is made.
    if let Ok(client) = CloudClient::connect(privacy) {
        notices.extend(delivery_notices(&deliver(dir, &client).await));
    }
    notices
}

/// Send the reports this machine saved, in the background: a session never
/// starts later because an old report is slow to send.
pub(crate) fn send_saved(privacy: PrivacyMode) {
    let Ok(root) = CliConfig::config_dir() else {
        return;
    };
    let dir = queue_dir(&root);
    if !dir.exists() {
        return;
    }
    tokio::spawn(async move {
        for notice in send_saved_in(&dir, privacy).await {
            crate::output::print_info(&notice);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cloud::feedback::test_support::{client_for, inbox, report_written_at};
    use serde_json::json;

    fn accepted() -> (u16, serde_json::Value) {
        (200, json!({ "success": true }))
    }

    fn failing(status: u16) -> (u16, serde_json::Value) {
        (status, json!({ "error": { "message": "refused here" } }))
    }

    fn save_now(dir: &Path, client: &CloudClient, message: &str) -> FeedbackReport {
        let report = report_written_at(Utc::now(), message);
        assert_eq!(save(dir, client, &report).unwrap(), SaveOutcome::Saved);
        report
    }

    #[tokio::test]
    async fn a_saved_report_is_private_and_is_sent_unchanged_then_removed() {
        let (base, received) = inbox(vec![accepted()]).await;
        let client = client_for("account-a", &base);
        let root = tempfile::tempdir().unwrap();
        let dir = queue_dir(root.path());
        let report = save_now(&dir, &client, "it hangs");

        let files = report_files(&dir);
        assert_eq!(files.len(), 1);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode(&files[0].1), 0o600);
            assert_eq!(mode(&dir), 0o700);
        }

        assert_eq!(deliver(&dir, &client).await.sent, 1);
        assert_eq!(
            received.lock().unwrap().as_slice(),
            [serde_json::to_value(&report).unwrap()]
        );
        assert!(report_files(&dir).is_empty());
        assert_eq!(deliver(&dir, &client).await, Delivery::default());
        assert_eq!(received.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn another_account_or_deployment_never_sends_it() {
        let (base, received) = inbox(vec![accepted()]).await;
        let (elsewhere, received_elsewhere) = inbox(vec![accepted()]).await;
        let queue = tempfile::tempdir().unwrap();
        save_now(queue.path(), &client_for("account-a", &base), "it hangs");

        for stranger in [
            client_for("account-b", &base),
            client_for("account-a", &elsewhere),
        ] {
            assert_eq!(deliver(queue.path(), &stranger).await, Delivery::default());
        }
        assert!(received.lock().unwrap().is_empty());
        assert!(received_elsewhere.lock().unwrap().is_empty());
        assert_eq!(report_files(queue.path()).len(), 1);

        let owner = client_for("account-a", &base);
        assert_eq!(deliver(queue.path(), &owner).await.sent, 1);
    }

    #[tokio::test]
    async fn an_account_the_token_does_not_name_saves_and_sends_nothing() {
        let (base, received) = inbox(vec![accepted()]).await;
        let queue = tempfile::tempdir().unwrap();
        let unnamed = client_for(UNNAMED_ACCOUNT, &base);
        let report = report_written_at(Utc::now(), "it hangs");
        assert!(save(queue.path(), &unnamed, &report).is_err());
        assert_eq!(deliver(queue.path(), &unnamed).await, Delivery::default());
        assert!(received.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn a_failure_keeps_every_report_that_was_not_sent() {
        for status in [401, 403, 404, 408, 409, 425, 426, 429, 500, 503] {
            let (base, received) = inbox(vec![accepted(), failing(status), accepted()]).await;
            let client = client_for("account-a", &base);
            let queue = tempfile::tempdir().unwrap();
            for minutes in [3, 2, 1] {
                let written = Utc::now() - chrono::Duration::minutes(minutes);
                let report = report_written_at(written, &format!("{minutes} minutes ago"));
                save(queue.path(), &client, &report).unwrap();
            }
            let first = deliver(queue.path(), &client).await;
            assert_eq!((first.sent, first.refused.len()), (1, 0), "{status}");
            assert_eq!(received.lock().unwrap().len(), 2, "{status}");
            assert_eq!(report_files(queue.path()).len(), 2, "{status}");

            assert_eq!(deliver(queue.path(), &client).await.sent, 2, "{status}");
            let received = received.lock().unwrap();
            assert_eq!(received[0]["message"], "3 minutes ago");
            assert_eq!(received[1]["report_id"], received[2]["report_id"]);
        }
    }

    #[tokio::test]
    async fn a_refused_report_keeps_its_words_and_is_never_sent_again() {
        for status in [400, 413, 415, 422] {
            let (base, received) = inbox(vec![failing(status), accepted()]).await;
            let client = client_for("account-a", &base);
            let queue = tempfile::tempdir().unwrap();
            let written = Utc::now() - chrono::Duration::minutes(5);
            let refused = report_written_at(written, "bad\nand every line of it");
            save(queue.path(), &client, &refused).unwrap();
            save_now(queue.path(), &client, "good");

            let delivery = deliver(queue.path(), &client).await;
            let kept = dated_files(queue.path(), REFUSED_SUFFIX);
            assert_eq!(kept.len(), 1, "{status}");
            assert_eq!(
                delivery_notices(&delivery),
                [
                    "1 saved report was sent to the AGI Workforce team. Thank you.".to_string(),
                    format!(
                        "A saved report was refused. \"Bug report: bad\": refused here (HTTP {status}). It will not be sent again. Your text is kept for 14 days in {}",
                        kept[0].1.display()
                    ),
                ]
            );
            let words = SavedReport::read(&kept[0].1).unwrap();
            assert!(words.report.says_the_same_as(&refused));

            assert!(report_files(queue.path()).is_empty(), "{status}");
            assert_eq!(deliver(queue.path(), &client).await, Delivery::default());
            assert_eq!(received.lock().unwrap().len(), 2, "{status}");
        }
    }

    #[tokio::test]
    async fn two_terminals_starting_together_send_each_report_once() {
        let (base, received) = inbox(vec![accepted()]).await;
        let client = client_for("account-a", &base);
        let queue = tempfile::tempdir().unwrap();
        for index in 0..5 {
            save_now(queue.path(), &client, &format!("report {index}"));
        }
        let (first, second) = tokio::join!(
            deliver(queue.path(), &client),
            deliver(queue.path(), &client)
        );
        assert_eq!(first.sent + second.sent, 5);
        assert_eq!(received.lock().unwrap().len(), 5);
    }

    #[tokio::test]
    async fn an_old_report_is_removed_and_never_sent() {
        let queue = tempfile::tempdir().unwrap();
        let client = client_for("account-a", "http://127.0.0.1:9");
        let limit = chrono::Duration::days(MAX_AGE_DAYS);
        let minute = chrono::Duration::minutes(1);
        for (written, message) in [
            (Utc::now() - limit + minute, "still fresh"),
            (Utc::now() - limit - minute, "too old"),
        ] {
            save(queue.path(), &client, &report_written_at(written, message)).unwrap();
        }
        let notices = send_saved_in(queue.path(), PrivacyMode::Local).await;
        assert_eq!(
            notices,
            ["A saved report could not be sent within 14 days and was removed. \"Bug report: too old\""]
        );
        assert!(send_saved_in(queue.path(), PrivacyMode::Local)
            .await
            .is_empty());
        let left = report_files(queue.path());
        assert_eq!(left.len(), 1);
        assert!(std::fs::read_to_string(&left[0].1)
            .unwrap()
            .contains("still fresh"));
    }

    #[test]
    fn an_expired_report_is_told_to_its_writer_and_kept_from_another_account() {
        let client = client_for("account-a", "http://127.0.0.1:9");
        for (signed_in, told) in [
            (Some("account-a"), true),
            (None, true),
            (Some("account-b"), false),
        ] {
            let queue = tempfile::tempdir().unwrap();
            save_now(queue.path(), &client, "it hangs");
            let later = Utc::now() + chrono::Duration::days(MAX_AGE_DAYS + 1);
            let notices = remove_expired(queue.path(), later, || signed_in.map(str::to_string));
            assert_eq!(notices.len(), 1, "{signed_in:?}");
            assert_eq!(notices[0].contains("it hangs"), told, "{notices:?}");
            assert!(report_files(queue.path()).is_empty());
        }
    }

    /// Only the next start tells the person, so nothing else may remove it.
    #[test]
    fn saving_a_report_takes_no_expired_one_away_unsaid_and_is_not_held_up_by_it() {
        let queue = tempfile::tempdir().unwrap();
        let client = client_for("account-a", "http://127.0.0.1:9");
        let long_ago = Utc::now() - chrono::Duration::days(MAX_AGE_DAYS + 1);
        for index in 0..MAX_SAVED_REPORTS {
            let report = report_written_at(long_ago, &format!("old {index}"));
            save(queue.path(), &client, &report).unwrap();
        }
        save_now(queue.path(), &client, "new");
        assert_eq!(report_files(queue.path()).len(), MAX_SAVED_REPORTS + 1);
        let notices = remove_expired(queue.path(), Utc::now(), || None);
        assert_eq!(notices.len(), MAX_SAVED_REPORTS);
    }

    #[tokio::test]
    async fn a_report_dated_ahead_of_now_counts_as_written_now() {
        let (base, received) = inbox(vec![accepted()]).await;
        let client = client_for("account-a", &base);
        let queue = tempfile::tempdir().unwrap();
        let ahead = Utc::now() + chrono::Duration::days(30);
        let report = report_written_at(ahead, "it hangs");
        save(queue.path(), &client, &report).unwrap();

        let start = Utc::now();
        send_saved_in(queue.path(), PrivacyMode::Local).await;
        let after = Utc::now();
        let dated = report_files(queue.path())[0].0;
        let now = start.timestamp_millis()..=after.timestamp_millis();
        assert!(now.contains(&dated), "{dated} is not in {now:?}");

        assert_eq!(deliver(queue.path(), &client).await.sent, 1);
        let received = received.lock().unwrap();
        assert_eq!(received[0]["report_id"], report.report_id);
        assert_eq!(
            received[0]["occurred_at"],
            sent_time(DateTime::from_timestamp_millis(dated).unwrap())
        );
    }

    #[test]
    fn a_full_queue_refuses_a_new_report_instead_of_dropping_an_old_one() {
        let queue = tempfile::tempdir().unwrap();
        let client = client_for("account-a", "http://127.0.0.1:9");
        for index in 0..MAX_SAVED_REPORTS {
            save_now(queue.path(), &client, &format!("report {index}"));
        }
        let before = report_files(queue.path());
        let extra = report_written_at(Utc::now(), "one too many");
        assert_eq!(
            save(queue.path(), &client, &extra).unwrap(),
            SaveOutcome::Full
        );
        assert_eq!(report_files(queue.path()), before);
    }

    #[tokio::test]
    async fn a_file_that_is_not_a_saved_report_is_skipped() {
        let (base, received) = inbox(vec![accepted()]).await;
        let client = client_for("account-a", &base);
        let queue = tempfile::tempdir().unwrap();
        let id = uuid::Uuid::new_v4();
        for name in [
            format!("1-{id}.json"),
            "notes.json".to_string(),
            format!("later-{id}.json"),
            format!("1-{id}.refused.json"),
            format!("{}-..json", Utc::now().timestamp_millis()),
        ] {
            std::fs::write(queue.path().join(name), "{\"account\":\"account-a\"}").unwrap();
        }
        save_now(queue.path(), &client, "it hangs");
        assert_eq!(deliver(queue.path(), &client).await.sent, 1);
        assert_eq!(received.lock().unwrap().len(), 1);
    }

    /// The whole start: a signed-in machine whose session is Local or BYOK
    /// sends nothing, and the next Managed session sends it once.
    #[test]
    fn only_a_managed_session_sends_what_was_saved() {
        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "feedback_queue::tests::only_a_managed_session_sends_what_was_saved",
        ) {
            return;
        }
        let runtime = tokio::runtime::Runtime::new().unwrap();
        runtime.block_on(async {
            let (base, received) = inbox(vec![accepted()]).await;
            std::env::set_var("AGIWORKFORCE_API_BASE", &base);
            std::env::set_var(
                "AGIWORKFORCE_JWT",
                crate::tier_cache::test_fixture::session_token("first"),
            );
            let dir = queue_dir(&CliConfig::config_dir().unwrap());
            let client = CloudClient::connect(PrivacyMode::Managed).unwrap();
            save_now(&dir, &client, "it hangs");

            for mode in [PrivacyMode::Local, PrivacyMode::Byok] {
                assert!(send_saved_in(&dir, mode).await.is_empty());
                assert!(received.lock().unwrap().is_empty(), "{mode:?}");
                assert_eq!(report_files(&dir).len(), 1, "{mode:?}");
            }

            assert_eq!(
                send_saved_in(&dir, PrivacyMode::Managed).await,
                ["1 saved report was sent to the AGI Workforce team. Thank you."]
            );
            assert_eq!(received.lock().unwrap().len(), 1);
            assert!(report_files(&dir).is_empty());
        });
    }
}
