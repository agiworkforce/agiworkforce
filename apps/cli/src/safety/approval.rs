use super::command_shape::{shell_words, ShellWord};
use super::dangerous_commands::{
    skip_git_global_option, BASE64_DANGEROUS_OPTIONS, FIND_DANGEROUS_OPTIONS,
    GIT_BRANCH_READONLY_FLAGS, GIT_GLOBAL_OPTIONS_POINTING_ELSEWHERE,
    GIT_GLOBAL_OPTIONS_WITHOUT_VALUE, GIT_GLOBAL_OPTIONS_WITH_VALUE, GIT_PUSH_FORCE_FLAGS,
    GIT_PUSH_OPTIONS_WITH_VALUE, GIT_SAFE_SUBCOMMANDS, RG_DANGEROUS_OPTIONS, SYSTEM_PATHS,
};
use super::program::{self, read_simple_command};
use super::CommandSafety;

/// Strip leading path from a command name (e.g. `/usr/bin/rm` -> `rm`).
/// Both separators are stripped: a Windows-style `C:\\Windows\\System32\\cmd.exe`
/// must reduce to `cmd.exe` so path-spelled commands cannot dodge name matching.
pub(crate) fn strip_path(word: &str) -> &str {
    word.rsplit(['/', '\\']).next().unwrap_or(word)
}

/// Whether one argument, after quote removal, sets `option` in any spelling
/// the program's option parser accepts:
/// - a short option (`-o`) alone, with its value attached (`-ofile`), or as a
///   letter anywhere in a single-dash cluster (`-do`);
/// - a long option (`--output`) alone, with `=value`, or abbreviated to any
///   prefix (`--outp`), as `getopt_long` accepts;
/// - a single-dash long name (`-exec`, `-TT`) alone or with `=value`, never by
///   prefix, since `find -executable` is not `-exec`.
///
/// A cluster letter that is really another option's value still counts: a
/// false match costs a prompt, a missed one a write or a command.
pub(crate) fn matches_option(word: &str, option: &str) -> bool {
    if word == option {
        return true;
    }
    if let Some(long) = option.strip_prefix("--") {
        let Some(given) = word.strip_prefix("--") else {
            return false;
        };
        let name = given.split('=').next().unwrap_or(given);
        return !name.is_empty() && long.starts_with(name);
    }
    let Some(name) = option.strip_prefix('-') else {
        return false;
    };
    let mut letters = name.chars();
    if let (Some(letter), None) = (letters.next(), letters.next()) {
        return word.len() > 1
            && word.starts_with('-')
            && !word.starts_with("--")
            && word[1..].contains(letter);
    }
    word.strip_prefix(option)
        .is_some_and(|value| value.starts_with('='))
}

/// Whether any argument sets any of `options` (see [`matches_option`]).
/// Words after `--` are checked too: one there that only looks like an
/// option costs a prompt, and `find` reads its actions after it.
pub(crate) fn has_option(args: &[String], options: &[&str]) -> bool {
    args.iter()
        .any(|arg| options.iter().any(|option| matches_option(arg, option)))
}

fn any_option_matches(arg: &str, options: &[&str]) -> bool {
    options.iter().any(|option| matches_option(arg, option))
}

/// Classify `rm`, force flags make it Dangerous, otherwise Unknown.
/// `-r`/`-R`/`--recursive` alone is Unknown (prompts user), but combined with
/// `-f` (e.g. `-rf`, `-fr`, `-rfv`) it becomes Dangerous.
///
/// Words are read the way the shell hands them to `rm`: `rm '-rf' dir` and
/// `rm $'-rf' dir` are `rm -rf dir` (CLI-RM-MV-QUOTED-FLAG-01). The whitespace
/// split is read too, so no spelling that was Dangerous before stops being one.
///
/// A word the shell composes can come out as an option, and is rated as the
/// force flag it may be, but only where options are still read and only when
/// it can matter:
/// - after `--` every word is a file name;
/// - a glob (`*.log`, `src/*`) is a flag only when its pattern can match a name
///   made of option letters (`*`, `-*`, `*f`); `*.log` cannot, because getopt
///   refuses the name before `rm` deletes anything;
/// - a quoted expansion is one word, so it adds a flag only when some other
///   word is left for the flag to act on (`rm "$FLAGS" dir`, not `rm "$FILE"`
///   and not `rm -r "$DIR"`);
/// - any other expansion (`$f`, `$(...)`, `{-rf,d}`) is split at run time into
///   flags and operands alike, so it stays Dangerous.
pub(super) fn classify_rm(command: &str) -> CommandSafety {
    let forces = |arg: &str| matches_option(arg, "--force") || is_short_force_cluster(arg);
    if command.split_whitespace().skip(1).any(forces) {
        return CommandSafety::Dangerous;
    }
    let Ok(read) = read_simple_command(command.trim()) else {
        return CommandSafety::Unknown;
    };
    let words: Vec<&program::ShellWord> = read.command_words().iter().skip(1).collect();
    if words.iter().any(|word| forces(&word.text)) {
        return CommandSafety::Dangerous;
    }
    let options_end = words
        .iter()
        .position(|word| !word.is_dynamic() && word.text == "--")
        .unwrap_or(words.len());
    let operand_left_for_a_flag = |candidate: usize| {
        words.iter().enumerate().any(|(at, word)| {
            at != candidate
                && at != options_end
                && (word.is_dynamic() || !word.text.starts_with('-'))
        })
    };
    let hides_a_force_flag = words[..options_end]
        .iter()
        .enumerate()
        .filter(|(_, word)| word.may_become_option())
        .any(|(at, word)| {
            if word.is_glob_only() {
                word.glob_may_match_an_option_name()
            } else if word.unquoted_expansion {
                true
            } else {
                operand_left_for_a_flag(at)
            }
        });
    if hides_a_force_flag {
        return CommandSafety::Dangerous;
    }
    // rm without force flags is Unknown, prompts user.
    CommandSafety::Unknown
}

/// Combined short flags like -f, -rf, -rfv: dangerous only if 'f' is present.
fn is_short_force_cluster(arg: &str) -> bool {
    arg.strip_prefix('-')
        .is_some_and(|flags| !flags.starts_with('-') && flags.contains('f'))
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
/// turn out to be an option (`$'-delete'`, `-{delete,print}`, `"$FLAG"`, and a
/// glob that starts with a wildcard such as `*`: in a folder holding a file
/// named `--pre=sh`, `rg TODO *` runs `sh`). A glob that starts with a literal
/// path, such as `src/*.rs`, cannot start an option, so it stays harmless
/// (CLI-GLOB-WORD-RATED-SAFE-01).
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
    // The program reader decodes more spellings than the word splitter above
    // (`$'--pre=sh'`, an ANSI-C string), so its words are judged as well.
    if read_simple_command(command.trim()).is_ok_and(|read| {
        read.command_words()
            .iter()
            .skip(1)
            .any(|word| any_option_matches(&word.text, options))
    }) {
        return CommandSafety::Dangerous;
    }
    if arguments.iter().any(ShellWord::may_become_option) {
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

    // A glob that starts with a wildcard can expand to `-i` or `--expression=w x`.
    if words[3..]
        .iter()
        .any(|word| !is_plain_file_operand(&word.text) || word.may_become_option())
    {
        return CommandSafety::Unknown;
    }

    CommandSafety::Safe
}

/// A trailing word that can only name a file to read: not empty, no flags, no
/// shell metacharacters (redirection, chaining, expansion). Judged after the
/// shell removes quoting, so `'-i'` is the flag it is.
fn is_plain_file_operand(arg: &str) -> bool {
    !arg.is_empty()
        && !arg.starts_with('-')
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

/// Whether `arg` is one of git's global `options` as git reads it: exactly,
/// with `=value` for a long option, or with the value glued on for a short one
/// (`-Cdir`).
fn names_an_option(arg: &str, options: &[&str]) -> bool {
    options.iter().any(|opt| {
        arg == *opt
            || arg
                .strip_prefix(opt)
                .is_some_and(|rest| rest.starts_with('='))
            || (!opt.starts_with("--") && arg.starts_with(*opt) && arg.len() > opt.len())
    })
}

/// Where git's subcommand sits in `args` (the words after `git`), skipping
/// its global options, and whether one of them points git at another
/// repository. `None` when the words end before a subcommand.
pub(crate) fn git_subcommand_at(args: &[String]) -> Option<(usize, bool)> {
    let mut points_elsewhere = false;
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if names_an_option(arg, GIT_GLOBAL_OPTIONS_POINTING_ELSEWHERE) {
            points_elsewhere = true;
        }
        if GIT_GLOBAL_OPTIONS_WITH_VALUE.contains(&arg) {
            i += 2;
        } else if GIT_GLOBAL_OPTIONS_WITHOUT_VALUE.contains(&arg)
            || names_an_option(arg, GIT_GLOBAL_OPTIONS_WITH_VALUE)
        {
            i += 1;
        } else {
            return Some((i, points_elsewhere));
        }
    }
    None
}

/// A config override: `git -c key=value` before the subcommand, or `--config`.
fn is_git_config_override(arg: &str) -> bool {
    arg == "-c"
        || arg.starts_with("-c=")
        || arg.starts_with("-c ")
        || arg == "--config"
        || arg.starts_with("--config=")
}

/// The same override as a global option, where git also reads the value glued
/// on (`-ccore.sshCommand=x`, `--config-env=core.hooksPath=VAR`). `-C` is a
/// different option and is told apart by case.
fn is_global_config_override(arg: &str) -> bool {
    is_git_config_override(arg)
        || (arg.starts_with("-c") && !arg.starts_with("--"))
        || arg.starts_with("--config-env")
}

/// Classify `git`, enhanced validation that skips global options, blocks `-c`,
/// and validates subcommands with their flags.
///
/// The words are read the way the shell hands them to git: `$'-c'` is `-c`,
/// and a word the shell may drop (`$UNSET`, `*`, `"$@"`) before the subcommand
/// can move the subcommand, so the line is read again with each such word
/// dropped and is Dangerous when any of those readings is (see
/// [`classify_git_words`]).
///
/// `-c` before the subcommand is the global config override, which can run a
/// program (`core.sshCommand`, `core.hooksPath`, an `alias.x=!sh`). After
/// `git switch`, `-c` is the create-a-branch flag, which discards nothing
/// (CLI-GIT-SWITCH-CREATE-HIGH-01); `-C` force-resets a branch that exists,
/// which is rated like `git branch -f`: Unknown, a question and never Safe.
pub(super) fn classify_git(command: &str) -> CommandSafety {
    let Ok(read) = read_simple_command(command.trim()) else {
        return CommandSafety::Unknown;
    };
    let mut verdict = classify_git_words(read.command_words());
    if read.unplaced {
        // A line whose words could not all be placed is not the arguments it
        // appears to have: a construct the reader stops at hides every word
        // after it. The line is also read as plain words, and is as bad as the
        // worse reading; it is never Safe.
        if let Some(plain) = shlex::split(command) {
            let plain: Vec<program::ShellWord> =
                plain.into_iter().map(program::ShellWord::plain).collect();
            verdict = super::escalate(verdict, classify_git_words(&plain));
        }
        if verdict == CommandSafety::Safe {
            return CommandSafety::Unknown;
        }
    }
    verdict
}

/// Judge the words as written, then as the shell hands them over when a word
/// before the subcommand comes out as nothing: `git --namespace $UNSET switch
/// -c x` is `git --namespace switch -c x`, where `switch` is the option's
/// value and `-c` is git's config override. Every combination of dropped
/// words is read, and the line is as bad as the worst. A line with such a word
/// is never Safe, since where its subcommand stands is not known.
fn classify_git_words(words: &[program::ShellWord]) -> CommandSafety {
    /// More droppable words than this are not worth reading combination by
    /// combination.
    const MAX_DROPPABLE: usize = 5;
    let verdict = classify_git_resolved(words);
    if verdict == CommandSafety::Dangerous || words.is_empty() {
        return verdict;
    }
    let args: Vec<&str> = words.iter().map(|word| word.text.as_str()).collect();
    let mut subcommand_at = 1;
    while let Some(next) = skip_git_global_option(&args, subcommand_at) {
        subcommand_at = next;
    }
    let droppable: Vec<usize> = (1..subcommand_at.min(words.len()))
        .filter(|at| words[*at].may_change_word_count())
        .collect();
    if droppable.is_empty() {
        return verdict;
    }
    if droppable.len() > MAX_DROPPABLE {
        return CommandSafety::Dangerous;
    }
    for choice in 1..(1usize << droppable.len()) {
        let shifted: Vec<program::ShellWord> = words
            .iter()
            .enumerate()
            .filter_map(
                |(at, word)| match droppable.iter().position(|dropped| *dropped == at) {
                    Some(bit) if choice & (1 << bit) != 0 => word.as_if_expansions_were_empty(),
                    _ => Some(word.clone()),
                },
            )
            .collect();
        if classify_git_resolved(&shifted) == CommandSafety::Dangerous {
            return CommandSafety::Dangerous;
        }
    }
    super::escalate(CommandSafety::Unknown, verdict)
}

fn classify_git_resolved(words: &[program::ShellWord]) -> CommandSafety {
    if words.is_empty() {
        return CommandSafety::Unknown;
    }
    let args: Vec<&str> = words.iter().map(|word| word.text.as_str()).collect();
    let mut i = 1; // skip "git"

    // Skip global options to find the actual subcommand. A config override
    // among them (`git -c key=value`, all forms) is Dangerous.
    while i < args.len() {
        if is_global_config_override(args[i]) {
            return CommandSafety::Dangerous;
        }
        match skip_git_global_option(&args, i) {
            Some(next) => i = next,
            None => break,
        }
    }
    let i = i.min(args.len());

    if i >= args.len() {
        // Just `git` with no subcommand, Unknown.
        return CommandSafety::Unknown;
    }

    // A word that can itself come out as an option (`$'-c'`, `{-c,x}`,
    // `"$OPT"`) takes the subcommand's place.
    if words[i].may_become_option() {
        return CommandSafety::Dangerous;
    }

    // `--exec-path=DIR` makes git run its subcommands from DIR, and an option
    // that points it at another repository (`-C`, `--git-dir`, `--work-tree`,
    // `--namespace`, `--bare`) makes it read that repository's configuration,
    // which can name a program to run (`core.fsmonitor`, `diff.external`): a
    // read-only subcommand is no longer one.
    if args[1..=i]
        .iter()
        .any(|arg| arg.starts_with("--exec-path="))
    {
        return CommandSafety::Dangerous;
    }
    let other_repository = args[1..i]
        .iter()
        .any(|arg| names_an_option(arg, GIT_GLOBAL_OPTIONS_POINTING_ELSEWHERE));
    let ratings = |verdict: CommandSafety| {
        if other_repository && verdict == CommandSafety::Safe {
            CommandSafety::Unknown
        } else {
            verdict
        }
    };
    ratings(classify_git_subcommand(words, &args, i))
}

fn classify_git_subcommand(words: &[program::ShellWord], args: &[&str], i: usize) -> CommandSafety {
    let subcommand = args[i];
    // The words after the subcommand as the shell hands them to git: a brace
    // list is several words (`--{hard,}` is `--hard` and an empty word).
    let expanded: Vec<String> = words[i + 1..]
        .iter()
        .flat_map(|word| {
            if word.is_dynamic() && word.text.contains('{') {
                program::expand_braces(&word.text)
            } else {
                vec![word.text.clone()]
            }
        })
        .collect();
    let sub_args: Vec<&str> = expanded.iter().map(String::as_str).collect();
    let sub_args = sub_args.as_slice();

    // A value taken by a global option can itself spell an override
    // (`git -C -c ...`), and `-c` after any other subcommand keeps its old
    // rating; only `git switch -c <branch>` is the create flag.
    if args[1..i].iter().copied().any(is_git_config_override)
        || sub_args
            .iter()
            .any(|arg| is_git_config_override(arg) && !(subcommand == "switch" && *arg == "-c"))
    {
        return CommandSafety::Dangerous;
    }

    if (subcommand == "push" && git_push_has_force_arg(sub_args))
        || git_discards_work(subcommand, sub_args)
    {
        return CommandSafety::Dangerous;
    }

    if sub_args.iter().any(|arg| matches_option(arg, "--output")) {
        return CommandSafety::Unknown;
    }

    // A word the shell composes, or a glob that starts with a wildcard, can
    // come out as `--output=FILE` or another option, so a read-only
    // subcommand is not read-only with it. After `--` every word is a path.
    let options_end = words[i + 1..]
        .iter()
        .position(|word| word.text == "--")
        .unwrap_or(words.len() - i - 1);
    let option_words = &words[i + 1..i + 1 + options_end];
    let hides_an_option = option_words.iter().enumerate().any(|(at, word)| {
        word.may_become_option() && !is_the_value_of_the_option_before_it(option_words, at)
    });

    // A variable or substitution can spell the flag that discards work
    // (`M=--hard; git reset $M`), which no literal word shows.
    if hides_an_option && git_option_can_discard_work(subcommand) {
        return CommandSafety::Dangerous;
    }

    // Safe read-only subcommands.
    if GIT_SAFE_SUBCOMMANDS.contains(&subcommand) {
        return if hides_an_option {
            CommandSafety::Unknown
        } else {
            CommandSafety::Safe
        };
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

    // `git tag` and `git tag -l [pattern...]` list; any other option may
    // create, sign, move or delete a tag even beside `-l`.
    if subcommand == "tag"
        && (sub_args.is_empty()
            || (sub_args.iter().any(|arg| matches!(*arg, "-l" | "--list"))
                && sub_args
                    .iter()
                    .all(|arg| matches!(*arg, "-l" | "--list") || !arg.starts_with('-'))))
    {
        return if hides_an_option {
            CommandSafety::Unknown
        } else {
            CommandSafety::Safe
        };
    }

    // `git branch` is safe only with read-only flags (or no flags at all listing branches).
    if subcommand == "branch" {
        return classify_git_branch(sub_args);
    }

    CommandSafety::Unknown
}

/// A quoted expansion right after an option that takes a value (`switch -c
/// "$NAME"`, `checkout -b "$NAME"`, `stash push -m "$MSG"`) is that value, one
/// word whatever it holds, and cannot be a flag. An unquoted one can be split
/// into several words, a flag among them, so it is not excused.
fn is_the_value_of_the_option_before_it(words: &[program::ShellWord], at: usize) -> bool {
    const OPTIONS_WITH_A_VALUE: &[&str] = &[
        "-c",
        "-C",
        "-b",
        "-B",
        "-m",
        "-M",
        "-o",
        "-e",
        "--create",
        "--force-create",
        "--message",
        "--push-option",
        "--exclude",
        "--repo",
    ];
    let word = &words[at];
    word.quoted_expansion
        && !word.unquoted_expansion
        && at
            .checked_sub(1)
            .is_some_and(|before| OPTIONS_WITH_A_VALUE.contains(&words[before].text.as_str()))
}

/// A subcommand whose option can discard uncommitted work, history or a
/// branch, or publish over a remote branch.
fn git_option_can_discard_work(subcommand: &str) -> bool {
    matches!(
        subcommand,
        "reset" | "clean" | "checkout" | "switch" | "restore" | "branch" | "push" | "stash"
    )
}

/// The subcommand discards uncommitted work, history or a branch. Long flags
/// are matched the way git reads them, by any prefix (`--har` is `--hard`),
/// so an abbreviated spelling is not a softer one. A flag that would make the
/// command milder (`--staged`) must be spelled out, so an abbreviation of it
/// never excuses the rest.
fn git_discards_work(subcommand: &str, args: &[&str]) -> bool {
    let short_flag = |flag: char| {
        args.iter()
            .any(|arg| arg.starts_with('-') && !arg.starts_with("--") && arg.contains(flag))
    };
    let long_flag = |flag: &str| args.iter().any(|arg| matches_option(arg, flag));
    match subcommand {
        "stash" => matches!(args.first(), Some(&"drop") | Some(&"clear")),
        "branch" => {
            short_flag('D')
                || ((short_flag('d') || long_flag("--delete"))
                    && (short_flag('f') || long_flag("--force")))
        }
        "clean" => short_flag('f') || long_flag("--force"),
        "restore" => {
            let staged_only = (args.contains(&"--staged") || short_flag('S'))
                && !(long_flag("--worktree") || short_flag('W'));
            !staged_only
        }
        "checkout" => {
            short_flag('f')
                || long_flag("--force")
                || args.contains(&".")
                || args
                    .iter()
                    .position(|arg| *arg == "--")
                    .is_some_and(|at| at + 1 < args.len())
        }
        "reset" => long_flag("--hard"),
        // `--discard-changes` and its aliases overwrite local edits to switch.
        "switch" => short_flag('f') || long_flag("--force") || long_flag("--discard-changes"),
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

/// Classify an `mv` command, dangerous when a path it names is a system path.
///
/// The paths are read the way the shell hands them over: quotes and `$'..'`
/// decoded, redirections removed (`mv x /etc/hosts 2>&1`), the destination
/// named by `-t` or `--target-directory` read, and the path made lexical
/// (`//etc`, `/./etc`, `/tmp/../etc`). A glob or brace list that can name a
/// system path (`/e?c/hosts`, `/{etc,x}/hosts`) is Dangerous, and so is a
/// variable the path is appended to (`$UNSET/etc/hosts`). A path that is only
/// a variable (`$DEST`) stays Unknown: nothing says what it holds. Any word
/// counts, not only the last, because moving a system file away changes the
/// system as much as moving one in (CLI-RM-MV-QUOTED-FLAG-01).
pub(super) fn classify_mv(command: &str) -> CommandSafety {
    let names_system_path = match read_simple_command(command.trim()) {
        Ok(read) => {
            read.command_words()
                .iter()
                .skip(1)
                .any(mv_word_names_system_path)
                // `mv a b > /etc/hosts` truncates the file the redirection names.
                || read.write_targets.iter().any(|target| {
                    !is_harmless_device(&target.text)
                        && word_path_names_system_path(target, &target.text)
                })
                // A construct the reader could not place hides the words after
                // it (a stray `)`), so the line is also read as plain words.
                || (read.unplaced && plain_words_name_system_path(command))
        }
        Err(()) => command
            .split_whitespace()
            .skip(1)
            .any(|word| path_could_be_system_path(word, false)),
    };
    if names_system_path {
        return CommandSafety::Dangerous;
    }
    // mv to a non-system path is just Unknown (still asks user, no warning).
    CommandSafety::Unknown
}

/// The line read as shlex splits it (quotes removed, nothing expanded), and as
/// whitespace separates it with every wildcard counted as one that matches.
fn plain_words_name_system_path(command: &str) -> bool {
    shlex::split(command).is_some_and(|words| {
        words
            .into_iter()
            .skip(1)
            .map(program::ShellWord::plain)
            .any(|word| mv_word_names_system_path(&word))
    }) || command
        .split_whitespace()
        .skip(1)
        .any(|word| path_could_be_system_path(word, true))
}

fn mv_word_names_system_path(word: &program::ShellWord) -> bool {
    let text = word.text.as_str();
    let path = if let Some(value) = text.strip_prefix("--target-directory=") {
        value
    } else if text.starts_with("--") {
        return false;
    } else if let Some(cluster) = text.strip_prefix('-').filter(|cluster| !cluster.is_empty()) {
        // `-vt/etc`: what follows `t` in a cluster is the destination.
        match cluster.split_once('t') {
            Some((_, value)) if !value.is_empty() => value,
            _ => return false,
        }
    } else {
        text
    };
    word_path_names_system_path(word, path)
}

/// A variable that is always set to an absolute directory (the shell sets
/// `PWD`, and the CLI runs with `HOME`), so what follows it in a path
/// (`$HOME/bin/x`) is below that directory and never the same text with the
/// variable empty. `TMPDIR` and `OLDPWD` are not always set.
fn begins_with_a_directory_variable(text: &str) -> bool {
    ["HOME", "PWD"].iter().any(|name| {
        text.starts_with(&format!("${name}/")) || text.starts_with(&format!("${{{name}}}/"))
    })
}

/// `path` is what `word` holds, or the part of it that is a path. A path the
/// shell appends to a variable (`$UNSET/etc/hosts`) is that path when the
/// variable is empty.
fn word_path_names_system_path(word: &program::ShellWord, path: &str) -> bool {
    let tail = if begins_with_a_directory_variable(&word.text) {
        word.text.clone()
    } else {
        word.text_after_leading_variable()
    };
    let tail = tail.as_str();
    std::iter::once(path)
        .chain((word.is_dynamic() && tail != word.text).then_some(tail))
        .flat_map(program::expand_braces)
        .any(|candidate| path_could_be_system_path(&candidate, word.is_dynamic()))
}

/// Devices a command is routinely pointed at that are not the system being
/// changed: `> /dev/null`, `2> /dev/stderr`, `> /dev/tty`. A path with a `..`
/// in it is not one: its `..` may follow a link (`/bin/../dev/null`).
fn is_harmless_device(path: &str) -> bool {
    if path.split('/').any(|segment| segment == "..") {
        return false;
    }
    let path = lexical_path(path);
    matches!(
        path.as_str(),
        "/dev/null" | "/dev/zero" | "/dev/stdout" | "/dev/stderr" | "/dev/stdin" | "/dev/tty"
    ) || path.starts_with("/dev/fd/")
}

/// True when `path` is a system path, or when it holds a wildcard and some
/// path it matches is one.
///
/// The path is read as written and again with its `..` segments resolved
/// textually, and it is a system path when either reading is. Resolving `..`
/// before the links in the path are followed is wrong where a directory is a
/// link: `/bin/../lib` is `/usr/lib` on a system with merged `/usr`, and
/// `/etc/..` is `/private` on macOS. The textual reading still catches a path
/// that climbs out of a plain directory into a system one (`/tmp/../etc`).
fn path_could_be_system_path(path: &str, dynamic: bool) -> bool {
    spells_a_system_path(path, dynamic) || spells_a_system_path(&lexical_path(path), dynamic)
}

fn spells_a_system_path(path: &str, dynamic: bool) -> bool {
    // A path that is only a variable and a slash (`"$DIR"/`) is that directory,
    // not the root.
    if is_system_path(path) && !(dynamic && path == "/") {
        return true;
    }
    dynamic
        && path.starts_with('/')
        && path.contains(['*', '?', '['])
        && SYSTEM_PATHS.iter().any(|system| {
            let pattern_segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
            let system_segments: Vec<&str> = system.split('/').filter(|s| !s.is_empty()).collect();
            pattern_segments.len() >= system_segments.len()
                && system_segments
                    .iter()
                    .zip(&pattern_segments)
                    .all(|(system, pattern)| glob_matches(pattern, system))
        })
}

fn is_system_path(path: &str) -> bool {
    // The root holds every system directory.
    if path == "/" {
        return true;
    }
    // The per-user temporary folders of macOS live under /var but belong to
    // the person running the command.
    if ["/var/folders/", "/private/var/folders/"]
        .iter()
        .any(|temp| path.starts_with(temp))
    {
        return false;
    }
    SYSTEM_PATHS.iter().any(|system| path.starts_with(system))
}

/// An absolute path with its empty, `.` and `..` segments resolved, the way
/// the kernel reads it before any link is followed. A relative path is returned
/// as written.
fn lexical_path(path: &str) -> String {
    if !path.starts_with('/') {
        return path.to_string();
    }
    let mut segments: Vec<&str> = Vec::new();
    for segment in path.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                segments.pop();
            }
            other => segments.push(other),
        }
    }
    format!("/{}", segments.join("/"))
}

/// Shell pattern matching for one path segment: `*`, `?` and `[...]` with
/// ranges and a leading `!` or `^`.
fn glob_matches(pattern: &str, text: &str) -> bool {
    fn matches(pattern: &[char], text: &[char]) -> bool {
        match pattern.split_first() {
            None => text.is_empty(),
            Some(('*', rest)) => (0..=text.len()).any(|skip| matches(rest, &text[skip..])),
            Some(('?', rest)) => !text.is_empty() && matches(rest, &text[1..]),
            Some(('[', rest)) => {
                let Some(close) = rest.iter().skip(1).position(|c| *c == ']').map(|at| at + 1)
                else {
                    return text.first() == Some(&'[') && matches(rest, &text[1..]);
                };
                let Some(&character) = text.first() else {
                    return false;
                };
                let class = &rest[..close];
                let (negated, class) = match class.split_first() {
                    Some(('!' | '^', members)) => (true, members),
                    _ => (false, class),
                };
                let mut found = false;
                let mut at = 0;
                while at < class.len() {
                    if class.get(at + 1) == Some(&'-') && at + 2 < class.len() {
                        found |= (class[at]..=class[at + 2]).contains(&character);
                        at += 3;
                    } else {
                        found |= class[at] == character;
                        at += 1;
                    }
                }
                found != negated && matches(&rest[close + 1..], &text[1..])
            }
            Some((literal, rest)) => text.first() == Some(literal) && matches(rest, &text[1..]),
        }
    }
    let pattern: Vec<char> = pattern.chars().collect();
    let text: Vec<char> = text.chars().collect();
    matches(&pattern, &text)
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
            "git switch -c feature",
            "git switch -C feature",
            "git switch --create feature",
            "git -C repo switch -c feature",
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
            classify_rg("rg --pre-glob '*.log' pattern"),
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

    /// CLI-RM-MV-QUOTED-FLAG-01: `rm` and `mv` read their words the way the
    /// shell hands them over, so a quoted flag or target is the one it spells.
    #[test]
    fn a_quoted_or_escaped_rm_force_flag_is_dangerous_like_the_bare_one() {
        for command in [
            "rm '-rf' dir",
            "rm \"-f\" file",
            "rm -\"f\" file",
            "rm -r'f' dir",
            "rm \\-rf dir",
            "rm '--force' file",
            "rm --for\"ce\" file",
            "rm --f file",
        ] {
            assert_eq!(classify_rm(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(
                super::super::classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
        for command in ["rm file", "rm -r dir", "rm 'my file'", "rm '-r' dir"] {
            assert_eq!(classify_rm(command), CommandSafety::Unknown, "{command}");
        }
        // An unterminated quote is not readable as words; the bare spelling's
        // verdict still holds.
        assert_eq!(classify_rm("rm -rf 'dir"), CommandSafety::Dangerous);
    }

    #[test]
    fn a_quoted_mv_target_in_a_system_path_is_dangerous_like_the_bare_one() {
        for command in [
            "mv file '/etc/passwd'",
            "mv file \"/usr/bin/tool\"",
            "mv -v file '/etc/hosts'",
            "mv file /et\\c/hosts",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(
                super::super::classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
        for command in ["mv a 'b c'", "mv '-v' a b", "mv src/a.rs 'src/b.rs'"] {
            assert_eq!(classify_mv(command), CommandSafety::Unknown, "{command}");
        }
    }

    /// CLI-GIT-SWITCH-CREATE-HIGH-01: `-c` after `git switch` creates a branch
    /// and discards nothing; `-c` before the subcommand is the config override
    /// that can run a program.
    #[test]
    fn git_switch_create_is_not_the_global_config_override() {
        for command in [
            "git switch -c feature",
            "git switch -C feature",
            "git switch -c feature origin/main",
            "git -C repo switch -c feature",
            "git --no-pager switch -c feature",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Unknown, "{command}");
            assert_ne!(
                super::super::classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
    }

    #[test]
    fn a_git_config_override_before_the_subcommand_stays_dangerous() {
        for command in [
            "git -c core.hooksPath=/dev/null switch -c feature",
            "git -c core.sshCommand=./evil fetch",
            "git -c alias.x=!sh x",
            "git -ccore.sshCommand=./evil fetch",
            "git -C repo -c core.pager=sh log",
            "git --config=core.sshCommand=./evil fetch",
            "git --config core.sshCommand=./evil fetch",
            "git --config-env=core.sshCommand=EVIL fetch",
            "git -C -c status",
            // Other subcommands keep the rating `-c` always had.
            "git log -c",
            "git commit -c HEAD",
            "git branch -c old new",
            // Creating a branch does not excuse discarding work with it.
            "git switch -c feature --force",
            "git switch -fc feature",
        ] {
            assert_eq!(
                super::super::classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
    }

    /// CLI-GLOB-WORD-RATED-SAFE-01: an unquoted glob that starts with a
    /// wildcard expands to a file named `--pre=sh` when the folder holds one,
    /// so it can be the option and the command is not Safe.
    #[test]
    fn a_wildcard_word_that_could_expand_to_an_option_is_never_safe() {
        for command in [
            "rg TODO *",
            "rg TODO ?",
            "rg TODO [a-z]*",
            "rg TODO ?.rs",
            "find *",
            "find . -name x *",
            "base64 *",
            "sed -n 5p *",
            "sed -n 5p ?",
            "sed -n 5p [a-z]*",
            "sort *",
            "tree *",
        ] {
            assert_ne!(
                super::super::classify_command(command),
                CommandSafety::Safe,
                "{command}"
            );
        }
        assert_eq!(classify_rg("rg TODO *"), CommandSafety::Unknown);
        assert_eq!(classify_find("find *"), CommandSafety::Unknown);
        assert_eq!(classify_base64("base64 *"), CommandSafety::Unknown);
        assert_eq!(classify_sed("sed -n 5p *"), CommandSafety::Unknown);
    }

    /// The same words are harmless when quoted, escaped, or when they start
    /// with a literal path, because none of those can start an option.
    #[test]
    fn a_quoted_or_path_led_glob_stays_safe() {
        for command in [
            "rg TODO src/*.rs",
            "rg TODO './*'",
            "rg TODO \\*",
            "rg TODO \"*\"",
            "find . -name '*.rs'",
            "find src/* -type f",
            "base64 src/*.bin",
            "sed -n 5p src/*.rs",
            "sort src/*.txt",
            "tree src/*",
        ] {
            assert_eq!(
                super::super::classify_command(command),
                CommandSafety::Safe,
                "{command}"
            );
        }
    }

    /// The wildcard word reaches a program that runs another one by option
    /// even through a pipe, where the earlier segment is Safe.
    #[test]
    fn a_wildcard_word_after_a_pipe_is_still_judged() {
        assert_ne!(
            super::super::classify_command("echo x | rg TODO *"),
            CommandSafety::Safe
        );
        assert_ne!(
            super::super::classify_command("echo x | xargs *"),
            CommandSafety::Safe
        );
    }

    fn classified(command: &str) -> CommandSafety {
        super::super::classify_command(command)
    }

    /// CLI-GIT-SWITCH-CREATE-HIGH-01 review round 2: a word before the
    /// subcommand that the shell drops, splits or never hands to git as
    /// written lets the next word be read as a different option, so `switch`
    /// becomes the value of a global option and `-c` is git's config override.
    #[test]
    fn a_global_option_word_the_shell_can_drop_never_unlocks_switch_create() {
        for command in [
            "git --namespace $UNSET switch -c alias.zz='!sh -c x' zz",
            "git --work-tree $UNSET switch -c core.sshCommand=./x fetch",
            "git --git-dir $UNSET switch -c core.sshCommand=./x fetch",
            "git -C $UNSET switch -c core.sshCommand=./x fetch",
            "git -C$UNSET switch -c core.sshCommand=./x fetch",
            "git -C${X:-} switch -c core.sshCommand=./x fetch",
            "git -C$(true) switch -c core.sshCommand=./x fetch",
            "git -C`true` switch -c core.sshCommand=./x fetch",
            "git -C* switch -c core.sshCommand=./x fetch",
            "git -Cswitch -c core.sshCommand=./x fetch",
            "git --namespace \"$@\" switch -c core.sshCommand=./x fetch",
            "git --namespace ${A[@]} switch -c core.sshCommand=./x fetch",
            "git --namespace $UNSET status reset --hard",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
    }

    /// A quoted expansion is one word whatever it holds, so it cannot shift
    /// the subcommand; the line still never rates Safe because of the `$`.
    #[test]
    fn a_quoted_directory_value_keeps_the_ordinary_git_verdicts() {
        assert_eq!(classified("git -C \"$DIR\" status"), CommandSafety::Unknown);
        assert_eq!(
            classified("git -C \"$DIR\" switch -c feature"),
            CommandSafety::Unknown
        );
        assert_eq!(
            classified("git -C \"$DIR\" -c core.sshCommand=./x fetch"),
            CommandSafety::Dangerous
        );
    }

    /// CLI-GLOB-WORD-RATED-SAFE-01 review round 2: git reads `--output=FILE`
    /// from a word the shell expands from a file name, so a wildcard-led word
    /// before `--` is not read-only.
    #[test]
    fn a_wildcard_word_before_the_path_separator_makes_git_log_diff_show_unknown() {
        for command in [
            "git log -1 --format=%s *",
            "git diff *",
            "git show ?",
            "git log [a-z]*",
            "git log $'--output=x'",
        ] {
            assert_ne!(classify_git(command), CommandSafety::Safe, "{command}");
            assert_ne!(classified(command), CommandSafety::Safe, "{command}");
        }
        for command in [
            "git log -- *",
            "git log -1 -- *.rs",
            "git log src/*.rs",
            "git diff 'a*'",
            "git log --format=%s",
            "git diff --staged",
            "git status",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Safe, "{command}");
        }
    }

    /// CLI-RM-MV-QUOTED-FLAG-01 review round 2: a force flag the shell
    /// composes at run time is the flag it spells, and an option-capable word
    /// is rated like one.
    #[test]
    fn an_rm_word_the_shell_composes_is_rated_like_a_force_flag() {
        for command in [
            "rm $(echo -rf) dir",
            "rm `echo -f` x",
            "rm $'-rf' d",
            "rm -r$'\\146' d",
            "rm -$'rf' d",
            "rm {-rf,d}",
            "rm $FLAGS d",
            "rm \"$FLAGS\" d",
            "rm -r\"$X\" d",
            "rm *",
        ] {
            assert_eq!(classify_rm(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
        // A word that starts with a literal path cannot be an option.
        for command in ["rm file", "rm -r dir", "rm src/*.tmp", "rm dir/$X"] {
            assert_eq!(classify_rm(command), CommandSafety::Unknown, "{command}");
        }
    }

    /// CLI-QUOTED-FLAG-SPELLINGS-01: the spellings that hide an option from a
    /// plain split are decoded the way the shell does before git reads them.
    #[test]
    fn git_reads_an_ansi_c_or_brace_spelled_config_override() {
        for command in [
            "git -$'c' core.sshCommand=./x fetch",
            "git $'-c' core.sshCommand=./x fetch",
            "git $'-c'core.sshCommand=./x fetch",
            "git $'\\x2dc' core.sshCommand=./x fetch",
            "git {-c,core.sshCommand=./x,fetch}",
            "git $\"-c\" core.sshCommand=./x fetch",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
    }

    /// CLI-RM-MV-QUOTED-FLAG-01 review round 2: the system path is judged
    /// after the shell decodes, normalises and expands it, and wherever the
    /// word stands.
    #[test]
    fn an_mv_into_a_system_path_is_dangerous_however_it_is_spelled() {
        for command in [
            "mv x $'/etc/hosts'",
            "mv x $'\\x2fetc/hosts'",
            "mv x /etc/hosts 2>&1",
            "mv x /etc/hosts > /dev/null",
            "mv -t /etc x",
            "mv --target-directory=/etc x",
            "mv --target-directory /etc x",
            "mv -vt /etc x",
            "mv x /e?c/hosts",
            "mv x /[e]tc/hosts",
            "mv x //etc/hosts",
            "mv x /tmp/../etc/hosts",
            "mv x /./etc/hosts",
            "mv x /etc/",
            "mv /etc/hosts backup",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
        for command in [
            "mv a b",
            "mv a 'b c'",
            "mv x /tmp/etc/hosts",
            "mv x ./etc/hosts",
            "mv x /e?x/hosts",
            "mv -v a b 2>&1",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Unknown, "{command}");
        }
    }

    /// CLI-GIT-ABBREVIATED-FLAG-01: git takes any unambiguous prefix of a long
    /// option, so the discarding spellings are matched by prefix.
    #[test]
    fn an_abbreviated_long_flag_that_discards_work_is_dangerous() {
        for command in [
            "git reset --har",
            "git reset --ha HEAD~1",
            "git reset HEAD~1 --hard",
            "git clean --forc",
            "git clean -d --for",
            "git switch --discard main",
            "git switch --forc main",
            "git branch --delete --forc x",
            "git branch --del --for x",
            "git checkout --forc main",
            "git restore --staged --work .",
            "git restore --staged --worktr .",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
        // Options that merely start with the same letters stay what they were.
        for command in [
            "git reset --soft HEAD~1",
            "git reset --mixed",
            "git restore --staged file",
            "git switch feature",
            "git branch --list",
        ] {
            assert_ne!(classify_git(command), CommandSafety::Dangerous, "{command}");
        }
    }

    /// `git switch -C` force-resets an existing branch: commits only that
    /// branch held leave it and are recoverable from the reflog alone. It is
    /// rated like `git branch -f`, a question, never an auto-approval.
    #[test]
    fn git_switch_force_create_is_asked_about_like_branch_force() {
        assert_eq!(
            classify_git("git switch -C main HEAD~5"),
            CommandSafety::Unknown
        );
        assert_eq!(
            classify_git("git branch -f main HEAD~5"),
            CommandSafety::Unknown
        );
        assert_eq!(
            classified("git switch -C main HEAD~5"),
            CommandSafety::Unknown
        );
    }

    /// CLI-GIT-SWITCH-CREATE-EMPTY-ARGV-01: a quoted `"$@"`-style expansion
    /// comes out as no word when there are no arguments, in every spelling of
    /// the parameter, so the option before it takes `switch` as its value and
    /// `-c` is git's config override.
    #[test]
    fn a_quoted_expansion_that_comes_out_as_no_word_never_unlocks_switch_create() {
        for option in ["--namespace", "-C", "--git-dir", "--work-tree"] {
            for expansion in [
                "\"${@}\"",
                "\"${@#x}\"",
                "\"${@%x}\"",
                "\"${@/x/y}\"",
                "\"${@:+z}\"",
                "\"${@:1}\"",
                "\"${arr[@]}\"",
                "\"${arr[@]:+z}\"",
                "\"${!prefix@}\"",
            ] {
                let command = format!("git {option} {expansion} switch -c alias.zz='!rm x' zz");
                assert_eq!(
                    classify_git(&command),
                    CommandSafety::Dangerous,
                    "{command}"
                );
                assert_eq!(classified(&command), CommandSafety::Dangerous, "{command}");
            }
        }
        // A quoted expansion that is one word whatever it holds does not move
        // the subcommand, so the create flag keeps its rating.
        assert_eq!(
            classified("git -C \"${DIR}\" switch -c feature"),
            CommandSafety::Unknown
        );
        assert_eq!(
            classified("git -C \"${DIR:-.}\" switch -c feature"),
            CommandSafety::Unknown
        );
    }

    /// A word before the subcommand that the shell may drop is only Dangerous
    /// when dropping it changes what git runs; `git -C $PWD status` stays the
    /// question it always was.
    #[test]
    fn a_droppable_directory_word_is_dangerous_only_when_dropping_it_changes_the_command() {
        for command in [
            "git -C $PWD status",
            "git -C $REPO log",
            "git --git-dir=$GIT_DIR log",
            "git -C $(pwd) log",
            "git -C \"$@\" log -1",
            "git -C $DIR diff --stat",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Unknown, "{command}");
        }
        for command in [
            "git -C $DIR log -c alias.x='!sh' x",
            "git -C $DIR reset --hard",
            "git -C $DIR push --force",
            "git -C $UNSET status reset --hard",
            "git -C $UNSET log push --force",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Dangerous, "{command}");
        }
    }

    /// A brace list or variable that spells a flag which discards work is that
    /// flag: the words are read after the shell expands them.
    #[test]
    fn a_brace_or_variable_flag_that_discards_work_is_dangerous() {
        for command in [
            "git reset --{hard,}",
            "git reset {--hard,}",
            "git push {--force,} origin main",
            // Spelled with a brace list, a config override is the one it spells
            // (`log -c` is rated like the global `-c`, whichever way written).
            "git log {-c,x}",
            "git push origin {+main,}",
            "git clean {-fdx,}",
            "git checkout {-f,} main",
            "git branch {-D,} topic",
            "M=--hard; git reset $M",
            "git reset $M",
            "git reset \"$M\"",
            "git clean $FLAGS",
            "git checkout $OPT main",
            "git push $OPT origin main",
        ] {
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
        for command in [
            "git reset --soft HEAD~1",
            "git reset -- $FILE",
            "git switch -c \"$NAME\"",
            "git checkout -b \"$NAME\"",
            "git stash push -m \"$MSG\"",
            "git clean -e \"$PATTERN\" -n",
            "git checkout feature",
            "git push origin main",
            "git log $REV",
        ] {
            assert_ne!(classified(command), CommandSafety::Dangerous, "{command}");
        }
    }

    /// `--git-dir` and `--work-tree` read another repository's configuration,
    /// which can name a program to run, and `--exec-path=` swaps the programs
    /// git runs: a read-only subcommand is no longer read-only.
    #[test]
    fn pointing_git_at_another_repository_is_never_a_free_read() {
        for command in [
            "git --git-dir=vendor/evil diff a b",
            "git --git-dir vendor/evil status",
            "git --work-tree=vendor/evil status",
            "git --work-tree vendor/evil log",
            // `-C`, `--namespace` and `--bare` point git elsewhere too (S-F43
            // of the security scan).
            "git -C src status",
            "git -Csrc status",
            "git --namespace ns status",
            "git --bare log",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Unknown, "{command}");
        }
        for command in [
            "git --exec-path=./x status",
            "git --exec-path=/tmp/x log",
            "git -C . --exec-path=./x diff",
        ] {
            assert_eq!(classify_git(command), CommandSafety::Dangerous, "{command}");
        }
        assert_eq!(classify_git("git --no-pager log"), CommandSafety::Safe);
    }

    /// CLI-RM-MV-QUOTED-FLAG-01 over-blocking: a word only counts as a hidden
    /// force flag where options are still read and where it can matter.
    #[test]
    fn an_rm_of_named_files_or_a_harmless_glob_is_asked_about_not_blocked() {
        for command in [
            "rm *.log",
            "rm *.o",
            "rm *.orig",
            "rm src/*",
            "rm -- *.log",
            "rm -- \"$f\"",
            "rm -- $f",
            "rm \"$TMPFILE\"",
            "rm -r \"$dir\"",
            "rm -v \"$f\"",
            "rm -r *.o",
        ] {
            assert_eq!(classify_rm(command), CommandSafety::Unknown, "{command}");
            assert_eq!(classified(command), CommandSafety::Unknown, "{command}");
        }
    }

    /// The same words are Dangerous where they can be the flag with something
    /// left for it to act on.
    #[test]
    fn an_rm_word_that_can_be_a_force_flag_with_an_operand_left_is_dangerous() {
        for command in [
            "rm *",
            "rm -r *",
            "rm -- -f x",
            "rm -*",
            "rm *f",
            "rm ?f dir",
            "rm [a-z]* dir",
            "rm $f",
            "rm -r $f",
            "rm \"$FLAGS\" dir",
            "rm \"$a\" \"$b\"",
            "rm -r\"$X\" d",
            "rm {-rf,d}",
        ] {
            assert_eq!(classify_rm(command), CommandSafety::Dangerous, "{command}");
        }
    }

    /// `glob_may_match_an_option_name`: a name made of option letters, so `.`,
    /// `/` and digits rule a pattern out.
    #[test]
    fn a_glob_pattern_matches_an_option_name_only_when_it_can_be_made_of_option_letters() {
        let word = |text: &str| {
            read_simple_command(text)
                .unwrap()
                .words
                .into_iter()
                .next()
                .unwrap()
        };
        for pattern in ["*", "-*", "?", "*f", "?f", "--*", "[a-z]*", "-r*", "*-*"] {
            assert!(word(pattern).glob_may_match_an_option_name(), "{pattern}");
        }
        for pattern in ["*.log", "*.o", "f*", "src/*", "*/x", "*1", ".*", "a?"] {
            assert!(!word(pattern).glob_may_match_an_option_name(), "{pattern}");
        }
    }

    /// CLI-RM-MV-QUOTED-FLAG-01 over-blocking: `mv` out of a path under
    /// `$HOME`/`$PWD` or the per-user temp folder is not a change to the system.
    #[test]
    fn an_mv_under_a_home_directory_variable_or_the_user_temp_folder_is_not_a_system_move() {
        for command in [
            "mv x $HOME/bin/x",
            "mv \"$PWD/bin/tool\" x",
            "mv ${HOME}/etc/x y",
            "mv /var/folders/xy/T/out ./out",
            "mv /private/var/folders/xy/T/out ./out",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Unknown, "{command}");
        }
        for command in [
            "mv x $UNSET/etc/hosts",
            "mv x \"$UNSET/bin/x\"",
            "mv x /var/log/syslog",
            "mv x /private/etc/hosts",
            "mv x \"$TMPDIR/usr/x\"",
            "mv x $OLDPWD/etc/x",
            "mv /var/folders/../log/x y",
            "mv x /private/../etc/hosts",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Dangerous, "{command}");
        }
    }

    /// `mv a b > /etc/hosts` truncates the file the redirection names, so a
    /// redirection into a system path counts like a word that names one; the
    /// devices every script writes to do not.
    #[test]
    fn an_mv_redirected_into_a_system_path_is_dangerous_and_one_to_dev_null_is_not() {
        for command in [
            "mv a b > /etc/hosts",
            "mv a b >> /etc/hosts",
            "mv a b 2> /var/log/x",
            "mv a b > $UNSET/etc/hosts",
            "mv a b > /e?c/hosts",
            "mv a b < c > /etc/hosts",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
        for command in [
            "mv a b > /dev/null",
            "mv a b 2> /dev/null",
            "mv a b 2>&1",
            "mv a b >&2",
            "mv a b > out.txt",
            "mv a b > /var/folders/xy/T/out",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Unknown, "{command}");
        }
        // Other programs keep the verdict they had: a redirection into a system
        // path is not rated by the program that writes it (CLI-REDIRECT-SYSTEM-PATH-UNKNOWN-01).
        assert_eq!(classified("echo x > /etc/hosts"), CommandSafety::Unknown);
    }

    /// A construct the word reader cannot place (a stray `)`) hides the words
    /// after it from the reader, so the line is also read as plain words and
    /// is as bad as the worse reading.
    #[test]
    fn a_word_the_reader_cannot_place_does_not_hide_the_words_after_it() {
        assert_eq!(
            classify_git("git reset HEAD )x --hard"),
            CommandSafety::Dangerous
        );
        assert_eq!(
            classified("git reset HEAD )x --hard"),
            CommandSafety::Dangerous
        );
        for command in ["mv x ) /etc/hosts", "mv x ) y /bin/../lib/x"] {
            assert_eq!(classify_mv(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
        // A path that is only a variable and a slash is that directory, not the root.
        for command in [
            "mv x \"$DIR\"/",
            "mv x $OUT/",
            "mv x \"$DIR/\"",
            "mv x $HOME/y",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Unknown, "{command}");
        }
    }

    /// `..` is resolved textually, but a directory that is a link takes the
    /// path elsewhere: `/bin` is `/usr/bin` on a system with merged `/usr`,
    /// `/etc` is `/private/etc` on macOS. A path is a system path when it is
    /// one as written or once resolved.
    #[test]
    fn an_mv_path_that_climbs_out_of_a_system_link_is_still_a_system_path() {
        for command in [
            "mv x /bin/../lib/libc.so.6",
            "mv /bin/../share /tmp/x",
            "mv /sbin/../lib/systemd /tmp/x",
            "mv x /opt/../..",
            "mv x /etc/..",
            "mv x /sbin/..",
            "mv x /usr/../tmp/x",
            "mv x /bin/../tmp/x",
            "mv x /lib/../tmp/x",
            "mv x /usr/bin/../../etc/x",
            "mv x /etc/../etc/x",
            "mv x //bin/../lib/libc.so.6",
            "mv x /./etc/..",
            "mv -t /bin/../lib x",
            "mv --target-directory=/bin/../lib x",
            "mv -vt/bin/../lib x",
            "mv /bin/../lib/libc.so.6 /tmp/x",
            "mv x /bin/../l?b/libc.so.6",
            // Resolved: the climb out of a plain directory.
            "mv x /tmp/../etc/hosts",
            "mv x /var/folders/../../etc/hosts",
            "mv x /var/folders/zz/../../..",
            // The root and the directories merged usr and macOS link.
            "mv x /",
            "mv x //",
            "mv x /lib/libc.so.6",
            "mv x /lib64/ld-linux-x86-64.so.2",
            "mv x /lib6*/ld.so",
            "mv x /private/var/db/x",
            "mv x /private/etc/hosts",
            // A write through a redirection is a write to the same place.
            "mv x y > /bin/../lib/x",
            "mv x y > /dev/../etc/hosts",
            "mv x y > /bin/../dev/null",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Dangerous, "{command}");
            assert_eq!(classified(command), CommandSafety::Dangerous, "{command}");
        }
        // The per-user temporary folders of macOS and ordinary paths stay a
        // question.
        for command in [
            "mv x /var/folders/zz/T/x",
            "mv x /private/var/folders/zz/x",
            "mv /var/folders/zz/T/x ./x",
            "mv x /tmp/x",
            "mv x /private/tmp/x",
            "mv x /home/u/libs/x",
            "mv x ~/x",
            "mv x y > /dev/null",
            "mv x y 2> /dev/null",
        ] {
            assert_eq!(classify_mv(command), CommandSafety::Unknown, "{command}");
        }
    }

    fn argv(line: &str) -> Vec<String> {
        shlex::split(line).expect("test line tokenises")
    }

    fn classify(line: &str) -> CommandSafety {
        super::super::classify_command(line)
    }

    // The tests below were written against the argv classifiers of the
    // security-scan branch; they rate the same lines through the whole
    // classifier, which is the stricter reading, beside the tests of the
    // string classifiers above.

    #[test]
    fn classify_sed_accepts_balanced_quoted_print_through_the_whole_classifier() {
        assert_eq!(classify("sed -n '$p' file.txt"), CommandSafety::Safe);
        assert_eq!(classify("sed -n \"5p\" file.txt"), CommandSafety::Safe);
        assert_eq!(classify("sed -n 5p file.txt"), CommandSafety::Safe);
    }

    #[test]
    fn classify_sed_rejects_unaccounted_trailing_arguments_through_the_whole_classifier() {
        // Redirection riding along on the safe print pattern is an arbitrary
        // file write, not a read.
        assert_eq!(
            classify("sed -n 1,999p secrets.yml > .github/workflows/ci.yml"),
            CommandSafety::Unknown
        );
        assert_eq!(
            classify("sed -n 5p file.txt >> /tmp/exfil"),
            CommandSafety::Unknown
        );
        // Extra flags after the print expression can edit in place or write out.
        assert_eq!(classify("sed -n 5p -i file.txt"), CommandSafety::Unknown);
        assert_eq!(
            classify("sed -n 5p file.txt -e 1w /tmp/out"),
            CommandSafety::Unknown
        );
        // Command substitution in an operand must prompt.
        assert_eq!(classify("sed -n 5p $(cat target)"), CommandSafety::Unknown);
        // Plain file operands stay safe.
        assert_eq!(classify("sed -n 5p a.txt b.txt"), CommandSafety::Safe);
    }

    #[test]
    fn dangerous_options_match_attached_value_spellings_through_the_whole_classifier() {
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
            classify_rg("rg --pre-glob '*.log' pattern"),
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
    fn classify_sed_rejects_mixed_quote_expression_through_the_whole_classifier() {
        // `'5p"` must NOT be normalized into a "safe" print pattern by asymmetric
        // quote trimming, it falls through to Unknown (which prompts the user).
        assert_eq!(classify("sed -n '5p\" file.txt"), CommandSafety::Unknown);
        assert_eq!(classify("sed -n \"5p' file.txt"), CommandSafety::Unknown);
    }

    /// CLI-FIND-QUOTED-FLAG-SAFE-01: the flag is judged after the shell removes
    /// its quotes, so quoting, escaping or splitting it does not make it a name.
    #[test]
    fn a_quoted_escaped_or_split_find_action_is_dangerous_through_the_whole_classifier() {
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
            assert_eq!(classify(command), CommandSafety::Dangerous, "{command}");
        }
    }

    #[test]
    fn find_without_an_action_stays_safe_and_an_unreadable_one_is_not_through_the_whole_classifier()
    {
        for command in [
            "find . -name '*.rs'",
            "find src -type f -name \"*.tmp\"",
            "find . -executable",
        ] {
            assert_eq!(classify(command), CommandSafety::Safe, "{command}");
        }
        // An unterminated quote is not words the shell would pass on.
        assert_ne!(classify("find . -name 'unfinished"), CommandSafety::Safe);
    }

    /// A flag spelled by the shell at run time is not one this classifier can
    /// read, so it is not cleared either.
    #[test]
    fn a_flag_the_shell_composes_at_run_time_is_never_safe_through_the_whole_classifier() {
        for command in [
            "find . $'-delete'",
            "find . -{delete,print}",
            "find . \"$FLAG\"",
            "rg $'--pre' sh pattern",
            "rg \"$FLAG\" pattern",
            "base64 $'-o' out in",
            "base64 -{o,d} out in",
        ] {
            assert_ne!(classify(command), CommandSafety::Safe, "{command}");
        }
        // A glob or a quoted brace cannot start an option.
        assert_eq!(classify("find . -name '*.{rs,toml}'"), CommandSafety::Safe);
        assert_eq!(classify("rg pattern src/*.rs"), CommandSafety::Safe);
    }

    /// CLI-RG-QUOTED-PRE-SAFE-01
    #[test]
    fn a_quoted_escaped_or_clustered_ripgrep_option_that_runs_a_program_is_dangerous_through_the_whole_classifier(
    ) {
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
            assert_eq!(classify(command), CommandSafety::Dangerous, "{command}");
        }
        for command in [
            "rg pattern src",
            "rg -n -g '*.z' pattern",
            "rg -A3 -B3 pattern",
            "rg --pre-glob '*.log' pattern",
        ] {
            assert_eq!(classify(command), CommandSafety::Safe, "{command}");
        }
    }

    /// CLI-BASE64-QUOTED-OUTPUT-SAFE-01
    #[test]
    fn a_quoted_or_clustered_base64_output_option_is_dangerous_through_the_whole_classifier() {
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
            assert_eq!(classify(command), CommandSafety::Dangerous, "{command}");
        }
        for command in ["base64 in", "base64 -d in", "base64 -w0 in", "base64 -D in"] {
            assert_eq!(classify(command), CommandSafety::Safe, "{command}");
        }
    }

    /// CLI-SED-QUOTED-EDIT-SAFE-01: a quoted `-i`, `-e` or `--in-place` is the
    /// flag, not a file named with a quote in front of it.
    #[test]
    fn a_quoted_sed_flag_after_the_print_is_not_a_file_name_through_the_whole_classifier() {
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
            assert_ne!(classify(command), CommandSafety::Safe, "{command}");
        }
        for command in [
            "sed -n '5p' 'my file.txt'",
            "sed -n \"1,5p\" a.txt b.txt",
            "sed -n '$p' file.txt",
        ] {
            assert_eq!(classify(command), CommandSafety::Safe, "{command}");
        }
    }

    /// The same whitespace split sat in the neighbours of find, rg, base64 and
    /// sed that can also answer Safe.
    #[test]
    fn a_quoted_option_of_sort_tree_and_ip_is_read_as_the_option_it_is_through_the_whole_classifier(
    ) {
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
            assert_ne!(classify(command), CommandSafety::Safe, "{command}");
        }
        for command in ["sort in", "tree -L 2", "ip addr show", "uniq in"] {
            assert_eq!(classify(command), CommandSafety::Safe, "{command}");
        }
    }

    #[test]
    fn an_option_matches_in_every_spelling_its_parser_accepts() {
        for (word, option) in [
            ("-o", "-o"),
            ("-ofile", "-o"),
            ("-do", "-o"),
            ("--output", "--output"),
            ("--output=x", "--output"),
            ("--outp", "--output"),
            ("--outp=x", "--output"),
            ("--to-comm=sh", "--to-command"),
            ("-exec", "-exec"),
            ("-TT", "-TT"),
            ("-TT=x", "-TT"),
        ] {
            assert!(matches_option(word, option), "`{word}` sets `{option}`");
        }
        for (word, option) in [
            ("-executable", "-exec"),
            ("-execdir", "-exec"),
            ("--pre-glob", "--pre"),
            ("--output", "-o"),
            ("--", "--output"),
            ("-", "-o"),
            ("o", "-o"),
            ("--no-verify-signatures", "--no-verify"),
            ("-TTx", "-TT"),
        ] {
            assert!(
                !matches_option(word, option),
                "`{word}` does not set `{option}`"
            );
        }
        assert!(has_option(&argv("find -- . -delete"), &["-delete"]));
    }

    #[test]
    fn git_reports_where_its_subcommand_is_and_whether_it_points_elsewhere() {
        assert_eq!(git_subcommand_at(&argv("status")), Some((0, false)));
        assert_eq!(git_subcommand_at(&argv("--no-pager log")), Some((1, false)));
        assert_eq!(git_subcommand_at(&argv("-C x status")), Some((2, true)));
        assert_eq!(git_subcommand_at(&argv("-Cx status")), Some((1, true)));
        assert_eq!(git_subcommand_at(&argv("--git-dir=x log")), Some((1, true)));
        assert_eq!(git_subcommand_at(&argv("--bare log")), Some((1, true)));
        assert_eq!(git_subcommand_at(&argv("-C x")), None);
    }
}
