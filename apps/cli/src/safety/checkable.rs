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
//! the settings in [`SETTINGS`]. A commit message may be written as
//! `-m "$(cat <<'EOF' ... EOF)"`. The words are read by
//! [`written_commands`], which takes only what bash, zsh and dash read alike.
//! So there is no reserved word, glob, brace, variable, substitution, input
//! redirection, `&`, comment, unquoted newline or backslash.
//!
//! Each command is a [`Form`]: a program with its subcommand, its whole
//! options, and what its operands may be. This judges text and not programs: a
//! test, a build, an install or a git hook does whatever the project says.

use std::borrow::Cow;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

use agiworkforce_sandbox_policy::shell_line::{written_commands, OpenedFile};
use serde_json::Value;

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
    /// `origin` or `upstream`: any other word may be an address or a folder.
    Remote,
    /// A path in the folder, or a commit, that is only read.
    Read,
    /// A path in the folder to make.
    Make,
    /// A package of the registry, with its version.
    Package,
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
    /// Changes what git keeps, and neither a file nor what runs.
    Keep,
    Write,
    /// Runs the project's own code, git hooks included.
    Run,
    /// Puts files of a commit or a stash in the tree, and may run git hooks.
    WriteAndRun,
}

impl Does {
    fn runs(self) -> bool {
        matches!(self, Self::Run | Self::WriteAndRun)
    }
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

use Does::{Keep, Look, Run, Write, WriteAndRun};
use Kind::{Count, Make, Name, Package, Read, Remote, Script, Test, Text};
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
const INSTALL_FLAGS: &[&str] = &[
    "--frozen-lockfile",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--prefer-offline",
    "--save-dev",
    "--save-exact",
    "--silent",
    "-D",
    "-E",
];
const PULL_FLAGS: &[&str] = &[
    "--autostash",
    "--ff",
    "--ff-only",
    "--no-edit",
    "--no-rebase",
    "--prune",
    "--quiet",
    "--rebase",
    "-q",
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
const STASH_FLAGS: &[&str] = &[
    "--include-untracked",
    "--keep-index",
    "--quiet",
    "-k",
    "-q",
    "-u",
];
const MESSAGE: &[(&str, Kind)] = &[("--message", Text), ("-m", Text)];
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
    // Git that sends nothing and keeps what is there.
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
        &["git", "add"],
        Keep,
        &[
            "--all",
            "--intent-to-add",
            "--update",
            "-A",
            "-N",
            "-u",
            "-v",
        ],
        NO_VALUES,
        Each(Read),
    ),
    form(
        &["git", "commit"],
        Run,
        &[
            "--all",
            "--allow-empty",
            "--amend",
            "--no-edit",
            "--quiet",
            "--signoff",
            "-a",
            "-q",
            "-s",
        ],
        MESSAGE,
        Operands::None,
    ),
    form(
        &["git", "fetch"],
        Keep,
        &["--all", "--prune", "--quiet", "--tags", "-p", "-q"],
        &[("--depth", Count)],
        Then(Remote, Name),
    ),
    form(
        &["git", "pull"],
        WriteAndRun,
        PULL_FLAGS,
        NO_VALUES,
        Then(Remote, Name),
    ),
    form(
        &["git", "merge"],
        WriteAndRun,
        &[
            "--continue",
            "--ff",
            "--ff-only",
            "--no-edit",
            "--no-ff",
            "--quiet",
            "-q",
        ],
        NO_VALUES,
        UpTo(1, Name),
    ),
    form(
        &["git", "rebase"],
        WriteAndRun,
        &["--autostash", "--continue", "--quiet", "-q"],
        NO_VALUES,
        UpTo(1, Name),
    ),
    // A new branch where the work is, so no file changes.
    form(
        &["git", "checkout", "-b"],
        Run,
        NOTHING,
        NO_VALUES,
        UpTo(1, Name),
    ),
    form(
        &["git", "switch", "-c"],
        Run,
        NOTHING,
        NO_VALUES,
        UpTo(1, Name),
    ),
    form(
        &["git", "switch"],
        WriteAndRun,
        &["--quiet", "-q"],
        NO_VALUES,
        UpTo(1, Name),
    ),
    form(
        &["git", "stash"],
        WriteAndRun,
        STASH_FLAGS,
        NO_VALUES,
        Operands::None,
    ),
    form(
        &["git", "stash", "push"],
        WriteAndRun,
        STASH_FLAGS,
        MESSAGE,
        Each(Read),
    ),
    form(
        &["git", "stash", "save"],
        WriteAndRun,
        STASH_FLAGS,
        NO_VALUES,
        UpTo(1, Text),
    ),
    form(
        &["git", "stash", "pop"],
        WriteAndRun,
        &["--index", "--quiet", "-q"],
        NO_VALUES,
        Operands::None,
    ),
    form(
        &["git", "stash", "apply"],
        WriteAndRun,
        &["--index", "--quiet", "-q"],
        NO_VALUES,
        Operands::None,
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

const PACKAGE_MANAGERS: &[&str] = &["bun", "npm", "pnpm", "yarn"];

/// The forms every package manager has, without its name.
const PACKAGE_FORMS: &[Form] = &[
    form(&["add"], Run, INSTALL_FLAGS, NO_VALUES, Each(Package)),
    form(&["ci"], Run, INSTALL_FLAGS, NO_VALUES, Operands::None),
    form(&["i"], Run, INSTALL_FLAGS, NO_VALUES, Each(Package)),
    form(&["install"], Run, INSTALL_FLAGS, NO_VALUES, Each(Package)),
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
pub(crate) fn line(line: &str, runs_in: Option<&Path>) -> bool {
    let root = validation_workspace();
    let place = Place {
        base: runs_in.unwrap_or(&root),
        root: &root,
        changed: false,
    };
    // Every shell this runs a line with is a POSIX one, except on Windows.
    cfg!(unix)
        && (runs_in.is_none() || !is_protected_path_with_cwd(place.base, &root))
        && understood(line, place, crate::shell_snapshot::shell_names().as_ref()).is_some()
}

fn understood(line: &str, place: Place, names: Option<&ShellNames>) -> Option<()> {
    let line = with_a_commit_message(line)?;
    let commands = written_commands(&line)?;
    let mut made = HashSet::new();
    let mut place = place;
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
        let names_a_file = does == Write || !written.opens.is_empty();
        if (does.runs() && wrote) || (names_a_file && ran) || (command.reads_a_pipe && does != Look)
        {
            return None;
        }
        wrote |= names_a_file || does == WriteAndRun;
        ran |= does.runs();
        place.changed |= does == WriteAndRun;
    }
    Some(())
}

/// Whether the check may allow words git is run with, without a shell.
pub(crate) fn git_words(words: &str) -> bool {
    let root = validation_workspace();
    let words: Vec<String> = words.split_whitespace().map(str::to_string).collect();
    let place = Place {
        base: &root,
        root: &root,
        changed: false,
    };
    words.first().is_some_and(|program| program == "git")
        && what_it_does(&words, place, &mut HashSet::new()).is_some()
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
        // Yarn alone installs.
        [] => (program == "yarn").then_some(Run),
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
    /// A command before this one put other files in the tree, so nothing says
    /// where a path will lead.
    changed: bool,
}

impl Place<'_> {
    /// Where `path` leads, `None` when that is outside the project, holds a
    /// credential, or is not spelled plainly.
    fn of(self, path: &str) -> Option<PathBuf> {
        let is_plain = path
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-/@+=,^~() ".contains(c));
        if self.changed || path.is_empty() || !is_plain || path.starts_with(['-', '~']) {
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
        // Git takes a folder of that name for a repository.
        Remote => matches!(word, "origin" | "upstream") && place.is_new(word),
        Read => place.of(word).is_some(),
        Make => place.writable(word).is_some(),
        Package => is_a_package(word),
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

/// `react`, `react@19.1.0` or `@scope/name`. A path, an address, `owner/name`
/// and a name that ends as an archive does come from somewhere else.
fn is_a_package(word: &str) -> bool {
    let (scope, name) = match word.strip_prefix('@') {
        Some(scoped) => match scoped.split_once('/') {
            Some((scope, name)) => (scope, name),
            None => return false,
        },
        None => ("a", word),
    };
    let (name, version) = name.split_once('@').unwrap_or((name, "latest"));
    let is_plain = |part: &str| {
        part.starts_with(|c: char| c.is_ascii_alphanumeric())
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
    };
    [scope, name, version].into_iter().all(is_plain)
        && ![".tgz", ".tar", ".gz"]
            .iter()
            .any(|end| word.ends_with(end))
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

/// The line with its one commit message, `-m "$(cat <<'EOF' ... EOF)"`, as the
/// quoted word it stands for. Only text every shell reads one way is taken:
/// older ones look for quotes and parentheses inside a quoted heredoc.
fn with_a_commit_message(line: &str) -> Option<Cow<'_, str>> {
    const OPENS: &str = "\"$(cat <<'EOF'\n";
    const CLOSES: &str = "\nEOF\n)\"";
    let Some((before, rest)) = line.split_once(OPENS) else {
        return Some(Cow::Borrowed(line));
    };
    let (message, after) = rest.split_once(CLOSES)?;
    // Nothing is open before it, or its lines would be commands.
    let sets_a_message = [" -m ", " -am "].iter().any(|end| before.ends_with(end))
        && written_commands(before).is_some();
    let mut depth = 0_i32;
    let is_plain = message.chars().all(|c| {
        depth += i32::from(c == '(') - i32::from(c == ')');
        depth >= 0 && !matches!(c, '\'' | '"' | '`' | '$' | '\\')
    });
    let is_whole = depth == 0 && !message.split('\n').any(|line| line == "EOF");
    let ends = after.is_empty() || after.starts_with([' ', ';', '&', '|']);
    (sets_a_message && is_plain && is_whole && ends).then(|| {
        Cow::Owned(format!(
            "{before}'{}'{after}",
            message.trim_end_matches('\n')
        ))
    })
}

/// Words that say a connected tool reads, one of which has to open its name.
const READING: &[&str] = &[
    "compare", "count", "describe", "fetch", "find", "get", "list", "lookup", "read", "search",
    "show", "view",
];

/// Words in the name of a tool, or of one of its arguments, that say it does
/// more than read, or is given a command, a query, a branch or a key.
const ACTING: &[&str] = &[
    "action",
    "add",
    "admin",
    "and",
    "append",
    "apply",
    "approve",
    "archive",
    "args",
    "argv",
    "assign",
    "auth",
    "body",
    "branch",
    "buy",
    "call",
    "cancel",
    "charge",
    "clear",
    "cmd",
    "code",
    "command",
    "commands",
    "create",
    "credential",
    "credentials",
    "delete",
    "deploy",
    "destroy",
    "disable",
    "drop",
    "edit",
    "enable",
    "entrypoint",
    "eval",
    "event",
    "exec",
    "execute",
    "expression",
    "fork",
    "function",
    "grant",
    "headers",
    "import",
    "input",
    "insert",
    "install",
    "invite",
    "invoke",
    "key",
    "kill",
    "merge",
    "method",
    "migrate",
    "modify",
    "mutation",
    "operation",
    "or",
    "password",
    "patch",
    "pay",
    "payment",
    "program",
    "promote",
    "provision",
    "publish",
    "purchase",
    "purge",
    "push",
    "put",
    "ref",
    "refund",
    "remove",
    "rename",
    "replace",
    "reply",
    "reset",
    "restore",
    "revoke",
    "rotate",
    "run",
    "save",
    "script",
    "secret",
    "secrets",
    "send",
    "set",
    "shell",
    "sql",
    "start",
    "statement",
    "stop",
    "store",
    "submit",
    "subscribe",
    "sync",
    "terminal",
    "then",
    "token",
    "transfer",
    "trash",
    "trigger",
    "unarchive",
    "update",
    "upload",
    "upsert",
    "write",
];

/// Words of a value that make it a query which may change what it reads.
const SQL: &[&str] = &[
    "alter", "attach", "copy", "create", "delete", "drop", "grant", "insert", "into", "merge",
    "mutation", "pragma", "replace", "revoke", "select", "truncate", "update", "vacuum",
];

/// Whether the check may allow a call to a connected tool: its name says it
/// reads, and no argument holds a command, a query, a branch, a key, a place
/// outside the project or an address with a sign-in. A server names its tools
/// as it likes, so this is what it says and not what it does.
pub(crate) fn tool_call(server: &str, tool_name: &str, arguments: &str) -> bool {
    let name = parts_of(tool_name);
    // `github-list-issues`: servers put their own name in front.
    let server = parts_of(server);
    let opens_with = name
        .iter()
        .find(|part| !server.contains(part) && !matches!(part.as_str(), "api" | "mcp"));
    opens_with.is_some_and(|part| READING.contains(&part.as_str()))
        && !name.iter().any(|part| ACTING.contains(&part.as_str()))
        && serde_json::from_str(arguments).is_ok_and(|arguments| only_says_what_to_read(&arguments))
}

fn only_says_what_to_read(value: &Value) -> bool {
    match value {
        Value::Null | Value::Bool(_) | Value::Number(_) => true,
        Value::String(text) => is_only_text(text),
        Value::Array(items) => items.iter().all(only_says_what_to_read),
        Value::Object(fields) => fields.iter().all(|(name, value)| {
            is_only_text(name)
                && !parts_of(name)
                    .iter()
                    .any(|part| ACTING.contains(&part.as_str()))
                && only_says_what_to_read(value)
        }),
    }
}

fn is_only_text(text: &str) -> bool {
    let root = validation_workspace();
    let place = Place {
        base: &root,
        root: &root,
        changed: false,
    };
    !text.chars().any(|c| is_unseen(c) || "$`\\;|<>".contains(c))
        && !text.contains("&&")
        && !parts_of(text)
            .iter()
            .any(|part| SQL.contains(&part.as_str()) || matches!(part.as_str(), "git" | "sudo"))
        && text
            .split(|c: char| c.is_whitespace() || "\"'()[]{},".contains(c))
            .filter(|piece| !piece.is_empty())
            .all(|piece| {
                if piece.contains("://") {
                    return address(piece);
                }
                let names_a_place = piece.contains('/') || piece.starts_with(['.', '~']);
                !names_a_credential_file(Path::new(piece))
                    && !piece.to_lowercase().starts_with("file:")
                    && (!names_a_place || place.writable(piece).is_some())
            })
}

/// Whether the check may allow reading `address`: a public one that names no
/// sign-in, no key and no credential file.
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
