//! Shared CLI secret-redaction mechanics for persisted logs, tool output that
//! reaches the model, and explicit Local→cloud payload previews. Product
//! actions decide what content is in scope; this module only performs
//! deterministic value scrubbing.
//!
//! Two strengths are published. `redact_tool_output` runs the value-shaped
//! rules only, so command output and file reads keep every line the model
//! needs while credential material never survives. `redact_secrets` adds the
//! whole-line password sweep, which is safe for a log nobody reads back as
//! code but would blank legitimate source lines on the way to the model.

use regex::Regex;
use std::sync::OnceLock;

#[derive(Clone, Copy)]
enum Value {
    Assigned(usize),
    FlagArgument(usize),
    /// A field whose name says what it holds, such as `DB_PASSWORD`: the groups
    /// of its name, of what stands between the two, and of the value.
    Compound(usize, usize, usize),
    /// Lines that may be a key that was cut.
    KeyLines,
}

struct Rule {
    pattern: Regex,
    replacement: &'static str,
    value: Option<Value>,
}

const PRIVATE_KEY_MARKER: &str =
    r"(?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED|PGP) )?PRIVATE KEY(?: BLOCK)?-----";
/// What a diff, a log, a search or a numbered listing puts in front of a line.
const LINE_PREFIX: &str = r#"(?:[^\n=]{0,60}[ \t|:>\]-])?[-+]?["'`]?"#;
/// How a line ends when it is a string in source code, or nothing.
const LINE_SUFFIX: &str = r#"(?:\\[nr])*["'`]?,?(?:[ \t]*[+\\])?[ \t\r]*"#;
/// What stands between the marker and the first line of a key.
const KEY_HEADER_LINE: &str = r"(?:[^\n]{0,60}(?:Proc-Type|DEK-Info|Version|Comment):[^\n]*|(?:[^\n=]{0,60}[|:>]|[ \t]*[0-9]{1,6}\t)?[ \t\r]*)";
/// A key with its line breaks written out, as in a JSON file, or lost.
const KEY_ON_ONE_LINE: &str = r"[A-Za-z0-9+/]{40}(?:\\+[nr]|[A-Za-z0-9+/= \t])*";
const KEY_HEADERS_ON_ONE_LINE: &str =
    r"(?:\\+[nr]|[ \t])*(?:(?:Proc-Type|DEK-Info):[^\\\n]{0,200}(?:\\+[nr])+){0,2}";

fn rule(pattern: &str, replacement: &'static str, value: Option<Value>) -> Rule {
    Rule {
        pattern: Regex::new(pattern).expect("valid redaction pattern"),
        replacement,
        value,
    }
}

fn value_patterns() -> &'static Vec<Rule> {
    static PATTERNS: OnceLock<Vec<Rule>> = OnceLock::new();
    PATTERNS.get_or_init(|| {
        let key_line = format!("{LINE_PREFIX}[A-Za-z0-9+/]{{40,}}={{0,2}}{LINE_SUFFIX}");
        let short_key_line = format!("[A-Za-z0-9+/]{{1,80}}={{0,2}}{LINE_SUFFIX}");
        vec![
            // Specific vendor formats must run before generic named/bearer rules.
            rule(
                r"\bsk-ant-[a-zA-Z0-9_-]{20,}",
                "[REDACTED_ANTHROPIC_KEY]",
                None,
            ),
            rule(
                r"\bsk-[a-zA-Z0-9_-]*[a-zA-Z0-9]{16}[a-zA-Z0-9_-]*",
                "[REDACTED_API_KEY]",
                None,
            ),
            rule(r"AIza[a-zA-Z0-9_-]{30,}", "[REDACTED_GOOGLE_KEY]", None),
            rule(r"gsk_[a-zA-Z0-9]{48,}", "[REDACTED_GROQ_KEY]", None),
            rule(
                r"(?:sk|pk|rk)_(?:test|live)_[a-zA-Z0-9]{24,}",
                "[REDACTED_STRIPE_KEY]",
                None,
            ),
            rule(r"(?:AKIA|ASIA)[A-Z0-9]{16}", "[REDACTED_AWS_KEY]", None),
            rule(
                r#"(?i)\baws[_-]?(secret[_-]?access[_-]?key|session[_-]?token)\b['"]?\s*[=:]\s*['"]?([^\s,'"}]{8,})['"]?"#,
                "aws_$1=[REDACTED]",
                Some(Value::Assigned(2)),
            ),
            rule(
                r"gh[pousr]_[a-zA-Z0-9]{30,}",
                "[REDACTED_GITHUB_TOKEN]",
                None,
            ),
            rule(
                r"github_pat_[a-zA-Z0-9_]{22,}",
                "[REDACTED_GITHUB_TOKEN]",
                None,
            ),
            rule(r"xai-[a-zA-Z0-9]{20,}", "[REDACTED_XAI_KEY]", None),
            rule(
                r"xox[baprs]-[A-Za-z0-9-]{10,}",
                "[REDACTED_SLACK_TOKEN]",
                None,
            ),
            rule(
                r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}",
                "[REDACTED_JWT]",
                None,
            ),
            rule(
                r"(?i)bearer\s+[a-zA-Z0-9._\-/+=]{8,}",
                "Bearer [REDACTED_TOKEN]",
                None,
            ),
            rule(
                r#"(?i)\b(api[_-]?key|apikey|secret[_-]?key|secret|access[_-]?token|auth[_-]?token|token)\b['"]?\s*[=:]\s*['"]?([^\s,'"}]{8,})['"]?"#,
                "$1=[REDACTED]",
                Some(Value::Assigned(2)),
            ),
            rule(
                r#"(["']?)\b([a-z][A-Za-z0-9]*(?:Secret|Token|Password)|verificationCode)\b(["']?\s*[=:]\s*)(["']?)([^\s,'"}]{8,})(["']?)"#,
                "$1$2$3$4[REDACTED]$6",
                Some(Value::Assigned(5)),
            ),
            rule(
                r"\b(mysql|mysqldump|mysqladmin|mariadb|sshpass)\b([^\n]*?[ \t])-p[ \t]+(\S+)",
                "${1}${2}-p [REDACTED]",
                Some(Value::FlagArgument(3)),
            ),
            rule(
                r"(?m)^(-p)[ \t]+(\S+)",
                "${1} [REDACTED]",
                Some(Value::FlagArgument(2)),
            ),
            rule(
                r"(?i)(--password)([= \t][ \t]*)(\S+)",
                "${1}${2}[REDACTED]",
                Some(Value::FlagArgument(3)),
            ),
            rule(
                r#"(?i)\b(password|passwd|pwd)\b['"]?\s*[=:]\s*['"]?([^\s,'"}]{8,})['"]?"#,
                "$1=[REDACTED]",
                Some(Value::Assigned(2)),
            ),
            rule(
                r#"(?i)(^|[^a-z0-9_-])([a-z0-9]+(?:[_-][a-z0-9]+)*[_-](?:password|passwd|pwd|passphrase|credential|secret|token|key)s?)(["']?[ \t]*[=:][ \t]*["']?)([^\s,'"}]{8,})"#,
                "$1$2$3[REDACTED]",
                Some(Value::Compound(2, 3, 4)),
            ),
            rule(r"\bnpm_[A-Za-z0-9]{30,}", "[REDACTED_NPM_TOKEN]", None),
            rule(
                r"\bglpat-[A-Za-z0-9_.-]{20,}",
                "[REDACTED_GITLAB_TOKEN]",
                None,
            ),
            rule(
                r"\bwhsec_[A-Za-z0-9+/=_-]{16,}",
                "[REDACTED_WEBHOOK_SECRET]",
                None,
            ),
            // Any scheme, so a `git remote`/`git push` URL carrying userinfo is
            // redacted the same way a database URL is.
            rule(
                r"(?i)\b([a-z][a-z0-9+.-]*)://[^\s/:@]+:[^\s/@]+@",
                "$1://[CREDENTIALS_REDACTED]@",
                None,
            ),
            rule(
                &format!(
                    r"(?s)-----BEGIN {PRIVATE_KEY_MARKER}.*?-----END {PRIVATE_KEY_MARKER}"
                ),
                "[REDACTED_PRIVATE_KEY]",
                None,
            ),
            // Text is often cut to a size before it gets here. A marker still alone
            // after the rule above belongs to a key that was cut on its other side,
            // so the key lines next to it go too. A marker with no key lines next to
            // it is code that names one, and stays.
            rule(
                &format!(
                    r"(?m)(?:(?:^{key_line}\n)+(?:^{LINE_PREFIX}{short_key_line}\n)?{LINE_PREFIX}|^[ \t]*[A-Za-z0-9+/=]+[ \t\r]*\n[ \t]*|(?:[A-Za-z0-9+/=]{{1,39}}\\+n)?{KEY_ON_ONE_LINE})-----END {PRIVATE_KEY_MARKER}"
                ),
                "[REDACTED_PRIVATE_KEY]",
                Some(Value::KeyLines),
            ),
            rule(
                &format!(
                    r#"(?m)-----BEGIN {PRIVATE_KEY_MARKER}(?:{KEY_HEADERS_ON_ONE_LINE}{KEY_ON_ONE_LINE}|{LINE_SUFFIX}(?:\n{KEY_HEADER_LINE}){{0,6}}\n{key_line}$)(?:\n{key_line}$)*(?:\n[ \t]*(?:[0-9]{{1,6}}\t)?[-+]?["'`]?{short_key_line}$)?"#
                ),
                "[REDACTED_PRIVATE_KEY]",
                Some(Value::KeyLines),
            ),
        ]
    })
}

fn password_line_pattern() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN
        .get_or_init(|| Regex::new(r"(?im)^.*\bpassw(?:or)?d\b.*$").expect("password line regex"))
}

fn placeholder_pattern() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| {
        Regex::new(r"\[(?:REDACTED(?:_[A-Z]+)*|CREDENTIALS_REDACTED)\]")
            .expect("redaction placeholder regex")
    })
}

fn is_code_reference(value: &str) -> bool {
    let identifier_path = value.contains('.')
        && value.split('.').all(|segment| {
            !segment.is_empty() && segment.chars().all(|c| c.is_ascii_alphabetic() || c == '_')
        });
    let constant = value.strip_suffix('=').unwrap_or(value);
    let constant_name = constant.contains('_')
        && constant.starts_with(|c: char| c.is_ascii_uppercase())
        && constant
            .chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_');
    value.starts_with('$')
        || value.contains(&['(', ')', '[', ']', '<', '>', '{'][..])
        || value.contains("::")
        || value.contains("->")
        || identifier_path
        || constant_name
}

/// Names of keys that open nothing.
const HARMLESS_KEYS: &[&str] = &[
    "public",
    "publishable",
    "idempotency",
    "partition",
    "primary",
    "foreign",
    "composite",
    "sort",
    "row",
    "object",
    "cache",
    "shard",
    "group",
    "index",
    "locale",
    "translation",
    "column",
    "query",
    "search",
    "route",
    "storage",
    "bucket",
    "blob",
    "map",
    "dedup",
    "dedupe",
];

const KNOWN_CREDENTIAL_NAMES: &[&str] = &[
    "api_key",
    "apikey",
    "secret_key",
    "access_key",
    "access_token",
    "auth_token",
    "session_token",
];

fn is_plain_words(value: &str) -> bool {
    let value = value.trim_matches('`');
    let value = value.strip_prefix(&['*', '&', '!'][..]).unwrap_or(value);
    value.split(&['-', '_', '.', ':', '/'][..]).all(|word| {
        let digits = word.strip_prefix('v').unwrap_or(word);
        word.chars().all(|c| c.is_ascii_alphabetic())
            || ((1..=3).contains(&digits.len()) && digits.chars().all(|c| c.is_ascii_digit()))
    })
}

/// Whether `value` under a compound name is no secret: the key opens nothing,
/// the value is a count, or it is plain words where the line is code, as in
/// `refresh_token = current_token` or `const DRAFT_KEY = "agi-draft:v1"`, or a
/// pattern. Written as a shell writes a variable, `DB_PASSWORD=correcthorse` is
/// a secret.
fn is_ordinary_under_compound_name(name: &str, between: &str, value: &str) -> bool {
    let is_shell_name = !name.contains(|c: char| c.is_ascii_lowercase());
    let name = name.to_ascii_lowercase().replace('-', "_");
    let is_plural = name.ends_with('s');
    let singular = name.strip_suffix('s').unwrap_or(&name);
    let of_key = singular.strip_suffix("_key");
    if of_key.is_some_and(|of| HARMLESS_KEYS.contains(&of.rsplit('_').next().unwrap_or(of))) {
        return true;
    }
    if KNOWN_CREDENTIAL_NAMES
        .iter()
        .any(|known| name.ends_with(known))
    {
        return false;
    }
    if value.chars().all(|c| c.is_ascii_digit() || c == '_') {
        return is_plural;
    }
    let is_shell_variable = is_shell_name && matches!(between, "=" | "=\"" | "='");
    !is_shell_variable && (is_plain_words(value) || value.contains(&['|', '\\'][..]))
}

/// The lines of a key hold capitals, small letters and digits together. A path
/// or a checksum of the same length does not.
fn are_key_lines(text: &str) -> bool {
    let long: Vec<&str> = text
        .split(|c: char| !(c.is_ascii_alphanumeric() || c == '+' || c == '/'))
        .filter(|run| run.len() >= 40)
        .collect();
    let any = |is: fn(&char) -> bool| long.iter().any(|run| run.chars().any(|c| is(&c)));
    long.is_empty()
        || (any(char::is_ascii_uppercase)
            && any(char::is_ascii_lowercase)
            && any(char::is_ascii_digit))
}

fn kept_as_written(value: Value, captures: &regex::Captures<'_>) -> bool {
    match value {
        Value::Assigned(group) => captures.get(group).is_some_and(|found| {
            let found = found.as_str().trim_end_matches(';');
            found.len() < 8 || is_code_reference(found)
        }),
        Value::FlagArgument(group) => captures.get(group).is_some_and(|found| {
            let found = found.as_str();
            is_code_reference(found)
                || found.starts_with(&['/', '.', '~'][..])
                || found
                    .chars()
                    .all(|c| c.is_ascii_digit() || c == ':' || c == '.')
        }),
        Value::Compound(name, between, value) => {
            let found = captures[value].trim_end_matches(';');
            found.len() < 8
                || found.starts_with(':')
                || found.starts_with("-----")
                || is_code_reference(found)
                || is_ordinary_under_compound_name(&captures[name], &captures[between], found)
        }
        Value::KeyLines => !are_key_lines(&captures[0]),
    }
}

fn apply(input: &str, rules: &[Rule]) -> String {
    let mut redacted = input.to_string();
    for rule in rules {
        if matches!(rule.value, Some(Value::KeyLines)) && !redacted.contains("PRIVATE KEY") {
            continue;
        }
        redacted = match rule.value {
            None => rule
                .pattern
                .replace_all(&redacted, rule.replacement)
                .into_owned(),
            Some(value) => rule
                .pattern
                .replace_all(&redacted, |captures: &regex::Captures<'_>| {
                    if kept_as_written(value, captures) {
                        captures[0].to_string()
                    } else {
                        let mut replaced = String::new();
                        captures.expand(rule.replacement, &mut replaced);
                        replaced
                    }
                })
                .into_owned(),
        };
    }
    redacted
}

/// Redact known credential shapes without changing unrelated text.
pub fn redact_secrets(input: &str) -> String {
    let redacted = apply(input, value_patterns());
    password_line_pattern()
        .replace_all(&redacted, "[REDACTED LINE]")
        .into_owned()
}

/// Redact credential values from tool output before it reaches the model, the
/// transcript, or the saved overflow file. Unlike [`redact_secrets`] this keeps
/// every line, so source code that merely mentions a password stays readable
/// while the values themselves do not survive.
pub fn redact_tool_output(input: &str) -> String {
    apply(input, value_patterns())
}

/// How many redaction placeholders `text` carries, the marks
/// [`redact_tool_output`] puts where a value was.
pub fn placeholder_count(text: &str) -> usize {
    placeholder_pattern().find_iter(text).count()
}

#[cfg(test)]
mod tests {
    use super::{placeholder_count, redact_secrets, redact_tool_output};

    #[test]
    fn ordinary_code_and_commands_reach_the_model_unchanged() {
        for line in [
            "RUN mkdir -p /app/data",
            "docker run -p 8080:80 nginx",
            "ssh -p 2222 user@host 'uptime'",
            "  -p 3000:3000 \\",
            "-p 8080:80",
            "task-management-application",
            "const slug = \"sk-dark-mode-toggle-button\";",
            "  token: process.env.API_TOKEN,",
            "let token = std::env::var(\"TOKEN\")?;",
            "  password: hashPassword(input),",
            "password = req.body.password;",
            "api_key = ${API_KEY}",
            "token: GITHUB_TOKEN_VALUE",
            "secret: boolean;",
            "sshpass -f ~/.pw ssh -p 2222 host",
            "mysql -h db -P 3306 -u root",
        ] {
            assert_eq!(redact_tool_output(line), line, "mangled: {line}");
        }
    }

    #[test]
    fn password_flags_of_programs_that_take_one_still_lose_their_value() {
        assert_eq!(
            redact_tool_output("mysqldump -u root -p s3cretpw app > dump.sql"),
            "mysqldump -u root -p [REDACTED] app > dump.sql"
        );
        assert_eq!(
            redact_tool_output("sshpass -p hunter22 ssh -p 2222 host"),
            "sshpass -p [REDACTED] ssh -p 2222 host"
        );
        assert_eq!(
            redact_tool_output("token: abcdef0123456789xyz,"),
            "token=[REDACTED],"
        );
        assert_eq!(
            redact_tool_output("ya29.a0AfH6SMBx3kq9 token = ya29.a0AfH6SMBx3kq9"),
            "ya29.a0AfH6SMBx3kq9 token=[REDACTED]"
        );
    }

    #[test]
    fn placeholders_are_counted_wherever_redaction_put_them() {
        let redacted = redact_tool_output(
            "OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz0123\napi_key = sk-test-secret\n",
        );
        assert_eq!(placeholder_count(&redacted), 2, "{redacted}");
        assert_eq!(placeholder_count("RUN mkdir -p /app/data"), 0);
        assert_eq!(placeholder_count("x [CREDENTIALS_REDACTED] y"), 1);
    }

    #[test]
    fn redacts_cross_provider_tokens_jwts_and_database_credentials() {
        let raw_secrets = [
            "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij",
            "AKIAIOSFODNN7EXAMPLE",
            "aws_secret_access_key=abcdefghijklmnopqrstuvwxyz0123456789ABCD",
            "AIzaSyA1234567890abcdefghijklmnopqrstuv",
            "gsk_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKL",
            "xai-abcdefghijklmnopqrstuvwxyz012345",
            "xoxb-1234567890-abcdefghijklmnop",
            "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
            "postgres://alice:hunter2@db.example.com:5432/app",
        ];
        let redacted = redact_secrets(&raw_secrets.join("\n"));

        for secret in raw_secrets {
            assert!(!redacted.contains(secret), "secret survived: {secret}");
        }
        for marker in [
            "[REDACTED_GITHUB_TOKEN]",
            "[REDACTED_AWS_KEY]",
            "[REDACTED_GOOGLE_KEY]",
            "[REDACTED_GROQ_KEY]",
            "[REDACTED_XAI_KEY]",
            "[REDACTED_SLACK_TOKEN]",
            "[REDACTED_JWT]",
            "[CREDENTIALS_REDACTED]",
        ] {
            assert!(redacted.contains(marker), "missing marker: {marker}");
        }
    }

    #[test]
    fn redacts_named_short_secrets_without_destroying_normal_text() {
        assert_eq!(
            redact_secrets("use api_key = sk-test-secret"),
            "use api_key=[REDACTED]"
        );
        assert_eq!(
            redact_secrets("ordinary project context"),
            "ordinary project context"
        );
    }

    #[test]
    fn tool_output_redacts_command_output_carrying_an_api_key() {
        let transcript = redact_tool_output(
            "Exit code: 0\nOPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz0123\nDATABASE_URL=postgres://alice:PLACEHOLDER@db.example.com:5432/app\n",
        );

        assert!(!transcript.contains("sk-proj-abcdefghijklmnopqrstuvwxyz0123"));
        assert!(!transcript.contains("PLACEHOLDER"));
        assert!(transcript.contains("[REDACTED_API_KEY]"));
        assert!(transcript.contains("[CREDENTIALS_REDACTED]"));
        assert!(transcript.starts_with("Exit code: 0\n"));
    }

    #[test]
    fn tool_output_redacts_a_git_remote_url_with_embedded_credentials() {
        let redacted =
            redact_tool_output("origin\thttps://agi:ghp_0123456789abcdefghijklmnopqrstuvwx@github.com/acme/app.git (push)");

        assert!(!redacted.contains("ghp_0123456789abcdefghijklmnopqrstuvwx"));
        assert!(redacted.contains("https://[CREDENTIALS_REDACTED]@github.com/acme/app.git"));
    }

    #[test]
    fn tool_output_keeps_source_code_that_only_mentions_secrets() {
        // The false-positive guard: a file read must survive intact when it
        // names a credential without carrying one.
        for line in [
            "interface Credentials { password: string; apiKey: string }",
            "const digest = sha256(password + salt);",
            "// rotate the api key every 90 days",
            "https://registry.example.com:8443/simple/index.html",
            "let checksum = \"9f2c4ae81b3d5f60a7c81e2d4b6f8a01\";",
        ] {
            assert_eq!(redact_tool_output(line), line, "mangled: {line}");
        }
    }

    #[test]
    fn a_hyphenated_word_is_not_a_password_flag() {
        for line in [
            "opened src/my-project/x",
            "raw-parallel-body",
            "--print-path /usr/bin",
            "fn handle_raw_parallel_body() -> Result<()>",
        ] {
            assert_eq!(redact_tool_output(line), line, "mangled: {line}");
            assert_eq!(redact_secrets(line), line, "mangled: {line}");
        }
    }

    /// The samples the extension's own redaction is tested with too, so what the
    /// agent reads and what a person attaches lose the same secrets.
    fn shared_samples(of: &str) -> Vec<(String, String, Vec<String>)> {
        let samples: serde_json::Value = serde_json::from_str(include_str!(
            "../../../packages/platform/utils/src/__fixtures__/secret-samples.json"
        ))
        .expect("shared samples");
        let joined = |parts: &serde_json::Value| {
            parts
                .as_array()
                .expect("parts")
                .iter()
                .map(|part| part.as_str().expect("part"))
                .collect::<String>()
        };
        samples[of]
            .as_array()
            .expect("samples")
            .iter()
            .map(|sample| {
                (
                    sample["name"].as_str().expect("name").to_string(),
                    joined(&sample["text"]),
                    sample["secrets"]
                        .as_array()
                        .map(|secrets| secrets.iter().map(joined).collect())
                        .unwrap_or_default(),
                )
            })
            .collect()
    }

    #[test]
    fn shared_secret_samples_lose_their_secrets() {
        let survived: Vec<String> = shared_samples("removed")
            .into_iter()
            .filter_map(|(name, text, secrets)| {
                let redacted = redact_tool_output(&text);
                secrets
                    .iter()
                    .any(|secret| redacted.contains(secret))
                    .then(|| format!("{name}: {redacted}"))
            })
            .collect();
        assert!(survived.is_empty(), "{survived:#?}");
    }

    #[test]
    fn shared_ordinary_samples_stay_as_they_are() {
        let changed: Vec<String> = shared_samples("kept")
            .into_iter()
            .filter_map(|(name, text, _)| {
                let redacted = redact_tool_output(&text);
                (redacted != text).then(|| format!("{name}: {redacted}"))
            })
            .collect();
        assert!(changed.is_empty(), "{changed:#?}");
    }

    fn marker(side: &str, kind: &str) -> String {
        format!("-----{side} {kind}PRIVATE KEY-----")
    }

    fn key_lines(count: usize, last: &str) -> String {
        let mut lines: Vec<String> = (0..count).map(|n| format!("{n}aB+").repeat(16)).collect();
        lines.push(last.to_string());
        lines.join("\n")
    }

    #[test]
    fn a_private_key_cut_at_either_side_loses_what_is_left_of_it() {
        let body = key_lines(6, "Zm9vYmFy==");
        for kind in ["RSA ", "EC ", "OPENSSH ", ""] {
            let (begin, end) = (marker("BEGIN", kind), marker("END", kind));
            assert_eq!(
                redact_tool_output(&format!("{body}\n{end}\nnext line")),
                "[REDACTED_PRIVATE_KEY]\nnext line"
            );
            assert_eq!(
                redact_tool_output(&format!("before\n{begin}\n{body}\n$ next command")),
                "before\n[REDACTED_PRIVATE_KEY]\n$ next command"
            );
            let whole = format!("{begin}\n{body}\n{end}");
            assert_eq!(
                redact_tool_output(&format!("{body}\n{end}\n{whole}\ndone")),
                "[REDACTED_PRIVATE_KEY]\n[REDACTED_PRIVATE_KEY]\ndone"
            );
        }
        let end = marker("END", "");
        assert_eq!(
            redact_tool_output(&format!("Zm9vYmFy==\n{end}")),
            "[REDACTED_PRIVATE_KEY]",
            "only the short last line was left"
        );
        assert_eq!(
            redact_tool_output(&format!(
                "log | {}\nlog | {end}\nok",
                body.replace('\n', "\nlog | ")
            )),
            "[REDACTED_PRIVATE_KEY]\nok"
        );
        assert_eq!(
            redact_tool_output(&format!("{}\\n{end}\\n\"}}", body.replace('\n', "\\n"))),
            "[REDACTED_PRIVATE_KEY]\\n\"}"
        );
    }

    #[test]
    fn code_that_names_a_key_marker_stays_readable() {
        for side in ["BEGIN", "END"] {
            let marker = marker(side, "RSA ");
            let code = format!(
                "fn is_key(text: &str) -> bool {{\n    text.contains(\"{marker}\")\n}}\nlet x = 1;"
            );
            assert_eq!(redact_tool_output(&code), code);
            let script = format!("if ready; then\nfi\necho \"{marker}\" >> key.pem\n");
            assert_eq!(redact_tool_output(&script), script);
        }
    }

    #[test]
    fn a_standalone_password_flag_loses_its_value() {
        assert_eq!(
            redact_tool_output("mysql -u root -p hunter2"),
            "mysql -u root -p [REDACTED]"
        );
        assert_eq!(redact_tool_output("-p hunter2"), "-p [REDACTED]");
        assert_eq!(
            redact_tool_output("curl --password=hunter2 https://example.com"),
            "curl --password=[REDACTED] https://example.com"
        );
        assert_eq!(
            redact_tool_output("curl --password hunter2"),
            "curl --password [REDACTED]"
        );
    }

    #[test]
    fn tool_output_redacts_camel_case_secret_keys_in_json_and_assignments() {
        let json = r#"{"trigger":{"id":"t-1"},"signingSecret":"whsec_0a1b2c3d4e5f6a7b","verificationCode":"a1b2c3d4e5f6","clientSecret":"cs_live_1234567890","refreshToken":"rt-abcdefgh12345678"}"#;
        let redacted = redact_tool_output(json);
        for secret in [
            "whsec_0a1b2c3d4e5f6a7b",
            "a1b2c3d4e5f6",
            "cs_live_1234567890",
            "rt-abcdefgh12345678",
        ] {
            assert!(
                !redacted.contains(secret),
                "secret survived: {secret} in {redacted}"
            );
        }
        assert!(
            redacted.contains(r#""signingSecret":"[REDACTED]""#),
            "{redacted}"
        );
        assert!(redacted.contains(r#""trigger":{"id":"t-1"}"#), "{redacted}");
        assert_eq!(
            redact_tool_output("accessToken = abcdef0123456789"),
            "accessToken=[REDACTED]"
        );
    }

    #[test]
    fn camel_case_type_declarations_are_not_secrets() {
        for line in [
            "  signingSecret: string | null;",
            "interface Session { accessToken: string }",
            "const verificationCode = code;",
        ] {
            assert_eq!(redact_tool_output(line), line, "mangled: {line}");
        }
    }

    #[test]
    fn only_the_log_strength_blanks_whole_password_lines() {
        let line = "const digest = sha256(password + salt);";
        assert_eq!(redact_secrets(line), "[REDACTED LINE]");
        assert_eq!(redact_tool_output(line), line);
    }
}
