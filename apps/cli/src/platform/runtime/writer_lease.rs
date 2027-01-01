use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use super::session::validate_summary_text;

pub const WRITER_LEASE_EXTENSION: &str = "writer-lease";
pub const WRITER_LEASE_ARBITER_EXTENSION: &str = "writer-lease-lock";
pub const WRITER_LEASE_TTL: std::time::Duration = std::time::Duration::from_secs(120);
pub const WRITER_LEASE_RENEW_INTERVAL: std::time::Duration = std::time::Duration::from_secs(30);
const HOLDER_LABEL_MAX_UTF16: usize = 200;
const HOLDER_ID_MAX_UTF16: usize = 64;
const LEASE_FILE_MAX_BYTES: u64 = 4096;

/// A process's claim on the right to append turns to one managed session.
///
/// The fingerprint check in `ManagedSession::save_to_path` keeps both copies
/// when two writers collide; the lease is what stops them colliding in the
/// first place, and what tells a person which program is writing.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WriterLease {
    pub holder_id: String,
    pub holder_label: String,
    pub pid: u32,
    pub acquired_at: DateTime<Utc>,
    pub renewed_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

impl WriterLease {
    pub fn is_stale(&self, now: DateTime<Utc>) -> bool {
        now >= self.expires_at || !holder_process_alive(self.pid)
    }

    fn is_valid(&self) -> bool {
        validate_summary_text(&self.holder_id, "writer holder id", HOLDER_ID_MAX_UTF16).is_ok()
            && validate_summary_text(&self.holder_label, "writer label", HOLDER_LABEL_MAX_UTF16)
                .is_ok()
            && self.acquired_at <= self.expires_at
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WriterIdentity {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LeaseClaim {
    Acquired(WriterLease),
    Renewed(WriterLease),
    StaleTakeover {
        lease: WriterLease,
        previous: WriterLease,
    },
    TakenOver {
        lease: WriterLease,
        previous: WriterLease,
    },
    HeldBy(WriterLease),
}

/// The identity every lease this process takes is held under. The first
/// caller names it; a process is one writer however many threads it runs.
pub fn process_writer(label: &str) -> &'static WriterIdentity {
    PROCESS_WRITER.get_or_init(|| WriterIdentity {
        id: uuid::Uuid::new_v4().to_string(),
        label: format!("{label} (pid {})", std::process::id()),
    })
}

static PROCESS_WRITER: OnceLock<WriterIdentity> = OnceLock::new();
static CLAIMED_SESSIONS: Mutex<BTreeSet<PathBuf>> = Mutex::new(BTreeSet::new());

/// Hand back every lease this process holds, so the next client to open one
/// of its sessions takes it without reporting an abandoned writer. Called when
/// the process ends on purpose; a crash never reaches it, and that lease is
/// still reported as abandoned.
pub fn release_process_leases() {
    if let Some(identity) = PROCESS_WRITER.get() {
        release_claimed_by(identity);
    }
}

fn claimed_sessions() -> std::sync::MutexGuard<'static, BTreeSet<PathBuf>> {
    CLAIMED_SESSIONS
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn release_claimed_by(identity: &WriterIdentity) {
    let claimed: Vec<PathBuf> = claimed_sessions().iter().cloned().collect();
    for session_path in claimed {
        match release(&session_path, identity) {
            Ok(Some(_)) => {
                claimed_sessions().remove(&session_path);
            }
            Ok(None) => {}
            Err(error) => tracing::debug!(
                %error,
                path = %session_path.display(),
                "session writer lease not released"
            ),
        }
    }
}

pub fn holder_summary(
    lease: Option<&WriterLease>,
    own: &WriterIdentity,
    now: DateTime<Utc>,
) -> String {
    let at = |time: DateTime<Utc>| {
        time.with_timezone(&chrono::Local)
            .format("%H:%M")
            .to_string()
    };
    match lease {
        None => "no app right now".to_string(),
        Some(lease) if lease.holder_id == own.id => format!(
            "this terminal ({}), since {}",
            lease.holder_label,
            at(lease.acquired_at)
        ),
        Some(lease) if lease.is_stale(now) => format!(
            "no app right now; {} stopped at {}",
            lease.holder_label,
            at(lease.renewed_at)
        ),
        Some(lease) => format!("{}, since {}", lease.holder_label, at(lease.acquired_at)),
    }
}

pub fn lease_path(session_path: &Path) -> PathBuf {
    beside(session_path, WRITER_LEASE_EXTENSION)
}

pub fn arbiter_path(session_path: &Path) -> PathBuf {
    beside(session_path, WRITER_LEASE_ARBITER_EXTENSION)
}

fn beside(session_path: &Path, extension: &str) -> PathBuf {
    let mut path = session_path.as_os_str().to_os_string();
    path.push(".");
    path.push(extension);
    PathBuf::from(path)
}

/// Every claim, takeover and release of one session's lease runs while this
/// is held, so two processes never both decide the lease is theirs.
pub(crate) fn lock_arbiter(session_path: &Path) -> Result<fs::File> {
    let path = arbiter_path(session_path);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .with_context(|| format!("Failed to create {}", parent.display()))?;
    }
    let file = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(&path)
        .with_context(|| format!("Failed to open writer lease lock {}", path.display()))?;
    file.lock()
        .with_context(|| format!("Failed to lock writer lease lock {}", path.display()))?;
    Ok(file)
}

/// The current lease, or `None` when nobody holds one. An unreadable or
/// tampered lease file reads as no lease, so it can never lock a user out.
pub fn read(session_path: &Path) -> Option<WriterLease> {
    let path = lease_path(session_path);
    let metadata = fs::metadata(&path).ok()?;
    if metadata.len() > LEASE_FILE_MAX_BYTES {
        return None;
    }
    let lease: WriterLease = serde_json::from_slice(&fs::read(&path).ok()?).ok()?;
    lease.is_valid().then_some(lease)
}

/// Claim, or renew, the lease for `identity`. A live lease held by anyone
/// else is reported rather than taken.
pub fn claim(session_path: &Path, identity: &WriterIdentity) -> Result<LeaseClaim> {
    claim_at(session_path, identity, Utc::now(), false)
}

/// Keeps a lease alive while a turn runs, which can take longer than the lease
/// lasts, until this is dropped.
pub struct KeptLease(tokio::task::JoinHandle<()>);

impl Drop for KeptLease {
    fn drop(&mut self) {
        self.0.abort();
    }
}

/// Renew the lease of `identity` until the answer is dropped. When another
/// writer has explicitly taken the session, say so once to `lost` and stop; the
/// turn still finishes, and its messages are kept by the collision check on save.
pub fn keep(
    session_path: PathBuf,
    identity: &'static WriterIdentity,
    lost: impl FnOnce(WriterLease) + Send + 'static,
) -> KeptLease {
    keep_every(WRITER_LEASE_RENEW_INTERVAL, session_path, identity, lost)
}

fn keep_every(
    period: std::time::Duration,
    session_path: PathBuf,
    identity: &'static WriterIdentity,
    lost: impl FnOnce(WriterLease) + Send + 'static,
) -> KeptLease {
    KeptLease(tokio::spawn(async move {
        let mut interval = tokio::time::interval(period);
        interval.tick().await;
        loop {
            interval.tick().await;
            let path = session_path.clone();
            let renewed = tokio::task::spawn_blocking(move || claim(&path, identity)).await;
            if let Ok(Ok(LeaseClaim::HeldBy(holder))) = renewed {
                lost(holder);
                return;
            }
        }
    }))
}

/// Take the lease whoever holds it. Only for an explicit user decision.
pub fn take_over(session_path: &Path, identity: &WriterIdentity) -> Result<LeaseClaim> {
    claim_at(session_path, identity, Utc::now(), true)
}

/// Give the lease up if `identity` holds it. Returns the lease released.
pub fn release(session_path: &Path, identity: &WriterIdentity) -> Result<Option<WriterLease>> {
    let _arbiter = lock_arbiter(session_path)?;
    let Some(current) = read(session_path) else {
        return Ok(None);
    };
    if current.holder_id != identity.id {
        return Ok(None);
    }
    match fs::remove_file(lease_path(session_path)) {
        Ok(()) => Ok(Some(current)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error).context("Failed to release the session writer lease"),
    }
}

fn claim_at(
    session_path: &Path,
    identity: &WriterIdentity,
    now: DateTime<Utc>,
    force: bool,
) -> Result<LeaseClaim> {
    let _arbiter = lock_arbiter(session_path)?;
    claimed_sessions().insert(session_path.to_path_buf());
    let current = read(session_path);
    let acquired_at = match current.as_ref() {
        Some(lease) if lease.holder_id == identity.id => lease.acquired_at,
        _ => now,
    };
    let lease = WriterLease {
        holder_id: identity.id.clone(),
        holder_label: identity.label.clone(),
        pid: std::process::id(),
        acquired_at,
        renewed_at: now,
        expires_at: now
            + chrono::Duration::from_std(WRITER_LEASE_TTL).unwrap_or(chrono::Duration::zero()),
    };

    let claim = match current {
        None => {
            if write_new(session_path, &lease)? {
                return Ok(LeaseClaim::Acquired(lease));
            }
            match read(session_path) {
                Some(winner) if winner.holder_id != identity.id => {
                    return Ok(LeaseClaim::HeldBy(winner))
                }
                Some(_) => return Ok(LeaseClaim::Acquired(lease)),
                None => {
                    replace(session_path, &lease)?;
                    LeaseClaim::Acquired(lease.clone())
                }
            }
        }
        Some(previous) if previous.holder_id == identity.id => {
            replace(session_path, &lease)?;
            LeaseClaim::Renewed(lease.clone())
        }
        Some(previous) if previous.is_stale(now) => {
            replace(session_path, &lease)?;
            LeaseClaim::StaleTakeover {
                lease: lease.clone(),
                previous,
            }
        }
        Some(previous) if force => {
            replace(session_path, &lease)?;
            LeaseClaim::TakenOver {
                lease: lease.clone(),
                previous,
            }
        }
        Some(previous) => return Ok(LeaseClaim::HeldBy(previous)),
    };

    match read(session_path) {
        Some(written) if written.holder_id == identity.id => Ok(claim),
        Some(winner) => Ok(LeaseClaim::HeldBy(winner)),
        None => Ok(claim),
    }
}

fn serialized(lease: &WriterLease) -> Result<Vec<u8>> {
    serde_json::to_vec(lease).context("Failed to serialize the session writer lease")
}

fn write_new(session_path: &Path, lease: &WriterLease) -> Result<bool> {
    let path = lease_path(session_path);
    let temp = staged(&path, lease)?;
    match temp.persist_noclobber(&path) {
        Ok(_) => Ok(true),
        Err(error) if error.error.kind() == std::io::ErrorKind::AlreadyExists => Ok(false),
        Err(error) => Err(anyhow::anyhow!(
            "Failed to publish writer lease {}: {}",
            path.display(),
            error.error
        )),
    }
}

fn replace(session_path: &Path, lease: &WriterLease) -> Result<()> {
    let path = lease_path(session_path);
    staged(&path, lease)?.persist(&path).map_err(|error| {
        anyhow::anyhow!("Failed to replace writer lease {}: {error}", path.display())
    })?;
    Ok(())
}

fn staged(path: &Path, lease: &WriterLease) -> Result<tempfile::NamedTempFile> {
    let dir = path
        .parent()
        .ok_or_else(|| anyhow::anyhow!("writer lease path has no parent"))?;
    fs::create_dir_all(dir).with_context(|| format!("Failed to create {}", dir.display()))?;
    let bytes = serialized(lease)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)
        .with_context(|| format!("Failed to stage writer lease in {}", dir.display()))?;
    temp.write_all(&bytes)
        .with_context(|| format!("Failed to stage writer lease in {}", dir.display()))?;
    Ok(temp)
}

#[cfg(unix)]
fn holder_process_alive(pid: u32) -> bool {
    let Ok(pid) = i32::try_from(pid) else {
        return false;
    };
    match nix::sys::signal::kill(nix::unistd::Pid::from_raw(pid), None) {
        Ok(()) => true,
        Err(nix::errno::Errno::ESRCH) => false,
        Err(_) => true,
    }
}

#[cfg(not(unix))]
fn holder_process_alive(_pid: u32) -> bool {
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn identity(id: &str) -> WriterIdentity {
        WriterIdentity {
            id: id.to_string(),
            label: format!("writer {id}"),
        }
    }

    fn session_path(dir: &Path) -> PathBuf {
        dir.join("thread-1.jsonl")
    }

    #[test]
    fn a_session_nobody_writes_to_is_in_use_by_no_app() {
        let own = identity("a");
        assert_eq!(holder_summary(None, &own, Utc::now()), "no app right now");
    }

    #[test]
    fn a_second_writer_is_refused_while_the_first_holds_a_live_lease() {
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        let now = Utc::now();

        let first = claim_at(&path, &identity("a"), now, false).expect("first claim");
        assert!(matches!(first, LeaseClaim::Acquired(_)));

        let second = claim_at(&path, &identity("b"), now, false).expect("second claim");
        match second {
            LeaseClaim::HeldBy(holder) => {
                assert_eq!(holder.holder_id, "a");
                assert_eq!(holder.holder_label, "writer a");
            }
            other => panic!("a live lease must not be taken: {other:?}"),
        }

        let renewed = claim_at(&path, &identity("a"), now, false).expect("renew");
        assert!(matches!(renewed, LeaseClaim::Renewed(_)));
    }

    #[test]
    fn a_lease_that_was_not_renewed_expires_and_the_next_writer_takes_it_over() {
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        let then = Utc::now();
        claim_at(&path, &identity("a"), then, false).expect("first claim");

        let later = then + chrono::Duration::from_std(WRITER_LEASE_TTL).unwrap();
        match claim_at(&path, &identity("b"), later, false).expect("claim after expiry") {
            LeaseClaim::StaleTakeover { lease, previous } => {
                assert_eq!(lease.holder_id, "b");
                assert_eq!(previous.holder_id, "a");
            }
            other => panic!("an expired lease must be taken over: {other:?}"),
        }
        assert_eq!(read(&path).expect("lease").holder_id, "b");
    }

    #[tokio::test]
    async fn a_kept_lease_does_not_expire_until_it_is_let_go_or_taken() {
        const PERIOD: std::time::Duration = std::time::Duration::from_millis(5);
        static KEEPER: std::sync::LazyLock<WriterIdentity> =
            std::sync::LazyLock::new(|| identity("keeper"));
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        let long_ago = Utc::now() - chrono::Duration::from_std(WRITER_LEASE_TTL).unwrap();
        let is_stale = || read(&path).expect("lease").is_stale(Utc::now());
        let (said, mut lost) = tokio::sync::mpsc::unbounded_channel();

        claim_at(&path, &KEEPER, long_ago, false).expect("claim");
        assert!(is_stale());
        let kept = keep_every(PERIOD, path.clone(), &KEEPER, |_| {});
        let renewed = async {
            while is_stale() {
                tokio::time::sleep(PERIOD).await;
            }
        };
        tokio::time::timeout(PERIOD * 1000, renewed)
            .await
            .expect("renewed while the turn runs");

        drop(kept);
        // One renewal may have been under way.
        tokio::time::sleep(PERIOD * 10).await;
        claim_at(&path, &KEEPER, long_ago, false).expect("claim");
        tokio::time::sleep(PERIOD * 10).await;
        assert!(is_stale(), "let go with the turn");

        let _kept = keep_every(PERIOD, path.clone(), &KEEPER, move |holder| {
            said.send(holder.holder_id).expect("listening");
        });
        take_over(&path, &identity("another")).expect("taken");
        assert_eq!(lost.recv().await.as_deref(), Some("another"));
        assert_eq!(read(&path).expect("lease").holder_id, "another");
    }

    #[cfg(unix)]
    #[test]
    fn a_lease_whose_process_is_gone_is_stale_before_it_expires() {
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        let now = Utc::now();
        let mut child = std::process::Command::new("true").spawn().expect("spawn");
        let dead_pid = child.id();
        child.wait().expect("reap");
        let orphan = WriterLease {
            holder_id: "crashed".to_string(),
            holder_label: "crashed writer".to_string(),
            pid: dead_pid,
            acquired_at: now,
            renewed_at: now,
            expires_at: now + chrono::Duration::hours(1),
        };
        fs::write(lease_path(&path), serde_json::to_vec(&orphan).unwrap()).unwrap();

        assert!(matches!(
            claim_at(&path, &identity("b"), now, false).expect("claim"),
            LeaseClaim::StaleTakeover { .. }
        ));
    }

    #[test]
    fn explicit_takeover_and_release_hand_the_thread_to_another_writer() {
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        let now = Utc::now();
        claim_at(&path, &identity("a"), now, false).expect("first claim");

        match claim_at(&path, &identity("b"), now, true).expect("takeover") {
            LeaseClaim::TakenOver { previous, .. } => assert_eq!(previous.holder_id, "a"),
            other => panic!("an explicit takeover must succeed: {other:?}"),
        }
        assert!(release(&path, &identity("a"))
            .expect("stale release")
            .is_none());
        assert_eq!(read(&path).expect("lease").holder_id, "b");

        assert!(release(&path, &identity("b")).expect("release").is_some());
        assert!(read(&path).is_none());
        assert!(matches!(
            claim_at(&path, &identity("a"), now, false).expect("reclaim"),
            LeaseClaim::Acquired(_)
        ));
    }

    #[test]
    fn a_clean_exit_hands_back_every_lease_so_the_next_open_reports_no_abandoned_writer() {
        let dir = tempdir().expect("tempdir");
        let first = session_path(dir.path());
        let second = dir.path().join("thread-2.jsonl");
        let quitting = identity(&uuid::Uuid::new_v4().to_string());
        let other = identity(&uuid::Uuid::new_v4().to_string());
        claim(&first, &quitting).expect("first session");
        claim(&second, &other).expect("second session");
        take_over(&second, &quitting).expect("second session taken");
        claim(&first, &quitting).expect("renewed");

        release_claimed_by(&quitting);

        assert!(!lease_path(&first).exists());
        assert!(!lease_path(&second).exists());
        let resumed = identity(&uuid::Uuid::new_v4().to_string());
        assert!(matches!(
            claim(&first, &resumed).expect("resume"),
            LeaseClaim::Acquired(_)
        ));
        assert!(matches!(
            claim(&second, &resumed).expect("resume"),
            LeaseClaim::Acquired(_)
        ));
    }

    #[test]
    fn a_lease_another_writer_holds_survives_this_process_exiting() {
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        let exiting = identity(&uuid::Uuid::new_v4().to_string());
        let holder = identity(&uuid::Uuid::new_v4().to_string());
        claim(&path, &exiting).expect("first claim");
        take_over(&path, &holder).expect("taken over");

        release_claimed_by(&exiting);

        assert_eq!(read(&path).expect("lease").holder_id, holder.id);
    }

    #[test]
    fn a_tampered_lease_never_locks_a_writer_out() {
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        fs::write(lease_path(&path), b"{\"holder_id\":\"\\u0000\"}").unwrap();
        assert!(read(&path).is_none());
        assert!(!matches!(
            claim(&path, &identity("a")).expect("claim"),
            LeaseClaim::HeldBy(_)
        ));
    }

    fn live_lease(id: &str, now: DateTime<Utc>) -> WriterLease {
        WriterLease {
            holder_id: id.to_string(),
            holder_label: format!("writer {id}"),
            pid: std::process::id(),
            acquired_at: now,
            renewed_at: now,
            expires_at: now + chrono::Duration::from_std(WRITER_LEASE_TTL).unwrap(),
        }
    }

    #[test]
    fn a_claim_waits_for_a_claim_in_progress_and_does_not_take_its_unfinished_lease() {
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        let now = Utc::now();
        let in_progress = lock_arbiter(&path).expect("first claimant holds the arbiter");
        fs::write(lease_path(&path), b"").unwrap();

        let contender = {
            let path = path.clone();
            std::thread::spawn(move || claim_at(&path, &identity("b"), now, false))
        };
        std::thread::sleep(std::time::Duration::from_millis(200));
        assert!(
            !contender.is_finished(),
            "a second claim must wait while the first is deciding"
        );

        replace(&path, &live_lease("a", now)).expect("first claimant publishes");
        drop(in_progress);

        match contender
            .join()
            .expect("contender thread")
            .expect("contender claim")
        {
            LeaseClaim::HeldBy(holder) => assert_eq!(holder.holder_id, "a"),
            other => panic!("the unfinished lease must not be taken: {other:?}"),
        }
        assert_eq!(read(&path).expect("lease").holder_id, "a");
    }

    #[test]
    fn a_new_lease_is_published_whole_and_never_over_an_existing_one() {
        let dir = tempdir().expect("tempdir");
        let path = session_path(dir.path());
        let now = Utc::now();

        assert!(write_new(&path, &live_lease("a", now)).expect("first publish"));
        assert_eq!(read(&path), Some(live_lease("a", now)));
        assert!(!write_new(&path, &live_lease("b", now)).expect("second publish"));
        assert_eq!(read(&path).expect("lease").holder_id, "a");

        let entries: Vec<String> = fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(entries, vec!["thread-1.jsonl.writer-lease".to_string()]);
    }
}
