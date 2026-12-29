use crate::decision::Decision;
use crate::policy::Policy;

/// Argv prefixes refused even with user approval: a best-effort tripwire for
/// the plainest spellings of commands that destroy a machine. It cannot see
/// every spelling a shell accepts; the OS sandbox and approval are what
/// contain a command, and [`is_never_run`] adds the same commands by meaning.
pub const NEVER_RUN_FLOOR: &[&[&str]] = &[
    &["rm", "-rf", "/"],
    &["rm", "-rf", "/*"],
    &["rm", "-rf", "--no-preserve-root", "/"],
    &["mkfs.ext4", "/dev/sda"],
    &["dd", "if=/dev/zero", "of=/dev/sda"],
    &[":(){", ":|:&};:"],
];

/// A policy holding exactly [`NEVER_RUN_FLOOR`] as `Forbidden` prefix rules.
pub fn never_run_policy() -> Policy {
    let mut policy = Policy::empty();
    for prefix in NEVER_RUN_FLOOR {
        let owned: Vec<String> = prefix.iter().map(|token| (*token).to_string()).collect();
        policy
            .add_prefix_rule(&owned, Decision::Forbidden)
            .expect("never-run floor entries are non-empty");
    }
    policy
}

/// True when `argv` is one of the floor's commands by meaning rather than by
/// spelling: `rm` with a recursive flag in any cluster or order (`-r`, `-rf`,
/// `-fr`, `-r -f`, `-Rf`, `--recursive`), with or without `--` and with or
/// without force, against a [critical target](is_critical_target);
/// `find` deleting everything under one, with `-delete` or through `rm`; `dd` writing to a device
/// (`of=/dev/...`); or `mkfs.*`/`mkfs -t` on a device. The program is matched by its base name, case folded and without
/// `.exe`.
///
/// Best effort, like the floor itself: it reads the argv it is given, so a
/// target decided at run time (`rm -rf "$DIR"`) or a spelling no reader
/// resolves to this argv is not seen.
pub fn is_never_run(argv: &[String]) -> bool {
    is_never_run_in(argv, None)
}

/// [`is_never_run`] for a command that runs in `folder`, when that is known:
/// in `/`, `rm -rf usr` is `rm -rf /usr`.
pub fn is_never_run_in(argv: &[String], folder: Option<&str>) -> bool {
    let Some((program, args)) = argv.split_first() else {
        return false;
    };
    let name = base_name(program);
    if NEVER_RUN_FLOOR.iter().any(|entry| {
        entry.len() <= argv.len()
            && entry[0] == name
            && entry[1..]
                .iter()
                .zip(args)
                .all(|(floor, arg)| *floor == arg.as_str())
    }) {
        return true;
    }
    match name.as_str() {
        "rm" => rm_removes_a_critical_path(args, folder),
        "find" => read_find(args, folder).is_some_and(|find| find.critical && find.deletes),
        "dd" => args
            .iter()
            .any(|arg| arg.strip_prefix("of=").is_some_and(is_device)),
        name if is_mkfs(name) => args.iter().any(|arg| is_device(arg)),
        _ => false,
    }
}

/// The program's file name, case folded and without `.exe`: on the
/// case-insensitive filesystems the runtimes use, `/bin/RM` execs `rm`.
fn base_name(program: &str) -> String {
    let file = program.rsplit(['/', '\\']).next().unwrap_or(program);
    let lowered = file.to_ascii_lowercase();
    if let Some(stem) = lowered.strip_suffix(".exe") {
        return stem.to_string();
    }
    lowered
}

fn is_mkfs(name: &str) -> bool {
    name == "mkfs"
        || name.starts_with("mkfs.")
        || name == "mke2fs"
        || name == "newfs"
        || name.starts_with("newfs_")
}

/// GNU `rm` reads options anywhere before `--`, and accepts any unambiguous
/// prefix of a long option (`--rec`, `--force`).
/// Force is not required: the agent's commands get no terminal to answer
/// `rm`'s questions, so `rm -r ~` deletes as much as `rm -rf ~`.
fn rm_removes_a_critical_path(args: &[String], folder: Option<&str>) -> bool {
    let mut recursive = false;
    let mut operands = Vec::new();
    let mut options_ended = false;
    for arg in args {
        if options_ended {
            operands.push(arg.as_str());
            continue;
        }
        if arg == "--" {
            options_ended = true;
            continue;
        }
        if let Some(long) = arg.strip_prefix("--") {
            let name = long.split('=').next().unwrap_or(long);
            if !name.is_empty() {
                recursive |= "recursive".starts_with(name);
            }
            continue;
        }
        if let Some(letters) = arg.strip_prefix('-').filter(|letters| !letters.is_empty()) {
            recursive |= letters.contains(['r', 'R']);
            continue;
        }
        operands.push(arg.as_str());
    }
    recursive
        && operands
            .into_iter()
            .any(|operand| named_paths(operand, folder).any(|path| is_critical_target(&path)))
}

/// The options `find` takes before its start points, alone or run together.
const FIND_LEADING_OPTIONS: &str = "HLPEXDOdfsx-0123456789";

/// What a `find` that keeps nothing back does.
struct FindReading {
    /// It starts at a critical target.
    critical: bool,
    deletes: bool,
}

/// `find ~ -delete` removes what `rm -rf ~` does. Only a search that keeps
/// nothing back is read: any other test (`-name`, `-mtime`, `-empty`) picks
/// what goes, and is left to the approval prompt. `/tmp` is emptied this way
/// every day.
fn read_find(args: &[String], folder: Option<&str>) -> Option<FindReading> {
    let mut words = args
        .iter()
        .map(String::as_str)
        .skip_while(|word| {
            word.starts_with('-') && word.chars().all(|c| FIND_LEADING_OPTIONS.contains(c))
        })
        .peekable();
    let mut starts = Vec::new();
    while let Some(start) = words.next_if(|word| !word.starts_with(['-', '(', '!'])) {
        starts.push(start);
    }
    if starts.is_empty() {
        starts.push(".");
    }
    let critical = starts
        .into_iter()
        .flat_map(|start| named_paths(start, folder))
        .any(|path| is_critical_target(&path) && !is_shared_temporary_folder(&path));
    let mut deletes = false;
    while let Some(word) = words.next() {
        match word {
            "-delete" => deletes = true,
            "-depth" | "-d" | "-xdev" | "-x" | "-mount" | "-print" | "-print0" => {}
            "-mindepth" | "-maxdepth" => {
                words.next();
            }
            "-type"
                if words
                    .next()
                    .is_some_and(|kind| matches!(kind, "f" | "d" | "f,d")) => {}
            "-exec" | "-execdir" => {
                let command: Vec<&str> = words
                    .by_ref()
                    .take_while(|word| !matches!(*word, ";" | "+"))
                    .collect();
                if !removes_what_is_found(&command) {
                    return None;
                }
                deletes = true;
            }
            _ => return None,
        }
    }
    Some(FindReading { critical, deletes })
}

/// True for a `find` run in `folder` that hands on everything under a
/// critical target, so a program that removes what it is handed (`find / |
/// xargs rm -rf`) empties it.
pub fn lists_a_critical_path(argv: &[String], folder: Option<&str>) -> bool {
    argv.split_first().is_some_and(|(program, args)| {
        base_name(program) == "find" && read_find(args, folder).is_some_and(|find| find.critical)
    })
}

/// The programs whose `find -exec` hands each path on to the program after
/// them.
const FIND_EXEC_PREFIXES: &[&str] = &["sudo", "doas"];

/// `rm` handed the path `find` found. It needs no `-r`: `find` hands it every
/// file in turn.
fn removes_what_is_found(command: &[&str]) -> bool {
    let command = match command.split_first() {
        Some((first, rest)) if FIND_EXEC_PREFIXES.contains(first) => rest,
        _ => command,
    };
    command
        .split_first()
        .is_some_and(|(program, args)| base_name(program) == "rm" && args.contains(&"{}"))
}

/// The paths `operand` names for a command that runs in `folder`: one for
/// each alternative of a brace list, and a relative one joined to the folder.
fn named_paths(operand: &str, folder: Option<&str>) -> impl Iterator<Item = String> {
    let folder = folder.map(str::to_string);
    brace_alternatives(operand)
        .into_iter()
        .map(move |path| match &folder {
            Some(folder) if !path.starts_with(['/', '~', '$']) => format!("{folder}/{path}"),
            _ => path,
        })
}

const MAX_BRACE_ALTERNATIVES: usize = 64;
const MAX_BRACE_WORD: usize = 1024;

/// The words a shell makes of `word`: `/{usr,etc}` is `/usr` and `/etc`.
fn brace_alternatives(word: &str) -> Vec<String> {
    let mut whole = Vec::new();
    let mut unread = vec![word.to_string()];
    while let Some(word) = unread.pop() {
        // Looking for a list costs the square of the word's length.
        let parts = (word.len() <= MAX_BRACE_WORD)
            .then(|| first_brace_list(&word))
            .flatten();
        match parts {
            Some(parts) if whole.len() + unread.len() + parts.len() <= MAX_BRACE_ALTERNATIVES => {
                unread.extend(parts);
            }
            _ => whole.push(word),
        }
    }
    whole
}

/// `word` once for each part of its first brace list; `None` when it has
/// none. `${NAME}` and `{}` are no lists.
fn first_brace_list(word: &str) -> Option<Vec<String>> {
    word.match_indices('{')
        .filter(|(open, _)| !word[..*open].ends_with('$'))
        .find_map(|(open, _)| {
            let mut depth = 0usize;
            let mut start = open + 1;
            let mut parts = Vec::new();
            for (offset, character) in word[open + 1..].char_indices() {
                let at = open + 1 + offset;
                match character {
                    '{' => depth += 1,
                    '}' if depth > 0 => depth -= 1,
                    ',' if depth == 0 => {
                        parts.push(&word[start..at]);
                        start = at + 1;
                    }
                    '}' => {
                        if parts.is_empty() {
                            return None;
                        }
                        parts.push(&word[start..at]);
                        let (before, after) = (&word[..open], &word[at + 1..]);
                        return Some(
                            parts
                                .into_iter()
                                .map(|part| format!("{before}{part}{after}"))
                                .collect(),
                        );
                    }
                    _ => {}
                }
            }
            None
        })
}

/// The parents of home directories: `/Users` on macOS, `/home` elsewhere.
const HOME_PARENTS: &[&str] = &["users", "home"];

/// True for a path whose removal destroys a machine or an account: the root
/// (`/`, `//`, `/.`, `/..`), everything under it (`/*`), a top-level
/// directory (`/usr`, `/etc/`), a home directory and everything in it,
/// spelled through the shell (`~`, `~user`, `~/`, `~/*`, `$HOME`,
/// `${HOME}/*`) or as a literal path (`/Users/alice`, `/home/alice/*`,
/// `/root/*`, macOS's `/var/root`), and every home directory at once
/// (`/Users/*`, `/home/*`). macOS keeps `/var`, `/etc` and `/tmp` under
/// `/private`, which names the same folders.
/// Home parents are compared case folded, as macOS's filesystem compares them.
pub fn is_critical_target(operand: &str) -> bool {
    if let Some(rest) = operand.strip_prefix('/') {
        return match system_components(rest).as_slice() {
            [] | [_] | ["root", "*"] | ["var", "root"] | ["var", "root", "*"] => true,
            [parent, _] | [parent, _, "*"] => is_home_parent(parent),
            _ => false,
        };
    }
    let home_rest = if let Some(rest) = operand.strip_prefix('~') {
        Some(rest.find('/').map_or("", |slash| &rest[slash..]))
    } else {
        ["$HOME", "${HOME}"].iter().find_map(|name| {
            operand
                .strip_prefix(name)
                .filter(|rest| rest.is_empty() || rest.starts_with('/'))
        })
    };
    home_rest.is_some_and(|rest| {
        let components = normalized_components(rest);
        components.is_empty() || components == ["*"]
    })
}

/// The components of an absolute path given without its first `/`, by the
/// name every system has for it: macOS's `/private/etc` is `/etc`.
fn system_components(rest: &str) -> Vec<&str> {
    let mut components = normalized_components(rest);
    if let [private, "var" | "etc" | "tmp", ..] = components.as_slice()
        && private.eq_ignore_ascii_case("private")
    {
        components.remove(0);
    }
    components
}

fn is_shared_temporary_folder(path: &str) -> bool {
    path.strip_prefix('/')
        .is_some_and(|rest| system_components(rest) == ["tmp"])
}

fn is_home_parent(component: &str) -> bool {
    HOME_PARENTS
        .iter()
        .any(|parent| component.eq_ignore_ascii_case(parent))
}

/// Path components with `.` and empty ones dropped and `..` applied.
fn normalized_components(path: &str) -> Vec<&str> {
    let mut components = Vec::new();
    for component in path.split('/') {
        match component {
            "" | "." => {}
            ".." => {
                components.pop();
            }
            other => components.push(other),
        }
    }
    components
}

const CHARACTER_DEVICES: &[&str] = &[
    "null", "zero", "full", "random", "urandom", "stdin", "stdout", "stderr", "tty",
];
const CHARACTER_DEVICE_DIRECTORIES: &[&str] = &["fd/", "pts/", "shm/"];

/// A device under `/dev`, other than the character devices commands write to
/// every day (`/dev/null`, the standard streams, terminals, `/dev/shm`).
fn is_device(path: &str) -> bool {
    let Some(absolute) = path.strip_prefix('/') else {
        return false;
    };
    let resolved = normalized_components(absolute).join("/");
    let Some(device) = resolved.strip_prefix("dev/") else {
        return false;
    };
    !(CHARACTER_DEVICES.contains(&device)
        || CHARACTER_DEVICE_DIRECTORIES
            .iter()
            .any(|directory| device.starts_with(directory))
        || device.starts_with("tty"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn argv(command: &str) -> Vec<String> {
        command.split_whitespace().map(str::to_string).collect()
    }

    #[test]
    fn every_floor_entry_is_forbidden_in_the_floor_policy() {
        let policy = never_run_policy();
        for prefix in NEVER_RUN_FLOOR {
            let argv: Vec<String> = prefix.iter().map(|token| (*token).to_string()).collect();
            let evaluation = policy.check(&argv, &|_: &[String]| Decision::Allow);
            assert_eq!(evaluation.decision, Decision::Forbidden, "{prefix:?}");
            assert!(is_never_run(&argv), "{prefix:?}");
        }
    }

    #[test]
    fn floor_entries_are_lowercase_and_non_empty() {
        for prefix in NEVER_RUN_FLOOR {
            assert!(!prefix.is_empty());
            for token in *prefix {
                assert_eq!(*token, token.to_lowercase());
            }
        }
    }

    #[test]
    fn the_floor_commands_are_recognised_by_meaning() {
        for command in [
            "rm -rf /",
            "rm -fr /",
            "rm -fr /*",
            "rm -r -f /",
            "rm -f -r /",
            "rm -Rf /",
            "rm -rfv /",
            "rm --recursive --force /",
            "rm --rec --force /",
            "rm -r --force /",
            "rm -rf -- /",
            "rm -rf --no-preserve-root /",
            "rm / -rf",
            "rm -rf build /",
            "rm -rf //",
            "rm -rf /.",
            "rm -rf /..",
            "rm -rf /usr",
            "rm -rf /etc/",
            "rm -rf //home",
            "rm -rf ~",
            "rm -rf ~/",
            "rm -rf ~/*",
            "rm -rf ~root",
            "rm -rf $HOME",
            "rm -rf $HOME/",
            "rm -rf ${HOME}/*",
            "rm -r /",
            "rm -r ~",
            "rm -R /*",
            "rm -r $HOME",
            "rm -r /usr",
            "rm --recursive /",
            "rm --rec -- /",
            "rm -rv ~/",
            "rm -rf /Users/alice",
            "rm -rf /Users/alice/",
            "rm -rf /users/alice",
            "rm -rf /home/alice",
            "rm -rf /home/alice/*",
            "rm -rf /home/alice/./",
            "rm -rf /Users/*",
            "rm -rf /home/*",
            "rm -r /root",
            "rm -rf /root/*",
            "/bin/rm -rf /",
            "RM -rf /",
            "rm.exe -rf /",
            "dd if=/dev/zero of=/dev/sda",
            "dd of=/dev/disk2 if=image.iso bs=4m",
            "dd if=/dev/urandom of=/dev/nvme0n1",
            "/bin/dd if=x of=/dev/sdb1",
            "mkfs.ext4 /dev/sda",
            "mkfs.xfs -f /dev/sdb1",
            "mkfs -t ext4 /dev/sdb",
            "mkfs.vfat -F 32 /dev/disk3",
            "mke2fs /dev/sdc",
            "newfs_apfs /dev/disk4",
            ":(){ :|:&};:",
            "rm -rf /var/root",
            "rm -rf /private/var/root/*",
            "rm -rf /private/etc",
            "find / -delete",
            "find -L ~ -type f -delete",
            "find . / -mindepth 1 -delete",
            "find -LD tree / -delete",
            "find / -exec rm -rf {} ;",
            "find ~ -type f -exec /bin/rm {} +",
            "find {/,/x/y} -delete",
            "rm -rf {/a,/b}",
            "rm -rf /{usr,{etc,x/y}}",
            "dd if=x of=/dev/shm/../sda",
            "dd if=x of=//dev/./sda",
        ] {
            assert!(is_never_run(&argv(command)), "`{command}`");
        }
    }

    #[test]
    fn everyday_deletes_copies_and_images_are_not_floor_commands() {
        for command in [
            "rm -rf /tmp/build-cache",
            "rm -rf ./target",
            "rm -rf target",
            "rm -rf ~/proj/build",
            "rm -rf $HOME/.cache/agi",
            "rm -rf $HOME_DIR",
            "rm -rf $DIR",
            "rm -rf $DIR/",
            "rm -rf /Users/alice/proj",
            "rm -rf /Users/alice/proj/*",
            "rm -rf /home/alice/.cache/x",
            "rm -rf /home/alice/proj/build",
            "rm -rf /root/.cache",
            "rm -rf /usr/local/build",
            "rm -f /",
            "rm -f ~/.bashrc",
            "rm -i -- /x",
            "rm /",
            "rm -rf",
            "rm -- -rf /x/y",
            "rm -rf -- -x",
            "dd if=x of=/dev/null",
            "dd if=x of=/dev/stdout",
            "dd if=x of=/dev/stderr",
            "dd if=x of=/dev/tty",
            "dd if=x of=/dev/fd/3",
            "dd if=/dev/zero of=disk.img bs=1m count=10",
            "dd if=/dev/sda of=backup.img",
            "mkfs.ext4 disk.img",
            "mkfs.ext4 -F /dev/null",
            "echo rm -rf /",
            "ls /dev/sda",
            "rm -rf /var/root/build",
            "rm -rf /private/tmp/build",
            "rm -rf /private/build",
            "find /tmp -type f -delete",
            "find /private/tmp -type f -delete",
            "find / -exec grep rm {} + -delete",
            "find ~ -name x -exec rm {} +",
            "rm -rf /tmp/{a,b}",
            "rm -rf ${X:-/a,/b}",
            "rm -rf {/a",
            "find ~ -name .DS_Store -delete",
            "find ~ -type l -delete",
            "find ~/build -delete",
            "find . -delete",
            "find / -type f",
            "dd if=x of=/dev/shm/image",
            "dd if=x of=dev/sda",
        ] {
            assert!(!is_never_run(&argv(command)), "`{command}`");
        }
    }

    #[test]
    fn a_relative_target_is_judged_in_the_folder_the_command_runs_in() {
        for (folder, command, never) in [
            ("/", "rm -rf usr", true),
            ("/", "rm -rf {usr,etc}", true),
            ("/", "find usr -delete", true),
            ("/", "find -type f -delete", true),
            ("~", "rm -rf .", true),
            ("~/proj", "rm -rf ..", true),
            ("~/proj", "rm -rf build", false),
            ("/tmp", "find . -delete", false),
            ("/", "rm -rf /tmp/build", false),
            ("/", "rm -rf $DIR", false),
        ] {
            assert_eq!(
                is_never_run_in(&argv(command), Some(folder)),
                never,
                "`{command}` in {folder}"
            );
        }
    }

    #[test]
    fn a_word_of_many_brace_lists_is_read_within_a_bound() {
        let word = "{a,b}".repeat(200);
        assert!(brace_alternatives(&word).len() <= MAX_BRACE_ALTERNATIVES);
        assert!(!is_never_run(&argv(&format!("rm -rf {word}"))));
    }

    #[test]
    fn a_long_word_of_braces_is_judged_at_once() {
        let started = std::time::Instant::now();
        assert_eq!(brace_alternatives(&"{".repeat(200_000)).len(), 1);
        assert!(started.elapsed() < std::time::Duration::from_secs(1));
    }
}
