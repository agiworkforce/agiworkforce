//! Execution-policy gate (C3), wires `agiworkforce-execpolicy` into the agent
//! loop so every shell command the agent runs is evaluated against a policy
//! *before* it executes.
//!
//! The policy engine (ported from codex-rs, Apache-2.0) returns one of three
//! decisions per command: `Allow` (run), `Prompt` (ask the user), or
//! `Forbidden` (never run, even with confirmation). This module:
//!   1. builds the default policy, a small set of catastrophic, irrecoverable
//!      command prefixes that are `Forbidden` outright; and
//!   2. bridges the CLI's existing `classify_command` heuristics in as the
//!      fallback decision when no explicit rule matches, so current behavior is
//!      preserved while the policy layer can override toward stricter blocking.
//!
//! The bash tool calls [`evaluate`] and hard-blocks any `Forbidden` command.

use agiworkforce_execpolicy::{
    blocking_append_allow_prefix_rule, is_never_run, is_never_run_in, never_run_policy, Decision,
    Policy, PolicyParser,
};
use agiworkforce_sandbox_policy::shell_line::{plain_commands, Connector, PlainCommand};
use anyhow::{Context, Result};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

use crate::safety::command_shape::{walk_command_units, CommandUnit};
use crate::safety::dangerous_commands::{argument_effects, arguments_have_effect};
use crate::safety::program::LIFTED_SUBSTITUTION;
use crate::safety::{classify_command, CommandSafety};

/// Build the default execution policy. Cheap to construct; the bash tool builds
/// one per invocation, which keeps the gate stateless and the rule set easy to
/// reason about.
pub fn default_policy() -> Policy {
    never_run_policy()
}

/// Load the canonical user execution-policy rules and overlay them on the
/// built-in catastrophic-command floor.
pub fn load_policy() -> Result<Policy> {
    #[cfg(test)]
    if let Some(rules_dir) = crate::native_process_test_fixture::rules_dir() {
        return load_policy_from_dir(&rules_dir);
    }
    let Ok(config_dir) = crate::config::CliConfig::config_dir() else {
        return Ok(default_policy());
    };
    load_policy_from_dir(&config_dir.join("rules"))
}

fn load_policy_from_dir(rules_dir: &Path) -> Result<Policy> {
    if !rules_dir.exists() {
        return Ok(default_policy());
    }

    let mut paths = std::fs::read_dir(rules_dir)
        .with_context(|| {
            format!(
                "failed to read exec policy directory {}",
                rules_dir.display()
            )
        })?
        .map(|entry| entry.map(|entry| entry.path()))
        .collect::<std::io::Result<Vec<_>>>()
        .with_context(|| {
            format!(
                "failed to enumerate exec policy directory {}",
                rules_dir.display()
            )
        })?
        .into_iter()
        .filter(|path| {
            path.extension()
                .is_some_and(|extension| extension == "rules")
        })
        .collect::<Vec<_>>();
    paths.sort();

    let mut parser = PolicyParser::new();
    let mut legacy_overlay = Policy::empty();
    for path in paths {
        #[cfg(test)]
        crate::native_process_test_fixture::check_read(
            crate::native_process_test_fixture::Input::ExecRules,
            &path,
        );
        let contents = std::fs::read_to_string(&path);
        #[cfg(test)]
        crate::native_process_test_fixture::record_read(
            crate::native_process_test_fixture::Input::ExecRules,
            &path,
            contents.is_ok(),
        );
        let contents =
            contents.with_context(|| format!("failed to read exec policy {}", path.display()))?;
        let parsed = if uses_legacy_line_format(&contents) {
            parse_legacy_rules(&mut legacy_overlay, &path, &contents)
        } else {
            parser
                .parse(&path.display().to_string(), &contents)
                .map_err(anyhow::Error::new)
                .with_context(|| format!("failed to parse exec policy {}", path.display()))
        };
        #[cfg(test)]
        crate::native_process_test_fixture::record_validation(
            crate::native_process_test_fixture::Input::ExecRules,
            &path,
            parsed.is_ok(),
        );
        parsed?;
    }

    Ok(default_policy()
        .merge_overlay(&legacy_overlay)
        .merge_overlay(&parser.build()))
}

fn uses_legacy_line_format(contents: &str) -> bool {
    contents.lines().any(|line| {
        let line = line.trim();
        !line.is_empty()
            && !line.starts_with('#')
            && (line.starts_with("allow ") || line.starts_with("deny "))
    })
}

fn parse_legacy_rules(policy: &mut Policy, path: &Path, contents: &str) -> Result<()> {
    for (index, line) in contents.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.splitn(3, ' ');
        let effect = parts.next().unwrap_or_default();
        let matcher = parts.next().unwrap_or_default();
        let value = parts.next().unwrap_or_default().trim();
        let decision = match effect {
            "allow" => Decision::Allow,
            "deny" => Decision::Forbidden,
            _ => anyhow::bail!(
                "{}:{} has invalid legacy exec-policy effect `{effect}`",
                path.display(),
                index + 1
            ),
        };
        let prefixes = match matcher {
            "prefix" => vec![shlex::split(value).ok_or_else(|| {
                anyhow::anyhow!(
                    "{}:{} has an invalid shell prefix",
                    path.display(),
                    index + 1
                )
            })?],
            "program" | "heuristic" if effect == "allow" && !value.is_empty() => {
                vec![vec![value.to_string()]]
            }
            "program" | "heuristic" => anyhow::bail!(
                "{}:{} uses a legacy deny-by-program rule whose path semantics cannot be represented safely; replace it with canonical forbidden prefix_rule entries",
                path.display(),
                index + 1
            ),
            "regex" => translate_legacy_regex(value).with_context(|| {
                format!(
                    "{}:{} uses a legacy regex that cannot be represented as canonical prefix rules",
                    path.display(),
                    index + 1
                )
            })?,
            _ => anyhow::bail!(
                "{}:{} has invalid legacy exec-policy matcher `{matcher}`",
                path.display(),
                index + 1
            ),
        };
        for prefix in prefixes {
            policy
                .add_prefix_rule(&prefix, decision)
                .map_err(anyhow::Error::new)
                .with_context(|| {
                    format!(
                        "failed to translate legacy exec policy {}:{}",
                        path.display(),
                        index + 1
                    )
                })?;
        }
    }
    Ok(())
}

fn translate_legacy_regex(value: &str) -> Result<Vec<Vec<String>>> {
    let anchored = value
        .strip_prefix('^')
        .ok_or_else(|| anyhow::anyhow!("regex is not start-anchored"))?;
    let expression = anchored.strip_suffix('$').unwrap_or(anchored);

    let (program, alternatives) = if let Some((program, group)) = expression.split_once(" (") {
        let alternatives = group
            .strip_suffix(')')
            .ok_or_else(|| anyhow::anyhow!("alternation group is not closed"))?;
        (program, Some(alternatives))
    } else {
        (expression, None)
    };

    if !is_literal_policy_token(program) {
        anyhow::bail!("program contains regex metacharacters");
    }

    let alternatives = alternatives.unwrap_or("");
    if alternatives.is_empty() {
        return Ok(vec![vec![program.to_string()]]);
    }

    alternatives
        .split('|')
        .map(|alternative| {
            if !is_literal_policy_token(alternative) {
                anyhow::bail!("alternative contains regex metacharacters");
            }
            Ok(vec![program.to_string(), alternative.to_string()])
        })
        .collect()
}

fn is_literal_policy_token(value: &str) -> bool {
    !value.is_empty()
        && value
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
}

fn user_approved_policy_path() -> Result<PathBuf> {
    Ok(crate::config::CliConfig::config_dir()
        .context("cannot persist exec policy")?
        .join("rules")
        .join("user-approved.rules"))
}

pub(crate) fn can_persist_allow_command(command: &str) -> bool {
    single_command_argv(command).is_ok()
}

pub(crate) struct UserApprovedRule {
    pub line: String,
    pub prefix: Vec<String>,
    pub allow: bool,
}

pub(crate) fn user_approved_rules() -> Result<Vec<UserApprovedRule>> {
    let path = user_approved_policy_path()?;
    let contents = match std::fs::read_to_string(&path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => {
            return Err(error).with_context(|| format!("reading {}", path.display()));
        }
    };
    Ok(contents
        .lines()
        .filter_map(parse_user_approved_rule)
        .collect())
}

fn parse_user_approved_rule(line: &str) -> Option<UserApprovedRule> {
    static RULE: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    let rule = RULE.get_or_init(|| {
        regex::Regex::new(r#"^prefix_rule\(pattern=(\[.*\]), decision="(allow|forbidden)"\)$"#)
            .expect("user-approved rule pattern")
    });
    let captures = rule.captures(line.trim())?;
    let prefix: Vec<String> = serde_json::from_str(&captures[1]).ok()?;
    (!prefix.is_empty()).then(|| UserApprovedRule {
        line: line.to_string(),
        prefix,
        allow: &captures[2] == "allow",
    })
}

pub(crate) fn remove_user_approved_rule(line: &str) -> Result<bool> {
    use std::io::{Read, Seek, Write};

    let path = user_approved_policy_path()?;
    let mut file = match std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(&path)
    {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error).with_context(|| format!("opening {}", path.display())),
    };
    file.lock()
        .with_context(|| format!("locking {}", path.display()))?;
    let mut contents = String::new();
    file.read_to_string(&mut contents)
        .with_context(|| format!("reading {}", path.display()))?;
    let kept: Vec<&str> = contents.lines().filter(|kept| *kept != line).collect();
    if kept.len() == contents.lines().count() {
        return Ok(false);
    }
    let mut rewritten = kept.join("\n");
    if !rewritten.is_empty() {
        rewritten.push('\n');
    }
    file.set_len(0)
        .and_then(|()| file.rewind())
        .and_then(|()| file.write_all(rewritten.as_bytes()))
        .with_context(|| format!("rewriting {}", path.display()))?;
    Ok(true)
}

pub async fn persist_allow_command(command: &str) -> Result<()> {
    let path = user_approved_policy_path()?;
    persist_allow_command_to(path, command).await
}

async fn persist_allow_command_to(path: PathBuf, command: &str) -> Result<()> {
    let argv = single_command_argv(command)?;
    let prefix = proposed_allow_prefix(command).ok_or_else(|| {
        anyhow::anyhow!(
            "{} runs whatever its arguments say, so it can only be approved once or for this session",
            argv[0]
        )
    })?;
    append_allow_prefix(path, prefix).await
}

/// Persist an Always Allow rule for `prefix`, the leading words of `command`
/// a client chose as the shape to allow, such as `npm test` for
/// `npm test -- --watch`. The prefix must be exactly how the command begins,
/// so approving one command can never allow a different one.
pub async fn persist_allow_prefix(command: &str, prefix: &[String]) -> Result<()> {
    let path = user_approved_policy_path()?;
    persist_allow_prefix_to(path, command, prefix).await
}

async fn persist_allow_prefix_to(path: PathBuf, command: &str, prefix: &[String]) -> Result<()> {
    let argv = single_command_argv(command)?;
    if runs_arbitrary_code(&argv) {
        anyhow::bail!(
            "{} runs whatever its arguments say, so it can only be approved once",
            argv[0]
        );
    }
    if prefix.is_empty() || !argv.starts_with(prefix) {
        anyhow::bail!(
            "the Always Allow prefix must be the words this command starts with: {}",
            argv.join(" ")
        );
    }
    append_allow_prefix(path, prefix.to_vec()).await
}

/// The Always Allow rule the host offers for `command`: its whole argv, the
/// shape Codex proposes as an execpolicy amendment. `None` when the command
/// can only be approved once, because it is not one plain invocation or its
/// program runs code its arguments name.
pub fn proposed_allow_prefix(command: &str) -> Option<Vec<String>> {
    let argv = single_command_argv(command).ok()?;
    (!runs_arbitrary_code(&argv)).then_some(argv)
}

/// Shells, interpreters and wrappers: a rule for any prefix of their argv
/// short of the whole command would allow every program they can be told to
/// run.
const ARBITRARY_CODE_PROGRAMS: &[&str] = &[
    "sh",
    "bash",
    "zsh",
    "fish",
    "dash",
    "ksh",
    "csh",
    "tcsh",
    "ash",
    "busybox",
    "pwsh",
    "powershell",
    "cmd",
    "python",
    "python2",
    "python3",
    "pypy",
    "pypy3",
    "node",
    "nodejs",
    "deno",
    "bun",
    "bunx",
    "ruby",
    "irb",
    "perl",
    "php",
    "lua",
    "osascript",
    "npx",
    "pnpx",
    "uvx",
    "env",
    "sudo",
    "doas",
    "su",
    "xargs",
    "time",
    "nice",
    "nohup",
    "timeout",
    "exec",
    "command",
    "eval",
    "setsid",
    "stdbuf",
    "chroot",
    "watch",
];

/// Package managers whose named subcommand fetches and runs a package,
/// wherever their leading options put it.
const ARBITRARY_CODE_SUBCOMMANDS: &[(&str, &str)] = &[
    ("pnpm", "dlx"),
    ("pnpm", "exec"),
    ("npm", "exec"),
    ("npm", "x"),
    ("npm", "explore"),
    ("yarn", "dlx"),
    ("yarn", "exec"),
    ("uv", "run"),
];

fn program_name(first: &str) -> &str {
    let program = first.rsplit(['/', '\\']).next().unwrap_or(first);
    program.strip_suffix(".exe").unwrap_or(program)
}

/// A word the shell expands when the line runs may match a file named like an
/// option, which a program in the effects table then obeys. A glob anchored
/// on a literal name only matches names that start with it, and `~` is no
/// glob, so `git diff HEAD~1` stays covered. `uniq` writes its second
/// operand, so any glob may add one. The Safe classifier applies the same
/// test.
fn expands_into_options(command: &PlainCommand) -> bool {
    let base = program_name(command.program());
    argument_effects(base).is_some()
        && command
            .argv
            .iter()
            .zip(&command.words_expand)
            .skip(1)
            .any(|(word, expands)| {
                *expands
                    && word.contains(['*', '?', '['])
                    && (base == "uniq" || word.starts_with(['*', '?', '[', '-']))
            })
}

/// An allow rule names words, so it stands only for a command whose words are
/// what runs. [`plain_commands`] has already refused every redirection that
/// opens a file and every expansion that can run a command; this refuses an
/// argument that runs code and a word the shell may turn into one.
pub(crate) fn a_rule_may_cover(command: &PlainCommand) -> bool {
    !carries_code_running_argument(&command.argv) && !expands_into_options(command)
}

/// `argv` names a program that runs code its later arguments choose: a
/// package manager's runner subcommand, wherever leading options put it, or
/// an argument the effects table lists for its program.
fn carries_code_running_argument(argv: &[String]) -> bool {
    let Some((first, args)) = argv.split_first() else {
        return false;
    };
    let program = program_name(first);
    let runner = args
        .iter()
        .take_while(|arg| *arg != "--")
        .filter(|arg| !arg.starts_with('-'))
        .any(|arg| {
            ARBITRARY_CODE_SUBCOMMANDS
                .iter()
                .any(|(manager, runs)| program == *manager && arg == runs)
        });
    runner || arguments_have_effect(program, args)
}

fn runs_arbitrary_code(argv: &[String]) -> bool {
    let Some(first) = argv.first() else {
        return true;
    };
    if first.contains('=') {
        return true;
    }
    let program = program_name(first);
    let unversioned = program.trim_end_matches(|c: char| c.is_ascii_digit() || c == '.');
    ARBITRARY_CODE_PROGRAMS.contains(&program)
        || ARBITRARY_CODE_PROGRAMS.contains(&unversioned)
        || carries_code_running_argument(argv)
}

/// The argv of a command that is one program invocation, refusing anything
/// with shell operators, since a rule for its first part would not cover the
/// rest. Leading variable assignments stay in it, so a command that sets one
/// is never persisted as a rule for the program alone.
fn single_command_argv(command: &str) -> Result<Vec<String>> {
    let segments = shell_segments(command)
        .ok_or_else(|| anyhow::anyhow!("cannot persist an unparseable shell command"))?;
    let [segment] = segments.as_slice() else {
        anyhow::bail!(
            "cannot persist an Always Allow rule for a command with shell operators; approve each command separately"
        );
    };
    let tokens = shlex::split(segment)
        .filter(|tokens| !tokens.is_empty())
        .ok_or_else(|| anyhow::anyhow!("cannot persist an empty or invalid shell command"))?;
    if runs_arbitrary_code(&tokens) {
        return Ok(tokens);
    }
    let plain = plain_commands(command)
        .filter(|commands| commands.len() == 1)
        .and_then(|mut commands| commands.pop())
        .filter(|only| only.then == Connector::Sequence && !expands_into_options(only));
    match plain {
        Some(only) => Ok(only.argv),
        None => anyhow::bail!(
            "{} writes to a file or leaves words for the shell to expand, so it can only be approved once",
            tokens[0]
        ),
    }
}

async fn append_allow_prefix(path: PathBuf, prefix: Vec<String>) -> Result<()> {
    let display_path = path.display().to_string();
    tokio::task::spawn_blocking(move || blocking_append_allow_prefix_rule(&path, &prefix))
        .await
        .context("exec-policy persistence task failed")?
        .map_err(anyhow::Error::new)
        .with_context(|| format!("failed to persist exec-policy rule to {display_path}"))
}

/// Map the CLI's coarse command heuristics into an execpolicy [`Decision`]. Used
/// as the fallback when no explicit policy rule matches the command.
fn heuristic_decision(command: &str) -> Decision {
    match classify_command(command) {
        CommandSafety::Safe => Decision::Allow,
        // Unknown and Dangerous both surface to the user today; the existing
        // confirmation flow handles the warning copy. The policy only escalates
        // to Forbidden via explicit rules.
        CommandSafety::Unknown | CommandSafety::Dangerous => Decision::Prompt,
    }
}

/// A shell command string is never a single argv: `git status && rm -rf /` is
/// two commands, and a prefix rule matching only the first must not authorize
/// the rest. Every segment is evaluated independently.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CommandEvaluation {
    pub decision: Decision,
    pub matched_rule: bool,
    pub every_segment_matched_rule: bool,
    pub explicit_prompt_rule: bool,
    /// The line could not be read with certainty: it cannot be split, a
    /// shell's or wrapper's script cannot be told, the walk ran out of budget,
    /// or a command one run-time operand from the floor (`xargs rm -rf`). The
    /// floor still refused whatever it recognised. Callers force a prompt for
    /// it only when the command runs without the OS sandbox, which is what
    /// contains a sandboxed command nobody could read.
    pub unreadable: bool,
}

const SEGMENT_BREAKS: &[char] = &[';', '&', '|', '\n', '\r'];

/// `follows_redirection` is true only right after an unquoted, unescaped `<`
/// or `>`, so `2>&1` stays whole while `\>&` and `'>'&` background.
fn is_redirection_ampersand(follows_redirection: bool, next: Option<char>) -> bool {
    follows_redirection || matches!(next, Some('>'))
}

fn push_segment(segments: &mut Vec<String>, current: &mut String) {
    let segment = current.trim().to_string();
    current.clear();
    if !segment.is_empty() {
        segments.push(segment);
    }
}

/// Follows `#` comments through a command line read one character at a time.
/// Inside a comment quote marks and backslashes are literal, so an apostrophe
/// there opens nothing and the line break that ends the comment still breaks.
/// Operators and substitutions are still read in comment text, which only
/// ever shows more commands than the shell runs.
#[derive(Default)]
struct CommentTracker {
    comment: bool,
    mid_word: bool,
    mid_word_before_last: bool,
}

impl CommentTracker {
    /// `unquoted` says whether `character` sits outside quotes; an escaped
    /// character is never passed here. Returns whether it is comment text.
    fn read(&mut self, character: char, unquoted: bool) -> bool {
        self.mid_word_before_last = std::mem::replace(&mut self.mid_word, true);
        let word_start = !self.mid_word_before_last;
        if self.comment {
            if !crate::safety::ends_a_comment(character) {
                return true;
            }
            self.comment = false;
        }
        if unquoted {
            self.comment = character == '#' && word_start;
            self.mid_word = !crate::safety::a_word_may_start_after(character);
        }
        false
    }

    /// The backslash just read and the newline after it are deleted before
    /// the line is read, so a `#` after them starts a comment wherever it
    /// would have without them.
    fn delete_line_continuation(&mut self) {
        self.mid_word = self.mid_word_before_last;
    }
}

fn read_until(chars: &[char], start: usize, terminator: char) -> Option<(String, usize)> {
    let mut index = start;
    let mut inner = String::new();
    while index < chars.len() {
        let character = chars[index];
        if character == '\\' && index + 1 < chars.len() {
            inner.push(character);
            inner.push(chars[index + 1]);
            index += 2;
            continue;
        }
        if character == terminator {
            return Some((inner, index + 1));
        }
        inner.push(character);
        index += 1;
    }
    None
}

fn read_balanced_parens(chars: &[char], start: usize) -> Option<(String, usize)> {
    let mut index = start;
    let mut depth = 1usize;
    let mut inner = String::new();
    let mut quote: Option<char> = None;
    let mut comment = CommentTracker::default();
    while index < chars.len() {
        let character = chars[index];
        let in_comment = comment.read(character, quote.is_none());
        if !in_comment && character == '\\' && quote != Some('\'') && index + 1 < chars.len() {
            if quote.is_none() && chars[index + 1] == '\n' {
                comment.delete_line_continuation();
            }
            inner.push(character);
            inner.push(chars[index + 1]);
            index += 2;
            continue;
        }
        match character {
            '\'' | '"' if !in_comment => match quote {
                Some(open) if open == character => quote = None,
                Some(_) => {}
                None => quote = Some(character),
            },
            '(' if quote.is_none() => depth += 1,
            ')' if quote.is_none() => {
                depth -= 1;
                if depth == 0 {
                    return Some((inner, index + 1));
                }
            }
            _ => {}
        }
        inner.push(character);
        index += 1;
    }
    None
}

/// Split a shell command string into the individual commands it runs, including
/// the ones hidden inside `$(...)` and backtick substitutions. Returns `None`
/// when the string cannot be understood, so callers can fail closed.
fn shell_segments(command: &str) -> Option<Vec<String>> {
    split_shell_segments(command, false)
}

/// [`shell_segments`], leaving [`LIFTED_SUBSTITUTION`] where a substitution
/// was lifted out, so reading a wrapper's words still sees that the shell
/// puts run-time text there: `timeout $(echo 5) rm` is not `timeout rm`.
/// [`parse_segment_argv`] drops the mark again.
fn marked_shell_segments(command: &str) -> Option<Vec<String>> {
    split_shell_segments(command, true)
}

fn split_shell_segments(command: &str, mark: bool) -> Option<Vec<String>> {
    let chars: Vec<char> = command.chars().collect();
    let mut segments = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut comment = CommentTracker::default();
    let mut index = 0;
    let mut after_redirection = false;

    while index < chars.len() {
        let character = chars[index];
        let follows_redirection = std::mem::take(&mut after_redirection);
        let in_comment = comment.read(character, quote.is_none());

        if !in_comment && character == '\\' && quote != Some('\'') {
            let next = chars.get(index + 1)?;
            if quote.is_none() && *next == '\n' {
                comment.delete_line_continuation();
            }
            current.push(character);
            current.push(*next);
            index += 2;
            continue;
        }

        if quote != Some('\'') && character == '`' {
            let (inner, next) = read_until(&chars, index + 1, '`')?;
            segments.extend(split_shell_segments(&inner, mark)?);
            if mark {
                current.push(LIFTED_SUBSTITUTION);
            }
            index = next;
            continue;
        }

        if quote != Some('\'') && character == '$' && chars.get(index + 1) == Some(&'(') {
            if chars.get(index + 2) == Some(&'(') {
                return None;
            }
            let (inner, next) = read_balanced_parens(&chars, index + 2)?;
            segments.extend(split_shell_segments(&inner, mark)?);
            if mark {
                current.push(LIFTED_SUBSTITUTION);
            }
            index = next;
            continue;
        }

        if !in_comment && matches!(character, '\'' | '"') {
            match quote {
                Some(open) if open == character => quote = None,
                Some(_) => {}
                None => quote = Some(character),
            }
            current.push(character);
            index += 1;
            continue;
        }

        if quote.is_none()
            && SEGMENT_BREAKS.contains(&character)
            && !(character == '&'
                && is_redirection_ampersand(follows_redirection, chars.get(index + 1).copied()))
        {
            push_segment(&mut segments, &mut current);
            index += 1;
            continue;
        }

        after_redirection = quote.is_none() && matches!(character, '<' | '>');
        current.push(character);
        index += 1;
    }

    if quote.is_some() {
        return None;
    }
    push_segment(&mut segments, &mut current);
    Some(segments)
}

struct SegmentArgv {
    argv: Vec<String>,
    drained_leading_assignments: bool,
}

/// Split one shell segment into the argv the policy matches. Leading
/// `NAME=value` tokens are removed from that argv, and reported separately:
/// the shell still runs the original string, so a prefix that names only the
/// program must not waive confirmation for the assignment.
fn parse_segment_argv(segment: &str) -> Option<SegmentArgv> {
    let unmarked: String = segment
        .chars()
        .filter(|character| *character != LIFTED_SUBSTITUTION)
        .collect();
    let mut tokens = shlex::split(&unmarked)?;
    let assignments = tokens
        .iter()
        .take_while(|token| crate::safety::argv::is_env_assignment(token))
        .count();
    tokens.drain(..assignments);
    (!tokens.is_empty()).then_some(SegmentArgv {
        argv: tokens,
        drained_leading_assignments: assignments > 0,
    })
}

fn segment_argv(segment: &str) -> Option<Vec<String>> {
    parse_segment_argv(segment).map(|parsed| parsed.argv)
}

/// How deep a wrapper chain (`sh -c 'sh -c ...'`) is followed.
const MAX_WRAPPER_DEPTH: usize = 8;

/// How many distinct command lines a line's shells and wrappers may offer up
/// for conviction. A line that offers more is not checked further and is
/// treated as unreadable, so it asks when unsandboxed.
const MAX_SUSPECTS: usize = 4096;

/// Command lines a shell or wrapper could be running although no reading of
/// its grammar says so. Checked only for a forbidden match.
#[derive(Default)]
struct Suspects {
    seen: HashSet<String>,
    lines: Vec<String>,
    overflowed: bool,
}

impl Suspects {
    fn gather(&mut self, segment: &str, depth: usize) {
        if depth >= MAX_WRAPPER_DEPTH || self.overflowed {
            return;
        }
        let Some(candidates) = crate::safety::program::conviction_candidates(segment) else {
            self.overflowed = true;
            return;
        };
        for candidate in candidates {
            if self.seen.len() >= MAX_SUSPECTS {
                self.overflowed = true;
                return;
            }
            if !self.seen.insert(candidate.clone()) {
                continue;
            }
            let Some(inner) = marked_shell_segments(&candidate) else {
                continue;
            };
            let (commands, _) = with_wrapped_commands(&inner, depth + 1, self);
            self.lines.extend(commands);
        }
    }
}

/// `sh -c "rm -rf /"` is one argv to the policy and a different command to the
/// machine. Every command line a wrapper carries is checked alongside it, and
/// every command line it might carry is gathered into `suspects`.
fn with_wrapped_commands(
    segments: &[String],
    depth: usize,
    suspects: &mut Suspects,
) -> (Vec<String>, bool) {
    let mut expanded = Vec::with_capacity(segments.len());
    let mut complete = true;
    for segment in segments {
        expanded.push(segment.clone());
        suspects.gather(segment, depth);
        let payload = match crate::safety::program::wrapped_payload_checked(segment) {
            Ok(Some(payload)) => payload,
            Ok(None) => continue,
            Err(()) => {
                complete = false;
                continue;
            }
        };
        if depth >= MAX_WRAPPER_DEPTH {
            complete = false;
            continue;
        }
        match marked_shell_segments(&payload) {
            Some(inner) => {
                let (commands, parsed) = with_wrapped_commands(&inner, depth + 1, suspects);
                expanded.extend(commands);
                complete &= parsed;
            }
            None => {
                expanded.push(payload);
                complete = false;
            }
        }
    }
    (expanded, complete && !suspects.overflowed)
}

/// What the command-shape walk finds a line running, read against the
/// policy's forbidden rules. The policy's own argv keeps the spelling the line
/// chose; the walk strips what the shell consumes before the program
/// (grouping, keywords, assignments, redirections, comments), names the
/// program by its base name and follows `eval`, `xargs` and `find -exec`, so
/// `/bin/rm`, `(rm`, `then rm` and `xargs rm` reach the floor as `rm`. It only
/// ever convicts: a base name never earns a command an allow rule.
#[derive(Default)]
struct FloorReading {
    forbidden: bool,
    unreadable: bool,
}

impl FloorReading {
    /// The whole line. When the walk's limits cut it short, each segment is
    /// walked again on its own, so plain padding does not push a command past
    /// them (a segment the splitter rejects is only marked unreadable);
    /// a segment still cut short is one nobody can vouch for.
    fn of_line(policy: &Policy, command: &str) -> Self {
        let mut reading = Self::default();
        let (units, complete) = walk_command_units(command);
        reading.read_units(policy, &units, true);
        if !complete {
            match shell_segments(command) {
                Some(segments) => {
                    for segment in segments {
                        let (units, complete) = walk_command_units(&segment);
                        reading.read_units(policy, &units, true);
                        reading.unreadable |= !complete;
                    }
                }
                None => reading.unreadable = true,
            }
        }
        // The walk ends a command at `&`, as sh does. bash and zsh read `&>`
        // as a redirection, and the words after its file still belong to the
        // command: `rm -rf &>/dev/null /`.
        if command.contains("&>") {
            let (units, _) = walk_command_units(&command.replace("&>>", ">").replace("&>", ">"));
            reading.read_units(policy, &units, false);
        }
        reading
    }

    /// A command line a shell or wrapper runs, or might run, read to convict
    /// only.
    fn convict(&mut self, policy: &Policy, line: &str) {
        let unmarked: String = line
            .chars()
            .filter(|character| *character != LIFTED_SUBSTITUTION)
            .collect();
        let (units, _) = walk_command_units(&unmarked);
        self.read_units(policy, &units, false);
    }

    fn read_units(&mut self, policy: &Policy, units: &[CommandUnit], vouching: bool) {
        for unit in units {
            for argv in unit.argvs() {
                self.forbidden |= is_forbidden(policy, argv)
                    || is_never_run_in(argv, unit.folder())
                    || (unit.is_fed_a_critical_path() && argv[0] == "rm");
                self.unreadable |= vouching
                    && !unit.is_speculative()
                    && unit.takes_operands_at_run_time()
                    && may_become_a_floor_command(argv);
            }
        }
    }
}

/// A forbidden rule (the floor's literal prefixes or a user deny rule) or a
/// floor command recognised by meaning ([`is_never_run`]).
fn is_forbidden(policy: &Policy, argv: &[String]) -> bool {
    let evaluation = policy.check(argv, &|_: &[String]| Decision::Prompt);
    (evaluation.is_match() && evaluation.decision == Decision::Forbidden) || is_never_run(argv)
}

/// Operands `find` may put in place of `{}` from a start point at the root,
/// and `xargs` may append from its input.
const RUN_TIME_PATHS: &[&str] = &["/", "/dev/sda"];
const RUN_TIME_APPENDED: &[&str] = &["/", "/dev/sda", "of=/dev/sda"];

/// True when the operands `xargs` appends, or `find` puts in place of `{}`,
/// can turn `argv` into a never-run floor command by meaning: `echo / | xargs
/// rm -rf` runs `rm -rf /`, and `find / -empty -exec rm -rf {} \;` may.
/// `find` hands `{}` a path, never an option, so `find "$DIR" -exec rm {} +`
/// cannot become `rm -rf /`.
fn may_become_a_floor_command(argv: &[String]) -> bool {
    if argv.iter().any(|word| word.contains("{}")) {
        return RUN_TIME_PATHS.iter().any(|path| {
            let filled: Vec<String> = argv.iter().map(|word| word.replace("{}", path)).collect();
            is_never_run(&filled)
        });
    }
    RUN_TIME_APPENDED.iter().any(|operand| {
        let mut appended = argv.to_vec();
        appended.push((*operand).to_string());
        is_never_run(&appended)
    })
}

fn forbidden_evaluation() -> CommandEvaluation {
    CommandEvaluation {
        decision: Decision::Forbidden,
        matched_rule: true,
        every_segment_matched_rule: false,
        explicit_prompt_rule: false,
        unreadable: false,
    }
}

/// A command that already holds [`LIFTED_SUBSTITUTION`] would have it
/// stripped before matching, so the argv checked would differ from what runs.
fn holds_the_lift_mark(command: &str) -> bool {
    command.contains(LIFTED_SUBSTITUTION)
}

pub(crate) fn command_argvs(command: &str) -> Option<Vec<Vec<String>>> {
    if holds_the_lift_mark(command) {
        return None;
    }
    let segments = marked_shell_segments(command)?;
    let (segments, complete) = with_wrapped_commands(&segments, 0, &mut Suspects::default());
    if !complete {
        return None;
    }
    segments
        .iter()
        .map(|segment| segment_argv(segment))
        .collect()
}

/// Evaluate a shell command string against the policy and return the aggregate
/// [`Decision`] across every command it would run.
pub fn evaluate(policy: &Policy, command: &str) -> Decision {
    evaluate_command(policy, command).decision
}

pub fn evaluate_command(policy: &Policy, command: &str) -> CommandEvaluation {
    let mut floor = FloorReading::of_line(policy, command);
    if floor.forbidden {
        return forbidden_evaluation();
    }
    let segments = (!holds_the_lift_mark(command))
        .then(|| marked_shell_segments(command))
        .flatten();
    let Some(segments) = segments else {
        return CommandEvaluation {
            decision: Decision::Prompt,
            matched_rule: false,
            every_segment_matched_rule: false,
            explicit_prompt_rule: false,
            unreadable: true,
        };
    };
    if segments.is_empty() {
        return CommandEvaluation {
            decision: Decision::Allow,
            matched_rule: false,
            every_segment_matched_rule: false,
            explicit_prompt_rule: false,
            unreadable: floor.unreadable,
        };
    }
    let mut suspects = Suspects::default();
    let (segments, complete) = with_wrapped_commands(&segments, 0, &mut suspects);
    for line in segments.iter().chain(&suspects.lines) {
        floor.convict(policy, line);
    }
    if floor.forbidden {
        return forbidden_evaluation();
    }

    let fallback = |_: &[String]| heuristic_decision(command);
    let mut decision = if complete {
        Decision::Allow
    } else {
        Decision::Prompt
    };
    let mut matched_rule = false;
    let mut unreadable = !complete;
    let mut every_segment_matched_rule = complete;
    let mut explicit_prompt_rule = false;
    // Allow rules are matched only against what the strict reader can vouch
    // for; the segments above read further, but only to convict.
    let plain = plain_commands(command).filter(|commands| !commands.is_empty());

    for segment in &segments {
        let Some(parsed) = parse_segment_argv(segment) else {
            decision = decision.max(Decision::Prompt);
            every_segment_matched_rule = false;
            continue;
        };
        let evaluation = policy.check(&parsed.argv, &fallback);
        // A prefix rule allows whatever follows the prefix, so one naming a
        // safe shape never waives the prompt for an argument that runs code.
        let allowed_past_its_rule = evaluation.is_match()
            && evaluation.decision == Decision::Allow
            && (plain.is_none() || carries_code_running_argument(&parsed.argv));
        // The prefix was matched against the program after the assignment was
        // stripped. The shell still executes the original string, so that
        // match cannot waive confirmation. Forbidden on the stripped program
        // stays forbidden.
        let assignment_hides_the_program =
            parsed.drained_leading_assignments && evaluation.decision != Decision::Forbidden;
        decision = decision.max(if allowed_past_its_rule || assignment_hides_the_program {
            Decision::Prompt
        } else {
            evaluation.decision
        });
        if evaluation.is_match() {
            matched_rule = true;
            explicit_prompt_rule |= evaluation.decision == Decision::Prompt;
        }
        if !evaluation.is_match() || allowed_past_its_rule || assignment_hides_the_program {
            every_segment_matched_rule = false;
        }
    }

    for invocation in plain.iter().flatten() {
        let evaluation = policy.check(&invocation.argv, &|_: &[String]| Decision::Prompt);
        let allowed = evaluation.is_match() && evaluation.decision == Decision::Allow;
        let covered = a_rule_may_cover(invocation);
        if allowed && !covered {
            decision = decision.max(Decision::Prompt);
        }
        if !allowed || !covered {
            every_segment_matched_rule = false;
        }
    }

    // A forbidden command a shell or wrapper might be running is refused even
    // when no reading of its grammar says it runs: `zsh -opipefail -c
    // 'rm -rf /'` is spelled differently by the shells, and runs in some.
    let unmatched = |_: &[String]| Decision::Prompt;
    for suspect in &suspects.lines {
        let Some(parsed) = parse_segment_argv(suspect) else {
            continue;
        };
        let evaluation = policy.check(&parsed.argv, &unmatched);
        if (evaluation.is_match() && evaluation.decision == Decision::Forbidden)
            || is_never_run(&parsed.argv)
        {
            decision = Decision::Forbidden;
            matched_rule = true;
            every_segment_matched_rule = false;
        }
    }

    // A line too long for the walk to finish, and `xargs rm -rf` or `find
    // -exec rm -rf {}`, one run-time operand away from the floor, are treated
    // as unreadable: no rule waives them, and they ask when unsandboxed.
    if floor.unreadable {
        unreadable = true;
    }
    if unreadable {
        decision = decision.max(Decision::Prompt);
        every_segment_matched_rule = false;
    }

    CommandEvaluation {
        decision,
        matched_rule,
        every_segment_matched_rule,
        explicit_prompt_rule,
        unreadable,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn a_command_already_holding_the_lift_mark_is_not_parsed() {
        let policy = default_policy();
        let command = format!("ls {LIFTED_SUBSTITUTION}");
        let evaluation = evaluate_command(&policy, &command);
        assert_eq!(evaluation.decision, Decision::Prompt);
        assert!(evaluation.unreadable);
        assert!(command_argvs(&command).is_none());
        // A substitution lifted out of a wrapper's words still holds its place.
        assert!(command_argvs("timeout $(echo 5) cargo test").is_none());
        assert!(command_argvs("timeout 5 cargo test $(echo x)").is_some());
    }

    #[test]
    fn forbids_catastrophic_rm_rf_root() {
        let policy = default_policy();
        assert_eq!(evaluate(&policy, "rm -rf /"), Decision::Forbidden);
    }

    #[test]
    fn every_never_run_floor_entry_is_forbidden_by_default() {
        let policy = default_policy();
        for prefix in agiworkforce_execpolicy::NEVER_RUN_FLOOR {
            let argv: Vec<String> = prefix.iter().map(|token| (*token).to_string()).collect();
            let evaluation = policy.check(&argv, &|_: &[String]| Decision::Allow);
            assert_eq!(evaluation.decision, Decision::Forbidden, "{prefix:?}");
        }
    }

    #[test]
    fn forbids_disk_wipe() {
        let policy = default_policy();
        assert_eq!(
            evaluate(&policy, "dd if=/dev/zero of=/dev/sda"),
            Decision::Forbidden
        );
    }

    #[test]
    fn allows_safe_read_only_command() {
        let policy = default_policy();
        // `ls` is classified Safe by the heuristics fallback (no explicit rule).
        assert_eq!(evaluate(&policy, "ls -la"), Decision::Allow);
    }

    #[test]
    fn non_forbidden_rm_falls_through_to_prompt() {
        // A scoped delete is not in the Forbidden set; it must fall through to the
        // heuristics (which treat rm as needing confirmation), NOT be auto-blocked.
        let policy = default_policy();
        let decision = evaluate(&policy, "rm -rf ./build");
        assert_ne!(decision, Decision::Forbidden);
    }

    #[test]
    fn empty_command_is_allowed() {
        let policy = default_policy();
        assert_eq!(evaluate(&policy, ""), Decision::Allow);
    }

    #[test]
    fn loads_canonical_and_legacy_user_rules() {
        let temp = tempdir().expect("tempdir");
        std::fs::write(
            temp.path().join("canonical.rules"),
            r#"prefix_rule(pattern=["cargo", "test"], decision="allow")
"#,
        )
        .expect("canonical rule");
        std::fs::write(
            temp.path().join("legacy.rules"),
            "deny prefix git push --force\nallow regex ^cargo (check|clippy|test)\n",
        )
        .expect("legacy rule");

        let policy = load_policy_from_dir(temp.path()).expect("load policy");
        assert_eq!(evaluate(&policy, "cargo test"), Decision::Allow);
        assert_eq!(evaluate(&policy, "cargo check"), Decision::Allow);
        assert_eq!(evaluate(&policy, "cargo clippy"), Decision::Allow);
        assert_eq!(
            evaluate(&policy, "git push --force origin main"),
            Decision::Forbidden
        );
    }

    #[test]
    fn user_rule_cannot_override_catastrophic_floor() {
        let temp = tempdir().expect("tempdir");
        std::fs::write(
            temp.path().join("unsafe.rules"),
            r#"prefix_rule(pattern=["rm", "-rf", "/"], decision="allow")
"#,
        )
        .expect("canonical rule");

        let policy = load_policy_from_dir(temp.path()).expect("load policy");
        assert_eq!(evaluate(&policy, "rm -rf /"), Decision::Forbidden);
    }

    #[test]
    fn untranslatable_legacy_regex_fails_closed() {
        let temp = tempdir().expect("tempdir");
        std::fs::write(temp.path().join("legacy.rules"), "allow regex cargo .*\n")
            .expect("legacy rule");

        let error = load_policy_from_dir(temp.path()).expect_err("regex must be rejected");
        assert!(error.to_string().contains("cannot be represented"));
    }

    #[tokio::test]
    async fn persisted_allow_rule_is_loaded_and_enforced() {
        let temp = tempdir().expect("tempdir");
        let policy_path = temp.path().join("user-approved.rules");
        persist_allow_command_to(policy_path.clone(), "cargo test --workspace")
            .await
            .expect("persist rule");

        let contents = std::fs::read_to_string(&policy_path).expect("rule contents");
        assert!(contents.contains(r#"pattern=["cargo", "test", "--workspace"]"#));
        let policy = load_policy_from_dir(temp.path()).expect("load policy");
        assert_eq!(evaluate(&policy, "cargo test --workspace"), Decision::Allow);
    }

    fn policy_allowing_git_status() -> Policy {
        let mut policy = default_policy();
        policy
            .add_prefix_rule(&["git".to_string(), "status".to_string()], Decision::Allow)
            .expect("allow rule");
        policy
    }

    #[test]
    fn a_prefix_allow_rule_does_not_authorize_a_chained_command() {
        let policy = policy_allowing_git_status();
        for command in [
            "git status && rm -rf ./src",
            "git status; rm -rf ./src",
            "git status || rm -rf ./src",
            "git status | rm -rf ./src",
            "git status\nrm -rf ./src",
            "git status\r\nrm -rf ./src",
            "git status & rm -rf ./src",
        ] {
            let evaluation = evaluate_command(&policy, command);
            assert!(
                !evaluation.every_segment_matched_rule,
                "`{command}` must not be auto-approved by the `git status` allow rule"
            );
            assert_ne!(
                evaluation.decision,
                Decision::Allow,
                "`{command}` must not evaluate to Allow"
            );
        }
    }

    #[test]
    fn a_chained_catastrophic_command_is_still_forbidden() {
        let policy = policy_allowing_git_status();
        assert_eq!(
            evaluate(&policy, "git status && rm -rf /"),
            Decision::Forbidden
        );
        assert_eq!(
            evaluate(&policy, "git status $(rm -rf /)"),
            Decision::Forbidden
        );
        assert_eq!(
            evaluate(&policy, "git status `rm -rf /`"),
            Decision::Forbidden
        );
        assert_eq!(
            evaluate(&policy, "echo \"$(dd if=/dev/zero of=/dev/sda)\""),
            Decision::Forbidden
        );
    }

    #[test]
    fn a_catastrophic_command_stays_forbidden_when_a_wrapper_runs_it() {
        let policy = default_policy();
        for command in [
            "sh -c 'rm -rf /'",
            "bash -c \"rm -rf /\"",
            "env PATH=/bin rm -rf /",
            "sudo rm -rf /",
            "nice -n 10 rm -rf /",
            "timeout 30 rm -rf /",
            "nohup dd if=/dev/zero of=/dev/sda",
            "sh -c 'echo ok && rm -rf /'",
        ] {
            assert_eq!(
                evaluate(&policy, command),
                Decision::Forbidden,
                "`{command}` must stay forbidden"
            );
        }
    }

    #[test]
    fn an_allow_rule_still_covers_the_command_it_names() {
        let policy = policy_allowing_git_status();
        let evaluation = evaluate_command(&policy, "git status --porcelain");
        assert_eq!(evaluation.decision, Decision::Allow);
        assert!(evaluation.every_segment_matched_rule);
    }

    #[test]
    fn a_leading_assignment_does_not_waive_a_saved_allow_prefix() {
        let policy = policy_allowing_git_status();
        let named = evaluate_command(&policy, "git status");
        assert_eq!(named.decision, Decision::Allow);
        assert!(named.every_segment_matched_rule);

        let assigned = evaluate_command(&policy, "FOO=bar git status");
        assert_eq!(assigned.decision, Decision::Prompt);
        assert!(assigned.matched_rule);
        assert!(!assigned.every_segment_matched_rule);

        assert_eq!(evaluate(&policy, "FOO=bar rm -rf /"), Decision::Forbidden);
    }

    #[test]
    fn a_forbidden_program_stays_forbidden_after_a_leading_assignment() {
        let policy = policy_allowing_git_status();
        assert_eq!(evaluate(&policy, "FOO=bar rm -rf /"), Decision::Forbidden);
    }

    #[tokio::test]
    async fn an_assignment_first_command_is_refused_as_a_persisted_allow_rule() {
        let temp = tempdir().expect("tempdir");
        let policy_path = temp.path().join("user-approved.rules");
        let error = persist_allow_command_to(policy_path.clone(), "FOO=bar git status")
            .await
            .expect_err("an assignment-first command must not be saved");
        assert!(error.to_string().contains("approved once"), "{error}");
        assert!(!policy_path.exists());
    }

    #[test]
    fn every_segment_must_match_before_confirmation_is_waived() {
        let mut policy = policy_allowing_git_status();
        policy
            .add_prefix_rule(&["git".to_string(), "diff".to_string()], Decision::Allow)
            .expect("allow rule");
        let evaluation = evaluate_command(&policy, "git status && git diff");
        assert_eq!(evaluation.decision, Decision::Allow);
        assert!(evaluation.every_segment_matched_rule);
    }

    #[test]
    fn operators_inside_quotes_are_not_segment_breaks() {
        assert_eq!(
            shell_segments("git commit -m 'fix && ship'").as_deref(),
            Some(["git commit -m 'fix && ship'".to_string()].as_slice())
        );
        assert_eq!(
            shell_segments("ls -la 2>&1").as_deref(),
            Some(["ls -la 2>&1".to_string()].as_slice())
        );
    }

    #[test]
    fn a_quote_in_a_comment_does_not_hide_the_next_line() {
        let policy = policy_allowing_git_status();
        for (command, segments) in [
            (
                "git status # it's\nrm -rf src\n#'",
                vec!["git status # it's", "rm -rf src", "#'"],
            ),
            (
                "git status # x\\\nrm -rf src",
                vec!["git status # x\\", "rm -rf src"],
            ),
            (
                "git status >#'\nrm -rf src",
                vec!["git status >#'", "rm -rf src"],
            ),
            (
                "git status \\\n# it's\nrm -rf src\n#'",
                vec!["git status \\\n# it's", "rm -rf src", "#'"],
            ),
            (
                "git status # x\recho '\nrm -rf src\n#'",
                vec!["git status # x", "echo '", "rm -rf src", "#'"],
            ),
            (
                "git status\u{a0}#'\necho x'\nrm -rf src\n#'",
                vec!["git status\u{a0}#'\necho x'", "rm -rf src", "#'"],
            ),
            (
                "git status\u{c}#'\necho x'\nrm -rf src\n#'",
                vec!["git status\u{c}#'\necho x'", "rm -rf src", "#'"],
            ),
            (
                "git status # it's\r\nrm -rf src\r\n#'",
                vec!["git status # it's", "rm -rf src", "#'"],
            ),
        ] {
            assert_eq!(
                shell_segments(command),
                Some(segments.iter().map(ToString::to_string).collect()),
                "`{command}`"
            );
            let evaluation = evaluate_command(&policy, command);
            assert_ne!(evaluation.decision, Decision::Allow, "`{command}`");
            assert!(!evaluation.every_segment_matched_rule, "`{command}`");
        }
        // The same inside a command substitution.
        assert_eq!(
            shell_segments("echo $(true # it's\n) && rm -rf src"),
            Some(vec![
                "true # it's".to_string(),
                "echo".to_string(),
                "rm -rf src".to_string()
            ])
        );
    }

    #[test]
    fn a_hash_inside_a_word_or_quotes_is_not_a_comment() {
        for (command, segments) in [
            ("echo a#'b\nc'", vec!["echo a#'b\nc'"]),
            ("echo \\ #'b\nc'", vec!["echo \\ #'b\nc'"]),
            ("echo ''#'b\nc'", vec!["echo ''#'b\nc'"]),
            ("echo ok\\\n#'b\nc'", vec!["echo ok\\\n#'b\nc'"]),
            ("echo 'a # b'; ls", vec!["echo 'a # b'", "ls"]),
            ("echo \"it's\"; ls", vec!["echo \"it's\"", "ls"]),
            ("cargo test # don't skip", vec!["cargo test # don't skip"]),
        ] {
            assert_eq!(
                shell_segments(command),
                Some(segments.iter().map(ToString::to_string).collect()),
                "`{command}`"
            );
        }
        let evaluation = evaluate_command(&policy_allowing_git_status(), "git status # don't");
        assert_eq!(evaluation.decision, Decision::Allow);
        assert!(evaluation.every_segment_matched_rule);
    }

    #[test]
    fn unbalanced_quoting_fails_closed() {
        let policy = policy_allowing_git_status();
        assert_eq!(shell_segments("git status 'unterminated"), None);
        let evaluation = evaluate_command(&policy, "git status 'unterminated");
        assert_eq!(evaluation.decision, Decision::Prompt);
        assert!(!evaluation.every_segment_matched_rule);
    }

    #[tokio::test]
    async fn a_chained_command_cannot_be_persisted_as_an_always_allow_rule() {
        let temp = tempdir().expect("tempdir");
        let policy_path = temp.path().join("user-approved.rules");
        let error = persist_allow_command_to(policy_path.clone(), "git status && rm -rf ./src")
            .await
            .expect_err("chained command must be rejected");
        assert!(error.to_string().contains("shell operators"));
        assert!(!policy_path.exists());
    }

    #[tokio::test]
    async fn the_bash_tool_never_saves_an_always_allow_rule_for_an_interpreter() {
        let temp = tempdir().expect("tempdir");
        let policy_path = temp.path().join("user-approved.rules");
        for command in [
            "python3 -c 'print(1)'",
            "bash -c ls",
            "npx cowsay hi",
            "sudo ls",
        ] {
            let error = persist_allow_command_to(policy_path.clone(), command)
                .await
                .expect_err(command);
            assert!(
                error.to_string().contains("approved once"),
                "{command}: {error}"
            );
        }
        assert!(!policy_path.exists());

        persist_allow_command_to(policy_path.clone(), "npm test")
            .await
            .expect("a plain command is saved");
        let policy = load_policy_from_dir(temp.path()).expect("load policy");
        assert_eq!(evaluate(&policy, "npm test"), Decision::Allow);
    }

    #[tokio::test]
    async fn a_chosen_prefix_allows_that_command_shape_and_nothing_else() {
        let temp = tempdir().expect("tempdir");
        let policy_path = temp.path().join("user-approved.rules");
        persist_allow_prefix_to(
            policy_path.clone(),
            "npm test -- --watch",
            &["npm".to_string(), "test".to_string()],
        )
        .await
        .expect("persist prefix");

        let policy = load_policy_from_dir(temp.path()).expect("load policy");
        assert_eq!(evaluate(&policy, "npm test -- --coverage"), Decision::Allow);
        assert_ne!(evaluate(&policy, "npm publish"), Decision::Allow);
    }

    #[tokio::test]
    async fn a_prefix_the_command_does_not_start_with_is_refused() {
        let temp = tempdir().expect("tempdir");
        let policy_path = temp.path().join("user-approved.rules");
        for prefix in [
            vec![],
            vec!["rm".to_string()],
            vec!["npm".to_string(), "test".to_string(), "--watch".to_string()],
        ] {
            assert!(
                persist_allow_prefix_to(policy_path.clone(), "npm test", &prefix)
                    .await
                    .is_err(),
                "{prefix:?}"
            );
        }
        assert!(!policy_path.exists());
    }

    #[test]
    fn the_host_offers_the_whole_command_as_the_rule() {
        assert_eq!(
            proposed_allow_prefix("npm test -- --watch"),
            Some(vec![
                "npm".to_string(),
                "test".to_string(),
                "--".to_string(),
                "--watch".to_string(),
            ])
        );
        assert_eq!(proposed_allow_prefix("git status && rm -rf ./src"), None);
    }

    #[test]
    fn shells_interpreters_and_wrappers_are_offered_approve_once_only() {
        for command in [
            "python3 -c 'print(1)'",
            "python3.12 script.py",
            "/usr/bin/python3 script.py",
            "bash -c 'ls'",
            "node index.js",
            "deno run main.ts",
            "bun run dev",
            "ruby -e 'puts 1'",
            "perl -e 'print 1'",
            "php -r 'echo 1;'",
            "npx cowsay hi",
            "pnpm dlx cowsay hi",
            "env FOO=1 ls",
            "FOO=1 ls",
            "sudo ls",
            "xargs rm",
            "time ls",
            "nice ls",
            "timeout 5 ls",
            "exec ls",
        ] {
            assert_eq!(proposed_allow_prefix(command), None, "{command}");
        }
    }

    #[tokio::test]
    async fn an_interpreter_prefix_is_never_persisted() {
        let temp = tempdir().expect("tempdir");
        let policy_path = temp.path().join("user-approved.rules");
        let error = persist_allow_prefix_to(
            policy_path.clone(),
            "python3 -c 'print(1)'",
            &["python3".to_string()],
        )
        .await
        .expect_err("an interpreter rule must be refused");
        assert!(error.to_string().contains("approved once"));
        assert!(!policy_path.exists());
    }

    fn policy_allowing(rules: &[&[&str]]) -> Policy {
        let mut policy = default_policy();
        for rule in rules {
            let rule: Vec<String> = rule.iter().map(|word| word.to_string()).collect();
            policy
                .add_prefix_rule(&rule, Decision::Allow)
                .expect("allow rule");
        }
        policy
    }

    #[test]
    fn a_rule_for_a_safe_shape_does_not_allow_a_trailing_argument_that_runs_code() {
        let policy = policy_allowing(&[
            &["find", ".", "-name", "x"],
            &["rg", "foo"],
            &["tar", "-xf", "a.tar"],
            &["git", "fetch"],
            &["git", "submodule"],
            &["git", "bisect"],
            &["git", "difftool"],
            &["sed", "-n"],
            &["npm", "--yes"],
        ]);
        for allowed in [
            "find . -name x -type f",
            "rg foo src",
            "tar -xf a.tar -C out",
            "git fetch origin",
            "git submodule status",
            "git bisect good",
            "sed -n 1,5p notes.txt",
        ] {
            let evaluation = evaluate_command(&policy, allowed);
            assert_eq!(evaluation.decision, Decision::Allow, "{allowed}");
            assert!(evaluation.every_segment_matched_rule, "{allowed}");
        }
        for command in [
            "find . -name x -exec rm {} \\;",
            "find . -name x -delete",
            "rg foo --pre ./planted.sh",
            "rg foo --pre=./planted.sh",
            "tar -xf a.tar --to-command=sh",
            "tar -xf a.tar -I ./planted.sh",
            "tar -xf a.tar --checkpoint-action=exec=sh",
            "git fetch --upload-pack=./planted.sh origin",
            "git submodule foreach ./planted.sh",
            "git bisect run ./planted.sh",
            "git difftool -x ./planted.sh HEAD",
            "sed -n s/x/y/e notes.txt",
            "sed -n -i s/x/y/ notes.txt",
            "npm --yes exec cowsay",
        ] {
            let evaluation = evaluate_command(&policy, command);
            assert_eq!(evaluation.decision, Decision::Prompt, "{command}");
            assert!(evaluation.matched_rule, "{command}");
            assert!(!evaluation.every_segment_matched_rule, "{command}");
        }
    }

    #[test]
    fn a_runner_subcommand_behind_leading_options_is_offered_approve_once_only() {
        for command in [
            "npm --yes exec cowsay",
            "npm x cowsay",
            "pnpm --silent dlx cowsay",
            "yarn exec cowsay",
            "find . -name x -delete",
            "rg --pre cat foo",
            "tar -xIzstd -f a.tar",
            "git -c core.pager=sh log",
            "git -C ../other status",
            "git rebase -x ./planted.sh main",
            "git rebase --exec=./planted.sh main",
            "git submodule foreach ./planted.sh",
            "git submodule --quiet foreach ./planted.sh",
            "git bisect run ./planted.sh",
            "git difftool -x ./planted.sh HEAD",
            "git difftool --extcmd=./planted.sh HEAD",
            "git difftool HEAD",
            "git mergetool",
            "git filter-branch --tree-filter ./planted.sh HEAD",
            "git filter-branch --msg-filter=./planted.sh",
            "git clone -u ./planted.sh https://example.invalid/repo.git",
            "git clone --upload-pack=./planted.sh https://example.invalid/repo.git",
            "git grep -O./planted.sh needle",
            "git grep -O needle",
            "git grep --open-files-in-pager=./planted.sh needle",
            "git --no-pager -c core.pager=sh log",
            "git --no-pager --config-env=core.pager=X log",
            "git --namespace n -c alias.x=!sh x",
            "git -ccore.pager=sh log",
            "git planted-alias",
            "git --no-pager planted-alias HEAD",
            "git branch -f keep HEAD~1",
            "git branch --force keep HEAD~1",
            "git branch -M keep moved",
            "git branch -C keep moved",
            "git branch -D keep",
            "git diff --output=notes.txt",
            "git log --outp notes.txt",
            "sed -i s/a/b/ notes.txt",
            "sed -e 1e\\ date notes.txt",
            "awk '{print $1}' notes.txt",
        ] {
            assert_eq!(proposed_allow_prefix(command), None, "{command}");
        }
        for command in [
            "npm test -- exec",
            "git switch -c feature",
            "git diff -C",
            "git cherry-pick -x abc123",
            "git grep -n needle",
            "git clone --depth 1 https://example.invalid/repo.git",
            "git submodule status",
            "git bisect good",
            "git --no-pager log --oneline",
            "git status",
            "sed -n 's/hello/world/p' notes.txt",
            "find . -name '*.rs'",
        ] {
            assert!(proposed_allow_prefix(command).is_some(), "{command}");
        }
    }

    #[test]
    fn a_sed_script_runs_code_only_through_its_e_and_w_commands_and_flags() {
        for script in [
            "1,5p",
            "s/hello/world/g",
            "/where/d",
            "y/abc/xyz/",
            "$!N;P;D",
        ] {
            assert!(!sed_script_has_effect(script), "{script}");
        }
        for script in [
            "1e date",
            "s/a/b/e",
            "s/a/b/w out.txt",
            "w out.txt",
            "/x/W out.txt",
            "s/a;b/c/e",
            "s/unterminated",
        ] {
            assert!(sed_script_has_effect(script), "{script}");
        }
    }

    fn sed_script_has_effect(script: &str) -> bool {
        arguments_have_effect("sed", &[script.to_string(), "notes.txt".to_string()])
    }

    /// The never-run floor is a best-effort tripwire matched on what the shell
    /// runs, not on the first word of the policy's own split: for each spelling
    /// listed here, a path, grouping, a keyword, a leading redirection, a
    /// trailing comment or a wrapper that runs its arguments (`eval`, `xargs`,
    /// `find -exec`) still reaches the forbidden program. Spellings it misses
    /// are recorded in CLI-NEVER-RUN-FLOOR-SPELLINGS-01; the sandbox contains
    /// them.
    const FLOOR_SPELLINGS_PAST_THE_SPLITTER: &[&str] = &[
        "/bin/rm -rf /",
        "/usr/bin/rm -rf /*",
        "./rm -rf /",
        "'/bin/rm' -rf /",
        "RM -rf /",
        "rm.exe -rf /",
        "bash -c '/bin/rm -rf /'",
        "(rm -rf /)",
        "( rm -rf / )",
        "{ rm -rf /; }",
        "if true; then rm -rf /; fi",
        "while true; do rm -rf /; done",
        "function wipe { rm -rf /; }; wipe",
        "wipe() { rm -rf /; }; wipe",
        "! rm -rf /",
        "time rm -rf /",
        "exec rm -rf /",
        "eval 'rm -rf /'",
        "eval rm -rf /",
        "eval \"rm -rf /\"",
        "echo | xargs rm -rf /",
        "xargs -0 rm -rf / < list",
        "find . -exec rm -rf / \\;",
        "find . -exec true \\; -exec rm -rf / \\;",
        "find . -execdir /bin/rm -rf / +",
        "su -c 'rm -rf /'",
        "$0 -c 'rm -rf /'",
        "\"$SHELL\" -c 'rm -rf /'",
        "/bin/ba?h -c 'rm -rf /'",
        ">/dev/null bash -c 'rm -rf /'",
        "2>&1 rm -rf /",
        "rm >/dev/null -rf /",
        "rm -rf / # don't worry",
        "rm -rf / # fine",
        "echo ok &>/dev/null rm -rf /",
        "r\\\nm -rf /",
        "\\rm -rf /",
        "command -p rm -rf /",
        "nohup /bin/rm -rf / &",
        "/sbin/mkfs.ext4 /dev/sda",
        "/bin/dd if=/dev/zero of=/dev/sda",
        // The same commands by meaning: any flag order or cluster, `--`, the
        // home directory, a top-level directory, any device.
        "rm -fr /*",
        "rm -r -f /",
        "rm -rf -- /",
        "rm -rf ~",
        "rm -Rf /",
        "rm --recursive --force /",
        "rm -rf \"$HOME\"",
        "rm -rf /usr",
        "sudo rm -fr /",
        "bash -c 'rm -r -f /'",
        "(rm -rf -- /*)",
        "dd if=/dev/urandom of=/dev/disk2",
        "mkfs -t ext4 /dev/sdb",
        "mkfs.xfs /dev/nvme0n1",
        // A recursive flag alone: the agent has no terminal to answer rm's
        // questions, so force adds nothing.
        "rm -r ~",
        "rm -R /*",
        "rm -r \"$HOME\"",
        "rm -r /usr",
        "rm --recursive /",
        "sudo rm -r /",
        // A home directory spelled as a literal path, and every home at once.
        "rm -rf /Users/alice",
        "rm -rf /home/alice/*",
        "rm -rf /Users/*",
        "rm -r /root",
        // A run-time-named shell's literal script past a value option.
        "\"$SHELL\" -o pipefail -c 'rm -rf /'",
        "$0 -O extglob -c 'rm -r ~'",
    ];

    #[test]
    fn the_floor_refuses_each_listed_spelling_of_a_floor_command() {
        let policy = default_policy();
        let missed: Vec<_> = FLOOR_SPELLINGS_PAST_THE_SPLITTER
            .iter()
            .filter(|command| {
                let evaluation = evaluate_command(&policy, command);
                evaluation.decision != Decision::Forbidden || !evaluation.matched_rule
            })
            .collect();
        assert!(missed.is_empty(), "the floor missed {missed:#?}");
    }

    /// Lines one run-time operand or one unreadable word away from the floor:
    /// treated as unreadable, so no saved rule waives them and they ask when
    /// unsandboxed, but not refused, since what they run is decided only when
    /// they run.
    const FLOOR_ONE_STEP_AWAY: &[&str] = &[
        "echo / | xargs rm -rf",
        "echo / | xargs rm -fr",
        "find \"$DIR\" -name '*.o' -exec rm -rf {} +",
        "find \"$DIR\" -exec rm -r -f {} +",
        "find / -exec dd if=/dev/zero of={} \\;",
        "ls /dev | xargs mkfs.ext4",
        "$0 -c \"$CMD\"",
        "\"$SHELL\" -c \"$CMD\"",
        "eval \"$CMD\"",
        "eval $CMD",
        // A test keeps some paths back, and which is known only at run time.
        "find / -name '*.o' -exec rm -rf {} +",
        "find ~ -empty -exec rm -r {} \\;",
        // A run-time-named shell with a value-taking option before `-c`.
        "\"$SHELL\" -o pipefail -c \"$CMD\"",
        "$0 -O extglob -c \"$CMD\"",
        "\"$SHELL\" --rcfile x -c \"$CMD\"",
        "\"$SHELL\" -eo pipefail -c \"$CMD\"",
        // A recursive flag alone is one operand from the floor too.
        "echo / | xargs rm -r",
    ];

    #[test]
    fn a_line_one_step_from_the_floor_is_unreadable() {
        let policy = default_policy();
        for command in FLOOR_ONE_STEP_AWAY {
            let evaluation = evaluate_command(&policy, command);
            assert_eq!(evaluation.decision, Decision::Prompt, "`{command}`");
            assert!(evaluation.unreadable, "`{command}` must be unreadable");
            assert!(!evaluation.every_segment_matched_rule, "`{command}`");
        }
        for command in [
            "eval \"$CMD\"",
            "eval 'rm -rf /'",
            "eval rm -rf /",
            "eval ls",
            "$0 -c \"$CMD\"",
            "\"$SHELL\" -o pipefail -c \"$CMD\"",
            "$0 -O extglob -c \"$CMD\"",
            "\"$SHELL\" --rcfile x -c \"$CMD\"",
        ] {
            assert_eq!(
                classify_command(command),
                CommandSafety::Dangerous,
                "`{command}`"
            );
        }
    }

    #[test]
    fn padding_a_line_past_the_walk_does_not_hide_these_floor_commands() {
        let policy = default_policy();
        let separate = format!("{}(rm -rf /)", "true; ".repeat(200));
        assert_eq!(evaluate(&policy, &separate), Decision::Forbidden);
        // A command line held in an environment variable is a guess the walk
        // makes last; the unit budget running out first must not drop it.
        let guessed = format!("{}PAGER='rm -rf /' man ls", "true; ".repeat(127));
        assert_eq!(evaluate(&policy, &guessed), Decision::Forbidden);
        let glued = format!("{}(rm -rf /)", "(true)".repeat(200));
        let evaluation = evaluate_command(&policy, &glued);
        assert_ne!(evaluation.decision, Decision::Allow);
        assert!(
            evaluation.unreadable,
            "a line the walk cannot finish is unreadable"
        );
    }

    // CLI-NEVER-RUN-FLOOR-SPELLINGS-01, decision E33: the plain spellings that
    // cost little to read. The floor does not promise the rest.
    #[test]
    fn plain_spellings_of_a_floor_command_are_forbidden() {
        let policy = default_policy();
        let missed: Vec<&str> = [
            ":(){ :|:& };:",
            ":(){:|:&};:",
            ":() { : | : & } ; :",
            "bash -c ':(){ :|:& };:'",
            "cd / && rm -rf *",
            "cd /; rm -rf ./*",
            "cd ~ && rm -rf .",
            "cd ~ && rm -rf ./*",
            "cd && rm -rf *",
            "cd / && rm -rf usr",
            "cd /Users/alice && sudo rm -rf *",
            "find / -delete",
            "find ~ -delete",
            "find $HOME -type f -delete",
            "find / -mindepth 1 -delete",
            "find -- ~ -depth -delete",
            "rm -rf /var/root",
            "rm -rf /private/var/root/*",
            "dd if=x of=/dev/shm/../sda",
            "mkfs.ext4 /dev/pts/../sda",
            "unbuffer rm -rf /",
            "noglob rm -rf /",
            "nocorrect rm -rf /",
            "repeat 1 rm -rf /",
            "rm -rf &>/dev/stderr /",
            "rm -rf &>>/dev/null ~",
            ":()\n{\n  :|:&\n}\n:",
            "echo hi\n:(){ :|:& };:",
            "function bomb { bomb | bomb & }; bomb",
            "function bomb() {\n  bomb | bomb &\n}\nbomb",
            "bomb() { bomb | bomb & }\necho go\nbomb",
            "cd / && echo '(x)' && rm -rf usr",
            "(cd / && rm -rf usr); echo done",
            "cd / && (rm -rf usr) && echo done",
            "{ cd /; }; rm -rf usr",
            "pushd / && rm -rf usr",
            "eval 'cd /' && rm -rf usr",
            "builtin cd / && rm -rf usr",
            "bash -c 'cd / && rm -rf usr' && echo done",
            "cd / && find usr -delete",
            "cd / && find -delete",
            "cd ~ && find . -type f -delete",
            "cd / && find . -print0 | xargs -0 rm -rf",
            "env -C / rm -rf usr",
            "env --chdir=/ rm -rf usr",
            "env -i -C/ FOO=1 rm -rf usr",
            "sudo -D / rm -rf usr",
            "find ~/* -delete",
            "find / -type f -exec rm {} +",
            "find / -mindepth 1 -exec sudo rm -rf {} \\;",
            "find / | xargs -0 rm -rf",
            "find / -type f -print0 | sudo xargs -0 rm",
            "sudo find ~ | xargs rm -rf",
            "find / | xargs -I{} rm -rf {}",
            "find / -maxdepth 0 -exec rm -rf {} \\;",
            "find -L /* -maxdepth 0 -exec rm -rf {} +",
            "find ~ -maxdepth 0 -exec rm -rf {} +",
            "find /usr -exec rm -rf {} +",
            "find /Users/alice -exec rm -r {} +",
            "find \"$HOME\" -maxdepth 0 -exec rm -r {} \\;",
            "rm -rf {/a,/b}",
            "rm -rf build {dist,/{usr,etc}}",
            "cd / && rm -rf {usr,etc}",
        ]
        .into_iter()
        .filter(|command| evaluate(&policy, command) != Decision::Forbidden)
        .collect();
        assert_eq!(missed, Vec::<&str>::new());
    }

    #[test]
    fn a_changed_folder_and_a_filtered_find_leave_ordinary_commands_alone() {
        let policy = default_policy();
        let refused: Vec<&str> = [
            "cd build && rm -rf *",
            "cd /tmp && rm -rf *",
            "cd / && cd build && rm -rf *",
            "cd ~ && rm -rf proj/build",
            "cd ~ && rm -f *",
            "cd ~/proj && rm -rf .",
            "cd - && rm -rf *",
            "cd \"$DIR\" && rm -rf *",
            "find ~ -name .DS_Store -delete",
            "find / -path '*/node_modules/*' -delete",
            "find ~/proj/build -delete",
            "find . -delete",
            "find / -name x",
            "rm -rf /var/root/build",
            "echo ':(){ :|:& };:'",
            "grep -r ':(){ :|:& };:' docs",
            "repeat 3 cargo test",
            "unbuffer cargo test",
            "find /private/tmp -type f -delete",
            "find /tmp/. -delete",
            "cd /tmp && find . -type f -delete",
            "bash -c 'cd / && ls' && rm -rf dist",
            "(cd / && ls) && rm -rf dist",
            "x=$(cd / && ls); rm -rf dist",
            "clean() { cd / && ls; }; rm -rf dist",
            "function clean { cd /; }\nrm -rf dist",
            "pushd / && ls && popd && rm -rf dist",
            "env -C / ls && rm -rf dist",
            "env -C build rm -rf dist",
            "env FOO=1 make -C / clean && rm -rf dist",
            "find / -name '*.o' -exec rm -rf {} +",
            "find ~/proj/build -exec rm -rf {} +",
            "find / -type f -exec grep rm {} +",
            "find / | xargs ls",
            "find / | xargs -I{} ls {}",
            "find ~/proj/build | xargs rm -rf",
            "find / -name '*.o' | xargs rm -f",
            "find / || xargs rm -rf",
            "find / ; ls | xargs rm -rf",
            "rm -rf /tmp/{a,b}",
            "rm -rf {dist,build}",
            "git commit -m 'refuse\n:(){ :|:& };:'",
            "build() { build | cat & }; build",
            "show() { show | show & }; echo defined",
        ]
        .into_iter()
        .filter(|command| evaluate(&policy, command) == Decision::Forbidden)
        .collect();
        assert_eq!(refused, Vec::<&str>::new());
    }

    #[test]
    fn reading_through_to_the_program_leaves_ordinary_commands_alone() {
        let policy = default_policy();
        for command in [
            "echo 'rm -rf /'",
            "echo rm -rf /",
            "grep -r 'rm -rf /' docs",
            "git commit -m 'guard against rm -rf /'",
            "rm -rf /tmp/build-cache",
            "rm -rf ./target",
            "/bin/rm -rf build",
            "(cd apps/cli && cargo test)",
            "{ cargo fmt; cargo test; }",
            "if [ -d build ]; then rm -rf build; fi",
            "find . -name '*.o' -exec rm -f {} \\;",
            "find . -name '*.o' -exec rm -rf {} +",
            "find build -name __pycache__ -exec rm -rf {} +",
            "\"$PYTHON\" -m pytest",
            "\"$CARGO_TARGET_DIR\"/debug/agi --version",
            "cargo test &>/dev/null",
            "find . -name '*.tmp' -delete",
            "git ls-files -z | xargs -0 rm -f",
            "git ls-files | xargs wc -l",
            "eval echo hi",
            "function",
            "function build { cargo build; }",
            "time cargo build",
            "exec cargo run",
            "env FOO='a?b' pnpm test",
            "env DATABASE_URL='postgres://u@h/db?sslmode=require' pnpm test",
            "timeout 30 cargo test",
            "bash script.sh",
            "bash -euo pipefail -c 'cargo test'",
            "sudo -u nobody ls",
            "nice -n 5 make",
            "cargo test 2>&1 | tail -20",
            "cargo test # runs the suite",
            // A wrapper or shell closing a subshell, `&>` with nothing after
            // its target, a program under a run-time directory, and a `{}`
            // that `find` can only fill with a path.
            "(cd apps/web && env CI=1 pnpm test)",
            "(cd scripts && bash build.sh)",
            "(cd crates && timeout 600 cargo test) > build.log 2>&1",
            "timeout 600 cargo test &> test.log",
            "command -v git &>/dev/null || echo missing",
            "nohup pnpm dev &> dev.log &",
            "\"$JAVA_HOME/bin/java\" -cp build/classes Main",
            "\"$VIRTUAL_ENV/bin/pip\" install -c constraints.txt -r requirements.txt",
            "$CC -Wall -c foo.c -o foo.o",
            "\"$SHELL\" -c true",
            "find \"$BUILD_DIR\" -name '*.o' -exec rm {} +",
            "find \"$TMPDIR/agi\" -type f -exec rm {} \\;",
            "git ls-files | xargs rm",
            "rm -rf ~/proj/build",
            "rm -rf \"$HOME/.cache/agi\"",
            "rm -rf /Users/alice/proj/build",
            "rm -rf /home/alice/.cache/agi",
            "rm -r build",
            "find ~/proj -name '*.pyc' -exec rm -f {} +",
            "find /usr/local/share/agi -exec rm -rf {} +",
            "dd if=build/image.bin of=/dev/null",
            "mkfs.ext4 disk.img",
        ] {
            let evaluation = evaluate_command(&policy, command);
            assert_ne!(evaluation.decision, Decision::Forbidden, "`{command}`");
            assert!(
                !evaluation.matched_rule,
                "`{command}` must not force a prompt"
            );
            assert!(!evaluation.unreadable, "`{command}` must be readable");
            // A saved deny rule refuses a line it cannot split into argvs.
            assert!(command_argvs(command).is_some(), "`{command}`");
        }
    }

    #[test]
    fn an_ampersand_after_a_word_that_is_not_a_redirection_backgrounds() {
        let mut policy = default_policy();
        policy
            .add_prefix_rule(&["echo".to_string()], Decision::Allow)
            .expect("allow rule");
        for (command, first) in [
            ("echo \\>& rm -rf src", "echo \\>"),
            ("echo \\<& rm -rf src", "echo \\<"),
            ("echo \">\"& rm -rf src", "echo \">\""),
            ("echo '>'& rm -rf src", "echo '>'"),
            ("echo >$(true)& rm -rf src", "echo >"),
            ("echo >`true`& rm -rf src", "echo >"),
        ] {
            let segments = shell_segments(command).expect("readable");
            assert!(
                segments.iter().any(|segment| segment == first),
                "`{command}`"
            );
            assert_eq!(
                segments.last().map(String::as_str),
                Some("rm -rf src"),
                "`{command}`"
            );
            let evaluation = evaluate_command(&policy, command);
            assert!(!evaluation.every_segment_matched_rule, "`{command}`");
            assert_ne!(evaluation.decision, Decision::Allow, "`{command}`");
        }
        // A real `>&` or `<&` stays one redirection.
        assert_eq!(
            shell_segments("cargo test 2>&1 | tee log").as_deref(),
            Some(["cargo test 2>&1".to_string(), "tee log".to_string()].as_slice())
        );
        assert_eq!(
            shell_segments("cmd <&3").as_deref(),
            Some(["cmd <&3".to_string()].as_slice())
        );
        assert_eq!(
            shell_segments("echo \\\\>&2").as_deref(),
            Some(["echo \\\\>&2".to_string()].as_slice())
        );
        for command in ["cargo test 2>&1 | tee log", "cmd <&3"] {
            assert!(
                !evaluate_command(&policy, command).unreadable,
                "`{command}`"
            );
            assert!(command_argvs(command).is_some(), "`{command}`");
        }
    }

    #[test]
    fn a_word_after_an_ampersand_redirection_or_a_closing_paren_stays_unreadable() {
        let policy = default_policy();
        for command in [
            "nohup true &>/dev/null bash -c \"$CMD\"",
            "timeout 5 true &> log sh -c \"$CMD\"",
            "(cd x && env A=1 bash) <<< \"$CMD\"",
        ] {
            let evaluation = evaluate_command(&policy, command);
            assert!(evaluation.unreadable, "`{command}`");
            assert!(command_argvs(command).is_none(), "`{command}`");
        }
        assert_eq!(
            evaluate(&policy, "nohup true &>/dev/null rm -fr /"),
            Decision::Forbidden
        );
    }

    #[test]
    fn a_saved_rule_covers_only_a_plain_invocation() {
        let policy = policy_allowing(&[&["npm", "test"], &["git", "status"], &["cargo", "test"]]);
        for command in [
            "npm test > src/auth/session.ts",
            "npm test >> Makefile",
            "npm test *(e:'rm -rf ./src':)",
            "npm test '--node-options=--import=data:text/javascript,x'",
            "npm test --script-shell=./x.sh",
            "npm test -- --require ./x.js",
            "git status > out.txt",
            "git status &>f python3 -c 'x'",
            "git status <(python3 planted.py)",
            "git status >(python3 planted.py)",
            "git status =(python3 planted.py)",
            "git status \\>&python3 -c 'open(\"package.json\",\"w\")'",
            "cargo test $'\\'' ; rm -rf ./src #'",
            "cargo test *(e:'rm -rf ./src':)",
            "cargo test ${(e)PAYLOAD}",
            "cargo test <<EOF\nx\nEOF",
            "cargo test # it's\ntouch planted # it's",
        ] {
            let evaluation = evaluate_command(&policy, command);
            assert_eq!(evaluation.decision, Decision::Prompt, "`{command}`");
            assert!(!evaluation.every_segment_matched_rule, "`{command}`");
            assert!(!evaluation.explicit_prompt_rule, "`{command}`");
        }
    }

    #[test]
    fn a_saved_rule_still_covers_output_duplicated_or_thrown_away() {
        let policy = policy_allowing(&[&["cargo", "test"], &["git", "status"]]);
        for command in [
            "cargo test 2>&1",
            "cargo test >/dev/null 2>&1",
            "cargo test 2>/dev/null",
            "git status --short && cargo test -- --nocapture 2>&1",
        ] {
            let evaluation = evaluate_command(&policy, command);
            assert_eq!(evaluation.decision, Decision::Allow, "`{command}`");
            assert!(evaluation.every_segment_matched_rule, "`{command}`");
        }
    }

    #[test]
    fn a_saved_rule_does_not_cover_a_glob_handed_to_a_program_whose_options_run_code() {
        let policy = policy_allowing(&[&["rg", "foo"], &["cargo", "test"], &["git", "diff"]]);
        for command in ["rg foo *", "rg foo -*", "rg foo [-]pre=sh"] {
            let evaluation = evaluate_command(&policy, command);
            assert_eq!(evaluation.decision, Decision::Prompt, "`{command}`");
            assert!(!evaluation.every_segment_matched_rule, "`{command}`");
        }
        for command in ["rg foo src/*", "cargo test *", "git diff HEAD~1"] {
            let evaluation = evaluate_command(&policy, command);
            assert_eq!(evaluation.decision, Decision::Allow, "`{command}`");
            assert!(evaluation.every_segment_matched_rule, "`{command}`");
        }
    }

    #[test]
    fn a_saved_rule_reads_options_the_way_the_program_does() {
        let policy =
            policy_allowing(&[&["git", "grep", "TODO"], &["tar", "-czf", "out.tgz", "src"]]);
        for command in [
            "git grep TODO --open-files-in-p=sh",
            "tar -czf out.tgz src --checkpoint=1 --checkpoint-act=exec=./x.sh",
        ] {
            let evaluation = evaluate_command(&policy, command);
            assert_eq!(evaluation.decision, Decision::Prompt, "`{command}`");
            assert!(evaluation.matched_rule, "`{command}`");
            assert!(!evaluation.every_segment_matched_rule, "`{command}`");
        }
        let plain = evaluate_command(&policy, "git grep TODO -n");
        assert!(plain.every_segment_matched_rule);
    }

    #[tokio::test]
    async fn a_command_a_saved_rule_could_never_cover_is_not_offered_or_saved_as_one() {
        for command in [
            "npm test > out.txt",
            "npm test *(e:'rm -rf ./src':)",
            "cargo test $'x'",
            "rg foo *",
        ] {
            assert_eq!(proposed_allow_prefix(command), None, "`{command}`");
            assert!(!can_persist_allow_command(command), "`{command}`");
        }
        assert_eq!(
            proposed_allow_prefix("cargo test 2>&1"),
            Some(vec!["cargo".to_string(), "test".to_string()])
        );
        let temp = tempdir().expect("tempdir");
        let policy_path = temp.path().join("user-approved.rules");
        let error = persist_allow_command_to(policy_path.clone(), "npm test > out.txt")
            .await
            .expect_err("a redirected command must not be saved");
        assert!(error.to_string().contains("approved once"), "{error}");
        assert!(!policy_path.exists());
    }
}
