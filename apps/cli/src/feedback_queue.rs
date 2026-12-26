//! Reports `/bug` and `/feedback` could not deliver. Each waits in a file only
//! this user can read until the account that wrote it starts a Managed session.

use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::cloud::feedback::{post, refuses_the_report, FeedbackReport};
use crate::cloud::CloudClient;
use crate::config::CliConfig;
use crate::platform::runtime::session::PrivacyMode;

const QUEUE_DIR: &str = "unsent-feedback";
const SEND_LOCK_FILE: &str = ".send.lock";
const REPORT_EXTENSION: &str = "json";
pub(crate) const MAX_SAVED_REPORTS: usize = 20;
pub(crate) const MAX_AGE_DAYS: i64 = 14;
/// What a client reports as its account when the token names none. Two such
/// tokens can belong to two people, so nothing is saved or sent for it.
const UNNAMED_ACCOUNT: &str = "unknown";

#[derive(Debug, Serialize, Deserialize)]
struct SavedReport {
    account: String,
    deployment: String,
    report: FeedbackReport,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum SaveOutcome {
    Saved,
    Full,
}

pub(crate) fn queue_dir(config_root: &Path) -> PathBuf {
    config_root.join(QUEUE_DIR)
}

/// When the report in `path` was written, by the name [`save`] gave the file.
fn written_at_ms(path: &Path) -> Option<i64> {
    if path.extension()?.to_str()? != REPORT_EXTENSION {
        return None;
    }
    let (written, id) = path.file_stem()?.to_str()?.split_once('-')?;
    uuid::Uuid::parse_str(id).ok()?;
    written.parse().ok()
}

/// Every saved report file, oldest first.
fn report_files(dir: &Path) -> Vec<(i64, PathBuf)> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut files: Vec<(i64, PathBuf)> = entries
        .filter_map(|entry| {
            let path = entry.ok()?.path();
            Some((written_at_ms(&path)?, path))
        })
        .collect();
    files.sort();
    files
}

fn remove_expired(dir: &Path, now: DateTime<Utc>) -> usize {
    let oldest = (now - chrono::Duration::days(MAX_AGE_DAYS)).timestamp_millis();
    report_files(dir)
        .into_iter()
        .filter(|(written, path)| *written < oldest && std::fs::remove_file(path).is_ok())
        .count()
}

/// Keep `report` for the account and deployment `client` is signed in to.
pub(crate) fn save(
    dir: &Path,
    client: &CloudClient,
    report: &FeedbackReport,
) -> Result<SaveOutcome> {
    anyhow::ensure!(
        client.owner() != UNNAMED_ACCOUNT,
        "the signed-in account could not be identified"
    );
    remove_expired(dir, Utc::now());
    if report_files(dir).len() >= MAX_SAVED_REPORTS {
        return Ok(SaveOutcome::Full);
    }
    let written = DateTime::parse_from_rfc3339(&report.occurred_at)
        .context("the report's time is unreadable")?
        .timestamp_millis();
    let body = serde_json::to_vec(&SavedReport {
        account: client.owner().to_string(),
        deployment: client.base().to_string(),
        report: report.clone(),
    })?;
    crate::secure_store::write_owner_only(
        &dir.join(format!("{written}-{}.{REPORT_EXTENSION}", report.report_id)),
        &body,
    )?;
    Ok(SaveOutcome::Saved)
}

#[derive(Debug, Default, PartialEq, Eq)]
struct Delivery {
    sent: usize,
    refused: Vec<String>,
}

/// Send what `client`'s own account saved. A file is removed once its report
/// is stored or refused for good, and any other failure leaves the rest for
/// the next start, because the next request would meet it too.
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
    for (_, path) in report_files(dir) {
        let saved = std::fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<SavedReport>(&bytes).ok());
        let Some(saved) = saved else { continue };
        if saved.account != client.owner() || saved.deployment != client.base() {
            continue;
        }
        match post(client, &saved.report).await {
            Ok(()) => delivery.sent += 1,
            Err(error) if refuses_the_report(&error) => delivery
                .refused
                .push(format!("\"{}\": {error}", saved.report.subject)),
            Err(_) => break,
        }
        let _ = std::fs::remove_file(path);
    }
    delivery
}

fn counted(count: usize) -> String {
    match count {
        1 => "1 saved report".to_string(),
        count => format!("{count} saved reports"),
    }
}

fn was_or_were(count: usize) -> &'static str {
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
        notices.push(format!(
            "A saved report was refused and is no longer kept. {refused}"
        ));
    }
    notices
}

async fn send_saved_in(dir: &Path, privacy: PrivacyMode) -> Vec<String> {
    let mut notices = Vec::new();
    let expired = remove_expired(dir, Utc::now());
    if expired > 0 {
        notices.push(format!(
            "{} could not be sent within {MAX_AGE_DAYS} days and {} removed.",
            counted(expired),
            was_or_were(expired)
        ));
    }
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
        for status in [403, 426, 429, 500, 503] {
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
    async fn a_refused_report_is_dropped_and_named_and_the_next_one_is_sent() {
        let (base, received) = inbox(vec![failing(400), accepted()]).await;
        let client = client_for("account-a", &base);
        let queue = tempfile::tempdir().unwrap();
        let written = Utc::now() - chrono::Duration::minutes(5);
        save(queue.path(), &client, &report_written_at(written, "bad")).unwrap();
        save_now(queue.path(), &client, "good");

        let delivery = deliver(queue.path(), &client).await;
        assert_eq!(
            delivery_notices(&delivery),
            [
                "1 saved report was sent to the AGI Workforce team. Thank you.",
                "A saved report was refused and is no longer kept. \"Bug report: bad\": refused here (HTTP 400)",
            ]
        );
        assert!(report_files(queue.path()).is_empty());
        assert_eq!(received.lock().unwrap().len(), 2);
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
            ["1 saved report could not be sent within 14 days and was removed."]
        );
        let left = report_files(queue.path());
        assert_eq!(left.len(), 1);
        assert!(std::fs::read_to_string(&left[0].1)
            .unwrap()
            .contains("still fresh"));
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
