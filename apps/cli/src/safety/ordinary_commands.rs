//! The commands the automatic check may allow, read from their words.
//!
//! This is a list of what is known to keep its work in the folder: reading,
//! building, testing and local git work that keeps what is there. A program,
//! a subcommand or an option that is not on it goes to the person, so a
//! spelling nobody thought of costs a prompt and nothing else. What a build
//! script, a test or a script file does in turn is not in the words.

use super::approval::{has_option, strip_path};
use super::command_shape::{
    canonical_program, LineCommand, COMMAND_VALUED_ENV, SHELLS, SHELL_KEYWORDS,
};
use super::dangerous_commands::{arguments_have_effect, FIND_DANGEROUS_OPTIONS};
use super::filesystem_effect::tar_only_lists;
use super::line_reach::lands_outside;
use crate::path_security::validation_workspace;

/// Programs that open files only to read them, unless an argument the effects
/// table lists says otherwise.
const READERS: &[&str] = &[
    "[",
    "basename",
    "cat",
    "cksum",
    "cmp",
    "column",
    "comm",
    "cut",
    "date",
    "df",
    "diff",
    "dirname",
    "du",
    "echo",
    "egrep",
    "expand",
    "false",
    "fgrep",
    "file",
    "fold",
    "grep",
    "head",
    "hexdump",
    "hostname",
    "id",
    "jq",
    "less",
    "ls",
    "lsof",
    "md5",
    "md5sum",
    "more",
    "nl",
    "nm",
    "nproc",
    "od",
    "paste",
    "pgrep",
    "printf",
    "ps",
    "pwd",
    "readelf",
    "readlink",
    "realpath",
    "rev",
    "rg",
    "seq",
    "sha1sum",
    "sha256sum",
    "shasum",
    "sort",
    "stat",
    "strings",
    "sw_vers",
    "tac",
    "tail",
    "test",
    "tr",
    "tree",
    "true",
    "type",
    "uname",
    "uniq",
    "uptime",
    "wc",
    "which",
    "whoami",
    "zcat",
];

/// Shell builtins and programs that change only what their words name.
const FOLDER_WORK: &[&str] = &[
    ":", "break", "cd", "chmod", "continue", "cp", "exit", "export", "gunzip", "gzip", "jobs",
    "ln", "mkdir", "mktemp", "popd", "pushd", "return", "set", "shift", "sleep", "tee", "touch",
    "unset", "wait", "zip",
];

/// Compilers, linters and test programs: whatever they run is the project's.
const BUILD_TOOLS: &[&str] = &[
    "actionlint",
    "ava",
    "biome",
    "black",
    "c++",
    "c8",
    "cc",
    "clang",
    "clang++",
    "clang-format",
    "clang-tidy",
    "commitlint",
    "coverage",
    "ctest",
    "cypress",
    "depcheck",
    "esbuild",
    "eslint",
    "flake8",
    "g++",
    "gcc",
    "gofmt",
    "goimports",
    "golangci-lint",
    "isort",
    "javac",
    "jest",
    "knip",
    "ktlint",
    "markdownlint",
    "mocha",
    "mypy",
    "oxlint",
    "phpstan",
    "phpunit",
    "playwright",
    "prettier",
    "pylint",
    "pyright",
    "pytest",
    "rollup",
    "rspec",
    "rubocop",
    "ruff",
    "rustc",
    "rustfmt",
    "shellcheck",
    "shfmt",
    "staticcheck",
    "stylelint",
    "svelte-check",
    "swiftformat",
    "swiftlint",
    "tox",
    "tsc",
    "tsup",
    "typedoc",
    "vite",
    "vitest",
    "vue-tsc",
    "webpack",
    "xcodebuild",
    "yamllint",
];

/// Programs that run the tasks a project names.
const TASK_RUNNERS: &[&str] = &[
    "cmake", "gmake", "gradle", "gradlew", "just", "make", "mvn", "mvnw", "ninja", "nx", "rake",
    "task", "turbo",
];

/// Programs that also publish or deploy, with the first words that do not.
const FIRST_WORDS: &[(&str, &[&str])] = &[
    ("bundle", &["check", "install", "list", "show"]),
    ("composer", &["install", "show", "test", "validate"]),
    ("dart", &["analyze", "format", "test"]),
    ("dotnet", &["build", "format", "restore", "run", "test"]),
    (
        "expo",
        &[
            "config", "doctor", "export", "install", "lint", "prebuild", "start",
        ],
    ),
    ("flutter", &["analyze", "build", "doctor", "run", "test"]),
    (
        "go",
        &[
            "build", "doc", "fmt", "generate", "get", "list", "mod", "run", "test", "tool",
            "version", "vet",
        ],
    ),
    ("mix", &["compile", "deps.get", "format", "test"]),
    ("next", &["build", "dev", "info", "lint", "start"]),
    ("pip", &["check", "freeze", "list", "show"]),
    ("pip3", &["check", "freeze", "list", "show"]),
    ("pod", &["install"]),
    ("poetry", &["check", "install", "lock", "show"]),
    ("prisma", &["format", "generate", "validate"]),
    ("storybook", &["build", "dev"]),
    ("swift", &["build", "package", "run", "test"]),
    ("tauri", &["build", "dev", "info"]),
    ("uv", &["lock", "sync", "tree", "venv"]),
];

/// Wrappers that run the command after them, which the line reader lists as a
/// command of its own.
const WRAPPERS: &[&str] = &[
    "builtin",
    "caffeinate",
    "command",
    "env",
    "nice",
    "nohup",
    "time",
    "timeout",
];

fn program(word: &str) -> String {
    canonical_program(strip_path(word))
}

/// True for a command the check may allow by its words.
pub(super) fn is_ordinary(command: &LineCommand) -> bool {
    // A function takes the place of a program the rest of the line names.
    if keywords_before(command).any(|word| word == "function") {
        return false;
    }
    let Some((name, arguments)) = command.argv.split_first() else {
        return true;
    };
    if keywords_before(command).any(|word| word == "[[") {
        return true;
    }
    let kind = program(name);
    if WRAPPERS.contains(&kind.as_str()) {
        return only_wraps(&kind, arguments);
    }
    // The line reader lists the commands of a `-c` it could read.
    if SHELLS.contains(&kind.as_str()) && !command.runs_unread_code {
        return true;
    }
    if kind == "rm"
        && command
            .words
            .iter()
            .any(|word| super::command_shape::holds_an_unquoted_glob(&word.raw))
    {
        return false;
    }
    runs_ordinary(name, arguments)
}

/// True for a command that opens files only to read them.
pub(super) fn only_reads(command: &LineCommand) -> bool {
    if keywords_before(command).any(|word| word == "[[") {
        return true;
    }
    let Some((name, arguments)) = command.argv.split_first() else {
        return false;
    };
    let kind = program(name);
    if WRAPPERS.contains(&kind.as_str()) {
        return only_wraps(&kind, arguments);
    }
    reads(&kind, arguments)
}

fn reads(kind: &str, arguments: &[String]) -> bool {
    match kind {
        "awk" | "gawk" | "mawk" | "nawk" => awk_only_prints(arguments),
        "sed" => !arguments_have_effect(kind, arguments),
        "find" => find_only_looks(arguments),
        "git" => git_only_reads(arguments),
        _ => is_a_reader(kind, arguments),
    }
}

/// `sort --files0-from` opens files whose names come from another one.
fn is_a_reader(kind: &str, arguments: &[String]) -> bool {
    READERS.contains(&kind)
        && !arguments_have_effect(kind, arguments)
        && !arguments.iter().any(|word| word.starts_with("--files0"))
        // `printf -v HOME x` sets a variable.
        && !(kind == "printf" && arguments.first().is_some_and(|word| word.starts_with("-v")))
}

pub(super) fn runs_ordinary(name: &str, arguments: &[String]) -> bool {
    let kind = program(name);
    let kind = kind.as_str();
    if reads(kind, arguments) {
        return true;
    }
    if let Some((_, first_words)) = FIRST_WORDS.iter().find(|(program, _)| *program == kind) {
        let runs_another = matches!(
            (kind, arguments.first().map(String::as_str)),
            ("bundle", Some("exec")) | ("uv" | "poetry", Some("run"))
        );
        return if runs_another {
            runs_a_tool(&arguments[1..])
        } else {
            arguments
                .first()
                .is_some_and(|word| first_words.contains(&word.as_str()))
                && names_no_release(&arguments[1..])
                && (arguments[0] != "run"
                    || !arguments
                        .iter()
                        .any(|word| names_a_release(file_name(word))))
                && !names_a_program_to_run(arguments)
        };
    }
    match kind {
        "git" => git_is_ordinary(arguments),
        "gh" | "glab" | "hub" => forge_only_reads(arguments),
        "rm" => only_known_options(arguments, "iv", &["verbose"]),
        "sed" => sed_edits_in_place(arguments),
        "tar" => tar_names_what_it_writes(arguments),
        "curl" => {
            only_known_options(arguments, CURL_LETTERS, CURL_OPTIONS)
                && curl_only_downloads(arguments)
        }
        "wget" => only_known_options(arguments, "ncdvpHqSNO:P:t:T:U:", WGET_OPTIONS),
        "docker" => docker_is_ordinary(arguments),
        "cargo" => cargo_is_ordinary(arguments),
        "npm" | "pnpm" | "yarn" | "bun" => package_manager_is_ordinary(kind, arguments),
        "npx" | "bunx" | "pnpx" => runs_a_tool(arguments),
        "deno" => match arguments.split_first() {
            Some((verb, _)) if matches!(verb.as_str(), "check" | "fmt" | "lint" | "test") => true,
            Some((verb, rest)) if verb == "task" => names_no_release(rest),
            Some((verb, rest)) if verb == "run" => script_run_by(kind, rest).is_some(),
            _ => false,
        },
        _ if FOLDER_WORK.contains(&kind) => !arguments_have_effect(kind, arguments),
        _ if BUILD_TOOLS.contains(&kind) => {
            !names_a_program_to_run(arguments)
                && !arguments.iter().any(|word| word.starts_with("-exp"))
        }
        _ if TASK_RUNNERS.contains(&kind) => tasks_are_ordinary(kind, arguments),
        _ if options_of(kind).is_some() => match module_run_by(kind, arguments) {
            Some((module, rest)) => {
                PYTHON_MODULES.contains(&module.as_str()) || runs_ordinary(module, rest)
            }
            None => {
                asks_only_for_a_version(arguments)
                    || (kind == "node"
                        && arguments.iter().any(|word| word == "--test")
                        && after_interpreter_options(kind, arguments)
                            .is_some_and(|rest| rest.iter().all(|word| !word.starts_with('-'))))
                    || script_run_by(name, arguments).is_some()
            }
        },
        // `./gradlew`, `node_modules/.bin/x` and a script run by its path.
        _ => script_run_by(name, arguments).is_some(),
    }
}

/// The shell's own words in front of a command.
fn keywords_before(command: &LineCommand) -> impl Iterator<Item = &str> {
    command
        .words
        .iter()
        .map(|word| word.raw.as_str())
        .take_while(|word| SHELL_KEYWORDS.contains(word))
}

/// True when nothing between a wrapper and the command it runs is an option
/// this does not know. One that takes a value would move the command along.
fn only_wraps(kind: &str, arguments: &[String]) -> bool {
    let (flags, with_a_value): (&[&str], &[&str]) = match kind {
        "env" => (&["-i"], &["-u"]),
        "nice" => (&[], &["-n"]),
        "time" => (&["-p", "-l"], &[]),
        "timeout" => (&["--foreground", "--preserve-status"], &["-k", "-s"]),
        "command" => (&["-p", "-v", "-V"], &[]),
        "caffeinate" => (&["-d", "-i", "-m", "-s"], &["-t"]),
        _ => (&[], &[]),
    };
    let mut words = arguments.iter();
    while let Some(word) = words.next() {
        if with_a_value.contains(&word.as_str()) {
            words.next();
        } else if word.starts_with('-') && word != "--" && !flags.contains(&word.as_str()) {
            return false;
        } else if !word.starts_with('-') && !super::argv::is_env_assignment(word) {
            return true;
        }
    }
    // On its own `env` prints every variable, keys among them.
    kind != "env"
}

/// Letters before a `:` take a value, which ends a run of them. Every word is
/// read as if it could be an option, so a value taken for one costs a prompt
/// and an option taken for a value cannot be missed. Long options must be
/// whole: a program may read a shortened one as another.
fn only_known_options(words: &[String], letters: &str, options: &[&str]) -> bool {
    words.iter().all(|word| {
        if let Some(option) = word.strip_prefix("--") {
            let name = option.split('=').next().unwrap_or(option);
            return option.is_empty() || options.contains(&name);
        }
        let Some(cluster) = word.strip_prefix('-') else {
            return true;
        };
        for letter in cluster.chars() {
            if letter.is_ascii_digit() {
                continue;
            }
            match letters.find(letter).filter(|_| letter != ':') {
                None => return false,
                Some(at) if letters[at + 1..].starts_with(':') => return true,
                Some(_) => {}
            }
        }
        true
    })
}

const CURL_LETTERS: &str = "sSfLIivgON#:o:w:m:A:e:H:r:y:Y:z:";
const CURL_OPTIONS: &[&str] = &[
    "compressed",
    "connect-timeout",
    "create-dirs",
    "fail",
    "fail-with-body",
    "globoff",
    "head",
    "header",
    "http1.1",
    "http2",
    "include",
    "location",
    "max-time",
    "no-buffer",
    "no-progress-meter",
    "output",
    "progress-bar",
    "range",
    "referer",
    "remote-name",
    "retry",
    "retry-all-errors",
    "retry-delay",
    "show-error",
    "silent",
    "url",
    "user-agent",
    "verbose",
    "write-out",
];
const WGET_OPTIONS: &[&str] = &[
    "continue",
    "directory-prefix",
    "header",
    "no-verbose",
    "output-document",
    "quiet",
    "show-progress",
    "timeout",
    "timestamping",
    "tries",
    "user-agent",
];

/// `--write-out '%output{file}'` writes a file, `-w @file` may hold one, and
/// another scheme than the web's can send commands to a service.
fn curl_only_downloads(arguments: &[String]) -> bool {
    !arguments.iter().any(|word| {
        let scheme = word
            .split_once("://")
            .map(|(scheme, _)| scheme.to_lowercase());
        word.starts_with('@')
            || word.contains("%output")
            || word.contains("=@")
            || word.starts_with("-w@")
            || scheme.is_some_and(|scheme| !scheme.ends_with("http") && !scheme.ends_with("https"))
    })
}

/// `tar` that lists an archive or makes one of the files it is given. What it
/// takes out of one may land anywhere in the folder, `.vscode` included.
fn tar_names_what_it_writes(arguments: &[String]) -> bool {
    let creates = arguments.iter().enumerate().any(|(at, word)| {
        word == "--create"
            || (!word.starts_with("--")
                && (word.starts_with('-') || at == 0)
                && word.contains('c')
                && !word.contains('x'))
    });
    (creates || tar_only_lists(arguments))
        && !arguments_have_effect("tar", arguments)
        && !has_option(
            arguments,
            &["-T", "--files-from", "--extract", "--get", "-x"],
        )
}

/// Parts of a word that say something is published, deployed or destroyed.
const RELEASE_PARTS: &[&str] = &[
    "deploy", "destroy", "migrat", "publish", "releas", "rollback", "rollout", "teardown",
];
const RELEASE_WORDS: &[&str] = &[
    "drop",
    "nuke",
    "promote",
    "provision",
    "purge",
    "push",
    "reset",
    "send",
    "ship",
    "submit",
    "upload",
    "wipe",
];

/// The words inside a name: `db:reset`, `deployApp` and `make_release` hold
/// two each.
pub(super) fn parts_of(name: &str) -> Vec<String> {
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

pub(super) fn names_a_release(name: &str) -> bool {
    parts_of(name).iter().any(|part| {
        RELEASE_PARTS.iter().any(|stem| part.contains(stem))
            || RELEASE_WORDS.contains(&part.as_str())
    })
}

pub(super) fn file_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// A path is what a task works on, not what it does, and `--release` is how
/// a build is optimized.
fn names_no_release(words: &[String]) -> bool {
    !words
        .iter()
        .any(|word| !word.contains('/') && word != "--release" && names_a_release(word))
}

/// `go test -exec './run'` and its kin.
fn names_a_program_to_run(arguments: &[String]) -> bool {
    arguments.iter().any(|word| {
        word.starts_with('-')
            && word
                .split('=')
                .next()
                .is_some_and(|name| name.contains("exec"))
    })
}

fn tasks_are_ordinary(kind: &str, arguments: &[String]) -> bool {
    let installs = matches!(kind, "cmake" | "gmake" | "make" | "ninja")
        && arguments
            .iter()
            .any(|word| parts_of(word).iter().any(|part| part == "install"));
    // `make -f -` and `make --eval` take the tasks themselves from there, and
    // `cmake -E`, `rake -e`, `just -c` and `nx exec` run what they are given.
    let brings_its_own = arguments.iter().any(|word| {
        word.contains("/dev/")
            || word.contains("exec")
            || (word.starts_with('-') && word.ends_with('-') && word != "--")
            || match kind {
                "cmake" | "gmake" | "make" => {
                    word.starts_with("--e") || matches!(word.as_str(), "-E" | "-P")
                }
                "rake" => ["-e", "-E", "-p", "--e"]
                    .iter()
                    .any(|start| word.starts_with(start)),
                "just" => word.starts_with("-c") || word.starts_with("--c"),
                _ => false,
            }
    });
    !installs && !brings_its_own && names_no_release(arguments)
}

fn asks_only_for_a_version(arguments: &[String]) -> bool {
    matches!(arguments, [word] if matches!(word.as_str(), "--version" | "-V" | "-v" | "--help" | "-h"))
}

const PYTHON_MODULES: &[&str] = &[
    "compileall",
    "doctest",
    "json.tool",
    "py_compile",
    "unittest",
    "venv",
];

/// The options an interpreter may have before its script: those that stand
/// alone, those that take the next word, and what a joined one starts with.
/// `None` for a program that is no interpreter.
type InterpreterOptions = (
    &'static [&'static str],
    &'static [&'static str],
    &'static [&'static str],
);

fn options_of(kind: &str) -> Option<InterpreterOptions> {
    const NONE: &[&str] = &[];
    Some(match kind {
        "." | "source" | "lua" | "luajit" | "rscript" => (NONE, NONE, NONE),
        "python" | "python2" | "python3" => (
            &[
                "-B", "-E", "-I", "-O", "-OO", "-S", "-b", "-q", "-s", "-u", "-v",
            ],
            &["-W", "-X"],
            NONE,
        ),
        "node" | "ts-node" | "tsx" => (
            &[
                "--enable-source-maps",
                "--experimental-strip-types",
                "--no-warnings",
                "--test",
                "--trace-warnings",
                "--watch",
                "watch",
            ],
            &["--import", "--loader", "--require", "-r"],
            &[
                "--env-file=",
                "--max-old-space-size=",
                "--test-reporter=",
                "--tsconfig=",
            ],
        ),
        "deno" => (&["-A"], NONE, &["--allow-", "--no-"]),
        "perl" | "ruby" => (&["-w"], NONE, &["-I"]),
        "php" => (NONE, NONE, NONE),
        _ if SHELLS.contains(&kind) => (
            &[
                "--login",
                "--noprofile",
                "--norc",
                "--posix",
                "-e",
                "-ex",
                "-eu",
                "-eux",
                "-l",
                "-u",
                "-ux",
                "-v",
                "-x",
            ],
            &["-euo", "-euxo", "-eo", "-o", "+o"],
            NONE,
        ),
        _ => return None,
    })
}

fn module_run_by<'a>(kind: &str, arguments: &'a [String]) -> Option<(&'a String, &'a [String])> {
    let (flags, ..) = options_of(kind).filter(|_| kind.starts_with("python"))?;
    let at = arguments
        .iter()
        .position(|word| !flags.contains(&word.as_str()))?;
    match &arguments[at..] {
        [flag, module, rest @ ..] if flag == "-m" => Some((module, rest)),
        _ => None,
    }
}

/// What follows the options an interpreter is known to have.
fn after_interpreter_options<'a>(kind: &str, arguments: &'a [String]) -> Option<&'a [String]> {
    let (flags, with_a_value, joined) = options_of(kind)?;
    let mut at = 0;
    while let Some(word) = arguments.get(at) {
        let is_joined = joined
            .iter()
            .any(|start| word.len() > start.len() && word.starts_with(start));
        if flags.contains(&word.as_str()) || is_joined {
            at += 1;
        } else if with_a_value.contains(&word.as_str()) {
            // `--import data:text/javascript,...` is code.
            if arguments.get(at + 1)?.contains(':') {
                return None;
            }
            at += 2;
        } else {
            break;
        }
    }
    arguments.get(at..)
}

/// The script file in the folder a command runs, when its name and arguments
/// say nothing of a release. `None` when the code comes from anywhere else:
/// an option, the input, a device or an address.
pub(super) fn script_run_by<'a>(name: &'a str, arguments: &'a [String]) -> Option<&'a str> {
    let (script, rest) = match options_of(&program(name)) {
        Some(_) => {
            let (script, rest) =
                after_interpreter_options(&program(name), arguments)?.split_first()?;
            (script.as_str(), rest)
        }
        None if name.contains('/') => (name, arguments),
        None => return None,
    };
    // An address, a command line and an option are not files.
    let is_a_file_here = !script.starts_with(['-', '+'])
        && script
            .chars()
            .all(|c| c.is_alphanumeric() || "._-/+@".contains(c))
        && !lands_outside(script);
    // A program somebody installed is known by its name or not at all.
    let is_installed = script
        .split('/')
        .any(|folder| matches!(folder, "node_modules" | ".venv" | "venv"))
        && file_name(script) != "activate";
    (is_a_file_here
        && !is_installed
        && !names_a_release(file_name(script))
        && names_no_release(rest))
    .then_some(script)
}

/// `sed -i` with a script that neither runs a command nor writes other files.
/// The mark for a copy may stand in the next word, as on macOS.
fn sed_edits_in_place(arguments: &[String]) -> bool {
    let mut rest = Vec::with_capacity(arguments.len());
    let mut in_place = false;
    for word in arguments {
        if word.starts_with("-i") || word == "--in-place" || word.starts_with("--in-place=") {
            in_place = true;
        } else if !(in_place && rest.is_empty() && word.is_empty()) {
            rest.push(word.clone());
        }
    }
    in_place && !arguments_have_effect("sed", &rest)
}

/// An awk program that only works out text and prints it. It can build a file
/// name or a command as it runs, so whatever opens or runs one is held.
fn awk_only_prints(arguments: &[String]) -> bool {
    let mut words = arguments.iter();
    while let Some(word) = words.next() {
        match word.as_str() {
            "-F" | "-v" => {
                words.next();
            }
            option if option.starts_with("-F") || option.starts_with("-v") => {}
            option if option.starts_with('-') => return false,
            code => return awk_code_only_prints(code),
        }
    }
    false
}

fn awk_code_only_prints(code: &str) -> bool {
    let runs_or_opens = ["system", "getline", "ARG", "ENVIRON", "@"]
        .iter()
        .any(|name| code.contains(name));
    let pipes = code.replace("||", "").contains('|');
    let writes = code.match_indices('>').any(|(at, _)| {
        let after = code[at + 1..].trim_start_matches(' ');
        !after.starts_with(|c: char| c.is_ascii_digit() || c == '=')
    });
    !runs_or_opens && !pipes && !writes
}

/// `find` that lists names, or hands them to a program that only reads.
fn find_only_looks(arguments: &[String]) -> bool {
    let mut words = arguments;
    while let Some((word, rest)) = words.split_first() {
        words = rest;
        if word != "-exec" {
            if FIND_DANGEROUS_OPTIONS.contains(&word.as_str()) {
                return false;
            }
            continue;
        }
        let end = rest
            .iter()
            .position(|word| matches!(word.as_str(), ";" | "+"))
            .unwrap_or(rest.len());
        let (command, after) = rest.split_at(end);
        let looks = command
            .split_first()
            .is_some_and(|(name, arguments)| is_a_reader(&program(name), arguments));
        if !looks {
            return false;
        }
        words = after;
    }
    true
}

fn docker_is_ordinary(arguments: &[String]) -> bool {
    const BUILD: &[&str] = &[
        "build",
        "build-arg",
        "detach",
        "file",
        "force-recreate",
        "no-cache",
        "no-deps",
        "platform",
        "progress",
        "pull",
        "quiet",
        "remove-orphans",
        "tag",
        "target",
        "wait",
    ];
    let Some((verb, rest)) = arguments.split_first() else {
        return false;
    };
    match verb.as_str() {
        "images" | "info" | "inspect" | "logs" | "ps" | "stats" | "version" => true,
        "build" => only_known_options(rest, "qt:f:", BUILD),
        "compose" => match rest.split_first() {
            Some((verb, rest)) => match verb.as_str() {
                "config" | "images" | "logs" | "ps" => true,
                "build" | "up" => only_known_options(rest, "dq", BUILD),
                _ => false,
            },
            None => false,
        },
        _ => false,
    }
}

fn cargo_is_ordinary(arguments: &[String]) -> bool {
    const FLAGS: &[&str] = &[
        "--frozen",
        "--locked",
        "--offline",
        "--quiet",
        "--verbose",
        "-q",
        "-v",
        "-vv",
    ];
    const VERBS: &[&str] = &[
        "add", "b", "bench", "build", "c", "check", "clean", "clippy", "d", "doc", "fetch", "fix",
        "fmt", "init", "metadata", "new", "nextest", "r", "remove", "run", "t", "test", "tree",
        "update",
    ];
    let mut words = arguments
        .iter()
        .skip(usize::from(
            arguments.first().is_some_and(|word| word.starts_with('+')),
        ))
        .skip_while(|word| FLAGS.contains(&word.as_str()));
    let Some(verb) = words.next() else {
        return false;
    };
    let rest: Vec<String> = words.cloned().collect();
    // A setting can name the program that runs what was built.
    let sets_a_runner = arguments.iter().any(|word| word.starts_with("--config"));
    match verb.as_str() {
        "--version" | "-V" => true,
        verb if !VERBS.contains(&verb) || sets_a_runner => false,
        "r" | "run" => names_no_release(&rest),
        _ => true,
    }
}

/// First words of the names people give their everyday scripts. `pnpm x` runs
/// a script or a command of its own, so a name that is on no list is held;
/// `pnpm run x` says which it is.
const EVERYDAY_SCRIPTS: &[&str] = &[
    "build",
    "bundle",
    "check",
    "ci",
    "clean",
    "codegen",
    "compile",
    "coverage",
    "dev",
    "docs",
    "e2e",
    "format",
    "fmt",
    "gen",
    "generate",
    "guard",
    "lint",
    "preview",
    "serve",
    "start",
    "storybook",
    "sync",
    "test",
    "tests",
    "tsc",
    "type",
    "typecheck",
    "types",
    "unit",
    "validate",
    "verify",
    "watch",
];

fn package_manager_is_ordinary(kind: &str, arguments: &[String]) -> bool {
    const VERBS: &[&str] = &[
        "add",
        "audit",
        "ci",
        "dedupe",
        "explain",
        "fund",
        "i",
        "info",
        "install",
        "list",
        "ll",
        "ls",
        "outdated",
        "prune",
        "rebuild",
        "remove",
        "rm",
        "root",
        "start",
        "t",
        "test",
        "tst",
        "un",
        "uninstall",
        "up",
        "update",
        "upgrade",
        "view",
        "why",
    ];
    // A program installed for the whole computer lands outside the folder.
    if arguments.iter().any(|word| {
        ["-g", "--g", "--loca"]
            .iter()
            .any(|start| word.starts_with(start))
    }) {
        return false;
    }
    let mut words = arguments;
    while let Some((word, rest)) = words.split_first() {
        if !word.starts_with('-') {
            break;
        }
        let takes_the_next_word = match word.as_str() {
            "-C" | "-F" | "--cwd" | "--dir" | "--filter" | "--loglevel" | "--prefix"
            | "--workspace" => true,
            "-w" => kind == "npm",
            "-r" | "-s" | "--frozen-lockfile" | "--if-present" | "--offline" | "--parallel"
            | "--prefer-offline" | "--recursive" | "--silent" | "--stream" | "--workspace-root"
            | "--workspaces" => false,
            option if option.starts_with("--") && option.contains('=') => false,
            _ => return asks_only_for_a_version(words),
        };
        words = rest.get(usize::from(takes_the_next_word)..).unwrap_or(&[]);
    }
    let Some((verb, rest)) = words.split_first() else {
        return kind == "yarn";
    };
    match verb.as_str() {
        // Yarn and Bun run an installed program of that name as well.
        "run" if matches!(kind, "bun" | "yarn") => runs_a_script_or_a_tool(kind, rest),
        "run" | "run-script" => names_no_release(rest),
        "dlx" | "exec" | "x" => runs_a_tool(rest),
        "workspace" if kind == "yarn" => rest
            .split_first()
            .is_some_and(|(_, rest)| package_manager_is_ordinary(kind, rest)),
        verb if VERBS.contains(&verb) => true,
        _ if kind == "npm" => false,
        _ => runs_a_script_or_a_tool(kind, words),
    }
}

/// `pnpm lint`, `yarn eslint .`, `bun run build.ts`: nothing says whether the
/// word is a script of the project or a program.
fn runs_a_script_or_a_tool(kind: &str, words: &[String]) -> bool {
    let Some(name) = words.first() else {
        return false;
    };
    let is_everyday = parts_of(name)
        .first()
        .is_some_and(|part| EVERYDAY_SCRIPTS.contains(&part.as_str()));
    if is_everyday && !name.contains('/') {
        return names_no_release(words);
    }
    if kind == "bun" && name.contains('.') {
        return script_run_by("node", words).is_some();
    }
    runs_a_tool(words)
}

/// `npx <tool>`: only a program on the lists above, whatever fetches it.
fn runs_a_tool(words: &[String]) -> bool {
    let words: &[String] = match words.iter().position(|word| {
        !matches!(
            word.as_str(),
            "-y" | "--yes" | "--no" | "--no-install" | "-q" | "--quiet" | "--"
        )
    }) {
        Some(at) => &words[at..],
        None => return false,
    };
    let Some((tool, arguments)) = words.split_first() else {
        return false;
    };
    let tool = tool.split('@').next().unwrap_or(tool);
    !tool.starts_with('-') && runs_ordinary(tool, arguments)
}

/// Verbs of `gh` and its kin that only read.
const FORGE_VERBS_THAT_READ: &[&str] = &[
    "checkout", "checks", "clone", "diff", "download", "list", "status", "view", "watch",
];

/// Groups of `gh` and its kin that hold the verbs above. Any other first word
/// may be an alias or an extension, and `auth status` can print the sign-in.
const FORGE_GROUPS: &[&str] = &[
    "cache", "ci", "gist", "issue", "label", "mr", "org", "pr", "project", "release", "repo",
    "ruleset", "run", "secret", "variable", "workflow",
];

/// Only `gh <group> <verb>` with nothing but a repository before the verb is
/// read. Anything else in front could take the next word as its value, and
/// words after `--` go to git.
fn forge_only_reads(arguments: &[String]) -> bool {
    let mut words = arguments;
    while let [option, _, rest @ ..] = words {
        if !matches!(option.as_str(), "-R" | "--repo") {
            break;
        }
        words = rest;
    }
    match words {
        [group, verb, rest @ ..] => {
            FORGE_GROUPS.contains(&group.as_str())
                && FORGE_VERBS_THAT_READ.contains(&verb.as_str())
                && !rest.iter().any(|word| word == "--")
        }
        _ => false,
    }
}

/// Git commands that only show what is there, whatever their options.
const GIT_READS: &[&str] = &[
    "blame",
    "cat-file",
    "check-ignore",
    "count-objects",
    "describe",
    "diff",
    "for-each-ref",
    "help",
    "log",
    "ls-files",
    "ls-tree",
    "merge-base",
    "name-rev",
    "range-diff",
    "rev-list",
    "rev-parse",
    "shortlog",
    "show",
    "show-ref",
    "status",
    "version",
];

/// Git commands that add to this repository and run nothing their options name.
const GIT_LOCAL_WORK: &[&str] = &[
    "add",
    "cherry-pick",
    "commit",
    "format-patch",
    "mv",
    "notes",
    "revert",
    "sparse-checkout",
];

/// Settings `git -c` may carry: none of them names a program.
const GIT_HARMLESS_SETTINGS: &[&str] = &[
    "advice.",
    "color.",
    "commit.gpgsign=false",
    "core.pager=cat",
    "core.quotepath=",
    "init.defaultbranch=",
    "user.email=",
    "user.name=",
];

/// Git's own command and its operands, `None` when a word before it could
/// name a program, a setting or another repository.
pub(super) fn git_command(arguments: &[String]) -> Option<&[String]> {
    let mut words = arguments;
    loop {
        words = match words {
            [option, _, rest @ ..] if option == "-C" => rest,
            [option, setting, rest @ ..]
                if option == "-c"
                    && GIT_HARMLESS_SETTINGS
                        .iter()
                        .any(|known| setting.to_lowercase().starts_with(known)) =>
            {
                rest
            }
            [option, rest @ ..]
                if matches!(
                    option.as_str(),
                    "-P" | "-p"
                        | "--no-pager"
                        | "--paginate"
                        | "--no-optional-locks"
                        | "--literal-pathspecs"
                ) =>
            {
                rest
            }
            [option, ..] if option.starts_with('-') && option != "--version" => return None,
            _ => return Some(words),
        }
    }
}

fn git_only_reads(arguments: &[String]) -> bool {
    match git_command(arguments).and_then(<[String]>::split_first) {
        Some((command, operands)) => {
            GIT_READS.contains(&command.as_str()) && !has_option(operands, &["--output"])
        }
        None => false,
    }
}

/// Git work that sends nothing, runs nothing its words name and keeps what is
/// there. Git reads a shortened long option as the whole one, so only whole
/// ones are known, and it runs its own command before an alias of that name.
pub(super) fn git_is_ordinary(arguments: &[String]) -> bool {
    let Some(words) = git_command(arguments) else {
        return false;
    };
    let Some((command, operands)) = words.split_first() else {
        return true;
    };
    let known = |letters: &str, options: &[&str]| only_known_options(operands, letters, options);
    let first = operands.first().map_or("", String::as_str);
    let has = |options: &[&str]| operands.iter().any(|word| options.contains(&word.as_str()));
    // `ext::` runs a program, and `+from:to` moves a branch that has work on it.
    let plain_places = !operands
        .iter()
        .any(|word| word.contains("::") || word.starts_with('+'));
    match command.as_str() {
        name if GIT_READS.contains(&name) || GIT_LOCAL_WORK.contains(&name) => true,
        "--version" => true,
        // What a patch writes is in the patch.
        "apply" => known("", &["check", "numstat", "stat", "summary"]) && first.starts_with("--"),
        "archive" => known("lvo:", &["format", "list", "output", "prefix", "verbose"]),
        "bisect" => matches!(
            first,
            "start" | "good" | "bad" | "new" | "old" | "log" | "skip" | "reset"
        ),
        "branch" => known(
            "avrcmdqtlu:",
            &[
                "all",
                "column",
                "contains",
                "copy",
                "delete",
                "format",
                "list",
                "merged",
                "move",
                "no-color",
                "no-column",
                "no-contains",
                "no-merged",
                "no-track",
                "points-at",
                "quiet",
                "remotes",
                "set-upstream-to",
                "show-current",
                "sort",
                "track",
                "unset-upstream",
                "verbose",
            ],
        ),
        "checkout" => {
            known(
                "b:qt",
                &["detach", "guess", "no-guess", "no-track", "quiet", "track"],
            ) && !has(&["--"])
                && (first == "-b" || !operands.iter().any(|word| may_name_a_file(word)))
        }
        "clean" => {
            known("nxXde:", &["dry-run", "exclude"])
                && (first == "--dry-run" || first.starts_with("-n"))
        }
        "clone" => {
            plain_places
                && known(
                    "b:qvnj:o:",
                    &[
                        "branch",
                        "depth",
                        "filter",
                        "jobs",
                        "no-checkout",
                        "no-single-branch",
                        "no-tags",
                        "origin",
                        "progress",
                        "quiet",
                        "recurse-submodules",
                        "recursive",
                        "shallow-since",
                        "shallow-submodules",
                        "single-branch",
                        "sparse",
                        "verbose",
                    ],
                )
        }
        "config" => git_config_only_reads(operands),
        "fetch" => {
            plain_places
                && known(
                    "apqtvj:",
                    &[
                        "all",
                        "deepen",
                        "depth",
                        "dry-run",
                        "jobs",
                        "multiple",
                        "no-recurse-submodules",
                        "no-tags",
                        "progress",
                        "prune",
                        "prune-tags",
                        "quiet",
                        "recurse-submodules",
                        "shallow-since",
                        "tags",
                        "unshallow",
                        "verbose",
                    ],
                )
        }
        "gc" => known("q", &["auto", "no-prune", "quiet"]),
        "grep" => known(
            "nilLwEFPGrhHcvopWIaqzse:A:B:C:m:f:",
            &[
                "after-context",
                "all-match",
                "and",
                "basic-regexp",
                "before-context",
                "break",
                "cached",
                "color",
                "column",
                "context",
                "count",
                "exclude-standard",
                "extended-regexp",
                "files-with-matches",
                "files-without-match",
                "fixed-strings",
                "full-name",
                "function-context",
                "heading",
                "ignore-case",
                "invert-match",
                "line-number",
                "max-count",
                "max-depth",
                "name-only",
                "no-color",
                "no-index",
                "not",
                "null",
                "only-matching",
                "or",
                "perl-regexp",
                "quiet",
                "recurse-submodules",
                "recursive",
                "show-function",
                "text",
                "threads",
                "untracked",
                "word-regexp",
            ],
        ),
        "init" => known("qb:", &["initial-branch", "quiet"]),
        "ls-remote" => {
            plain_places
                && known(
                    "htq",
                    &[
                        "branches",
                        "exit-code",
                        "get-url",
                        "heads",
                        "quiet",
                        "refs",
                        "sort",
                        "symref",
                        "tags",
                    ],
                )
        }
        "merge" => known(
            "m:qnv",
            &[
                "abort",
                "allow-unrelated-histories",
                "commit",
                "continue",
                "edit",
                "ff",
                "ff-only",
                "log",
                "message",
                "no-commit",
                "no-edit",
                "no-ff",
                "no-squash",
                "no-stat",
                "quiet",
                "quit",
                "squash",
                "stat",
            ],
        ),
        "pull" => {
            plain_places
                && known(
                    "rqvpt",
                    &[
                        "all",
                        "autostash",
                        "depth",
                        "ff",
                        "ff-only",
                        "no-autostash",
                        "no-commit",
                        "no-edit",
                        "no-ff",
                        "no-rebase",
                        "prune",
                        "quiet",
                        "rebase",
                        "tags",
                        "verbose",
                    ],
                )
        }
        "rebase" => known(
            "iqvr",
            &[
                "abort",
                "autosquash",
                "autostash",
                "continue",
                "edit-todo",
                "interactive",
                "keep-empty",
                "merge",
                "no-autosquash",
                "no-autostash",
                "onto",
                "quiet",
                "quit",
                "rebase-merges",
                "root",
                "show-current-patch",
                "skip",
                "update-refs",
            ],
        ),
        "reflog" => operands.iter().all(|word| {
            word.starts_with('-')
                || word.contains('@')
                || matches!(word.as_str(), "show" | "list" | "exists" | "HEAD")
        }),
        "remote" => operands.iter().all(|word| {
            matches!(
                word.as_str(),
                "-v" | "--verbose" | "show" | "get-url" | "origin"
            )
        }),
        "reset" => known(
            "qpN",
            &[
                "intent-to-add",
                "mixed",
                "no-refresh",
                "patch",
                "quiet",
                "soft",
            ],
        ),
        "restore" => known("Sqs:", &["quiet", "source", "staged"]) && has(&["-S", "--staged"]),
        "rm" => {
            known("qn", &["cached", "dry-run", "ignore-unmatch", "quiet"])
                && !operands
                    .iter()
                    .any(|word| word.contains(['*', '?', '[', ':']))
        }
        "stash" => {
            (first.is_empty()
                || first.starts_with('-')
                || matches!(first, "apply" | "list" | "pop" | "save" | "show"))
                && known(
                    "aukqpSm:",
                    &[
                        "all",
                        "include-untracked",
                        "index",
                        "keep-index",
                        "message",
                        "patch",
                        "quiet",
                        "staged",
                        "stat",
                    ],
                )
        }
        "submodule" => {
            (first.is_empty() || matches!(first, "init" | "status" | "summary" | "sync" | "update"))
                && known(
                    "q",
                    &[
                        "cached",
                        "depth",
                        "init",
                        "jobs",
                        "progress",
                        "quiet",
                        "recommend-shallow",
                        "recursive",
                        "remote",
                    ],
                )
        }
        "switch" => known(
            "c:dqt",
            &[
                "create", "detach", "guess", "no-guess", "no-track", "orphan", "quiet", "track",
            ],
        ),
        "tag" => known(
            "alsnm:F:",
            &[
                "annotate",
                "contains",
                "file",
                "format",
                "list",
                "merged",
                "message",
                "no-contains",
                "no-merged",
                "points-at",
                "sign",
                "sort",
            ],
        ),
        "worktree" => {
            matches!(
                first,
                "add" | "list" | "lock" | "move" | "prune" | "remove" | "repair" | "unlock"
            ) && known(
                "b:dqvn",
                &[
                    "detach",
                    "dry-run",
                    "lock",
                    "no-track",
                    "orphan",
                    "porcelain",
                    "quiet",
                    "reason",
                    "track",
                    "verbose",
                ],
            )
        }
        _ => false,
    }
}

/// `git checkout <word>` throws away the changes to a file of that name, or to
/// every file a pattern matches, when the word is not a branch.
fn may_name_a_file(word: &str) -> bool {
    !word.starts_with('-')
        && (word.contains(['*', '?', '[', ':']) || validation_workspace().join(word).exists())
}

/// `git config` reads only in the forms listed here. Any other word may be a
/// value, whatever it says.
fn git_config_only_reads(operands: &[String]) -> bool {
    let words: Vec<&str> = operands
        .iter()
        .map(String::as_str)
        .skip_while(|word| {
            matches!(
                *word,
                "--global"
                    | "--local"
                    | "--system"
                    | "--worktree"
                    | "--show-origin"
                    | "--show-scope"
                    | "--name-only"
                    | "--null"
                    | "-z"
            )
        })
        .collect();
    match words.as_slice() {
        [key] if matches!(*key, "--list" | "-l" | "list") => true,
        [key] => !key.starts_with('-') && key.contains('.'),
        ["--get" | "--get-all" | "get", rest @ ..] => {
            rest.len() <= 2 && !rest.iter().any(|word| word.starts_with('-'))
        }
        _ => false,
    }
}

/// Variables that change neither which program a name runs nor what settings
/// it reads.
const HARMLESS_VARIABLES: &[&str] = &[
    "CI",
    "DEBUG",
    "FORCE_COLOR",
    "GIT_OPTIONAL_LOCKS",
    "GIT_TERMINAL_PROMPT",
    "LANG",
    "NODE_ENV",
    "NO_COLOR",
    "RUST_BACKTRACE",
    "RUST_LOG",
    "TZ",
];

/// True when a line sets a variable that names a program to run, or one that
/// could point git or a forge's program, run by it, at other settings.
pub(super) fn changes_what_runs<'a>(
    commands: impl Iterator<Item = &'a LineCommand> + Clone,
) -> bool {
    let runs_git = commands.clone().any(|command| {
        command
            .argv
            .iter()
            .any(|word| matches!(program(word).as_str(), "git" | "gh" | "glab" | "hub"))
    });
    commands.flat_map(variables_set_by).any(|(name, value)| {
        let harmless = HARMLESS_VARIABLES.contains(&name)
            || ["GIT_AUTHOR_", "GIT_COMMITTER_", "LC_"]
                .iter()
                .any(|start| name.starts_with(start))
            || (name == "RUSTFLAGS" && matches!(value, "-D warnings" | "-Dwarnings"))
            || (name.ends_with("PAGER") && matches!(value, "" | "cat"))
            || (name.ends_with("EDITOR") && matches!(value, ":" | "true"));
        // `NODE_OPTIONS='--import ...'` and `CARGO_..._RUNNER='git push'` are
        // options and commands of their own.
        let may_run_one = COMMAND_VALUED_ENV.contains(&name)
            || value.contains(char::is_whitespace)
            || (value.starts_with('-') && !value.starts_with("--max-old-space-size="));
        !harmless && (runs_git || may_run_one)
    })
}

/// The assignments in front of a command, those it is given to set, and the
/// variable of a loop.
fn variables_set_by(command: &LineCommand) -> Vec<(&str, &str)> {
    if let [header, name, ..] = command.words.as_slice() {
        if matches!(header.raw.as_str(), "for" | "select") {
            return vec![(&name.text, "")];
        }
    }
    let program_word = command.argv.first();
    let sets_its_operands = program_word.is_some_and(|word| {
        matches!(
            program(word).as_str(),
            "declare" | "env" | "export" | "local" | "readonly" | "typeset"
        )
    });
    let mut at_the_front = true;
    command
        .words
        .iter()
        .filter_map(|word| {
            if Some(&word.text) == program_word {
                at_the_front = sets_its_operands;
                return None;
            }
            if !at_the_front || !super::argv::is_env_assignment(&word.text) {
                return None;
            }
            word.text.split_once('=')
        })
        .collect()
}
