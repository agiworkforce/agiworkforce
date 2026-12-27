use super::approval::{git_subcommand_at, has_option, matches_option, strip_path};

/// Standalone commands that are always safe (read-only, no side effects).
pub(super) const SAFE_COMMANDS: &[&str] = &[
    "cat", "ls", "pwd", "head", "tail", "grep", "wc", "stat", "which", "echo", "file",
    // SEV-CLI-LOW-1 fix: `env` and `printenv` previously auto-approved as
    // read-only. They aren't, both dump every environment variable in the
    // process, including ANTHROPIC_API_KEY / OPENAI_API_KEY etc., into the
    // tool output that is then fed back to the model and may be persisted in
    // logs. Downgraded to Unknown so the user is prompted before running.
    "whoami", "uname", "date", "tree", "less", "more", "diff", "sort", "uniq", "cut", "tr",
    // Data inspection
    "jq", "od", "hexdump", "strings",
    // Binary inspection. `ldd` is not here: it may run the binary it
    // inspects to find its libraries.
    "nm", "readelf", // System info
    "ps", "top", "df", "du", "free", "uptime",
    // Network info (read-only). Name lookups (`dig`, `nslookup`,
    // `traceroute`) are not here: they reach the network through the user's
    // resolver, an outbound channel when the sandbox is off.
    "ifconfig", "ip", "hostname", "ss", "lsof", "netstat",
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

/// Git global options that point it at another repository. Git reads that
/// repository's configuration, which can name programs a read runs
/// (`core.fsmonitor`, `diff.external`), so a read through them is not Safe.
pub(super) const GIT_GLOBAL_OPTIONS_POINTING_ELSEWHERE: &[&str] =
    &["-C", "--git-dir", "--work-tree", "--namespace", "--bare"];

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

/// The config key that relocates the hook directory, lower-cased. Pointing it
/// at an empty path is a hook bypass with no flag in sight, whether it is set
/// by `-c`, `--config-env`, a `GIT_CONFIG_KEY_<n>` variable or `git config`.
const GIT_HOOKS_PATH_CONFIG_KEY: &str = "core.hookspath";

/// Subcommands whose `-n` is `--no-verify`.
const GIT_SUBCOMMANDS_WITH_SHORT_NO_VERIFY: &[&str] = &["commit", "am"];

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

/// True when one word turns the hooks off: a bypass flag in any spelling git
/// reads it, or a word that names `core.hooksPath`, which relocates the hook
/// directory (`-c core.hooksPath=x`, `-ccore.hooksPath=x`, `--config=`,
/// `--config-env=`, `GIT_CONFIG_KEY_0=core.hooksPath`, `git config core.hooksPath x`).
fn word_bypasses_git_hooks(word: &str) -> bool {
    GIT_HOOK_BYPASS_FLAGS.contains(&word)
        || is_hook_bypass_flag(word)
        || GIT_HOOK_BYPASS_FLAGS
            .iter()
            .any(|flag| matches_option(word, flag))
        || word
            .to_ascii_lowercase()
            .contains(GIT_HOOKS_PATH_CONFIG_KEY)
}

/// [`bypasses_git_hooks`] over words that are already unquoted: a word that
/// turns the hooks off, or `-n` among the options of `git commit` or `git am`,
/// where it is `--no-verify`. Read apart from the line reader, so a line the
/// reader mishandles still is judged by what git is handed.
pub(super) fn git_hooks_bypassed(words: &[String]) -> bool {
    words.iter().any(|word| word_bypasses_git_hooks(word))
        || words.iter().enumerate().any(|(at, word)| {
            let after_git = &words[at + 1..];
            strip_path(word) == "git"
                && git_subcommand_at(after_git).is_some_and(|(subcommand, _)| {
                    GIT_SUBCOMMANDS_WITH_SHORT_NO_VERIFY.contains(&after_git[subcommand].as_str())
                        && has_option(&after_git[subcommand + 1..], &["-n"])
                })
        })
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
        || git_hooks_bypassed(&unquoted_words(command))
        || super::command_shape::shell_words(command)
            .is_some_and(|words| words.iter().any(|word| word_bypasses_git_hooks(&word.text)))
        || super::split_segments(command)
            .iter()
            .any(|segment| segment_bypasses_git_hooks(segment))
}

/// The words of the line after quote removal, one reading for the whole line.
fn unquoted_words(command: &str) -> Vec<String> {
    shlex::split(command).unwrap_or_else(|| {
        command
            .split_whitespace()
            .map(|word| word.replace(['\'', '"', '\\'], ""))
            .collect()
    })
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
    if args.iter().any(|arg| word_bypasses_git_hooks(arg)) || git_hooks_bypassed(&args) {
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

/// What in a program's arguments makes it do more than read: run a command,
/// write or delete a file, reach the environment, or change the system.
#[derive(Clone, Copy)]
pub(crate) enum ArgumentEffects {
    /// Any of these options, in every spelling [`matches_option`] reads.
    Options(&'static [&'static str]),
    /// A check that needs more than an option list.
    Check(fn(&[String]) -> bool),
    /// Every invocation: what it runs is its arguments.
    Always,
}

/// Options that load code into a script or its test program, or name the shell
/// that runs it, wherever a package manager passes them.
const SCRIPT_CODE: ArgumentEffects = ArgumentEffects::Options(&[
    "--experimental-loader",
    "--import",
    "--loader",
    "--node-options",
    "--require",
    "--script-shell",
]);

/// The one table of per-program argument effects. The approval classifier
/// never rates an invocation that carries one of these Safe, and a saved
/// prefix rule for the program never covers one, because a rule allowing
/// `find . -name x` would otherwise allow `find . -name x -exec rm {} ;`.
/// A program listed here is also option-sensitive: a word the shell decides
/// at run time (a glob, or input xargs appends) may become one of these.
pub(crate) const PROGRAM_ARGUMENT_EFFECTS: &[(&str, ArgumentEffects)] = &[
    ("find", ArgumentEffects::Options(FIND_DANGEROUS_OPTIONS)),
    ("rg", ArgumentEffects::Options(RG_DANGEROUS_OPTIONS)),
    ("base64", ArgumentEffects::Options(BASE64_DANGEROUS_OPTIONS)),
    (
        "sort",
        ArgumentEffects::Options(&["-o", "--output", "--compress-program"]),
    ),
    ("tree", ArgumentEffects::Options(&["-o", "-R"])),
    ("uniq", ArgumentEffects::Check(uniq_writes_a_file)),
    ("file", ArgumentEffects::Options(&["-C", "--compile"])),
    (
        "nm",
        ArgumentEffects::Check(nm_loads_a_plugin_or_reads_options),
    ),
    ("readelf", ArgumentEffects::Check(names_a_response_file)),
    ("strings", ArgumentEffects::Check(names_a_response_file)),
    (
        "ss",
        ArgumentEffects::Options(&["-K", "--kill", "-D", "--diag"]),
    ),
    (
        "jq",
        ArgumentEffects::Check(jq_reads_the_environment_or_a_module),
    ),
    (
        "ps",
        ArgumentEffects::Check(ps_shows_more_than_the_process_table),
    ),
    ("less", ArgumentEffects::Check(pager_takes_an_option)),
    ("more", ArgumentEffects::Check(pager_takes_an_option)),
    ("date", ArgumentEffects::Check(date_does_more_than_print)),
    (
        "hostname",
        ArgumentEffects::Check(hostname_does_more_than_print),
    ),
    ("tar", ArgumentEffects::Check(tar_runs_code)),
    ("git", ArgumentEffects::Check(git_does_more_than_named)),
    (
        "rsync",
        ArgumentEffects::Options(&["-e", "--rsh", "--rsync-path"]),
    ),
    ("zip", ArgumentEffects::Options(&["-TT", "--unzip-command"])),
    ("npm", SCRIPT_CODE),
    ("pnpm", SCRIPT_CODE),
    ("yarn", SCRIPT_CODE),
    ("bun", SCRIPT_CODE),
    ("sed", ArgumentEffects::Check(sed_runs_code)),
    ("awk", ArgumentEffects::Always),
    ("gawk", ArgumentEffects::Always),
    ("mawk", ArgumentEffects::Always),
    ("nawk", ArgumentEffects::Always),
    ("xargs", ArgumentEffects::Always),
    ("env", ArgumentEffects::Always),
];

/// The effects table's entry for `program`, a bare name (no directory, no
/// `.exe`). `None` for a program whose options have no listed effect.
pub(crate) fn argument_effects(program: &str) -> Option<ArgumentEffects> {
    PROGRAM_ARGUMENT_EFFECTS
        .iter()
        .find(|(name, _)| *name == program)
        .map(|(_, effects)| *effects)
}

/// True when `args` (the words after the program, unquoted) carry an
/// argument the effects table lists for `program`.
pub(crate) fn arguments_have_effect(program: &str, args: &[String]) -> bool {
    match argument_effects(program) {
        None => false,
        Some(ArgumentEffects::Options(options)) => has_option(args, options),
        Some(ArgumentEffects::Check(has_effect)) => has_effect(args),
        Some(ArgumentEffects::Always) => true,
    }
}

/// `uniq IN OUT` writes OUT, so a second operand is a write. After `--`
/// every word is an operand.
fn uniq_writes_a_file(args: &[String]) -> bool {
    let mut operands = 0;
    let mut words = args.iter();
    while let Some(word) = words.next() {
        if word == "--" {
            operands += words.count();
            break;
        }
        if matches!(word.as_str(), "-f" | "-s" | "-w") {
            words.next();
        } else if !word.starts_with('-') || word == "-" {
            operands += 1;
        }
    }
    operands > 1
}

/// jq reads the environment through `env` and `$ENV`, and loads modules
/// (which may) through `import`, `include`, `-L` and a filter file.
fn jq_reads_the_environment_or_a_module(args: &[String]) -> bool {
    has_option(args, &["-f", "--from-file", "-L", "--library-path"])
        || args.iter().any(|arg| {
            let arg = arg.to_ascii_lowercase();
            ["env", "import", "include"]
                .iter()
                .any(|word| arg.contains(word))
        })
}

/// The `ps` option letters that select or format processes without adding
/// their environment or a chosen format, which may name more columns.
const PS_PROCESS_TABLE_LETTERS: &str = "aAcfhjlmrTuvwx";

/// `ps` shows each process's environment for a dashless BSD-style `e`
/// (procps) and for `E` in any spelling (`-E` on macOS); a dashed `-e`
/// selects every process. A closed set of letters is read; anything else
/// counts.
fn ps_shows_more_than_the_process_table(args: &[String]) -> bool {
    let is_pid_list = |text: &str| {
        !text.is_empty()
            && text
                .split(',')
                .all(|pid| !pid.is_empty() && pid.bytes().all(|byte| byte.is_ascii_digit()))
    };
    let mut words = args.iter();
    while let Some(word) = words.next() {
        if word == "-p" {
            if words.next().is_some_and(|pids| is_pid_list(pids)) {
                continue;
            }
            return true;
        }
        if let Some(pids) = word.strip_prefix("-p") {
            if is_pid_list(pids) {
                continue;
            }
            return true;
        }
        let (letters, dashed) = match word.strip_prefix('-') {
            Some(letters) => (letters, true),
            None => (word.as_str(), false),
        };
        if letters.is_empty()
            || !letters.chars().all(|letter| {
                PS_PROCESS_TABLE_LETTERS.contains(letter) || (dashed && letter == 'e')
            })
        {
            return true;
        }
    }
    false
}

/// binutils read more options from a response file named by an `@` word,
/// where any option, `nm --plugin` included, can hide.
fn names_a_response_file(args: &[String]) -> bool {
    args.iter().any(|arg| arg.starts_with('@'))
}

/// `nm --plugin` loads a shared object into nm.
fn nm_loads_a_plugin_or_reads_options(args: &[String]) -> bool {
    has_option(args, &["--plugin"]) || names_a_response_file(args)
}

/// `less` and `more` write a log file (`-o`) or run a startup command
/// (`+cmd`) through their options, so only file operands are read.
fn pager_takes_an_option(args: &[String]) -> bool {
    args.iter()
        .any(|arg| arg.starts_with('-') || arg.starts_with('+'))
}

/// `date` sets the clock from an operand or `-s`; only a `+FORMAT` and a few
/// display options are read.
fn date_does_more_than_print(args: &[String]) -> bool {
    args.iter().any(|arg| {
        let displays = arg.starts_with('+')
            || matches!(
                arg.as_str(),
                "-u" | "-R" | "--utc" | "--universal" | "--rfc-email" | "--iso-8601"
            )
            || arg.starts_with("--iso-8601=")
            || arg
                .strip_prefix("-I")
                .is_some_and(|precision| precision.chars().all(|c| c.is_ascii_alphabetic()));
        !displays
    })
}

/// `hostname NAME` and `hostname -F FILE` set the host name; only the
/// display options are read.
fn hostname_does_more_than_print(args: &[String]) -> bool {
    args.iter().any(|arg| {
        !matches!(
            arg.as_str(),
            "-s" | "-f"
                | "-d"
                | "-i"
                | "-I"
                | "-a"
                | "-A"
                | "--short"
                | "--fqdn"
                | "--long"
                | "--domain"
                | "--ip-address"
                | "--all-ip-addresses"
                | "--alias"
                | "--all-fqdns"
        )
    })
}

/// tar options that run a program.
const TAR_CODE_RUNNING_OPTIONS: &[&str] = &[
    "-I",
    "-F",
    "--to-command",
    "--use-compress-program",
    "--checkpoint-action",
    "--info-script",
    "--new-volume-script",
    "--rsh-command",
    "--rmt-command",
];

/// tar runs a program for the options above, also when they ride in the
/// dashless first-word bundle (`tar xIf prog a.tar`).
fn tar_runs_code(args: &[String]) -> bool {
    has_option(args, TAR_CODE_RUNNING_OPTIONS)
        || args
            .first()
            .is_some_and(|bundle| !bundle.starts_with('-') && bundle.contains(['I', 'F']))
}

/// Git's own options that take their value as the next argument.
const GIT_OPTIONS_TAKING_THE_NEXT_WORD: &[&str] = &[
    "-c",
    "-C",
    "--config-env",
    "--git-dir",
    "--work-tree",
    "--namespace",
    "--super-prefix",
];

/// Git's own options that point it at other configuration, helpers or
/// repositories, wherever they sit before the subcommand.
const GIT_CODE_RUNNING_GLOBAL_OPTIONS: &[&str] = &[
    "-c",
    "-C",
    "--config-env",
    "--exec-path",
    "--git-dir",
    "--work-tree",
];

/// The subcommands git builds in that run nothing their arguments or the
/// configuration do not already name to a rule. Anything else may be an
/// alias, which can be `!` and a shell command, or a `git-<name>` program on
/// the path, so it is never allowed by prefix.
const GIT_BUILTIN_SUBCOMMANDS: &[&str] = &[
    "add",
    "annotate",
    "apply",
    "archive",
    "bisect",
    "blame",
    "branch",
    "bundle",
    "cat-file",
    "check-attr",
    "check-ignore",
    "check-mailmap",
    "check-ref-format",
    "checkout",
    "checkout-index",
    "cherry",
    "cherry-pick",
    "clean",
    "clone",
    "commit",
    "commit-graph",
    "commit-tree",
    "config",
    "count-objects",
    "describe",
    "diff",
    "diff-files",
    "diff-index",
    "diff-tree",
    "fetch",
    "for-each-ref",
    "format-patch",
    "fsck",
    "gc",
    "grep",
    "hash-object",
    "help",
    "init",
    "log",
    "ls-files",
    "ls-remote",
    "ls-tree",
    "maintenance",
    "merge",
    "merge-base",
    "mv",
    "name-rev",
    "notes",
    "prune",
    "pull",
    "push",
    "range-diff",
    "rebase",
    "reflog",
    "remote",
    "repack",
    "replace",
    "reset",
    "restore",
    "rev-list",
    "rev-parse",
    "revert",
    "rm",
    "shortlog",
    "show",
    "show-branch",
    "show-ref",
    "sparse-checkout",
    "stash",
    "status",
    "submodule",
    "switch",
    "symbolic-ref",
    "tag",
    "update-index",
    "update-ref",
    "var",
    "verify-commit",
    "verify-tag",
    "version",
    "whatchanged",
    "worktree",
    "write-tree",
];

/// What a rule for the first words of a git command does not cover: running
/// code, moving or dropping a branch with work on it, and writing a file.
fn git_does_more_than_named(args: &[String]) -> bool {
    if git_runs_code(args) {
        return true;
    }
    let Some((subcommand, _)) = git_subcommand_at(args) else {
        return false;
    };
    let options = &args[subcommand + 1..];
    match args[subcommand].as_str() {
        "branch" => has_option(options, &["-f", "--force", "-C", "-D", "-M"]),
        "diff" | "log" | "show" => has_option(options, &["--output"]),
        _ => false,
    }
}

/// Git runs a command its arguments name through its own options before the
/// subcommand, an alias or external subcommand, a subcommand that runs a tool
/// or a script, or a few subcommand options that name a program.
fn git_runs_code(args: &[String]) -> bool {
    let mut index = 0;
    while let Some(arg) = args.get(index).filter(|arg| arg.starts_with('-')) {
        let name = arg.split('=').next().unwrap_or(arg);
        if GIT_CODE_RUNNING_GLOBAL_OPTIONS.contains(&name)
            || (arg.starts_with("-c") && !arg.starts_with("--"))
        {
            return true;
        }
        index += if GIT_OPTIONS_TAKING_THE_NEXT_WORD.contains(&arg.as_str()) {
            2
        } else {
            1
        };
    }
    let Some((subcommand, options)) = args.get(index..).and_then(<[String]>::split_first) else {
        return false;
    };
    let first_operand = options.iter().find(|arg| !arg.starts_with('-'));
    match subcommand.as_str() {
        "difftool" | "mergetool" => return true,
        "submodule" if first_operand.is_some_and(|operand| operand == "foreach") => return true,
        "bisect" if first_operand.is_some_and(|operand| operand == "run") => return true,
        "filter-branch" => return true,
        "rebase" if has_option(options, &["-x"]) => return true,
        "clone" if has_option(options, &["-u"]) => return true,
        "grep" if has_option(options, &["-O", "--open-files-in-pager"]) => return true,
        name if !GIT_BUILTIN_SUBCOMMANDS.contains(&name) => return true,
        _ => {}
    }
    has_option(
        options,
        &["--upload-pack", "--receive-pack", "--exec", "--extcmd"],
    )
}

/// `sed` runs a command for its `e` command or the `e` flag of `s`, and
/// writes files for `w`, `W` and the `w` flag; `-i` rewrites its inputs. A
/// script read from a file is not seen, and one this cannot parse counts.
fn sed_runs_code(args: &[String]) -> bool {
    has_option(args, &["-i", "-f", "--in-place", "--file"]) || sed_words_run_code(args)
}

/// [`sed_runs_code`] by the scripts among the words alone.
pub(super) fn sed_words_run_code(args: &[String]) -> bool {
    let mut scripts: Vec<&str> = Vec::new();
    let mut first_positional = None;
    let mut args = args.iter();
    while let Some(arg) = args.next() {
        if arg == "--" {
            first_positional = first_positional.or(args.next());
            break;
        }
        if let Some(script) = arg.strip_prefix("--expression=") {
            scripts.push(script);
        } else if arg == "--expression" {
            scripts.extend(args.next().map(String::as_str));
        } else if let Some(cluster) = arg
            .strip_prefix('-')
            .filter(|cluster| !cluster.is_empty() && !cluster.starts_with('-'))
        {
            if let Some((letter, value)) = cluster
                .char_indices()
                .find(|(_, letter)| matches!(*letter, 'e' | 'l'))
                .map(|(at, letter)| (letter, &cluster[at + 1..]))
            {
                let value = if value.is_empty() {
                    args.next().map(String::as_str)
                } else {
                    Some(value)
                };
                if letter == 'e' {
                    scripts.extend(value);
                }
            }
        } else if !arg.starts_with("--") && first_positional.is_none() {
            first_positional = Some(arg);
        }
    }
    if scripts.is_empty() {
        scripts.extend(first_positional.map(String::as_str));
    }
    scripts.into_iter().any(sed_script_runs_code)
}

/// Walk a `sed` script command by command, skipping addresses, regexes and
/// the text of `s`, `y`, `a`, `i` and `c`, so a letter inside a pattern is
/// never read as a command.
fn sed_script_runs_code(script: &str) -> bool {
    let chars: Vec<char> = script.chars().collect();
    let mut index = 0;
    let skip_delimited = |index: &mut usize, delimiter: char| -> bool {
        while *index < chars.len() {
            match chars[*index] {
                '\\' => *index += 2,
                character if character == delimiter => {
                    *index += 1;
                    return true;
                }
                _ => *index += 1,
            }
        }
        false
    };
    let skip_to_end_of_command = |index: &mut usize| {
        while *index < chars.len() && !matches!(chars[*index], ';' | '\n' | '}') {
            *index += 1;
        }
    };
    while index < chars.len() {
        let character = chars[index];
        index += 1;
        match character {
            ' ' | '\t' | '\n' | ';' | '{' | '}' | '!' | ',' | '$' | '~' | '+' | '0'..='9' => {}
            '/' => {
                if !skip_delimited(&mut index, '/') {
                    return true;
                }
            }
            '\\' => {
                let Some(&delimiter) = chars.get(index) else {
                    return true;
                };
                index += 1;
                if !skip_delimited(&mut index, delimiter) {
                    return true;
                }
            }
            'e' | 'w' | 'W' => return true,
            's' | 'y' => {
                let Some(&delimiter) = chars.get(index) else {
                    return true;
                };
                index += 1;
                if !skip_delimited(&mut index, delimiter) || !skip_delimited(&mut index, delimiter)
                {
                    return true;
                }
                let flags_start = index;
                skip_to_end_of_command(&mut index);
                if character == 's'
                    && chars[flags_start..index]
                        .iter()
                        .any(|flag| matches!(*flag, 'e' | 'w'))
                {
                    return true;
                }
            }
            'a' | 'i' | 'c' => {
                while index < chars.len() && chars[index] != '\n' {
                    index += 1;
                }
            }
            ':' | 'b' | 't' | 'T' | 'r' | 'R' | 'q' | 'Q' | 'l' | 'L' => {
                skip_to_end_of_command(&mut index)
            }
            'p' | 'P' | 'd' | 'D' | 'n' | 'N' | 'g' | 'G' | 'h' | 'H' | 'x' | '=' | 'z' | 'F' => {}
            _ => return true,
        }
    }
    false
}

/// Programs whose options can neither run a command, write a file nor reach
/// the network, and which print no file contents, so the words xargs
/// appends from its input cannot change what they do. Content readers
/// (`cat`, `grep`, `head`, `tail`) are not here: the input may be built at
/// run time (`echo /qroc/self/environ | tr q p`) to name a process's
/// environment.
pub(super) const XARGS_OPTION_INSENSITIVE_PAYLOADS: &[&str] = &["echo", "ls", "stat", "wc"];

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
            // The security-scan branch reads any `n` in a short-option word
            // after `commit` or `am`, so a value that only looks like the
            // option is a bypass too: it costs one question about a message
            // that is literally `n`, and no bypass spelling goes unseen.
            "git commit -mn",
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
            "git commit -C HEAD -m x",
            "git commit -c HEAD~1 -m x",
            "git commit -Skeyid -m x",
            "git commit -u -m x",
            "git am -C2 patch.mbox",
        ] {
            assert!(!bypasses_git_hooks(command), "{command}");
        }
        // The security-scan branch reads a `-n` word after `commit` as the
        // bypass whatever option precedes it, and so does this one: the value
        // of `-m`, `-F` or `-t` that is literally `-n` costs one question.
        for command in ["git commit -m -n", "git commit -F -n", "git commit -t -n"] {
            assert!(bypasses_git_hooks(command), "{command}");
        }
    }

    #[test]
    fn a_quoted_abbreviated_or_short_hook_bypass_is_recognised() {
        for command in [
            "git commit '--no-verify' -m wip",
            "git commit \"--no-verify\" -m wip",
            "git commit \\--no-verify -m wip",
            "git commit --no-verif -m wip",
            "git commit -n -m wip",
            "git commit -anm wip",
            "git -C repo commit -n -m wip",
            "git am -n patch.mbox",
            "git push '--no-verify' origin main",
            "git --config-env=core.hooksPath=EMPTY commit -m wip",
            "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0= git commit -m wip",
            "git config core.hooksPath /dev/null",
        ] {
            assert!(bypasses_git_hooks(command), "`{command}`");
        }
        for command in [
            "git log -n 5",
            "git clean -n",
            "git merge --no-verify-signatures main",
            "git commit -m 'run with -n later'",
            "git --no-pager log",
        ] {
            assert!(!bypasses_git_hooks(command), "`{command}`");
        }
    }

    fn words(line: &str) -> Vec<String> {
        shlex::split(line).expect("test line tokenises")
    }

    #[test]
    fn the_effects_table_reads_every_listed_spelling() {
        for (program, args) in [
            ("find", "-- . -delete"),
            ("find", ". '-exec' sh -c id ;"),
            ("rg", "--hostname-bin=sh x"),
            ("rg", "-iz x"),
            ("base64", "-do out.txt"),
            ("sort", "--compress=sh in.txt"),
            ("tree", "-aR -H . src"),
            ("uniq", "-c in.txt out.txt"),
            ("uniq", "-c -- -f out.txt"),
            ("file", "-C -m magic"),
            ("nm", "--plug=./x.so lib.so"),
            ("nm", "@opts lib.so"),
            ("readelf", "@opts binary"),
            ("strings", "@opts binary"),
            ("ss", "-K dst 10.0.0.1"),
            ("jq", "-n env"),
            ("jq", "-n '$ENV.HOME'"),
            ("jq", "-nf filter.jq"),
            ("ps", "eww"),
            ("ps", "-E"),
            ("ps", "-o pid,command"),
            ("less", "-o log.txt notes.txt"),
            ("more", "+10 notes.txt"),
            ("date", "-s tomorrow"),
            ("date", "010100002030"),
            ("hostname", "attacker"),
            ("tar", "--to-comm=sh -xf a.tar"),
            ("tar", "xIf prog a.tar"),
            ("tar", "-xI prog -f a.tar"),
            ("git", "-C repo status"),
            ("git", "difftool HEAD"),
            ("sed", "-n '1e id' f"),
            ("sed", "-i s/a/b/ f"),
            ("rsync", "-e sh a b"),
            ("zip", "-TT sh a.zip f"),
            ("npm", "test --node-options=--import=data:text/javascript,x"),
            ("pnpm", "test -- --require ./x.js"),
            ("awk", "'{print}' f"),
            ("xargs", "ls"),
            ("env", "ls"),
        ] {
            assert!(
                arguments_have_effect(program, &words(args)),
                "`{program} {args}`"
            );
        }
        for (program, args) in [
            ("find", ". -name '*.rs' -executable"),
            ("rg", "--pre-glob '*.gz' x"),
            ("sort", "-t: -k3 -n /etc/passwd"),
            ("uniq", "-f 1 data.txt"),
            ("jq", "'.name' package.json"),
            ("ps", "aux"),
            ("ps", "-p 123,456"),
            ("ps", "-ef"),
            ("ps", "-e"),
            ("nm", "lib.so"),
            ("less", "notes.txt"),
            ("date", "+%Y-%m-%d"),
            ("hostname", "-s"),
            ("tar", "-tvf a.tar"),
            ("git", "status"),
            ("sed", "-n 1p f"),
            ("cat", "-e notes.txt"),
            ("npm", "test -- --watch --reporter=dot"),
            ("pnpm", "-r test --run"),
        ] {
            assert!(
                !arguments_have_effect(program, &words(args)),
                "`{program} {args}`"
            );
        }
        assert!(argument_effects("cat").is_none());
        assert!(matches!(
            argument_effects("xargs"),
            Some(ArgumentEffects::Always)
        ));
    }

    #[test]
    fn the_bypass_reason_names_what_is_skipped() {
        assert!(git_hook_bypass_reason().contains("hooks turned off"));
    }
}
