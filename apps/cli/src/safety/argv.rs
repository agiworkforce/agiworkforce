//! Argv view of a command string, for the executions that do not need a shell.
//!
//! Running `sh -c <string>` hands the whole line to a parser that treats
//! separators, redirection, expansion and globbing as syntax, so every argument
//! the model produced is a place a second command can be smuggled in. Most
//! commands need none of that. When a string is a plain program and its
//! operands, [`parse_simple_command`] returns them as argv and the caller execs
//! the program directly; anything that would behave differently without a shell
//! returns `None` and keeps the `sh -c` path.
//!
//! The words come from the strict reader
//! [`agiworkforce_sandbox_policy::shell_line::plain_commands`], which refuses
//! any character a shell would act on that it cannot model. This path then
//! refuses whatever a launch without a shell would change: a second command,
//! a redirection, a background `&` and a word the shell expands. A false
//! `None` costs nothing but the old path; a false `Some` would change what the
//! command means.

use agiworkforce_sandbox_policy::shell_line::{plain_commands, Connector};

/// Names the shell answers itself, or answers differently from the binary of
/// the same name. `cd` and `export` have no binary to exec at all; `echo -e`
/// and `printf -v` behave one way as a builtin and another as
/// `/bin/echo`/`/usr/bin/printf`. Sending any of these to argv would change
/// what the command does, which is the one thing this path may not do.
const SHELL_BUILTINS: &[&str] = &[
    ":",
    ".",
    "[",
    "alias",
    "bg",
    "bind",
    "break",
    "builtin",
    "caller",
    "cd",
    "command",
    "continue",
    "declare",
    "dirs",
    "disown",
    "echo",
    "enable",
    "eval",
    "exec",
    "exit",
    "export",
    "false",
    "fc",
    "fg",
    "getopts",
    "hash",
    "help",
    "history",
    "jobs",
    "kill",
    "let",
    "local",
    "logout",
    "mapfile",
    "popd",
    "printf",
    "pushd",
    "pwd",
    "read",
    "readarray",
    "readonly",
    "return",
    "set",
    "shift",
    "shopt",
    "source",
    "suspend",
    "test",
    "time",
    "times",
    "trap",
    "true",
    "type",
    "typeset",
    "ulimit",
    "umask",
    "unalias",
    "unset",
    "wait",
];

/// Split a command string into `(program, args)` when a shell would add
/// nothing, otherwise `None`.
pub(crate) fn parse_simple_command(command: &str) -> Option<(String, Vec<String>)> {
    // A line the command classifier does not trust is not launched without a
    // shell either: whitespace the shells and word splitting read differently
    // (also after a backslash and in a comment), and a parenthesis glued to a
    // word, which zsh reads as a glob qualifier.
    if super::has_ambiguous_whitespace(command)
        || !super::segments_with_unreadable_parenthesis(command).is_empty()
    {
        return None;
    }
    let mut commands = plain_commands(command)?;
    if commands.len() != 1 {
        return None;
    }
    let command = commands.remove(0);
    if command.expands() || !command.redirections.is_empty() || command.then != Connector::Sequence
    {
        return None;
    }
    if SHELL_BUILTINS.contains(&super::approval::strip_path(command.program())) {
        return None;
    }
    let mut argv = command.argv;
    let args = argv.split_off(1);
    Some((argv.remove(0), args))
}

/// A leading `NAME=value` word is an environment assignment the shell applies
/// to the command that follows, not a program. bash and zsh also read
/// `NAME+=value` and `NAME[subscript]=value` (`NAME[0]+=value`) as one, and run
/// the command behind it.
pub(crate) fn is_env_assignment(word: &str) -> bool {
    let is_name = |name: &str| {
        !name.is_empty()
            && !name.starts_with(|c: char| c.is_ascii_digit())
            && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    };
    // The first `=` ends the name part; a `[` or `+` after it is part of the
    // value (`A=x[1]`, `A=b+=c`).
    let Some((target, _)) = word.split_once('=') else {
        return false;
    };
    let target = target.strip_suffix('+').unwrap_or(target);
    match target.split_once('[') {
        Some((name, subscript)) => subscript.ends_with(']') && is_name(name),
        None => is_name(target),
    }
}

#[cfg(test)]
mod tests {
    use super::parse_simple_command;

    fn argv(command: &str) -> Option<(String, Vec<String>)> {
        parse_simple_command(command)
    }

    #[test]
    fn a_plain_command_becomes_argv() {
        assert_eq!(
            argv("git status"),
            Some(("git".to_string(), vec!["status".to_string()]))
        );
        assert_eq!(
            argv("  cargo   test  --lib  "),
            Some((
                "cargo".to_string(),
                vec!["test".to_string(), "--lib".to_string()]
            ))
        );
    }

    #[test]
    fn quoted_operands_keep_their_spaces_and_metacharacters_as_data() {
        assert_eq!(
            argv("grep 'foo | bar' src/main.rs"),
            Some((
                "grep".to_string(),
                vec!["foo | bar".to_string(), "src/main.rs".to_string()]
            ))
        );
        assert_eq!(
            argv(r#"basename "a; rm -rf /""#),
            Some(("basename".to_string(), vec!["a; rm -rf /".to_string()]))
        );
    }

    #[test]
    fn a_shell_builtin_keeps_the_shell_that_implements_it() {
        // `cd` has no binary to exec, and `echo -e` means one thing to the
        // builtin and another to /bin/echo.
        for command in [
            "cd src",
            "echo -e hello",
            "/bin/echo hi",
            "export PATH=/usr/bin",
            "source ./env.sh",
            "printf -v out %s x",
            "ulimit -n",
            ": noop",
        ] {
            assert_eq!(argv(command), None, "builtin must stay on sh: {command:?}");
        }
    }

    #[test]
    fn anything_a_shell_would_act_on_stays_on_the_shell_path() {
        for command in [
            "ls | wc -l",
            "make && ./run",
            "echo hi; echo bye",
            "cat < input.txt",
            "echo out > file",
            "echo $HOME",
            "echo `id`",
            "ls *.rs",
            "rm file?.txt",
            "ls dir/[ab]*",
            "cd ~/src",
            "echo a\nrm -rf b",
            "(cd x && ls)",
            "printf 'a\\nb'",
            "FOO=bar ./script",
            "echo 'unterminated",
            "",
            "   ",
            "# only a comment",
            "make &",
            "make 2>&1",
            "make >/dev/null",
            "make\r",
            "find . {-delete,-print}",
            "rg $'--pre=sh' x",
        ] {
            assert_eq!(argv(command), None, "should not be argv: {command:?}");
        }
    }

    #[test]
    fn a_double_quoted_expansion_is_not_treated_as_a_literal() {
        assert_eq!(argv(r#"grep "$SECRET" .env"#), None);
        assert_eq!(argv(r#"grep "a\"b" file"#), None);
        assert_eq!(argv("grep `id` file"), None);
    }

    #[test]
    fn what_the_shell_would_strip_without_changing_the_command_is_read_like_the_shell() {
        assert_eq!(
            argv("cat a\\ b # the file"),
            Some(("cat".to_string(), vec!["a b".to_string()]))
        );
        assert_eq!(
            argv("find . -name x -exec true {} \\;"),
            Some((
                "find".to_string(),
                [".", "-name", "x", "-exec", "true", "{}", ";"]
                    .iter()
                    .map(|word| word.to_string())
                    .collect()
            ))
        );
    }

    /// The strict reader behind a direct launch fails closed at the same
    /// lines the command classifier rates Dangerous: whitespace the shells and
    /// the word splitting read differently, and a parenthesis glued to a word
    /// (a zsh glob qualifier), where the program that runs is not the one the
    /// words show.
    #[test]
    fn a_line_the_shells_read_differently_is_never_launched_directly() {
        for command in [
            "ls\u{a0}x",
            "ls\u{b}x",
            "ls\u{c}x",
            "ls\u{2028}x",
            "ls\u{3000}x",
            "ls x\r",
            "ls\rx",
            "git status\r(N)",
            "git log HEAD(N)",
            "git log *(e:id:)",
            "ls =(id)",
            "ls \\\u{a0}x",
            "ls # \u{a0}",
            "ls #\r",
        ] {
            assert_eq!(argv(command), None, "should not be argv: {command:?}");
        }
    }
}
