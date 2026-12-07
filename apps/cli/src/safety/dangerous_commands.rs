/// Standalone commands that are always safe (read-only, no side effects).
pub(super) const SAFE_COMMANDS: &[&str] = &[
    "cat",
    "ls",
    "pwd",
    "head",
    "tail",
    "grep",
    "wc",
    "stat",
    "which",
    "echo",
    "file",
    // SEV-CLI-LOW-1 fix: `env` and `printenv` previously auto-approved as
    // read-only. They aren't, both dump every environment variable in the
    // process, including ANTHROPIC_API_KEY / OPENAI_API_KEY etc., into the
    // tool output that is then fed back to the model and may be persisted in
    // logs. Downgraded to Unknown so the user is prompted before running.
    "whoami",
    "uname",
    "date",
    "tree",
    "less",
    "more",
    "diff",
    "sort",
    "uniq",
    "cut",
    "tr",
    // Data inspection
    "jq",
    "od",
    "hexdump",
    "strings",
    // Binary inspection
    "ldd",
    "nm",
    "readelf",
    // System info
    "ps",
    "top",
    "df",
    "du",
    "free",
    "uptime",
    // Network info (read-only)
    "ifconfig",
    "ip",
    "hostname",
    "dig",
    "nslookup",
    "traceroute",
    "ss",
    "lsof",
    "netstat",
];

/// Multi-word command prefixes that are safe.
///
/// Build/test runners and inline interpreters intentionally stay out of this
/// list: they execute project or user-supplied code and may write artifacts.
pub(super) const SAFE_PREFIXES: &[&str] = &[];

/// Standalone commands that are dangerous (destructive, privileged).
pub const DANGEROUS_COMMANDS: &[&str] = &[
    "sudo",
    "chown",
    "chgrp",
    "kill",
    "killall",
    "pkill",
    "mkfs",
    "dd",
    "fdisk",
    "mount",
    "umount",
    "reboot",
    "shutdown",
    "rmdir",
    "eval",
    "exec",
    "mv",
    // Firewall / system services / kernel modules
    "iptables",
    "ufw",
    "systemctl",
    "service",
    "insmod",
    "modprobe",
    "rmmod",
];

/// Multi-word command prefixes that are dangerous.
pub(super) const DANGEROUS_PREFIXES: &[&str] = &[
    "chmod 777",
    "launchctl unload",
    "git reset --hard",
    // Package manager installs (system-level side effects)
    "apt install",
    "apt remove",
    "dnf install",
    "brew install",
    "pip install",
    "npm install -g",
    "cargo install",
];

/// Commands that, when piped to a shell, make the pipeline dangerous.
pub(super) const DANGEROUS_PIPE_SOURCES: &[&str] = &["curl", "wget", "nc", "ncat", "socat"];
/// Shell commands that are dangerous when receiving piped input.
pub(super) const DANGEROUS_PIPE_SINKS: &[&str] = &[
    "sh", "bash", "zsh", "dash", "fish", "csh", "tcsh", "ksh", "python", "python3", "perl", "ruby",
    "node", "eval", "source",
];

/// `find` options that execute or delete (not read-only).
pub(super) const FIND_DANGEROUS_OPTIONS: &[&str] = &[
    "-exec", "-execdir", "-ok", "-okdir", "-delete", "-fls", "-fprint", "-fprint0", "-fprintf",
];

/// `rg` (ripgrep) options that execute external programs or access compressed data.
pub(super) const RG_DANGEROUS_OPTIONS: &[&str] = &["--pre", "--hostname-bin", "--search-zip", "-z"];

/// `base64` options that write to files.
pub(super) const BASE64_DANGEROUS_OPTIONS: &[&str] = &["-o", "--output"];

/// Read-only git subcommands.
pub(super) const GIT_SAFE_SUBCOMMANDS: &[&str] = &["status", "log", "diff", "show"];

/// Read-only git branch flags.
pub(super) const GIT_BRANCH_READONLY_FLAGS: &[&str] = &[
    "--list",
    "-l",
    "--show-current",
    "-a",
    "-r",
    "-v",
    "--verbose",
];

/// Git global options that take a value and should be skipped to find the subcommand.
pub(super) const GIT_GLOBAL_OPTIONS_WITH_VALUE: &[&str] =
    &["-C", "--git-dir", "--work-tree", "--namespace"];

pub(super) const GIT_GLOBAL_OPTIONS_WITHOUT_VALUE: &[&str] = &[
    "-p",
    "--paginate",
    "-P",
    "--no-pager",
    "--no-replace-objects",
    "--no-lazy-fetch",
    "--no-optional-locks",
    "--no-advice",
    "--bare",
    "--literal-pathspecs",
    "--glob-pathspecs",
    "--noglob-pathspecs",
    "--icase-pathspecs",
];

pub(super) const GIT_PUSH_FORCE_FLAGS: &[&str] =
    &["-f", "--force", "--force-with-lease", "--mirror"];

pub(super) const GIT_PUSH_OPTIONS_WITH_VALUE: &[&str] = &[
    "--repo",
    "--receive-pack",
    "--exec",
    "-o",
    "--push-option",
    "--recurse-submodules",
];

/// Flags that turn a repository's own git hooks off.
///
/// Bypassing them is its own approval category. The hooks are the checks the
/// repository runs on every commit, push or rewrite, and a command that skips
/// them is not the command a user allowed when they allowed the command it
/// rides on: `git commit` and `git commit --no-verify` differ by every check
/// the repository owns.
pub const GIT_HOOK_BYPASS_FLAGS: &[&str] = &["--no-verify", "--no-post-rewrite"];

/// The config key that relocates the hook directory. Pointing it at an empty
/// path is a hook bypass with no flag in sight.
const GIT_HOOKS_PATH_CONFIG_PREFIX: &str = "core.hookspath=";

/// The shortest abbreviation of a long option git still reads as that option
/// here: `--no-v` is `--no-verify`, `--no-p` is `--no-post-rewrite`. An
/// ambiguous prefix makes git refuse the command, so reading it as the
/// bypass only ever asks about a command that would not run.
const GIT_LONG_OPTION_ABBREVIATION_MIN: usize = "no-v".len();

/// True when `word` is one of the bypass flags or an abbreviation of one,
/// with or without an attached `=value`.
fn is_hook_bypass_flag(word: &str) -> bool {
    let Some(name) = word
        .strip_prefix("--")
        .map(|long| long.split('=').next().unwrap_or(long))
    else {
        return false;
    };
    name.len() >= GIT_LONG_OPTION_ABBREVIATION_MIN
        && GIT_HOOK_BYPASS_FLAGS
            .iter()
            .any(|flag| flag[2..].starts_with(name))
}

/// True when one word turns the hooks off: a bypass flag, or a config override
/// that points `core.hooksPath` somewhere else, spelled `-c core.hooksPath=x`
/// (the value is the next word), `-ccore.hooksPath=x`, `--config=` or
/// `--config-env=`.
fn word_bypasses_git_hooks(word: &str) -> bool {
    if GIT_HOOK_BYPASS_FLAGS.contains(&word) || is_hook_bypass_flag(word) {
        return true;
    }
    let value = word.trim_start_matches("--config=");
    let value = value
        .strip_prefix("--config-env=")
        .or_else(|| value.strip_prefix("-c"))
        .unwrap_or(value);
    value
        .to_ascii_lowercase()
        .starts_with(GIT_HOOKS_PATH_CONFIG_PREFIX)
}

/// True when the command turns the repository's hooks off, by flag or by
/// config override. Words are read after the shell removes their quotes, so
/// `git commit '--no-verify'` and `-c "core.hooksPath=/dev/null"` are the
/// bypasses they spell (CLI-HOOK-BYPASS-QUOTED-FLAG-01). The whitespace split
/// is read too, so no spelling that was a bypass before stops being one.
///
/// A line with whitespace the shells and the word splitting read differently
/// ([`super::has_ambiguous_whitespace`]) is rated Dangerous whatever it runs,
/// and reports a bypass only when a reading that cuts at that whitespace, as a
/// line break or as a word break, finds a real hook flag.
pub fn bypasses_git_hooks(command: &str) -> bool {
    bypasses_git_hooks_as_written(command)
        || (super::has_ambiguous_whitespace(command)
            && ['\n', ' '].iter().any(|cut| {
                bypasses_git_hooks_as_written(&super::read_ambiguous_whitespace_as(command, *cut))
            }))
}

fn bypasses_git_hooks_as_written(command: &str) -> bool {
    // A word with a `(` glued to it may be a flag zsh reads another way
    // (`--no-verify(N)`), and no line is read when it holds one, so a segment
    // that names git is taken as a bypass.
    super::segments_that_may_hide_a_hook_flag(command)
        .iter()
        .any(|segment| may_run_git(segment))
        || command.split_whitespace().any(word_bypasses_git_hooks)
        || super::command_shape::shell_words(command)
            .is_some_and(|words| words.iter().any(|word| word_bypasses_git_hooks(&word.text)))
        || super::split_segments(command)
            .iter()
            .any(|segment| segment_bypasses_git_hooks(segment))
}

/// The segment names git once its quotes and backslashes are gone.
fn may_run_git(segment: &str) -> bool {
    let text: String = segment
        .chars()
        .filter(|ch| !matches!(ch, '\'' | '"' | '\\'))
        .collect();
    text.to_ascii_lowercase().contains("git")
}

/// `git commit` and `git am` read `-n` as `--no-verify`; on `git push`, `log`
/// and others it is another option.
const GIT_HOOK_SKIPPING_SUBCOMMANDS: &[&str] = &["commit", "am"];

/// How a short option of `git commit` or `git am` takes its value, which decides
/// whether the letters after it in the cluster are more options.
enum ShortOptionValue {
    /// No value: the next letter is another option.
    None,
    /// The rest of the cluster, or the next word when nothing follows
    /// (`-m msg`, `-F file`).
    RestOrNextWord,
    /// Only the rest of the cluster, and it may be empty (`-S`, `-u`, `-p5`):
    /// the next word is not a value.
    OnlyTheRest,
}

fn short_option_value(subcommand: &str, letter: char) -> ShortOptionValue {
    match (subcommand, letter) {
        ("commit", 'm' | 'F' | 'C' | 'c' | 't') => ShortOptionValue::RestOrNextWord,
        // `commit -S[<keyid>]` and `-u[<mode>]` glue their value on; `-p` is
        // `--patch`, which takes none.
        ("commit", 'S' | 'u') => ShortOptionValue::OnlyTheRest,
        // `am -C<n>`, `-p<n>` and `-S[<keyid>]` glue theirs on.
        ("am", 'C' | 'p' | 'S') => ShortOptionValue::OnlyTheRest,
        _ => ShortOptionValue::None,
    }
}

/// One simple command read the way the shell hands it to git: a flag the shell
/// decodes (`$'--no-verify'`) or expands (`--no-verif{y,}`) is the flag it
/// spells, and `-n` counts after `commit` or `am`.
fn segment_bypasses_git_hooks(segment: &str) -> bool {
    // A keyword, a subshell parenthesis or a function header in front of the
    // command is not part of its name: `(git commit -n)`, `f() { git commit -n; }`.
    let behind = super::command_after_syntax(segment);
    simple_command_bypasses_git_hooks(segment)
        || (behind != segment && simple_command_bypasses_git_hooks(behind))
}

fn simple_command_bypasses_git_hooks(segment: &str) -> bool {
    let Ok(command) = super::program::read_simple_command(segment) else {
        return false;
    };
    let args: Vec<String> = command
        .command_words()
        .iter()
        .flat_map(|word| {
            if word.is_dynamic() && word.text.contains('{') {
                super::program::expand_braces(&word.text)
            } else {
                vec![word.text.clone()]
            }
        })
        .collect();
    if args.iter().any(|arg| word_bypasses_git_hooks(arg)) {
        return true;
    }
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let Some(git) = args
        .iter()
        .position(|arg| super::approval::strip_path(arg) == "git")
    else {
        return false;
    };
    let mut at = git + 1;
    while let Some(next) = skip_git_global_option(&args, at) {
        at = next;
    }
    if !args
        .get(at)
        .is_some_and(|subcommand| GIT_HOOK_SKIPPING_SUBCOMMANDS.contains(subcommand))
    {
        return false;
    }
    let subcommand = args[at];
    let mut rest = args.iter().skip(at + 1);
    while let Some(arg) = rest.next() {
        if *arg == "--" {
            break;
        }
        let Some(cluster) = arg.strip_prefix('-').filter(|c| !c.starts_with('-')) else {
            continue;
        };
        for (position, letter) in cluster.char_indices() {
            if letter == 'n' {
                return true;
            }
            match short_option_value(subcommand, letter) {
                ShortOptionValue::None => {}
                value => {
                    // The value is the rest of the cluster, or the next word.
                    let ends_cluster = position + letter.len_utf8() == cluster.len();
                    if ends_cluster && matches!(value, ShortOptionValue::RestOrNextWord) {
                        rest.next();
                    }
                    break;
                }
            }
        }
    }
    false
}

/// Where the global option at `at` ends, so the word after it can be the
/// subcommand; `None` when `args[at]` is not one. A value-taking option reads
/// the next word whatever it is. A value glued to a short option (`-C/repo`)
/// is "unknown option" to git, so no such command runs; it is read as the
/// valid spelling because that can only rate the line the same or stricter.
/// What would make it more is a word the shell can drop or split, which the
/// caller rates Dangerous before it relies on where the subcommand is.
pub(super) fn skip_git_global_option(args: &[&str], at: usize) -> Option<usize> {
    let arg = *args.get(at)?;
    if GIT_GLOBAL_OPTIONS_WITH_VALUE.contains(&arg) {
        return Some(at + 2);
    }
    if GIT_GLOBAL_OPTIONS_WITHOUT_VALUE.contains(&arg) {
        return Some(at + 1);
    }
    GIT_GLOBAL_OPTIONS_WITH_VALUE
        .iter()
        .any(|option| {
            if option.starts_with("--") {
                arg.strip_prefix(option)
                    .is_some_and(|rest| rest.starts_with('='))
            } else {
                arg.starts_with(option) && arg.len() > option.len()
            }
        })
        .then_some(at + 1)
}

/// True when the environment variable, set for `git`, makes git run a program
/// or read configuration that can name one (`GIT_SSH_COMMAND=./x git fetch`,
/// `GIT_CONFIG_COUNT=1 ...`): the same reach as `git -c key=value`.
///
/// The variables that name a program are harmless when the program is one that
/// cannot do anything (`GIT_PAGER=cat`, `GIT_EDITOR=true`): the value is rated
/// as a command, and only a Safe one passes. A value the shell decides at run
/// time is not known to be one. `GIT_DIR` and `GIT_WORK_TREE` point git at
/// another repository, whose configuration can name a program too, unless they
/// name the workspace's own (`.git`, `.`).
pub(super) fn git_variable_runs_a_program(name: &str, value: &str, dynamic: bool) -> bool {
    match name {
        "GIT_CONFIG_NOSYSTEM" => false,
        // Another repository's configuration can name a program (`diff.external`,
        // `core.fsmonitor`), so only the workspace's own repository is harmless.
        "GIT_DIR" | "GIT_COMMON_DIR" => dynamic || !matches!(value, ".git" | "./.git"),
        "GIT_WORK_TREE" => dynamic || !matches!(value, "." | "./"),
        // A configuration file named here is read as configuration; nothing
        // is read from the null device.
        "GIT_CONFIG_GLOBAL" | "GIT_CONFIG_SYSTEM" => value != "/dev/null" || dynamic,
        _ if name.starts_with("GIT_CONFIG") => true,
        "GIT_EXEC_PATH" | "GIT_TEMPLATE_DIR" => true,
        "GIT_SSH"
        | "GIT_SSH_COMMAND"
        | "GIT_PAGER"
        | "GIT_EDITOR"
        | "GIT_SEQUENCE_EDITOR"
        | "GIT_ASKPASS"
        | "GIT_PROXY_COMMAND"
        | "GIT_EXTERNAL_DIFF"
        | "SSH_ASKPASS"
        | "PAGER"
        | "EDITOR"
        | "VISUAL" => dynamic || !value_names_a_harmless_program(value),
        _ => false,
    }
}

/// A value that names a program does nothing when it is empty (which turns the
/// pager or editor off), a no-op (`true`, `:`), or a command rated Safe.
fn value_names_a_harmless_program(value: &str) -> bool {
    let value = value.trim();
    value.is_empty()
        || matches!(value, "true" | ":")
        || super::classify_command(value) == super::CommandSafety::Safe
}

/// What a person is being asked to allow when a command bypasses the hooks.
pub fn git_hook_bypass_reason() -> &'static str {
    "This runs git with the repository's hooks turned off, so the checks it runs on every commit, \
     push or rewrite are skipped."
}

/// `mv` targeting these is dangerous.
pub(super) const SYSTEM_PATHS: &[&str] = &[
    "/bin",
    "/sbin",
    "/usr",
    "/etc",
    "/var",
    "/System",
    "/Library",
    "/boot",
    "/dev",
    "/proc",
    "/sys",
    "/opt",
    "/lib",
    "/lib64",
    "/private/etc",
    "/private/var",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hook_bypass_is_recognised_by_flag_and_by_config() {
        assert!(bypasses_git_hooks("git commit --no-verify -m wip"));
        assert!(bypasses_git_hooks("git push --no-verify origin main"));
        assert!(bypasses_git_hooks("git rebase --no-verify main"));
        assert!(bypasses_git_hooks("git commit --amend --no-post-rewrite"));
        assert!(bypasses_git_hooks(
            "git -c core.hooksPath=/dev/null commit -m wip"
        ));
        assert!(bypasses_git_hooks(
            "git --config=core.hookspath= commit -m wip"
        ));
    }

    #[test]
    fn an_ordinary_git_command_does_not_read_as_a_hook_bypass() {
        assert!(!bypasses_git_hooks("git commit -m 'no verify needed'"));
        assert!(!bypasses_git_hooks("git status --short"));
        assert!(!bypasses_git_hooks("git -c core.pager=cat log"));
    }

    /// CLI-HOOK-BYPASS-QUOTED-FLAG-01: the flag is read after the shell removes
    /// its quotes, so quoting or escaping it does not hide the bypass.
    #[test]
    fn a_quoted_or_escaped_hook_bypass_is_still_a_hook_bypass() {
        for command in [
            "git commit '--no-verify' -m wip",
            "git commit \"--no-verify\" -m wip",
            "git push --no\\-verify origin main",
            "git push --no-\"verify\" origin main",
            "git commit --amend '--no-post-rewrite'",
            "git -c 'core.hooksPath=/dev/null' commit -m wip",
            "git -c \"core.hookspath=\" commit -m wip",
            "git '--config=core.hooksPath=/dev/null' commit -m wip",
            "git -ccore.hooksPath=/dev/null commit -m wip",
            "git --config-env=core.hooksPath=EMPTY commit -m wip",
            "git status && git commit '--no-verify'",
        ] {
            assert!(bypasses_git_hooks(command), "{command}");
            assert_eq!(
                crate::safety::classify_command(command),
                crate::safety::CommandSafety::Dangerous,
                "{command}"
            );
        }
        assert!(!bypasses_git_hooks("git commit -m 'no-verify is a flag'"));
        assert!(!bypasses_git_hooks("git commit '-m' wip"));
    }

    /// CLI-HOOK-BYPASS-SPELLINGS-01: git turns the hooks off for `commit -n`,
    /// for any unambiguous prefix of a long bypass flag, and for a flag the
    /// shell decodes or expands into one.
    #[test]
    fn short_abbreviated_and_shell_composed_hook_bypasses_are_recognised() {
        for command in [
            "git commit -n -m x",
            "git commit -nm x",
            "git commit -anm x",
            "git commit -m x -n",
            "git -C repo commit -n -m x",
            "git --no-pager commit -n",
            "git commit --no-verif -m x",
            "git commit --no-v -m x",
            "git commit --no-post-rew",
            "git commit $'--no-verify' -m x",
            "git commit $\"--no-verify\" -m x",
            "git commit -$'n' -m x",
            "git commit {--no-verify,} -m x",
            "git commit --no-verif{y,y} -m x",
            "git status && git commit -n -m x",
            "FOO=1 git commit -n -m x",
            "env FOO=1 git commit -n -m x",
            "git am -n patch.mbox",
        ] {
            assert!(bypasses_git_hooks(command), "{command}");
            assert_eq!(
                crate::safety::classify_command(command),
                crate::safety::CommandSafety::Dangerous,
                "{command}"
            );
        }
        // `-n` is another option elsewhere, and a value is never an option.
        for command in [
            "git log -n 5",
            "git push -n origin main",
            "git push --dry-run -n",
            "git commit -m 'fix -n'",
            "git commit -mn",
            "git commit -m n -a",
            "git commit -am 'x -n'",
            "git commit --amend -m x",
            "git merge -n topic",
            "git revert -n HEAD",
            "git commit --no-edit -m x",
            "git commit --no-gpg-sign -m x",
            "git log --grep commit -n 5",
        ] {
            assert!(!bypasses_git_hooks(command), "{command}");
        }
    }

    /// `-S` and `-u` glue their value on and `-p` has none, so a `-n` after
    /// them is the hook bypass and not the value of the option before it.
    #[test]
    fn a_short_option_with_no_separate_value_does_not_hide_a_following_n() {
        for command in [
            "git commit --allow-empty -u -n -m x",
            "git commit --allow-empty -p -n -m x",
            "git commit --allow-empty -pn -m x",
            "git commit --allow-empty -S -n -m x",
            "git commit --allow-empty -uno -n -m x",
            "git commit -Skeyid -n -m x",
            "git commit -a -S -n",
            "git am -p1 -n patch.mbox",
            "git am -m -n patch.mbox",
            "git am -c -n patch.mbox",
            "git am -S -n patch.mbox",
        ] {
            assert!(bypasses_git_hooks(command), "{command}");
            assert_eq!(
                crate::safety::classify_command(command),
                crate::safety::CommandSafety::Dangerous,
                "{command}"
            );
        }
        // An option that takes its value as the next word still does, and
        // `-n` inside that value is not an option.
        for command in [
            "git commit -m -n",
            "git commit -F -n",
            "git commit -C HEAD -m x",
            "git commit -t -n",
            "git commit -c HEAD~1 -m x",
            "git commit -Skeyid -m x",
            "git commit -u -m x",
            "git am -C2 patch.mbox",
        ] {
            assert!(!bypasses_git_hooks(command), "{command}");
        }
    }

    #[test]
    fn the_bypass_reason_names_what_is_skipped() {
        assert!(git_hook_bypass_reason().contains("hooks turned off"));
    }
}
