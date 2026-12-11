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

/// True when the command turns the repository's hooks off, by flag or by
/// config override. The words are read after quote removal, as git gets them.
pub fn bypasses_git_hooks(command: &str) -> bool {
    let words = shlex::split(command).unwrap_or_else(|| {
        command
            .split_whitespace()
            .map(|word| word.replace(['\'', '"', '\\'], ""))
            .collect()
    });
    git_hooks_bypassed(&words)
}

/// [`bypasses_git_hooks`] over words that are already unquoted.
pub(super) fn git_hooks_bypassed(words: &[String]) -> bool {
    let by_flag_or_config = words.iter().any(|word| {
        GIT_HOOK_BYPASS_FLAGS
            .iter()
            .any(|flag| matches_option(word, flag))
            || word
                .to_ascii_lowercase()
                .contains(GIT_HOOKS_PATH_CONFIG_KEY)
    });
    by_flag_or_config
        || words.iter().enumerate().any(|(at, word)| {
            let after_git = &words[at + 1..];
            strip_path(word) == "git"
                && git_subcommand_at(after_git).is_some_and(|(subcommand, _)| {
                    GIT_SUBCOMMANDS_WITH_SHORT_NO_VERIFY.contains(&after_git[subcommand].as_str())
                        && has_option(&after_git[subcommand + 1..], &["-n"])
                })
        })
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
    ("git", ArgumentEffects::Check(git_runs_code)),
    (
        "rsync",
        ArgumentEffects::Options(&["-e", "--rsh", "--rsync-path"]),
    ),
    ("zip", ArgumentEffects::Options(&["-TT", "--unzip-command"])),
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
    if has_option(args, &["-i", "-f", "--in-place", "--file"]) {
        return true;
    }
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
    "/bin", "/sbin", "/usr", "/etc", "/var", "/System", "/Library", "/boot", "/dev", "/proc",
    "/sys", "/opt",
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
