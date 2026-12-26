use std::path::Path;
use std::sync::{Mutex, PoisonError};

use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};

use super::{CloudClient, CloudError};
use crate::config::CliConfig;
use crate::feedback_queue::{self, SaveOutcome, SavedReport};

const FEEDBACK_PATH: &str = "/api/feedback";
const SUBJECT_LIMIT: usize = 200;
const MESSAGE_LIMIT: usize = 10_000;
const FACT_LIMIT: usize = 100;
const DIAGNOSTIC_MESSAGE_LIMIT: usize = 500;
const FEATURE_WORD: &str = "feature";
const NO_DIAGNOSTICS_FLAG: &str = "--no-diagnostics";

pub const USAGE: &str = "Describe it after the command, for example `/bug the diff view hangs on large files` or `/feedback I would like a dark theme`; start with `/feedback feature` for a feature request. It goes to the AGI Workforce team with this CLI's version and your operating system. `/bug` also attaches this CLI's language and any `agi doctor` check that did not pass. A check can name a file: its location starts at `~` for your home folder or `<project>` for this project, any other location is cut to its last part, and nothing in the file is sent. `/bug --no-diagnostics` leaves all of this out.";

const DIAGNOSTICS_ATTACHED: &str = "Diagnostics were attached: this CLI's version, platform and language, and any `agi doctor` check that did not pass, with file locations shortened. To leave them out of a report, start it with `/bug --no-diagnostics`.";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FeedbackKind {
    Bug { diagnostics: bool },
    Feature,
    Feedback,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum ReportType {
    Bug,
    Feature,
    General,
}

impl ReportType {
    fn of(kind: FeedbackKind) -> Self {
        match kind {
            FeedbackKind::Bug { .. } => ReportType::Bug,
            FeedbackKind::Feature => ReportType::Feature,
            FeedbackKind::Feedback => ReportType::General,
        }
    }

    fn name(self) -> &'static str {
        match self {
            ReportType::Bug => "Bug report",
            ReportType::Feature => "Feature request",
            ReportType::General => "Feedback",
        }
    }
}

/// What build on what system a report comes from, as `FeedbackClientSchema` in
/// `packages/contracts/cloud-contracts/src/feedback-report.ts` names it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FeedbackClient {
    app_version: String,
    os: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    os_version: Option<String>,
    arch: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct FeedbackMetadata {
    source: String,
    #[serde(rename = "type")]
    report_type: ReportType,
    platform: String,
    version: String,
    user_agent: String,
    client: FeedbackClient,
}

/// The body `/api/feedback` takes, made by `feedbackReportBody` on the other
/// surfaces. `report_id` is made once and kept across retries, so a report
/// whose answer was lost is stored once.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct FeedbackReport {
    pub(crate) report_id: String,
    pub(crate) occurred_at: String,
    pub(crate) subject: String,
    message: String,
    metadata: FeedbackMetadata,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    diagnostics: Option<serde_json::Value>,
}

#[derive(Deserialize)]
struct FeedbackResponse {
    #[serde(default)]
    success: bool,
}

impl FeedbackReport {
    fn new(
        kind: FeedbackKind,
        message: String,
        written_at: DateTime<Utc>,
        client: FeedbackClient,
        diagnostics: Option<serde_json::Value>,
    ) -> Self {
        let report_type = ReportType::of(kind);
        let platform = format!("{}-{}", client.os, client.arch);
        Self {
            report_id: uuid::Uuid::new_v4().to_string(),
            occurred_at: sent_time(written_at),
            subject: subject(report_type, &message),
            message,
            metadata: FeedbackMetadata {
                source: "cli".to_string(),
                report_type,
                user_agent: format!("agi/{} ({platform})", client.app_version),
                platform,
                version: client.app_version.clone(),
                client,
            },
            diagnostics,
        }
    }

    /// The same words of the same kind, whatever else the two carry.
    pub(crate) fn says_the_same_as(&self, other: &Self) -> bool {
        self.metadata.report_type == other.metadata.report_type && self.message == other.message
    }
}

/// Reports that went out unanswered and could not be saved. The server may
/// hold one all the same, so the same words sent again keep their report id.
static UNKEPT: Mutex<Vec<SavedReport>> = Mutex::new(Vec::new());

fn with_unkept<T>(read: impl FnOnce(&mut Vec<SavedReport>) -> T) -> T {
    read(&mut UNKEPT.lock().unwrap_or_else(PoisonError::into_inner))
}

fn remember_unkept(client: &CloudClient, report: &FeedbackReport) {
    with_unkept(|unkept| {
        if unkept.len() >= feedback_queue::MAX_SAVED_REPORTS {
            unkept.remove(0);
        }
        unkept.push(SavedReport::of(client, report));
    });
}

/// `report` under the identity its words were first sent with, if they were.
fn as_first_sent(client: &CloudClient, queue: &Path, report: FeedbackReport) -> FeedbackReport {
    let unkept = with_unkept(|unkept| {
        let at = unkept
            .iter()
            .position(|sent| sent.repeats(client, &report))?;
        Some(unkept.remove(at))
    });
    match unkept.or_else(|| feedback_queue::waiting_repeat(queue, client, &report)) {
        Some(SavedReport { report: first, .. }) => FeedbackReport {
            report_id: first.report_id,
            occurred_at: first.occurred_at,
            ..report
        },
        None => report,
    }
}

/// The kind and description `/bug` or `/feedback` was given, or `None` when
/// nothing was described.
pub fn requested(command: &str, arg: &str) -> Option<(FeedbackKind, String)> {
    let request = arg.trim();
    let (kind, message) = if command == "/bug" {
        match after_word(request, NO_DIAGNOSTICS_FLAG) {
            Some(rest) => (FeedbackKind::Bug { diagnostics: false }, rest),
            None => (FeedbackKind::Bug { diagnostics: true }, request),
        }
    } else {
        match after_word(request, FEATURE_WORD) {
            Some(rest) => (FeedbackKind::Feature, rest),
            None => (FeedbackKind::Feedback, request),
        }
    };
    (!message.is_empty()).then(|| (kind, message.to_string()))
}

fn after_word<'a>(text: &'a str, word: &str) -> Option<&'a str> {
    let rest = text.strip_prefix(word)?;
    (rest.is_empty() || rest.starts_with(char::is_whitespace)).then(|| rest.trim())
}

/// `text` within `limit` UTF-16 units, the way the server counts them.
fn clipped(text: &str, limit: usize) -> String {
    if text.encode_utf16().count() <= limit {
        return text.to_string();
    }
    let mut units = '…'.len_utf16();
    let mut kept: String = text
        .chars()
        .take_while(|character| {
            units += character.len_utf16();
            units <= limit
        })
        .collect();
    kept.push('…');
    kept
}

fn subject(report_type: ReportType, message: &str) -> String {
    let line = message.lines().next().unwrap_or_default().trim();
    clipped(&format!("{}: {line}", report_type.name()), SUBJECT_LIMIT)
}

fn admitted_message(message: &str) -> Result<String, CloudError> {
    let message = message.trim();
    let length = message.encode_utf16().count();
    if length > MESSAGE_LIMIT {
        return Err(CloudError::LocalFile(format!(
            "the description is {length} characters and the limit is {MESSAGE_LIMIT}. Press Up to edit it, shorten it by {} characters and send it again.",
            length - MESSAGE_LIMIT
        )));
    }
    Ok(message.to_string())
}

#[cfg(unix)]
fn os_version() -> Option<String> {
    use sysinfo::System;
    let version = System::os_version().or_else(System::kernel_version)?;
    Some(if cfg!(target_os = "linux") {
        format!("{} {version}", System::distribution_id())
    } else {
        version
    })
}

#[cfg(not(unix))]
fn os_version() -> Option<String> {
    std::process::Command::new("cmd")
        .args(["/C", "ver"])
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
}

fn installation(os_version: Option<String>) -> FeedbackClient {
    FeedbackClient {
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        os_version: os_version
            .as_deref()
            .map(str::trim)
            .filter(|version| !version.is_empty())
            .map(|version| clipped(version, FACT_LIMIT)),
        arch: std::env::consts::ARCH.to_string(),
    }
}

fn collect_diagnostics() -> Option<serde_json::Value> {
    let config = CliConfig::load_merged()
        .or_else(|_| CliConfig::load_without_project())
        .unwrap_or_default();
    bundle(&crate::doctor::collect_doctor_report(&config))
}

/// The bundle in the form `supportDiagnosticsSchema` takes: an overlong message
/// makes the server drop the whole bundle.
fn bundle(report: &crate::doctor::DoctorReport) -> Option<serde_json::Value> {
    let mut diagnostics = crate::diagnostics_bundle::diagnostics_from_report(report);
    for event in &mut diagnostics.recent_events {
        event.message = clipped(&event.message, DIAGNOSTIC_MESSAGE_LIMIT);
    }
    serde_json::to_value(diagnostics).ok()
}

pub(crate) fn sent_time(at: DateTime<Utc>) -> String {
    at.to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// Send a report, or save it for later, and say which of the two happened.
pub async fn submit(client: &CloudClient, kind: FeedbackKind, message: &str) -> String {
    let message = match admitted_message(message) {
        Ok(message) => message,
        Err(error) => return format!("Feedback was not sent: {error}"),
    };
    let written_at = Utc::now();
    let attach = matches!(kind, FeedbackKind::Bug { diagnostics: true });
    let (installation, diagnostics) = tokio::task::spawn_blocking(move || {
        (
            installation(os_version()),
            attach.then(collect_diagnostics).flatten(),
        )
    })
    .await
    .unwrap_or_else(|_| (installation(None), None));
    let report = FeedbackReport::new(kind, message, written_at, installation, diagnostics);
    match CliConfig::config_dir() {
        Ok(root) => send_or_save(client, &feedback_queue::queue_dir(&root), report).await,
        Err(error) => format!("Feedback was not sent: {error:#}"),
    }
}

async fn send_or_save(client: &CloudClient, queue: &Path, report: FeedbackReport) -> String {
    let name = report.metadata.report_type.name();
    let report = as_first_sent(client, queue, report);
    let told = match post(client, &report).await {
        Ok(()) => {
            feedback_queue::drop_sent(queue, &report.report_id);
            format!("{name} sent to the AGI Workforce team. Thank you.")
        }
        Err(error) if refuses_the_report(&error) => {
            let told = format!("{name} was not sent: {error}");
            return match feedback_queue::keep_refused(queue, &report.report_id) {
                Some(kept) => format!("{told}\n{}", feedback_queue::kept_words_notice(&kept)),
                None => told,
            };
        }
        Err(error) => match feedback_queue::save(queue, client, &report) {
            Ok(SaveOutcome::Saved) => format!(
                "{name} was not sent yet: {error}\nIt is saved on this machine and goes to the team the next time you run `agi` in Cloud mode with this account, so you do not need to send it again. After {} days it is removed instead.",
                feedback_queue::MAX_AGE_DAYS
            ),
            Ok(SaveOutcome::Full) => {
                remember_unkept(client, &report);
                return format!(
                    "{name} was not sent: {error}\nIt was not saved either, because this machine already keeps {} unsent reports. Press Up to bring it back and send it again later.",
                    feedback_queue::MAX_SAVED_REPORTS
                );
            }
            Err(unsaved) => {
                remember_unkept(client, &report);
                return format!(
                    "{name} was not sent: {error}\nIt could not be saved on this machine either ({unsaved:#}). Press Up to bring it back and send it again later."
                );
            }
        },
    };
    if report.diagnostics.is_some() {
        format!("{told}\n{DIAGNOSTICS_ATTACHED}")
    } else {
        told
    }
}

pub(crate) async fn post(client: &CloudClient, report: &FeedbackReport) -> Result<(), CloudError> {
    let response: FeedbackResponse = client.post(FEEDBACK_PATH, report).await?;
    if response.success {
        Ok(())
    } else {
        Err(CloudError::ServiceFailed(
            "the team's feedback inbox did not confirm it.".to_string(),
        ))
    }
}

/// True when the server refused what the report says, so the same body can
/// never be accepted. Every other status is about the sign-in, the pace, this
/// build or whatever stands between here and the server: the report is still
/// good to send later.
pub(crate) fn refuses_the_report(error: &CloudError) -> bool {
    matches!(
        error,
        CloudError::Api {
            status: 400 | 413 | 415 | 422,
            ..
        }
    )
}

#[cfg(test)]
pub(crate) mod test_support;
#[cfg(test)]
mod tests;
