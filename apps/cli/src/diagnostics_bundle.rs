//! The `agi doctor` report in the shape every surface posts to
//! `/api/support/diagnostics`.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::cloud::{CloudClient, CloudError};
use crate::doctor::{DoctorReport, DoctorStatus};
use crate::platform::runtime::session::PrivacyMode;
use crate::secret_redaction::redact_tool_output;

pub const DIAGNOSTICS_PATH: &str = "/api/support/diagnostics";
pub const MAX_DIAGNOSTIC_EVENTS: usize = 10;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticEvent {
    pub at: String,
    pub kind: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SupportDiagnostics {
    pub collected_at: String,
    pub surface: String,
    pub app_version: Option<String>,
    pub release_sha: Option<String>,
    pub deploy_env: Option<String>,
    pub platform: Option<String>,
    pub locale: Option<String>,
    pub time_zone: Option<String>,
    pub viewport: Option<()>,
    pub online: Option<bool>,
    pub page_path: Option<String>,
    pub conversation_id: Option<String>,
    pub recent_events: Vec<DiagnosticEvent>,
}

fn locale() -> Option<String> {
    for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(value) = std::env::var(key) {
            let trimmed = value.split('.').next().unwrap_or("").trim().to_string();
            if !trimmed.is_empty() && trimmed != "C" && trimmed != "POSIX" {
                return Some(trimmed.replace('_', "-"));
            }
        }
    }
    None
}

#[derive(Debug, Deserialize)]
pub struct DiagnosticsExport {
    pub diagnostics: serde_json::Value,
    pub summary: String,
    pub filename: String,
}

pub async fn export(
    report: &DoctorReport,
    privacy: PrivacyMode,
) -> Result<DiagnosticsExport, CloudError> {
    let client = CloudClient::connect(privacy)?;
    let mut exported: DiagnosticsExport = client
        .post(
            DIAGNOSTICS_PATH,
            &serde_json::json!({ "diagnostics": diagnostics_from_report(report) }),
        )
        .await?;
    exported.filename = std::path::Path::new(&exported.filename)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| name.ends_with(".json"))
        .map(str::to_string)
        .ok_or_else(|| {
            CloudError::Decode("the diagnostics file name was not a JSON file name".to_string())
        })?;
    Ok(exported)
}

/// The folders a path in a report is written from, the project first because
/// it is often inside the home folder.
fn known_folders(home: Option<&Path>, cwd: &Path) -> Vec<(String, &'static str)> {
    let project = crate::compaction::find_project_root(cwd).unwrap_or_else(|| cwd.to_path_buf());
    let holds_home = home.is_some_and(|home| home.starts_with(&project));
    let project = (project.is_absolute() && project.parent().is_some() && !holds_home)
        .then(|| (project.display().to_string(), "<project>"));
    let home = home.map(|home| (home.display().to_string(), "~"));
    project.into_iter().chain(home).collect()
}

fn is_separator(character: char) -> bool {
    matches!(character, '/' | '\\')
}

fn is_quote(character: char) -> bool {
    matches!(character, '"' | '\'' | '`')
}

/// How many bytes open an absolute path at the start of `text`, which follows
/// `before`, or `None` when no path starts here.
fn path_opening(before: Option<char>, text: &str) -> Option<usize> {
    let after_a_break = before.is_none_or(|character| {
        character.is_whitespace() || is_quote(character) || "=([{<,;|:".contains(character)
    });
    if !after_a_break {
        return None;
    }
    let mut characters = text.chars();
    let (first, second, third) = (characters.next()?, characters.next(), characters.next());
    match first {
        '/' => (before != Some(':') || second != Some('/')).then_some(1),
        '\\' => (second == Some('\\')).then_some(2),
        drive if drive.is_ascii_alphabetic() => {
            (second == Some(':') && third.is_some_and(is_separator)).then_some(3)
        }
        _ => None,
    }
}

/// Where the last part of the absolute path at the start of `text` begins. A
/// folder name can hold spaces, so the path goes on to its last separator that
/// does not open another one.
fn last_part(text: &str, opening: usize) -> usize {
    let mut begins = 0;
    let mut before = text[..opening].chars().last();
    for (offset, character) in text[opening..].char_indices() {
        let at = opening + offset;
        let rest = &text[at..];
        let another =
            path_opening(before, rest).is_some() || (before == Some(':') && rest.starts_with("//"));
        if matches!(character, '\n' | '"' | '`') || another {
            break;
        }
        let names_a_part = rest[character.len_utf8()..].starts_with(|next: char| {
            !next.is_whitespace() && !is_separator(next) && !is_quote(next)
        });
        if is_separator(character) && names_a_part {
            begins = at + character.len_utf8();
        }
        before = Some(character);
    }
    begins
}

/// `text` without the location of a file: a path in one of `folders` starts at
/// that folder's label, and any other absolute path is cut to its last part.
fn without_locations(text: &str, folders: &[(String, &str)]) -> String {
    let mut kept = String::with_capacity(text.len());
    let mut before = None;
    let mut rest = text;
    while let Some(character) = rest.chars().next() {
        let inside = |folder: &str| {
            rest.strip_prefix(folder).is_some_and(|after| {
                let mut after = after.chars();
                match after.next() {
                    Some('.') => !after.next().is_some_and(char::is_alphanumeric),
                    Some(next) => !(next.is_alphanumeric() || matches!(next, '_' | '-')),
                    None => true,
                }
            })
        };
        // `file:///` names no host, so its path starts at the third slash.
        let taken = if before == Some(':') && rest.starts_with("///") {
            kept.push_str("//");
            before = None;
            rest = &rest[2..];
            continue;
        } else if before == Some(':') && rest.starts_with("//") {
            rest.find(|next: char| next.is_whitespace() || is_quote(next))
                .unwrap_or(rest.len())
        } else if let Some(opening) = path_opening(before, rest) {
            if let Some((folder, label)) = folders.iter().find(|(folder, _)| inside(folder)) {
                kept.push_str(label);
                before = label.chars().last();
                rest = &rest[folder.len()..];
                continue;
            }
            let begins = last_part(rest, opening);
            if begins > 0 {
                rest = &rest[begins..];
                before = Some('/');
                continue;
            }
            opening
        } else {
            character.len_utf8()
        };
        kept.push_str(&rest[..taken]);
        before = rest[..taken].chars().last();
        rest = &rest[taken..];
    }
    kept
}

/// Only the checks that did not pass, newest last. A passing check says nothing
/// support needs and the report's `cwd` is a path, so neither is carried. What
/// is carried names no folder of the person and quotes no file.
pub fn diagnostics_from_report(report: &DoctorReport) -> SupportDiagnostics {
    let home = dirs::home_dir();
    let folders = known_folders(home.as_deref(), Path::new(&report.cwd));
    let events: Vec<DiagnosticEvent> = report
        .checks
        .iter()
        .filter_map(|check| {
            let kind = match check.status {
                DoctorStatus::Fail => "error",
                DoctorStatus::Warn | DoctorStatus::Unknown => "warning",
                DoctorStatus::Pass => return None,
            };
            // A failing check names what it read: a provider base URL, an MCP
            // endpoint, a remote. Any of them can carry userinfo or a token.
            Some(DiagnosticEvent {
                at: report.generated_at.clone(),
                kind: kind.to_string(),
                message: without_locations(
                    &redact_tool_output(&format!(
                        "{}: {}",
                        check.id,
                        check.shared_message.as_ref().unwrap_or(&check.message)
                    )),
                    &folders,
                ),
            })
        })
        .collect();

    let start = events.len().saturating_sub(MAX_DIAGNOSTIC_EVENTS);

    SupportDiagnostics {
        collected_at: report.generated_at.clone(),
        surface: "cli".to_string(),
        app_version: Some(report.version.clone()),
        release_sha: None,
        deploy_env: None,
        platform: Some(format!(
            "{} {}",
            std::env::consts::OS,
            std::env::consts::ARCH
        )),
        locale: locale(),
        time_zone: None,
        viewport: None,
        online: None,
        page_path: None,
        conversation_id: None,
        recent_events: events[start..].to_vec(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::doctor::{DoctorCheck, DoctorSummary};

    fn check(id: &str, status: DoctorStatus, message: &str) -> DoctorCheck {
        DoctorCheck {
            id: id.to_string(),
            title: id.to_string(),
            status,
            message: message.to_string(),
            details: Vec::new(),
            shared_message: None,
        }
    }

    fn report(checks: Vec<DoctorCheck>) -> DoctorReport {
        DoctorReport {
            version: "1.7.1".to_string(),
            generated_at: "2026-09-18T10:00:00+00:00".to_string(),
            cwd: "/Users/someone/private-project".to_string(),
            summary: DoctorSummary {
                overall: DoctorStatus::Warn,
                pass: 0,
                warn: 0,
                fail: 0,
                unknown: 0,
            },
            checks,
        }
    }

    /// This payload leaves the machine. A check that failed on a URL quotes
    /// that URL, and the client scrubs it rather than trusting the receiver to.
    #[test]
    fn a_credential_quoted_by_a_failing_check_does_not_leave_the_machine() {
        let bundle = diagnostics_from_report(&report(vec![
            check(
                "providers.base-url",
                DoctorStatus::Fail,
                "anthropic: invalid base URL `https://deploy:PLACEHOLDER_USERINFO@proxy.example.com/v1`",
            ),
            check(
                "mcp.servers",
                DoctorStatus::Warn,
                "notes: invalid SSE URL `https://mcp.example.com/sse?api_key=PLACEHOLDER_QUERY_VALUE`",
            ),
        ]));

        let sent = serde_json::to_string(&bundle).expect("serializes");
        assert!(
            !sent.contains("PLACEHOLDER_USERINFO"),
            "userinfo survived into the support payload: {sent}"
        );
        assert!(
            !sent.contains("PLACEHOLDER_QUERY_VALUE"),
            "a query-string key survived into the support payload: {sent}"
        );
        assert!(sent.contains("CREDENTIALS_REDACTED"));
        assert!(
            sent.contains("providers.base-url"),
            "the check that failed must still be identifiable"
        );
    }

    #[tokio::test]
    async fn a_local_or_byok_session_never_sends_the_export() {
        let failing = report(vec![check(
            "state.writable",
            DoctorStatus::Fail,
            "not writable at /Users/someone/private-project",
        )]);
        for mode in [PrivacyMode::Local, PrivacyMode::Byok] {
            let error = export(&failing, mode)
                .await
                .err()
                .expect("a non-Managed session must be refused before any request");
            assert!(matches!(error, CloudError::NotManaged(refused) if refused == mode));
        }
    }

    #[test]
    fn carries_the_fields_the_support_contract_names() {
        let bundle = diagnostics_from_report(&report(Vec::new()));
        let json = serde_json::to_value(&bundle).expect("serializes");
        let object = json.as_object().expect("object");
        let mut keys: Vec<&str> = object.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(
            keys,
            vec![
                "appVersion",
                "collectedAt",
                "conversationId",
                "deployEnv",
                "locale",
                "online",
                "pagePath",
                "platform",
                "recentEvents",
                "releaseSha",
                "surface",
                "timeZone",
                "viewport",
            ]
        );
        assert_eq!(object["surface"], "cli");
    }

    #[test]
    fn never_carries_the_working_directory() {
        let bundle = diagnostics_from_report(&report(Vec::new()));
        let json = serde_json::to_string(&bundle).expect("serializes");
        assert!(!json.contains("private-project"));
    }

    #[test]
    fn a_location_starts_at_the_home_or_project_folder_or_is_cut_to_its_last_part() {
        let folders = [
            ("/home/foo/work/acme".to_string(), "<project>"),
            ("/home/foo".to_string(), "~"),
        ];
        for (written, sent) in [
            (
                "not writable at /home/foo/.agiworkforce/cache: denied",
                "not writable at ~/.agiworkforce/cache: denied",
            ),
            ("in /home/foo: denied", "in ~: denied"),
            ("see /home/foo.", "see ~."),
            (
                "nested inside /home/foo/work/acme, no remotes",
                "nested inside <project>, no remotes",
            ),
            (
                "`/home/foo/work/acme/a b/c.toml` and '/home/foo/x'",
                "`<project>/a b/c.toml` and '~/x'",
            ),
            ("in /home/foobar/notes/plan.md", "in plan.md"),
            ("in /home/foo-evil/plan.md", "in plan.md"),
            ("copy /srv/acme/a to /mnt/b/c/", "copy a to c/"),
            ("at /Volumes/Ada's Disk (2)/cache: no", "at cache: no"),
            ("path:/opt/acme/bin", "path:bin"),
            ("home=/opt/acme/bin", "home=bin"),
            ("file:///opt/acme/bin", "file://bin"),
            ("file:///home/foo/bin", "file://~/bin"),
            (r"at C:\Users\foo b\x.toml: no", "at x.toml: no"),
            ("at C:/Users/foo/x.toml", "at x.toml"),
            (r"at \\host\share\x.toml", "at x.toml"),
            (
                "at /srv/acme/x: https://a.test/b/c",
                "at x: https://a.test/b/c",
            ),
            (
                "run /doctor, then read `a/b`",
                "run /doctor, then read `a/b`",
            ),
            (
                "https://a.test/v1/chat is down",
                "https://a.test/v1/chat is down",
            ),
            ("é/ö /ü/ñ", "é/ö ñ"),
        ] {
            assert_eq!(without_locations(written, &folders), sent, "{written}");
        }
    }

    #[test]
    fn the_project_folder_is_its_root_and_never_a_folder_that_holds_the_home_folder() {
        let home = tempfile::tempdir().unwrap();
        let project = home.path().join("acme");
        let inside = project.join("src").join("deep");
        std::fs::create_dir_all(&inside).unwrap();
        std::fs::write(project.join("Cargo.toml"), "").unwrap();
        let shown = |path: &Path| path.display().to_string();

        assert_eq!(
            known_folders(Some(home.path()), &inside),
            [(shown(&project), "<project>"), (shown(home.path()), "~")]
        );
        for cwd in [Path::new("/"), home.path()] {
            assert_eq!(
                known_folders(Some(home.path()), cwd),
                [(shown(home.path()), "~")],
                "{cwd:?}"
            );
        }
        assert!(known_folders(None, Path::new("unavailable: gone")).is_empty());
    }

    /// What a failing check says leaves the machine without the person's
    /// folders, and a quoted config line does not leave it at all.
    #[test]
    fn a_failing_check_names_no_folder_of_the_person_and_quotes_no_file() {
        let home = dirs::home_dir().expect("a home folder");
        let config = home.join(".agiworkforce").join("config.toml");
        let project = tempfile::tempdir().expect("a project folder");
        std::fs::write(project.path().join("Cargo.toml"), "").expect("a project file");
        let mut failing = report(vec![
            DoctorCheck {
                shared_message: Some(format!(
                    "Failed to parse {}: TOML parse error at line 2, column 9",
                    config.display()
                )),
                ..check(
                    "config.file",
                    DoctorStatus::Fail,
                    "model = private words in a line",
                )
            },
            check(
                "state.cache",
                DoctorStatus::Fail,
                "not writable at /srv/clients/private-project/cache: denied",
            ),
            check(
                "git.repository",
                DoctorStatus::Warn,
                &format!("nested inside {}, no remotes", project.path().display()),
            ),
        ]);
        failing.cwd = project.path().display().to_string();

        let messages: Vec<String> = diagnostics_from_report(&failing)
            .recent_events
            .into_iter()
            .map(|event| event.message.replace('\\', "/"))
            .collect();
        assert_eq!(
            messages,
            [
                "config.file: Failed to parse ~/.agiworkforce/config.toml: TOML parse error at line 2, column 9",
                "state.cache: not writable at cache: denied",
                "git.repository: nested inside <project>, no remotes",
            ]
        );
    }

    #[test]
    fn keeps_only_failing_checks_and_bounds_them() {
        let mut checks = vec![check("ok", DoctorStatus::Pass, "all good")];
        for index in 0..15 {
            checks.push(check(
                &format!("fail-{index}"),
                DoctorStatus::Fail,
                "not reachable",
            ));
        }

        let bundle = diagnostics_from_report(&report(checks));
        assert_eq!(bundle.recent_events.len(), MAX_DIAGNOSTIC_EVENTS);
        assert_eq!(
            bundle.recent_events.last().expect("event").message,
            "fail-14: not reachable"
        );
        assert!(bundle
            .recent_events
            .iter()
            .all(|event| event.kind == "error"));
    }
}
