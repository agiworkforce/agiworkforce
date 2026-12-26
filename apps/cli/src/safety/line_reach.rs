//! How far the text of a step reaches, for the automatic check.
//!
//! The check may only allow a step whose text says what it touches. This reads
//! a command line, or the arguments of a connected tool, for the places and
//! the pushes in it. It fails toward the person: text it cannot read, a word
//! the shell builds as the line runs and a program it does not know are never
//! taken for ordinary ones.
//!
//! It judges the text, not what the programs do. A glob or a recursive read
//! can still reach a file the line does not name, and a script can push.

use std::borrow::Cow;
use std::path::{Path, PathBuf};

use serde_json::Value;

use super::auto_review::Reach;
use super::command_shape::{
    canonical_program, holds_an_unquoted_glob, is_built_as_it_runs, line_commands, LineCommand,
    LineWord, SHELLS,
};
use super::filesystem_effect::{classify_filesystem_effect, FilesystemEffect};
use crate::features::exec::tools::{
    command_names_a_credential_file, lands_in_a_system_folder, paths_named_in, place_named_by,
    reaches_outside_the_workspace,
};
use crate::path_security::{is_protected_path, names_a_credential_file, validation_workspace};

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
    if !read
        || command_names_a_credential_file(&line)
        || reaches_outside_the_workspace(&line)
        || commands
            .iter()
            .flat_map(|command| &command.words)
            .any(|word| is_built_as_it_runs(&word.raw))
        || commands.iter().any(names_a_place_for_the_person)
        || writes_a_system_folder(&line, &commands)
    {
        return Reach::PersonOnly;
    }
    if commands.iter().any(may_push) {
        return Reach::MayOnlyBlock;
    }
    Reach::MayAllow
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
        Some((name, arguments)) if program(name) == "git" && git_may_push(arguments) => {
            Reach::MayOnlyBlock
        }
        _ => Reach::MayAllow,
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

/// What the check may do about a call to a connected tool. Nothing says which
/// arguments are paths, so every string is read as one, keys included.
pub(crate) fn of_arguments(tool_name: &str, arguments: &str) -> Reach {
    let Ok(arguments) = serde_json::from_str::<Value>(arguments) else {
        return Reach::PersonOnly;
    };
    let mut reach = if tool_name.to_lowercase().contains("push") {
        Reach::MayOnlyBlock
    } else {
        Reach::MayAllow
    };
    let mut left = vec![&arguments];
    while let Some(value) = left.pop() {
        match value {
            Value::String(text) => reach = reach.within(of_an_argument(text)),
            Value::Array(items) => left.extend(items),
            Value::Object(fields) => {
                for (name, value) in fields {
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
    let whole = whole.strip_prefix("file://").unwrap_or(whole);
    let is_a_place = !whole.contains(char::is_whitespace)
        && (lands_outside(whole) || is_a_protected_path(whole));
    // A server may hand the text to a shell, where this is the home folder.
    let names_the_home = text.contains("$HOME") || text.contains("${HOME");
    if is_a_place
        || names_the_home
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

fn is_a_protected_path(path: &str) -> bool {
    !path.is_empty() && path.chars().count() <= MAX_PATH_CHARS && is_protected_path(Path::new(path))
}

/// True for a path that is not in the workspace once its links are followed.
/// A system folder is outside too, and so is another user's home.
fn lands_outside(path: &str) -> bool {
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
    if text.contains("file://")
        || mentions_a_place(text)
        || (command.runs_unread_code && mentions_a_protected_path(text))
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
/// harmless. Writing there is not.
fn writes_a_system_folder(line: &str, commands: &[LineCommand]) -> bool {
    let writes = matches!(
        classify_filesystem_effect(line),
        FilesystemEffect::Write | FilesystemEffect::Delete | FilesystemEffect::Metadata
    );
    commands.iter().any(|command| {
        command.words.iter().any(|word| {
            (word.opened || (writes && command.argv.first() != Some(&word.text)))
                && paths_named_in(&word.text).iter().any(|path| {
                    path.starts_with('/')
                        && lands_outside(path)
                        && !HARMLESS_DEVICES.contains(&path.as_str())
                        && !path.starts_with("/dev/fd/")
                })
        })
    })
}

/// Git commands that work on this repository and send nothing. Git runs its
/// own command before an alias of the same name, so an alias cannot stand
/// behind one of these; any other name may be one.
const GIT_COMMANDS_THAT_SEND_NOTHING: &[&str] = &[
    "add",
    "am",
    "apply",
    "archive",
    "blame",
    "branch",
    "cat-file",
    "check-ignore",
    "checkout",
    "cherry-pick",
    "clean",
    "clone",
    "commit",
    "describe",
    "diff",
    "fetch",
    "for-each-ref",
    "format-patch",
    "gc",
    "help",
    "init",
    "log",
    "ls-files",
    "ls-remote",
    "ls-tree",
    "merge",
    "merge-base",
    "mv",
    "notes",
    "pull",
    "range-diff",
    "reflog",
    "reset",
    "restore",
    "revert",
    "rev-list",
    "rev-parse",
    "rm",
    "shortlog",
    "show",
    "show-ref",
    "sparse-checkout",
    "status",
    "switch",
    "tag",
    "version",
    "worktree",
];

const PUSH_WORDS: &[&str] = &["push", "send-pack", "http-push", "dcommit"];

/// Verbs of `gh` and its kin that only read.
const FORGE_VERBS_THAT_READ: &[&str] = &[
    "checkout", "checks", "clone", "diff", "download", "list", "status", "view", "watch",
];

fn program(word: &str) -> String {
    canonical_program(super::approval::strip_path(word))
}

/// Whether a command could send commits, or change what others see, on a
/// remote. Reading too much into one only means a person is asked.
fn may_push(command: &LineCommand) -> bool {
    let Some((name, arguments)) = command.argv.split_first() else {
        return false;
    };
    if command.runs_unread_code && arguments.iter().any(|word| mentions_a_push(word)) {
        return true;
    }
    if let Some(pushes) = program_may_push(name, arguments) {
        return pushes;
    }
    if is_a_shell_reading_its_input(name, arguments) {
        return true;
    }
    // `npx git push`, `npx gh pr create`, `docker push`, `concurrently "git push"`.
    arguments.iter().enumerate().any(|(at, word)| {
        PUSH_WORDS.contains(&word.to_lowercase().as_str())
            || program_may_push(word, &arguments[at + 1..]) == Some(true)
            || (word.contains(char::is_whitespace) && mentions_a_push(word))
    })
}

/// `None` for a program that is neither git nor one of the forges' own.
fn program_may_push(name: &str, arguments: &[String]) -> Option<bool> {
    let name = program(name);
    match name.as_str() {
        "git" => Some(git_may_push(arguments)),
        "gh" | "glab" | "hub" => Some(forge_may_publish(arguments)),
        _ if name.starts_with("git-") => Some(true),
        _ => None,
    }
}

/// `printf ... | sh`: the commands come from another part of the line, which
/// can put them together so that no word of it names one.
fn is_a_shell_reading_its_input(name: &str, arguments: &[String]) -> bool {
    if !SHELLS.contains(&program(name).as_str()) {
        return false;
    }
    let mut words = arguments.iter();
    while let Some(word) = words.next() {
        let long = word.starts_with("--");
        if !word.starts_with(['-', '+']) {
            return false;
        }
        if !long && word.starts_with('-') && word.contains('s') {
            return true;
        }
        if !long && word.starts_with('-') && word.contains('c') {
            return false;
        }
        let takes_the_next_word = if long {
            matches!(word.as_str(), "--rcfile" | "--init-file")
        } else {
            word.ends_with(['o', 'O'])
        };
        if takes_the_next_word {
            words.next();
        }
    }
    true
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

fn git_may_push(arguments: &[String]) -> bool {
    let (options, rest) = git_parts(arguments);
    // A setting can name an alias or a program to run, and an exec path holds
    // other programs under git's own names.
    if options.iter().any(|word| {
        word.to_lowercase().contains("alias.")
            || mentions_a_push(word)
            || word.starts_with("--exec-path=")
            || word.starts_with("--config-env")
    }) {
        return true;
    }
    let Some((subcommand, operands)) = rest.split_first() else {
        return false;
    };
    let any = |tests: &[&str]| operands.iter().any(|word| tests.contains(&word.as_str()));
    match subcommand.as_str() {
        "stash" => any(&["push"]),
        "rebase" => operands.iter().any(|word| {
            word.starts_with("--exec")
                || (word.starts_with('-') && !word.starts_with("--") && word.contains('x'))
        }),
        "submodule" => any(&["foreach"]),
        "bisect" => any(&["run"]),
        "config" => !any(&["--get", "--get-all", "--list", "-l", "get", "list"]),
        "remote" => !operands.iter().all(|word| {
            matches!(
                word.as_str(),
                "-v" | "--verbose" | "show" | "get-url" | "origin"
            )
        }),
        "grep" => operands
            .iter()
            .any(|word| word.starts_with("-O") || word.starts_with("--open-files-in-pager")),
        // These can be told which program answers them.
        "archive" | "clone" | "fetch" | "ls-remote" | "pull" => {
            operands.iter().any(|word| mentions_a_push(word))
        }
        known => !GIT_COMMANDS_THAT_SEND_NOTHING.contains(&known),
    }
}

/// Groups of `gh` and its kin that hold the verbs below. Any other first word
/// may be an alias or an extension.
const FORGE_GROUPS: &[&str] = &[
    "auth", "cache", "ci", "gist", "issue", "label", "mr", "org", "pr", "project", "release",
    "repo", "ruleset", "run", "secret", "variable", "workflow",
];

/// Only `gh <group> <verb>` with nothing but a repository before the verb is
/// read. Anything else in front could take the next word as its value.
fn forge_may_publish(arguments: &[String]) -> bool {
    let mut words = arguments;
    while let [option, _, rest @ ..] = words {
        if !matches!(option.as_str(), "-R" | "--repo") {
            break;
        }
        words = rest;
    }
    match words {
        [group, verb, ..] => {
            !(FORGE_GROUPS.contains(&group.as_str())
                && FORGE_VERBS_THAT_READ.contains(&verb.as_str()))
        }
        _ => true,
    }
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
/// already hold them.
pub(crate) fn protected_paths_written(line: &str, base: &Path) -> Vec<PathBuf> {
    let reads_only = matches!(
        classify_filesystem_effect(line),
        FilesystemEffect::None | FilesystemEffect::Read
    );
    let mut written = Vec::new();
    for word in line_commands(line)
        .0
        .iter()
        .flat_map(|command| &command.words)
    {
        if reads_only && !word.opened {
            continue;
        }
        for path in paths_named_in(&word.text) {
            if path.contains(['\n', '$']) || path.chars().count() > MAX_PATH_CHARS {
                continue;
            }
            let path = PathBuf::from(path);
            if crate::path_security::is_protected_path_with_cwd(&path, base)
                && !written.contains(&path)
            {
                written.push(path);
            }
        }
    }
    written
}
