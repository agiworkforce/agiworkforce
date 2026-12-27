use agiworkforce_sandbox_policy::shell_line::{plain_commands, Connector, PlainCommand};
use anyhow::Result;
use regex::Regex;
use std::borrow::Cow;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock, RwLock};
use std::time::Duration;

const REDACTED: &str = "REDACTED";
const CAPTURE_TIMEOUT: Duration = Duration::from_secs(10);
const RUNNABLE_SHELL_PREFIXES: [&str; 3] = ["/bin/", "/usr/", "/opt/"];

const ZSH_CAPTURE: &str = r#"{
  print -r -- 'unalias -m "*" 2>/dev/null'
  for __agi_name in ${(ok)functions}; do
    [[ $__agi_name == _* ]] || typeset -f -- $__agi_name
  done
  for __agi_option in $(setopt); do
    case $__agi_option in
      interactive|monitor|zle|shinstdin|login|privileged|restricted|singlecommand) ;;
      *) print -r -- "setopt $__agi_option 2>/dev/null" ;;
    esac
  done
  alias -L
  print -r -- "export PATH=${(q)PATH}"
} >| "$1"
print -rl -- ${(ok)functions:#_*} ${(k)aliases} >| "$2"
print -rn -- "$PATH" >| "$3""#;

const BASH_CAPTURE: &str = r#"{
  printf '%s\n' 'unalias -a 2>/dev/null' 'shopt -s expand_aliases'
  while read -r __agi_line; do
    __agi_name=${__agi_line##* }
    case $__agi_name in
      _*) ;;
      *) declare -f -- "$__agi_name" ;;
    esac
  done < <(declare -F)
  while read -r __agi_line; do
    printf '%s 2>/dev/null\n' "$__agi_line"
  done < <(shopt -p)
  alias -p
  printf 'export PATH=%q\n' "$PATH"
} >| "$1"
{ compgen -A function | grep -v '^_'; compgen -a; } >| "$2"
printf '%s' "$PATH" >| "$3""#;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ShellKind {
    Zsh,
    Bash,
}

impl ShellKind {
    fn name(self) -> &'static str {
        match self {
            ShellKind::Zsh => "zsh",
            ShellKind::Bash => "bash",
        }
    }

    fn capture_script(self) -> &'static str {
        match self {
            ShellKind::Zsh => ZSH_CAPTURE,
            ShellKind::Bash => BASH_CAPTURE,
        }
    }

    fn without_startup_files(self) -> &'static [&'static str] {
        match self {
            ShellKind::Zsh => &["-f"],
            ShellKind::Bash => &["--noprofile", "--norc"],
        }
    }
}

struct AppliedSnapshot {
    shell: PathBuf,
    kind: ShellKind,
    file: PathBuf,
    names: HashSet<String>,
    shell_names: ShellNames,
    path: Option<String>,
}

/// What the user's shell does with the command names it defines, read from
/// the snapshot it replays before every command.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct ShellNames {
    /// Aliases whose value the strict reader reads as one plain command,
    /// with those words.
    aliases: HashMap<String, Vec<String>>,
    /// Names that run something no reading of the line shows: functions,
    /// aliases whose value cannot be read, and a name that is both.
    opaque: HashSet<String>,
    /// zsh global aliases, expanded in any word position.
    global: HashSet<String>,
    /// zsh suffix aliases: a command word ending `.<suffix>` runs their value.
    suffixes: HashSet<String>,
    /// A global or suffix alias whose name could not be read.
    unread_anywhere: bool,
}

/// How the user's shell reads a word in command position.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum CommandName<'a> {
    /// Not an alias or function: the program of that name runs.
    Undefined,
    /// An alias for these words.
    Alias(&'a [String]),
    /// A function, or an alias that runs what no reading shows.
    Opaque,
}

/// The single plain command `text` reads as, if it is one.
fn one_plain_command(text: &str) -> Option<PlainCommand> {
    let mut commands = plain_commands(text)?;
    (commands.len() == 1).then(|| commands.pop()).flatten()
}

impl ShellNames {
    /// Reads the `alias` lines of a captured snapshot (`alias -L` in zsh,
    /// `alias -p` in bash) and the list of defined names (functions, then
    /// aliases). A name listed but not read as a plain alias is opaque.
    pub(crate) fn from_capture(script: &str, names: &str) -> Self {
        let mut read = Self::default();
        let mut candidates = HashMap::new();
        for line in script.lines().filter(|line| line.starts_with("alias ")) {
            read.read_alias_line(line, &mut candidates);
        }
        let mut listed: HashMap<&str, usize> = HashMap::new();
        for name in names.lines().map(str::trim).filter(|name| !name.is_empty()) {
            *listed.entry(name).or_default() += 1;
        }
        for (name, count) in listed {
            match candidates.remove(name) {
                Some(argv) if count == 1 => {
                    read.aliases.insert(name.to_string(), argv);
                }
                _ => {
                    read.opaque.insert(name.to_string());
                }
            }
        }
        read
    }

    fn read_alias_line(&mut self, line: &str, candidates: &mut HashMap<String, Vec<String>>) {
        let Some((head, _)) = line.split_once('=') else {
            return;
        };
        let Some(head) = one_plain_command(head) else {
            self.unread_anywhere |= head
                .split_whitespace()
                .any(|word| matches!(word, "-g" | "-s"));
            return;
        };
        let Some((name, flags)) = head.args().split_last() else {
            return;
        };
        if flags.iter().any(|flag| flag == "-g") {
            self.global.insert(name.clone());
            return;
        }
        if flags.iter().any(|flag| flag == "-s") {
            self.suffixes.insert(name.clone());
            return;
        }
        if flags.iter().any(|flag| flag != "--") {
            return;
        }
        let Some(value) = one_plain_command(line)
            .and_then(|whole| whole.argv.last().cloned())
            .and_then(|definition| {
                definition
                    .strip_prefix(name.as_str())
                    .and_then(|rest| rest.strip_prefix('='))
                    .map(str::to_string)
            })
        else {
            return;
        };
        // A value ending in a blank makes the shell expand the next word too.
        if value.ends_with([' ', '\t']) {
            return;
        }
        if let Some(command) = one_plain_command(&value).filter(|command| {
            command.redirections.is_empty()
                && !command.expands()
                && command.then == Connector::Sequence
        }) {
            candidates.insert(name.clone(), command.argv);
        }
    }

    pub(crate) fn command_name(&self, word: &str) -> CommandName<'_> {
        if let Some(argv) = self.aliases.get(word) {
            CommandName::Alias(argv)
        } else if self.opaque.contains(word) {
            CommandName::Opaque
        } else {
            CommandName::Undefined
        }
    }

    /// True when the shell may replace `word` wherever it stands.
    pub(crate) fn expands_anywhere(&self, word: &str) -> bool {
        self.unread_anywhere || self.global.contains(word)
    }

    /// True when a suffix alias runs a command word with this file name.
    pub(crate) fn runs_by_suffix(&self, program: &str) -> bool {
        self.unread_anywhere
            || program
                .rsplit_once('.')
                .is_some_and(|(_, suffix)| self.suffixes.contains(suffix))
    }
}

static CAPTURE_STARTED: OnceLock<()> = OnceLock::new();
static CAPTURING: AtomicBool = AtomicBool::new(false);
static ACTIVE: RwLock<Option<Arc<AppliedSnapshot>>> = RwLock::new(None);

fn active() -> Option<Arc<AppliedSnapshot>> {
    let active = ACTIVE.read().ok()?.clone()?;
    active.file.is_file().then_some(active)
}

fn user_shell() -> Option<(PathBuf, ShellKind)> {
    if !cfg!(unix) {
        return None;
    }
    let shell = PathBuf::from(std::env::var_os("SHELL")?);
    let kind = match shell.file_name()?.to_str()? {
        "zsh" => ShellKind::Zsh,
        "bash" => ShellKind::Bash,
        _ => return None,
    };
    let runnable = shell.is_absolute()
        && RUNNABLE_SHELL_PREFIXES
            .iter()
            .any(|prefix| shell.to_string_lossy().starts_with(prefix))
        && shell.is_file();
    runnable.then_some((shell, kind))
}

pub(crate) fn shell_invocation(command: &str) -> Option<(String, Vec<String>)> {
    let snapshot = active()?;
    let mut args: Vec<String> = snapshot
        .kind
        .without_startup_files()
        .iter()
        .map(|arg| arg.to_string())
        .collect();
    args.push("-c".to_string());
    args.push(format!(
        ". {} >/dev/null 2>&1; eval {}",
        crate::sandbox::shell_quote(&snapshot.file.to_string_lossy()),
        crate::sandbox::shell_quote(command)
    ));
    Some((snapshot.shell.to_string_lossy().into_owned(), args))
}

pub(crate) fn program_invocation(program: String, args: Vec<String>) -> (String, Vec<String>) {
    let Some(path) = active().and_then(|snapshot| snapshot.path.clone()) else {
        return (program, args);
    };
    if std::env::var("PATH").is_ok_and(|current| current == path) {
        return (program, args);
    }
    let mut wrapped = vec![format!("PATH={path}"), program];
    wrapped.extend(args);
    ("/usr/bin/env".to_string(), wrapped)
}

pub(crate) fn defines(program: &str) -> bool {
    active().is_some_and(|snapshot| snapshot.names.contains(program))
}

/// The command names the active snapshot defines, or `None` when commands
/// run without one.
pub(crate) fn shell_names() -> Option<ShellNames> {
    active().map(|snapshot| snapshot.shell_names.clone())
}

/// Waits until it is known which shell runs commands and what it defines. A
/// line judged before that could run through an alias nobody saw. False when
/// that takes too long.
pub(crate) async fn is_known() -> bool {
    let deadline = std::time::Instant::now() + CAPTURE_TIMEOUT;
    while CAPTURING.load(Ordering::Acquire) {
        if std::time::Instant::now() > deadline {
            return false;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    true
}

pub(crate) fn applied_file() -> Option<PathBuf> {
    active().map(|snapshot| snapshot.file.clone())
}

/// An interactive shell started in a background process group of the
/// controlling terminal is stopped by job control before it reads its startup
/// files, so the capture shell gets a session of its own with no terminal.
/// The session leader also leads a new process group, which the timeout kills.
#[cfg(unix)]
#[allow(unsafe_code)]
fn detach_from_terminal(command: &mut std::process::Command) {
    use std::os::unix::process::CommandExt;

    unsafe {
        command.pre_exec(|| {
            nix::unistd::setsid()?;
            Ok(())
        });
    }
}

pub struct ShellSnapshot;

impl ShellSnapshot {
    pub fn capture(home: &Path, session_id: &str) {
        if cfg!(test) || CAPTURE_STARTED.set(()).is_err() {
            return;
        }
        let Some((shell, kind)) = user_shell() else {
            return;
        };
        let home = home.to_path_buf();
        let session_id = session_id.to_string();
        CAPTURING.store(true, Ordering::Release);
        std::thread::spawn(move || {
            match Self::capture_inner(&home, &session_id, shell, kind) {
                Ok(Some(snapshot)) => {
                    if let Ok(mut active) = ACTIVE.write() {
                        *active = Some(Arc::new(snapshot));
                    }
                }
                Ok(None) => crate::output::print_warn(
                    "Your shell setup could not be captured, so commands run without your aliases and functions.",
                ),
                Err(error) => crate::output::print_warn(&format!(
                    "Your shell setup could not be captured ({error}), so commands run without your aliases and functions."
                )),
            }
            CAPTURING.store(false, Ordering::Release);
        });
    }

    fn capture_command(
        shell: &Path,
        kind: ShellKind,
        outputs: [&Path; 3],
    ) -> std::process::Command {
        let mut command = std::process::Command::new(shell);
        command
            .arg("-i")
            .arg("-c")
            .arg(kind.capture_script())
            .arg(kind.name())
            .args(outputs)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        #[cfg(unix)]
        detach_from_terminal(&mut command);
        command
    }

    fn capture_inner(
        home: &Path,
        session_id: &str,
        shell: PathBuf,
        kind: ShellKind,
    ) -> Result<Option<AppliedSnapshot>> {
        let snapshot_dir = home.join("shell_snapshots");
        std::fs::create_dir_all(&snapshot_dir)?;
        let script = tempfile::NamedTempFile::new_in(&snapshot_dir)?;
        let names = tempfile::NamedTempFile::new_in(&snapshot_dir)?;
        let path = tempfile::NamedTempFile::new_in(&snapshot_dir)?;
        let mut command =
            Self::capture_command(&shell, kind, [script.path(), names.path(), path.path()]);
        let mut child = command.spawn()?;
        let deadline = std::time::Instant::now() + CAPTURE_TIMEOUT;
        while child.try_wait()?.is_none() {
            if std::time::Instant::now() >= deadline {
                #[cfg(unix)]
                if let Ok(process_id) = i32::try_from(child.id()) {
                    let _ = nix::sys::signal::killpg(
                        nix::unistd::Pid::from_raw(process_id),
                        nix::sys::signal::Signal::SIGKILL,
                    );
                }
                let _ = child.kill();
                let _ = child.wait();
                anyhow::bail!(
                    "{} took longer than {} seconds to start",
                    shell.display(),
                    CAPTURE_TIMEOUT.as_secs()
                );
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        let captured = std::fs::read_to_string(script.path())?;
        if captured.trim().is_empty() {
            return Ok(None);
        }
        let timestamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)?
            .as_secs();
        let file = snapshot_dir.join(format!("{session_id}.{timestamp}.{}.sh", kind.name()));
        let applied = Self::redact_script(&captured);
        Self::write_private(&file, applied.as_bytes())?;
        let listed = std::fs::read_to_string(names.path())?;
        let shell_names = ShellNames::from_capture(&applied, &listed);
        let names = listed
            .lines()
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .map(str::to_string)
            .collect();
        let path = std::fs::read_to_string(path.path())
            .ok()
            .filter(|path| !path.trim().is_empty());
        Ok(Some(AppliedSnapshot {
            shell,
            kind,
            file,
            names,
            shell_names,
            path,
        }))
    }

    fn redact_script(script: &str) -> String {
        static ASSIGNMENT: OnceLock<Regex> = OnceLock::new();
        static NESTED_ASSIGNMENT: OnceLock<Regex> = OnceLock::new();
        let assignment = ASSIGNMENT.get_or_init(|| {
            Regex::new(r#"([A-Za-z_][A-Za-z0-9_]*)=('[^']*'|"[^"]*"|[^\s;&|)'"]*)"#)
                .expect("assignment pattern")
        });
        let nested = NESTED_ASSIGNMENT.get_or_init(|| {
            Regex::new(r#"([A-Za-z_][A-Za-z0-9_]*)=([^\s;&|)'"]+)"#).expect("nested pattern")
        });
        let redact = |pattern: &Regex, text: &str| {
            pattern
                .replace_all(text, |captures: &regex::Captures<'_>| {
                    let value = &captures[2];
                    match Self::redact_env_value(&captures[1], value) {
                        Cow::Borrowed(kept) if kept == value => captures[0].to_string(),
                        redacted => format!("{}={redacted}", &captures[1]),
                    }
                })
                .into_owned()
        };
        let mut redacted = String::with_capacity(script.len());
        for line in script.split_inclusive('\n') {
            let line = redact(nested, &redact(assignment, line));
            redacted.push_str(&Self::redact_url_userinfo(&line));
        }
        redacted
    }

    fn redact_env_value<'a>(key: &str, value: &'a str) -> Cow<'a, str> {
        if Self::is_secret_env_key(key) {
            return Cow::Borrowed(REDACTED);
        }
        Self::redact_url_userinfo(value)
    }

    /// True for env keys whose value is likely a credential and must never be
    /// persisted to disk.
    fn is_secret_env_key(key: &str) -> bool {
        let k = key.to_ascii_uppercase();
        const NEEDLES: &[&str] = &[
            "KEY",
            "TOKEN",
            "SECRET",
            "PASSWORD",
            "PASSWD",
            "PASSPHRASE",
            "CREDENTIAL",
            "AUTH",
            "SESSION",
            "COOKIE",
            "PRIVATE",
            "CONNECTION",
        ];
        // Matched per name segment, not as substrings: `PAT` occurs inside
        // `PATH`, `URL` inside `CURL_*`, `URI` inside `SECURITY_*`, and
        // redacting those would gut the snapshot without protecting anything.
        const SEGMENT_NEEDLES: &[&str] = &["URL", "URI", "DSN", "ENDPOINT", "PAT"];
        NEEDLES.iter().any(|needle| k.contains(needle))
            || k.split(|c: char| !c.is_ascii_alphanumeric())
                .any(|segment| SEGMENT_NEEDLES.contains(&segment))
    }

    /// Delimiters that cannot appear unencoded in an authority. `,` and `;`
    /// matter because a list of URLs in one variable would otherwise let the
    /// first authority swallow the next URL's scheme, leaving it unredacted.
    fn ends_authority(c: char) -> bool {
        c.is_whitespace()
            || matches!(
                c,
                '/' | '?' | '#' | ',' | ';' | '"' | '\'' | '<' | '>' | '\\' | '|'
            )
    }

    /// Strip the userinfo of any `scheme://user:pass@host` occurrence, so a
    /// credential embedded in a connection string is never persisted even when
    /// the variable name looks harmless (`DATABASE_URL`, `SENTRY_DSN`, ...).
    fn redact_url_userinfo(value: &str) -> Cow<'_, str> {
        let mut out = String::new();
        let mut cursor = 0usize;
        let mut redacted_any = false;
        while let Some(offset) = value[cursor..].find("://") {
            let authority_start = cursor + offset + 3;
            let authority_end = value[authority_start..]
                .find(Self::ends_authority)
                .map_or(value.len(), |i| authority_start + i);
            let authority = &value[authority_start..authority_end];
            match authority.rfind('@') {
                Some(at) => {
                    out.push_str(&value[cursor..authority_start]);
                    out.push_str(REDACTED);
                    out.push_str(&authority[at..]);
                    redacted_any = true;
                }
                None => out.push_str(&value[cursor..authority_end]),
            }
            cursor = authority_end;
        }
        if !redacted_any {
            return Cow::Borrowed(value);
        }
        out.push_str(&value[cursor..]);
        Cow::Owned(out)
    }

    /// Write a file with owner-only (0600) permissions on Unix; best-effort
    /// elsewhere.
    fn write_private(path: &Path, bytes: &[u8]) -> Result<()> {
        #[cfg(unix)]
        {
            use std::io::Write;
            use std::os::unix::fs::OpenOptionsExt;
            let mut f = std::fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(true)
                .mode(0o600)
                .open(path)?;
            f.write_all(bytes)?;
            Ok(())
        }
        #[cfg(not(unix))]
        {
            std::fs::write(path, bytes)?;
            Ok(())
        }
    }

    /// Remove snapshots older than 3 days.
    /// Best-effort: errors are silently ignored.
    pub fn cleanup_stale(home: &Path) {
        let _ = Self::cleanup_stale_inner(home);
    }

    fn cleanup_stale_inner(home: &Path) -> Result<()> {
        let snapshot_dir = home.join("shell_snapshots");
        if !snapshot_dir.exists() {
            return Ok(());
        }

        let three_days_ago = std::time::SystemTime::now()
            .checked_sub(std::time::Duration::from_secs(3 * 24 * 60 * 60))
            .unwrap_or(std::time::SystemTime::UNIX_EPOCH);

        for entry in std::fs::read_dir(&snapshot_dir)? {
            let entry = entry?;
            if let Ok(metadata) = entry.metadata() {
                if let Ok(modified) = metadata.modified() {
                    if modified < three_days_ago {
                        let _ = std::fs::remove_file(entry.path());
                    }
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn render(pairs: &[(&str, &str)]) -> String {
        ShellSnapshot::redact_script(
            &pairs
                .iter()
                .map(|(k, v)| format!("{k}={v}\n"))
                .collect::<String>(),
        )
    }

    #[test]
    fn redacts_password_embedded_in_connection_string() {
        let body = render(&[(
            "DATABASE_URL",
            "postgres://EXAMPLE_USER:EXAMPLE_FAKE_PASS@db.example.invalid:5432/app",
        )]);
        assert!(
            !body.contains("EXAMPLE_FAKE_PASS"),
            "body leaked password: {body}"
        );
        assert!(
            !body.contains("EXAMPLE_USER"),
            "body leaked username: {body}"
        );
    }

    #[test]
    fn redacts_userinfo_in_a_value_under_a_harmless_key() {
        let redacted = ShellSnapshot::redact_env_value(
            "SERVICE_ADDR",
            "amqp://rabbit:hunter2@broker.internal:5672/vhost",
        );
        assert_eq!(redacted, "amqp://REDACTED@broker.internal:5672/vhost");
    }

    #[test]
    fn redacts_every_url_in_a_multi_value_variable() {
        let redacted = ShellSnapshot::redact_env_value(
            "PROXY_LIST",
            "http://u1:p1@a.example:8080,http://u2:p2@b.example:8080",
        );
        assert_eq!(
            redacted,
            "http://REDACTED@a.example:8080,http://REDACTED@b.example:8080"
        );
    }

    #[test]
    fn redacts_dsn_and_uri_keys_entirely() {
        for key in ["SENTRY_DSN", "MONGODB_URI", "REDIS_URL", "GITHUB_PAT"] {
            assert!(
                ShellSnapshot::is_secret_env_key(key),
                "{key} should be treated as secret"
            );
        }
    }

    #[test]
    fn keeps_existing_key_needles() {
        for key in ["ANTHROPIC_API_KEY", "AWS_SESSION_TOKEN", "DB_PASSWORD"] {
            assert_eq!(ShellSnapshot::redact_env_value(key, "raw"), REDACTED);
        }
    }

    #[test]
    fn does_not_redact_benign_keys_or_values() {
        for key in ["PATH", "CURL_CA_BUNDLE", "SECURITY_MODE", "HOME", "LANG"] {
            assert!(
                !ShellSnapshot::is_secret_env_key(key),
                "{key} should not be redacted"
            );
        }
        assert_eq!(
            ShellSnapshot::redact_env_value("HOMEBREW_MIRROR", "https://mirror.example/brew"),
            "https://mirror.example/brew"
        );
    }

    #[test]
    fn handles_malformed_and_multibyte_values() {
        for value in [
            "://",
            "://@",
            "x://@host",
            "scheme://ü:pö@hößt/påth",
            "no scheme here @ all",
            "",
        ] {
            let redacted = ShellSnapshot::redact_env_value("ANY", value);
            assert!(!redacted.contains("pö"), "leaked userinfo from {value}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn the_capture_shell_leads_its_own_session_and_process_group() {
        use std::os::unix::fs::PermissionsExt;

        let dir = tempfile::tempdir().expect("tempdir");
        let shell = dir.path().join("shell");
        std::fs::write(&shell, "#!/bin/sh\nexec sleep 5\n").expect("shell");
        std::fs::set_permissions(&shell, std::fs::Permissions::from_mode(0o755)).expect("chmod");
        let outputs = [dir.path(), dir.path(), dir.path()];
        let mut command = ShellSnapshot::capture_command(&shell, ShellKind::Bash, outputs);
        let mut attempts = 0;
        let mut child = loop {
            match command.spawn() {
                Err(error) if error.raw_os_error() == Some(nix::libc::ETXTBSY) && attempts < 50 => {
                    attempts += 1;
                    std::thread::sleep(Duration::from_millis(20));
                }
                spawned => break spawned.expect("spawn"),
            }
        };
        let pid = nix::unistd::Pid::from_raw(i32::try_from(child.id()).expect("pid"));
        let session = nix::unistd::getsid(Some(pid));
        let group = nix::unistd::getpgid(Some(pid));
        let _ = nix::sys::signal::killpg(pid, nix::sys::signal::Signal::SIGKILL);
        let _ = child.wait();

        assert_eq!(session.expect("child session"), pid);
        assert_eq!(group.expect("child process group"), pid);
        assert_ne!(nix::unistd::getsid(None).expect("own session"), pid);
    }

    #[test]
    fn keeps_benign_assignments_in_order() {
        let body = render(&[("B_VAR", "2"), ("A_VAR", "1")]);
        assert_eq!(body, "B_VAR=2\nA_VAR=1\n");
    }

    #[test]
    fn alias_lines_are_read_into_their_words() {
        let script = "unalias -m \"*\" 2>/dev/null\n\
            ls () {\n\tcommand ls -G\n}\n\
            alias grep='grep --color=auto'\n\
            alias ll='ls -l'\n\
            alias cat=bat\n\
            alias sudo='sudo '\n\
            alias weird=$'a\\nb'\n\
            alias -g G='| grep'\n\
            alias -s txt=vim\n\
            export PATH=/usr/bin\n";
        let listed = "ls\ngrep\nll\ncat\nsudo\nweird\n";
        let names = ShellNames::from_capture(script, listed);
        let words = |list: &[&str]| list.iter().map(|word| word.to_string()).collect::<Vec<_>>();
        assert_eq!(
            names.command_name("grep"),
            CommandName::Alias(&words(&["grep", "--color=auto"]))
        );
        assert_eq!(
            names.command_name("ll"),
            CommandName::Alias(&words(&["ls", "-l"]))
        );
        assert_eq!(
            names.command_name("cat"),
            CommandName::Alias(&words(&["bat"]))
        );
        for opaque in ["ls", "sudo", "weird"] {
            assert_eq!(names.command_name(opaque), CommandName::Opaque, "{opaque}");
        }
        assert_eq!(names.command_name("tail"), CommandName::Undefined);
        assert!(names.expands_anywhere("G"));
        assert!(!names.expands_anywhere("grep"));
        assert!(names.runs_by_suffix("notes.txt"));
        assert!(!names.runs_by_suffix("notes.md"));
    }

    #[test]
    fn a_name_that_is_both_a_function_and_an_alias_is_opaque() {
        let names = ShellNames::from_capture("alias ls='ls -G'\n", "ls\nls\n");
        assert_eq!(names.command_name("ls"), CommandName::Opaque);
    }
}
