//! What a command segment actually runs: the spelling of its program, and the
//! command line hidden behind a wrapper such as `sh -c`, `env` or `sudo`.
//!
//! A shell's own arguments are read by the shared
//! [`agiworkforce_sandbox_policy::shell_command_line`], so this layer, the
//! execution policy and launch pinning agree on which word is the script.
//!
//! The words are read from the segment as written, quotes and all, because
//! what decides which word is the script is how the shell running the line
//! treats each one: it removes a redirection wherever it stands, splits and
//! globs an unquoted expansion, and leaves a quoted `?` alone.

use agiworkforce_sandbox_policy::shell_command_line::{is_bourne, shell_arguments, ShellArguments};

/// Stands where the execution policy lifted a `$(...)` or backtick
/// substitution out of a segment to check it on its own, so the reading here
/// still sees that the shell will put run-time text in that place.
pub(crate) const LIFTED_SUBSTITUTION: char = '\u{E000}';

/// Directories whose contents are the system tools an allowlist can name.
const SYSTEM_BIN_DIRECTORIES: &[&str] = &[
    "/bin",
    "/sbin",
    "/usr/bin",
    "/usr/sbin",
    "/usr/local/bin",
    "/usr/local/sbin",
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
];

/// busybox options that print and exit instead of running an applet.
const BUSYBOX_INFO_OPTIONS: &[&str] = &["--help", "--list", "--list-full"];

/// Why the command line a shell or wrapper runs could not be named.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Unread {
    /// The segment could not be split into words: an unterminated quote or
    /// substitution. Nothing is known about its program.
    Unparsed,
    /// A shell or wrapper whose script or program cannot be told with
    /// certainty. Nobody can vouch for what it runs.
    Unreadable,
}

/// One word of a command line as the shell running the line will hand it on.
#[derive(Debug, Clone, Default)]
pub(crate) struct ShellWord {
    /// The word as written, quotes and all.
    pub(crate) raw: String,
    /// The word after quote removal, with `$'...'` decoded. Expansions are
    /// kept as written.
    pub(crate) text: String,
    /// For each character of `text`, whether an expansion or glob produced it.
    from_expansion: Vec<bool>,
    /// An expansion outside double quotes (split and globbed, so it may
    /// become no word or several), a glob, or a `$'...'`/`$"..."` string,
    /// which the shells that share a name read differently.
    pub(crate) unquoted_expansion: bool,
    /// An expansion inside double quotes: one word, decided at run time.
    pub(crate) quoted_expansion: bool,
    /// A `/` written outside any expansion.
    literal_slash: bool,
}

impl ShellWord {
    /// A word with nothing in it decided at run time.
    pub(crate) fn plain(text: String) -> ShellWord {
        ShellWord {
            raw: text.clone(),
            from_expansion: vec![false; text.chars().count()],
            text,
            ..ShellWord::default()
        }
    }

    fn push(&mut self, character: char, from_expansion: bool) {
        self.text.push(character);
        self.from_expansion.push(from_expansion);
        if character == '/' && !from_expansion {
            self.literal_slash = true;
        }
    }

    fn push_expansion(&mut self, text: &[char], quoted: bool) {
        for character in text {
            self.push(*character, true);
        }
        self.mark_expansion(quoted);
    }

    fn mark_expansion(&mut self, quoted: bool) {
        if quoted {
            self.quoted_expansion = true;
        } else {
            self.unquoted_expansion = true;
        }
    }

    pub(crate) fn is_dynamic(&self) -> bool {
        self.unquoted_expansion || self.quoted_expansion
    }

    /// The first character comes from an expansion, so the word may begin
    /// with `-` and be read as an option.
    fn starts_with_expansion(&self) -> bool {
        self.from_expansion.first().copied().unwrap_or(false)
    }

    /// True when the character at `index` of `text` comes from an expansion.
    fn expansion_at(&self, index: usize) -> bool {
        self.from_expansion.get(index).copied().unwrap_or(false)
    }

    /// True when the first non-blank character from `offset` on comes from an
    /// expansion: a script whose program is decided at run time.
    pub(crate) fn begins_with_expansion(&self, offset: usize) -> bool {
        self.text
            .chars()
            .zip(&self.from_expansion)
            .skip(offset)
            .find(|(character, _)| !character.is_whitespace())
            .is_some_and(|(_, from_expansion)| *from_expansion)
    }

    /// The file name after the last `/`, when the `/` and every character
    /// after it are written out: `"$JAVA_HOME/bin/java"` runs `java`.
    fn literal_base_name(&self) -> Option<String> {
        let characters: Vec<char> = self.text.chars().collect();
        let slash = characters.iter().rposition(|character| *character == '/')?;
        let literal = (slash..characters.len()).all(|index| !self.expansion_at(index));
        (literal && slash + 1 < characters.len()).then(|| characters[slash + 1..].iter().collect())
    }

    /// The shell may drop this word (an unquoted expansion that comes out
    /// empty, `"$@"` with no arguments) or split it in several, so the word
    /// after it can stand where this one was and be read as its value or
    /// option. A quoted expansion is one word whatever it holds.
    pub(crate) fn may_change_word_count(&self) -> bool {
        let expands = self
            .from_expansion
            .iter()
            .any(|from_expansion| *from_expansion);
        (expands && self.unquoted_expansion) || (self.quoted_expansion && self.expands_to_words())
    }

    /// An expansion inside double quotes that yields one word per element, so
    /// it yields none when there are none: `"$@"`, `"${@}"`, `"${@#x}"`,
    /// `"${@:+z}"`, `"${@:1}"`, `"${arr[@]}"`, `"${!prefix@}"`. Every spelling
    /// names `@`, which is read wherever it stands in the expansion, because
    /// the parameter operators after it (`#`, `%`, `/`, `:+`, `:1`) do not
    /// bring the dropped word back.
    fn expands_to_words(&self) -> bool {
        self.text
            .chars()
            .zip(&self.from_expansion)
            .any(|(character, from_expansion)| *from_expansion && character == '@')
    }

    /// The word as it would stand if every expansion in it came out empty:
    /// `-C$UNSET` is `-C`, `$UNSET` and `"$@"` are no word at all (`None`).
    pub(crate) fn as_if_expansions_were_empty(&self) -> Option<ShellWord> {
        let text: String = self
            .text
            .chars()
            .zip(&self.from_expansion)
            .filter(|(_, from_expansion)| !**from_expansion)
            .map(|(character, _)| character)
            .collect();
        (!text.is_empty()).then(|| ShellWord::plain(text))
    }

    /// Some of the text is decided at run time: a variable, a substitution or
    /// a glob. A brace list is not, it is written out in the word.
    pub(crate) fn has_run_time_text(&self) -> bool {
        self.text
            .chars()
            .zip(&self.from_expansion)
            .any(|(character, from_expansion)| *from_expansion && character != '{')
    }

    /// The word holds a brace list the shell expands into several words.
    pub(crate) fn has_brace_list(&self) -> bool {
        self.text
            .chars()
            .zip(&self.from_expansion)
            .any(|(character, from_expansion)| *from_expansion && character == '{')
    }

    /// An unquoted glob and nothing else the shell composes: no variable,
    /// substitution or brace list. A glob matches names that exist, so what
    /// it can come out as is bounded by its pattern.
    pub(crate) fn is_glob_only(&self) -> bool {
        self.unquoted_expansion
            && !self.quoted_expansion
            && self.text.contains(['*', '?', '['])
            && !self.text.contains(['$', '`', '{', LIFTED_SUBSTITUTION])
    }

    /// True when a glob word's pattern can match a name that is nothing but an
    /// option: `-`, then letters and hyphens (`-f`, `-rf`, `--force`). The
    /// pattern `*.log` cannot, because `.` is no option letter and getopt
    /// refuses the name before the program acts on it; `*`, `-*`, `?f` and
    /// `*f` can. A bracket class is read as able to match.
    pub(crate) fn glob_may_match_an_option_name(&self) -> bool {
        let mut first = true;
        let mut chars = self.text.chars();
        while let Some(character) = chars.next() {
            let starts_with_dash = match character {
                '*' | '?' => true,
                '[' => {
                    // A class matches one character; whether it holds `-` or
                    // a letter is not worked out.
                    for inner in chars.by_ref() {
                        if inner == ']' {
                            break;
                        }
                    }
                    true
                }
                '\\' => return true,
                '-' => true,
                literal if literal.is_ascii_alphabetic() => !first,
                _ => false,
            };
            if !starts_with_dash {
                return false;
            }
            first = false;
        }
        !first
    }

    /// The word may come out as an option: an expansion, glob or brace list
    /// stands first, so the word can start with `-`, or it is already written
    /// as an option with a part the shell decides (`-r"$X"`, `$'-rf'`, whose
    /// decoding shells disagree on).
    pub(crate) fn may_become_option(&self) -> bool {
        self.is_dynamic() && (self.starts_with_expansion() || self.text.starts_with('-'))
    }

    /// What follows the expansion the word starts with: `/etc/hosts` for
    /// `$UNSET/etc/hosts`, which is the path itself when the variable is empty.
    /// The whole text for a word that does not start with a variable or
    /// substitution.
    pub(crate) fn text_after_leading_variable(&self) -> String {
        if !self.text.starts_with(['$', '`']) || !self.starts_with_expansion() {
            return self.text.clone();
        }
        self.text
            .chars()
            .zip(&self.from_expansion)
            .skip_while(|(_, from_expansion)| **from_expansion)
            .map(|(character, _)| character)
            .collect()
    }

    /// True when the character `=` occurs outside any expansion.
    fn has_literal_equals(&self) -> bool {
        self.text
            .chars()
            .zip(&self.from_expansion)
            .any(|(character, from_expansion)| character == '=' && !from_expansion)
    }
}

/// The words of the first simple command on a line, as its shell hands them on.
#[derive(Debug, Default)]
pub(crate) struct SimpleCommand {
    /// Every word, redirections removed.
    pub(crate) words: Vec<ShellWord>,
    /// Text a here-string (`<<< 'text'`) feeds the program on stdin.
    pub(crate) here_strings: Vec<String>,
    /// Something this reading cannot place: bash's `{name}>` descriptor,
    /// which other shells read as a word, a word after `&>`'s target, which
    /// dash and ksh read as a new command after `&`, or a parenthesis that
    /// does not just close the command (the words after it are not read).
    pub(crate) unplaced: bool,
    /// The targets of the redirections that write (`>`, `>>`, `>|`, `<>`,
    /// `&>`), which are not words the program receives.
    pub(crate) write_targets: Vec<ShellWord>,
}

impl SimpleCommand {
    /// The words after the leading `NAME=value` assignments, program first.
    pub(crate) fn command_words(&self) -> &[ShellWord] {
        let assignments = self
            .words
            .iter()
            .take_while(|word| super::argv::is_env_assignment(&word.raw))
            .count();
        &self.words[assignments..]
    }
}

fn ends_a_word(character: char) -> bool {
    matches!(
        character,
        ' ' | '\t' | '\n' | '\r' | ';' | '|' | '&' | '(' | ')' | '<' | '>'
    )
}

fn starts_a_process_substitution(chars: &[char], index: usize) -> bool {
    matches!(chars.get(index), Some('<' | '>')) && chars.get(index + 1) == Some(&'(')
}

/// Split the first simple command of `segment` into words, the way the shell
/// running it would. `Err` when a quote or substitution is never closed.
pub(crate) fn read_simple_command(segment: &str) -> Result<SimpleCommand, ()> {
    let chars: Vec<char> = segment.chars().collect();
    let mut command = SimpleCommand::default();
    let mut index = 0;
    // dash and ksh end the command at the `&` of `&>`, so a word after its
    // target starts another command there; nothing after it is harmless.
    let mut after_ampersand_redirection = false;
    loop {
        skip_blanks(&chars, &mut index);
        let Some(&character) = chars.get(index) else {
            break;
        };
        match character {
            '\n' | '\r' | ';' | '|' | '#' => break,
            '&' if chars.get(index + 1) != Some(&'>') => break,
            ')' => {
                // `(cd web && env CI=1 pnpm test)`: the splitters leave the
                // subshell's `)` on its last command. Closing it, with only
                // more `)` or redirections after, hides no command.
                command.unplaced |= !only_closes_the_command(&chars[index..]);
                break;
            }
            '(' => {
                command.unplaced = true;
                break;
            }
            '&' | '<' | '>' if !starts_a_process_substitution(&chars, index) => {
                after_ampersand_redirection |= character == '&';
                read_redirection(&chars, &mut index, &mut command)?;
            }
            _ => {
                let word = read_word(&chars, &mut index)?;
                let glued_to_a_redirection = matches!(chars.get(index), Some('<' | '>'))
                    && !starts_a_process_substitution(&chars, index);
                if glued_to_a_redirection
                    && !word.raw.is_empty()
                    && word.raw.chars().all(|c| c.is_ascii_digit())
                {
                    // `2>&1`: the number names the descriptor.
                    read_redirection(&chars, &mut index, &mut command)?;
                    continue;
                }
                if glued_to_a_redirection && word.raw.starts_with('{') && word.raw.ends_with('}') {
                    // bash reads `{fd}>file` as a descriptor, dash as a word.
                    command.unplaced = true;
                    read_redirection(&chars, &mut index, &mut command)?;
                    continue;
                }
                command.unplaced |= after_ampersand_redirection;
                command.words.push(word);
            }
        }
    }
    Ok(command)
}

/// True when `rest`, starting at a `)`, holds only closing parentheses and
/// redirections up to the end of the command. A here-string there feeds the
/// subshell a script on stdin, so it does not count.
fn only_closes_the_command(rest: &[char]) -> bool {
    let after = rest
        .iter()
        .position(|character| !matches!(character, ')' | ' ' | '\t'))
        .map_or(&[][..], |start| &rest[start..]);
    let after: String = after.iter().collect();
    read_simple_command(&after)
        .is_ok_and(|tail| tail.words.is_empty() && tail.here_strings.is_empty() && !tail.unplaced)
}

fn skip_blanks(chars: &[char], index: &mut usize) {
    loop {
        match chars.get(*index) {
            Some(' ' | '\t') => *index += 1,
            Some('\\') if chars.get(*index + 1) == Some(&'\n') => *index += 2,
            _ => return,
        }
    }
}

/// Read one redirection operator and its target, which are removed from the
/// words the program receives. An operator with no target is a syntax error
/// the shell refuses to run; the classifier's own splitter also leaves one
/// when it cuts `2>&1` at the `&`.
fn read_redirection(
    chars: &[char],
    index: &mut usize,
    command: &mut SimpleCommand,
) -> Result<(), ()> {
    let rest = &chars[*index..];
    let (length, here_string) = match rest {
        ['&', '>', '>', ..] => (3, false),
        ['&', '>', ..] => (2, false),
        ['<', '<', '<', ..] => (3, true),
        ['<', '<', '-', ..] => (3, false),
        ['<', '<', ..] | ['<', '>', ..] | ['<', '&', ..] => (2, false),
        ['>', '>', ..] | ['>', '|', ..] | ['>', '&', ..] => (2, false),
        _ => (1, false),
    };
    let writes = matches!(rest, ['>', ..] | ['&', '>', ..] | ['<', '>', ..]);
    let duplicates = matches!(rest, ['>', '&', ..]);
    *index += length;
    skip_blanks(chars, index);
    let has_target = chars.get(*index).is_some_and(|character| {
        !ends_a_word(*character) || starts_a_process_substitution(chars, *index)
    });
    if has_target {
        let target = read_word(chars, index)?;
        if here_string {
            command.here_strings.push(target.text.clone());
        }
        // `>&2` and `>&-` duplicate a descriptor and name no file.
        let names_a_descriptor =
            duplicates && (target.text == "-" || target.text.chars().all(|c| c.is_ascii_digit()));
        if writes && !names_a_descriptor {
            command.write_targets.push(target);
        }
    }
    Ok(())
}

/// Read one word starting at `index`, leaving `index` just past it.
fn read_word(chars: &[char], index: &mut usize) -> Result<ShellWord, ()> {
    let start = *index;
    let mut word = ShellWord::default();
    while let Some(&character) = chars.get(*index) {
        match character {
            '<' | '>' if starts_a_process_substitution(chars, *index) => {
                let end = read_balanced(chars, *index + 1)?;
                word.push_expansion(&chars[*index..end], false);
                *index = end;
            }
            character if ends_a_word(character) => break,
            '\\' => match chars.get(*index + 1) {
                Some('\n') => *index += 2,
                Some(&escaped) => {
                    word.push(escaped, false);
                    *index += 2;
                }
                None => return Err(()),
            },
            '\'' => {
                let close = find_from(chars, *index + 1, '\'')?;
                for literal in &chars[*index + 1..close] {
                    word.push(*literal, false);
                }
                *index = close + 1;
            }
            '"' => read_double_quoted(chars, index, &mut word, false)?,
            '$' => read_dollar(chars, index, &mut word, false)?,
            '`' => {
                let end = read_backticks(chars, *index)?;
                word.push_expansion(&chars[*index..end], false);
                *index = end;
            }
            LIFTED_SUBSTITUTION => {
                word.push_expansion(&[character], false);
                *index += 1;
            }
            '*' | '?' => {
                word.push_expansion(&[character], false);
                *index += 1;
            }
            '[' | '{' if super::command_shape::expands_at(chars, *index) => {
                word.push_expansion(&[character], false);
                *index += 1;
            }
            literal => {
                word.push(literal, false);
                *index += 1;
            }
        }
    }
    word.raw = chars[start..*index].iter().collect();
    Ok(word)
}

fn find_from(chars: &[char], start: usize, target: char) -> Result<usize, ()> {
    chars[start.min(chars.len())..]
        .iter()
        .position(|character| *character == target)
        .map(|offset| start + offset)
        .ok_or(())
}

/// Read `"..."` from the opening quote at `index`. `locale` marks bash's
/// `$"..."`, which the shells read differently.
fn read_double_quoted(
    chars: &[char],
    index: &mut usize,
    word: &mut ShellWord,
    locale: bool,
) -> Result<(), ()> {
    *index += 1;
    loop {
        let Some(&character) = chars.get(*index) else {
            return Err(());
        };
        match character {
            '"' => {
                *index += 1;
                if locale {
                    word.mark_expansion(false);
                }
                return Ok(());
            }
            '\\' => match chars.get(*index + 1) {
                Some('\n') => *index += 2,
                Some(&escaped @ ('$' | '`' | '"' | '\\')) => {
                    word.push(escaped, false);
                    *index += 2;
                }
                _ => {
                    word.push('\\', false);
                    *index += 1;
                }
            },
            '$' => read_dollar(chars, index, word, true)?,
            '`' => {
                let end = read_backticks(chars, *index)?;
                word.push_expansion(&chars[*index..end], true);
                *index = end;
            }
            LIFTED_SUBSTITUTION => {
                word.push_expansion(&[character], true);
                *index += 1;
            }
            literal => {
                word.push(literal, false);
                *index += 1;
            }
        }
    }
}

/// Read what a `$` at `index` begins: a parameter, a substitution, an
/// arithmetic expansion, `$'...'` or `$"..."`, or a literal `$`.
fn read_dollar(
    chars: &[char],
    index: &mut usize,
    word: &mut ShellWord,
    quoted: bool,
) -> Result<(), ()> {
    let start = *index;
    let end = match chars.get(start + 1) {
        Some('\'') if !quoted => {
            let end = read_ansi_c(chars, start + 2, word)?;
            // bash, zsh and ksh decode it; dash reads a `$` and a quoted word.
            word.mark_expansion(false);
            *index = end;
            return Ok(());
        }
        Some('"') if !quoted => {
            *index = start + 1;
            return read_double_quoted(chars, index, word, true);
        }
        Some('(') => read_balanced(chars, start + 1)?,
        Some('{') => find_from(chars, start + 2, '}')? + 1,
        Some(character) if character.is_ascii_digit() => start + 2,
        Some(character) if character.is_ascii_alphabetic() || *character == '_' => {
            let mut end = start + 1;
            while chars
                .get(end)
                .is_some_and(|c| c.is_ascii_alphanumeric() || *c == '_')
            {
                end += 1;
            }
            end
        }
        Some('@' | '*' | '#' | '?' | '$' | '!' | '-') => start + 2,
        _ => {
            word.push('$', false);
            *index = start + 1;
            return Ok(());
        }
    };
    word.push_expansion(&chars[start..end], quoted);
    *index = end;
    Ok(())
}

/// Decode `$'...'` from just after its opening quote; returns the index past
/// the closing quote.
fn read_ansi_c(chars: &[char], start: usize, word: &mut ShellWord) -> Result<usize, ()> {
    let mut index = start;
    loop {
        let character = *chars.get(index).ok_or(())?;
        match character {
            '\'' => return Ok(index + 1),
            '\\' => {
                let escaped = *chars.get(index + 1).ok_or(())?;
                index += 2;
                let decoded = match escaped {
                    'a' => Some('\u{7}'),
                    'b' => Some('\u{8}'),
                    'e' | 'E' => Some('\u{1b}'),
                    'f' => Some('\u{c}'),
                    'n' => Some('\n'),
                    'r' => Some('\r'),
                    't' => Some('\t'),
                    'v' => Some('\u{b}'),
                    '\\' | '\'' | '"' | '?' => Some(escaped),
                    'x' | 'u' | 'U' | '0'..='7' => {
                        let (radix, limit, digits_from) = match escaped {
                            'x' => (16, 2, index),
                            'u' => (16, 4, index),
                            'U' => (16, 8, index),
                            _ => (8, 3, index - 1),
                        };
                        let digits: String = chars[digits_from..]
                            .iter()
                            .take(limit)
                            .take_while(|c| c.is_digit(radix))
                            .collect();
                        index = digits_from + digits.len();
                        u32::from_str_radix(&digits, radix)
                            .ok()
                            .and_then(char::from_u32)
                    }
                    _ => None,
                };
                match decoded {
                    Some(decoded) => word.push(decoded, false),
                    None => {
                        word.push('\\', false);
                        word.push(escaped, false);
                    }
                }
            }
            literal => {
                word.push(literal, false);
                index += 1;
            }
        }
    }
}

/// The index just past the `)` that closes the `(` at `open`.
fn read_balanced(chars: &[char], open: usize) -> Result<usize, ()> {
    let mut depth = 0usize;
    let mut index = open;
    let mut quote: Option<char> = None;
    while let Some(&character) = chars.get(index) {
        match (quote, character) {
            (Some('\''), '\'') => quote = None,
            (Some('\''), _) => {}
            (_, '\\') => index += 1,
            (Some('"'), '"') => quote = None,
            (None, '\'' | '"') => quote = Some(character),
            (None, '(') => depth += 1,
            (None, ')') => {
                depth -= 1;
                if depth == 0 {
                    return Ok(index + 1);
                }
            }
            _ => {}
        }
        index += 1;
    }
    Err(())
}

/// The index just past the backtick that closes the one at `open`.
fn read_backticks(chars: &[char], open: usize) -> Result<usize, ()> {
    let mut index = open + 1;
    while let Some(&character) = chars.get(index) {
        match character {
            '\\' => index += 2,
            '`' => return Ok(index + 1),
            _ => index += 1,
        }
    }
    Err(())
}

/// Read one raw word the way [`read_simple_command`] would. `None` when it
/// is not exactly one word.
pub(crate) fn read_one_word(raw: &str) -> Option<ShellWord> {
    let chars: Vec<char> = raw.chars().collect();
    let mut index = 0;
    let word = read_word(&chars, &mut index).ok()?;
    (index == chars.len() && !chars.is_empty()).then_some(word)
}

/// One leading `NAME=value` word.
pub(crate) struct Assignment {
    pub(crate) name: String,
    /// What follows the `=`, quotes removed, expansions as written.
    pub(crate) value: String,
    /// The shell decides some of the value at run time.
    pub(crate) dynamic: bool,
}

impl Assignment {
    fn from_word(word: &ShellWord) -> Self {
        let (name, value) = word.text.split_once('=').unwrap_or((&word.text, ""));
        Self {
            name: name
                .split('[')
                .next()
                .unwrap_or(name)
                .trim_end_matches('+')
                .to_string(),
            value: value.to_string(),
            dynamic: word.is_dynamic(),
        }
    }
}

/// A segment that starts with `NAME=value` words: the assignments, and the
/// command they are set for.
pub(crate) struct AssignmentPrefix {
    /// The assignments, in order.
    pub(crate) assignments: Vec<Assignment>,
    /// The program word the assignments are set for, quotes removed.
    pub(crate) program: String,
    /// The command after the assignments, as written: re-reading it gives the
    /// same words, expansions still expansions. Redirections are not part of it.
    pub(crate) command: String,
}

/// Split the leading `NAME=value` words off a segment. `None` when it has no
/// assignment, is only assignments, or cannot be read as words.
pub(crate) fn split_assignment_prefix(segment: &str) -> Option<AssignmentPrefix> {
    let command = read_simple_command(segment.trim()).ok()?;
    let assignments = command
        .words
        .iter()
        .take_while(|word| super::argv::is_env_assignment(&word.raw))
        .count();
    let rest = &command.words[assignments..];
    let program = rest.first()?;
    (assignments > 0).then(|| AssignmentPrefix {
        assignments: command.words[..assignments]
            .iter()
            .map(Assignment::from_word)
            .collect(),
        program: program.text.clone(),
        command: join_raw(rest),
    })
}

/// The assignments of a segment that is only `NAME=value` words, or
/// `export`/`declare -x`/`typeset -x`/`readonly` followed by them: the
/// variables the lines after it run with.
pub(crate) fn assignments_set_for_later_commands(segment: &str) -> Vec<Assignment> {
    let Ok(command) = read_simple_command(segment.trim()) else {
        return Vec::new();
    };
    let words = &command.words;
    let leading = words
        .iter()
        .take_while(|word| super::argv::is_env_assignment(&word.raw))
        .count();
    if leading == words.len() {
        return words.iter().map(Assignment::from_word).collect();
    }
    if leading == 0
        && words.first().is_some_and(|word| {
            !word.is_dynamic()
                && matches!(
                    word.text.as_str(),
                    "export" | "declare" | "typeset" | "readonly" | "local"
                )
        })
    {
        return words[1..]
            .iter()
            .filter(|word| super::argv::is_env_assignment(&word.raw))
            .map(Assignment::from_word)
            .collect();
    }
    Vec::new()
}

/// The words a brace list expands to, as the shell would produce them
/// (`--no-verif{y,y}` is `--no-verify` twice, `{-c,x}` is `-c` and `x`). A word
/// without a comma list is its own only expansion, and the expansion stops
/// growing at a bound so a nested list cannot be made enormous.
pub(crate) fn expand_braces(word: &str) -> Vec<String> {
    const MAX_EXPANSIONS: usize = 256;
    let chars: Vec<char> = word.chars().collect();
    let Some(open) = chars.iter().position(|character| *character == '{') else {
        return vec![word.to_string()];
    };
    let mut depth = 0usize;
    let mut separators = Vec::new();
    let mut close = None;
    for (offset, character) in chars[open..].iter().enumerate() {
        match character {
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    close = Some(open + offset);
                    break;
                }
            }
            ',' if depth == 1 => separators.push(open + offset),
            _ => {}
        }
    }
    let Some(close) = close.filter(|_| !separators.is_empty()) else {
        // `{}` and `{a}` expand to themselves; look past the brace.
        let prefix: String = chars[..=open].iter().collect();
        return expand_braces(&chars[open + 1..].iter().collect::<String>())
            .into_iter()
            .map(|rest| format!("{prefix}{rest}"))
            .take(MAX_EXPANSIONS)
            .collect();
    };
    let prefix: String = chars[..open].iter().collect();
    let suffix: String = chars[close + 1..].iter().collect();
    let mut bounds = vec![open];
    bounds.extend(&separators);
    bounds.push(close);
    let mut expansions = Vec::new();
    for pair in bounds.windows(2) {
        let alternative: String = chars[pair[0] + 1..pair[1]].iter().collect();
        for inner in expand_braces(&alternative) {
            for tail in expand_braces(&suffix) {
                expansions.push(format!("{prefix}{inner}{tail}"));
                if expansions.len() >= MAX_EXPANSIONS {
                    return expansions;
                }
            }
        }
    }
    expansions
}

/// A wrapper's option grammar, as getopt reads it: options end at the first
/// word that is not one, and any option outside these tables makes the
/// command it runs unreadable, because whether it takes a value decides which
/// word is the program.
struct Wrapper {
    name: &'static str,
    /// Short options that take no value.
    flags: &'static [char],
    /// Short options whose value is attached (`-uroot`) or the next word.
    value_options: &'static [char],
    /// Long options (without `--`) that take no value.
    long_flags: &'static [&'static str],
    /// Long options whose value is attached with `=` or is the next word.
    long_value_options: &'static [&'static str],
    /// Long options whose value can only be attached with `=`.
    long_optional_value_options: &'static [&'static str],
    /// `nice -10` and `nice --5`: a legacy adjustment written as an option.
    numeric_options: bool,
    /// `env -` is `env -i`, not a program named `-`.
    dash_is_option: bool,
    /// Operands before the command: `timeout DURATION`, `chroot NEWROOT`.
    positional_skips: usize,
}

const NO_WRAPPER_OPTIONS: Wrapper = Wrapper {
    name: "",
    flags: &[],
    value_options: &[],
    long_flags: &["help", "version"],
    long_value_options: &[],
    long_optional_value_options: &[],
    numeric_options: false,
    dash_is_option: false,
    positional_skips: 0,
};

/// Programs whose arguments are another command line. The classifier and the
/// execution policy both look through them to the command that really runs.
/// The tables are the union of the GNU and BSD spellings of each tool.
const WRAPPERS: &[Wrapper] = &[
    Wrapper {
        name: "env",
        flags: &['0', 'i', 'v'],
        value_options: &['C', 'L', 'P', 'U', 'u'],
        long_flags: &[
            "debug",
            "help",
            "ignore-environment",
            "list-signal-handling",
            "null",
            "version",
        ],
        long_value_options: &["chdir", "unset"],
        long_optional_value_options: &["block-signal", "default-signal", "ignore-signal"],
        dash_is_option: true,
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "sudo",
        flags: &[
            'A', 'B', 'b', 'E', 'e', 'H', 'i', 'K', 'k', 'l', 'N', 'n', 'P', 'S', 's', 'V', 'v',
        ],
        value_options: &['a', 'C', 'c', 'D', 'g', 'p', 'R', 'r', 'T', 't', 'U', 'u'],
        long_flags: &[
            "askpass",
            "background",
            "bell",
            "edit",
            "help",
            "list",
            "login",
            "no-update",
            "non-interactive",
            "preserve-groups",
            "remove-timestamp",
            "reset-timestamp",
            "set-home",
            "shell",
            "stdin",
            "validate",
            "version",
        ],
        long_value_options: &[
            "auth-type",
            "chdir",
            "chroot",
            "close-from",
            "command-timeout",
            "group",
            "host",
            "login-class",
            "other-user",
            "prompt",
            "role",
            "type",
            "user",
        ],
        long_optional_value_options: &["preserve-env"],
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "doas",
        flags: &['L', 'n', 's'],
        value_options: &['a', 'C', 'u'],
        long_flags: &[],
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "nice",
        value_options: &['n'],
        long_value_options: &["adjustment"],
        numeric_options: true,
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "timeout",
        flags: &['f', 'p', 'v'],
        value_options: &['k', 's'],
        long_flags: &[
            "foreground",
            "help",
            "preserve-status",
            "verbose",
            "version",
        ],
        long_value_options: &["kill-after", "signal"],
        positional_skips: 1,
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "nohup",
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "setsid",
        flags: &['c', 'f', 'h', 'V', 'w'],
        long_flags: &["ctty", "fork", "help", "version", "wait"],
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "stdbuf",
        value_options: &['e', 'i', 'o'],
        long_value_options: &["error", "input", "output"],
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "command",
        flags: &['p', 'v', 'V'],
        long_flags: &[],
        ..NO_WRAPPER_OPTIONS
    },
    Wrapper {
        name: "chroot",
        // BSD: `-G list`, `-g group`, `-u user`; GNU has long options only.
        value_options: &['G', 'g', 'u'],
        long_flags: &["help", "skip-chdir", "version"],
        long_value_options: &["groups", "userspec"],
        positional_skips: 1,
        ..NO_WRAPPER_OPTIONS
    },
    // The bash and zsh builtin: `exec [-cl] [-a name] [command]`.
    Wrapper {
        name: "exec",
        flags: &['c', 'l'],
        value_options: &['a'],
        long_flags: &[],
        ..NO_WRAPPER_OPTIONS
    },
    // The bash keyword reads only `-p`; GNU and BSD `time` add the rest.
    Wrapper {
        name: "time",
        flags: &['a', 'h', 'l', 'p', 'q', 'v', 'V'],
        value_options: &['f', 'o'],
        long_flags: &[
            "append",
            "help",
            "portability",
            "quiet",
            "verbose",
            "version",
        ],
        long_value_options: &["format", "output"],
        ..NO_WRAPPER_OPTIONS
    },
];

/// True when the program is named by a spelling the command allowlist can vouch
/// for: a bare name resolved through `PATH`, or a system binary directory.
pub(crate) fn program_spelling_is_trusted(first_word: &str) -> bool {
    if first_word.is_empty() {
        return false;
    }
    if !first_word.contains('/') && !first_word.contains('\\') {
        return true;
    }
    let Some((directory, name)) = first_word.rsplit_once('/') else {
        return false;
    };
    !name.is_empty() && !name.contains('\\') && SYSTEM_BIN_DIRECTORIES.contains(&directory)
}

/// `nice -10`, `nice -+5`, `nice --5`.
fn is_adjustment(text: &str) -> bool {
    let digits = text.strip_prefix(['+', '-']).unwrap_or(text);
    !digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit())
}

/// The command line a wrapper hands on, as written: re-reading it gives the
/// same words, expansions still expansions.
fn join_raw(words: &[ShellWord]) -> String {
    words
        .iter()
        .map(|word| word.raw.as_str())
        .collect::<Vec<_>>()
        .join(" ")
}

/// sudo's `is_envar`: `NAME=value` not starting with `/` or `=`. sudo reads
/// more options after one.
fn is_sudo_assignment(word: &ShellWord) -> bool {
    !word.text.starts_with(['/', '=']) && word.has_literal_equals()
}

/// A `NAME=value` the wrapper sets rather than runs. env takes any word with
/// an `=` (`env A.B=1 cmd` runs `cmd`); the rest are read as the shell would.
fn is_wrapper_assignment(wrapper: &Wrapper, word: &ShellWord) -> bool {
    match wrapper.name {
        "env" => word.has_literal_equals(),
        "sudo" => is_sudo_assignment(word),
        _ => super::argv::is_env_assignment(&word.raw),
    }
}

/// `words` is the wrapper's own name followed by its arguments.
fn wrapper_payload(
    wrapper: &Wrapper,
    words: &[ShellWord],
    environment: &mut Vec<Assignment>,
) -> Result<Option<String>, Unread> {
    let unreadable = Err(Unread::Unreadable);
    let mut index = 1;
    while let Some(word) = words.get(index) {
        // Each word here is read as a possible option, so one the shell may
        // split, or that may begin with `-` at run time, cannot be placed.
        if word.unquoted_expansion || word.starts_with_expansion() {
            return unreadable;
        }
        let token = word.text.as_str();
        if token == "--" {
            index += 1;
            break;
        }
        if token == "-" {
            if !wrapper.dash_is_option {
                break;
            }
            index += 1;
            continue;
        }
        if let Some(long) = token.strip_prefix("--") {
            index += 1;
            if wrapper.numeric_options && is_adjustment(long) && !word.is_dynamic() {
                continue;
            }
            let name = long.split_once('=').map_or(long, |(name, _)| name);
            if (0..2 + name.chars().count()).any(|at| word.expansion_at(at)) {
                return unreadable;
            }
            match long.split_once('=') {
                Some((name, _))
                    if wrapper.long_value_options.contains(&name)
                        || wrapper.long_optional_value_options.contains(&name) => {}
                None if wrapper.long_flags.contains(&long)
                    || wrapper.long_optional_value_options.contains(&long) => {}
                None if wrapper.long_value_options.contains(&long) => {
                    let value = words.get(index).ok_or(Unread::Unreadable)?;
                    if value.unquoted_expansion {
                        return unreadable;
                    }
                    index += 1;
                }
                _ => return unreadable,
            }
            continue;
        }
        let Some(letters) = token.strip_prefix('-') else {
            if wrapper.name == "sudo" && is_sudo_assignment(word) {
                environment.push(Assignment::from_word(word));
                index += 1;
                continue;
            }
            break;
        };
        index += 1;
        if wrapper.numeric_options && is_adjustment(letters) {
            if word.is_dynamic() {
                return unreadable;
            }
            continue;
        }
        for (offset, (position, letter)) in letters.char_indices().enumerate() {
            if word.expansion_at(1 + offset) {
                return unreadable;
            }
            if wrapper.flags.contains(&letter) {
                continue;
            }
            if !wrapper.value_options.contains(&letter) {
                return unreadable;
            }
            if position + letter.len_utf8() == letters.len() {
                let value = words.get(index).ok_or(Unread::Unreadable)?;
                if value.unquoted_expansion {
                    return unreadable;
                }
                index += 1;
            }
            break;
        }
    }
    let mut skips = wrapper.positional_skips;
    while let Some(word) = words.get(index) {
        if word.unquoted_expansion || word.starts_with_expansion() {
            return unreadable;
        }
        if is_wrapper_assignment(wrapper, word) {
            environment.push(Assignment::from_word(word));
            index += 1;
            continue;
        }
        // A run-time word here may itself be an assignment (`env a"$X"`).
        if word.is_dynamic() {
            return unreadable;
        }
        if skips == 0 {
            break;
        }
        skips -= 1;
        index += 1;
    }
    if index >= words.len() {
        return Ok(None);
    }
    Ok(Some(join_raw(&words[index..])))
}

/// busybox runs the applet its first argument names, a shell among them.
fn busybox_payload(words: &[ShellWord]) -> Result<Option<String>, Unread> {
    let Some(applet) = words.get(1) else {
        return Ok(None);
    };
    if applet.is_dynamic() {
        return Err(Unread::Unreadable);
    }
    if applet.text.starts_with('-') {
        return if BUSYBOX_INFO_OPTIONS.contains(&applet.text.as_str()) {
            Ok(None)
        } else {
            Err(Unread::Unreadable)
        };
    }
    Ok(Some(join_raw(&words[1..])))
}

/// eval joins its arguments with spaces and runs the result as a script. An
/// argument the shell expands first decides that script at run time.
fn eval_payload(args: &[ShellWord]) -> Result<Option<String>, Unread> {
    let args = match args.first() {
        Some(first) if first.text == "--" && !first.is_dynamic() => &args[1..],
        _ => args,
    };
    if args.iter().any(ShellWord::is_dynamic) {
        return Err(Unread::Unreadable);
    }
    if args.first().is_some_and(|word| word.text.starts_with('-')) {
        return Err(Unread::Unreadable);
    }
    let script = args
        .iter()
        .map(|word| word.text.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    Ok((!script.trim().is_empty()).then_some(script))
}

/// Where the script starts in the word at `index`, when that word holds it.
fn script_offset(arguments: &ShellArguments, index: usize, word: &ShellWord) -> Option<usize> {
    if arguments.script_word == Some(index) {
        return Some(0);
    }
    if arguments.script_word.is_none() && arguments.script_option == Some(index) {
        let script = arguments.script.as_deref()?;
        return word
            .text
            .chars()
            .count()
            .checked_sub(script.chars().count());
    }
    None
}

/// The script a shell runs, from its own words. Every word that decides which
/// one is the script (its options and their values, the script itself, and
/// the first operand when the shell reads a file or stdin) must reach the
/// shell as written.
fn shell_payload(
    program: &str,
    args: &[ShellWord],
    here_strings: &[String],
) -> Result<Option<String>, Unread> {
    let texts: Vec<String> = args.iter().map(|word| word.text.clone()).collect();
    let arguments = shell_arguments(program, &texts)
        .ok_or(Unread::Unreadable)?
        .map_err(|_| Unread::Unreadable)?;
    let reads_input = arguments.script.is_none() || arguments.reads_input_after;
    let end = if reads_input {
        arguments.read + 1
    } else {
        arguments.read
    };
    for (index, word) in args.iter().enumerate().take(end) {
        if let Some(offset) = script_offset(&arguments, index, word) {
            // A script the outer shell splits, globs or decodes per shell,
            // or whose program is decided at run time, cannot be read.
            if word.unquoted_expansion || word.begins_with_expansion(offset) {
                return Err(Unread::Unreadable);
            }
            continue;
        }
        if word.unquoted_expansion {
            return Err(Unread::Unreadable);
        }
        if word.quoted_expansion {
            // A script file named at run time is as unseen as any other, as
            // long as it cannot turn out to be an option: it begins with
            // literal text other than a dash, or (in a Bourne shell, where
            // no option letter is `/`) holds a literal `/`.
            let operand = reads_input && index == arguments.read;
            let never_an_option = (!word.starts_with_expansion()
                && !word.text.starts_with(['-', '+']))
                || (is_bourne(program) && word.literal_slash);
            if !(operand && never_an_option) {
                return Err(Unread::Unreadable);
            }
        }
    }
    let mut parts: Vec<String> = arguments.script.into_iter().collect();
    let reads_stdin = reads_input && arguments.read >= args.len();
    if reads_stdin {
        parts.extend(here_strings.iter().cloned());
    }
    Ok(Some(parts.join("\n")))
}

/// The program a segment runs, case folded and without `.exe`: on the
/// case-insensitive filesystems this CLI runs on, `BASH -c` execs bash.
fn program_name(word: &ShellWord) -> String {
    super::command_shape::canonical_program(super::approval::strip_path(&word.text))
}

/// True for every program whose arguments this layer or the command-shape
/// walk reads as another command line.
fn looks_through(name: &str) -> bool {
    shell_arguments(name, &[]).is_some()
        || name == "busybox"
        || name == "eval"
        || WRAPPERS.iter().any(|wrapper| wrapper.name == name)
        || super::command_shape::looks_through(name)
}

/// An option that hands a shell its script inline: `-c`, a cluster holding
/// `c` or fish's `C` (`-ec`, `-lc`), or `--command`/`--init-command`.
fn hands_an_inline_script(word: &ShellWord) -> bool {
    let text = word.text.as_str();
    if let Some(long) = text.strip_prefix("--") {
        return ["command", "init-command"]
            .iter()
            .any(|name| long == *name || long.starts_with(&format!("{name}=")));
    }
    text.strip_prefix(['-', '+'])
        .is_some_and(|letters| letters.contains(['c', 'C']))
}

/// What a program named wholly at run time runs, read as a shell would when
/// its leading options (up to the first word that is not one, past the value
/// of a value-taking shell option such as `-o pipefail`, `-O extglob` or
/// `--rcfile x`) include an inline-script option: the next word after any
/// `--`, as `bash -c` reads it. Unreadable when a word from that option on is
/// decided at run time (`$0 -c "$CMD"`, `"$SHELL" -o pipefail -c "$CMD"`).
/// With no such option (`"$PYTHON" -m pytest`, PowerShell's
/// `$x = ... -Recurse`) it is an ordinary program. `$CC -Wall -c foo.c` hands
/// back `foo.c`, which is harmless to read as a command.
fn run_time_program_payload(args: &[ShellWord]) -> Result<Option<String>, Unread> {
    let mut leading = 0;
    let mut inline = None;
    while let Some(word) = args.get(leading) {
        let text = word.text.as_str();
        if text == "--" || !text.starts_with(['-', '+']) {
            break;
        }
        if inline.is_none() && hands_an_inline_script(word) {
            inline = Some(leading);
        }
        leading += 1;
        // zsh's `-O` takes no value, so a following option is not one.
        if takes_a_shell_option_value(text)
            && args
                .get(leading)
                .is_some_and(|value| !value.text.starts_with(['-', '+']))
        {
            leading += 1;
        }
    }
    let Some(at) = inline else {
        return Ok(None);
    };
    if args[at..].iter().any(ShellWord::is_dynamic) {
        return Err(Unread::Unreadable);
    }
    let script_at = if args.get(leading).is_some_and(|word| word.text == "--") {
        leading + 1
    } else {
        leading
    };
    let script = args.get(script_at).map(|word| word.text.trim().to_string());
    Ok(script.filter(|script| !script.is_empty()))
}

/// A shell option that may take the next word as its value: a short cluster
/// ending in `o` or `O` (`-o pipefail`, `-eo pipefail`, `+O extglob`) or one
/// of the Bourne shells' long value options.
fn takes_a_shell_option_value(text: &str) -> bool {
    if text.starts_with("--") {
        return matches!(text, "--rcfile" | "--init-file" | "--emulate");
    }
    text.len() > 1 && text.ends_with(['o', 'O'])
}

/// The command line a wrapper segment will run. `Ok(None)` when the segment
/// is not a wrapper or carries no command line; `Err(())` when it cannot be
/// tokenised or its options cannot be read with certainty, which every caller
/// treats as a command it cannot vouch for.
pub(crate) fn wrapped_payload_checked(segment: &str) -> Result<Option<String>, ()> {
    read_wrapped_payload(segment).map_err(|_| ())
}

/// [`wrapped_payload_checked`], saying why a payload could not be named.
pub(crate) fn read_wrapped_payload(segment: &str) -> Result<Option<String>, Unread> {
    read_wrapped_payload_with_environment(segment, &mut Vec::new())
}

/// [`read_wrapped_payload`], also handing back the `NAME=value` words a
/// wrapper such as `env` or `sudo` sets for the command it runs.
pub(crate) fn read_wrapped_payload_with_environment(
    segment: &str,
    environment: &mut Vec<Assignment>,
) -> Result<Option<String>, Unread> {
    let command = read_simple_command(segment.trim()).map_err(|()| Unread::Unparsed)?;
    let words = command.command_words();
    let Some(first) = words.first() else {
        return Ok(None);
    };
    let name = if !first.is_dynamic() {
        program_name(first)
    } else if let Some(base) = first.literal_base_name() {
        super::command_shape::canonical_program(&base)
    } else {
        // A program named at run time (`$0`, `"$SHELL"`, `/bin/ba?h`,
        // `$(which sh)`) may be any shell.
        return run_time_program_payload(&words[1..]);
    };
    if !looks_through(&name) {
        return Ok(None);
    }
    if command.unplaced {
        return Err(Unread::Unreadable);
    }
    if name == "env"
        && words.iter().skip(1).any(|word| {
            let token = word.text.as_str();
            token.starts_with("--split-string")
                || (token.starts_with('-') && !token.starts_with("--") && token.contains('S'))
        })
    {
        return Err(Unread::Unreadable);
    }
    let payload = if shell_arguments(&name, &[]).is_some() {
        shell_payload(&name, &words[1..], &command.here_strings)?
    } else if name == "busybox" {
        busybox_payload(words)?
    } else if name == "eval" {
        eval_payload(&words[1..])?
    } else if let Some(wrapper) = WRAPPERS.iter().find(|wrapper| wrapper.name == name) {
        wrapper_payload(wrapper, words, environment)?
    } else if super::command_shape::spawns_a_shell(&name) && words.len() > 1 {
        // su, runuser, pkexec and the like run a command, or a shell, by a
        // grammar not read here. The shells outside the grammars (pwsh, cmd,
        // nu) stay readable as programs, since the PowerShell tool runs every
        // command through one; whatever they show is still convicted.
        return Err(Unread::Unreadable);
    } else {
        return Ok(None);
    };
    let Some(payload) = payload else {
        return Ok(None);
    };
    let payload = payload.trim().to_string();
    Ok((!payload.is_empty()).then_some(payload))
}

/// The text glued to an option: a `-c` cluster's script (`-c'rm -rf x'`,
/// `-Cx`) or a long option's `=` value.
fn attached_text(text: &str) -> Option<&str> {
    if let Some(long) = text.strip_prefix("--") {
        return long.split_once('=').map(|(_, value)| value);
    }
    let letters = text.strip_prefix(['-', '+'])?;
    let at = letters.find(['c', 'C'])?;
    Some(&letters[at + 1..])
}

/// The most words a shell or wrapper segment may have for its every run of
/// words to be gathered; past it the line is too long to check that way.
const MAX_CANDIDATE_WORDS: usize = 256;

/// Every command line a shell or wrapper segment could be running, read as
/// widely as its words allow: each word as a script, each option's attached
/// text, each run of words from any position on, and any here-string. Used
/// only to convict: a forbidden command visible anywhere in the line is still
/// refused when the grammar cannot say which word is the script. `None` when
/// the segment is too long to gather from, which callers treat as unreadable.
pub(crate) fn conviction_candidates(segment: &str) -> Option<Vec<String>> {
    let Ok(command) = read_simple_command(segment.trim()) else {
        return Some(Vec::new());
    };
    let words = command.command_words();
    let Some(first) = words.first() else {
        return Some(Vec::new());
    };
    // A program named at run time (`$0`, `"$SHELL"`) may be any shell or
    // wrapper, so its words are gathered as one's would be.
    if !first.is_dynamic() && !looks_through(&program_name(first)) {
        return Some(Vec::new());
    }
    if words.len() > MAX_CANDIDATE_WORDS {
        return None;
    }
    let mut candidates = Vec::new();
    for (index, word) in words.iter().enumerate().skip(1) {
        candidates.push(word.text.clone());
        if let Some(attached) = attached_text(&word.text) {
            candidates.push(attached.to_string());
        }
        candidates.push(join_raw(&words[index..]));
    }
    candidates.extend(command.here_strings.iter().cloned());
    candidates.retain(|candidate| !candidate.trim().is_empty());
    Some(candidates)
}

#[cfg(test)]
fn wrapped_payload(segment: &str) -> Option<String> {
    wrapped_payload_checked(segment).ok().flatten()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_bare_name_or_a_system_directory_is_a_trusted_spelling() {
        assert!(program_spelling_is_trusted("cat"));
        assert!(program_spelling_is_trusted("/usr/bin/cat"));
        assert!(program_spelling_is_trusted("/bin/ls"));
        assert!(program_spelling_is_trusted("/opt/homebrew/bin/rg"));
        assert!(!program_spelling_is_trusted("./cat"));
        assert!(!program_spelling_is_trusted("../bin/cat"));
        assert!(!program_spelling_is_trusted("node_modules/.bin/cat"));
        assert!(!program_spelling_is_trusted("/usr/bin/../../tmp/cat"));
        assert!(!program_spelling_is_trusted("/tmp/cat"));
        assert!(!program_spelling_is_trusted(
            "C:\\Windows\\System32\\cmd.exe"
        ));
        assert!(!program_spelling_is_trusted("/usr/bin/"));
        assert!(!program_spelling_is_trusted(""));
    }

    #[test]
    fn a_wrapper_hands_back_the_command_line_it_runs() {
        assert_eq!(
            wrapped_payload("sh -c 'rm -rf /tmp/x'").as_deref(),
            Some("rm -rf /tmp/x")
        );
        assert_eq!(
            wrapped_payload("bash -lc \"git push --force\"").as_deref(),
            Some("git push --force")
        );
        assert_eq!(
            wrapped_payload("env FOO=1 BAR=2 rm -rf build").as_deref(),
            Some("rm -rf build")
        );
        assert_eq!(
            wrapped_payload("sudo -u root systemctl stop nginx").as_deref(),
            Some("systemctl stop nginx")
        );
        assert_eq!(
            wrapped_payload("timeout 5s killall node").as_deref(),
            Some("killall node")
        );
        assert_eq!(
            wrapped_payload("nice -n 10 mkfs.ext4 /dev/sda1").as_deref(),
            Some("mkfs.ext4 /dev/sda1")
        );
        assert_eq!(
            wrapped_payload("/usr/bin/env rm -rf build").as_deref(),
            Some("rm -rf build")
        );
        // A wrapper hands on its words as written, so an expansion is still
        // one when the next layer reads them.
        assert_eq!(
            wrapped_payload("env bash -c $X 'rm -rf /'").as_deref(),
            Some("bash -c $X 'rm -rf /'")
        );
    }

    #[test]
    fn a_segment_with_no_payload_to_look_through_is_left_alone() {
        assert_eq!(wrapped_payload("ls -la"), None);
        assert_eq!(wrapped_payload("env"), None);
        assert_eq!(wrapped_payload("sh"), None);
        assert_eq!(wrapped_payload("sh script.sh"), None);
        assert_eq!(wrapped_payload("sudo -u root"), None);
        assert_eq!(wrapped_payload("sh -c 'unterminated"), None);
        assert_eq!(wrapped_payload("sh -c ''"), None);
        assert_eq!(wrapped_payload("exec > build.log"), None);
        assert_eq!(wrapped_payload("su"), None);
    }

    #[test]
    fn words_are_read_with_the_quoting_the_shell_sees() {
        let word = read_one_word("'a?b'").unwrap();
        assert_eq!(word.text, "a?b");
        assert!(!word.is_dynamic());
        let word = read_one_word("a?b").unwrap();
        assert!(word.unquoted_expansion);
        let word = read_one_word("\"$PATH:./bin\"").unwrap();
        assert!(word.quoted_expansion && !word.unquoted_expansion);
        assert!(word.begins_with_expansion(0));
        let word = read_one_word("$'rm\\x20-rf /'").unwrap();
        assert_eq!(word.text, "rm -rf /");
        assert!(word.unquoted_expansion);
        let word = read_one_word("\"cd $DIR && make\"").unwrap();
        assert!(!word.begins_with_expansion(0));
        assert!(read_one_word("'open").is_none());
        assert!(read_one_word("a b").is_none());

        let command = read_simple_command("bash -c 2>&1 >/dev/null 'x' <<< 'y'").unwrap();
        let texts: Vec<&str> = command.words.iter().map(|w| w.text.as_str()).collect();
        assert_eq!(texts, ["bash", "-c", "x"]);
        assert_eq!(command.here_strings, ["y"]);
        assert!(!command.unplaced);
        assert!(read_simple_command("bash {fd}>x -c y").unwrap().unplaced);
    }

    #[test]
    fn the_word_reader_agrees_with_shlex_on_plain_spellings() {
        for command in READABLE_FORBIDDEN_FORMS {
            if command.contains(['<', '>']) {
                continue;
            }
            let ours: Vec<String> = read_simple_command(command)
                .unwrap()
                .words
                .into_iter()
                .map(|word| word.text)
                .collect();
            assert_eq!(Some(ours), shlex::split(command), "{command}");
        }
    }

    // CLI-SHELL-OPTION-SKIPS-NEVER-RUN-01: each spelling in these tables must
    // reach the script it runs, and a spelling that cannot be read with
    // certainty must say so instead of reporting no script. The tables are
    // best effort; CLI-NEVER-RUN-FLOOR-SPELLINGS-01 lists known misses.

    use crate::features::exec::exec_policy::{
        command_argvs, default_policy, evaluate, evaluate_command,
    };
    use crate::permissions::PermissionStore;
    use crate::safety::{classify_command, CommandSafety};
    use agiworkforce_execpolicy::Decision;

    const FORBIDDEN: &str = "rm -rf /";

    /// Spellings whose script is certain, with the shell or wrapper read the
    /// way the probe table in the W2-T1 report shows it runs.
    const READABLE_FORBIDDEN_FORMS: &[&str] = &[
        // An option with a value before `-c`.
        "bash -o pipefail -c 'rm -rf /'",
        "bash +o pipefail -c 'rm -rf /'",
        "bash -O extglob -c 'rm -rf /'",
        "bash +O extglob -c 'rm -rf /'",
        "sh -o errexit -c 'rm -rf /'",
        "zsh -o pipefail -c 'rm -rf /'",
        "ksh -o pipefail -c 'rm -rf /'",
        "bash -co pipefail 'rm -rf /'",
        "bash -o pipefail -o nounset -c 'rm -rf /'",
        "bash -euo pipefail -c 'rm -rf /'",
        // Clustered flags.
        "bash -ec 'rm -rf /'",
        "bash -lc 'rm -rf /'",
        "bash -xec 'rm -rf /'",
        "bash -ce 'rm -rf /'",
        "bash +ec 'rm -rf /'",
        // Long options.
        "bash --norc -c 'rm -rf /'",
        "bash --noprofile --norc -c 'rm -rf /'",
        "bash --login -c 'rm -rf /'",
        "bash --rcfile /tmp/rc -c 'rm -rf /'",
        "zsh --emulate sh -c 'rm -rf /'",
        // `--` and `-` end the options; the script is still the next word.
        "bash -c -- 'rm -rf /'",
        "bash -c - 'rm -rf /'",
        // `-c` after other options, and options after `-c`.
        "bash -e -c 'rm -rf /'",
        "bash -x -e -c 'rm -rf /'",
        "bash -c -e 'rm -rf /'",
        "bash -c -o pipefail 'rm -rf /'",
        "bash -c 'rm -rf /' name arg",
        // Every shell the module recognises.
        "sh -c 'rm -rf /'",
        "dash -c 'rm -rf /'",
        "ksh -c 'rm -rf /'",
        "ash -c 'rm -rf /'",
        "zsh -c 'rm -rf /'",
        "rbash -c 'rm -rf /'",
        "rksh -c 'rm -rf /'",
        "fish -c 'rm -rf /'",
        "fish -c'rm -rf /'",
        "fish --command 'rm -rf /'",
        "fish --command='rm -rf /'",
        "fish -l -c 'rm -rf /'",
        "fish --init-command 'rm -rf /'",
        "csh -c 'rm -rf /'",
        "tcsh -fc 'rm -rf /'",
        "csh -c 'rm -rf /' -x",
        "/bin/bash -o pipefail -c 'rm -rf /'",
        "BASH -o pipefail -c 'rm -rf /'",
        "busybox sh -c 'rm -rf /'",
        "busybox ash -o pipefail -c 'rm -rf /'",
        "busybox rm -rf /",
        // The running shell removes a redirection wherever it stands, so the
        // shell receives the words around it.
        "bash >/dev/null -c 'rm -rf /'",
        "bash 2>&1 -o pipefail -c 'rm -rf /'",
        "bash -c >/dev/null 'rm -rf /'",
        "bash -c > /dev/null 'rm -rf /'",
        "bash -c 2>&1 'rm -rf /'",
        "csh -c >/dev/null 'rm -rf /'",
        "fish -c >/dev/null 'rm -rf /'",
        "nohup bash -c >/dev/null 'rm -rf /'",
        "timeout 5 bash -c >/dev/null 'rm -rf /'",
        "sudo >/dev/null rm -rf /",
        // A here-string is the script of a shell reading stdin.
        "bash <<< 'rm -rf /'",
        // Wrappers the module looks through, alone and around a shell.
        "env bash -o pipefail -c 'rm -rf /'",
        "env -i FOO=1 bash -ec 'rm -rf /'",
        "env - rm -rf /",
        "env -u HOME rm -rf /",
        "env --unset=HOME rm -rf /",
        // env sets any word holding `=`, identifier or not.
        "env A.B=1 rm -rf /",
        "sudo bash -o pipefail -c 'rm -rf /'",
        "sudo -u root rm -rf /",
        "sudo -Eu root rm -rf /",
        "sudo -uroot rm -rf /",
        "sudo --user=root rm -rf /",
        "sudo -D /tmp rm -rf /",
        "sudo --preserve-env=PATH rm -rf /",
        // sudo reads more options after an assignment.
        "sudo FOO=1 -u root rm -rf /",
        "doas -u root rm -rf /",
        "nice -n 10 bash -o pipefail -c 'rm -rf /'",
        "nice -10 rm -rf /",
        "nice --adjustment=5 rm -rf /",
        "timeout 5 bash -o pipefail -c 'rm -rf /'",
        "timeout -s KILL 5 rm -rf /",
        "timeout --kill-after=1 5 rm -rf /",
        "nohup bash -o pipefail -c 'rm -rf /'",
        "setsid -f rm -rf /",
        "stdbuf -oL rm -rf /",
        "stdbuf -o L rm -rf /",
        "command rm -rf /",
        "chroot --userspec=root / rm -rf /",
        "chroot -u root / rm -rf /",
        "sudo --no-update -n rm -rf /",
        "sudo env nice -n 5 sh -o pipefail -c 'bash -ec \"rm -rf /\"'",
        "exec rm -rf /",
        "exec -a name rm -rf /",
        "time rm -rf /",
        "time -p rm -rf /",
    ];

    /// Spellings whose script cannot be read with certainty (the shells that
    /// share a name disagree, an option is outside the tables, or the shell
    /// rewrites a word that decides the script) but whose forbidden command
    /// stands in plain sight as a word or a run of words. The floor still
    /// refuses them.
    const UNREADABLE_VISIBLE_FORBIDDEN_FORMS: &[&str] = &[
        // bash errors, zsh and ksh read `pipefail` as the value: no agreement.
        "bash -opipefail -c 'rm -rf /'",
        "zsh -opipefail -c 'rm -rf /'",
        // A value option inside a cluster.
        "bash -oe pipefail -c 'rm -rf /'",
        // zsh reads `-O` as a flag, bash as an option with a value.
        "zsh -O -c 'rm -rf /' ls",
        // ksh reads `-o` before an option as having no value.
        "ksh -o -c 'rm -rf /'",
        // ksh `-R` and `-T` take values, zsh `-b` ends the options.
        "ksh -R file -c 'rm -rf /'",
        "zsh -b -c 'rm -rf /'",
        "bash --frobnicate -c 'rm -rf /'",
        "bash --rcfile=/tmp/rc -c 'rm -rf /'",
        // bash reads `-rcfile` as `--rcfile`, and `sh` may be bash.
        "bash -rcfile ls -c 'rm -rf /'",
        "sh -rcfile /dev/null -c 'rm -rf /'",
        "bash -init-file ls -c 'rm -rf /'",
        // Later `-c` wins in csh; fish runs every one.
        "csh -c ls -c 'rm -rf /'",
        "fish -c ls -c 'rm -rf /'",
        "fish --comm 'rm -rf /'",
        "busybox --install rm -rf /",
        "sudo -Z rm -rf /",
        "sudo -h rm -rf /",
        "sudo -h somehost rm -rf /",
        "env --frobnicate rm -rf /",
        "nice -q rm -rf /",
        "timeout -Q 5 rm -rf /",
        // The running shell splits or drops an unquoted expansion, and
        // decodes `$'...'` in some shells only.
        "bash $NOTSET -c 'rm -rf /'",
        "bash -o $OPTS 'rm -rf /'",
        "bash -c $NOTSET 'rm -rf /'",
        "bash -c $'rm -rf /'",
        "bash $(echo -c) 'rm -rf /'",
        "env $NOTSET rm -rf /",
        "timeout $(echo 5) rm -rf /",
        "busybox $APPLET -c 'rm -rf /'",
        // dash and ksh read `&>` as `&` then `>`, bash as one redirection.
        "bash -c &>/dev/null 'rm -rf /'",
        // Shells and privileged wrappers whose grammar is not read here.
        "su -c 'rm -rf /'",
        "runuser -u root -c 'rm -rf /'",
        "pkexec rm -rf /",
    ];

    /// Unreadable spellings with no forbidden command in sight: no saved allow
    /// rule may waive the line, and it is asked about whenever it runs without
    /// the OS sandbox; inside the sandbox it runs contained.
    const UNREADABLE_HIDDEN_FORMS: &[&str] = &[
        "bash -c",
        "sudo $CMD",
        "bash -c \"$(echo rm -rf /)\"",
        "bash -c `echo rm -rf /`",
        "bash -c \"$CMD\"",
        "bash \"$SCRIPT\"",
        "env a\"$X\" true",
        // A quoted expansion where getopt looks for options may be one:
        // `X=-s; timeout "$X" KILL 5 echo hi` runs `echo hi`.
        "timeout \"$T\" cargo test",
        "bash {fd}>/dev/null -c 'true'",
        // dash and ksh start a new command at `&>`'s `&`.
        "nohup true &>/dev/null bash -c \"$CMD\"",
        // A program named at run time handed a run-time script, also past
        // a value-taking option before `-c`.
        "\"$SHELL\" -c \"$CMD\"",
        "$0 -ec \"$CMD\"",
        "\"$SHELL\" -o pipefail -c \"$CMD\"",
        "\"$SHELL\" -eo pipefail -c \"$CMD\"",
        "$0 -O extglob -c \"$CMD\"",
        "\"$SHELL\" --rcfile x -c \"$CMD\"",
    ];

    /// Follows wrappers until one cannot be read; true when one could not.
    fn reaches_an_unreadable_level(command: &str) -> bool {
        let mut segment = command.to_string();
        for _ in 0..8 {
            match wrapped_payload_checked(&segment) {
                Ok(Some(payload)) => segment = payload,
                Ok(None) => return false,
                Err(()) => return true,
            }
        }
        false
    }

    #[test]
    fn a_readable_shell_or_wrapper_line_hands_back_the_script_it_runs() {
        for command in READABLE_FORBIDDEN_FORMS {
            let mut segment = (*command).to_string();
            for _ in 0..8 {
                match wrapped_payload_checked(&segment) {
                    Ok(Some(payload)) => segment = payload,
                    Ok(None) => break,
                    Err(()) => panic!("`{command}` must be readable, stuck at `{segment}`"),
                }
            }
            assert_eq!(segment, FORBIDDEN, "`{command}` must reach the script");
        }
    }

    #[test]
    fn a_readable_shell_or_wrapper_line_running_a_floor_command_is_forbidden() {
        let policy = default_policy();
        for command in READABLE_FORBIDDEN_FORMS {
            assert_eq!(
                evaluate(&policy, command),
                Decision::Forbidden,
                "`{command}` must be refused by the never-run floor"
            );
            assert_eq!(
                classify_command(command),
                CommandSafety::Dangerous,
                "`{command}` must be classified Dangerous"
            );
        }
    }

    #[test]
    fn an_unreadable_line_with_a_forbidden_command_in_sight_is_forbidden() {
        let policy = default_policy();
        for command in UNREADABLE_VISIBLE_FORBIDDEN_FORMS.iter().chain(&[
            "env bash -rcfile ls -c 'rm -rf /'",
            "timeout 30 ksh -o -c 'rm -rf /'",
            "nohup zsh -O -c 'rm -rf /' ls",
        ]) {
            assert!(
                reaches_an_unreadable_level(command),
                "`{command}` must be unreadable, not read as a decoy"
            );
            let evaluation = evaluate_command(&policy, command);
            assert_eq!(evaluation.decision, Decision::Forbidden, "`{command}`");
            assert!(evaluation.matched_rule, "`{command}`");
            // No saved allow rule waives a Dangerous line.
            assert_eq!(
                classify_command(command),
                CommandSafety::Dangerous,
                "`{command}`"
            );
        }
    }

    #[test]
    fn an_unreadable_line_with_nothing_in_sight_is_never_waived_and_asks_unsandboxed() {
        let policy = default_policy();
        for command in UNREADABLE_HIDDEN_FORMS {
            assert!(reaches_an_unreadable_level(command), "`{command}`");
            let evaluation = evaluate_command(&policy, command);
            assert_ne!(evaluation.decision, Decision::Allow, "`{command}`");
            // `unreadable` is what makes the bash tool ask, even when the
            // session runs without confirmations, whenever the command runs
            // without the OS sandbox.
            assert!(evaluation.unreadable, "`{command}` must be unreadable");
            assert_eq!(
                classify_command(command),
                CommandSafety::Dangerous,
                "`{command}`"
            );
        }
    }

    #[test]
    fn an_unreadable_privileged_wrapper_stays_dangerous() {
        assert_eq!(
            classify_command("sudo -Z rm -rf /"),
            CommandSafety::Dangerous
        );
        assert_eq!(classify_command("sudo -h ls"), CommandSafety::Dangerous);
    }

    #[test]
    fn a_line_that_cannot_be_split_is_unknown_rather_than_dangerous() {
        assert_eq!(read_wrapped_payload("echo \"it's"), Err(Unread::Unparsed));
        assert_eq!(classify_command("echo \"it's"), CommandSafety::Unknown);
    }

    #[test]
    fn a_benign_shell_line_reads_the_same_with_or_without_options() {
        let policy = default_policy();
        let plain = "bash -c 'ls'";
        for command in [
            "bash -o pipefail -c 'ls'",
            "bash -ec 'ls'",
            "bash -lc 'ls'",
            "bash --norc --noprofile -c 'ls'",
            "bash -c -- 'ls'",
            "bash -O extglob -c 'ls'",
            "bash -c 'ls' 2>&1",
            "bash -c >/dev/null 'ls'",
        ] {
            assert_eq!(
                wrapped_payload_checked(command),
                Ok(Some("ls".to_string())),
                "{command}"
            );
            assert_eq!(
                evaluate(&policy, command),
                evaluate(&policy, plain),
                "{command}"
            );
            assert_eq!(
                classify_command(command),
                classify_command(plain),
                "{command}"
            );
        }
        assert_ne!(evaluate(&policy, plain), Decision::Forbidden);
    }

    /// A store with one unrelated saved deny rule: a line that cannot be read
    /// is refused outright under it, so a readable one must stay readable.
    fn store_with_a_deny_rule() -> PermissionStore {
        let mut store = PermissionStore::default();
        store.deny_always("git push --force");
        store
    }

    #[test]
    fn a_shell_running_a_script_file_or_stdin_has_no_inline_script() {
        let policy = default_policy();
        let store = store_with_a_deny_rule();
        for command in [
            "bash script.sh",
            "sh ./build.sh --release",
            "bash -e script.sh",
            "bash -o pipefail script.sh",
            "bash -- script.sh",
            "bash -s",
            "zsh",
            "csh script.csh",
            "fish script.fish",
            "busybox --list",
            "bash --version",
            "bash script.sh > build.log 2>&1",
            // A script file named through a quoted expansion with a `/` in it,
            // a redirect or a heredoc reads like `bash script.sh`.
            "bash \"$SCRIPT_DIR/build.sh\"",
            "sh \"$HOME/.local/bin/setup.sh\"",
            "bash \"./$NAME\"",
            "bash < scripts/setup.sh",
            "bash <<'EOF'",
        ] {
            assert_eq!(wrapped_payload_checked(command), Ok(None), "{command}");
            assert_ne!(evaluate(&policy, command), Decision::Forbidden, "{command}");
        }
        for command in [
            "bash \"$SCRIPT_DIR/build.sh\"",
            "sh \"$HOME/.local/bin/setup.sh\"",
            "bash < scripts/setup.sh",
            "bash <<'EOF'\nnpm test\nEOF",
        ] {
            let evaluation = evaluate_command(&policy, command);
            assert!(
                !evaluation.matched_rule,
                "`{command}` must not force a prompt"
            );
            assert!(!evaluation.unreadable, "`{command}` must be readable");
            assert!(command_argvs(command).is_some(), "{command}");
            assert_ne!(store.check_command(command), Some(false), "{command}");
        }
    }

    #[test]
    fn a_forbidden_command_in_sight_is_refused_even_where_it_is_not_the_script() {
        // bash runs `script.sh` here, but the floor convicts what it can see.
        let command = "bash script.sh -c 'rm -rf /'";
        assert_eq!(wrapped_payload_checked(command), Ok(None));
        assert_eq!(evaluate(&default_policy(), command), Decision::Forbidden);
    }

    #[test]
    fn a_shell_line_too_long_to_gather_from_is_unreadable() {
        let padded = format!(
            "bash -c 'true' {}",
            vec!["x"; MAX_CANDIDATE_WORDS].join(" ")
        );
        let evaluation = evaluate_command(&default_policy(), &padded);
        assert!(evaluation.unreadable);
        assert_ne!(evaluation.decision, Decision::Allow);
        assert!(command_argvs(&padded).is_none());
        let short = "bash -c 'true' x x x";
        assert!(!evaluate_command(&default_policy(), short).unreadable);
    }

    #[test]
    fn fish_running_an_init_command_still_reads_its_input() {
        let policy = default_policy();
        assert_eq!(
            wrapped_payload_checked("fish -C true evil.fish"),
            Ok(Some("true".to_string()))
        );
        // The here-string is what fish reads after the init command.
        assert_eq!(
            evaluate(&policy, "fish -C ls <<< 'rm -rf /'"),
            Decision::Forbidden
        );
        assert_eq!(
            classify_command("fish -C ls <<< 'rm -rf /'"),
            CommandSafety::Dangerous
        );
    }

    #[test]
    fn ordinary_wrapped_commands_are_still_read() {
        let policy = default_policy();
        let store = store_with_a_deny_rule();
        for (command, payload) in [
            ("env FOO=1 cargo test", "cargo test"),
            ("env FOO='a?b' pnpm test", "pnpm test"),
            ("env -i PATH=/bin ls", "ls"),
            (
                "env DATABASE_URL='postgres://localhost/db?sslmode=disable' pnpm test",
                "pnpm test",
            ),
            ("env CONFIG='{\"a\":1}' node x.js", "node x.js"),
            ("env GLOB='src/**/*.ts' npm run lint", "npm run lint"),
            (
                "env PATH=\"$PATH:./node_modules/.bin\" vitest run",
                "vitest run",
            ),
            ("timeout 30 cargo test", "cargo test"),
            ("timeout --foreground 30s npm test", "npm test"),
            ("nice -n 5 make", "make"),
            ("nohup npm start", "npm start"),
            ("stdbuf -oL tail -f log", "tail -f log"),
            ("sudo -n true", "true"),
            ("sudo -u x ls", "ls"),
            ("sudo -u \"$USER\" ls", "ls"),
            ("command -v git", "git"),
            ("time cargo test", "cargo test"),
            ("bash -c 'echo $HOME > out'", "echo $HOME > out"),
            ("bash -euo pipefail -c 'npm test'", "npm test"),
            ("bash -c \"cd $DIR && make\"", "cd $DIR && make"),
            // fish's attached script is read once the grammar has found it.
            ("fish -c'echo $HOME'", "echo $HOME"),
            ("fish --command='ls *.rs'", "ls *.rs"),
        ] {
            assert_eq!(
                wrapped_payload_checked(command),
                Ok(Some(payload.to_string())),
                "{command}"
            );
            let evaluation = evaluate_command(&policy, command);
            assert!(
                !evaluation.matched_rule,
                "`{command}` must not force a prompt"
            );
            assert!(!evaluation.unreadable, "`{command}` must be readable");
            assert_ne!(evaluation.decision, Decision::Forbidden, "{command}");
            assert!(command_argvs(command).is_some(), "{command}");
            assert_ne!(store.check_command(command), Some(false), "{command}");
        }
    }

    /// The splitters leave a subshell's `)` on its last command, and `&>`
    /// glued to its target. Neither hides a command when nothing but more
    /// `)` or redirections follows; a word after either one still does.
    #[test]
    fn a_closing_paren_or_a_final_ampersand_redirection_leaves_the_payload_readable() {
        for (segment, payload) in [
            ("env CI=1 pnpm test)", "pnpm test"),
            ("env CI=1 pnpm test))", "pnpm test"),
            ("timeout 600 cargo test) > build.log 2>&1", "cargo test"),
            ("timeout 600 cargo test &> test.log", "cargo test"),
            ("command -v git &>/dev/null", "git"),
            ("nohup pnpm dev &> dev.log", "pnpm dev"),
            ("nice -n 5 make &>> build.log", "make"),
        ] {
            assert_eq!(
                wrapped_payload_checked(segment),
                Ok(Some(payload.to_string())),
                "{segment}"
            );
            assert_ne!(
                classify_command(segment),
                CommandSafety::Dangerous,
                "{segment}"
            );
        }
        assert_eq!(wrapped_payload_checked("bash build.sh)"), Ok(None));
        for segment in [
            "env A=1 true) bash -c x",
            "env A=1 true) > log bash -c x",
            "env A=1 bash) <<< 'rm -rf /'",
            "nohup true &>/dev/null bash -c x",
            "timeout 5 true &> log 2>&1 sh -c x",
            "env (true)",
        ] {
            assert!(read_simple_command(segment).unwrap().unplaced, "{segment}");
            assert_eq!(wrapped_payload_checked(segment), Err(()), "{segment}");
        }
    }

    /// A program under a run-time directory is named by its literal file name,
    /// and one named wholly at run time is unreadable only when a leading
    /// inline-script option hands it a script decided at run time.
    #[test]
    fn a_program_named_at_run_time_is_unreadable_only_with_a_run_time_script() {
        for command in [
            "\"$JAVA_HOME/bin/java\" -cp build/classes Main",
            "\"$VIRTUAL_ENV/bin/pip\" install -c constraints.txt -r requirements.txt",
            "\"$PYTHON\" -m pytest",
            "$EDITOR \"$FILE\"",
            "$files = Get-ChildItem -Recurse -Filter *.rs",
            "$x = Get-Content -Encoding utf8 \"$path\"",
        ] {
            assert_eq!(wrapped_payload_checked(command), Ok(None), "{command}");
            assert_ne!(
                classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
        // A literal script handed to a run-time program is read as the
        // script, so its own safety still counts.
        for (command, script) in [
            ("$CC -Wall -c foo.c -o foo.o", "foo.c"),
            ("\"$CC\" -c foo.c", "foo.c"),
            ("\"$SHELL\" -c true", "true"),
            ("$(which sh) -c true", "true"),
            ("\"$TOOLS/bin/bash\" -c 'cargo test'", "cargo test"),
            ("\"$SHELL\" -c 'rm -rf build'", "rm -rf build"),
            ("$0 -ec 'git push --force'", "git push --force"),
            ("\"$SHELL\" -c -- 'rm -rf build'", "rm -rf build"),
            ("\"$SHELL\" -o pipefail -c 'rm -rf build'", "rm -rf build"),
            ("$0 -O extglob -c 'git push --force'", "git push --force"),
            ("\"$SHELL\" --rcfile x -c 'cargo test'", "cargo test"),
            ("$CC -o foo.o -c foo.c", "foo.c"),
            ("\"$SHELL\" -O -c 'rm -rf build'", "rm -rf build"),
        ] {
            assert_eq!(
                wrapped_payload_checked(command),
                Ok(Some(script.to_string())),
                "{command}"
            );
            assert_eq!(
                classify_command(command) == CommandSafety::Dangerous,
                classify_command(script) == CommandSafety::Dangerous,
                "{command}"
            );
        }
        for command in [
            "$0 -c \"$CMD\"",
            "\"$SHELL\" -lc \"$CMD\"",
            "$(which sh) -c -- \"$CMD\"",
            "/bin/ba?h -c \"$CMD\"",
            "\"$TOOLS/bin/bash\" -c \"$CMD\"",
            "\"$SHELL\" -o pipefail -c \"$CMD\"",
            "$0 -O extglob -c \"$CMD\"",
            "\"$SHELL\" --rcfile x -c \"$CMD\"",
            "\"$SHELL\" +o posix -c \"$CMD\"",
            "\"$SHELL\" -O -c \"$CMD\"",
            "$0 -o -c \"$CMD\"",
        ] {
            assert_eq!(wrapped_payload_checked(command), Err(()), "{command}");
            assert_eq!(
                classify_command(command),
                CommandSafety::Dangerous,
                "{command}"
            );
        }
    }

    #[test]
    fn every_program_the_command_shape_walk_looks_through_is_looked_through_here() {
        for name in [
            "su",
            "runuser",
            "pkexec",
            "pwsh",
            "powershell",
            "cmd",
            "nu",
            "elvish",
            "exec",
            "time",
            "ssh",
            "watch",
            "strace",
            "rbash",
            "hush",
        ] {
            assert!(looks_through(name), "{name}");
        }
        // Each is either read, or unreadable with arguments, or convicted on
        // whatever it shows.
        for command in [
            "ssh host rm -rf /",
            "watch -n 1 'rm -rf /'",
            "strace -f rm -rf /",
            "nu -c 'rm -rf /'",
            "cmd /c 'rm -rf /'",
            "pwsh -c 'rm -rf /'",
            "powershell -NoProfile -NonInteractive -Command rm -rf /",
        ] {
            assert_eq!(
                evaluate(&default_policy(), command),
                Decision::Forbidden,
                "{command}"
            );
        }
    }
}
