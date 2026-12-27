//! Cancellation-safe subprocess output collection.
//!
//! Agent turns are cancelled by dropping their futures. Tokio's default
//! `Command::output()` behavior leaves the child alive when that happens, and
//! `kill_on_drop(true)` only targets the direct child rather than commands it
//! spawned. This module gives every command its own process group (Unix) or
//! process group/tree boundary (Windows), keeps the child in a supervisor task,
//! and makes dropping the caller a cancellation signal. The supervisor kills
//! the tree and waits for the direct child so normal turn interruption does not
//! leave work running or a zombie behind.

use std::collections::HashMap;
use std::future::{pending, Future};
use std::io;
use std::path::Path;
use std::process::{Output, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex, OnceLock, PoisonError};
use std::time::Duration;

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWriteExt};
use tokio::process::{Child, Command};
use tokio::sync::{oneshot, watch};
use tokio::task::JoinHandle;
use tokio::time::{sleep_until, Instant};
#[cfg(unix)]
mod terminal_session;
#[cfg(unix)]
pub(crate) use terminal_session::{terminate_session_now, wait_session_stopped};

const REAP_TIMEOUT: Duration = Duration::from_secs(5);

tokio::task_local! {
    static PROCESS_TREE_OWNER: ProcessTreeOwner;
}

static NEXT_PROCESS_TREE_OWNER: AtomicU64 = AtomicU64::new(1);
static ACTIVE_PROCESS_TREES: OnceLock<StdMutex<ActiveProcessTrees>> = OnceLock::new();

/// Exact lifecycle owner for subprocesses spawned by one developer turn.
///
/// The app-server stores this beside the turn task. Dropping the turn future
/// starts cancellation, while the owner lets shutdown wait for detached
/// process-tree reapers to finish before acknowledging that the host is quiet.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(crate) struct ProcessTreeOwner(u64);

impl ProcessTreeOwner {
    pub(crate) fn new() -> Self {
        Self(NEXT_PROCESS_TREE_OWNER.fetch_add(1, Ordering::Relaxed))
    }
}

/// Associate subprocesses created while `future` runs with one turn owner.
pub(crate) async fn scope<T>(owner: ProcessTreeOwner, future: impl Future<Output = T>) -> T {
    PROCESS_TREE_OWNER.scope(owner, future).await
}

pub(crate) fn current_owner() -> Option<ProcessTreeOwner> {
    PROCESS_TREE_OWNER.try_with(|owner| *owner).ok()
}

#[derive(Clone, Copy)]
struct ActiveProcessTree {
    owner: Option<ProcessTreeOwner>,
    process_id: Option<u32>,
    terminal_session: bool,
}

struct ActiveProcessTrees {
    next_id: u64,
    entries: HashMap<u64, ActiveProcessTree>,
    active_count: watch::Sender<usize>,
}

impl ActiveProcessTrees {
    fn new() -> Self {
        let (active_count, _receiver) = watch::channel(0);
        Self {
            next_id: 1,
            entries: HashMap::new(),
            active_count,
        }
    }
}

struct ActiveProcessTreeGuard {
    id: Option<u64>,
}

impl ActiveProcessTreeGuard {
    fn register(process_id: Option<u32>) -> Self {
        Self::register_for(PROCESS_TREE_OWNER.try_with(|owner| *owner).ok(), process_id)
    }

    fn register_for(owner: Option<ProcessTreeOwner>, process_id: Option<u32>) -> Self {
        Self::register_kind(owner, process_id, false)
    }
    fn register_kind(
        owner: Option<ProcessTreeOwner>,
        process_id: Option<u32>,
        terminal_session: bool,
    ) -> Self {
        let mut registry = active_process_trees()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let id = registry.next_id;
        registry.next_id = registry.next_id.wrapping_add(1).max(1);
        registry.entries.insert(
            id,
            ActiveProcessTree {
                owner,
                process_id,
                terminal_session,
            },
        );
        let count = registry.entries.len();
        registry.active_count.send_replace(count);
        Self { id: Some(id) }
    }
}

/// Take a tree away from the turn that started it, so ending that turn leaves
/// it running. It stays registered, and the end of this process still kills it.
fn release_from_turn(id: Option<u64>) {
    let mut registry = active_process_trees()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(entry) = id.and_then(|id| registry.entries.get_mut(&id)) {
        entry.owner = None;
    }
}

impl Drop for ActiveProcessTreeGuard {
    fn drop(&mut self) {
        let Some(id) = self.id.take() else {
            return;
        };
        let mut registry = active_process_trees()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        registry.entries.remove(&id);
        let count = registry.entries.len();
        registry.active_count.send_replace(count);
    }
}

/// Kill every registered process tree, whoever owns it.
///
/// Owner scoping is right when one turn is cancelled and unrelated work must
/// survive. A terminating signal is ending the whole process, so anything still
/// running is about to be orphaned onto the user's machine with no parent left
/// to reap it. Synchronous on purpose: the caller is on its way out and has no
/// runtime left to await.
pub(crate) fn kill_all_process_trees() {
    let Some(registry) = ACTIVE_PROCESS_TREES.get() else {
        return;
    };
    let registry = registry
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    for entry in registry.entries.values() {
        if entry.terminal_session {
            stop_terminal_session(entry.process_id);
        } else {
            kill_process_group_now(entry.process_id);
        }
    }
}

#[cfg(unix)]
fn stop_terminal_session(process_id: Option<u32>) {
    if let Some(id) = process_id {
        stop_session_or_group(id, terminate_session_now, |id| {
            kill_process_group_now(Some(id))
        });
    }
}

#[cfg(not(unix))]
fn stop_terminal_session(process_id: Option<u32>) {
    signal_process_tree_on_drop(process_id);
}

#[cfg(unix)]
fn stop_session_or_group(
    id: u32,
    terminate_session: impl FnOnce(u32) -> io::Result<()>,
    kill_group: impl FnOnce(u32),
) {
    if let Err(error) = terminate_session(id) {
        tracing::warn!(
            process_id = id,
            %error,
            "terminal session cleanup failed; signalling its process group"
        );
        kill_group(id);
    }
}

#[cfg(unix)]
fn kill_process_group_now(process_id: Option<u32>) {
    use nix::sys::signal::{killpg, Signal};
    use nix::unistd::Pid;

    let Some(process_id) = process_id.and_then(|id| i32::try_from(id).ok()) else {
        return;
    };
    let _ = killpg(Pid::from_raw(process_id), Signal::SIGKILL);
}

#[cfg(windows)]
fn kill_process_group_now(process_id: Option<u32>) {
    let Some(process_id) = process_id else {
        return;
    };
    // Blocking on purpose: the only caller is on its way out of the process and
    // has no runtime left to await a child on.
    let _ = std::process::Command::new("taskkill")
        .args(["/PID", &process_id.to_string(), "/T", "/F"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

fn active_process_trees() -> &'static StdMutex<ActiveProcessTrees> {
    ACTIVE_PROCESS_TREES.get_or_init(|| StdMutex::new(ActiveProcessTrees::new()))
}

/// Terminate and await every process tree owned by the supplied turns.
///
/// This is deliberately owner-scoped rather than process-global: a WebSocket
/// host or parallel test may have unrelated CLI work in the same process.
pub(crate) async fn terminate_owners_and_wait(
    owners: &[ProcessTreeOwner],
    timeout: Duration,
) -> io::Result<()> {
    if owners.is_empty() {
        return Ok(());
    }
    let owner_set = owners
        .iter()
        .copied()
        .collect::<std::collections::HashSet<_>>();
    let deadline = Instant::now() + timeout;
    // Every group we have signalled. The registry draining only proves we
    // stopped TRACKING a tree, see `await_process_groups_reaped`.
    let mut signalled = std::collections::HashSet::<u32>::new();

    loop {
        // The registry guard is `std::sync::MutexGuard`, which is not `Send`.
        // It must be dropped before any `.await`, or this whole future stops
        // being `Send` and cannot be spawned.
        let drained_or_next = {
            let registry = active_process_trees()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            let process_ids = registry
                .entries
                .values()
                .filter(|entry| entry.owner.is_some_and(|owner| owner_set.contains(&owner)))
                .filter_map(|entry| entry.process_id)
                .collect::<Vec<_>>();
            if process_ids.is_empty()
                && !registry
                    .entries
                    .values()
                    .any(|entry| entry.owner.is_some_and(|owner| owner_set.contains(&owner)))
            {
                None
            } else {
                Some((process_ids, registry.active_count.subscribe()))
            }
        };

        let Some((process_ids, mut count_receiver)) = drained_or_next else {
            // Registry is clear. That is necessary but NOT sufficient, so
            // confirm against the OS before acknowledging.
            return await_process_groups_reaped(&signalled, deadline).await;
        };

        for process_id in process_ids {
            signalled.insert(process_id);
            if tokio::time::timeout_at(deadline, signal_process_tree(Some(process_id)))
                .await
                .is_err()
            {
                return Err(process_tree_shutdown_timeout());
            }
        }

        let changed = count_receiver.changed();
        if tokio::time::timeout_at(deadline, changed).await.is_err() {
            return Err(process_tree_shutdown_timeout());
        }
    }
}

/// Wait until every signalled process group is actually gone from the OS.
///
/// `terminate_owners_and_wait` used to return as soon as the in-process
/// registry drained. A registry entry disappears when its supervisor task drops
/// the tracked child, which is the DIRECT child exiting, not the group being
/// reaped. `killpg(SIGKILL)` is delivered asynchronously, so between those two
/// moments the grandchildren are doomed but still present.
///
/// On an idle machine that window is invisible. Under load it is not: CI ran
/// this alongside 1,833 other tests and caught shutdown acknowledging while
/// `[pid, pid, pid]` were still alive, which is precisely the contract
/// `shutdown()` advertises and did not keep. It failed 100 consecutive runs and
/// blocked every downstream E2E job for 18 days.
///
/// A zombie still answers signal 0 until its parent reaps it, so this waits for
/// genuine `ESRCH` rather than treating "doomed" as "gone".
#[cfg(unix)]
async fn await_process_groups_reaped(
    groups: &std::collections::HashSet<u32>,
    deadline: Instant,
) -> io::Result<()> {
    use nix::errno::Errno;
    use nix::sys::signal::killpg;
    use nix::unistd::Pid;

    if groups.is_empty() {
        return Ok(());
    }
    loop {
        let still_alive = groups
            .iter()
            .copied()
            .filter_map(|id| i32::try_from(id).ok())
            .any(|id| !matches!(killpg(Pid::from_raw(id), None), Err(Errno::ESRCH)));
        if !still_alive {
            return Ok(());
        }
        if Instant::now() >= deadline {
            return Err(process_tree_shutdown_timeout());
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
}

/// Windows tears the tree down synchronously via `taskkill /T /F`, which has
/// already returned by the time the registry drains, so there is no equivalent
/// window to wait out.
#[cfg(not(unix))]
async fn await_process_groups_reaped(
    _groups: &std::collections::HashSet<u32>,
    _deadline: Instant,
) -> io::Result<()> {
    Ok(())
}

fn process_tree_shutdown_timeout() -> io::Error {
    io::Error::new(
        io::ErrorKind::TimedOut,
        "subprocess trees did not quiesce before shutdown",
    )
}

/// Owned interactive subprocess with the same cancellation guarantees as
/// [`output`]. Useful for protocols such as LSP that keep stdin/stdout open.
pub(crate) struct ProcessTreeChild {
    child: Option<Child>,
    process_id: Option<u32>,
    active_guard: Option<ActiveProcessTreeGuard>,
}

impl ProcessTreeChild {
    pub(crate) fn spawn(mut command: Command) -> io::Result<Self> {
        configure_lifecycle(&mut command);
        let child = command.spawn()?;
        let process_id = child.id();
        Ok(Self {
            child: Some(child),
            process_id,
            active_guard: Some(ActiveProcessTreeGuard::register(process_id)),
        })
    }

    pub(crate) fn child_mut(&mut self) -> &mut Child {
        self.child
            .as_mut()
            .expect("process-tree child is present until termination")
    }

    pub(crate) async fn terminate(&mut self) {
        if let Some(mut child) = self.child.take() {
            terminate_and_reap(&mut child, self.process_id).await;
        }
        self.active_guard.take();
    }
}

impl Drop for ProcessTreeChild {
    fn drop(&mut self) {
        let Some(mut child) = self.child.take() else {
            return;
        };
        let active_guard = self.active_guard.take();
        signal_process_tree_on_drop(self.process_id);
        let _ = child.start_kill();
        let process_id = self.process_id;
        if let Ok(runtime) = tokio::runtime::Handle::try_current() {
            runtime.spawn(async move {
                let _active_guard = active_guard;
                let mut kill_guard = TreeKillGuard::new(process_id);
                terminate_and_reap(&mut child, process_id).await;
                kill_guard.disarm();
            });
        }
        // Without a live Tokio runtime, dropping a kill-on-drop child still
        // invokes Tokio's best-effort reaper after the synchronous tree signal.
    }
}

pub(crate) struct DetachedProcessTree {
    process_id: Option<u32>,
    _registration: ActiveProcessTreeGuard,
    terminal_session: bool,
}

impl DetachedProcessTree {
    pub(crate) fn track(process_id: Option<u32>) -> Self {
        Self {
            process_id,
            _registration: ActiveProcessTreeGuard::register_for(None, process_id),
            terminal_session: false,
        }
    }

    pub(crate) fn kill(&self) {
        if self.terminal_session {
            stop_terminal_session(self.process_id);
        } else {
            signal_process_tree_on_drop(self.process_id);
        }
    }
    #[cfg(unix)]
    pub(crate) fn track_terminal(process_id: u32) -> Self {
        Self {
            process_id: Some(process_id),
            _registration: ActiveProcessTreeGuard::register_kind(None, Some(process_id), true),
            terminal_session: true,
        }
    }
    #[cfg(unix)]
    pub(crate) fn finish_terminal(mut self, timeout: Duration) -> io::Result<()> {
        let id = self
            .process_id
            .ok_or_else(|| io::Error::other("The terminal process identity is missing"))?;
        self.kill();
        self.terminal_session = false;
        terminal_session::wait_session_stopped_blocking(id, timeout)
    }
}

impl Drop for DetachedProcessTree {
    fn drop(&mut self) {
        if self.terminal_session {
            self.kill();
        }
    }
}

/// Check PATH without spawning `which`/`where` as an unowned subprocess.
pub(crate) fn executable_exists(binary: &str) -> bool {
    let binary_path = Path::new(binary);
    if binary_path.components().count() > 1 {
        return is_executable_file(binary_path);
    }

    let Some(search_path) = std::env::var_os("PATH") else {
        return false;
    };
    std::env::split_paths(&search_path).any(|directory| {
        let direct = directory.join(binary);
        is_executable_file(&direct)
            || (direct.extension().is_none() && path_ext_candidate_exists(&directory, binary))
    })
}

/// Windows resolves an extensionless command through PATHEXT; other platforms do not.
#[cfg(windows)]
fn path_ext_candidate_exists(directory: &Path, binary: &str) -> bool {
    let path_ext = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".to_string());
    path_ext
        .split(';')
        .filter(|ext| !ext.is_empty())
        .any(|ext| is_executable_file(&directory.join(format!("{binary}{ext}"))))
}

#[cfg(not(windows))]
fn path_ext_candidate_exists(_directory: &Path, _binary: &str) -> bool {
    false
}

#[cfg(unix)]
fn is_executable_file(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;

    path.metadata()
        .map(|metadata| metadata.is_file() && metadata.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}

#[cfg(not(unix))]
fn is_executable_file(path: &Path) -> bool {
    path.is_file()
}

/// The shell host commands run through. On Unix it is named by absolute
/// path: a bare `sh` is looked up on `PATH`, where a project's `.venv/bin`
/// can come first with an `sh` a sandboxed command left there.
#[cfg(unix)]
pub(crate) const HOST_SHELL: &str = "/bin/sh";
#[cfg(not(unix))]
pub(crate) const HOST_SHELL: &str = "sh";

pub(crate) fn shell_command(script: &str) -> Command {
    let mut command = Command::new(HOST_SHELL);
    command.arg("-c");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        // MSYS/Cygwin consumes paired backslashes inside quoted argv; CRT escaping
        // only doubles them before quotes and would corrupt JSON in the script.
        let argument = format!("\"{}\"", script.replace('\\', "\\\\").replace('"', "\\\""));
        command.as_std_mut().raw_arg(argument);
    }
    #[cfg(not(windows))]
    command.arg(script);
    command
}

/// Run a subprocess to completion while capturing stdout/stderr.
///
/// `stdin` is written and closed concurrently with output collection. When
/// `timeout` elapses, or when the returned future is dropped, the entire
/// process tree is terminated. Explicit timeouts wait for the direct child to
/// be reaped before returning `TimedOut`; cancellation caused by caller drop is
/// completed by the detached supervisor.
pub(crate) async fn output(
    command: Command,
    stdin: Option<Vec<u8>>,
    timeout: Option<Duration>,
) -> io::Result<Output> {
    output_in_group(command, stdin, timeout, GroupEnd::WithCaller).await
}

/// [`output`], and when the direct child exits, the rest of its process
/// group is killed too, so nothing it started in the background outlives the
/// command. A sandboxed command uses this: a process it left running could
/// rewrite a repository's configuration after host git has checked it. On
/// macOS a process that calls `setsid` leaves the group and survives this;
/// the sandbox still confines it, but host git's checks cannot assume it is
/// gone.
pub(crate) async fn output_ending_group(
    command: Command,
    stdin: Option<Vec<u8>>,
    timeout: Option<Duration>,
) -> io::Result<Output> {
    output_in_group(command, stdin, timeout, GroupEnd::WithChild).await
}

tokio::task_local! {
    static DETACH_SLOT: Arc<DetachSlot>;
}

/// Lets a person take a running command out of the call that waits for it.
#[derive(Default)]
pub(crate) struct DetachSlot {
    asked: tokio::sync::Notify,
    run: StdMutex<Option<DetachedRun>>,
}

impl DetachSlot {
    pub(crate) fn ask(&self) {
        self.asked.notify_one();
    }

    pub(crate) fn take(&self) -> Option<DetachedRun> {
        self.run
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take()
    }
}

pub(crate) async fn detachable<T>(slot: Arc<DetachSlot>, future: impl Future<Output = T>) -> T {
    DETACH_SLOT.scope(slot, future).await
}

/// A command that left its call. Dropping it before it is adopted ends it, as
/// dropping the call does.
pub(crate) struct DetachedRun {
    process_id: Option<u32>,
    result: oneshot::Receiver<io::Result<Output>>,
    cancel: CancelOnDrop,
    captures: [PipeCapture; 2],
    scratch: Option<tempfile::TempDir>,
}

impl DetachedRun {
    /// A command the supervisor was done with in the moment it was moved.
    #[cfg(all(test, unix))]
    pub(crate) fn already_over(result: io::Result<Output>) -> Self {
        let (cancel, _) = oneshot::channel();
        let (sender, receiver) = oneshot::channel();
        let _ = sender.send(result);
        Self {
            process_id: None,
            result: receiver,
            cancel: CancelOnDrop::new(cancel, None),
            captures: Default::default(),
            scratch: None,
        }
    }

    pub(crate) fn process_id(&self) -> Option<u32> {
        self.process_id
    }

    /// Ends the run and its readers, even when a process that left the group
    /// still holds the output. Dropping it does the same.
    pub(crate) fn take_cancel(&mut self) -> Option<oneshot::Sender<()>> {
        self.cancel.sender.take()
    }

    pub(crate) fn take_scratch(&mut self) -> Option<tempfile::TempDir> {
        self.scratch.take()
    }

    /// Hand over what was printed so far, then everything as it is printed.
    pub(crate) fn forward_output(&self, sink: &OutputSink) {
        for capture in &self.captures {
            capture.forward(Arc::clone(sink));
        }
    }

    /// How it ended. What was already collected when it was moved, and so never
    /// went through [`Self::forward_output`], goes to `sink` first.
    pub(crate) async fn finished(mut self, sink: &OutputSink) -> DetachedEnd {
        let result = (&mut self.result).await;
        self.cancel.disarm();
        match result {
            Ok(Ok(output)) => {
                sink(&output.stdout);
                sink(&output.stderr);
                DetachedEnd::Exited(output.status.code())
            }
            Ok(Err(error)) => match TimedOutOutput::of(&error) {
                Some(partial) => {
                    sink(&partial.stdout);
                    sink(&partial.stderr);
                    DetachedEnd::TimedOut
                }
                None => DetachedEnd::Exited(None),
            },
            Err(_) => DetachedEnd::Exited(None),
        }
    }
}

pub(crate) enum DetachedEnd {
    Exited(Option<i32>),
    /// The time limit was already ending it when it was moved.
    TimedOut,
}

/// The sandbox's temporary folder has to live as long as the command does.
pub(crate) fn keep_scratch_of_detached(scratch: tempfile::TempDir) {
    let _ = DETACH_SLOT.try_with(|slot| {
        if let Some(run) = slot
            .run
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .as_mut()
        {
            run.scratch = Some(scratch);
        }
    });
}

/// When the rest of a child's process group is killed.
#[derive(Clone, Copy, PartialEq, Eq)]
enum GroupEnd {
    /// On a timeout or a dropped caller only.
    WithCaller,
    /// Also as soon as the direct child exits.
    WithChild,
}

async fn output_in_group(
    mut command: Command,
    stdin: Option<Vec<u8>>,
    timeout: Option<Duration>,
    group_end: GroupEnd,
) -> io::Result<Output> {
    command
        .stdin(if stdin.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    configure_lifecycle(&mut command);

    let mut child = command.spawn()?;
    let process_id = child.id();
    let active_guard = ActiveProcessTreeGuard::register(process_id);
    let registration = active_guard.id;
    let child_stdin = child.stdin.take();
    let child_stdout = child
        .stdout
        .take()
        .ok_or_else(|| io::Error::other("subprocess stdout pipe was not created"))?;
    let child_stderr = child
        .stderr
        .take()
        .ok_or_else(|| io::Error::other("subprocess stderr pipe was not created"))?;

    let stdin_task = stdin.zip(child_stdin).map(|(bytes, mut pipe)| {
        tokio::spawn(async move {
            // Match the previous hook behavior: a child that closes stdin early
            // must not turn an otherwise valid command into an execution error.
            let _ = pipe.write_all(&bytes).await;
        })
    });
    let stdout_capture = PipeCapture::default();
    let stderr_capture = PipeCapture::default();
    let stdout_task = tokio::spawn(read_pipe(child_stdout, stdout_capture.clone()));
    let stderr_task = tokio::spawn(read_pipe(child_stderr, stderr_capture.clone()));

    let (cancel_sender, cancel_receiver) = oneshot::channel();
    let (result_sender, result_receiver) = oneshot::channel();
    let deadline = Deadline {
        at: timeout.map(|duration| Instant::now() + duration),
        lifted: Arc::default(),
    };
    let lifted = Arc::clone(&deadline.lifted);
    let captures = [stdout_capture.clone(), stderr_capture.clone()];

    tokio::spawn(async move {
        let _active_guard = active_guard;
        let result = supervise(
            child,
            process_id,
            group_end,
            cancel_receiver,
            &deadline,
            stdin_task,
            stdout_task,
            stderr_task,
            stdout_capture,
            stderr_capture,
        )
        .await;
        let _ = result_sender.send(result);
    });

    let mut cancel_on_drop = CancelOnDrop::new(cancel_sender, process_id);
    let mut result_receiver = result_receiver;
    let slot = DETACH_SLOT.try_with(Arc::clone).ok();
    let result = tokio::select! {
        biased;
        result = &mut result_receiver => result,
        () = wait_until_asked(slot.as_deref()) => {
            lifted.store(true, Ordering::SeqCst);
            release_from_turn(registration);
            if let Some(slot) = slot {
                *slot.run.lock().unwrap_or_else(PoisonError::into_inner) = Some(DetachedRun {
                    process_id,
                    result: result_receiver,
                    cancel: cancel_on_drop,
                    captures,
                    scratch: None,
                });
            }
            return Err(io::Error::new(
                io::ErrorKind::Interrupted,
                "subprocess moved to the background",
            ));
        }
    };
    let result = result.map_err(|_| {
        io::Error::other("subprocess supervisor ended before returning an execution result")
    })?;
    cancel_on_drop.disarm();
    result
}

fn configure_lifecycle(command: &mut Command) {
    command.kill_on_drop(true);

    #[cfg(unix)]
    lead_own_session(command);

    // CREATE_NEW_PROCESS_GROUP. `taskkill /T` below is the Windows tree-kill
    // primitive; the creation flag also prevents the child from sharing the
    // CLI's console process group.
    #[cfg(windows)]
    command.creation_flags(0x0000_0200);
}

/// A session of its own gives the child a process group that cancellation
/// signals as a whole, reaching `sh -c` descendants, and no controlling
/// terminal. A program that prompts on `/dev/tty` then fails at once instead
/// of being stopped by job control until the timeout, and nothing the child
/// starts can read from or push input into the terminal the CLI draws on.
#[cfg(unix)]
#[allow(unsafe_code)]
fn lead_own_session(command: &mut Command) {
    unsafe {
        command.pre_exec(|| {
            nix::unistd::setsid()?;
            Ok(())
        });
    }
}

#[allow(clippy::too_many_arguments)]
async fn supervise(
    mut child: Child,
    process_id: Option<u32>,
    group_end: GroupEnd,
    cancel_receiver: oneshot::Receiver<()>,
    deadline: &Deadline,
    mut stdin_task: Option<JoinHandle<()>>,
    stdout_task: JoinHandle<io::Result<()>>,
    stderr_task: JoinHandle<io::Result<()>>,
    stdout_capture: PipeCapture,
    stderr_capture: PipeCapture,
) -> io::Result<Output> {
    let mut kill_guard = TreeKillGuard::new(process_id);
    let mut cancel_receiver = cancel_receiver;
    let mut stdout_task = Some(stdout_task);
    let mut stderr_task = Some(stderr_task);
    let status = tokio::select! {
        biased;
        _ = &mut cancel_receiver => {
            terminate_and_reap(&mut child, process_id).await;
            stop_io_tasks(&mut stdin_task, &mut stdout_task, &mut stderr_task).await;
            kill_guard.disarm();
            return Err(io::Error::new(io::ErrorKind::Interrupted, "subprocess cancelled"));
        }
        _ = deadline.passed() => {
            terminate_and_reap(&mut child, process_id).await;
            stop_io_tasks(&mut stdin_task, &mut stdout_task, &mut stderr_task).await;
            kill_guard.disarm();
            return Err(timed_out(&stdout_capture, &stderr_capture));
        }
        status = child.wait() => status?,
    };
    if group_end == GroupEnd::WithChild {
        // The group outlives its leader while any member runs, so its id
        // cannot be reused before this signal reaches what is left.
        signal_process_tree(process_id).await;
    }

    let stdout_event = tokio::select! {
        biased;
        _ = &mut cancel_receiver => PipeEvent::Cancelled,
        _ = deadline.passed() => PipeEvent::TimedOut,
        output = stdout_task.as_mut().expect("stdout task is present") => PipeEvent::Ready(output),
    };
    match stdout_event {
        PipeEvent::Cancelled => {
            terminate_and_reap(&mut child, process_id).await;
            stop_io_tasks(&mut stdin_task, &mut stdout_task, &mut stderr_task).await;
            kill_guard.disarm();
            return Err(io::Error::new(
                io::ErrorKind::Interrupted,
                "subprocess cancelled",
            ));
        }
        PipeEvent::TimedOut => {
            terminate_and_reap(&mut child, process_id).await;
            stop_io_tasks(&mut stdin_task, &mut stdout_task, &mut stderr_task).await;
            kill_guard.disarm();
            return Err(timed_out(&stdout_capture, &stderr_capture));
        }
        PipeEvent::Ready(output) => {
            stdout_task.take();
            join_pipe(output)?
        }
    }

    let stderr_event = tokio::select! {
        biased;
        _ = &mut cancel_receiver => PipeEvent::Cancelled,
        _ = deadline.passed() => PipeEvent::TimedOut,
        output = stderr_task.as_mut().expect("stderr task is present") => PipeEvent::Ready(output),
    };
    match stderr_event {
        PipeEvent::Cancelled => {
            terminate_and_reap(&mut child, process_id).await;
            stop_io_tasks(&mut stdin_task, &mut stdout_task, &mut stderr_task).await;
            kill_guard.disarm();
            return Err(io::Error::new(
                io::ErrorKind::Interrupted,
                "subprocess cancelled",
            ));
        }
        PipeEvent::TimedOut => {
            // The direct child can exit while a descendant still owns one of
            // its pipes. Kill the group before aborting the readers.
            terminate_and_reap(&mut child, process_id).await;
            stop_io_tasks(&mut stdin_task, &mut stdout_task, &mut stderr_task).await;
            kill_guard.disarm();
            return Err(timed_out(&stdout_capture, &stderr_capture));
        }
        PipeEvent::Ready(output) => {
            stderr_task.take();
            join_pipe(output)?
        }
    }

    if let Some(task) = stdin_task.take() {
        let _ = task.await;
    }
    kill_guard.disarm();
    Ok(Output {
        status,
        stdout: stdout_capture.take(),
        stderr: stderr_capture.take(),
    })
}

/// What one pipe of a child keeps. Past this the pipe is still drained, so a
/// chatty child never stalls on a full pipe, but nothing more is held.
pub(crate) const MAX_CAPTURED_PIPE_BYTES: u64 = 64 * 1024 * 1024;

pub(crate) type OutputSink = Arc<dyn Fn(&[u8]) + Send + Sync>;

enum Captured {
    Held(Vec<u8>),
    Forwarded(OutputSink),
}

#[derive(Clone)]
struct PipeCapture(Arc<StdMutex<Captured>>);

impl Default for PipeCapture {
    fn default() -> Self {
        Self(Arc::new(StdMutex::new(Captured::Held(Vec::new()))))
    }
}

impl PipeCapture {
    fn keep(&self, bytes: &[u8], limit: u64) {
        let mut captured = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let held = match &mut *captured {
            Captured::Held(held) => held,
            Captured::Forwarded(sink) => return sink(bytes),
        };
        let room = usize::try_from(limit)
            .unwrap_or(usize::MAX)
            .saturating_sub(held.len());
        held.extend_from_slice(&bytes[..bytes.len().min(room)]);
    }

    fn take(&self) -> Vec<u8> {
        match &mut *self.0.lock().unwrap_or_else(PoisonError::into_inner) {
            Captured::Held(held) => std::mem::take(held),
            Captured::Forwarded(_) => Vec::new(),
        }
    }

    fn forward(&self, sink: OutputSink) {
        let mut captured = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if let Captured::Held(held) = &*captured {
            sink(held);
        }
        *captured = Captured::Forwarded(sink);
    }
}

pub(crate) struct TimedOutOutput {
    pub(crate) stdout: Vec<u8>,
    pub(crate) stderr: Vec<u8>,
}

impl TimedOutOutput {
    pub(crate) fn of(error: &io::Error) -> Option<&Self> {
        error.get_ref()?.downcast_ref::<Self>()
    }
}

impl std::fmt::Debug for TimedOutOutput {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("TimedOutOutput")
            .field("stdout_bytes", &self.stdout.len())
            .field("stderr_bytes", &self.stderr.len())
            .finish()
    }
}

impl std::fmt::Display for TimedOutOutput {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("subprocess timed out")
    }
}

impl std::error::Error for TimedOutOutput {}

fn timed_out(stdout: &PipeCapture, stderr: &PipeCapture) -> io::Error {
    io::Error::new(
        io::ErrorKind::TimedOut,
        TimedOutOutput {
            stdout: stdout.take(),
            stderr: stderr.take(),
        },
    )
}

async fn read_pipe(pipe: impl AsyncRead + Unpin, capture: PipeCapture) -> io::Result<()> {
    read_pipe_bounded(pipe, MAX_CAPTURED_PIPE_BYTES, capture).await
}

async fn read_pipe_bounded(
    mut pipe: impl AsyncRead + Unpin,
    limit: u64,
    capture: PipeCapture,
) -> io::Result<()> {
    let mut chunk = vec![0u8; 64 * 1024];
    loop {
        let read = pipe.read(&mut chunk).await?;
        if read == 0 {
            return Ok(());
        }
        capture.keep(&chunk[..read], limit);
    }
}

fn join_pipe(result: Result<io::Result<()>, tokio::task::JoinError>) -> io::Result<()> {
    result.map_err(|error| io::Error::other(format!("output reader task failed: {error}")))?
}

async fn wait_until_asked(slot: Option<&DetachSlot>) {
    match slot {
        Some(slot) => slot.asked.notified().await,
        None => pending::<()>().await,
    }
}

struct Deadline {
    at: Option<Instant>,
    /// Set once the command runs in the background, which has no time limit.
    lifted: Arc<AtomicBool>,
}

impl Deadline {
    async fn passed(&self) {
        if let Some(at) = self.at {
            sleep_until(at).await;
            if !self.lifted.load(Ordering::SeqCst) {
                return;
            }
        }
        pending::<()>().await;
    }
}

async fn stop_io_tasks(
    stdin_task: &mut Option<JoinHandle<()>>,
    stdout_task: &mut Option<JoinHandle<io::Result<()>>>,
    stderr_task: &mut Option<JoinHandle<io::Result<()>>>,
) {
    if let Some(task) = stdin_task.take() {
        task.abort();
        let _ = task.await;
    }
    if let Some(task) = stdout_task.take() {
        task.abort();
        let _ = task.await;
    }
    if let Some(task) = stderr_task.take() {
        task.abort();
        let _ = task.await;
    }
}

enum PipeEvent {
    Cancelled,
    TimedOut,
    Ready(Result<io::Result<()>, tokio::task::JoinError>),
}

async fn terminate_and_reap(child: &mut Child, process_id: Option<u32>) {
    signal_process_tree(process_id).await;
    let _ = child.start_kill();
    // SIGKILL/taskkill should make this quick. Keep a finite backstop so a
    // kernel-level uninterruptible child cannot wedge cancellation forever.
    let _ = tokio::time::timeout(REAP_TIMEOUT, child.wait()).await;
}

#[cfg(unix)]
async fn signal_process_tree(process_id: Option<u32>) {
    use nix::errno::Errno;
    use nix::sys::signal::{killpg, Signal};
    use nix::unistd::Pid;

    let Some(process_id) = process_id.and_then(|id| i32::try_from(id).ok()) else {
        return;
    };
    if let Err(error) = killpg(Pid::from_raw(process_id), Signal::SIGKILL) {
        if error != Errno::ESRCH {
            tracing::warn!(process_id, %error, "failed to signal subprocess process group");
        }
    }
}

#[cfg(windows)]
async fn signal_process_tree(process_id: Option<u32>) {
    let Some(process_id) = process_id else {
        return;
    };
    let mut taskkill = Command::new("taskkill");
    taskkill
        .args(["/PID", &process_id.to_string(), "/T", "/F"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    if let Ok(mut child) = taskkill.spawn() {
        let _ = tokio::time::timeout(REAP_TIMEOUT, child.wait()).await;
    }
}

#[cfg(not(any(unix, windows)))]
async fn signal_process_tree(_process_id: Option<u32>) {}

struct CancelOnDrop {
    sender: Option<oneshot::Sender<()>>,
    process_id: Option<u32>,
}

impl CancelOnDrop {
    fn new(sender: oneshot::Sender<()>, process_id: Option<u32>) -> Self {
        Self {
            sender: Some(sender),
            process_id,
        }
    }

    fn disarm(&mut self) {
        self.sender = None;
    }
}

impl Drop for CancelOnDrop {
    fn drop(&mut self) {
        if let Some(sender) = self.sender.take() {
            // Signal synchronously so descendants cannot keep acting while the
            // supervisor waits to be scheduled. It still owns and reaps the
            // direct child asynchronously.
            signal_process_tree_on_drop(self.process_id);
            let _ = sender.send(());
        }
    }
}

/// Last-resort synchronous tree signal if the supervisor itself is aborted
/// during runtime teardown. Normal cancellation is handled asynchronously by
/// `terminate_and_reap` and therefore also reaps the direct child.
struct TreeKillGuard {
    process_id: Option<u32>,
    armed: bool,
}

impl TreeKillGuard {
    fn new(process_id: Option<u32>) -> Self {
        Self {
            process_id,
            armed: true,
        }
    }

    fn disarm(&mut self) {
        self.armed = false;
    }
}

impl Drop for TreeKillGuard {
    fn drop(&mut self) {
        if !self.armed {
            return;
        }
        signal_process_tree_on_drop(self.process_id);
    }
}

#[cfg(unix)]
fn signal_process_tree_on_drop(process_id: Option<u32>) {
    if let Some(process_id) = process_id.and_then(|id| i32::try_from(id).ok()) {
        let _ = nix::sys::signal::killpg(
            nix::unistd::Pid::from_raw(process_id),
            nix::sys::signal::Signal::SIGKILL,
        );
    }
}

#[cfg(windows)]
fn signal_process_tree_on_drop(process_id: Option<u32>) {
    if let Some(process_id) = process_id {
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &process_id.to_string(), "/T", "/F"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

#[cfg(not(any(unix, windows)))]
fn signal_process_tree_on_drop(_process_id: Option<u32>) {}

/// Serializes every unit test that leaves a child in the tree registry.
///
/// `kill_all_process_trees` is process-wide by design, which is right for a
/// signal and wrong for a shared test binary: the signal test reaped a hook
/// test's `sleep`, and that test then saw a killed process where it expected its
/// own timeout. Living inside the unix-only test module was not enough, because
/// the rule is about spawning, not about where the test lives. Any test that
/// registers a child must take this, wherever it is.
///
/// Async-aware on purpose: holders keep it across `.await`, and a
/// `std::sync::Mutex` guard held across an await can park the runtime thread
/// while another task waits on the same lock.
#[cfg(test)]
pub(crate) static CHILD_SPAWNING_TESTS: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use nix::errno::Errno;
    use nix::sys::signal::kill;
    use nix::unistd::Pid;
    use std::path::Path;

    #[test]
    fn a_terminal_session_that_cannot_be_listed_still_has_its_process_group_killed() {
        let signalled = std::cell::Cell::new(None);
        stop_session_or_group(
            4242,
            |_| Err(io::Error::other("process listing failed")),
            |id| signalled.set(Some(id)),
        );
        assert_eq!(signalled.get(), Some(4242));

        let signalled = std::cell::Cell::new(None);
        stop_session_or_group(4242, |_| Ok(()), |id| signalled.set(Some(id)));
        assert_eq!(signalled.get(), None);
    }

    #[test]
    fn host_shell_commands_name_the_shell_by_absolute_path() {
        let command = shell_command("true");
        assert_eq!(command.as_std().get_program(), "/bin/sh");
    }

    #[tokio::test]
    async fn a_command_leads_its_own_session_with_no_controlling_terminal() {
        let _guard = CHILD_SPAWNING_TESTS.lock().await;
        let mut command = Command::new("/bin/sh");
        command
            .args(["-c", "exec sleep 5"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let mut child = ProcessTreeChild::spawn(command).expect("spawn");
        let pid = Pid::from_raw(
            i32::try_from(child.child_mut().id().expect("running child")).expect("pid"),
        );
        let session = nix::unistd::getsid(Some(pid));
        let group = nix::unistd::getpgid(Some(pid));
        child.terminate().await;

        assert_eq!(session.expect("child session"), pid);
        assert_eq!(group.expect("child process group"), pid);
        assert_ne!(nix::unistd::getsid(None).expect("own session"), pid);
    }

    #[tokio::test]
    async fn a_pipe_past_its_limit_is_drained_so_the_child_still_finishes() {
        let _guard = CHILD_SPAWNING_TESTS.lock().await;
        let mut child = Command::new("sh")
            .arg("-c")
            .arg("head -c 1000000 /dev/zero")
            .stdout(Stdio::piped())
            .spawn()
            .expect("spawn");
        let stdout = child.stdout.take().expect("stdout");

        let capture = PipeCapture::default();
        read_pipe_bounded(stdout, 1_000, capture.clone())
            .await
            .expect("read");

        assert_eq!(capture.take().len(), 1_000);
        assert!(
            child.wait().await.expect("wait").success(),
            "the child was left writing into a pipe nobody read"
        );
    }

    #[test]
    fn executable_check_accepts_an_absolute_executable_without_spawning_a_lookup_process() {
        assert!(executable_exists("/bin/sh"));
    }

    #[tokio::test]
    async fn timeout_kills_tree_reaps_child_and_prevents_delayed_side_effect() {
        let _serial = super::CHILD_SPAWNING_TESTS.lock().await;
        let temp = tempfile::tempdir().expect("temp directory");
        let sentinel = temp.path().join("sentinel");
        let pid_file = temp.path().join("pids");
        let script = delayed_sentinel_script(&sentinel, &pid_file);
        let mut command = Command::new("sh");
        command.arg("-c").arg(script);

        let error = output(command, None, Some(Duration::from_millis(100)))
            .await
            .expect_err("command must time out");
        assert_eq!(error.kind(), io::ErrorKind::TimedOut);

        let process_ids = read_process_ids(&pid_file).await;
        wait_for_processes_to_exit(&process_ids).await;
        tokio::time::sleep(Duration::from_millis(900)).await;
        assert!(
            !sentinel.exists(),
            "timed-out descendant wrote its delayed sentinel"
        );
        assert_processes_absent(&process_ids);
    }

    #[tokio::test]
    async fn a_timeout_keeps_the_output_read_before_it() {
        let _serial = super::CHILD_SPAWNING_TESTS.lock().await;
        let mut command = Command::new("sh");
        command
            .arg("-c")
            .arg("echo started; echo warned >&2; exec sleep 30");

        let error = output(command, None, Some(Duration::from_secs(1)))
            .await
            .expect_err("command must time out");

        assert_eq!(error.kind(), io::ErrorKind::TimedOut);
        assert_eq!(error.to_string(), "subprocess timed out");
        let partial = TimedOutOutput::of(&error).expect("the timeout carries the output");
        assert_eq!(partial.stdout, b"started\n");
        assert_eq!(partial.stderr, b"warned\n");
    }

    /// The signal path kills every tree, not just the caller's, because a
    /// process on its way out leaves anything it spares with no parent to reap
    /// it. This is the orphan the audit found and could not test.
    #[tokio::test]
    async fn a_terminating_signal_takes_every_tree_with_it() {
        let _serial = super::CHILD_SPAWNING_TESTS.lock().await;
        let temp = tempfile::tempdir().expect("temp directory");
        let sentinel = temp.path().join("signal-sentinel");
        let pid_file = temp.path().join("signal-pids");
        let mut command = Command::new("sh");
        command
            .arg("-c")
            .arg(delayed_sentinel_script(&sentinel, &pid_file));
        let child = ProcessTreeChild::spawn(command).expect("spawn child");

        let process_ids = read_process_ids(&pid_file).await;
        kill_all_process_trees();
        // A signalled process exits and init reaps what it leaves. This one keeps
        // running, so the killed child stays a zombie and still answers a liveness
        // check until its handle is dropped.
        drop(child);
        wait_for_processes_to_exit(&process_ids).await;
        tokio::time::sleep(Duration::from_millis(900)).await;

        assert!(
            !sentinel.exists(),
            "a child outlived the signal and still wrote its sentinel"
        );
        assert_processes_absent(&process_ids);
    }

    #[tokio::test]
    async fn dropping_an_interactive_child_kills_and_reaps_its_tree() {
        let _serial = super::CHILD_SPAWNING_TESTS.lock().await;
        let temp = tempfile::tempdir().expect("temp directory");
        let sentinel = temp.path().join("interactive-sentinel");
        let pid_file = temp.path().join("interactive-pids");
        let mut command = Command::new("sh");
        command
            .arg("-c")
            .arg(delayed_sentinel_script(&sentinel, &pid_file));
        let child = ProcessTreeChild::spawn(command).expect("spawn interactive child");

        let process_ids = read_process_ids(&pid_file).await;
        drop(child);
        wait_for_processes_to_exit(&process_ids).await;
        tokio::time::sleep(Duration::from_millis(900)).await;
        assert!(
            !sentinel.exists(),
            "dropped interactive child wrote its delayed sentinel"
        );
        assert_processes_absent(&process_ids);
    }

    #[tokio::test]
    async fn a_command_that_ends_its_group_leaves_nothing_running_in_the_background() {
        let _serial = super::CHILD_SPAWNING_TESTS.lock().await;
        let temp = tempfile::tempdir().expect("temp directory");
        let backgrounded = |name: &str| {
            let sentinel = temp.path().join(format!("{name}-sentinel"));
            let pid_file = temp.path().join(format!("{name}-pids"));
            let mut command = Command::new("sh");
            command.arg("-c").arg(format!(
                "sh -c 'sleep 0.7; printf leaked > {}' >/dev/null 2>&1 & \
                 printf '%s\\n%s\\n' \"$$\" \"$!\" > {}",
                crate::sandbox::shell_quote(&sentinel.to_string_lossy()),
                crate::sandbox::shell_quote(&pid_file.to_string_lossy()),
            ));
            (command, sentinel, pid_file)
        };

        let (command, left_running, _) = backgrounded("plain");
        output(command, None, Some(Duration::from_secs(5)))
            .await
            .expect("the plain command finishes");
        let (command, sentinel, pid_file) = backgrounded("ended");
        output_ending_group(command, None, Some(Duration::from_secs(5)))
            .await
            .expect("the command finishes");

        let process_ids = read_process_ids(&pid_file).await;
        wait_for_processes_to_exit(&process_ids).await;
        tokio::time::sleep(Duration::from_millis(900)).await;
        assert!(
            left_running.exists(),
            "without ending the group the background process runs on, so the check is real"
        );
        assert!(
            !sentinel.exists(),
            "a background process outlived the command that started it"
        );
        assert_processes_absent(&process_ids);
    }

    pub(super) fn delayed_sentinel_script(sentinel: &Path, pid_file: &Path) -> String {
        format!(
            "sh -c 'sleep 0.7; printf leaked > {}' & worker=$!; printf '%s\\n%s\\n' \"$$\" \"$worker\" > {}; wait \"$worker\"",
            crate::sandbox::shell_quote(&sentinel.to_string_lossy()),
            crate::sandbox::shell_quote(&pid_file.to_string_lossy()),
        )
    }

    pub(super) async fn read_process_ids(pid_file: &Path) -> Vec<i32> {
        let deadline = Instant::now() + Duration::from_secs(2);
        loop {
            if let Ok(contents) = tokio::fs::read_to_string(pid_file).await {
                let process_ids = contents
                    .lines()
                    .filter_map(|line| line.parse::<i32>().ok())
                    .collect::<Vec<_>>();
                if process_ids.len() == 2 {
                    return process_ids;
                }
            }
            assert!(Instant::now() < deadline, "subprocess did not publish PIDs");
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }

    pub(super) async fn wait_for_processes_to_exit(process_ids: &[i32]) {
        let deadline = Instant::now() + Duration::from_secs(2);
        while process_ids.iter().copied().any(process_exists) {
            assert!(
                Instant::now() < deadline,
                "subprocess tree remained alive after cancellation: {process_ids:?}"
            );
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }

    pub(super) fn assert_processes_absent(process_ids: &[i32]) {
        assert!(
            process_ids.iter().copied().all(|pid| !process_exists(pid)),
            "subprocess tree still exists: {process_ids:?}"
        );
    }

    fn process_exists(process_id: i32) -> bool {
        match kill(Pid::from_raw(process_id), None) {
            Ok(()) | Err(Errno::EPERM) => true,
            Err(Errno::ESRCH) => false,
            Err(_) => true,
        }
    }
}
