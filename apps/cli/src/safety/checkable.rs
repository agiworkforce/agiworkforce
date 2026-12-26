//! What the automatic check may allow, and the grammar it is read with.
//!
//! The check may allow a step only when all of it is understood here. Nothing
//! looks for danger: a line, a program, an option or an argument this file does
//! not name is not understood, and the step goes to the person. `security.md`
//! 1.6c says the same for people.
//!
//! A line is one or more simple commands joined by `&&`, `||`, `;` or `|`. A
//! command is plain words, `'...'` and `"..."` holding nothing the shell
//! expands, with `>` or `>>` to a file in the folder, `2>&1`, `/dev/null` and
//! the settings in [`SETTINGS`]. The words are read by [`written_commands`],
//! which takes only what bash, zsh and dash read alike. So there is no reserved
//! word, glob, brace, variable, substitution, heredoc, input redirection, `&`,
//! comment, unquoted newline or backslash.
//!
//! Each command is a [`Form`]: a program with its subcommand, its whole
//! options, and what its operands may be. This judges text and not programs: a
//! build or a test does whatever the project's files say, and the agent may
//! have written them. So one may be allowed only in the sandbox, which keeps it
//! off the network and out of `.git`, and what cannot work there is not a form:
//! an install, and git that changes the repository.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use agiworkforce_sandbox_policy::shell_line::{written_commands, OpenedFile};

use crate::features::exec::tools::{is_internal_fetch_target, place_named_by};
use crate::path_security::{
    is_protected_path_with_cwd, names_a_credential_file, validation_workspace,
};
use crate::shell_snapshot::{CommandName, ShellNames};

/// What a value or an operand may be.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    /// Words a program only prints, stores or searches for.
    Text,
    Count,
    /// A branch, a package of the workspace, a kind of file.
    Name,
    /// The name of a test, as `module::case`.
    Test,
    /// A path in the folder, or a commit, that is only read.
    Read,
    /// A path in the folder to make.
    Make,
    /// A script of the project whose name is made of [`SCRIPT_VERBS`] and
    /// [`SCRIPT_PARTS`].
    Script,
}

#[derive(Debug, Clone, Copy)]
enum Operands {
    None,
    Each(Kind),
    /// At most this many.
    UpTo(usize, Kind),
    /// The first is one kind and the rest another.
    Then(Kind, Kind),
    /// One file that is there, and a name that is not.
    FileToNewName,
}

/// What a command does to a line it stands on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Does {
    /// Only reads and prints, so it may take another command's output.
    Look,
    Write,
    /// Runs the project's own code.
    Run,
}

struct Form {
    /// The program, and the words that choose what it does.
    words: &'static [&'static str],
    does: Does,
    /// Options that stand alone. One letter is an option after a single dash
    /// and may share it with others.
    flags: &'static [&'static str],
    values: &'static [(&'static str, Kind)],
    operands: Operands,
    /// What may follow `--` when that is for another program.
    then: Option<&'static Form>,
}

const fn form(
    words: &'static [&'static str],
    does: Does,
    flags: &'static [&'static str],
    values: &'static [(&'static str, Kind)],
    operands: Operands,
) -> Form {
    Form {
        words,
        does,
        flags,
        values,
        operands,
        then: None,
    }
}

const fn passing(form: Form, then: &'static Form) -> Form {
    Form {
        then: Some(then),
        ..form
    }
}

use Does::{Look, Run, Write};
use Kind::{Count, Make, Name, Read, Script, Test, Text};
use Operands::{Each, FileToNewName, Then, UpTo};

const NOTHING: &[&str] = &[];
const NO_VALUES: &[(&str, Kind)] = &[];

/// Options for a count of lines or commits, as `-20`, are flags named `#`.
const A_COUNT: &str = "#";

/// `cargo test -- <these>`.
const CARGO_TEST_ARGUMENTS: Form = form(
    &[],
    Run,
    &[
        "--exact",
        "--ignored",
        "--include-ignored",
        "--list",
        "--no-capture",
        "--nocapture",
    ],
    &[("--skip", Test), ("--test-threads", Count)],
    Each(Test),
);
const CLIPPY_ARGUMENTS: Form = form(
    &[],
    Run,
    NOTHING,
    &[("-A", Test), ("-D", Test), ("-W", Test)],
    Operands::None,
);
const CARGO_FMT_ARGUMENTS: Form = form(&[], Run, &["--check"], NO_VALUES, Operands::None);
/// What a script of the project may be handed. An option of its test program
/// can name code to load, so only these are known.
const SCRIPT_FLAGS: &[&str] = &[
    "--ci",
    "--coverage",
    "--fix",
    "--no-coverage",
    "--run",
    "--runInBand",
    "--silent",
    "--verbose",
    "--watch=false",
    "--watchAll=false",
];
const SCRIPT_ARGUMENTS: Form = form(&[], Run, SCRIPT_FLAGS, &[("-t", Text)], Each(Read));

const CARGO_FLAGS: &[&str] = &[
    "--all",
    "--all-features",
    "--all-targets",
    "--benches",
    "--bins",
    "--doc",
    "--examples",
    "--lib",
    "--locked",
    "--no-default-features",
    "--no-deps",
    "--no-fail-fast",
    "--no-run",
    "--offline",
    "--quiet",
    "--release",
    "--tests",
    "--verbose",
    "--workspace",
    "-q",
    "-v",
];
const CARGO_VALUES: &[(&str, Kind)] = &[
    ("--bin", Name),
    ("--example", Name),
    ("--features", Test),
    ("--jobs", Count),
    ("--package", Name),
    ("--test", Name),
    ("-j", Count),
    ("-p", Name),
];
const LOG_FLAGS: &[&str] = &[
    "--all",
    "--decorate",
    "--graph",
    "--name-only",
    "--name-status",
    "--no-color",
    "--no-merges",
    "--no-patch",
    "--oneline",
    "--patch",
    "--stat",
    "-p",
    "-s",
    A_COUNT,
];
const LOG_VALUES: &[(&str, Kind)] = &[
    ("--author", Text),
    ("--grep", Text),
    ("--max-count", Count),
    ("--since", Text),
    ("-n", Count),
];
const PYTEST_FLAGS: &[&str] = &["--lf", "--quiet", "--verbose", "-q", "-s", "-v", "-x"];
const PYTEST_VALUES: &[(&str, Kind)] = &[
    ("--maxfail", Count),
    ("--tb", Name),
    ("-k", Text),
    ("-m", Text),
];
const GO_FLAGS: &[&str] = &["-race", "-short", "-v"];
const ESLINT_FLAGS: &[&str] = &["--cache", "--fix", "--quiet"];

/// The commands the check may allow. Of the forms that fit, the one with the
/// most words is the one that counts.
const FORMS: &[Form] = &[
    // Reading.
    form(&["cat"], Look, &["-n"], NO_VALUES, Each(Read)),
    form(&["diff"], Look, &["-q", "-u"], NO_VALUES, UpTo(2, Read)),
    form(&["echo"], Look, &["-n"], NO_VALUES, Each(Text)),
    form(&["false"], Look, NOTHING, NO_VALUES, Operands::None),
    form(
        &["grep"],
        Look,
        &["-E", "-F", "-c", "-i", "-l", "-n", "-o", "-q", "-v", "-w"],
        &[("-A", Count), ("-B", Count), ("-C", Count), ("-m", Count)],
        Then(Text, Read),
    ),
    form(
        &["head"],
        Look,
        &[A_COUNT],
        &[("-c", Count), ("-n", Count)],
        Each(Read),
    ),
    form(
        &["ls"],
        Look,
        &["-1", "-A", "-F", "-R", "-a", "-d", "-h", "-l", "-r", "-t"],
        NO_VALUES,
        Each(Read),
    ),
    form(&["pwd"], Look, NOTHING, NO_VALUES, Operands::None),
    form(
        &["rg"],
        Look,
        &["-F", "-S", "-c", "-i", "-l", "-n", "-o", "-w"],
        &[
            ("-A", Count),
            ("-B", Count),
            ("-C", Count),
            ("-m", Count),
            ("-t", Name),
        ],
        Then(Text, Read),
    ),
    form(
        &["sort"],
        Look,
        &["-f", "-h", "-n", "-r", "-u"],
        NO_VALUES,
        Each(Read),
    ),
    form(
        &["tail"],
        Look,
        &[A_COUNT],
        &[("-c", Count), ("-n", Count)],
        Each(Read),
    ),
    form(&["true"], Look, NOTHING, NO_VALUES, Operands::None),
    // A second operand is a file it writes.
    form(
        &["uniq"],
        Look,
        &["-c", "-d", "-i", "-u"],
        NO_VALUES,
        UpTo(1, Read),
    ),
    form(
        &["wc"],
        Look,
        &["-c", "-l", "-m", "-w"],
        NO_VALUES,
        Each(Read),
    ),
    form(&["which"], Look, NOTHING, NO_VALUES, Each(Name)),
    // Files.
    form(&["cp"], Write, NOTHING, NO_VALUES, FileToNewName),
    form(&["mkdir"], Write, &["-p"], NO_VALUES, Each(Make)),
    form(&["mv"], Write, NOTHING, NO_VALUES, FileToNewName),
    form(&["touch"], Write, NOTHING, NO_VALUES, Each(Make)),
    // Git that only reads.
    form(
        &["git", "status"],
        Look,
        &["--branch", "--porcelain", "--short", "-b", "-s"],
        NO_VALUES,
        Each(Read),
    ),
    form(
        &["git", "diff"],
        Look,
        &[
            "--cached",
            "--check",
            "--name-only",
            "--name-status",
            "--no-color",
            "--shortstat",
            "--staged",
            "--stat",
            "-w",
        ],
        &[("-U", Count)],
        Each(Read),
    ),
    form(&["git", "log"], Look, LOG_FLAGS, LOG_VALUES, Each(Read)),
    form(&["git", "show"], Look, LOG_FLAGS, NO_VALUES, Each(Read)),
    form(
        &["git", "branch"],
        Look,
        &["--all", "--list", "--show-current", "-a", "-r", "-v"],
        NO_VALUES,
        Operands::None,
    ),
    form(&["git", "remote"], Look, &["-v"], NO_VALUES, Operands::None),
    form(
        &["git", "rev-parse"],
        Look,
        &["--abbrev-ref", "--short", "--show-toplevel"],
        NO_VALUES,
        UpTo(1, Read),
    ),
    form(
        &["git", "stash", "list"],
        Look,
        NOTHING,
        NO_VALUES,
        Operands::None,
    ),
    form(
        &["git", "stash", "show"],
        Look,
        &["--stat", "-p"],
        NO_VALUES,
        Operands::None,
    ),
    // Building and testing.
    form(
        &["cargo", "build"],
        Run,
        CARGO_FLAGS,
        CARGO_VALUES,
        Operands::None,
    ),
    form(
        &["cargo", "check"],
        Run,
        CARGO_FLAGS,
        CARGO_VALUES,
        Operands::None,
    ),
    passing(
        form(
            &["cargo", "clippy"],
            Run,
            CARGO_FLAGS,
            CARGO_VALUES,
            Operands::None,
        ),
        &CLIPPY_ARGUMENTS,
    ),
    form(
        &["cargo", "doc"],
        Run,
        CARGO_FLAGS,
        CARGO_VALUES,
        Operands::None,
    ),
    passing(
        form(
            &["cargo", "fmt"],
            Run,
            &["--all", "--check"],
            &[("--package", Name), ("-p", Name)],
            Operands::None,
        ),
        &CARGO_FMT_ARGUMENTS,
    ),
    passing(
        form(
            &["cargo", "test"],
            Run,
            CARGO_FLAGS,
            CARGO_VALUES,
            UpTo(1, Test),
        ),
        &CARGO_TEST_ARGUMENTS,
    ),
    form(&["go", "build"], Run, GO_FLAGS, NO_VALUES, Each(Read)),
    form(
        &["go", "test"],
        Run,
        GO_FLAGS,
        &[("-count", Count), ("-run", Text)],
        Each(Read),
    ),
    form(&["go", "vet"], Run, NOTHING, NO_VALUES, Each(Read)),
    form(&["make"], Run, NOTHING, &[("-j", Count)], Each(Script)),
    form(&["pytest"], Run, PYTEST_FLAGS, PYTEST_VALUES, Each(Read)),
    form(
        &["python", "-m", "pytest"],
        Run,
        PYTEST_FLAGS,
        PYTEST_VALUES,
        Each(Read),
    ),
    form(
        &["python3", "-m", "pytest"],
        Run,
        PYTEST_FLAGS,
        PYTEST_VALUES,
        Each(Read),
    ),
    // Programs of the project, run by name.
    form(&["eslint"], Run, ESLINT_FLAGS, NO_VALUES, Each(Read)),
    form(
        &["jest"],
        Run,
        &["--ci", "--coverage", "--runInBand", "--silent", "--verbose"],
        &[("-t", Text)],
        Each(Read),
    ),
    form(
        &["prettier"],
        Run,
        &["--check", "--write"],
        NO_VALUES,
        Each(Read),
    ),
    form(
        &["tsc"],
        Run,
        &["--build", "--noEmit", "--pretty", "-b"],
        &[("--project", Read), ("-p", Read)],
        Operands::None,
    ),
    form(
        &["vitest", "run"],
        Run,
        &["--coverage", "--silent"],
        &[("-t", Text)],
        Each(Read),
    ),
];

/// What the agent's git tools do that the check may allow. They run git itself,
/// without a shell or the sandbox, and one that would run a hook asks for an
/// explicit decision.
const GIT_TOOLS: &[Form] = &[
    form(&["git", "add"], Run, NOTHING, NO_VALUES, Each(Read)),
    form(
        &["git", "merge"],
        Run,
        &["--no-edit"],
        NO_VALUES,
        UpTo(1, Name),
    ),
    form(&["git", "rebase"], Run, NOTHING, NO_VALUES, UpTo(1, Name)),
];

const PACKAGE_MANAGERS: &[&str] = &["bun", "npm", "pnpm", "yarn"];

/// The forms every package manager has, without its name.
const PACKAGE_FORMS: &[Form] = &[
    passing(
        form(
            &["run"],
            Run,
            SCRIPT_FLAGS,
            &[("-t", Text)],
            Then(Script, Read),
        ),
        &SCRIPT_ARGUMENTS,
    ),
    passing(
        form(&["test"], Run, SCRIPT_FLAGS, &[("-t", Text)], Each(Read)),
        &SCRIPT_ARGUMENTS,
    ),
];

/// `pnpm lint`: the word is the script.
const BARE_SCRIPT: Form = passing(
    form(&[], Run, SCRIPT_FLAGS, &[("-t", Text)], Then(Script, Read)),
    &SCRIPT_ARGUMENTS,
);

/// Tools of the project a runner such as `npx` may start, once installed: one
/// that is not there would be fetched under a name anybody may have taken.
const PROJECT_TOOLS: &[&str] = &["eslint", "jest", "prettier", "tsc", "vitest"];

const SCRIPT_VERBS: &[&str] = &[
    "build",
    "bundle",
    "check",
    "compile",
    "coverage",
    "fmt",
    "format",
    "lint",
    "test",
    "tests",
    "tsc",
    "type",
    "typecheck",
    "types",
    "validate",
    "verify",
];
const SCRIPT_PARTS: &[&str] = &[
    "all",
    "api",
    "app",
    "backend",
    "ci",
    "client",
    "css",
    "docs",
    "e2e",
    "fix",
    "frontend",
    "integration",
    "js",
    "lib",
    "packages",
    "server",
    "styles",
    "ts",
    "ui",
    "unit",
    "web",
];

/// Settings that change neither which program a name runs nor what it reads.
const SETTINGS: &[&str] = &[
    "CI",
    "FORCE_COLOR",
    "NODE_ENV",
    "NO_COLOR",
    "RUST_BACKTRACE",
    "RUST_LOG",
];

/// Whether the check may allow `line`, started in `runs_in` or the project.
/// `sandboxed` is whether commands run in the sandbox.
pub(crate) fn line(line: &str, runs_in: Option<&Path>, sandboxed: bool) -> bool {
    let root = validation_workspace();
    let place = Place {
        base: runs_in.unwrap_or(&root),
        root: &root,
    };
    // Every shell this runs a line with is a POSIX one, except on Windows.
    cfg!(unix)
        && (runs_in.is_none() || !is_protected_path_with_cwd(place.base, &root))
        && understood(line, place, crate::shell_snapshot::shell_names().as_ref())
            .is_some_and(|runs_code| sandboxed || !runs_code)
}

/// `None` for a line that is not understood, and otherwise whether it runs the
/// project's own code.
fn understood(line: &str, place: Place, names: Option<&ShellNames>) -> Option<bool> {
    let commands = written_commands(line)?;
    let mut made = HashSet::new();
    let mut wrote = false;
    let mut ran = false;
    if commands.is_empty() {
        return None;
    }
    for written in &commands {
        let command = &written.command;
        let the_shell_changes_it = names.is_some_and(|names| {
            let program = command.program();
            names.command_name(program) != CommandName::Undefined
                || names.runs_by_suffix(program)
                || written
                    .opens
                    .iter()
                    .map(|file| &file.path)
                    .chain(&command.argv)
                    .any(|word| names.expands_anywhere(word))
        });
        if the_shell_changes_it || command.expands() || !written.settings.iter().all(is_harmless) {
            return None;
        }
        let does = what_it_does(&command.argv, place, &mut made)?;
        for file in &written.opens {
            opens(file, place, &mut made)?;
        }
        // What a line writes may be what it runs, and what runs may move the
        // place a path leads to. Commands of one pipeline run at the same
        // time, so there it does not matter which comes first.
        let writes = does == Write || !written.opens.is_empty();
        if (does == Run && wrote) || (writes && ran) || (command.reads_a_pipe && does != Look) {
            return None;
        }
        wrote |= writes;
        ran |= does == Run;
    }
    Some(ran)
}

/// Whether the check may allow words a git tool runs git with, without a shell.
pub(crate) fn git_words(words: &str) -> bool {
    let root = validation_workspace();
    let words: Vec<&str> = words.split_whitespace().collect();
    let place = Place {
        base: &root,
        root: &root,
    };
    one_of(GIT_TOOLS, &words, place, &mut HashSet::new()).is_some()
}

fn is_harmless((name, value): &(String, String)) -> bool {
    SETTINGS.contains(&name.as_str())
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "_.,=-".contains(c))
}

fn what_it_does(argv: &[String], place: Place, made: &mut HashSet<String>) -> Option<Does> {
    let (program, arguments) = argv.split_first()?;
    let words: Vec<&str> = arguments.iter().map(String::as_str).collect();
    if PACKAGE_MANAGERS.contains(&program.as_str()) {
        return package_manager(program, &words, place, made);
    }
    if program == "npx" {
        let words = match words.as_slice() {
            ["--no-install", rest @ ..] => rest,
            words => words,
        };
        return project_tool(words, place, made);
    }
    let mut words = words;
    if program == "git" && words.first() == Some(&"--no-pager") {
        words.remove(0);
    }
    words.insert(0, program);
    one_of(FORMS, &words, place, made)
}

fn one_of(
    forms: &[Form],
    words: &[&str],
    place: Place,
    made: &mut HashSet<String>,
) -> Option<Does> {
    let form = forms
        .iter()
        .filter(|form| words.starts_with(form.words))
        .max_by_key(|form| form.words.len())?;
    fits(form, &words[form.words.len()..], place, made)?;
    Some(form.does)
}

fn package_manager(
    program: &str,
    mut words: &[&str],
    place: Place,
    made: &mut HashSet<String>,
) -> Option<Does> {
    while let [option @ ("--filter" | "--workspace"), name, rest @ ..] = words {
        // Bun and Yarn have no such option, and would take the name as theirs.
        if !matches!(
            (program, *option),
            ("pnpm", "--filter") | ("npm", "--workspace")
        ) {
            return None;
        }
        is_a(Name, name, place).filter(|_| !name.contains('/') || name.starts_with('@'))?;
        words = rest;
    }
    match words {
        [] => None,
        ["exec", rest @ ..] if program == "pnpm" => project_tool(rest, place, made),
        [verb, ..] if PACKAGE_FORMS.iter().any(|form| form.words == [*verb]) => {
            one_of(PACKAGE_FORMS, words, place, made)
        }
        _ if program == "npm" => None,
        _ => {
            fits(&BARE_SCRIPT, words, place, made)?;
            Some(Run)
        }
    }
}

fn project_tool(words: &[&str], place: Place, made: &mut HashSet<String>) -> Option<Does> {
    let tool = words.first().filter(|tool| PROJECT_TOOLS.contains(tool))?;
    let is_installed = place
        .base
        .ancestors()
        .take_while(|folder| folder.starts_with(place.root))
        .any(|folder| folder.join("node_modules/.bin").join(tool).exists());
    is_installed.then(|| one_of(FORMS, words, place, made))?
}

/// Every word is an option the form names, the value of one, or an operand of
/// the right kind. A program may read a shortened option as a whole one, so
/// only whole ones are known.
fn fits(form: &Form, words: &[&str], place: Place, made: &mut HashSet<String>) -> Option<()> {
    let value_of = |option: &str| {
        form.values
            .iter()
            .find(|(name, _)| *name == option)
            .map(|(_, kind)| *kind)
    };
    let mut operands = Vec::new();
    let mut rest = words.iter();
    while let Some(word) = rest.next() {
        if *word == "--" {
            if let Some(then) = form.then {
                fits(then, rest.as_slice(), place, made)?;
            } else {
                operands.extend(rest.as_slice());
            }
            break;
        }
        if !word.starts_with('-') {
            operands.push(*word);
        } else if form.flags.contains(word) {
        } else if let Some(kind) = value_of(word) {
            is_a(kind, rest.next()?, place)?;
        } else if let Some((option, value)) =
            word.split_once('=').filter(|_| word.starts_with("--"))
        {
            is_a(value_of(option)?, value, place)?;
        } else if form.flags.contains(&A_COUNT) && is_a(Count, &word[1..], place).is_some() {
        } else {
            let letters = word
                .strip_prefix('-')
                .filter(|rest| !rest.starts_with('-'))?;
            for (at, letter) in letters.char_indices() {
                let option = format!("-{letter}");
                if form.flags.contains(&option.as_str()) {
                    continue;
                }
                let kind = value_of(&option)?;
                let joined = &letters[at + letter.len_utf8()..];
                let value = if joined.is_empty() {
                    rest.next()?
                } else {
                    joined
                };
                is_a(kind, value, place)?;
                break;
            }
            // A dash on its own is the input.
            (!letters.is_empty()).then_some(())?;
        }
    }
    let each = |kind: Kind, words: &[&str], made: &mut HashSet<String>| {
        words.iter().try_for_each(|word| {
            is_a(kind, word, place)?;
            if kind == Make {
                made.insert(place.writable(word)?);
            }
            Some(())
        })
    };
    match form.operands {
        Operands::None => operands.is_empty().then_some(()),
        Each(kind) => each(kind, &operands, made),
        UpTo(most, kind) if operands.len() <= most => each(kind, &operands, made),
        UpTo(..) => None,
        Then(first, others) => match operands.split_first() {
            None => Some(()),
            Some((word, words)) => {
                is_a(first, word, place)?;
                each(others, words, made)
            }
        },
        FileToNewName => {
            let [from, to] = operands.as_slice() else {
                return None;
            };
            let from_place = place.writable(from)?;
            let is_a_file = place
                .base
                .join(from)
                .symlink_metadata()
                .is_ok_and(|found| found.is_file());
            let to_place = place.writable(to)?;
            (is_a_file
                && !made.contains(&from_place)
                && !to.ends_with('/')
                && place.is_new(to)
                && made.insert(to_place))
            .then_some(())
        }
    }
}

/// `>` to a name that is not there yet, or `>>` to one that is a file.
fn opens(file: &OpenedFile, place: Place, made: &mut HashSet<String>) -> Option<()> {
    let is_a_file = || {
        place
            .base
            .join(&file.path)
            .symlink_metadata()
            .is_ok_and(|found| found.is_file())
    };
    let written = place.writable(&file.path)?;
    let is_new = place.is_new(&file.path) && !made.contains(&written);
    made.insert(written);
    (is_new || (file.appends && is_a_file())).then_some(())
}

/// Where a line runs, and the project it has to stay in.
#[derive(Clone, Copy)]
struct Place<'a> {
    base: &'a Path,
    root: &'a Path,
}

impl Place<'_> {
    /// Where `path` leads, `None` when that is outside the project, holds a
    /// credential, or is not spelled plainly.
    fn of(self, path: &str) -> Option<PathBuf> {
        let is_plain = path
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-/@+=,^~() ".contains(c));
        if path.is_empty() || !is_plain || path.starts_with(['-', '~']) {
            return None;
        }
        let landing = place_named_by(path, self.base)?;
        let root = place_named_by(".", self.root)?;
        let inside = landing.strip_prefix(&root).ok()?;
        (!names_a_credential_file(Path::new(path)) && !names_a_credential_file(inside))
            .then_some(landing)
    }

    /// Where a file the agent may write lands, as a disk that ignores case
    /// compares it.
    fn writable(self, path: &str) -> Option<String> {
        self.of(path)
            .filter(|_| !is_protected_path_with_cwd(&self.base.join(path), self.root))
            .map(|landing| agiworkforce_sandbox_policy::folded(&landing.to_string_lossy()))
    }

    fn is_new(self, path: &str) -> bool {
        self.base
            .join(path)
            .symlink_metadata()
            .is_err_and(|error| error.kind() == std::io::ErrorKind::NotFound)
    }
}

fn is_a(kind: Kind, word: &str, place: Place) -> Option<()> {
    let is_made_of = |others: &str| {
        word.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '@')
            && word
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || others.contains(c))
    };
    let fits = match kind {
        Text => !word.starts_with('-') && !word.chars().any(is_unseen),
        Count => !word.is_empty() && word.len() < 10 && word.chars().all(|c| c.is_ascii_digit()),
        Name => is_made_of("@._-/") && !word.contains(".."),
        Test => is_made_of("_-:.,/"),
        Read => place.of(word).is_some(),
        Make => place.writable(word).is_some(),
        Script => {
            let mut parts = word.split([':', '-', '_']);
            parts
                .next()
                .is_some_and(|verb| SCRIPT_VERBS.contains(&verb))
                && parts.all(|part| SCRIPT_VERBS.contains(&part) || SCRIPT_PARTS.contains(&part))
        }
    };
    fits.then_some(())
}

/// A character the person would not see in the line they are shown, or would
/// see somewhere else.
fn is_unseen(c: char) -> bool {
    (c.is_control() && !matches!(c, '\n' | '\t'))
        || matches!(
            c,
            '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}'
                | '\u{2060}'..='\u{206f}' | '\u{feff}' | '\u{fff9}'..='\u{fffb}'
                | '\u{e0000}'..='\u{e0fff}'
        )
}

/// Whether `address` is a public one that names no sign-in, no key and no
/// credential file.
pub(crate) fn address(address: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(address) else {
        return false;
    };
    let names_a_key = parsed.query_pairs().any(|(name, value)| {
        parts_of(&name).iter().any(|part| {
            matches!(
                part.as_str(),
                "auth"
                    | "credential"
                    | "key"
                    | "password"
                    | "secret"
                    | "sig"
                    | "signature"
                    | "token"
            )
        }) || names_a_credential_file(Path::new(value.as_ref()))
    });
    matches!(parsed.scheme(), "http" | "https")
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && !names_a_key
        && !is_internal_fetch_target(address)
        && !names_a_credential_file(Path::new(parsed.path()))
}

/// The words inside a name: `getUser_byId` holds four.
fn parts_of(name: &str) -> Vec<String> {
    let mut parts = vec![String::new()];
    let mut after_lowercase = false;
    for letter in name.chars() {
        let starts_one = letter.is_uppercase() && after_lowercase;
        if !letter.is_alphanumeric() || starts_one {
            parts.push(String::new());
        }
        if letter.is_alphanumeric() {
            if let Some(part) = parts.last_mut() {
                part.extend(letter.to_lowercase());
            }
        }
        after_lowercase = letter.is_lowercase();
    }
    parts.retain(|part| !part.is_empty());
    parts
}

#[cfg(test)]
#[path = "checkable_tests.rs"]
mod tests;
