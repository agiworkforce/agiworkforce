//! What a shell's own arguments say it runs: the script given with `-c`, or
//! none when it reads a script file or stdin.
//!
//! Every surface that looks through `sh -c` reads the arguments here, so the
//! command-safety layer, the never-run floor and the launch pinning all agree on
//! which word is the script. Reading them wrong is how a script slips past a
//! check: `bash -o pipefail -c 'rm -rf /'` was once read as ending its options
//! at `pipefail`, with no script at all.
//!
//! Each grammar is closed. An option it does not know, or a spelling whose
//! meaning differs between the shells that share the grammar, makes the
//! arguments [`Unreadable`] rather than guessed at, and every caller treats
//! that as a script it cannot see. The tables were checked by running each
//! spelling with a harmless script under bash, zsh, ksh93, dash, csh and tcsh,
//! and against fish's own getopt table.

/// The option grammar a shell reads its command line with.
#[derive(Clone, Copy)]
enum Grammar {
    /// The Bourne family. `-c` is a flag, and the script is the first word
    /// after every option: `bash -c -e 'x'` runs `x`. `shopt` marks bash, the
    /// only one whose `-O` takes a value.
    Bourne { shopt: bool },
    /// `csh` and `tcsh`. `-c` takes the very next word, and the flags after
    /// it are still read: `csh -c 'a' -c 'b'` runs `b`.
    Csh,
    /// fish reads options with getopt: `-c` takes its value attached or from
    /// the next word, and may be repeated, each one run in turn.
    Fish,
}

fn grammar(program: &str) -> Option<Grammar> {
    match program {
        // `rbash` is bash in restricted mode, which still runs `rm -rf /`.
        "bash" | "rbash" => Some(Grammar::Bourne { shopt: true }),
        "sh" | "ash" | "dash" | "hush" | "ksh" | "ksh93" | "lksh" | "mksh" | "oksh" | "pdksh"
        | "posh" | "rksh" | "rzsh" | "yash" | "zsh" => Some(Grammar::Bourne { shopt: false }),
        "csh" | "tcsh" => Some(Grammar::Csh),
        "fish" => Some(Grammar::Fish),
        _ => None,
    }
}

/// Flags every Bourne shell reads without a value. Left out on purpose:
/// letters that take a value in one of them (`ksh -R file`, `ksh -T mask`),
/// that end option processing in one (`zsh -b`), or that take a value in one
/// and not another (`bash -O name`, `zsh -O`).
const BOURNE_FLAGS: &[char] = &[
    'a', 'e', 'f', 'h', 'i', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'u', 'v', 'x', 'B', 'C', 'D',
    'E', 'H', 'P',
];
/// Long options that take no value in every Bourne shell that accepts them.
const BOURNE_LONG_FLAGS: &[&str] = &[
    "--debugger",
    "--help",
    "--interactive",
    "--login",
    "--noediting",
    "--noprofile",
    "--norc",
    "--posix",
    "--restricted",
    "--verbose",
    "--version",
];
/// Long options whose value is the next word (`bash --rcfile`, `zsh --emulate`).
const BOURNE_LONG_VALUE_OPTIONS: &[&str] = &["--emulate", "--init-file", "--rcfile"];
/// Long options that print and exit instead of running anything.
const BOURNE_INFO_OPTIONS: &[&str] = &["--help", "--version"];
/// bash's long option names, which bash also reads after a single dash
/// (`-rcfile FILE` is `--rcfile FILE`). Read as a cluster of short flags,
/// `-rcfile` hides the script behind its value. Any Bourne name may be bash
/// (`/bin/sh` is bash on macOS), so these spellings are unreadable for all.
const BASH_LONG_OPTION_NAMES: &[&str] = &[
    "debug",
    "debugger",
    "dump-po-strings",
    "dump-strings",
    "help",
    "init-file",
    "login",
    "noediting",
    "noprofile",
    "norc",
    "posix",
    "pretty-print",
    "protected",
    "rcfile",
    "restricted",
    "verbose",
    "version",
    "wordexp",
];

/// `csh`/`tcsh` flags that take no value. `-b` ends option processing and `-l`
/// is accepted only alone, so both are left out.
const CSH_FLAGS: &[char] = &[
    'd', 'e', 'f', 'i', 'm', 'n', 'q', 's', 't', 'v', 'V', 'x', 'X',
];

/// fish's getopt table (`+hPilNnvc:C:p:d:f:D:o:`): flags, options with a
/// value, and the two of those whose value is a script.
const FISH_FLAGS: &[char] = &['h', 'i', 'l', 'n', 'v', 'N', 'P'];
const FISH_VALUE_OPTIONS: &[char] = &['c', 'C', 'd', 'D', 'f', 'o', 'p'];
const FISH_SCRIPT_OPTIONS: &[char] = &['c', 'C'];
const FISH_LONG_FLAGS: &[&str] = &[
    "help",
    "interactive",
    "login",
    "no-config",
    "no-execute",
    "print-debug-categories",
    "print-rusage-self",
    "private",
    "version",
];
const FISH_LONG_VALUE_OPTIONS: &[&str] = &[
    "command",
    "debug",
    "debug-output",
    "debug-stack-frames",
    "features",
    "init-command",
    "profile",
    "profile-startup",
];
const FISH_LONG_SCRIPT_OPTIONS: &[&str] = &["command", "init-command"];
/// fish options whose script runs first, after which fish still reads its
/// script file or stdin.
const FISH_INIT_OPTIONS: &[&str] = &["C", "init-command"];
const FISH_INFO_OPTIONS: &[&str] = &["h", "v", "help", "version"];

/// What a shell's arguments say it will run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShellArguments {
    /// The script given on the command line, or `None` when the shell reads a
    /// script file or stdin instead.
    pub script: Option<String>,
    /// The argument that asks for the script (`-c`, `-lc`, `--command=...`).
    pub script_option: Option<usize>,
    /// The argument holding the script, when it is a word of its own rather
    /// than attached to its option (`fish -c'ls'`).
    pub script_word: Option<usize>,
    /// How many arguments the shell read to find its options and script.
    pub read: usize,
    /// The shell goes on to read a script file or stdin after the script
    /// above: fish runs `-C`/`--init-command` first and then its input.
    pub reads_input_after: bool,
    /// An option that prints and exits (`--version`, `--help`) was read as an
    /// option, not consumed as another option's value.
    pub info_only: bool,
}

/// True for the shells read with the Bourne grammar, where no word holding a
/// `/` outside an expansion can be read as an option.
pub fn is_bourne(program: &str) -> bool {
    matches!(grammar(program), Some(Grammar::Bourne { .. }))
}

/// Arguments that cannot be read with certainty, and the one where reading
/// stopped.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Unreadable {
    pub argument: usize,
}

/// The script a shell runs, read with that shell's own option grammar.
/// `program` is the program's lowercase name without a directory or `.exe`;
/// `args` are the words after it. `None` when `program` is not a shell read
/// here.
pub fn shell_arguments(
    program: &str,
    args: &[String],
) -> Option<Result<ShellArguments, Unreadable>> {
    Some(match grammar(program)? {
        Grammar::Bourne { shopt } => bourne_arguments(args, shopt),
        Grammar::Csh => csh_arguments(args),
        Grammar::Fish => fish_arguments(args),
    })
}

/// No shell takes an option's value from a word that is itself an option:
/// ksh reads `-o -c` as `-o` with no value followed by `-c`, bash as an error.
fn option_value(args: &[String], index: usize, option: usize) -> Result<(), Unreadable> {
    match args.get(index) {
        Some(value) if !value.is_empty() && !value.starts_with(['-', '+']) => Ok(()),
        _ => Err(Unreadable { argument: option }),
    }
}

fn bourne_arguments(args: &[String], shopt: bool) -> Result<ShellArguments, Unreadable> {
    let mut script_option = None;
    let mut info_only = false;
    let mut index = 0;
    while let Some(word) = args.get(index) {
        let unreadable = Unreadable { argument: index };
        if word == "--" || word == "-" {
            index += 1;
            break;
        }
        if word.starts_with("--") {
            if BOURNE_LONG_VALUE_OPTIONS.contains(&word.as_str()) {
                // Unlike `-o`, these take the next word whatever it is:
                // `bash --rcfile -c x` reads `-c` as the file and runs `x`.
                if args.get(index + 1).is_none() {
                    return Err(unreadable);
                }
                index += 2;
            } else if BOURNE_LONG_FLAGS.contains(&word.as_str()) {
                info_only |= BOURNE_INFO_OPTIONS.contains(&word.as_str());
                index += 1;
            } else {
                return Err(unreadable);
            }
            continue;
        }
        let Some(letters) = word.strip_prefix(['-', '+']) else {
            break;
        };
        if letters.is_empty() || BASH_LONG_OPTION_NAMES.contains(&letters) {
            return Err(unreadable);
        }
        let option = index;
        index += 1;
        for (position, letter) in letters.char_indices() {
            match letter {
                // `+c` reads a script as `-c` does.
                'c' => script_option = Some(option),
                // zsh and ksh read `-opipefail` as an attached value and bash
                // as an error, so a value option must end its cluster.
                'o' | 'O' if letter == 'o' || shopt => {
                    if position + 1 != letters.len() {
                        return Err(unreadable);
                    }
                    option_value(args, index, option)?;
                    index += 1;
                }
                letter if BOURNE_FLAGS.contains(&letter) => {}
                _ => return Err(unreadable),
            }
        }
    }
    if script_option.is_none() {
        return Ok(ShellArguments {
            script: None,
            script_option,
            script_word: None,
            read: index,
            reads_input_after: false,
            info_only,
        });
    }
    let script = args.get(index).ok_or(Unreadable {
        argument: script_option.unwrap_or(index),
    })?;
    Ok(ShellArguments {
        script: Some(script.clone()),
        script_option,
        script_word: Some(index),
        read: index + 1,
        reads_input_after: false,
        info_only: false,
    })
}

fn csh_arguments(args: &[String]) -> Result<ShellArguments, Unreadable> {
    let mut found = ShellArguments {
        script: None,
        script_option: None,
        script_word: None,
        read: 0,
        reads_input_after: false,
        info_only: false,
    };
    let mut index = 0;
    while let Some(word) = args.get(index) {
        let unreadable = Unreadable { argument: index };
        let Some(letters) = word.strip_prefix('-') else {
            break;
        };
        if letters.is_empty() || letters.starts_with('-') {
            return Err(unreadable);
        }
        let option = index;
        index += 1;
        for letter in letters.chars() {
            match letter {
                'c' => {
                    if found.script.is_some() {
                        return Err(unreadable);
                    }
                    found.script = Some(args.get(index).ok_or(unreadable)?.clone());
                    found.script_option = Some(option);
                    found.script_word = Some(index);
                    index += 1;
                }
                letter if CSH_FLAGS.contains(&letter) => {}
                _ => return Err(unreadable),
            }
        }
    }
    found.read = index;
    Ok(found)
}

fn fish_arguments(args: &[String]) -> Result<ShellArguments, Unreadable> {
    let mut found = ShellArguments {
        script: None,
        script_option: None,
        script_word: None,
        read: 0,
        reads_input_after: false,
        info_only: false,
    };
    let mut scripts = 0;
    let mut index = 0;
    while let Some(word) = args.get(index) {
        let unreadable = Unreadable { argument: index };
        if word == "--" {
            index += 1;
            break;
        }
        let option = index;
        if let Some(long) = word.strip_prefix("--") {
            index += 1;
            let (name, attached) = match long.split_once('=') {
                Some((name, value)) => (name, Some(value.to_string())),
                None => (long, None),
            };
            if FISH_LONG_VALUE_OPTIONS.contains(&name) {
                let (value, holder) = match attached {
                    Some(value) => (value, None),
                    None => {
                        let value = args.get(index).ok_or(unreadable)?.clone();
                        index += 1;
                        (value, Some(index - 1))
                    }
                };
                if FISH_LONG_SCRIPT_OPTIONS.contains(&name) {
                    scripts += 1;
                    found.script = Some(value);
                    found.script_option = Some(option);
                    found.script_word = holder;
                    found.reads_input_after = FISH_INIT_OPTIONS.contains(&name);
                }
            } else if attached.is_some() || !FISH_LONG_FLAGS.contains(&name) {
                // An unknown name may be an abbreviation getopt expands.
                return Err(unreadable);
            } else {
                found.info_only |= FISH_INFO_OPTIONS.contains(&name);
            }
            continue;
        }
        let Some(letters) = word.strip_prefix('-').filter(|letters| !letters.is_empty()) else {
            break;
        };
        index += 1;
        for (position, letter) in letters.char_indices() {
            if FISH_FLAGS.contains(&letter) {
                found.info_only |= FISH_INFO_OPTIONS.contains(&letter.to_string().as_str());
                continue;
            }
            if !FISH_VALUE_OPTIONS.contains(&letter) {
                return Err(unreadable);
            }
            let attached = &letters[position + letter.len_utf8()..];
            let (value, holder) = if attached.is_empty() {
                let value = args.get(index).ok_or(unreadable)?.clone();
                index += 1;
                (value, Some(index - 1))
            } else {
                (attached.to_string(), None)
            };
            if FISH_SCRIPT_OPTIONS.contains(&letter) {
                scripts += 1;
                found.script = Some(value);
                found.script_option = Some(option);
                found.script_word = holder;
                found.reads_input_after = FISH_INIT_OPTIONS.contains(&letter.to_string().as_str());
            }
            break;
        }
    }
    // fish parses each script on its own. Read as one, a quote left open in
    // one would hide the next from a check.
    if scripts > 1 {
        return Err(Unreadable {
            argument: found.script_option.unwrap_or(index),
        });
    }
    found.read = index;
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(command: &str) -> Option<Result<ShellArguments, Unreadable>> {
        let words: Vec<String> = command.split(' ').map(str::to_string).collect();
        shell_arguments(&words[0], &words[1..])
    }

    fn script(command: &str) -> Option<String> {
        read(command)
            .expect("a shell")
            .unwrap_or_else(|_| panic!("`{command}` must be readable"))
            .script
    }

    fn unreadable(command: &str) -> bool {
        read(command).expect("a shell").is_err()
    }

    // One word per argument: `S` stands for the script.
    #[test]
    fn the_script_is_found_past_every_option_a_shell_reads() {
        for command in [
            "bash -o pipefail -c S",
            "bash +o pipefail -c S",
            "bash -O extglob -c S",
            "bash -co pipefail S",
            "bash -ec S",
            "bash -lc S",
            "bash -xec S",
            "bash +ec S",
            "bash --norc --noprofile -c S",
            "bash --login -c S",
            "bash --rcfile rc -c S",
            "zsh --emulate sh -c S",
            "bash -c -- S",
            "bash -c - S",
            "bash -c -e S",
            "bash -c -o pipefail S",
            "bash -e -c S name arg",
            "sh -c S",
            "dash -c S",
            "ksh -o pipefail -c S",
            "zsh -c S",
            "csh -c S",
            "tcsh -fc S",
            "csh -c S -x",
            "fish -c S",
            "fish -cS",
            "fish --command S",
            "fish --command=S",
            "fish -l -c S",
            "fish --init-command S",
        ] {
            assert_eq!(script(command).as_deref(), Some("S"), "{command}");
        }
    }

    #[test]
    fn a_spelling_the_shells_disagree_on_is_unreadable() {
        for command in [
            "bash -opipefail -c S",
            "bash -oe pipefail -c S",
            "zsh -O -c S x",
            "sh -O extglob -c S",
            "ksh -o -c S",
            "ksh -R file -c S",
            "ksh -T 1 -c S",
            "zsh -b -c S",
            "bash --frobnicate -c S",
            "bash --rcfile=rc -c S",
            "bash -c",
            "bash -o",
            "bash --rcfile",
            "bash + -c S",
            "csh -c x -c S",
            "csh -b -c S",
            "csh --help",
            "fish -c x -c S",
            "fish --comm S",
            "fish -Z",
            // bash reads its long options after one dash: `-rcfile rc` takes
            // `rc` as the file and runs S. `sh` may be bash, so every Bourne
            // name refuses the spelling.
            "bash -rcfile rc -c S",
            "sh -rcfile rc -c S",
            "zsh -rcfile rc -c S",
            "rbash -rcfile rc -c S",
            "bash -init-file rc -c S",
            "bash +rcfile rc -c S",
            "bash -e -rcfile rc -c S",
            "bash -help",
        ] {
            assert!(unreadable(command), "{command}");
        }
    }

    #[test]
    fn restricted_and_other_bourne_names_are_read_as_bourne_shells() {
        for command in [
            "rbash -c S",
            "rbash -O extglob -c S",
            "rksh -c S",
            "rzsh -c S",
            "lksh -c S",
            "pdksh -c S",
            "posh -c S",
            "hush -c S",
        ] {
            assert_eq!(script(command).as_deref(), Some("S"), "{command}");
        }
        assert!(is_bourne("rbash") && is_bourne("sh") && !is_bourne("fish"));
        assert!(!is_bourne("csh"));
    }

    #[test]
    fn fish_still_reads_its_input_after_an_init_command() {
        for command in [
            "fish -C S",
            "fish -CS",
            "fish --init-command S",
            "fish --init-command=S",
        ] {
            let read = read(command).unwrap().unwrap();
            assert_eq!(read.script.as_deref(), Some("S"), "{command}");
            assert!(read.reads_input_after, "{command}");
        }
        let read = self::read("fish -C S evil.fish").unwrap().unwrap();
        assert_eq!(read.read, 2);
        assert!(read.reads_input_after);
        for command in ["fish -c S", "fish --command S", "bash -c S", "csh -c S"] {
            assert!(
                !self::read(command).unwrap().unwrap().reads_input_after,
                "{command}"
            );
        }
    }

    #[test]
    fn an_info_option_counts_only_when_read_as_an_option() {
        for command in [
            "bash --version",
            "bash --help",
            "zsh --version",
            "fish -v",
            "fish --version",
        ] {
            assert!(read(command).unwrap().unwrap().info_only, "{command}");
        }
        // `--rcfile` takes the next word, whatever it is, as its file.
        for command in [
            "bash --rcfile --version",
            "bash --init-file --help",
            "bash script.sh",
        ] {
            assert!(!read(command).unwrap().unwrap().info_only, "{command}");
        }
    }

    #[test]
    fn a_shell_given_a_file_or_stdin_has_no_script() {
        for command in [
            "bash script.sh",
            "bash -e script.sh -c S",
            "bash --rcfile -c script.sh",
            "bash -o pipefail script.sh",
            "bash -- -c S",
            "bash -s",
            "bash --version",
            "csh script.csh",
            "fish script.fish -c S",
        ] {
            assert_eq!(script(command), None, "{command}");
        }
    }

    #[test]
    fn the_option_and_word_holding_the_script_are_named() {
        let read = read("bash -e -lc S x").unwrap().unwrap();
        assert_eq!(read.script_option, Some(1));
        assert_eq!(read.script_word, Some(2));
        assert_eq!(read.read, 3);
        let attached = self::read("fish -cS").unwrap().unwrap();
        assert_eq!(attached.script_word, None);
        assert_eq!(
            self::read("bash -oe x").unwrap(),
            Err(Unreadable { argument: 0 })
        );
        assert!(self::read("python3 -c S").is_none());
    }
}
