//! What a command does to the filesystem, separately from how risky it is.
//!
//! [`super::CommandSafety`] answers "how hard should the user think before
//! saying yes". It cannot answer "what will this touch": `cat` and `tee` are
//! both `Unknown` to a rule table that only knows an allowlist, yet one reads
//! and the other overwrites. This taxonomy answers the second question, so an
//! approval prompt can name the effect instead of leaving the user to infer it
//! from the command line.
//!
//! The variants are ordered by how much caution they deserve and a compound
//! command takes the maximum, so one writing segment in a chain of reads is
//! reported as a write, and one segment nobody models is reported as unknown.

use super::approval::has_option;
use super::approval::strip_path;
use super::command_shape::shell_words;
use super::dangerous_commands::{
    arguments_have_effect, sed_words_run_code, GIT_GLOBAL_OPTIONS_WITHOUT_VALUE,
    GIT_GLOBAL_OPTIONS_WITH_VALUE,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum FilesystemEffect {
    /// Touches no path: `echo`, `pwd`, `sleep`.
    None,
    /// Opens paths for reading only.
    Read,
    /// Changes permissions, ownership or timestamps, not contents.
    Metadata,
    /// Creates or overwrites file contents.
    Write,
    /// Removes paths.
    Delete,
    /// Not modelled. Treated as the most cautious verdict, never as `None`.
    Unknown,
}

impl FilesystemEffect {
    /// One phrase for an approval prompt, in the same voice as the other
    /// details a user reads before deciding.
    pub(crate) fn describe(self) -> &'static str {
        match self {
            FilesystemEffect::None => "Filesystem: touches no files",
            FilesystemEffect::Read => "Filesystem: reads files",
            FilesystemEffect::Metadata => "Filesystem: changes file permissions or ownership",
            FilesystemEffect::Write => "Filesystem: creates or overwrites files",
            FilesystemEffect::Delete => "Filesystem: deletes files",
            FilesystemEffect::Unknown => "Filesystem: effect not known for this command",
        }
    }
}

const NO_EFFECT: &[&str] = &[
    "alias", "basename", "clear", "date", "dirname", "echo", "false", "hostname", "printenv",
    "printf", "pwd", "seq", "sleep", "true", "uname", "whoami", "yes",
];

const READS: &[&str] = &[
    "awk",
    "bat",
    "cat",
    "cksum",
    "cmp",
    "comm",
    "cut",
    "diff",
    "du",
    "egrep",
    "fgrep",
    "file",
    "find",
    "grep",
    "head",
    "hexdump",
    "jq",
    "less",
    "ls",
    "md5sum",
    "more",
    "nl",
    "od",
    "paste",
    "readlink",
    "realpath",
    "rg",
    "sha1sum",
    "sha256sum",
    "sort",
    "stat",
    "strings",
    "tail",
    "tr",
    "tree",
    "uniq",
    "wc",
    "which",
    "xxd",
];

const METADATA: &[&str] = &["chflags", "chgrp", "chmod", "chown", "xattr"];

// `touch` creates a file that is not there, so it is a write, not a change of metadata.
const WRITES: &[&str] = &[
    "cp", "install", "ln", "mkdir", "mv", "patch", "rsync", "tee", "touch", "truncate", "unzip",
    "zip",
];

const DELETES: &[&str] = &["rm", "rmdir", "shred", "srm", "unlink"];

/// Git subcommands that only inspect the repository. Every other subcommand
/// writes to the working tree or to `.git` (`add` and `commit` update the index
/// and the object store), so none of them is reported as a read.
const GIT_READS: &[&str] = &[
    "blame",
    "cat-file",
    "describe",
    "diff",
    "grep",
    "help",
    "log",
    "ls-files",
    "ls-tree",
    "reflog",
    "rev-parse",
    "shortlog",
    "show",
    "status",
    "version",
];

/// The subcommand `git` will run and the words after it, with the global
/// options in front skipped the way `classify_git` skips them. `git -C repo
/// clean -fd` is `clean`, whatever sits in front of it.
fn git_subcommand<'a, 'w>(rest: &'a [&'w str]) -> (Option<&'w str>, &'a [&'w str]) {
    let mut index = 0;
    while let Some(arg) = rest.get(index).copied() {
        if GIT_GLOBAL_OPTIONS_WITH_VALUE.contains(&arg) {
            index += 2;
        } else if GIT_GLOBAL_OPTIONS_WITHOUT_VALUE.contains(&arg)
            || GIT_GLOBAL_OPTIONS_WITH_VALUE.iter().any(|option| {
                arg.strip_prefix(*option)
                    .is_some_and(|attached| attached.starts_with('=') || !option.starts_with("--"))
            })
        {
            index += 1;
        } else {
            break;
        }
    }
    let index = index.min(rest.len());
    (
        rest.get(index).copied(),
        rest.get(index + 1..).unwrap_or(&[]),
    )
}

fn git_effect(rest: &[&str]) -> FilesystemEffect {
    let (subcommand, arguments) = git_subcommand(rest);
    let effect = match subcommand {
        None | Some("--version") => FilesystemEffect::Read,
        Some(sub) if GIT_READS.contains(&sub) => FilesystemEffect::Read,
        Some("clean") | Some("rm") => FilesystemEffect::Delete,
        // An option nobody models (`-c`, `--exec-path`) hides the subcommand.
        Some(sub) if sub.starts_with('-') => FilesystemEffect::Unknown,
        Some(_) => FilesystemEffect::Write,
    };
    if effect != FilesystemEffect::Read {
        return effect;
    }
    // A subcommand that mostly inspects can still destroy or write: `reflog
    // expire` drops the entries that recover lost commits, and `--output`
    // sends a diff or log into a file.
    if subcommand == Some("reflog")
        && arguments
            .iter()
            .any(|arg| matches!(*arg, "expire" | "delete"))
    {
        return FilesystemEffect::Delete;
    }
    if arguments
        .iter()
        .any(|arg| *arg == "--output" || arg.starts_with("--output="))
    {
        return FilesystemEffect::Write;
    }
    effect
}

/// The strongest filesystem effect any segment of `command` can have.
///
/// A line the parenthesis rule does not read (`git status\r(N)`) is another
/// command in zsh than the words show, and so is one with whitespace the shells
/// and the word splitting read differently ([`super::has_ambiguous_whitespace`]):
/// its effect is not known.
pub(crate) fn classify_filesystem_effect(command: &str) -> FilesystemEffect {
    if super::has_ambiguous_whitespace(command)
        || !super::segments_with_unreadable_parenthesis(command).is_empty()
    {
        return FilesystemEffect::Unknown;
    }
    super::split_segments(command)
        .iter()
        .map(|segment| classify_segment(segment))
        .max()
        .unwrap_or(FilesystemEffect::None)
}

fn classify_segment(segment: &str) -> FilesystemEffect {
    // Read the words as the shell passes them on: `'-delete'` and `"-i"` are
    // the flags they spell, and an `rm` in quotes is still `rm`. A segment
    // that cannot be read as words keeps the whitespace split.
    let dequoted: Option<Vec<String>> =
        shell_words(segment).map(|words| words.into_iter().map(|word| word.text).collect());
    let words: Vec<&str> = match &dequoted {
        Some(words) => words.iter().map(String::as_str).collect(),
        None => segment.split_whitespace().collect(),
    };
    let Some(first) = words.first() else {
        return FilesystemEffect::None;
    };
    let base = strip_path(first);
    let rest = &words[1..];

    let redirects = super::contains_unquoted_shell_redirection(segment) && segment.contains('>');

    let effect = if base == "xargs" {
        super::xargs_payloads(segment)
            .iter()
            .map(|payload| classify_segment(payload))
            .max()
            .unwrap_or(FilesystemEffect::None)
    } else {
        effect_of(base, rest)
    };

    if redirects && effect < FilesystemEffect::Write {
        return FilesystemEffect::Write;
    }
    effect
}

/// The effect of `base`, a program without its folder, run with `rest`.
pub(super) fn effect_of(base: &str, rest: &[&str]) -> FilesystemEffect {
    let arguments: Vec<String> = rest.iter().map(|word| word.to_string()).collect();
    let writes_by_option = || arguments_have_effect(base, &arguments);
    match base {
        "find" => {
            if rest.contains(&"-delete") {
                FilesystemEffect::Delete
            } else if rest
                .iter()
                .any(|arg| matches!(*arg, "-exec" | "-execdir" | "-ok" | "-okdir"))
            {
                FilesystemEffect::Unknown
            } else {
                FilesystemEffect::Read
            }
        }
        "git" => git_effect(rest),
        "sed" => {
            if rest.iter().any(|arg| sed_argument_edits_in_place(arg)) {
                FilesystemEffect::Write
            } else if sed_words_run_code(&arguments) {
                FilesystemEffect::Unknown
            } else {
                FilesystemEffect::Read
            }
        }
        "dd" => {
            if rest.iter().any(|arg| arg.starts_with("of=")) {
                FilesystemEffect::Write
            } else {
                FilesystemEffect::Read
            }
        }
        "tar" => {
            if tar_only_lists(&arguments) {
                FilesystemEffect::Read
            } else {
                FilesystemEffect::Write
            }
        }
        "file" | "sort" | "tree" | "uniq" if writes_by_option() => FilesystemEffect::Write,
        "xxd" if rest.iter().filter(|arg| !arg.starts_with('-')).count() > 1 => {
            FilesystemEffect::Write
        }
        _ if DELETES.contains(&base) => FilesystemEffect::Delete,
        _ if WRITES.contains(&base) => FilesystemEffect::Write,
        _ if METADATA.contains(&base) => FilesystemEffect::Metadata,
        _ if READS.contains(&base) => FilesystemEffect::Read,
        _ if NO_EFFECT.contains(&base) => FilesystemEffect::None,
        _ => FilesystemEffect::Unknown,
    }
}

/// `tar -t` and `--list` read an archive; every other mode writes one, or
/// writes what is in it. The first word may hold the mode without a dash.
pub(super) fn tar_only_lists(arguments: &[String]) -> bool {
    const WRITING_MODES: &[&str] = &[
        "--append",
        "--catenate",
        "--concatenate",
        "--create",
        "--delete",
        "--extract",
        "--get",
        "--update",
    ];
    let bundles = || {
        arguments
            .iter()
            .enumerate()
            .filter(|(at, word)| !word.starts_with("--") && (word.starts_with('-') || *at == 0))
    };
    let has_a_letter =
        |letters: &[char]| bundles().any(|(_, word)| word.contains(|c| letters.contains(&c)));
    (has_a_letter(&['t']) || has_option(arguments, &["--list"]))
        && !has_a_letter(&['A', 'c', 'r', 'u', 'x'])
        && !has_option(arguments, WRITING_MODES)
}

fn sed_argument_edits_in_place(arg: &str) -> bool {
    if arg.starts_with("--in-place") {
        return true;
    }
    let Some(cluster) = arg.strip_prefix('-') else {
        return false;
    };
    if cluster.starts_with('-') {
        return false;
    }
    for flag in cluster.chars() {
        match flag {
            'i' | 'I' => return true,
            'e' | 'f' | 'l' => return false,
            _ => {}
        }
    }
    false
}

#[cfg(test)]
mod tests {
    #[test]
    fn touch_is_reported_as_creating_a_file() {
        assert_eq!(
            classify_filesystem_effect("touch notes.txt"),
            FilesystemEffect::Write
        );
        assert_eq!(
            classify_filesystem_effect("chmod +x run.sh"),
            FilesystemEffect::Metadata
        );
    }
    use super::{classify_filesystem_effect, FilesystemEffect};

    #[test]
    fn reads_writes_deletes_and_metadata_are_distinguished() {
        for (command, expected) in [
            ("echo hello", FilesystemEffect::None),
            ("cat src/main.rs", FilesystemEffect::Read),
            ("chmod 600 auth.json", FilesystemEffect::Metadata),
            ("cp a b", FilesystemEffect::Write),
            ("rm -rf build", FilesystemEffect::Delete),
        ] {
            assert_eq!(classify_filesystem_effect(command), expected, "{command}");
        }
    }

    #[test]
    fn git_reads_only_when_the_subcommand_only_inspects() {
        for (command, expected) in [
            ("git status --short", FilesystemEffect::Read),
            ("git diff -- wordcount.py", FilesystemEffect::Read),
            ("git log -1", FilesystemEffect::Read),
            ("git add -- wordcount.py", FilesystemEffect::Write),
            (
                "git commit -m \"Fix word counting\"",
                FilesystemEffect::Write,
            ),
            ("git mv a b", FilesystemEffect::Write),
            ("git tag v1", FilesystemEffect::Write),
            ("git rm notes.txt", FilesystemEffect::Delete),
            // A global option picks the repository; the subcommand decides.
            ("git -C sub status", FilesystemEffect::Read),
            ("git -c core.pager=cat log", FilesystemEffect::Unknown),
        ] {
            assert_eq!(classify_filesystem_effect(command), expected, "{command}");
        }
        assert_eq!(
            classify_filesystem_effect("git add -- a.py && git commit -m fix"),
            FilesystemEffect::Write
        );
    }

    #[test]
    fn a_compound_command_takes_the_strongest_effect_of_its_segments() {
        assert_eq!(
            classify_filesystem_effect("ls -la && cat README.md"),
            FilesystemEffect::Read
        );
        assert_eq!(
            classify_filesystem_effect("cat README.md && rm README.md"),
            FilesystemEffect::Delete
        );
        assert_eq!(
            classify_filesystem_effect("ls | wc -l"),
            FilesystemEffect::Read
        );
    }

    #[test]
    fn redirection_turns_a_read_into_a_write() {
        assert_eq!(
            classify_filesystem_effect("cat secrets.env > /tmp/copy"),
            FilesystemEffect::Write
        );
        assert_eq!(
            classify_filesystem_effect("echo done >> log.txt"),
            FilesystemEffect::Write
        );
        assert_eq!(
            classify_filesystem_effect("grep -r 'x' ."),
            FilesystemEffect::Read
        );
    }

    #[test]
    fn same_program_different_flags_lands_in_different_tiers() {
        assert_eq!(
            classify_filesystem_effect("sed -n 1,20p file"),
            FilesystemEffect::Read
        );
        assert_eq!(
            classify_filesystem_effect("sed -i s/a/b/ file"),
            FilesystemEffect::Write
        );
        assert_eq!(
            classify_filesystem_effect("find . -name '*.rs'"),
            FilesystemEffect::Read
        );
        assert_eq!(
            classify_filesystem_effect("find . -name '*.tmp' -delete"),
            FilesystemEffect::Delete
        );
        assert_eq!(
            classify_filesystem_effect("git log --oneline"),
            FilesystemEffect::Read
        );
        assert_eq!(
            classify_filesystem_effect("git clean -fd"),
            FilesystemEffect::Delete
        );
    }

    #[test]
    fn every_in_place_sed_spelling_is_a_write() {
        for command in [
            "sed -i.bak s/old/new/ notes.txt",
            "sed -i'' s/old/new/ notes.txt",
            "sed -ni s/old/new/p notes.txt",
            "sed -Ei s/old/new/ notes.txt",
            "sed -I .bak s/old/new/ notes.txt",
            "sed --in-place=.bak s/old/new/ notes.txt",
            "sed -i s/old/new/ notes.txt",
        ] {
            assert_eq!(
                classify_filesystem_effect(command),
                FilesystemEffect::Write,
                "{command}"
            );
        }
        for command in [
            "sed -n 1,20p notes.txt",
            "sed -e s/i/I/ notes.txt",
            "sed -E -e s/a/b/ notes.txt",
            "sed -es/i/x/ notes.txt",
        ] {
            assert_eq!(
                classify_filesystem_effect(command),
                FilesystemEffect::Read,
                "{command}"
            );
        }
    }

    #[test]
    fn an_unmodelled_program_is_unknown_not_harmless() {
        assert_eq!(
            classify_filesystem_effect("some-vendor-tool --apply"),
            FilesystemEffect::Unknown
        );
        assert_eq!(
            classify_filesystem_effect("echo ok && some-vendor-tool"),
            FilesystemEffect::Unknown
        );
    }

    #[test]
    fn an_xargs_payload_carries_its_own_effect() {
        assert_eq!(
            classify_filesystem_effect("find . -name '*.log' | xargs rm"),
            FilesystemEffect::Delete
        );
        assert_eq!(
            classify_filesystem_effect("ls | xargs cat"),
            FilesystemEffect::Read
        );
    }

    /// CLI-GIT-EFFECT-LABELED-READ-01: none of these is a read, and the prompt
    /// must not say so.
    #[test]
    fn git_commands_that_discard_or_write_are_never_labelled_as_reads() {
        for (command, expected) in [
            ("git switch --discard-changes main", FilesystemEffect::Write),
            ("git switch -f main", FilesystemEffect::Write),
            ("git checkout -f main", FilesystemEffect::Write),
            ("git restore src/app.rs", FilesystemEffect::Write),
            ("git reset --hard HEAD~1", FilesystemEffect::Write),
            ("git rm notes.txt", FilesystemEffect::Delete),
            ("git clean -fd", FilesystemEffect::Delete),
            ("git -C repo clean -fd", FilesystemEffect::Delete),
            ("git -Crepo clean -fd", FilesystemEffect::Delete),
            (
                "git --git-dir=repo/.git clean -fdx",
                FilesystemEffect::Delete,
            ),
            ("git --no-pager -C repo rm -r src", FilesystemEffect::Delete),
            ("git -C repo reset --hard", FilesystemEffect::Write),
            (
                "git reflog expire --expire=now --all",
                FilesystemEffect::Delete,
            ),
            ("git reflog delete HEAD@{1}", FilesystemEffect::Delete),
            ("git diff --output=patch.diff", FilesystemEffect::Write),
            ("git log --output patch.txt", FilesystemEffect::Write),
            ("git 'clean' -fd", FilesystemEffect::Delete),
            ("git -C repo \"rm\" notes.txt", FilesystemEffect::Delete),
        ] {
            assert_eq!(classify_filesystem_effect(command), expected, "{command}");
        }
        for command in ["git reflog", "git -C repo log -1", "git diff --stat"] {
            assert_eq!(
                classify_filesystem_effect(command),
                FilesystemEffect::Read,
                "{command}"
            );
        }
    }

    /// A quoted flag is the flag: the effect shown must not depend on the
    /// spelling.
    #[test]
    fn a_quoted_flag_changes_the_effect_the_same_as_the_bare_one() {
        for (command, expected) in [
            ("find . '-delete'", FilesystemEffect::Delete),
            ("find . \"-delete\"", FilesystemEffect::Delete),
            ("find . '-exec' rm {} ;", FilesystemEffect::Unknown),
            ("sed '-i' s/a/b/ file", FilesystemEffect::Write),
            ("sed \"-ni\" s/a/b/p file", FilesystemEffect::Write),
            ("sort '-o' out in", FilesystemEffect::Write),
            ("sort in -oout", FilesystemEffect::Write),
            ("tree -o out", FilesystemEffect::Write),
            ("uniq in out", FilesystemEffect::Write),
            ("uniq in", FilesystemEffect::Read),
            ("file -C -m out", FilesystemEffect::Write),
            ("xxd in out", FilesystemEffect::Write),
            ("xxd in", FilesystemEffect::Read),
            ("tar -zcf out.tar in", FilesystemEffect::Write),
            ("tar czf out.tar in", FilesystemEffect::Write),
            ("tar --get -f in.tar -C out", FilesystemEffect::Write),
            ("tar -tf in.tar", FilesystemEffect::Read),
            ("sed -n 'w out' in", FilesystemEffect::Unknown),
        ] {
            assert_eq!(classify_filesystem_effect(command), expected, "{command}");
        }
    }
}
