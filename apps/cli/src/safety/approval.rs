use super::command_shape::shell_words;
use super::dangerous_commands::{
    BASE64_DANGEROUS_OPTIONS, FIND_DANGEROUS_OPTIONS, GIT_BRANCH_READONLY_FLAGS,
    GIT_GLOBAL_OPTIONS_WITHOUT_VALUE, GIT_GLOBAL_OPTIONS_WITH_VALUE, GIT_PUSH_FORCE_FLAGS,
    GIT_PUSH_OPTIONS_WITH_VALUE, GIT_SAFE_SUBCOMMANDS, RG_DANGEROUS_OPTIONS, SYSTEM_PATHS,
};
use super::CommandSafety;

/// Strip leading path from a command name (e.g. `/usr/bin/rm` -> `rm`).
/// Both separators are stripped: a Windows-style `C:\\Windows\\System32\\cmd.exe`
/// must reduce to `cmd.exe` so path-spelled commands cannot dodge name matching.
pub(crate) fn strip_path(word: &str) -> &str {
    word.rsplit(['/', '\\']).next().unwrap_or(word)
}

/// Match an option token against a known option name, including the attached-value
/// spellings (`--output=x`, `-ox`) and the clustered short spellings (`-do`,
/// `-iz`) that a bare equality check lets through.
/// Bare prefix matching is confined to single-character short options, so a longer
/// predicate that merely starts with a dangerous one (`find -executable` vs
/// `-exec`) is not swept up.
fn matches_option(arg: &str, option: &str) -> bool {
    if arg == option {
        return true;
    }
    if let (Some(arg_long), Some(option_long)) = (arg.strip_prefix("--"), option.strip_prefix("--"))
    {
        let name = arg_long.split('=').next().unwrap_or(arg_long);
        if !name.is_empty() && option_long.starts_with(name) {
            return true;
        }
    }
    if let Some(flag) = short_option_flag(option) {
        // A short option can sit anywhere in a cluster, and what follows it is
        // its value: `base64 -do out` writes `out`, `rg -iz` searches archives.
        return arg
            .strip_prefix('-')
            .is_some_and(|cluster| !cluster.starts_with('-') && cluster.contains(flag));
    }
    arg.strip_prefix(option)
        .is_some_and(|rest| rest.starts_with('='))
}

/// The letter of a single-letter option such as `-o`; `None` for `--output`
/// and for the multi-letter single-dash predicates `find` uses.
fn short_option_flag(option: &str) -> Option<char> {
    let mut letters = option.strip_prefix('-')?.chars();
    let flag = letters.next().filter(|letter| *letter != '-')?;
    letters.next().is_none().then_some(flag)
}

fn any_option_matches(arg: &str, options: &[&str]) -> bool {
    options.iter().any(|option| matches_option(arg, option))
}

/// Classify `rm`, force flags make it Dangerous, otherwise Unknown.
/// `-r`/`-R`/`--recursive` alone is Unknown (prompts user), but combined with
/// `-f` (e.g. `-rf`, `-fr`, `-rfv`) it becomes Dangerous.
pub(super) fn classify_rm(command: &str) -> CommandSafety {
    let args: Vec<&str> = command.split_whitespace().collect();
    for arg in &args[1..] {
        if *arg == "-f" || *arg == "--force" || *arg == "-rf" || *arg == "-fr" {
            return CommandSafety::Dangerous;
        }
        // Combined short flags like -rfv, -fv, dangerous only if 'f' is present.
        if arg.starts_with('-') && !arg.starts_with("--") {
            let flag_chars = &arg[1..];
            if flag_chars.contains('f') {
                return CommandSafety::Dangerous;
            }
        }
    }
    // rm without force flags is Unknown, prompts user.
    CommandSafety::Unknown
}

/// Classify `find`, dangerous if any exec/delete options are present.
pub(super) fn classify_find(command: &str) -> CommandSafety {
    classify_dangerous_options(command, FIND_DANGEROUS_OPTIONS)
}

/// Classify `rg`, dangerous if any execution/compressed-search options are present.
pub(super) fn classify_rg(command: &str) -> CommandSafety {
    classify_dangerous_options(command, RG_DANGEROUS_OPTIONS)
}

/// Dangerous when any argument, after the shell removes its quotes and escapes,
/// is one of `options`. A command whose words cannot be read is never Safe, and
/// neither is one with an argument the shell composes at run time that could
/// turn out to be an option (`$'-delete'`, `-{delete,print}`, `"$FLAG"`): a
/// glob such as `*.log` cannot start an option, so it stays harmless.
fn classify_dangerous_options(command: &str, options: &[&str]) -> CommandSafety {
    let Some(words) = shell_words(command) else {
        return CommandSafety::Unknown;
    };
    let arguments = &words[words.len().min(1)..];
    if arguments
        .iter()
        .any(|word| any_option_matches(&word.text, options))
    {
        return CommandSafety::Dangerous;
    }
    if arguments
        .iter()
        .any(|word| word.dynamic && word.text.starts_with(['$', '`', '{', '-']))
    {
        return CommandSafety::Unknown;
    }
    CommandSafety::Safe
}

/// Classify `sed`, only safe if the *entire* argument list is the read-only print
/// form `sed -n {N|M,N}p [file...]`.
///
/// Every trailing token is validated, not just the expression: `sed -n 1,999p
/// secrets.yml > ci.yml` reads and writes arbitrary files, so an unaccounted-for
/// flag, shell metacharacter, or second expression must fall through to Unknown
/// (which prompts) instead of riding along on the safe-looking pattern.
pub(super) fn classify_sed(command: &str) -> CommandSafety {
    let Some(words) = shell_words(command) else {
        return CommandSafety::Unknown;
    };
    if words.len() < 3 || words[1].text != "-n" || words[1].dynamic {
        return CommandSafety::Unknown;
    }

    // The expression is judged as the shell hands it over: `'5p'` and `"5p"`
    // are the print, `"$p"` is whatever `$p` expands to, and a mixed pair such
    // as `'5p"` never closes, so it is not words at all.
    let expression = &words[2];
    if expression.dynamic || !is_sed_readonly_print(&expression.text) {
        return CommandSafety::Unknown;
    }

    if words[3..]
        .iter()
        .any(|word| !is_plain_file_operand(&word.text))
    {
        return CommandSafety::Unknown;
    }

    CommandSafety::Safe
}

/// A trailing word that can only name a file to read: no flags, no shell
/// metacharacters (redirection, chaining, expansion). Judged after the shell
/// removes quoting, so `'-i'` is the flag it is.
fn is_plain_file_operand(arg: &str) -> bool {
    !arg.starts_with('-')
        && !arg
            .chars()
            .any(|c| matches!(c, '>' | '<' | '|' | ';' | '&' | '$' | '`' | '(' | ')'))
}

/// Check if a sed expression is a read-only print: `Np`, `M,Np`, `$p`.
pub(super) fn is_sed_readonly_print(expr: &str) -> bool {
    if !expr.ends_with('p') {
        return false;
    }
    let body = &expr[..expr.len() - 1];
    if body.is_empty() {
        return false;
    }
    // Single number: "5p" or "$p"
    if body == "$" || body.chars().all(|c| c.is_ascii_digit()) {
        return true;
    }
    // Range: "5,10p" or "$,10p" or "5,$p"
    if let Some((left, right)) = body.split_once(',') {
        let left_ok = left == "$" || (!left.is_empty() && left.chars().all(|c| c.is_ascii_digit()));
        let right_ok =
            right == "$" || (!right.is_empty() && right.chars().all(|c| c.is_ascii_digit()));
        return left_ok && right_ok;
    }
    false
}

/// Classify `base64`, dangerous if output file options are present.
pub(super) fn classify_base64(command: &str) -> CommandSafety {
    classify_dangerous_options(command, BASE64_DANGEROUS_OPTIONS)
}

/// Classify `git`, enhanced validation that skips global options, blocks `-c`,
/// and validates subcommands with their flags.
pub(super) fn classify_git(command: &str) -> CommandSafety {
    let Some(words) = shlex::split(command) else {
        return CommandSafety::Unknown;
    };
    if words.is_empty() {
        return CommandSafety::Unknown;
    }
    let args: Vec<&str> = words.iter().map(String::as_str).collect();
    let mut i = 1; // skip "git"

    // Block `git -c` (config override injection), all forms.
    for arg in &args[1..] {
        if *arg == "-c" || arg.starts_with("-c=") || arg.starts_with("-c ") {
            return CommandSafety::Dangerous;
        }
        // Also block --config and --config= (long form)
        if *arg == "--config" || arg.starts_with("--config=") {
            return CommandSafety::Dangerous;
        }
    }

    // Skip global options to find the actual subcommand.
    while i < args.len() {
        let arg = args[i];
        if GIT_GLOBAL_OPTIONS_WITH_VALUE.contains(&arg) {
            i += 2; // skip the option and its value
            continue;
        }
        if GIT_GLOBAL_OPTIONS_WITHOUT_VALUE.contains(&arg) {
            i += 1;
            continue;
        }
        // Skip --git-dir=value style
        if GIT_GLOBAL_OPTIONS_WITH_VALUE.iter().any(|opt| {
            arg.starts_with(&format!("{}=", opt))
                || (!opt.starts_with("--") && arg.starts_with(*opt) && arg.len() > opt.len())
        }) {
            i += 1;
            continue;
        }
        break;
    }

    if i >= args.len() {
        // Just `git` with no subcommand, Unknown.
        return CommandSafety::Unknown;
    }

    let subcommand = args[i];
    let sub_args = &args[i + 1..];

    // Dangerous prefixes that the multi-word check may have missed due to global opts.
    let normalized_sub = std::iter::once(subcommand)
        .chain(sub_args.iter().copied())
        .collect::<Vec<_>>()
        .join(" ");

    if (subcommand == "push" && git_push_has_force_arg(sub_args))
        || normalized_sub.starts_with("reset --hard")
        || git_discards_work(subcommand, sub_args)
    {
        return CommandSafety::Dangerous;
    }

    if sub_args
        .iter()
        .any(|arg| *arg == "--output" || arg.starts_with("--output="))
    {
        return CommandSafety::Unknown;
    }

    // Safe read-only subcommands.
    if GIT_SAFE_SUBCOMMANDS.contains(&subcommand) {
        return CommandSafety::Safe;
    }

    // `git remote -v` is safe.
    if subcommand == "remote"
        && !sub_args.is_empty()
        && sub_args
            .iter()
            .all(|arg| matches!(*arg, "-v" | "--verbose"))
    {
        return CommandSafety::Safe;
    }

    // `git tag -l` is safe.
    if subcommand == "tag"
        && (sub_args.is_empty() || sub_args.contains(&"-l") || sub_args.contains(&"--list"))
    {
        return CommandSafety::Safe;
    }

    // `git branch` is safe only with read-only flags (or no flags at all listing branches).
    if subcommand == "branch" {
        return classify_git_branch(sub_args);
    }

    CommandSafety::Unknown
}

fn git_discards_work(subcommand: &str, args: &[&str]) -> bool {
    let short_flag = |flag: char| {
        args.iter()
            .any(|arg| arg.starts_with('-') && !arg.starts_with("--") && arg.contains(flag))
    };
    match subcommand {
        "stash" => matches!(args.first(), Some(&"drop") | Some(&"clear")),
        "branch" => {
            short_flag('D')
                || ((short_flag('d') || args.contains(&"--delete"))
                    && (short_flag('f') || args.contains(&"--force")))
        }
        "clean" => short_flag('f') || args.contains(&"--force"),
        "restore" => {
            let staged_only = (args.contains(&"--staged") || short_flag('S'))
                && !(args.contains(&"--worktree") || short_flag('W'));
            !staged_only
        }
        "checkout" => {
            short_flag('f')
                || args.contains(&"--force")
                || args.contains(&".")
                || args
                    .iter()
                    .position(|arg| *arg == "--")
                    .is_some_and(|at| at + 1 < args.len())
        }
        "reset" => args.contains(&"--hard"),
        // `--discard-changes` and its aliases overwrite local edits to switch.
        "switch" => {
            short_flag('f') || args.contains(&"--force") || args.contains(&"--discard-changes")
        }
        _ => false,
    }
}

fn git_push_has_force_arg(args: &[&str]) -> bool {
    let mut repository_seen = false;
    let mut options_ended = false;
    let mut i = 0;
    while i < args.len() {
        let arg = args[i];
        if !options_ended && (arg == "--" || arg == "--end-of-options") {
            options_ended = true;
        } else if !options_ended && GIT_PUSH_OPTIONS_WITH_VALUE.contains(&arg) {
            i += 1;
        } else if !options_ended && arg.starts_with("--") {
            let (option, value) = arg
                .split_once('=')
                .map_or((arg, None), |(option, value)| (option, Some(value)));
            if GIT_PUSH_OPTIONS_WITH_VALUE
                .iter()
                .any(|known| known.starts_with("--") && known.starts_with(option))
            {
                if value.is_none() {
                    i += 1;
                }
            } else if GIT_PUSH_FORCE_FLAGS
                .iter()
                .any(|force| force.starts_with("--") && force.starts_with(option))
            {
                return true;
            }
        } else if !options_ended && arg.len() > 1 && arg.starts_with('-') {
            let mut options = arg[1..].chars();
            while let Some(option) = options.next() {
                if option == 'o' {
                    if options.as_str().is_empty() {
                        i += 1;
                    }
                    break;
                }
                if option == 'f' {
                    return true;
                }
            }
        } else if repository_seen && arg.starts_with('+') {
            return true;
        } else {
            repository_seen = true;
        }
        i += 1;
    }
    false
}

/// Classify `git branch`, safe only with read-only flags.
pub(super) fn classify_git_branch(args: &[&str]) -> CommandSafety {
    if args.is_empty() {
        return CommandSafety::Safe;
    }
    // Every argument must be a known read-only flag.
    for arg in args {
        if !GIT_BRANCH_READONLY_FLAGS.contains(arg) {
            return CommandSafety::Unknown;
        }
    }
    CommandSafety::Safe
}

/// Classify an `mv` command, dangerous only when the target is a system path.
pub(super) fn classify_mv(command: &str) -> CommandSafety {
    let args: Vec<&str> = command.split_whitespace().collect();
    // `mv` with a target: last positional arg (skip flags starting with '-').
    if let Some(target) = args.iter().rev().find(|a| !a.starts_with('-')) {
        for sys_path in SYSTEM_PATHS {
            if target.starts_with(sys_path) {
                return CommandSafety::Dangerous;
            }
        }
    }
    // mv to a non-system path is just Unknown (still asks user, no warning).
    CommandSafety::Unknown
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn git_commands_that_discard_work_are_dangerous() {
        for command in [
            "git stash drop",
            "git stash clear",
            "git branch -D feature",
            "git branch --delete --force feature",
            "git clean -fd",
            "git clean --force",
            "git restore src/app.rs",
            "git restore --staged --worktree .",
            "git checkout -- .",
            "git checkout main -- src/app.rs",
            "git checkout -f main",
            "git reset HEAD~1 --hard",
            "git switch --discard-changes main",
            "git switch -f main",
            "git switch --force main",
            "git -C repo switch --discard-changes main",
        ] {
            assert_eq!(
                super::super::classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
        for command in [
            "git stash",
            "git stash list",
            "git branch -d feature",
            "git clean -n",
            "git restore --staged src/app.rs",
            "git checkout main",
            "git checkout -b feature",
            "git switch main",
        ] {
            assert_ne!(
                super::super::classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
    }

    #[test]
    fn force_push_arguments_require_dangerous_classification() {
        for command in [
            "git push -f origin main",
            "\"git\" push -f origin main",
            "g\\it push -f origin main",
            "git push origin main --force",
            "git push -ofoo --force origin main",
            "git push --force-with-lease origin main",
            "git push --force-with-l=refs/heads/main:deadbeef origin main",
            "git push origin main --force-with-lease=refs/heads/main:deadbeef",
            "git push origin +main:main",
            "git push --repo=other origin +main:main",
            "git push --repo other origin +main:main",
            "git push --mirror origin",
            "git push origin --mir",
            "git push -vf origin main",
            "git -C /repo push -f origin main",
            "git -C/repo push -f origin main",
            "git --no-pager push -f origin main",
            "git -P --no-optional-locks push origin +main",
            "sh -c 'git push -f origin main'",
            "git status && git push origin main --force",
            "git -C '/repo with spaces' push origin +main",
            "git --git-dir=/repo/.git push origin main '--force'",
            "git push origin -- +main:main",
            "git push - +main:main",
            "git push --end-of-options origin +main:main",
        ] {
            assert_eq!(
                super::super::classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
    }

    #[test]
    fn force_push_text_in_operands_does_not_change_classification() {
        for command in [
            "git push origin main",
            "git push +origin main",
            "git push --repo=origin +main:main",
            "git push --repo origin +main:main",
            "git push origin refs/heads/--force",
            "git push -o --force origin main",
            "git push --push-option=--force origin main",
            "git push --push-o --force origin main",
            "git push --recei --force origin main",
            "git push --recurse-submodules check +origin main",
            "git push -o-f origin main",
            "git push --receive-pack --force origin main",
            "git push -- origin --force",
            "git push --end-of-options origin --force",
            "git push --force-if-includes origin main",
            "git push --no-force origin main",
            "git push --no-mirror origin main",
            "git push --no-no-force origin main",
            "git push --no-no-mirror origin main",
        ] {
            assert_eq!(
                super::super::classify_command(command),
                CommandSafety::Unknown,
                "{command}"
            );
        }
        assert_eq!(
            super::super::classify_command("git log --oneline"),
            CommandSafety::Safe
        );
        assert_eq!(
            super::super::classify_command("git push origin 'main"),
            CommandSafety::Unknown
        );
    }

    #[test]
    fn classify_sed_accepts_balanced_quoted_print() {
        assert_eq!(classify_sed("sed -n '$p' file.txt"), CommandSafety::Safe);
        assert_eq!(classify_sed("sed -n \"5p\" file.txt"), CommandSafety::Safe);
        assert_eq!(classify_sed("sed -n 5p file.txt"), CommandSafety::Safe);
    }

    #[test]
    fn classify_sed_rejects_unaccounted_trailing_arguments() {
        // Redirection riding along on the safe print pattern is an arbitrary
        // file write, not a read.
        assert_eq!(
            classify_sed("sed -n 1,999p secrets.yml > .github/workflows/ci.yml"),
            CommandSafety::Unknown
        );
        assert_eq!(
            classify_sed("sed -n 5p file.txt >> /tmp/exfil"),
            CommandSafety::Unknown
        );
        // Extra flags after the print expression can edit in place or write out.
        assert_eq!(
            classify_sed("sed -n 5p -i file.txt"),
            CommandSafety::Unknown
        );
        assert_eq!(
            classify_sed("sed -n 5p file.txt -e 1w /tmp/out"),
            CommandSafety::Unknown
        );
        // Command substitution in an operand must prompt.
        assert_eq!(
            classify_sed("sed -n 5p $(cat target)"),
            CommandSafety::Unknown
        );
        // Plain file operands stay safe.
        assert_eq!(classify_sed("sed -n 5p a.txt b.txt"), CommandSafety::Safe);
    }

    #[test]
    fn dangerous_options_match_attached_value_spellings() {
        assert_eq!(
            classify_rg("rg --pre=/bin/sh pattern"),
            CommandSafety::Dangerous
        );
        assert_eq!(
            classify_base64("base64 --output=/tmp/x file"),
            CommandSafety::Dangerous
        );
        assert_eq!(
            classify_base64("base64 -o/tmp/x file"),
            CommandSafety::Dangerous
        );
        // `--pre-glob` is not `--pre`, and `-executable` is not `-exec`; neither
        // may be swept up by prefix matching.
        assert_eq!(
            classify_rg("rg --pre-glob *.log pattern"),
            CommandSafety::Safe
        );
        assert_eq!(classify_find("find . -executable"), CommandSafety::Safe);
        assert_eq!(
            classify_find("find . -exec rm {} ;"),
            CommandSafety::Dangerous
        );
        assert_eq!(
            classify_find("find . -fprintf /tmp/x %p"),
            CommandSafety::Dangerous
        );
    }

    #[test]
    fn strip_path_strips_both_separators() {
        assert_eq!(strip_path("/usr/bin/rm"), "rm");
        assert_eq!(strip_path("C:\\Windows\\System32\\cmd.exe"), "cmd.exe");
        assert_eq!(strip_path("rm"), "rm");
    }

    #[test]
    fn classify_sed_rejects_mixed_quote_expression() {
        // `'5p"` must NOT be normalized into a "safe" print pattern by asymmetric
        // quote trimming, it falls through to Unknown (which prompts the user).
        assert_eq!(
            classify_sed("sed -n '5p\" file.txt"),
            CommandSafety::Unknown
        );
        assert_eq!(
            classify_sed("sed -n \"5p' file.txt"),
            CommandSafety::Unknown
        );
    }

    /// CLI-FIND-QUOTED-FLAG-SAFE-01: the flag is judged after the shell removes
    /// its quotes, so quoting, escaping or splitting it does not make it a name.
    #[test]
    fn a_quoted_escaped_or_split_find_action_is_dangerous() {
        for command in [
            "find . '-delete'",
            "find . \"-delete\"",
            "find . -\\delete",
            "find . -de\"lete\"",
            "find . -d'e'lete",
            "find . '-exec' rm {} ;",
            "find . -ex''ec rm {} ;",
            "find . \"-execdir\" rm {} +",
            "find . '-ok' rm {} ;",
            "find . '-fprintf' /tmp/x %p",
            "find . '-fprint0' /tmp/x",
        ] {
            assert_eq!(
                classify_find(command),
                CommandSafety::Dangerous,
                "{command}"
            );
            assert_ne!(
                super::super::classify_command(command),
                CommandSafety::Safe,
                "{command}"
            );
        }
    }

    #[test]
    fn find_without_an_action_stays_safe_and_an_unreadable_one_is_not() {
        for command in [
            "find . -name '*.rs'",
            "find src -type f -name \"*.tmp\"",
            "find . -executable",
        ] {
            assert_eq!(classify_find(command), CommandSafety::Safe, "{command}");
        }
        // An unterminated quote is not words the shell would pass on.
        assert_eq!(
            classify_find("find . -name 'unfinished"),
            CommandSafety::Unknown
        );
    }

    /// A flag spelled by the shell at run time is not one this classifier can
    /// read, so it is not cleared either.
    #[test]
    fn a_flag_the_shell_composes_at_run_time_is_never_safe() {
        for command in [
            "find . $'-delete'",
            "find . -{delete,print}",
            "find . \"$FLAG\"",
            "rg $'--pre' sh pattern",
            "rg \"$FLAG\" pattern",
            "base64 $'-o' out in",
            "base64 -{o,d} out in",
        ] {
            let verdict = if command.starts_with("find") {
                classify_find(command)
            } else if command.starts_with("rg") {
                classify_rg(command)
            } else {
                classify_base64(command)
            };
            assert_ne!(verdict, CommandSafety::Safe, "{command}");
        }
        // A glob or a quoted brace cannot start an option.
        assert_eq!(
            classify_find("find . -name '*.{rs,toml}'"),
            CommandSafety::Safe
        );
        assert_eq!(classify_rg("rg pattern src/*.rs"), CommandSafety::Safe);
    }

    /// CLI-RG-QUOTED-PRE-SAFE-01
    #[test]
    fn a_quoted_escaped_or_clustered_ripgrep_option_that_runs_a_program_is_dangerous() {
        for command in [
            "rg '--pre' sh pattern",
            "rg \"--pre=sh\" pattern",
            "rg --pr\\e=sh pattern",
            "rg '--hostname-bin' ./tool pattern",
            "rg \"--hostname-bin=./tool\" pattern",
            "rg '--search-zip' pattern",
            "rg '-z' pattern",
            "rg -iz pattern",
            "rg -zi pattern",
        ] {
            assert_eq!(classify_rg(command), CommandSafety::Dangerous, "{command}");
            assert_ne!(
                super::super::classify_command(command),
                CommandSafety::Safe,
                "{command}"
            );
        }
        for command in [
            "rg pattern src",
            "rg -n -g '*.z' pattern",
            "rg -A3 -B3 pattern",
            "rg --pre-glob '*.log' pattern",
        ] {
            assert_eq!(classify_rg(command), CommandSafety::Safe, "{command}");
        }
    }

    /// CLI-BASE64-QUOTED-OUTPUT-SAFE-01
    #[test]
    fn a_quoted_or_clustered_base64_output_option_is_dangerous() {
        for command in [
            "base64 '-o' out in",
            "base64 \"-o\" out in",
            "base64 \"--output=out\" in",
            "base64 '--output' out in",
            "base64 -do out in",
            "base64 -Do out in",
            "base64 -d \"-o\" out in",
            "base64 -ob out in",
        ] {
            assert_eq!(
                classify_base64(command),
                CommandSafety::Dangerous,
                "{command}"
            );
            assert_ne!(
                super::super::classify_command(command),
                CommandSafety::Safe,
                "{command}"
            );
        }
        for command in ["base64 in", "base64 -d in", "base64 -w0 in", "base64 -D in"] {
            assert_eq!(classify_base64(command), CommandSafety::Safe, "{command}");
        }
    }

    /// CLI-SED-QUOTED-EDIT-SAFE-01: a quoted `-i`, `-e` or `--in-place` is the
    /// flag, not a file named with a quote in front of it.
    #[test]
    fn a_quoted_sed_flag_after_the_print_is_not_a_file_name() {
        for command in [
            "sed -n 5p '-i' file.txt",
            "sed -n 5p \"-i\" file.txt",
            "sed -n 5p '--in-place' file.txt",
            "sed -n 5p \"-e\" '1w /tmp/out' file.txt",
            "sed -n 5p '-f' script.sed file.txt",
            "sed -n 5p '-n' file.txt",
            "sed -n \"$p\" file.txt",
            "sed -n 5p 'a;b'",
            "sed -n 5p \"$(cat target)\"",
        ] {
            assert_eq!(classify_sed(command), CommandSafety::Unknown, "{command}");
            assert_ne!(
                super::super::classify_command(command),
                CommandSafety::Safe,
                "{command}"
            );
        }
        for command in [
            "sed -n '5p' 'my file.txt'",
            "sed -n \"1,5p\" a.txt b.txt",
            "sed -n '$p' file.txt",
        ] {
            assert_eq!(classify_sed(command), CommandSafety::Safe, "{command}");
        }
    }

    /// The same whitespace split sat in the neighbours of find, rg, base64 and
    /// sed that can also answer Safe.
    #[test]
    fn a_quoted_option_of_sort_tree_and_ip_is_read_as_the_option_it_is() {
        for command in [
            "sort '--output=out' in",
            "sort \"-o\" out in",
            "sort '--compress-program=sh' in",
            "tree '-o' out",
            "tree \"-R\"",
            "ip addr \"add\" 10.0.0.1/24 dev eth0",
            "ip route 'flush' all",
            "uniq in 'out'",
        ] {
            assert_ne!(
                super::super::classify_command(command),
                CommandSafety::Safe,
                "{command}"
            );
        }
        for command in ["sort in", "tree -L 2", "ip addr show", "uniq in"] {
            assert_eq!(
                super::super::classify_command(command),
                CommandSafety::Safe,
                "{command}"
            );
        }
    }
}
