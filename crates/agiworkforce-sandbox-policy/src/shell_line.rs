//! The commands a shell line runs, read with a closed grammar so a check that
//! clears a line can rely on knowing exactly what the shell will run.
//!
//! Any reader stays in step with the shell up to the first character the shell
//! treats specially. This one accepts only characters it can model the same way
//! as bash, zsh (with the options a user's snapshot may restore) and dash do,
//! and returns `None` for everything else, so a word it hands back is the word
//! the program receives. A false `None` costs a prompt; a false `Some` would let
//! a check clear a command that is not the one that runs. When a construct is
//! not listed below it is refused, not guessed at.
//!
//! Accepted:
//! - Unquoted words of ASCII letters, digits and `- _ . / , : + @ %`, an `=`
//!   that neither starts the word's text nor follows an `=` or `:`, and the glob and
//!   tilde characters `* ? [ ] ~`, which mark the word as one the shell
//!   expands.
//! - `'…'`, unless a second `'` follows the closing one (zsh's `RC_QUOTES`
//!   reads `'a''b'` as `a'b`).
//! - `"…"` holding no `$`, backquote, or backslash that escapes something
//!   (`\$`, `` \` ``, `\"`, `\\`, backslash-newline); a backslash before any
//!   other character stays in the word (`"a\.b"` is `a\.b`).
//! - A backslash before any character but a newline.
//! - The whole word `{}`, which every shell passes through as written.
//! - Commands joined by `;`, newline, `&`, `&&`, `||` and `|`.
//! - A comment from a `#` that starts a word to the end of its line.
//! - Two redirections that open no file: `[n]>&m` and `[n]>/dev/null` (or
//!   `>>`).
//!
//! Refused (the line returns `None`): any other `$`, backquote, `(`, `)`,
//! `{`, `}`, `<`, `>`, `^`, `!`, a `#` inside a word, a carriage return or
//! other control character, a backslash before a newline, an unquoted
//! non-ASCII character, an unterminated quote, an empty command between
//! operators, a command made only of redirections, and a command whose
//! program word is a reserved word, holds an unquoted `=` (an assignment), is
//! empty, or is one the shell expands.

/// What follows a command: the operator written after it, or the end of the
/// line, which reads like `;`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Connector {
    /// `;`, a newline or the end of the line.
    Sequence,
    /// `&`: the command runs in the background and the next one starts at once.
    Background,
    /// `&&`.
    And,
    /// `||`.
    Or,
    /// `|`: the next command reads this one's output.
    Pipe,
}

/// A redirection that opens no file and so cannot write one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Redirection {
    /// `[fd]>&target`: `fd` becomes a copy of `target` (`2>&1`).
    Duplicate { fd: u32, target: u32 },
    /// `[fd]>/dev/null` or `[fd]>>/dev/null`: the output is thrown away.
    Discard { fd: u32 },
}

/// One simple command of a line, as the program will receive it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlainCommand {
    /// The words after quote removal, program first. Never empty, and the
    /// program word is never empty, reserved, an assignment or expanded.
    pub argv: Vec<String>,
    /// For each word of `argv`, whether it holds an unquoted `* ? [ ] ~`
    /// that the shell may replace with file names or a home directory before
    /// the program runs. Such a word's text in `argv` is as written, not what
    /// the program receives.
    pub words_expand: Vec<bool>,
    /// The redirections written in the command, in order. They are not in
    /// `argv`.
    pub redirections: Vec<Redirection>,
    /// True when the previous command's output is piped into this one.
    pub reads_a_pipe: bool,
    /// The operator written after this command.
    pub then: Connector,
}

impl PlainCommand {
    /// The program word as written, after quote removal.
    pub fn program(&self) -> &str {
        &self.argv[0]
    }

    /// The words after the program.
    pub fn args(&self) -> &[String] {
        &self.argv[1..]
    }

    /// True when any word is one the shell expands, so the operands the
    /// program receives are decided when it runs.
    pub fn expands(&self) -> bool {
        self.words_expand.iter().any(|expands| *expands)
    }
}

/// Every simple command `line` runs, in order, or `None` when the line holds
/// anything this reader does not model (see the module documentation). A line
/// that is blank or only comments runs nothing and returns `Some` of an empty
/// list, so a caller asking "does every command pass" must decide what an
/// empty line means to it.
pub fn plain_commands(line: &str) -> Option<Vec<PlainCommand>> {
    if line
        .chars()
        .any(|ch| ch.is_control() && !matches!(ch, '\t' | '\n'))
    {
        return None;
    }
    let tokens = lex(&line.chars().collect::<Vec<char>>())?;
    parse(tokens)
}

/// Whether a word can begin right after this unquoted, unescaped character,
/// which is where an unquoted `#` opens a comment (POSIX token rule 9). The
/// CLI's lenient splitters keep the same rule in `safety::a_word_may_start_after`;
/// this crate cannot depend on the CLI, so the two must be changed together.
pub fn a_word_may_start_after(ch: char) -> bool {
    matches!(
        ch,
        ' ' | '\t' | '\n' | ';' | '|' | '&' | '(' | ')' | '<' | '>'
    )
}

/// Words that open or close a compound command, or change how the next
/// command runs, in bash, zsh or dash. In command position none is a program.
const RESERVED_WORDS: &[&str] = &[
    "!",
    "[[",
    "]]",
    "{",
    "}",
    "case",
    "coproc",
    "do",
    "done",
    "elif",
    "else",
    "end",
    "esac",
    "fi",
    "for",
    "foreach",
    "function",
    "if",
    "in",
    "nocorrect",
    "noglob",
    "repeat",
    "select",
    "then",
    "time",
    "until",
    "while",
];

#[derive(Debug)]
struct Word {
    text: String,
    expands: bool,
    unquoted_equals: bool,
}

#[derive(Debug)]
enum Token {
    Word(Word),
    Redirect(Redirection),
    Connector(Connector),
    Newline,
}

fn lex(chars: &[char]) -> Option<Vec<Token>> {
    let mut tokens = Vec::new();
    let mut index = 0;
    while let Some(&ch) = chars.get(index) {
        match ch {
            ' ' | '\t' => index += 1,
            '\n' => {
                tokens.push(Token::Newline);
                index += 1;
            }
            ';' => {
                // `;;` and `;&` end `case` arms; anywhere else they are errors.
                if matches!(chars.get(index + 1), Some(';' | '&')) {
                    return None;
                }
                tokens.push(Token::Connector(Connector::Sequence));
                index += 1;
            }
            '&' => match chars.get(index + 1) {
                Some('&') => {
                    tokens.push(Token::Connector(Connector::And));
                    index += 2;
                }
                // bash reads `&>` as a redirection, dash as `&` then `>`.
                Some('>') => return None,
                _ => {
                    tokens.push(Token::Connector(Connector::Background));
                    index += 1;
                }
            },
            '|' => match chars.get(index + 1) {
                Some('|') => {
                    tokens.push(Token::Connector(Connector::Or));
                    index += 2;
                }
                // `|&` pipes stderr too in bash and zsh; dash reads `|` then `&`.
                Some('&') => return None,
                _ => {
                    tokens.push(Token::Connector(Connector::Pipe));
                    index += 1;
                }
            },
            // Only reached where no word has started, which every caller of
            // this loop guarantees: a word is read to its end in one call.
            '#' if index == 0 || a_word_may_start_after(chars[index - 1]) => {
                while chars.get(index).is_some_and(|ch| *ch != '\n') {
                    index += 1;
                }
            }
            '>' => tokens.push(Token::Redirect(read_redirection(chars, &mut index, 1)?)),
            _ => {
                let (word, fd_digits) = read_word(chars, &mut index)?;
                if chars.get(index) == Some(&'>') {
                    // `2>&1`: digits written right before the operator name a
                    // descriptor; any other word before it is an argument.
                    if fd_digits {
                        let fd = word.text.parse().ok()?;
                        tokens.push(Token::Redirect(read_redirection(chars, &mut index, fd)?));
                        continue;
                    }
                    tokens.push(Token::Word(word));
                    tokens.push(Token::Redirect(read_redirection(chars, &mut index, 1)?));
                    continue;
                }
                tokens.push(Token::Word(word));
            }
        }
    }
    Some(tokens)
}

/// True for a character that ends a word without being part of it.
fn ends_a_word(ch: Option<&char>) -> bool {
    matches!(ch, None | Some(' ' | '\t' | '\n' | ';' | '|' | '&'))
}

fn is_literal(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.' | '/' | ',' | ':' | '+' | '@' | '%')
}

/// Read one word from `index` to its end. The flag is true when the word is
/// only unquoted digits, which names a descriptor when `>` follows at once.
fn read_word(chars: &[char], index: &mut usize) -> Option<(Word, bool)> {
    let mut word = Word {
        text: String::new(),
        expands: false,
        unquoted_equals: false,
    };
    let start = *index;
    let mut fd_digits = true;

    if chars.get(start) == Some(&'{') {
        // `{}` (a `find` placeholder) is the only brace a shell leaves alone
        // in every mode; zsh's `BRACE_CCL` expands even `{ab}`.
        if chars.get(start + 1) == Some(&'}') && ends_a_word(chars.get(start + 2)) {
            word.text.push_str("{}");
            *index = start + 2;
            return Some((word, false));
        }
        return None;
    }

    while !ends_a_word(chars.get(*index)) && chars.get(*index) != Some(&'>') {
        let ch = chars[*index];
        match ch {
            '\'' => {
                let close = *index + 1 + chars[*index + 1..].iter().position(|c| *c == '\'')?;
                if chars.get(close + 1) == Some(&'\'') {
                    return None;
                }
                word.text.extend(&chars[*index + 1..close]);
                *index = close + 1;
            }
            '"' => {
                let close = *index + 1 + chars[*index + 1..].iter().position(|c| *c == '"')?;
                let inner = &chars[*index + 1..close];
                if inner.iter().any(|c| matches!(c, '$' | '`')) {
                    return None;
                }
                // Inside double quotes a backslash escapes only `$`, a
                // backquote, `"`, `\` and a newline; before anything else it
                // stays in the word. A `\` that ends `inner` escaped the quote
                // this search took for the closing one.
                let escapes_something = inner.iter().enumerate().any(|(at, c)| {
                    *c == '\\'
                        && inner
                            .get(at + 1)
                            .is_none_or(|next| matches!(next, '$' | '`' | '"' | '\\' | '\n'))
                });
                if escapes_something {
                    return None;
                }
                word.text.extend(inner);
                *index = close + 1;
            }
            '\\' => {
                let escaped = *chars.get(*index + 1)?;
                if escaped == '\n' {
                    return None;
                }
                word.text.push(escaped);
                *index += 2;
            }
            '*' | '?' | '[' | ']' | '~' => {
                word.expands = true;
                word.text.push(ch);
                *index += 1;
            }
            // zsh's `EQUALS` turns `=cmd` into the program's path when no
            // text comes before it (`''=ls` too), and `MAGIC_EQUAL_SUBST`
            // does the same after an `=` or `:` (`opt==ls`, `a=b:=ls`).
            '=' if word.text.is_empty() || word.text.ends_with(['=', ':']) => return None,
            '=' => {
                word.unquoted_equals = true;
                word.text.push(ch);
                *index += 1;
            }
            ch if is_literal(ch) => {
                word.text.push(ch);
                *index += 1;
            }
            _ => return None,
        }
        fd_digits &= ch.is_ascii_digit();
    }
    Some((word, fd_digits))
}

/// Read `>&m`, `>/dev/null` or `>>/dev/null` from the `>` at `index`.
fn read_redirection(chars: &[char], index: &mut usize, fd: u32) -> Option<Redirection> {
    *index += 1;
    if chars.get(*index) == Some(&'&') {
        *index += 1;
        let start = *index;
        while chars.get(*index).is_some_and(char::is_ascii_digit) {
            *index += 1;
        }
        if start == *index || !ends_a_word(chars.get(*index)) {
            return None;
        }
        let target = chars[start..*index]
            .iter()
            .collect::<String>()
            .parse()
            .ok()?;
        return Some(Redirection::Duplicate { fd, target });
    }
    if chars.get(*index) == Some(&'>') {
        *index += 1;
    }
    while matches!(chars.get(*index), Some(' ' | '\t')) {
        *index += 1;
    }
    const DISCARD: &str = "/dev/null";
    let end = *index + DISCARD.len();
    let target: String = chars.get(*index..end)?.iter().collect();
    if target != DISCARD || !ends_a_word(chars.get(end)) {
        return None;
    }
    *index = end;
    Some(Redirection::Discard { fd })
}

#[derive(Default)]
struct Building {
    words: Vec<Word>,
    redirections: Vec<Redirection>,
}

impl Building {
    fn is_empty(&self) -> bool {
        self.words.is_empty() && self.redirections.is_empty()
    }

    fn finish(self, reads_a_pipe: bool, then: Connector) -> Option<PlainCommand> {
        let program = self.words.first()?;
        if program.text.is_empty()
            || program.expands
            || program.unquoted_equals
            || RESERVED_WORDS.contains(&program.text.as_str())
        {
            return None;
        }
        Some(PlainCommand {
            words_expand: self.words.iter().map(|word| word.expands).collect(),
            argv: self.words.into_iter().map(|word| word.text).collect(),
            redirections: self.redirections,
            reads_a_pipe,
            then,
        })
    }
}

fn parse(tokens: Vec<Token>) -> Option<Vec<PlainCommand>> {
    let mut commands: Vec<PlainCommand> = Vec::new();
    let mut current = Building::default();
    // After `&&`, `||` or `|` the line must go on to a command; newlines
    // before it are skipped.
    let mut awaiting_command = false;
    let mut reads_a_pipe = false;

    for token in tokens {
        match token {
            Token::Word(word) => current.words.push(word),
            Token::Redirect(redirection) => current.redirections.push(redirection),
            Token::Newline if current.is_empty() => {}
            Token::Newline => {
                commands
                    .push(std::mem::take(&mut current).finish(reads_a_pipe, Connector::Sequence)?);
                awaiting_command = false;
                reads_a_pipe = false;
            }
            Token::Connector(connector) => {
                if current.is_empty() {
                    return None;
                }
                commands.push(std::mem::take(&mut current).finish(reads_a_pipe, connector)?);
                awaiting_command =
                    matches!(connector, Connector::And | Connector::Or | Connector::Pipe);
                reads_a_pipe = connector == Connector::Pipe;
            }
        }
    }

    if !current.is_empty() {
        commands.push(current.finish(reads_a_pipe, Connector::Sequence)?);
    } else if awaiting_command {
        return None;
    }
    Some(commands)
}

#[cfg(test)]
mod tests {
    use super::{plain_commands, Connector, PlainCommand, Redirection};

    fn argvs(line: &str) -> Option<Vec<Vec<String>>> {
        plain_commands(line).map(|commands| commands.into_iter().map(|c| c.argv).collect())
    }

    fn one(line: &str) -> PlainCommand {
        let mut commands = plain_commands(line).unwrap_or_else(|| panic!("refused: {line:?}"));
        assert_eq!(commands.len(), 1, "{line:?}");
        commands.remove(0)
    }

    fn words(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    #[test]
    fn a_plain_command_is_its_words() {
        assert_eq!(argvs("git status"), Some(vec![words(&["git", "status"])]));
        assert_eq!(
            argvs("  cargo\ttest  --lib  "),
            Some(vec![words(&["cargo", "test", "--lib"])])
        );
        assert_eq!(
            argvs("make CFLAGS=-O2 VERSION=1.0 user@host:path a,b 50%"),
            Some(vec![words(&[
                "make",
                "CFLAGS=-O2",
                "VERSION=1.0",
                "user@host:path",
                "a,b",
                "50%"
            ])])
        );
    }

    #[test]
    fn quoting_and_escapes_are_removed_as_the_shell_removes_them() {
        assert_eq!(
            argvs(r#"grep 'foo | $bar' "a; b" c\ d \;"#),
            Some(vec![words(&["grep", "foo | $bar", "a; b", "c d", ";"])])
        );
        assert_eq!(
            argvs(r#"find . '-exec' rm "-rf" \-x {} \;"#),
            Some(vec![words(&[
                "find", ".", "-exec", "rm", "-rf", "-x", "{}", ";"
            ])])
        );
        assert_eq!(argvs("echo '' x"), Some(vec![words(&["echo", "", "x"])]));
        assert_eq!(argvs("echo 'a\nb'"), Some(vec![words(&["echo", "a\nb"])]));
        assert_eq!(argvs(r"\rm x"), Some(vec![words(&["rm", "x"])]));
        assert_eq!(
            argvs("echo a'b'\"c\"d"),
            Some(vec![words(&["echo", "abcd"])])
        );
    }

    #[test]
    fn every_separator_starts_a_new_command() {
        let commands = plain_commands("a 1; b 2 && c || d | e & f\ng").expect("plain");
        let summary: Vec<(&str, bool, Connector)> = commands
            .iter()
            .map(|c| (c.program(), c.reads_a_pipe, c.then))
            .collect();
        assert_eq!(
            summary,
            vec![
                ("a", false, Connector::Sequence),
                ("b", false, Connector::And),
                ("c", false, Connector::Or),
                ("d", false, Connector::Pipe),
                ("e", true, Connector::Background),
                ("f", false, Connector::Sequence),
                ("g", false, Connector::Sequence),
            ]
        );
        assert_eq!(argvs("ls;ls"), Some(vec![words(&["ls"]), words(&["ls"])]));
        assert_eq!(argvs("ls &"), Some(vec![words(&["ls"])]));
        assert_eq!(one("ls &").then, Connector::Background);
        assert_eq!(argvs("ls;"), Some(vec![words(&["ls"])]));
        assert_eq!(
            argvs("ls &&\n\n  wc"),
            Some(vec![words(&["ls"]), words(&["wc"])])
        );
        assert_eq!(
            argvs("ls |  # count them\n wc -l"),
            Some(vec![words(&["ls"]), words(&["wc", "-l"])])
        );
    }

    #[test]
    fn a_comment_runs_from_a_word_start_to_the_newline() {
        assert_eq!(
            argvs("git status # don't"),
            Some(vec![words(&["git", "status"])])
        );
        assert_eq!(
            argvs("ls #'\nrm -rf x"),
            Some(vec![words(&["ls"]), words(&["rm", "-rf", "x"])])
        );
        assert_eq!(
            argvs("ls;#x\nwc"),
            Some(vec![words(&["ls"]), words(&["wc"])])
        );
        assert_eq!(argvs("# only a comment"), Some(Vec::new()));
        assert_eq!(argvs(""), Some(Vec::new()));
        assert_eq!(argvs(" \n\t\n"), Some(Vec::new()));
        // A `#` inside a word is a glob operator under zsh's EXTENDED_GLOB.
        for line in ["echo a#b", "echo ''#x", "echo {}#", "ls 2>&1#x"] {
            assert_eq!(argvs(line), None, "{line:?}");
        }
    }

    #[test]
    fn a_carriage_return_or_control_character_is_refused_anywhere() {
        for line in [
            "echo a\r# ; rm -rf x",
            "ls\r",
            "ls # comment\r; rm -rf x",
            "echo 'a\rb'",
            "echo a\u{0}b",
            "echo a\u{b}b",
            "echo a\u{c}b",
            "echo a\u{1b}b",
            "echo a\u{7f}b",
            "echo a\u{85}b",
        ] {
            assert_eq!(argvs(line), None, "{line:?}");
        }
    }

    #[test]
    fn anything_that_expands_to_another_command_or_word_is_refused() {
        for line in [
            "echo $HOME",
            "echo ${x}",
            "echo $'\\x2dexec'",
            "echo $\"x\"",
            "echo $((1+2))",
            "echo $(id)",
            "echo `id`",
            r#"grep "$SECRET" .env"#,
            r#"grep "a`id`" .env"#,
            r#"grep "a\"b" file"#,
            r#"grep "a\\b" file"#,
            r#"grep "a\$b" file"#,
            "grep \"a\\\nb\" file",
            r#"grep "a\" file"#,
            "find . {-delete,-print}",
            "echo {a,b}",
            "echo {1..3}",
            "echo {ab}",
            "echo a{}",
            "echo {}x",
            "echo {",
            "echo }",
            "(rm -rf x)",
            "ls (",
            "ls *(e:'rm -rf x':)",
            "diff <(ls) x",
            "cat < input.txt",
            "cat <<EOF",
            "echo =(id)",
            "echo =ls",
            "ls ==",
            "x --a==ls",
            "echo ''=ls",
            "echo \"\"=ls",
            "echo a=''=ls",
            "echo a=b:=ls",
            "git log HEAD^",
            "echo ^x",
            "echo !x",
            "find . ! -name x",
            "! ls",
            "echo a\\\nb",
            "echo a\\",
            "echo 'unterminated",
            "echo \"unterminated",
            "echo 'it''s'",
            "echo caf\u{e9}",
            "echo a\u{a0}b",
        ] {
            assert_eq!(argvs(line), None, "{line:?}");
        }
    }

    #[test]
    fn non_ascii_text_inside_quotes_is_data() {
        assert_eq!(
            argvs("echo 'caf\u{e9} ^!$' \"\u{a0}#!\""),
            Some(vec![words(&["echo", "caf\u{e9} ^!$", "\u{a0}#!"])])
        );
    }

    #[test]
    fn operators_with_no_command_or_another_meaning_are_refused() {
        for line in [
            ";",
            "; ls",
            "ls ;; ls",
            "ls ;& ls",
            "ls && && ls",
            "ls & ; ls",
            "ls &&",
            "ls ||\n",
            "ls |",
            "ls\n;",
            "| ls",
            "ls |& wc",
            "ls &> f",
            "ls &>/dev/null",
            "ls |||  wc",
        ] {
            assert_eq!(argvs(line), None, "{line:?}");
        }
    }

    #[test]
    fn a_program_word_must_name_a_program() {
        for line in [
            "FOO=bar ./script",
            "FOO=bar",
            "a=b c",
            "'FOO'=bar ls",
            "'' x",
            "ls; '' x",
            "*.sh",
            "/bin/l?",
            "~/bin/tool",
            "[ -f x ]",
            "if true; then ls; fi",
            "then ls",
            "while true; do ls; done",
            "time ls",
            "noglob ls *",
            "function f",
            "{ ls; }",
            "[[ -f x ]]",
        ] {
            assert_eq!(argvs(line), None, "{line:?}");
        }
        // Escaped or quoted, a reserved word is still not read as a program.
        assert_eq!(argvs("'if' x"), None);
        // An assignment-shaped word after the program is an argument.
        assert_eq!(
            argvs("env FOO=bar ls"),
            Some(vec![words(&["env", "FOO=bar", "ls"])])
        );
    }

    #[test]
    fn a_glob_or_tilde_marks_its_word_as_expanded() {
        let command = one("ls *.rs src/[ab] file? ~/x plain 'q*' \\*");
        assert_eq!(
            command.words_expand,
            vec![false, true, true, true, true, false, false, false]
        );
        assert!(command.expands());
        assert!(!one("ls src").expands());
        assert!(one("cp a b=~/x").expands());
    }

    #[test]
    fn only_redirections_that_open_no_file_are_accepted() {
        let command = one("cargo test 2>&1");
        assert_eq!(command.argv, words(&["cargo", "test"]));
        assert_eq!(
            command.redirections,
            vec![Redirection::Duplicate { fd: 2, target: 1 }]
        );
        assert_eq!(
            one("ls >/dev/null 2> /dev/null 1>>/dev/null >&2").redirections,
            vec![
                Redirection::Discard { fd: 1 },
                Redirection::Discard { fd: 2 },
                Redirection::Discard { fd: 1 },
                Redirection::Duplicate { fd: 1, target: 2 },
            ]
        );
        assert_eq!(one("2>&1 make all").argv, words(&["make", "all"]));
        // Only an unquoted, all-digit word right before `>` is a descriptor.
        assert_eq!(one("echo x2>&1").argv, words(&["echo", "x2"]));
        assert_eq!(one("echo '2'>&1").argv, words(&["echo", "2"]));
        assert_eq!(one("echo 2 >&1").argv, words(&["echo", "2"]));
        assert_eq!(
            argvs("make 2>&1 | tee"),
            Some(vec![words(&["make"]), words(&["tee"])])
        );
        assert_eq!(argvs("make 2>&1&"), Some(vec![words(&["make"])]));
        for line in [
            "echo out > file",
            "echo out >> file",
            "echo > /dev/nullx",
            "echo >/dev/null/x",
            "echo >'/dev/null'",
            "echo >| /dev/null",
            "echo >&-",
            "echo >&file",
            "echo >& 1",
            "echo 2>&1x",
            "echo <> f",
            "echo >",
            "2>&1",
            ">/dev/null",
            "echo 99999999999>&1",
        ] {
            assert_eq!(argvs(line), None, "{line:?}");
        }
    }

    #[test]
    fn a_backslash_that_escapes_nothing_in_double_quotes_stays_in_the_word() {
        assert_eq!(
            argvs(r#"grep "a\.b" f "\d+" "x\ y""#),
            Some(vec![words(&["grep", r"a\.b", "f", r"\d+", r"x\ y"])])
        );
    }
}
