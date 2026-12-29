//! Saves that keep the file's identity, and what makes one safe to interrupt.
//!
//! A replacement by rename would give the file a new inode and drop its ACL,
//! extended attributes and hard-link identity, so an existing file is written
//! over in place. A crash part-way would leave new bytes over old ones. Both
//! versions are therefore flushed to a private folder in the CLI's own home
//! first, and removed once the file is flushed. What a crash leaves there is
//! put back when the folder holding the file is next granted.
//!
//! The copies never lie in the workspace: a sandboxed command can write there,
//! and a copy it planted would be written by the host to a file the sandbox
//! protects.

use super::*;
use serde::{Deserialize, Serialize};
use std::time::Duration;

const DIRECTORY: &str = "interrupted-saves";
const EXTENSION: &str = "save";
/// Matches the largest file a checkpoint holds.
pub(crate) const MAX_RECOVERABLE_BYTES: u64 = 8 * 1024 * 1024;
const MAX_RECORD_BYTES: u64 = 2 * MAX_RECOVERABLE_BYTES + 64 * 1024;
/// A record that cannot be read was cut short before the file was touched. It
/// is left this long, since a save in another process may be writing it.
const UNREADABLE_AFTER: Duration = Duration::from_secs(60 * 60);
/// How long a record whose folder is never granted again is kept.
const FORGOTTEN_AFTER: Duration = Duration::from_secs(30 * 24 * 60 * 60);

#[derive(Serialize, Deserialize)]
struct Header {
    target: String,
    dev: u64,
    ino: u64,
    previous_bytes: usize,
    digest: String,
}

struct Record {
    header: Header,
    previous: Vec<u8>,
    next: Vec<u8>,
}

impl Record {
    fn encode(target: &Path, held: &Metadata, previous: &[u8], next: &[u8]) -> Result<Vec<u8>> {
        let mut body = previous.to_vec();
        body.extend_from_slice(next);
        let mut encoded = serde_json::to_vec(&Header {
            target: target
                .to_str()
                .context("the file path is not valid UTF-8")?
                .to_string(),
            dev: held.dev(),
            ino: held.ino(),
            previous_bytes: previous.len(),
            digest: revision_of(&body),
        })?;
        encoded.push(b'\n');
        encoded.append(&mut body);
        Ok(encoded)
    }

    fn decode(encoded: &[u8]) -> Option<Self> {
        let end = encoded.iter().position(|byte| *byte == b'\n')?;
        let header: Header = serde_json::from_slice(&encoded[..end]).ok()?;
        let body = &encoded[end + 1..];
        if header.previous_bytes > body.len() || revision_of(body) != header.digest {
            return None;
        }
        let (previous, next) = body.split_at(header.previous_bytes);
        Some(Self {
            previous: previous.to_vec(),
            next: next.to_vec(),
            header,
        })
    }

    /// Whether `current` can only be this save cut short: each byte is one the
    /// save would have left there, or a zero in the part it was adding. A file
    /// somebody has edited since does not match and is left alone.
    fn was_cut_short(&self, current: &[u8]) -> bool {
        let (previous, next) = (&self.previous, &self.next);
        current != previous.as_slice()
            && current != next.as_slice()
            && current.len() >= previous.len().min(next.len())
            && current.len() <= previous.len().max(next.len())
            && current
                .iter()
                .enumerate()
                .all(|(index, byte)| match previous.get(index) {
                    Some(old) => byte == old || next.get(index) == Some(byte),
                    None => *byte == 0 || next.get(index) == Some(byte),
                })
    }
}

/// A record on disk, locked for as long as its save runs. Dropping it unlocks
/// it and leaves it there; only [`PendingSave::finish`] removes it.
struct PendingSave {
    directory: DirectoryAuthority,
    name: PathBuf,
    lock: super::instructions::HeldFileLock,
}

impl PendingSave {
    fn begin(target: &Path, held: &Metadata, previous: &[u8], next: &[u8]) -> Result<Self> {
        let encoded = Record::encode(target, held, previous, next)?;
        let base = crate::config::CliConfig::config_dir()?;
        std::fs::create_dir_all(&base)?;
        let directory = storage(&base, true)?;
        let name = PathBuf::from(format!("{}.{EXTENSION}", uuid::Uuid::new_v4()));
        let mut options = OpenOptions::new();
        options
            .read(true)
            .write(true)
            .create_new(true)
            .follow(FollowSymlinks::No);
        #[cfg(unix)]
        {
            use confined::OpenOptionsExt;
            options.mode(0o600);
        }
        let file = confined::open(&directory.file, &name, &options)?;
        let written = (|| -> Result<()> {
            file.try_lock()?;
            (&file).write_all(&encoded)?;
            file.sync_all()?;
            directory.sync_directory()
        })();
        if let Err(error) = written {
            drop(file);
            let _ = confined::remove_file(&directory.file, &name);
            return Err(error);
        }
        Ok(Self {
            directory,
            name,
            lock: super::instructions::HeldFileLock::new(file),
        })
    }

    fn finish(self) {
        let Self {
            directory,
            name,
            lock,
        } = self;
        // Windows does not remove a file that is still open.
        drop(lock);
        let _ = confined::remove_file(&directory.file, &name);
    }
}

#[cfg(test)]
static FAILING_SAVES: std::sync::LazyLock<std::sync::Mutex<std::collections::HashSet<PathBuf>>> =
    std::sync::LazyLock::new(Default::default);

/// Make the next [`save_in_place`] of `target` fail after its bytes are
/// written and before the file is cut to length.
#[cfg(test)]
pub(crate) fn fail_next_save_of(target: &Path) {
    FAILING_SAVES.lock().unwrap().insert(target.to_path_buf());
}

fn storage(base: &Path, create: bool) -> Result<DirectoryAuthority> {
    let base = DirectoryAuthority::open(base)?;
    let name = Path::new(DIRECTORY);
    if !create {
        return base.child(name, false);
    }
    #[cfg(unix)]
    return base.private_child(name);
    #[cfg(not(unix))]
    base.child(name, true)
}

fn is_full(error: &anyhow::Error) -> bool {
    error.downcast_ref::<std::io::Error>().is_some_and(|error| {
        matches!(
            error.kind(),
            std::io::ErrorKind::StorageFull | std::io::ErrorKind::QuotaExceeded
        )
    })
}

fn overwrite(
    file: &mut File,
    bytes: &[u8],
    before_cut: impl FnOnce() -> std::io::Result<()>,
) -> std::io::Result<()> {
    file.seek(SeekFrom::Start(0))?;
    file.write_all(bytes)?;
    before_cut()?;
    file.set_len(bytes.len() as u64)?;
    file.sync_all()
}

/// Write `bytes` over the open `file`, which lies at `target`. The new bytes
/// go over the old ones and the file is cut to length afterwards, so no moment
/// leaves it empty. A failure puts `previous` back, and a crash is repaired
/// when the folder is next granted. A file with no readable `previous` (write
/// only, or over the limit) has nothing to put back.
pub(crate) fn save_in_place(
    file: &mut File,
    target: &Path,
    previous: Option<&[u8]>,
    bytes: &[u8],
    before_cut: impl FnOnce() -> std::io::Result<()>,
) -> Result<()> {
    let recoverable = previous.filter(|previous| {
        !previous.is_empty()
            && previous.len() as u64 <= MAX_RECOVERABLE_BYTES
            && bytes.len() as u64 <= MAX_RECOVERABLE_BYTES
    });
    let pending = match recoverable {
        Some(previous) => {
            match PendingSave::begin(target, &Metadata::from_file(file)?, previous, bytes) {
                Ok(pending) => Some(pending),
                Err(error) if is_full(&error) => {
                    return Err(error.context("the disk is full, so the file was left as it was"));
                }
                // A home that cannot be written must not stop every save.
                Err(error) => {
                    tracing::warn!("this save cannot be repaired if it is interrupted: {error:#}");
                    None
                }
            }
        }
        None => None,
    };
    let written = overwrite(file, bytes, || {
        #[cfg(test)]
        if FAILING_SAVES.lock().unwrap().remove(target) {
            return Err(std::io::Error::other("the write failed"));
        }
        before_cut()
    });
    let settled = match (&written, previous) {
        (Ok(()), _) => true,
        (Err(_), Some(previous)) => overwrite(file, previous, || Ok(())).is_ok(),
        (Err(_), None) => false,
    };
    if let (true, Some(pending)) = (settled, pending) {
        pending.finish();
    }
    Ok(written?)
}

/// Read what `file` holds, for [`save_in_place`]. `None` when it is not a
/// regular file, cannot be read or is too large to hold.
pub(crate) fn held_bytes(file: &mut File) -> Option<Vec<u8>> {
    if !file.metadata().ok()?.is_file() {
        return None;
    }
    let mut bytes = Vec::new();
    file.seek(SeekFrom::Start(0)).ok()?;
    Read::by_ref(file)
        .take(MAX_RECOVERABLE_BYTES + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() as u64 <= MAX_RECOVERABLE_BYTES).then_some(bytes)
}

impl DirectoryAuthority {
    /// Put back every file under this folder that a crash left half saved.
    /// Never fails the grant: what cannot be repaired stays recorded.
    pub(super) fn repair_interrupted_saves(&self) {
        let Ok(base) = crate::config::CliConfig::config_dir() else {
            return;
        };
        let Ok(directory) = storage(&base, false) else {
            return;
        };
        let Ok(entries) = confined::read_base_dir(&directory.file) else {
            return;
        };
        for entry in entries.flatten() {
            let name = PathBuf::from(entry.file_name());
            if name.extension() != Some(std::ffi::OsStr::new(EXTENSION)) {
                continue;
            }
            if let Err(error) = self.repair_from(&directory, &name) {
                tracing::warn!("an interrupted save could not be repaired: {error:#}");
            }
        }
    }

    fn repair_from(&self, records: &DirectoryAuthority, name: &Path) -> Result<()> {
        let mut options = OpenOptions::new();
        options
            .read(true)
            .write(true)
            .follow(FollowSymlinks::No)
            .nonblock(true);
        let file = match confined::open(&records.file, name, &options) {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(error.into()),
        };
        let metadata = Metadata::from_file(&file)?;
        validate_regular(&metadata, MAX_RECORD_BYTES)?;
        let mut encoded = Vec::new();
        (&file).take(MAX_RECORD_BYTES).read_to_end(&mut encoded)?;
        let age = metadata
            .modified()?
            .into_std()
            .elapsed()
            .unwrap_or_default();
        let record = Record::decode(&encoded);
        let relative = record.as_ref().and_then(|record| {
            Path::new(&record.header.target)
                .strip_prefix(&self.path)
                .ok()
        });
        let expired = age
            > if record.is_some() {
                FORGOTTEN_AFTER
            } else {
                UNREADABLE_AFTER
            };
        // The lock is taken only to act. Taking it to look would make another
        // folder's grant hide this record from the grant that can repair it,
        // and make a save that is just starting go on without its copy.
        if relative.is_none() && !expired {
            return Ok(());
        }
        // Held means the save is still running, here or in another process.
        if file.try_lock().is_err() {
            return Ok(());
        }
        let lock = super::instructions::HeldFileLock::new(file);
        // Gone means that save finished between the read and the lock, and a
        // later one may be writing the file now.
        match confined::open(&records.file, name, &options) {
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(error.into()),
        }
        if let (Some(record), Some(relative)) = (&record, relative) {
            match self.put_back(relative, record) {
                Err(error) if !expired => return Err(error),
                _ => {}
            }
        }
        drop(lock);
        confined::remove_file(&records.file, name)?;
        Ok(())
    }

    fn put_back(&self, relative: &Path, record: &Record) -> Result<()> {
        let (parent, leaf) = match self.parent(relative, false) {
            Ok(value) => value,
            Err(error) if is_not_found(&error) => return Ok(()),
            Err(error) => return Err(error),
        };
        let mut options = OpenOptions::new();
        options
            .read(true)
            .write(true)
            .follow(FollowSymlinks::No)
            .nonblock(true);
        let mut file = match confined::open(&parent, &leaf, &options) {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(error.into()),
        };
        let opened = Metadata::from_file(&file)?;
        if !opened.is_file()
            || opened.dev() != record.header.dev
            || opened.ino() != record.header.ino
        {
            return Ok(());
        }
        let cut_short = held_bytes(&mut file).is_some_and(|now| record.was_cut_short(&now));
        if cut_short {
            overwrite(&mut file, &record.previous, || Ok(()))?;
            tracing::warn!(
                "{} was half saved when the last run stopped, so its previous content was put back",
                record.header.target
            );
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LEAF: &str = "notes.txt";
    const BEFORE: &[u8] = b"the content before the save, which is the longer of the two";
    const AFTER: &[u8] = b"THE CONTENT AFTER IT";

    struct Interrupted {
        _temporary: tempfile::TempDir,
        root: PathBuf,
        path: PathBuf,
    }

    fn records_for(root: &Path) -> Vec<PathBuf> {
        let base = crate::config::CliConfig::config_dir().unwrap();
        let Ok(entries) = std::fs::read_dir(base.join(DIRECTORY)) else {
            return Vec::new();
        };
        entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| {
                std::fs::read(path)
                    .ok()
                    .and_then(|encoded| Record::decode(&encoded))
                    .is_some_and(|record| Path::new(&record.header.target).starts_with(root))
            })
            .collect()
    }

    /// Stop a save after `written` of its bytes, as a killed process would:
    /// nothing after that point runs.
    fn interrupt_after(written: &'static [u8]) -> Interrupted {
        let temporary = tempfile::tempdir().unwrap();
        let root = temporary.path().canonicalize().unwrap();
        let path = root.join(LEAF);
        std::fs::write(&path, BEFORE).unwrap();
        let mut file = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(&path)
            .unwrap();
        let held = Metadata::from_file(&file).unwrap();
        let pending = PendingSave::begin(&path, &held, BEFORE, AFTER).unwrap();
        file.write_all(written).unwrap();
        drop(pending);
        Interrupted {
            _temporary: temporary,
            root,
            path,
        }
    }

    // CLI-FILE-WRITE-TRUNCATES-FIRST-01
    #[test]
    fn a_save_cut_short_is_put_back_when_the_folder_is_next_granted() {
        let interrupted = interrupt_after(&AFTER[..7]);
        assert!(std::fs::read(&interrupted.path)
            .unwrap()
            .starts_with(b"THE CONtent"));
        WorkspaceFileAuthority::new(&interrupted.root).unwrap();
        assert_eq!(std::fs::read(&interrupted.path).unwrap(), BEFORE);
        assert!(records_for(&interrupted.root).is_empty());
    }

    #[test]
    fn a_save_that_reached_the_file_before_the_crash_is_kept() {
        let interrupted = interrupt_after(AFTER);
        std::fs::write(&interrupted.path, AFTER).unwrap();
        WorkspaceFileAuthority::new(&interrupted.root).unwrap();
        assert_eq!(std::fs::read(&interrupted.path).unwrap(), AFTER);
        assert!(records_for(&interrupted.root).is_empty());
    }

    #[test]
    fn a_file_edited_after_the_crash_is_left_alone() {
        let interrupted = interrupt_after(&AFTER[..7]);
        let edited = b"somebody repaired this by hand";
        std::fs::write(&interrupted.path, edited).unwrap();
        WorkspaceFileAuthority::new(&interrupted.root).unwrap();
        assert_eq!(std::fs::read(&interrupted.path).unwrap(), edited);
    }

    #[cfg(unix)]
    #[test]
    fn a_file_replaced_after_the_crash_is_left_alone() {
        let interrupted = interrupt_after(&AFTER[..7]);
        let torn = std::fs::read(&interrupted.path).unwrap();
        let replacement = interrupted.root.join("replacement");
        std::fs::write(&replacement, &torn).unwrap();
        std::fs::rename(&replacement, &interrupted.path).unwrap();
        WorkspaceFileAuthority::new(&interrupted.root).unwrap();
        assert_eq!(std::fs::read(&interrupted.path).unwrap(), torn);
    }

    #[test]
    fn a_save_still_running_is_not_repaired_under_it() {
        let temporary = tempfile::tempdir().unwrap();
        let root = temporary.path().canonicalize().unwrap();
        let path = root.join(LEAF);
        std::fs::write(&path, BEFORE).unwrap();
        let mut file = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(&path)
            .unwrap();
        save_in_place(&mut file, &path, Some(BEFORE), AFTER, || {
            let torn = std::fs::read(&path)?;
            WorkspaceFileAuthority::new(&root).unwrap();
            assert_eq!(std::fs::read(&path)?, torn);
            Ok(())
        })
        .unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), AFTER);
        assert!(records_for(&root).is_empty());
    }

    #[test]
    fn a_folder_that_was_not_granted_is_not_touched() {
        let interrupted = interrupt_after(&AFTER[..7]);
        let torn = std::fs::read(&interrupted.path).unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        WorkspaceFileAuthority::new(elsewhere.path()).unwrap();
        assert_eq!(std::fs::read(&interrupted.path).unwrap(), torn);
        assert_eq!(records_for(&interrupted.root).len(), 1);
    }

    #[test]
    fn a_folder_granted_elsewhere_at_the_same_moment_does_not_hide_a_repair() {
        use std::sync::atomic::{AtomicBool, Ordering};
        let elsewhere = tempfile::tempdir().unwrap();
        let done = AtomicBool::new(false);
        let missed = std::thread::scope(|scope| {
            for _ in 0..4 {
                scope.spawn(|| {
                    while !done.load(Ordering::Relaxed) {
                        WorkspaceFileAuthority::new(elsewhere.path()).unwrap();
                    }
                });
            }
            let missed = (0..100)
                .filter(|_| {
                    let interrupted = interrupt_after(&AFTER[..7]);
                    WorkspaceFileAuthority::new(&interrupted.root).unwrap();
                    std::fs::read(&interrupted.path).unwrap() != BEFORE
                })
                .count();
            done.store(true, Ordering::Relaxed);
            missed
        });
        assert_eq!(missed, 0, "of 100 half-saved files");
    }

    #[test]
    fn a_growing_save_cut_short_by_a_power_loss_is_recognised() {
        let record = |previous: &[u8], next: &[u8]| Record {
            header: Header {
                target: String::new(),
                dev: 0,
                ino: 0,
                previous_bytes: previous.len(),
                digest: String::new(),
            },
            previous: previous.to_vec(),
            next: next.to_vec(),
        };
        let growing = record(b"abcd", b"ABCDEFGH");
        assert!(growing.was_cut_short(b"ABcdEF\0\0"));
        assert!(!growing.was_cut_short(b"ABcdEF\0x"));
        assert!(!growing.was_cut_short(b"ABCDEFGH"));
        assert!(!growing.was_cut_short(b"abcd"));
        assert!(!growing.was_cut_short(b"abc"));
    }

    #[cfg(unix)]
    #[test]
    fn a_record_is_private_to_this_user() {
        use std::os::unix::fs::PermissionsExt;
        let interrupted = interrupt_after(&AFTER[..7]);
        let record = records_for(&interrupted.root).pop().unwrap();
        let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&record), 0o600);
        assert_eq!(mode(record.parent().unwrap()), 0o700);
    }
}
