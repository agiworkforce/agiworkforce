//! The account-skills folder belongs to the sync: whatever the account no
//! longer lists is removed from it, so the user's own `skills/` folder must
//! never be written here.

use std::path::{Path, PathBuf};

use serde::Deserialize;

use super::client::{CloudClient, CloudError};

pub const SKILLS_PATH: &str = "/api/skills";
pub const ACCOUNT_SKILLS_DIR: &str = "account-skills";
const SKILL_ENTRY_FILE: &str = "SKILL.md";
const MAX_SKILL_FILES: usize = 64;
const MAX_SKILL_FILE_BYTES: u64 = 1_000_000;

#[derive(Debug, Clone, Deserialize)]
pub struct AccountSkill {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub lifecycle: Option<String>,
    #[serde(default)]
    pub downloadable: bool,
    /// Hash of the whole skill package, so an unchanged skill is not
    /// downloaded again.
    #[serde(default, rename = "treeHash")]
    pub tree_hash: Option<String>,
}

#[derive(Debug, Deserialize)]
struct SkillList {
    #[serde(default)]
    skills: Vec<AccountSkill>,
}

#[derive(Debug, Deserialize)]
struct SkillBody {
    body: String,
}

#[derive(Debug, Deserialize)]
struct SkillFiles {
    #[serde(default)]
    files: Vec<SkillFileEntry>,
}

#[derive(Debug, Deserialize)]
struct SkillFileEntry {
    path: String,
    #[serde(default)]
    size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SyncedSkill {
    pub name: String,
    pub document: String,
    pub files: Vec<(String, Vec<u8>)>,
}

pub fn account_skills_dir(config_dir: &Path) -> PathBuf {
    config_dir.join(ACCOUNT_SKILLS_DIR)
}

pub const ACCOUNT_SKILLS_STAMP: &str = ".synced";

pub fn account_skills_belong_to(dir: &Path, owner: Option<&str>) -> bool {
    let Some(owner) = owner.map(str::trim).filter(|owner| !owner.is_empty()) else {
        return false;
    };
    std::fs::read_to_string(dir.join(ACCOUNT_SKILLS_STAMP))
        .is_ok_and(|stamped| stamped.trim() == owner)
}

/// The name becomes a folder name, so it must be one plain path component.
fn safe_skill_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && !name.starts_with('.')
}

pub fn skill_document(skill: &AccountSkill, body: &str) -> String {
    let description = skill
        .description
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    format!(
        "---\nname: {}\ndescription: {}\n---\n\n{}\n",
        skill.name,
        description,
        body.trim_end()
    )
}

fn path_segment(value: &str) -> String {
    value
        .bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (byte as char).to_string()
            }
            other => format!("%{other:02X}"),
        })
        .collect()
}

fn decode_skill_document(bytes: Vec<u8>) -> Result<String, CloudError> {
    if bytes.is_empty() || bytes.len() as u64 > MAX_SKILL_FILE_BYTES {
        return Err(CloudError::Decode(
            "the downloaded skill entry is empty or exceeds the file limit".to_string(),
        ));
    }
    String::from_utf8(bytes)
        .map_err(|_| CloudError::Decode("the downloaded skill entry is not UTF-8".to_string()))
}

async fn fetch_skill(
    client: &CloudClient,
    skill: &AccountSkill,
) -> Result<SyncedSkill, CloudError> {
    let base = format!("{SKILLS_PATH}/{}", path_segment(&skill.name));
    let document = if skill.downloadable {
        let (bytes, _) = client
            .get_bytes_with_header(&format!("{base}/files/{SKILL_ENTRY_FILE}?download=1"), None)
            .await?;
        decode_skill_document(bytes)?
    } else {
        let body: SkillBody = client.get(&base, &[]).await?;
        skill_document(skill, &body.body)
    };
    let listed: SkillFiles = client.get(&format!("{base}/files"), &[]).await?;
    let mut files = Vec::new();
    for entry in listed
        .files
        .iter()
        .filter(|entry| entry.path != SKILL_ENTRY_FILE)
        .filter(|entry| entry.size <= MAX_SKILL_FILE_BYTES)
        .filter(|entry| crate::sync::is_contained_relative_path(&entry.path))
        .take(MAX_SKILL_FILES)
    {
        let path = entry
            .path
            .split('/')
            .map(path_segment)
            .collect::<Vec<_>>()
            .join("/");
        let (bytes, _) = client
            .get_bytes_with_header(&format!("{base}/files/{path}?download=1"), None)
            .await?;
        if bytes.len() as u64 <= MAX_SKILL_FILE_BYTES {
            files.push((entry.path.clone(), bytes));
        }
    }
    Ok(SyncedSkill {
        name: skill.name.clone(),
        document,
        files,
    })
}

/// Records which package each synced skill came from (`name` to `treeHash`).
const MANIFEST_FILE: &str = ".manifest.json";
/// One sync downloads every file of every changed skill and can exhaust the
/// catalog's per-minute allowance. A refusal waits this long before trying the
/// same skill again, at most [`MAX_RATE_LIMIT_WAITS`] times in one sync; after
/// that the sync stops, keeps what it has, and the next session goes on.
const RATE_LIMIT_WAIT: std::time::Duration = std::time::Duration::from_secs(20);
const MAX_RATE_LIMIT_WAITS: usize = 2;

/// What one sync did.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct SyncOutcome {
    /// Skills downloaded and written.
    pub synced: usize,
    /// Skills left as they were on disk: unchanged, or not reached.
    pub kept: usize,
    /// False when a skill could not be fetched, so the next session tries again.
    pub complete: bool,
}

/// Where a sync gets skills from and how it waits; the network in use,
/// something else in tests.
pub(crate) trait SkillSource {
    async fn fetch(&mut self, skill: &AccountSkill) -> Result<SyncedSkill, CloudError>;
    async fn wait(&mut self, duration: std::time::Duration);
}

struct NetworkSource<'a> {
    client: &'a CloudClient,
}

impl SkillSource for NetworkSource<'_> {
    async fn fetch(&mut self, skill: &AccountSkill) -> Result<SyncedSkill, CloudError> {
        fetch_skill(self.client, skill).await
    }

    async fn wait(&mut self, duration: std::time::Duration) {
        tokio::time::sleep(duration).await;
    }
}

/// Brings `dir` in line with the account's list. A draft is its author's work
/// in progress and is not offered to sessions.
pub async fn sync_account_skills(
    client: &CloudClient,
    dir: &Path,
) -> Result<SyncOutcome, CloudError> {
    let list: SkillList = client.get(SKILLS_PATH, &[]).await?;
    let listed: Vec<AccountSkill> = list
        .skills
        .into_iter()
        .filter(|skill| safe_skill_name(&skill.name))
        .filter(|skill| skill.lifecycle.as_deref() != Some("draft"))
        .collect();
    sync_listed_skills(&listed, dir, &mut NetworkSource { client })
        .await
        .map_err(|error| {
            CloudError::LocalFile(format!("could not save the account's skills: {error}"))
        })
}

fn read_manifest(dir: &Path) -> std::collections::HashMap<String, String> {
    std::fs::read(dir.join(MANIFEST_FILE))
        .ok()
        .and_then(|raw| serde_json::from_slice(&raw).ok())
        .unwrap_or_default()
}

/// Each skill is written as soon as it arrives, so a sync cut short keeps what
/// it fetched; a skill that could not be fetched keeps its previous copy.
/// Only a skill the account no longer lists is removed.
pub(crate) async fn sync_listed_skills(
    listed: &[AccountSkill],
    dir: &Path,
    source: &mut impl SkillSource,
) -> std::io::Result<SyncOutcome> {
    std::fs::create_dir_all(dir)?;
    let mut manifest = read_manifest(dir);
    let mut outcome = SyncOutcome {
        complete: true,
        ..SyncOutcome::default()
    };
    let mut waits = 0;
    let mut halted = false;
    for skill in listed {
        let on_disk = dir.join(&skill.name).join(SKILL_ENTRY_FILE).is_file();
        let unchanged = on_disk
            && skill.tree_hash.is_some()
            && manifest.get(&skill.name) == skill.tree_hash.as_ref();
        if unchanged || halted {
            if on_disk {
                outcome.kept += 1;
            }
            continue;
        }
        loop {
            match source.fetch(skill).await {
                Ok(synced) => {
                    write_one_skill(dir, &synced)?;
                    match &skill.tree_hash {
                        Some(hash) => manifest.insert(skill.name.clone(), hash.clone()),
                        None => manifest.remove(&skill.name),
                    };
                    outcome.synced += 1;
                    break;
                }
                // Listed but gone by the time it was fetched: nothing to keep.
                Err(CloudError::Api { status: 404, .. }) => break,
                Err(CloudError::Api { status: 429, .. }) if waits < MAX_RATE_LIMIT_WAITS => {
                    waits += 1;
                    source.wait(RATE_LIMIT_WAIT).await;
                }
                Err(error) => {
                    outcome.complete = false;
                    if on_disk {
                        outcome.kept += 1;
                    }
                    halted = matches!(error, CloudError::Api { status: 429, .. });
                    break;
                }
            }
        }
    }
    let listed_names: std::collections::HashSet<&str> =
        listed.iter().map(|skill| skill.name.as_str()).collect();
    for entry in std::fs::read_dir(dir)?.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if entry.path().is_dir() && !listed_names.contains(name.as_str()) {
            std::fs::remove_dir_all(entry.path())?;
        }
    }
    manifest.retain(|name, _| listed_names.contains(name.as_str()));
    std::fs::write(
        dir.join(MANIFEST_FILE),
        serde_json::to_vec(&manifest).unwrap_or_default(),
    )?;
    Ok(outcome)
}

/// Each skill is staged and moved in whole, so a session never reads half of one.
fn write_one_skill(dir: &Path, skill: &SyncedSkill) -> std::io::Result<()> {
    let staging = dir.join(format!(".{}.syncing", skill.name));
    if staging.exists() {
        std::fs::remove_dir_all(&staging)?;
    }
    std::fs::create_dir_all(&staging)?;
    std::fs::write(staging.join(SKILL_ENTRY_FILE), &skill.document)?;
    for (relative, bytes) in &skill.files {
        let target = staging.join(relative);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(target, bytes)?;
    }
    let destination = dir.join(&skill.name);
    if destination.exists() {
        std::fs::remove_dir_all(&destination)?;
    }
    std::fs::rename(&staging, &destination)
}

/// Every listed skill fetched at once, for tests that check what a fetch
/// returns.
#[cfg(test)]
pub async fn fetch_account_skills(client: &CloudClient) -> Result<Vec<SyncedSkill>, CloudError> {
    let list: SkillList = client.get(SKILLS_PATH, &[]).await?;
    let mut synced = Vec::new();
    for skill in list
        .skills
        .iter()
        .filter(|skill| safe_skill_name(&skill.name))
        .filter(|skill| skill.lifecycle.as_deref() != Some("draft"))
    {
        match fetch_skill(client, skill).await {
            Ok(skill) => synced.push(skill),
            Err(CloudError::Api { status: 404, .. }) => {}
            Err(error) => return Err(error),
        }
    }
    Ok(synced)
}

/// The previous full rewrite, for callers that already hold every skill.
#[cfg(test)]
pub fn write_account_skills(dir: &Path, skills: &[SyncedSkill]) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    for skill in skills {
        write_one_skill(dir, skill)?;
    }
    for entry in std::fs::read_dir(dir)?.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !skills.iter().any(|skill| skill.name == name) && entry.path().is_dir() {
            std::fs::remove_dir_all(entry.path())?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downloaded_skill_entry_rejects_non_utf8_instead_of_replacing_bytes() {
        assert!(matches!(
            decode_skill_document(vec![0xff]),
            Err(CloudError::Decode(_))
        ));
    }

    #[test]
    fn downloaded_skill_entry_rejects_empty_content() {
        assert!(matches!(
            decode_skill_document(Vec::new()),
            Err(CloudError::Decode(_))
        ));
    }

    #[test]
    fn downloaded_skill_entry_rejects_content_over_the_existing_file_limit() {
        assert!(matches!(
            decode_skill_document(vec![b'x'; MAX_SKILL_FILE_BYTES as usize + 1]),
            Err(CloudError::Decode(_))
        ));
    }

    fn skill(name: &str, document: &str) -> SyncedSkill {
        SyncedSkill {
            name: name.to_string(),
            document: document.to_string(),
            files: vec![("scripts/run.sh".to_string(), b"echo hi\n".to_vec())],
        }
    }

    fn listed(name: &str, hash: &str) -> AccountSkill {
        AccountSkill {
            name: name.to_string(),
            description: String::new(),
            lifecycle: None,
            downloadable: false,
            tree_hash: Some(hash.to_string()),
        }
    }

    /// Serves skills from memory, refusing the ones named in `refuse` with a
    /// 429 the given number of times (usize::MAX for always).
    struct FakeSource {
        refuse: std::collections::HashMap<String, usize>,
        fetched: Vec<String>,
        waited: Vec<std::time::Duration>,
    }

    impl SkillSource for FakeSource {
        async fn fetch(&mut self, skill: &AccountSkill) -> Result<SyncedSkill, CloudError> {
            self.fetched.push(skill.name.clone());
            if let Some(left) = self.refuse.get_mut(&skill.name) {
                if *left > 0 {
                    *left = left.saturating_sub(1);
                    return Err(CloudError::Api {
                        status: 429,
                        message: "Too many requests".to_string(),
                    });
                }
            }
            Ok(SyncedSkill {
                name: skill.name.clone(),
                document: format!("---\nname: {}\n---\nnew\n", skill.name),
                files: Vec::new(),
            })
        }

        async fn wait(&mut self, duration: std::time::Duration) {
            self.waited.push(duration);
        }
    }

    fn source(refuse: &[(&str, usize)]) -> FakeSource {
        FakeSource {
            refuse: refuse
                .iter()
                .map(|(name, times)| (name.to_string(), *times))
                .collect(),
            fetched: Vec::new(),
            waited: Vec::new(),
        }
    }

    fn entry_text(dir: &Path, name: &str) -> Option<String> {
        std::fs::read_to_string(dir.join(name).join(SKILL_ENTRY_FILE)).ok()
    }

    #[tokio::test]
    async fn a_refusal_mid_sync_keeps_what_was_synced_and_the_previous_copies() {
        let dir = tempfile::tempdir().unwrap();
        write_one_skill(dir.path(), &skill("c-third", "old copy")).unwrap();
        let list = [
            listed("a-first", "h1"),
            listed("b-second", "h2"),
            listed("c-third", "h3"),
            listed("d-fourth", "h4"),
        ];
        let mut fake = source(&[("c-third", usize::MAX)]);
        let outcome = sync_listed_skills(&list, dir.path(), &mut fake)
            .await
            .unwrap();

        assert!(!outcome.complete);
        assert_eq!(outcome.synced, 2);
        assert!(entry_text(dir.path(), "a-first").unwrap().contains("new"));
        assert!(entry_text(dir.path(), "b-second").unwrap().contains("new"));
        assert_eq!(
            entry_text(dir.path(), "c-third").as_deref(),
            Some("old copy")
        );
        // Stopped at the refusal rather than spend more of the allowance.
        assert!(!fake.fetched.contains(&"d-fourth".to_string()));
        assert_eq!(fake.waited, vec![RATE_LIMIT_WAIT; MAX_RATE_LIMIT_WAITS]);

        // The next sync fetches only what is missing or changed.
        let mut next = source(&[]);
        let outcome = sync_listed_skills(&list, dir.path(), &mut next)
            .await
            .unwrap();
        assert!(outcome.complete);
        assert_eq!(
            next.fetched,
            vec!["c-third".to_string(), "d-fourth".to_string()]
        );
    }

    #[tokio::test]
    async fn a_short_refusal_is_waited_out_and_the_skill_still_arrives() {
        let dir = tempfile::tempdir().unwrap();
        let list = [listed("a-first", "h1"), listed("b-second", "h2")];
        let mut fake = source(&[("b-second", 1)]);
        let outcome = sync_listed_skills(&list, dir.path(), &mut fake)
            .await
            .unwrap();
        assert!(outcome.complete);
        assert_eq!(outcome.synced, 2);
        assert_eq!(fake.waited, vec![RATE_LIMIT_WAIT]);
        assert!(entry_text(dir.path(), "b-second").is_some());
    }

    #[tokio::test]
    async fn an_unchanged_skill_is_not_downloaded_again_and_an_unlisted_one_is_removed() {
        let dir = tempfile::tempdir().unwrap();
        let first = [listed("a-first", "h1"), listed("gone", "h9")];
        sync_listed_skills(&first, dir.path(), &mut source(&[]))
            .await
            .unwrap();
        let second = [listed("a-first", "h1"), listed("b-second", "h2")];
        let mut fake = source(&[]);
        let outcome = sync_listed_skills(&second, dir.path(), &mut fake)
            .await
            .unwrap();
        assert_eq!(fake.fetched, vec!["b-second".to_string()]);
        assert_eq!(outcome.kept, 1);
        assert!(!dir.path().join("gone").exists());
        // A new package of the same skill is fetched.
        let changed = [listed("a-first", "h1-new"), listed("b-second", "h2")];
        let mut again = source(&[]);
        sync_listed_skills(&changed, dir.path(), &mut again)
            .await
            .unwrap();
        assert_eq!(again.fetched, vec!["a-first".to_string()]);
    }

    #[test]
    fn a_skill_from_the_account_loads_like_a_local_one() {
        let document = skill_document(
            &AccountSkill {
                name: "pdf-forms".to_string(),
                description: "Fill PDF forms:\n  read fields, then write them".to_string(),
                lifecycle: None,
                downloadable: false,
                tree_hash: None,
            },
            "Read the form first.\n",
        );
        let dir = tempfile::tempdir().unwrap();
        write_account_skills(dir.path(), &[skill("pdf-forms", &document)]).unwrap();

        let loaded = crate::skills::load_skill(&dir.path().join("pdf-forms").join("SKILL.md"))
            .expect("loads");
        assert_eq!(loaded.name, "pdf-forms");
        assert_eq!(
            loaded.description,
            "Fill PDF forms: read fields, then write them"
        );
        assert_eq!(loaded.body.trim(), "Read the form first.");
        assert_eq!(
            std::fs::read(dir.path().join("pdf-forms/scripts/run.sh")).unwrap(),
            b"echo hi\n"
        );
    }

    #[test]
    fn account_skills_load_only_for_the_account_that_synced_them() {
        let dir = tempfile::tempdir().unwrap();
        write_account_skills(dir.path(), &[skill("kept", "---\nname: kept\n---\n")]).unwrap();
        assert!(!account_skills_belong_to(dir.path(), Some("account-a")));

        std::fs::write(dir.path().join(ACCOUNT_SKILLS_STAMP), b"").unwrap();
        assert!(!account_skills_belong_to(dir.path(), Some("account-a")));

        std::fs::write(dir.path().join(ACCOUNT_SKILLS_STAMP), b"account-a").unwrap();
        assert!(account_skills_belong_to(dir.path(), Some("account-a")));
        assert!(!account_skills_belong_to(dir.path(), Some("account-b")));
        assert!(!account_skills_belong_to(dir.path(), None));
    }

    #[test]
    fn a_skill_turned_off_on_the_web_leaves_this_device_on_the_next_sync() {
        let dir = tempfile::tempdir().unwrap();
        write_account_skills(
            dir.path(),
            &[
                skill("kept", "---\nname: kept\n---\n"),
                skill("dropped", "---\nname: dropped\n---\n"),
            ],
        )
        .unwrap();
        write_account_skills(
            dir.path(),
            &[skill("kept", "---\nname: kept\ndescription: v2\n---\n")],
        )
        .unwrap();

        assert!(!dir.path().join("dropped").exists());
        assert!(std::fs::read_to_string(dir.path().join("kept/SKILL.md"))
            .unwrap()
            .contains("v2"));
    }

    #[test]
    fn a_name_that_is_not_one_folder_is_refused() {
        for name in ["", "..", "../escape", "a/b", ".hidden", "a\\b"] {
            assert!(!safe_skill_name(name), "{name:?}");
        }
        assert!(safe_skill_name("pdf-forms_v2"));
        assert_eq!(path_segment("a b/c"), "a%20b%2Fc");
    }
}
