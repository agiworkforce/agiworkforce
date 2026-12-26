use super::test_support::{client_for, inbox, report_written_at};
use super::*;
use serde_json::json;

const CONTRACT: &str =
    include_str!("../../../../../packages/contracts/cloud-contracts/src/feedback-report.ts");
const SUPPORT_CONTRACT: &str =
    include_str!("../../../../../packages/contracts/cloud-contracts/src/support.ts");
const GOLDEN: &str = include_str!(
    "../../../../../packages/contracts/cloud-contracts/src/__fixtures__/feedback-report.golden.json"
);

fn saved_files(queue: &Path) -> Vec<std::path::PathBuf> {
    let Ok(entries) = std::fs::read_dir(queue) else {
        return Vec::new();
    };
    entries.map(|entry| entry.unwrap().path()).collect()
}

/// The same golden the contract package checks against `feedbackReportBody`.
#[test]
fn a_report_is_sent_as_the_golden_body() {
    let golden: serde_json::Value = serde_json::from_str(GOLDEN).unwrap();
    let installation = FeedbackClient {
        app_version: "1.2.3".to_string(),
        os: "linux".to_string(),
        os_version: Some("ubuntu 24.04".to_string()),
        arch: "x86_64".to_string(),
    };
    for (key, kind, message, diagnostics) in [
        (
            "bug",
            FeedbackKind::Bug { diagnostics: true },
            "The diff view hangs on large files.\nIt started after the last update.",
            Some(golden["bug"]["diagnostics"].clone()),
        ),
        (
            "feature",
            FeedbackKind::Feature,
            "A dark theme for the diff view",
            None,
        ),
        (
            "general",
            FeedbackKind::Feedback,
            "The plan view is clear",
            None,
        ),
    ] {
        let mut report = FeedbackReport::new(
            kind,
            message.to_string(),
            DateTime::parse_from_rfc3339("2026-12-26T09:30:00.250Z")
                .unwrap()
                .to_utc(),
            installation.clone(),
            diagnostics,
        );
        assert!(uuid::Uuid::parse_str(&report.report_id).is_ok());
        report.report_id = "0d5a2f0e-6c1b-4a7e-9f57-2b1f6f1f8a11".to_string();
        assert_eq!(
            serde_json::to_value(&report).unwrap(),
            golden[key],
            "{key} differs from the golden body"
        );
    }
}

#[test]
fn the_limits_are_the_contracts() {
    let constant = |name: &str| -> usize {
        let declaration = format!("export const {name} = ");
        CONTRACT
            .lines()
            .chain(SUPPORT_CONTRACT.lines())
            .find_map(|line| line.strip_prefix(&declaration))
            .and_then(|value| value.trim_end_matches(';').replace('_', "").parse().ok())
            .unwrap_or_else(|| panic!("{name} is not in the contract"))
    };
    assert_eq!(constant("FEEDBACK_REPORT_SUBJECT_MAX"), SUBJECT_LIMIT);
    assert_eq!(constant("FEEDBACK_REPORT_MESSAGE_MAX"), MESSAGE_LIMIT);
    assert_eq!(
        constant("MAX_DIAGNOSTIC_MESSAGE_CHARS"),
        DIAGNOSTIC_MESSAGE_LIMIT
    );
    assert_eq!(
        constant("FEEDBACK_REPORT_QUEUE_MAX"),
        feedback_queue::MAX_SAVED_REPORTS
    );
    assert_eq!(
        constant("FEEDBACK_REPORT_MAX_AGE_DAYS"),
        usize::try_from(feedback_queue::MAX_AGE_DAYS).unwrap()
    );
}

#[test]
fn a_command_says_what_kind_of_report_it_is() {
    assert_eq!(
        requested("/bug", " it hangs "),
        Some((FeedbackKind::Bug { diagnostics: true }, "it hangs".into()))
    );
    assert_eq!(
        requested("/bug", "--no-diagnostics it hangs"),
        Some((FeedbackKind::Bug { diagnostics: false }, "it hangs".into()))
    );
    assert_eq!(
        requested("/bug", "--no-diagnostics\nit hangs"),
        Some((FeedbackKind::Bug { diagnostics: false }, "it hangs".into()))
    );
    assert_eq!(
        requested("/bug", "--no-diagnosticsit hangs"),
        Some((
            FeedbackKind::Bug { diagnostics: true },
            "--no-diagnosticsit hangs".into()
        ))
    );
    assert_eq!(
        requested("/bug", "feature flags are ignored"),
        Some((
            FeedbackKind::Bug { diagnostics: true },
            "feature flags are ignored".into()
        ))
    );
    assert_eq!(
        requested("/feedback", "feature a dark theme"),
        Some((FeedbackKind::Feature, "a dark theme".into()))
    );
    assert_eq!(
        requested("/feedback", "featured tips are nice"),
        Some((FeedbackKind::Feedback, "featured tips are nice".into()))
    );
    for (command, arg) in [
        ("/bug", "  "),
        ("/bug", "--no-diagnostics "),
        ("/feedback", ""),
        ("/feedback", "feature"),
    ] {
        assert_eq!(requested(command, arg), None, "{command} {arg:?}");
    }
}

#[test]
fn the_usage_says_what_a_report_of_a_bug_carries() {
    for named in [
        "this CLI's version",
        "your operating system",
        "this CLI's language",
        "`agi doctor` check that did not pass",
        "`~` for your home folder",
        "`<project>` for this project",
        "nothing in the file is sent",
        "/bug --no-diagnostics",
    ] {
        assert!(USAGE.contains(named), "{named} is not in: {USAGE}");
    }
    assert!(DIAGNOSTICS_ATTACHED.contains("file locations shortened"));
}

#[test]
fn message_at_the_limit_is_sent_whole() {
    let body = format!("  {}  ", "a".repeat(MESSAGE_LIMIT));
    assert_eq!(admitted_message(&body).unwrap(), "a".repeat(MESSAGE_LIMIT));
}

#[test]
fn message_over_the_limit_is_refused_not_clipped() {
    let body = format!("{}tail condition", "a".repeat(MESSAGE_LIMIT));
    let error = admitted_message(&body).unwrap_err().to_string();
    assert!(error.contains("the limit is 10000"), "{error}");
    assert!(error.contains("shorten it by 14 characters"), "{error}");
}

#[test]
fn limit_counts_utf16_units_like_the_server() {
    let body = "\u{1F600}".repeat(MESSAGE_LIMIT / 2 + 1);
    assert!(body.chars().count() <= MESSAGE_LIMIT);
    assert!(admitted_message(&body).is_err());
    let fits = "\u{1F600}".repeat(MESSAGE_LIMIT / 2);
    assert_eq!(admitted_message(&fits).unwrap(), fits);
}

/// A subject over the server's limit is a 400, and a 400 is not sent again.
#[test]
fn a_long_subject_is_shortened_by_the_units_the_server_counts() {
    for line in ["\u{1F600}".repeat(150), "a".repeat(500)] {
        let subject = subject(ReportType::Bug, &line);
        let units = subject.encode_utf16().count();
        assert!(
            (SUBJECT_LIMIT - 1..=SUBJECT_LIMIT).contains(&units),
            "{units}"
        );
        assert!(subject.ends_with('…'), "{subject}");
    }
    assert_eq!(
        subject(ReportType::General, "short\nmore"),
        "Feedback: short"
    );
}

#[test]
fn the_facts_name_this_build_and_an_unreadable_system_version_is_left_out() {
    let facts = installation(os_version());
    assert_eq!(facts.app_version, env!("CARGO_PKG_VERSION"));
    assert!(facts.os_version.is_some_and(|version| version.len() > 1));
    for unreadable in [None, Some(" \r\n".to_string())] {
        let facts = serde_json::to_value(installation(unreadable)).unwrap();
        assert!(facts.get("osVersion").is_none(), "{facts}");
    }
}

#[test]
fn the_bundle_keeps_to_what_the_server_reads() {
    use crate::doctor::{DoctorCheck, DoctorReport, DoctorStatus, DoctorSummary};
    let report = DoctorReport {
        version: "1.2.3".to_string(),
        generated_at: "2026-12-26T09:30:00.250Z".to_string(),
        cwd: "/home/someone/private-project".to_string(),
        summary: DoctorSummary {
            overall: DoctorStatus::Fail,
            pass: 0,
            warn: 0,
            fail: 1,
            unknown: 0,
        },
        checks: vec![DoctorCheck {
            id: "mcp.servers".to_string(),
            title: "MCP".to_string(),
            status: DoctorStatus::Fail,
            message: "\u{1F600} not reachable ".repeat(400),
            details: Vec::new(),
            shared_message: None,
        }],
    };
    let bundle = bundle(&report).unwrap();
    assert_eq!(bundle["collectedAt"], "2026-12-26T09:30:00.250Z");
    assert_eq!(bundle["recentEvents"][0]["at"], "2026-12-26T09:30:00.250Z");
    let message = bundle["recentEvents"][0]["message"].as_str().unwrap();
    assert!(message.encode_utf16().count() <= DIAGNOSTIC_MESSAGE_LIMIT);
    assert!(!bundle.to_string().contains("private-project"));
}

#[tokio::test]
async fn a_local_or_byok_session_never_sends_feedback() {
    use crate::platform::runtime::session::PrivacyMode;
    for mode in [PrivacyMode::Local, PrivacyMode::Byok] {
        let kind = FeedbackKind::Bug { diagnostics: true };
        let reply = crate::cloud::send_feedback(mode, kind, "it broke").await;
        assert_eq!(reply, CloudError::NotManaged(mode).to_string());
    }
}

#[tokio::test]
async fn a_sent_report_is_not_kept_and_names_what_was_attached() {
    let (base, received) = inbox(vec![(200, json!({ "success": true }))]).await;
    let client = client_for("account-a", &base);
    let queue = tempfile::tempdir().unwrap();

    let mut report = report_written_at(Utc::now(), "it hangs");
    let plain = send_or_save(&client, queue.path(), report.clone()).await;
    assert_eq!(
        plain,
        "Bug report sent to the AGI Workforce team. Thank you."
    );
    assert!(received.lock().unwrap()[0].get("diagnostics").is_none());

    report.diagnostics = Some(json!({ "surface": "cli" }));
    let with_bundle = send_or_save(&client, queue.path(), report).await;
    assert!(with_bundle.contains("Diagnostics were attached"));
    assert!(with_bundle.contains("/bug --no-diagnostics"));
    assert_eq!(received.lock().unwrap()[1]["diagnostics"]["surface"], "cli");
    assert!(saved_files(queue.path()).is_empty());
}

#[tokio::test]
async fn a_report_the_server_could_not_take_is_saved_and_the_person_is_told() {
    let answers = [
        (503, json!({ "error": { "message": "Try again later" } })),
        (429, json!({ "error": { "message": "Too many requests" } })),
        (403, json!({ "error": { "message": "Sign in again" } })),
        (426, json!({ "error": { "message": "Update the CLI" } })),
        (404, json!({ "error": { "message": "Not found" } })),
        (408, json!({ "error": { "message": "Too slow" } })),
        (409, json!({ "error": { "message": "Try again" } })),
        (425, json!({ "error": { "message": "Too early" } })),
        (451, json!({ "error": { "message": "Blocked by a proxy" } })),
        (200, json!({ "success": false })),
        (200, json!("not the inbox")),
    ];
    for (status, answer) in answers {
        let (base, _) = inbox(vec![(status, answer.clone())]).await;
        let client = client_for("account-a", &base);
        let queue = tempfile::tempdir().unwrap();
        let report = report_written_at(Utc::now(), "it hangs");
        let told = send_or_save(&client, queue.path(), report).await;
        assert!(
            told.contains("was not sent yet"),
            "{status} {answer}: {told}"
        );
        assert!(told.contains("saved on this machine"), "{status}: {told}");
        assert_eq!(saved_files(queue.path()).len(), 1, "{status} {answer}");
    }
}

#[tokio::test]
async fn an_unreachable_server_saves_the_report() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    drop(listener);
    let queue = tempfile::tempdir().unwrap();
    let report = report_written_at(Utc::now(), "it hangs");
    let told = send_or_save(&client_for("account-a", &base), queue.path(), report).await;
    assert!(told.contains("saved on this machine"), "{told}");
    assert_eq!(saved_files(queue.path()).len(), 1);
}

#[tokio::test]
async fn a_refused_report_is_never_saved() {
    for status in [400, 413, 415, 422] {
        let refusal = json!({ "error": { "message": "Invalid feedback payload" } });
        let (base, received) = inbox(vec![(status, refusal)]).await;
        let client = client_for("account-a", &base);
        let queue = tempfile::tempdir().unwrap();
        let report = report_written_at(Utc::now(), "it hangs");
        let told = send_or_save(&client, queue.path(), report).await;
        assert_eq!(
            told,
            format!("Bug report was not sent: Invalid feedback payload (HTTP {status})")
        );
        assert_eq!(received.lock().unwrap().len(), 1);
        assert!(saved_files(queue.path()).is_empty(), "{status}");
    }
}

#[tokio::test]
async fn a_report_with_no_room_left_is_not_said_to_be_saved() {
    let (base, _) = inbox(vec![(503, json!({}))]).await;
    let client = client_for("account-a", &base);
    let queue = tempfile::tempdir().unwrap();
    for index in 0..feedback_queue::MAX_SAVED_REPORTS {
        let report = report_written_at(Utc::now(), &format!("report {index}"));
        feedback_queue::save(queue.path(), &client, &report).unwrap();
    }
    let report = report_written_at(Utc::now(), "one too many");
    let told = send_or_save(&client, queue.path(), report).await;
    assert!(told.contains("was not saved either"), "{told}");
    assert!(!told.contains("next time you run"), "{told}");
    assert_eq!(
        saved_files(queue.path()).len(),
        feedback_queue::MAX_SAVED_REPORTS
    );
}

/// The answer to the first try is lost although the server may hold the report,
/// and this machine has no room for it, so the person sends it again.
#[tokio::test]
async fn the_same_words_sent_again_after_no_answer_keep_their_report_id() {
    let (base, received) = inbox(vec![
        (503, json!({})),
        (503, json!({})),
        (200, json!({ "success": true })),
        (200, json!({ "success": true })),
    ])
    .await;
    let client = client_for("account-a", &base);
    let queue = tempfile::tempdir().unwrap();
    for index in 0..feedback_queue::MAX_SAVED_REPORTS {
        let report = report_written_at(Utc::now(), &format!("report {index}"));
        feedback_queue::save(queue.path(), &client, &report).unwrap();
    }
    for message in ["it hangs", "it crashes", "it hangs", "it hangs"] {
        let report = report_written_at(Utc::now(), message);
        send_or_save(&client, queue.path(), report).await;
    }
    let received = received.lock().unwrap();
    let id = |index: usize| &received[index]["report_id"];
    assert_ne!(id(0), id(1), "other words are another report");
    assert_eq!(
        id(0),
        id(2),
        "the same words sent again are the same report"
    );
    assert_ne!(id(2), id(3), "a delivered report is over");
}

#[tokio::test]
async fn sending_a_waiting_report_again_sends_that_report_and_not_a_second_one() {
    let (base, received) = inbox(vec![
        (503, json!({})),
        (503, json!({})),
        (200, json!({ "success": true })),
    ])
    .await;
    let client = client_for("account-a", &base);
    let queue = tempfile::tempdir().unwrap();
    for left in [1, 1, 0] {
        let report = report_written_at(Utc::now(), "it hangs");
        send_or_save(&client, queue.path(), report).await;
        assert_eq!(saved_files(queue.path()).len(), left);
    }
    let received = received.lock().unwrap();
    assert_eq!(received[0]["report_id"], received[1]["report_id"]);
    assert_eq!(received[0]["report_id"], received[2]["report_id"]);
}

#[tokio::test]
async fn a_waiting_report_refused_when_sent_again_keeps_its_words() {
    let (base, _) = inbox(vec![
        (503, json!({})),
        (400, json!({ "error": { "message": "refused here" } })),
    ])
    .await;
    let client = client_for("account-a", &base);
    let queue = tempfile::tempdir().unwrap();
    let mut told = String::new();
    for _ in 0..2 {
        let report = report_written_at(Utc::now(), "it hangs");
        told = send_or_save(&client, queue.path(), report).await;
    }
    let files = saved_files(queue.path());
    assert_eq!(files.len(), 1);
    assert!(std::fs::read_to_string(&files[0])
        .unwrap()
        .contains("it hangs"));
    assert!(
        told.starts_with("Bug report was not sent: refused here"),
        "{told}"
    );
    assert!(told.contains("It will not be sent again"), "{told}");
    assert!(told.contains(&files[0].display().to_string()), "{told}");
}

/// `/bug` from the command to the wire, with the real `agi doctor` bundle.
#[test]
fn a_bug_from_a_managed_session_carries_the_doctor_bundle_unless_it_is_left_out() {
    if crate::tier_cache::test_fixture::rerun_in_isolated_home(
        "cloud::feedback::tests::a_bug_from_a_managed_session_carries_the_doctor_bundle_unless_it_is_left_out",
    ) {
        return;
    }
    let runtime = tokio::runtime::Runtime::new().unwrap();
    runtime.block_on(async {
        use crate::platform::runtime::session::PrivacyMode;
        let (base, received) = inbox(vec![(200, json!({ "success": true }))]).await;
        std::env::set_var("AGIWORKFORCE_API_BASE", &base);
        std::env::set_var(
            "AGIWORKFORCE_JWT",
            crate::tier_cache::test_fixture::session_token("first"),
        );
        for diagnostics in [true, false] {
            let kind = FeedbackKind::Bug { diagnostics };
            let told = crate::cloud::send_feedback(PrivacyMode::Managed, kind, "it hangs").await;
            assert_eq!(
                told.contains("Diagnostics were attached"),
                diagnostics,
                "{told}"
            );
        }
        crate::cloud::send_feedback(PrivacyMode::Managed, FeedbackKind::Feedback, "nice").await;

        let received = received.lock().unwrap();
        assert_eq!(received[0]["metadata"]["type"], "bug");
        assert_eq!(received[0]["diagnostics"]["surface"], "cli");
        assert!(received[0]["diagnostics"]["collectedAt"]
            .as_str()
            .is_some_and(|at| at.ends_with('Z')));
        assert_eq!(
            received[0]["diagnostics"]["appVersion"],
            env!("CARGO_PKG_VERSION")
        );
        assert_eq!(received[1]["metadata"]["type"], "bug");
        assert!(received[1].get("diagnostics").is_none());
        assert_eq!(received[2]["metadata"]["type"], "general");
        assert!(received[2].get("diagnostics").is_none());
        assert_ne!(received[0]["report_id"], received[1]["report_id"]);
    });
}

/// The session ended: the report waits for the same account to sign in.
#[test]
fn a_report_refused_for_an_ended_session_is_saved() {
    if crate::tier_cache::test_fixture::rerun_in_isolated_home(
        "cloud::feedback::tests::a_report_refused_for_an_ended_session_is_saved",
    ) {
        return;
    }
    let runtime = tokio::runtime::Runtime::new().unwrap();
    runtime.block_on(async {
        let (base, _) = inbox(vec![(401, json!({}))]).await;
        let queue = tempfile::tempdir().unwrap();
        let report = report_written_at(Utc::now(), "it hangs");
        let client = client_for("account-a", &base);
        let told = send_or_save(&client, queue.path(), report).await;
        assert!(told.contains("sign in again with `agi login`"), "{told}");
        assert_eq!(saved_files(queue.path()).len(), 1);
    });
}
