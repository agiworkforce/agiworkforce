//! How far the text of a step reaches, for the automatic check.
//!
//! The check may only allow a step whose text says what it touches. This reads
//! a command line, or the arguments of a connected tool, for the places and
//! the pushes in it. It fails toward the person: text it cannot read, a word
//! the shell builds as the line runs and a program that is not on the list in
//! [`super::ordinary_commands`] are never taken for ordinary ones.
//!
//! It judges the text, not what the programs do. A glob or a recursive read
//! can still reach a file the line does not name, and a script, a test or a
//! build can do anything its own text says.

use std::borrow::Cow;
use std::path::{Path, PathBuf};

use serde_json::Value;

use super::auto_review::Reach;
use super::command_shape::{
    canonical_program, holds_an_unquoted_glob, is_built_as_it_runs, line_commands, LineCommand,
    LineWord,
};
use super::filesystem_effect::{effect_of, FilesystemEffect};
use super::ordinary_commands::{
    changes_what_runs, file_name, git_is_ordinary, is_ordinary, names_a_release, only_reads,
    parts_of, runs_ordinary, script_run_by,
};
use crate::features::exec::tools::{
    command_names_a_credential_file, lands_in_a_system_folder, paths_named_in, place_named_by,
    reaches_outside_the_workspace,
};
use crate::path_security::{
    is_protected_path, is_protected_path_with_cwd, names_a_credential_file, validation_workspace,
};

/// No system this runs on opens a path longer than this.
const MAX_PATH_CHARS: usize = 4_096;

/// Device files a redirection may open without reaching anything.
const HARMLESS_DEVICES: &[&str] = &[
    "/dev/null",
    "/dev/stdin",
    "/dev/stdout",
    "/dev/stderr",
    "/dev/tty",
    "/dev/zero",
];

/// What the check may do about a command line, by its text alone.
pub(crate) fn of_a_line(line: &str) -> Reach {
    let line = with_literal_heredocs(line);
    let (commands, read) = line_commands(&line);
    let workspace = validation_workspace();
    if !read
        || command_names_a_credential_file(&line)
        || reaches_outside_the_workspace(&line)
        || commands
            .iter()
            .flat_map(|command| &command.words)
            .any(|word| is_built_as_it_runs(&word.raw))
        || commands.iter().any(names_a_place_for_the_person)
        || !protected_paths_named(&commands, &workspace, &workspace).is_empty()
        || writes_a_system_folder(&commands)
    {
        return Reach::PersonOnly;
    }
    if commands.iter().any(is_held)
        || changes_what_runs(written_commands(&commands))
        || runs_what_it_writes(&commands)
    {
        return Reach::MayOnlyBlock;
    }
    Reach::MayAllow
}

/// The commands that run as they are written, without the guesses at what a
/// wrapper may run and without the text a heredoc hands on.
fn written_commands(commands: &[LineCommand]) -> impl Iterator<Item = &LineCommand> + Clone {
    commands
        .iter()
        .filter(|command| !command.speculative && !command.in_a_heredoc)
}

fn is_held(command: &LineCommand) -> bool {
    if command.speculative || command.in_a_heredoc {
        return names_a_push(&command.argv);
    }
    let arguments = command.argv.get(1..).unwrap_or_default();
    let is_git = command
        .argv
        .first()
        .is_some_and(|name| program(name) == "git");
    !is_ordinary(command) || (!is_git && !only_reads(command) && names_a_push(arguments))
}

/// `printf ... > x.sh; sh x.sh`: the script's text is put together on the line
/// that runs it, where no word of it need name what it does.
fn runs_what_it_writes(commands: &[LineCommand]) -> bool {
    let writes_what_it_names = |command: &LineCommand| {
        let Some((name, arguments)) = command.argv.split_first() else {
            return false;
        };
        let name = program(name);
        let arguments: Vec<&str> = arguments.iter().map(String::as_str).collect();
        matches!(name.as_str(), "curl" | "wget")
            || (name != "git" && effect_of(&name, &arguments) == FilesystemEffect::Write)
    };
    written_commands(commands)
        .filter_map(|command| {
            let (name, arguments) = command.argv.split_first()?;
            script_run_by(name, arguments).map(file_name)
        })
        .any(|script| {
            written_commands(commands).any(|command| {
                command.words.iter().any(|word| {
                    file_name(&word.text) == script
                        && (word.opened || writes_what_it_names(command))
                })
            })
        })
}

/// What the check may do about a git tool of AGI's own, which runs its words
/// without a shell. They are joined unquoted, so a message may read as words.
pub(crate) fn of_git_words(target: &str) -> Reach {
    let words: Vec<String> = target.split_whitespace().map(str::to_string).collect();
    if words
        .iter()
        .any(|word| names_a_credential_file(Path::new(word)))
    {
        return Reach::PersonOnly;
    }
    match words.split_first() {
        Some((name, arguments)) if program(name) == "git" && git_is_ordinary(arguments) => {
            Reach::MayAllow
        }
        _ => Reach::MayOnlyBlock,
    }
}

pub(crate) fn of_an_address(address: &str) -> Reach {
    let names_one = std::iter::once(address)
        .chain(address.split(['?', '&', '=', '#']))
        .any(|part| names_a_credential_file(Path::new(part)));
    if names_one {
        Reach::PersonOnly
    } else {
        Reach::MayAllow
    }
}

/// What a connected tool's name may say it does for the check to allow it.
/// A server names its tools as it likes, so a name with none of these is held.
const TOOL_VERBS: &[&str] = &[
    "add",
    "analyze",
    "append",
    "check",
    "comment",
    "compare",
    "count",
    "create",
    "describe",
    "edit",
    "fetch",
    "find",
    "get",
    "list",
    "lookup",
    "read",
    "search",
    "show",
    "summarize",
    "update",
    "validate",
    "view",
    "write",
];

/// Parts of a tool's name, beside those of a release, that say it changes what
/// others see for good or runs what it is given.
const TOOL_NAMES_HELD: &[&str] = &[
    "admin", "command", "delete", "exec", "execute", "invite", "merge", "pay", "process", "remove",
    "run", "script", "shell", "sql", "terminal", "transfer",
];

/// Arguments that hold a command or a query for the server to run.
const COMMAND_ARGUMENTS: &[&str] = &[
    "argv",
    "cmd",
    "command",
    "commands",
    "script",
    "shell",
    "sql",
    "statement",
];

/// Arguments that name a branch: a tool that writes to one changes a remote
/// repository, as a push does.
const BRANCH_ARGUMENTS: &[&str] = &["branch", "ref"];

const READING_TOOL_VERBS: &[&str] = &[
    "compare", "fetch", "find", "get", "list", "lookup", "read", "search", "show", "view",
];

/// What the check may do about a call to a connected tool. Nothing says which
/// arguments are paths, so every string is read as one, keys included.
pub(crate) fn of_arguments(tool_name: &str, arguments: &str) -> Reach {
    let Ok(arguments) = serde_json::from_str::<Value>(arguments) else {
        return Reach::PersonOnly;
    };
    let name = parts_of(tool_name);
    let says_one_of = |list: &[&str]| name.iter().any(|part| list.contains(&part.as_str()));
    let mut reach = if says_one_of(TOOL_VERBS)
        && !says_one_of(TOOL_NAMES_HELD)
        && !names_a_release(tool_name)
    {
        Reach::MayAllow
    } else {
        Reach::MayOnlyBlock
    };
    let mut left = vec![&arguments];
    while let Some(value) = left.pop() {
        match value {
            Value::String(text) => reach = reach.within(of_an_argument(text)),
            Value::Array(items) => {
                let words: Vec<&str> = items.iter().filter_map(Value::as_str).collect();
                if mentions_a_push(&words.join(" ")) {
                    reach = reach.within(Reach::MayOnlyBlock);
                }
                left.extend(items);
            }
            Value::Object(fields) => {
                for (name, value) in fields {
                    let argument = name.to_lowercase();
                    if COMMAND_ARGUMENTS.contains(&argument.as_str())
                        || (BRANCH_ARGUMENTS.contains(&argument.as_str())
                            && !says_one_of(READING_TOOL_VERBS))
                    {
                        reach = reach.within(Reach::MayOnlyBlock);
                    }
                    reach = reach.within(of_an_argument(name));
                    left.push(value);
                }
            }
            Value::Null | Value::Bool(_) | Value::Number(_) => {}
        }
    }
    reach
}

fn of_an_argument(text: &str) -> Reach {
    let whole = text.trim();
    let is_a_place = if whole.contains(char::is_whitespace) {
        is_a_path_with_spaces(whole) && lands_outside(whole)
    } else {
        lands_outside(whole) || is_a_protected_path(whole)
    };
    // A server may hand the text to a shell, where this is the home folder.
    let names_the_home = text.contains("$HOME") || text.contains("${HOME");
    if is_a_place
        || names_the_home
        || text.to_lowercase().contains("file:/")
        || names_a_credential_file(Path::new(whole))
        || mentions_a_place(text)
        || mentions_a_protected_path(text)
    {
        Reach::PersonOnly
    } else if mentions_a_push(text) {
        Reach::MayOnlyBlock
    } else {
        Reach::MayAllow
    }
}

/// `/Users/me/My Notes.txt`, and not a sentence that starts with a route such
/// as `/login`: its first folder is on this computer.
fn is_a_path_with_spaces(text: &str) -> bool {
    text.starts_with("~/")
        || text
            .strip_prefix('/')
            .and_then(|rest| rest.split_once('/'))
            .is_some_and(|(folder, _)| Path::new("/").join(folder).is_dir())
}

fn is_a_protected_path(path: &str) -> bool {
    !path.is_empty() && path.chars().count() <= MAX_PATH_CHARS && is_protected_path(Path::new(path))
}

/// True for a path that is not in the workspace once its links are followed.
/// A system folder is outside too, and so is another user's home.
pub(super) fn lands_outside(path: &str) -> bool {
    if path.is_empty() || path.chars().count() > MAX_PATH_CHARS {
        return false;
    }
    if path.starts_with('~') && path != "~" && !path.starts_with("~/") {
        return true;
    }
    let workspace = validation_workspace();
    let (Some(place), Some(root)) = (
        place_named_by(path, &workspace),
        place_named_by(".", &workspace),
    ) else {
        return true;
    };
    !place.starts_with(root)
}

fn pieces(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| c.is_whitespace() || "\"'`()[]{}<>,;=|&".contains(c))
        .filter(|piece| !piece.is_empty() && !piece.contains("://"))
}

/// Paths inside longer text. An address or a route such as `/login` reads like
/// a path as well, so an absolute one counts only when its folder is there.
fn mentions_a_place(text: &str) -> bool {
    pieces(text).any(|piece| {
        let real = || {
            piece.starts_with("~/")
                || piece.split('/').any(|part| part == "..")
                || (piece.starts_with('/')
                    && Path::new(piece)
                        .parent()
                        .is_some_and(|folder| folder != Path::new("/") && folder.is_dir()))
        };
        names_a_credential_file(Path::new(piece))
            || (piece != text.trim() && real() && lands_outside(piece))
    })
}

fn mentions_a_protected_path(text: &str) -> bool {
    pieces(text).any(|piece| piece.contains('/') && is_a_protected_path(piece))
}

fn names_a_place_for_the_person(command: &LineCommand) -> bool {
    leaves_the_folder(command)
        || command
            .words
            .iter()
            .any(|word| word_names_a_place(command, word))
}

/// True for a `cd` that leaves later paths on the line relative to somewhere
/// else than this reads them from.
fn leaves_the_folder(command: &LineCommand) -> bool {
    folder_entered(command).is_some_and(|folder| folder.is_none_or(lands_outside))
}

/// The folder a `cd` goes to, `None` inside when the line does not say.
fn folder_entered(command: &LineCommand) -> Option<Option<&str>> {
    let (program, arguments) = command.argv.split_first()?;
    if !matches!(program.as_str(), "cd" | "chdir" | "pushd") {
        return None;
    }
    let folder = arguments
        .iter()
        .find(|word| !matches!(word.as_str(), "-L" | "-P" | "-e" | "-q" | "--"));
    Some(folder.map(String::as_str).filter(|folder| {
        !folder.is_empty() && !folder.starts_with(['-', '+']) && !folder.contains('$')
    }))
}

fn word_names_a_place(command: &LineCommand, word: &LineWord) -> bool {
    let text = word.text.as_str();
    if (text == "/" && word.raw == "/") || hides_a_dot_file(command, word) {
        return true;
    }
    if text.to_lowercase().contains("file:/")
        || mentions_a_place(text)
        || ((command.runs_unread_code || runs_a_sed_script(command))
            && mentions_a_protected_path(text))
    {
        return true;
    }
    let names_one = |piece: &str| {
        paths_named_in(piece).iter().any(|path| {
            names_a_credential_file(Path::new(path))
                || (lands_outside(path) && !lands_in_a_system_folder(path))
        })
    };
    // `:` joins paths, as in `-v ./.env:/x`, and is part of an address.
    text.split([',', ';']).any(|piece| {
        names_one(piece) || (!piece.contains("://") && piece.split(':').any(names_one))
    })
}

/// `sed 'w .vscode/tasks.json'` names the file inside its script.
fn runs_a_sed_script(command: &LineCommand) -> bool {
    command
        .argv
        .first()
        .is_some_and(|name| program(name) == "sed")
        && !only_reads(command)
}

/// A pattern such as `.en*` stands for a dot file without naming it. Quoted, a
/// pattern is only text, except to `find`, which matches it itself.
fn hides_a_dot_file(command: &LineCommand, word: &LineWord) -> bool {
    let is_a_pattern = holds_an_unquoted_glob(&word.raw)
        || (command
            .argv
            .first()
            .is_some_and(|name| program(name) == "find")
            && word.text.contains(['*', '?', '[']));
    is_a_pattern
        && word
            .text
            .split('/')
            .any(|part| part.starts_with('.') && part.len() > 1 && part.contains(['*', '?', '[']))
}

/// The path rules let a line name a system folder, because reading one is
/// harmless. Writing there is not, and a program that is not known to read
/// may write.
fn writes_a_system_folder(commands: &[LineCommand]) -> bool {
    written_commands(commands).any(|command| {
        let reads = only_reads(command);
        command.words.iter().any(|word| {
            (word.opened || (!reads && command.argv.first() != Some(&word.text)))
                && paths_named_in(&word.text).iter().any(|path| {
                    path.starts_with('/')
                        && lands_outside(path)
                        && !HARMLESS_DEVICES.contains(&path.as_str())
                        && !path.starts_with("/dev/fd/")
                })
        })
    })
}

const PUSH_WORDS: &[&str] = &["push", "send-pack", "http-push", "dcommit"];

fn program(word: &str) -> String {
    canonical_program(super::approval::strip_path(word))
}

/// Whether words handed to another program could send commits, or change what
/// others see, on a remote: `make X='git push'`, `concurrently "git push"`.
/// Reading too much into one only means a person is asked.
fn names_a_push(words: &[String]) -> bool {
    words.iter().enumerate().any(|(at, word)| {
        let name = program(word);
        let runs_git = matches!(name.as_str(), "git" | "gh" | "glab" | "hub");
        PUSH_WORDS.contains(&word.to_lowercase().as_str())
            || name.starts_with("git-")
            || (runs_git && !runs_ordinary(word, &words[at + 1..]))
            || (word.contains(char::is_whitespace) && mentions_a_push(word))
    })
}

/// Options git takes before its command that carry a value in the next word.
const GIT_OPTIONS_WITH_A_VALUE: &[&str] = &[
    "-c",
    "-C",
    "--attr-source",
    "--config-env",
    "--git-dir",
    "--namespace",
    "--super-prefix",
    "--work-tree",
];

/// The words before git's own command, and that command with its operands.
fn git_parts(arguments: &[String]) -> (&[String], &[String]) {
    let mut at = 0;
    while let Some(word) = arguments.get(at) {
        if GIT_OPTIONS_WITH_A_VALUE.contains(&word.as_str()) {
            at += 2;
        } else if word.starts_with('-') {
            at += 1;
        } else {
            break;
        }
    }
    arguments.split_at(at.min(arguments.len()))
}

/// The looser test for text that is not a command line this can read: code
/// handed to an interpreter, or an argument of a connected tool.
fn mentions_a_push(text: &str) -> bool {
    let bare: String = text
        .chars()
        .filter(|ch| !matches!(ch, '\'' | '"' | '\\') && !ch.is_whitespace())
        .collect::<String>()
        .to_lowercase();
    bare.contains("git")
        && (PUSH_WORDS.iter().any(|word| bare.contains(word)) || bare.contains('$'))
}

/// Whether the line itself points git at a repository that may not be the one
/// in `root`: it changes folder first, or names one. Git reads that
/// repository's settings, which can name programs it runs.
pub(crate) fn git_works_elsewhere(line: &str, base: &Path, root: &Path) -> bool {
    let is_the_root = |folder: &str| {
        place_named_by(folder, base).is_some_and(|place| Some(place) == place_named_by(".", root))
    };
    let (commands, _) = line_commands(line);
    let mut elsewhere = commands
        .iter()
        .flat_map(|command| &command.words)
        .any(|word| {
            word.text.starts_with("GIT_")
                && word.text.contains('=')
                && !word.text.starts_with("GIT_AUTHOR_")
                && !word.text.starts_with("GIT_COMMITTER_")
        });
    for command in &commands {
        if let Some(folder) = folder_entered(command) {
            elsewhere |= !folder.is_some_and(is_the_root);
            continue;
        }
        let Some(at) = command.argv.iter().position(|word| program(word) == "git") else {
            continue;
        };
        // `env -C <folder> git` and `find -execdir git` start it elsewhere.
        elsewhere |= command.argv[..at].iter().any(|word| {
            matches!(word.as_str(), "-C" | "-execdir" | "-okdir") || word.starts_with("--chdir")
        });
        let (options, _) = git_parts(&command.argv[at + 1..]);
        let names_another = options
            .iter()
            .enumerate()
            .any(|(at, word)| match word.as_str() {
                "-C" => !options
                    .get(at + 1)
                    .is_some_and(|folder| is_the_root(folder)),
                word => word.starts_with("--git-dir") || word.starts_with("--work-tree"),
            });
        if elsewhere || names_another {
            return true;
        }
    }
    false
}

/// `"$(cat <<'EOF' ... EOF)"`, the usual way to write a commit message, as the
/// one quoted word it is. Only a body no shell reads two ways is taken: older
/// shells look for quotes and parentheses inside a quoted heredoc.
fn with_literal_heredocs(line: &str) -> Cow<'_, str> {
    const OPENS: &str = "\"$(cat <<'";
    let mut read = Cow::Borrowed(line);
    while let Some(start) = read.find(OPENS) {
        let Some((literal, end)) = literal_heredoc(&read[..start], &read[start + OPENS.len()..])
        else {
            break;
        };
        let end = start + OPENS.len() + end;
        read = Cow::Owned(format!("{}'{literal}'{}", &read[..start], &read[end..]));
    }
    read
}

/// The text the heredoc stands for and where the word that holds it ends, both
/// from the delimiter on. `None` unless all of it is as plain as described.
fn literal_heredoc(before: &str, after: &str) -> Option<(String, usize)> {
    // A comment or an open quote ahead of it would make this other text, whose
    // lines the shell runs.
    let starts_a_word = before.is_empty() || before.ends_with([' ', '\t', '=']);
    if !starts_a_word
        || before.contains(['#', '<', '$', '`', '\\'])
        || shlex::split(before).is_none()
    {
        return None;
    }
    let (delimiter, rest) = after.split_once("'\n")?;
    if delimiter.is_empty()
        || !delimiter
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        return None;
    }
    let mut body_end = None;
    let mut at = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end_matches('\n') == delimiter {
            body_end = Some((at, at + line.len()));
            break;
        }
        at += line.len();
    }
    let (body_end, closing) = body_end?;
    let body = &rest[..body_end];
    let mut depth = 0_i32;
    for c in body.chars() {
        match c {
            '\'' | '"' | '`' | '$' | '\\' | '\r' => return None,
            '(' => depth += 1,
            ')' => depth -= 1,
            _ => {}
        }
        if depth < 0 {
            return None;
        }
    }
    let tail = &rest[closing..];
    let closed = tail.trim_start().strip_prefix(")\"")?;
    if depth != 0 || !(closed.is_empty() || closed.starts_with([' ', '\t', '\n', ';', '&', '|'])) {
        return None;
    }
    Some((
        body.trim_end_matches('\n').to_string(),
        after.len() - closed.len(),
    ))
}

/// The paths a command writes that only a person may let an agent write
/// ([`crate::path_security::is_protected_path_with_cwd`]), as the edit tools
/// already hold them. `base` is where it runs and `root` the project: a folder
/// is no less protected for a command that starts in it.
pub(crate) fn protected_paths_written(line: &str, base: &Path, root: &Path) -> Vec<PathBuf> {
    let (commands, _) = line_commands(line);
    let mut written = protected_paths_named(&commands, base, root);
    if written.is_empty()
        && is_protected_path_with_cwd(base, root)
        && !written_commands(&commands).all(only_reads)
    {
        written.push(base.strip_prefix(root).unwrap_or(base).to_path_buf());
    }
    written
}

/// The protected paths on a line that it opens, or hands to a program that is
/// not known to only read them.
fn protected_paths_named(commands: &[LineCommand], base: &Path, root: &Path) -> Vec<PathBuf> {
    let mut named = Vec::new();
    for command in written_commands(commands) {
        let reads = only_reads(command);
        for word in command.words.iter().filter(|word| !reads || word.opened) {
            // `curl -O` keeps the name at the end of an address.
            let from_an_address = word
                .text
                .contains("://")
                .then(|| file_name(&word.text).to_string());
            for path in paths_named_in(&word.text)
                .into_iter()
                .chain(from_an_address)
            {
                if path.contains(['\n', '$']) || path.chars().count() > MAX_PATH_CHARS {
                    continue;
                }
                let path = PathBuf::from(path);
                if is_protected_path_with_cwd(&base.join(&path), root) && !named.contains(&path) {
                    named.push(path);
                }
            }
        }
    }
    named
}
