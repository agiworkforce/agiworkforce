//! `agi mcp-server` saves files the way an agent session does, so it also has
//! to repair one that a crash cut short.
#![cfg(unix)]

mod support;

use sha2::{Digest, Sha256};
use std::os::unix::fs::MetadataExt;

#[test]
fn a_half_saved_file_is_repaired_when_the_server_starts() {
    let before = "the content before the save";
    let after = "THE CONTENT AFTER IT";
    let half_saved = "THE CONtent before the save";
    let home = tempfile::tempdir().unwrap();
    let workspace = tempfile::tempdir().unwrap();
    let file = workspace.path().canonicalize().unwrap().join("notes.txt");
    std::fs::write(&file, half_saved).unwrap();

    let metadata = std::fs::metadata(&file).unwrap();
    let created = metadata
        .created()
        .ok()
        .and_then(|made| made.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|made| made.as_secs());
    let body = format!("{before}{after}");
    let digest: String = Sha256::digest(&body)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    let header = serde_json::json!({
        "target": file,
        "ino": metadata.ino(),
        "created": created,
        "previous_bytes": before.len(),
        "digest": digest,
    });
    let config = home.path().join(".agiworkforce");
    let saves = config.join("interrupted-saves");
    std::fs::create_dir_all(&saves).unwrap();
    let record = saves.join(format!("{}.save", uuid::Uuid::new_v4()));
    std::fs::write(&record, format!("{header}\n{body}")).unwrap();

    let served = support::agi()
        .arg("mcp-server")
        .current_dir(workspace.path())
        .env("HOME", home.path())
        .env("AGIWORKFORCE_HOME", &config)
        .stdin(std::process::Stdio::null())
        .output()
        .unwrap();

    let said = String::from_utf8_lossy(&served.stderr);
    assert_eq!(std::fs::read_to_string(&file).unwrap(), before, "{said}");
    assert!(!record.exists());
    assert!(said.contains("was half saved"), "{said}");
    assert!(served.stdout.is_empty(), "stdout carries the protocol only");
}
