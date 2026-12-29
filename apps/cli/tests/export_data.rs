//! `agi export-data` as a person runs it, against an account server on this machine.

mod support;

use std::process::Stdio;

use base64::Engine;
use serde_json::{json, Value};
use support::Gateway;
use tempfile::TempDir;

fn archive(status: &str) -> Value {
    json!({ "archive": {
        "id": "export-1",
        "status": status,
        "delivery": "in_app",
        "requestedAt": "2026-12-29T09:00:00.000Z",
        "readyAt": null,
        "expiresAt": null,
        "volumes": [{
            "volume": 1, "byteCount": 1, "fileCount": 1,
            "downloadPath": "/api/user/export/archives/export-1?volume=1",
        }],
    } })
}

/// What the command prints and asks for when the account's export is `standing`.
fn export(standing: Value) -> (String, Vec<String>, String) {
    let account = Gateway::replying(move |request| {
        let reply = if request.head.starts_with("POST") {
            archive("preparing")
        } else {
            standing.clone()
        };
        (200, ("application/json", reply.to_string()))
    });
    let home = TempDir::new().expect("a home");
    let claims = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(br#"{"sub":"person"}"#);
    let output = support::agi()
        .arg("export-data")
        .current_dir(home.path())
        .env("HOME", home.path())
        .env("AGIWORKFORCE_HOME", home.path().join(".agiworkforce"))
        .env("AGIWORKFORCE_API_BASE", format!("http://{}", account.host))
        .env("AGIWORKFORCE_JWT", format!("e30.{claims}.fixture"))
        .stdin(Stdio::null())
        .output()
        .expect("agi export-data");
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let saved = std::fs::read_dir(home.path())
        .expect("the folder")
        .flatten()
        .any(|entry| entry.file_name().to_string_lossy().ends_with(".zip"));
    assert!(!saved, "an archive was saved");
    let asked = account
        .requests()
        .iter()
        .filter(|request| request.path.starts_with("/api/user/export"))
        .map(|request| {
            let method = request.head.split_whitespace().next().unwrap_or_default();
            format!("{method} {}", request.path)
        })
        .collect();
    (
        String::from_utf8_lossy(&output.stdout).into_owned(),
        asked,
        format!("http://{}/settings/privacy", account.host),
    )
}

// WEB-EXPORT-DEVICE-TOKEN-01
#[test]
fn a_ready_export_names_the_page_to_download_it_and_is_never_fetched() {
    let (printed, asked, page) = export(archive("ready"));
    assert_eq!(
        printed,
        format!("Your account export is ready. Download it in your browser: {page}\n")
    );
    assert_eq!(asked, ["GET /api/user/export/archives"]);
}

#[test]
fn an_export_still_being_prepared_is_reported_and_not_asked_for_again() {
    let (printed, asked, page) = export(archive("preparing"));
    assert!(
        printed.contains("requested at 2026-12-29T09:00:00.000Z"),
        "{printed}"
    );
    assert!(printed.trim_end().ends_with(&page), "{printed}");
    assert_eq!(asked, ["GET /api/user/export/archives"]);
}

#[test]
fn an_account_without_an_export_asks_for_one() {
    let (printed, asked, page) = export(json!({ "archive": null }));
    assert!(printed.contains("is being prepared"), "{printed}");
    assert!(printed.trim_end().ends_with(&page), "{printed}");
    assert_eq!(
        asked,
        ["GET /api/user/export/archives", "POST /api/user/export"]
    );
}
