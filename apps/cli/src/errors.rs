use agiworkforce_llm::StreamFailureDetail;
use agiworkforce_protocol::agent_events::{
    LocalContextRemedy, LocalContextState, LocalContextStatus,
};
use agiworkforce_protocol::developer_session::{TurnFailure, TurnFailureAction, TurnFailureCode};
use agiworkforce_protocol::error::AgiworkforceErr;
use regex::Regex;
use std::fmt;
use std::sync::LazyLock;
use std::time::Duration;

// ---------------------------------------------------------------------------
// Context overflow detection, 17 regex patterns covering every major provider
// ---------------------------------------------------------------------------

/// Compiled regex patterns that detect context/token overflow errors across
/// all major LLM providers. Each pattern is case-insensitive.
///
/// Sources:
/// - Anthropic: "prompt is too long"
/// - AWS Bedrock: "input is too long"
/// - OpenAI: "exceeds the context window"
/// - Google Gemini: "input token count.*exceeds"
/// - xAI (Grok): "maximum prompt length"
/// - Groq: "reduce the length of the messages"
/// - OpenRouter / DeepSeek: "maximum context length is N tokens"
/// - GitHub Copilot: "exceeds the limit"
/// - llama.cpp: "exceeds the available context size"
/// - LM Studio: "greater than the context length"
/// - MiniMax: "context window exceeds limit"
/// - Kimi / Moonshot: "exceeded model token limit"
/// - Generic: "context.?length.?exceeded"
/// - HTTP 413: "request entity too large"
/// - Generic token patterns: "token limit exceeded", "too many tokens"
/// - Cohere: "total number of tokens.*exceeded"
static OVERFLOW_PATTERNS: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    let patterns = [
        r"(?i)prompt is too long",
        r"(?i)input is too long",
        r"(?i)exceeds the context window",
        r"(?i)input token count.*exceeds",
        r"(?i)maximum prompt length",
        r"(?i)reduce the length of the messages",
        r"(?i)maximum context length is \d+ tokens",
        r"(?i)exceeds the limit",
        r"(?i)exceeds the available context size",
        r"(?i)greater than the context length",
        r"(?i)context window exceeds limit",
        r"(?i)exceeded model token limit",
        r"(?i)context.?length.?exceeded",
        r"(?i)request entity too large",
        r"(?i)token limit exceeded",
        r"(?i)too many tokens",
        r"(?i)total number of tokens.*exceeded",
    ];
    patterns
        .iter()
        .map(|p| Regex::new(p).expect("invalid overflow pattern regex"))
        .collect()
});

/// Returns `true` if `message` matches any known context-overflow error string
/// from the 17 provider-specific patterns compiled above.
#[allow(dead_code)]
pub fn detect_context_overflow(message: &str) -> bool {
    OVERFLOW_PATTERNS.iter().any(|pat| pat.is_match(message))
}

// ---------------------------------------------------------------------------
// Error enum
// ---------------------------------------------------------------------------

/// Why a generation produced no turn worth delivering.
///
/// Each member owns its own two sentences: what happened, then the one next
/// move. They are the sentences the web and the extension already show for the
/// same three outcomes, so a reader who meets one in the terminal and again in
/// an editor is told the same thing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IncompleteTurnCause {
    /// Nothing came back: no text and no tool call.
    NoResponse,
    /// The provider's safety layer stopped the response.
    RefusedBySafety,
    /// The answer was cut at the model's output limit.
    OutputLimitReached,
    /// The stream closed before the provider said the answer was finished.
    StreamEndedEarly,
    /// The turn used every tool round it may take with work still to do.
    StepLimitReached,
}

impl IncompleteTurnCause {
    /// What happened, as one sentence with no provider text in it.
    pub fn summary(self) -> &'static str {
        match self {
            Self::NoResponse => "The model returned no response for this turn.",
            Self::RefusedBySafety => "The safety system stopped this response.",
            Self::OutputLimitReached => {
                "The answer reached this model's maximum length and stopped there."
            }
            Self::StreamEndedEarly => "The connection closed before the answer finished.",
            Self::StepLimitReached => "This turn reached its step limit before the work was done.",
        }
    }

    /// The one next move.
    pub fn next_move(self) -> &'static str {
        match self {
            Self::NoResponse => "Send it again, or rephrase your message.",
            Self::RefusedBySafety => "Rephrase the request and send it again.",
            Self::OutputLimitReached => "Ask for a shorter answer, or split the request.",
            Self::StreamEndedEarly => "Send it again to get the whole answer.",
            Self::StepLimitReached => "Say \"continue\" to go on from here.",
        }
    }

    /// Both sentences, for a surface that shows one line beside a delivered
    /// answer rather than an error and a hint on separate lines.
    pub fn notice(self) -> String {
        format!("{} {}", self.summary(), self.next_move())
    }

    /// Stable, machine-readable kind for `--json` and `--json-events`.
    pub fn kind(self) -> &'static str {
        match self {
            Self::NoResponse => "empty_response",
            Self::RefusedBySafety => "refused_by_safety",
            Self::OutputLimitReached => "output_limit_reached",
            Self::StreamEndedEarly => "stream_ended_early",
            Self::StepLimitReached => "step_limit_reached",
        }
    }

    /// The qualification a machine-readable record keeps beside a delivered answer.
    pub fn receipt(self) -> serde_json::Value {
        serde_json::json!({
            "kind": self.kind(),
            "message": self.summary(),
            "hint": self.next_move(),
        })
    }

    /// The protocol's own member for this outcome. Retryability and the action
    /// a surface offers are read from there, never decided a second time here.
    pub fn code(self) -> TurnFailureCode {
        match self {
            Self::NoResponse => TurnFailureCode::ProviderUnavailable,
            Self::RefusedBySafety => TurnFailureCode::RefusedBySafety,
            Self::OutputLimitReached => TurnFailureCode::OutputLimitReached,
            Self::StreamEndedEarly => TurnFailureCode::StreamInterrupted,
            Self::StepLimitReached => TurnFailureCode::Interrupted,
        }
    }
}

/// Structured error types for the CLI.
///
/// Replaces ad-hoc `anyhow::bail!` calls with typed, matchable errors that
/// carry enough context for user-friendly messages and retry logic.
#[derive(Debug)]
#[allow(dead_code)]
pub enum CliError {
    /// API-level errors from LLM providers (HTTP status, response body).
    Api {
        provider: String,
        status: u16,
        message: String,
    },
    /// Authentication failures where a credential exists and was rejected:
    /// expired, revoked, wrong key.
    Auth { provider: String, message: String },
    /// No credential exists for the route at all.
    ///
    /// Separate from [`CliError::Auth`] because the remedy is different and a
    /// client has to be able to tell them apart: nothing can be refreshed, the
    /// user has to sign in or set a key for the first time.
    AuthMissing { provider: String, message: String },
    /// Configuration errors (missing config, parse failure).
    Config { message: String },
    /// Tool execution errors (tool not found, execution failed).
    Tool { tool_name: String, message: String },
    /// Network errors (connection refused, timeout, DNS).
    Network { url: String, message: String },
    /// Context window overflow (too many tokens for model).
    ContextOverflow {
        model: String,
        token_count: usize,
        limit: usize,
    },
    /// A request longer than a model on this machine was loaded for.
    LocalContextOverflow(LocalOverflow),
    /// Rate limiting from provider.
    RateLimited {
        provider: String,
        retry_after: Option<u64>,
    },
    /// SSE/streaming errors (mid-stream disconnect, malformed chunks).
    StreamError {
        provider: String,
        message: String,
        is_retryable: bool,
        /// The code, stated wait and reference the gateway sent, when it did.
        detail: StreamFailureDetail,
    },
    /// No AGI Workforce session, and no other route can run the model.
    AccountSignedOut { model: String },
    /// Signed in, but the account's plan does not include the model.
    PlanExcludesModel {
        model: String,
        tier: String,
        alternative_model: Option<String>,
    },
    /// On the plan, but the hosted list withholds the model right now.
    ModelUnavailable { model: String },
    /// A managed route the plan must clear before anything leaves this machine,
    /// and the plan could not be read. The turn loop does not retry it on its
    /// own, but a send the person makes again asks the server for the plan
    /// again, so a client that offers a retry offers one that can work.
    PlanUnreadable { message: String },
    /// The session ended and the account service failed when asked to renew it.
    /// The message is the whole of what a person is told.
    SignInUnavailable { message: String },
    /// The account's plan was read, and it is one this build does not know, on
    /// a route that may not leave the machine until the plan is known to run
    /// it. Waiting on a connection changes nothing; a newer build does.
    PlanNotRecognised { message: String },
    /// AGI Workforce managed-cloud paywall. Either the tier cap was reached
    /// (HTTP 429 + `{"kind":"paywall", "feature":..., "requiredTier":..., "reason":...}`
    /// from `api/llm/v1/chat/completions`), or the plan does not include a
    /// capability the request needs, in which case `feature` is that
    /// billing-catalog capability, such as
    /// [`crate::plans::DEVELOPER_SURFACES`]. Exit code 78 (EX_CONFIG per
    /// sysexits.h, "configuration error requiring user action").
    Paywall {
        feature: String,
        required_tier: String,
        reason: String,
    },
    UsageLimit {
        code: String,
        message: String,
        recovery_href: Option<String>,
        retry_after: Option<u64>,
        resets_in: Option<String>,
        resets_at: Option<String>,
        alternative_model: Option<String>,
    },
    /// The AGI account itself is locked, mid-recovery, suspended or deleted.
    /// Every route and model answers the same, so nothing is retried, rotated
    /// to another model or answered with a fresh sign-in: the account is
    /// restored on the web, at the page the refusal names.
    AccountUnavailable(crate::account_refusal::AccountRefusal),
    /// The provider answered and the turn still has nothing to deliver: no
    /// text and no tool calls, a response its safety layer stopped, or an
    /// answer cut at the model's output limit before any of it arrived.
    IncompleteTurn {
        provider: String,
        cause: IncompleteTurnCause,
    },
    /// The deployment no longer answers the contract version this build sends.
    /// Nothing about the request is wrong, so it is not an API failure: the
    /// binary is the thing that is out of date.
    ClientUpdateRequired {
        message: Option<String>,
        minimum_api_version: Option<String>,
    },
}

/// What a non-zero exit tells a script. The values are `sysexits.h`, so a
/// shell that already reads those reads these, and every class is distinct:
/// an expired credential and an unreachable host are not the same failure and
/// a caller must be able to branch on which it got.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExitClass {
    Failure,
    DataError,
    Unavailable,
    TemporaryFailure,
    ProtocolTooOld,
    NoPermission,
    Configuration,
}

impl ExitClass {
    pub const ALL: &'static [ExitClass] = &[
        Self::Failure,
        Self::DataError,
        Self::Unavailable,
        Self::TemporaryFailure,
        Self::ProtocolTooOld,
        Self::NoPermission,
        Self::Configuration,
    ];

    /// Exit status of the process. `2` is never used: it is what the argument
    /// parser exits with, and a usage mistake must stay distinguishable from
    /// anything the command itself decided.
    pub fn code(self) -> i32 {
        match self {
            Self::Failure => 1,
            Self::DataError => 65,
            Self::Unavailable => 69,
            Self::TemporaryFailure => 75,
            Self::ProtocolTooOld => 76,
            Self::NoPermission => 77,
            Self::Configuration => 78,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Failure => "the command failed",
            Self::DataError => "the input the command was given cannot be used",
            Self::Unavailable => "a service the command needs did not answer",
            Self::TemporaryFailure => "the same command may succeed later",
            Self::ProtocolTooOld => "this build is older than the deployment answers",
            Self::NoPermission => "the account is not signed in or not permitted",
            Self::Configuration => "something the user configured has to change",
        }
    }
}

/// The status the argument parser exits with. Reserved, never a class of ours.
pub const USAGE_EXIT_CODE: i32 = 2;

// ---------------------------------------------------------------------------
// Display, user-facing messages
// ---------------------------------------------------------------------------

/// Text a provider or gateway chose, made safe to print: its message reaches
/// the terminal through every error path, so the strip happens where the
/// message is written out rather than at each caller.
fn remote_text(text: &str) -> std::borrow::Cow<'_, str> {
    crate::terminal_text::sanitize_terminal_text(text)
}

/// What a turn says when it has no AGI credential for this server and no
/// provider key. A sign-in held for another server is named as such: telling
/// the person they have no session would send them to sign in again needlessly.
fn account_signed_out_text(model: &str, mismatch: Option<(String, String)>) -> String {
    let model = crate::model_catalog::display_name(model);
    match mismatch {
        Some((signed_in, using)) => format!(
            "{} No provider key for '{model}' is set either.",
            crate::auth::other_deployment_message(&signed_in, &using)
        ),
        None => format!("No AGI session, and no provider key for '{model}'."),
    }
}

impl fmt::Display for CliError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CliError::Api {
                provider,
                status,
                message,
            } => write!(
                f,
                "[{}] API error (HTTP {}): {}",
                provider,
                status,
                remote_text(message)
            ),
            CliError::Auth { provider, message } => {
                write!(
                    f,
                    "[{}] Authentication failed: {}",
                    provider,
                    remote_text(message)
                )
            }
            CliError::AuthMissing { provider, message } => {
                write!(
                    f,
                    "[{}] Authentication failed: {}",
                    provider,
                    remote_text(message)
                )
            }
            CliError::Config { message } => write!(f, "Configuration error: {}", message),
            CliError::IncompleteTurn { provider, cause } => {
                write!(f, "[{}] {}", provider, cause.summary())
            }
            CliError::ClientUpdateRequired {
                message,
                minimum_api_version,
            } => {
                f.write_str("Update the AGI CLI to continue: this build speaks API contract ")?;
                f.write_str(crate::cloud::handshake::API_CONTRACT_VERSION)?;
                match minimum_api_version {
                    Some(minimum) => write!(f, " and the deployment answers {minimum} or newer.")?,
                    None => f.write_str(" and the deployment no longer answers it.")?,
                }
                match message {
                    Some(message) => write!(f, " {}", remote_text(message)),
                    None => Ok(()),
                }
            }
            CliError::Tool { tool_name, message } => {
                write!(f, "Tool '{}' failed: {}", tool_name, message)
            }
            CliError::Network { url, message } => {
                write!(
                    f,
                    "Network error ({}): {}",
                    remote_text(url),
                    remote_text(message)
                )
            }
            CliError::PlanUnreadable { message }
            | CliError::PlanNotRecognised { message }
            | CliError::SignInUnavailable { message } => f.write_str(&remote_text(message)),
            CliError::ContextOverflow {
                model,
                token_count,
                limit,
            } => match (*token_count, *limit) {
                (0, 0) => write!(f, "Context overflow for model '{}'", model),
                (0, limit) => write!(
                    f,
                    "Context overflow for model '{}': the request exceeds its {} token window",
                    model, limit
                ),
                (token_count, limit) => write!(
                    f,
                    "Context overflow for model '{}': {} tokens exceeds limit of {}",
                    model, token_count, limit
                ),
            },
            CliError::LocalContextOverflow(overflow) => f.write_str(&overflow.sentence()),
            CliError::RateLimited { provider, .. } => {
                write!(f, "[{}] {}", provider, self.detail())
            }
            CliError::StreamError {
                provider, message, ..
            } => {
                write!(f, "[{}] Stream error: {}", provider, remote_text(message))
            }
            CliError::AccountSignedOut { model } => f.write_str(&account_signed_out_text(
                model,
                crate::tier_cache::grant_deployment_mismatch(),
            )),
            CliError::PlanExcludesModel { model, tier, .. } => {
                write!(
                    f,
                    "Your {} plan does not include '{}', and no provider key for it is set.",
                    tier,
                    crate::model_catalog::display_name(model)
                )
            }
            CliError::ModelUnavailable { model } => {
                write!(
                    f,
                    "'{}' is unavailable on your plan right now.",
                    crate::model_catalog::display_name(model)
                )
            }
            // A plan that lacks the capability is not a spent quota: the
            // sentence is the refusal itself, and the remedy is in `hint`.
            CliError::Paywall {
                feature, reason, ..
            } if feature == crate::plans::DEVELOPER_SURFACES => {
                if reason.trim().is_empty() {
                    f.write_str(&crate::plans::plan_lacks_capability(None, feature))
                } else {
                    f.write_str(&remote_text(reason))
                }
            }
            CliError::Paywall {
                feature,
                required_tier,
                reason,
            } => {
                write!(
                    f,
                    "Cloud chat requires the {} plan. Reason: {}\nPlans and availability: {}?from=cli-paywall&tier={}&feature={}",
                    remote_text(&crate::plans::plan_label(required_tier)),
                    remote_text(reason),
                    crate::usage_summary::web_link(crate::usage_summary::PRICING_PATH),
                    urlencoding::encode(required_tier),
                    urlencoding::encode(feature),
                )
            }
            CliError::UsageLimit { message, .. } => f.write_str(&remote_text(message)),
            CliError::AccountUnavailable(refusal) => f.write_str(&refusal.render()),
        }
    }
}

impl CliError {
    /// The failure as one sentence without the terminal's provider prefix; a
    /// client shows it beside the provider the failure names.
    pub fn detail(&self) -> String {
        match self {
            CliError::Api { message, .. }
            | CliError::Auth { message, .. }
            | CliError::AuthMissing { message, .. }
            | CliError::StreamError { message, .. } => message.clone(),
            CliError::IncompleteTurn { cause, .. } => cause.summary().to_string(),
            CliError::RateLimited { retry_after, .. } => match retry_after {
                Some(secs) => format!("Rate limited, retry after {secs}s"),
                None => "Rate limited, please wait before retrying".to_string(),
            },
            other => other.to_string(),
        }
    }
}

impl std::error::Error for CliError {}

/// The error and its remedy for a terminal; other surfaces take the remedy
/// from the failure's action instead.
pub fn terminal_text(error: &anyhow::Error) -> String {
    let text = remote_text(&format!("{error:#}")).into_owned();
    match cli_cause(error) {
        Some(cli) => format!("{text}\n{}", cli.hint()),
        None => text,
    }
}

/// The `--json` result for a failed turn, with the typed kind and the remedy
/// beside the text so a script reads them without parsing prose.
pub fn result_error_json(error: &anyhow::Error) -> serde_json::Value {
    let cli = cli_cause(error);
    let failure = cli.map(CliError::turn_failure);
    serde_json::json!({
        "type": "result",
        "is_error": true,
        "error": format!("{error:#}"),
        "kind": cli.map(CliError::kind),
        "hint": cli.map(CliError::hint),
        // The same two facts every other surface shows, where a script reads
        // them instead of parsing them back out of the sentence.
        "retry_after_seconds": failure.as_ref().and_then(|failure| failure.retry_after_seconds),
        // When a spent allowance comes back, as the server stated it; the hint
        // says it in words, this is the same fact for a script.
        "resets_at": failure.as_ref().and_then(|failure| failure.resets_at.clone()),
        "reference": engine_cause(error)
            .and_then(AgiworkforceErr::request_id)
            .or_else(|| failure.as_ref().and_then(|failure| failure.request_id.as_deref())),
    })
}

pub(crate) fn cli_cause(error: &anyhow::Error) -> Option<&CliError> {
    error
        .chain()
        .find_map(|cause| cause.downcast_ref::<CliError>())
}

/// The shared engine's own error, when one is in the chain. It carries the
/// reference the CLI's own error type never had.
fn engine_cause(error: &anyhow::Error) -> Option<&AgiworkforceErr> {
    error
        .chain()
        .find_map(|cause| cause.downcast_ref::<AgiworkforceErr>())
}

// ---------------------------------------------------------------------------
// Deterministic error classification, for `--json-events` and CI
// ---------------------------------------------------------------------------

/// `agi login <provider>` for these opens a vendor subscription sign-in rather
/// than an API-key prompt, which is a founder decision still open, so no copy
/// may send a user there.
pub fn login_opens_vendor_subscription(provider: &str) -> bool {
    matches!(provider, "openai" | "anthropic")
}

impl CliError {
    /// Stable, machine-readable kind. Never localized, never reformatted; safe
    /// to grep, `jq -r '.kind'`, and pattern-match in CI runbooks.
    pub fn kind(&self) -> &'static str {
        match self {
            CliError::Api { status, .. } if (500..600).contains(status) => "api_server_error",
            CliError::Api { .. } => "api_http_error",
            CliError::Auth { .. } => "auth_expired",
            CliError::AuthMissing { .. } => "auth_missing",
            CliError::Config { .. } => "config_invalid",
            CliError::IncompleteTurn { cause, .. } => cause.kind(),
            CliError::ClientUpdateRequired { .. } => "client_update_required",
            CliError::Tool { .. } => "tool_failed",
            CliError::Network { .. } => "network",
            CliError::PlanUnreadable { .. } => "plan_unreadable",
            CliError::PlanNotRecognised { .. } => "plan_not_recognised",
            CliError::SignInUnavailable { .. } => "sign_in_unavailable",
            CliError::ContextOverflow { .. } | CliError::LocalContextOverflow(_) => {
                "context_overflow"
            }
            CliError::RateLimited { .. } => "api_rate_limit",
            CliError::StreamError { .. } => "stream_disconnect",
            CliError::AccountSignedOut { .. } => "account_signed_out",
            CliError::PlanExcludesModel { .. } => "plan_excludes_model",
            CliError::ModelUnavailable { .. } => "model_unavailable",
            CliError::Paywall { .. } => "paywall",
            CliError::UsageLimit { .. } => "usage_limit",
            CliError::AccountUnavailable(_) => "account_unavailable",
        }
    }

    /// Actionable runbook hint for the user. One sentence, imperative voice,
    /// always present. No "please" or vague language, we tell the user
    /// exactly what to try next.
    pub fn hint(&self) -> String {
        match self {
            CliError::Api { provider, status: 403, .. }
                if provider == crate::models::provider_name(&crate::models::Provider::ManagedCloud) =>
            {
                "Review the plan or workspace policy named in the server's refusal before trying again.".to_string()
            }
            CliError::Api {
                provider, status, ..
            } if (500..600).contains(status)
                && provider
                    == crate::models::provider_name(&crate::models::Provider::ManagedCloud) =>
            {
                "Pick another model with `agi models list`, or try again later.".to_string()
            }
            CliError::Api {
                provider, status, ..
            } if (500..600).contains(status) => format!(
                "{provider} returned HTTP {status}. Retry the request, or run again with \
                 `--fallback-model <model>`."
            ),
            CliError::Api {
                provider,
                status: 404,
                ..
            } => format!(
                "{provider} does not offer this model to your account. Pick another with \
                 `/model` or `agi models list`."
            ),
            CliError::Api {
                provider, status, ..
            } => format!(
                "{provider} rejected the request with HTTP {status}. Check `agi \
                 auth-status` and the request payload for invalid fields."
            ),
            CliError::Auth { provider, .. }
                if provider == crate::models::provider_name(&crate::models::Provider::ManagedCloud) =>
            {
                "Run `agi login` to sign in to your AGI account again.".to_string()
            }
            CliError::Auth { provider, .. } => format!(
                "Run `agi login {provider}` to refresh credentials, or set the \
                 corresponding API key environment variable."
            ),
            CliError::AuthMissing { provider, .. } => {
                if provider == crate::models::provider_name(&crate::models::Provider::ManagedCloud)
                {
                    "Run `agi login` to use your AGI plan.".to_string()
                } else if login_opens_vendor_subscription(provider) {
                    format!(
                        "Run `agi login` to use your AGI plan, or set the \
                         {provider} API key environment variable to use your own key."
                    )
                } else {
                    format!(
                        "Run `agi login` to use your AGI plan, or run \
                         `agi login {provider}` to use your own key."
                    )
                }
            }
            CliError::Config { .. } => {
                "Run `agi init` to regenerate the default config, or fix the indicated \
                 file path manually."
                    .to_string()
            }
            CliError::IncompleteTurn { cause, .. } => cause.next_move().to_string(),
            CliError::ClientUpdateRequired { .. } => {
                "Run `agi update --install` to install a build this deployment still answers.".to_string()
            }
            CliError::Tool { tool_name, .. } => format!(
                "Tool `{tool_name}` failed. Run `agi execpolicy` to see allowed commands \
                 and re-prompt with the corrected invocation."
            ),
            CliError::Network { .. } => "Check your network connection and retry. If a corporate \
                                         proxy is required, set `HTTPS_PROXY` and re-run."
                .to_string(),
            CliError::PlanUnreadable { .. } => {
                "Check your network connection, then send the message again.".to_string()
            }
            CliError::SignInUnavailable { .. } => {
                "Run `agi models list` to see the models you can use now.".to_string()
            }
            CliError::PlanNotRecognised { .. } => {
                "Run `agi update --install` to install the latest build, then send the message again."
                    .to_string()
            }
            CliError::ContextOverflow { model, .. } => format!(
                "Context exceeded for `{model}`. Try `/compact` to summarize history, or switch \
                 to a model with a larger context window."
            ),
            CliError::LocalContextOverflow(overflow) => overflow.context.remedy_text(),
            CliError::RateLimited {
                provider,
                retry_after,
            } => match retry_after {
                Some(secs) => format!(
                    "{provider} is rate-limiting. Wait {secs}s, or run again with \
                     `--fallback-model <model>`."
                ),
                None => format!(
                    "{provider} is rate-limiting. Run again with `--fallback-model <model>`, \
                     or wait and retry."
                ),
            },
            CliError::StreamError {
                is_retryable,
                detail,
                ..
            } => stream_failure_hint(*is_retryable, detail),
            CliError::AccountSignedOut { .. } => format!(
                "Run `agi login` to use your AGI plan, set the provider's own key, or {LOCAL_MODE_OFFER}."
            ),
            CliError::PlanExcludesModel {
                alternative_model, ..
            } => match alternative_model {
                Some(model) => format!(
                    "Choose a model your plan includes, such as {} (`--model {model}`), or set \
                     that provider's own key. Run `agi plans` to see what each plan includes. \
                     {}",
                    crate::model_catalog::display_name(model),
                    plans_and_availability()
                ),
                None => format!(
                    "Choose a model your plan includes, or set that provider's own key. Run \
                     `agi plans` to see what each plan includes. {}",
                    plans_and_availability()
                ),
            },
            CliError::ModelUnavailable { model } => match plan_alternative(model) {
                Some(alternative) => format!(
                    "Switch to {} with `/model {alternative}` (or `--model {alternative}`), or try \
                     again shortly; `agi models list` shows what is available now.",
                    crate::model_catalog::display_name(&alternative)
                ),
                None => "Choose another model, or try again shortly; `agi models list` shows \
                         what is available now."
                    .to_string(),
            },
            CliError::Paywall { feature, .. } if feature == crate::plans::DEVELOPER_SURFACES => {
                format!(
                    "Switch to your own provider key with `--provider <name>`, or \
                     {LOCAL_MODE_OFFER}. Run `agi plans` to see what each plan includes. {}",
                    plans_and_availability()
                )
            }
            CliError::Paywall { .. } => format!(
                "{} Run `agi plans` to see what each plan includes. {}",
                paywall_first_step(usage_screen_names_reset()),
                plans_and_availability()
            ),
            CliError::AccountUnavailable(_) => ACCOUNT_UNAVAILABLE_HINT.to_string(),
            quota if quota.is_spent_provider_quota() => {
                "The provider says this account's quota or billing is used up, so sending \
                 it again fails the same way. Add credit or raise the limit with the \
                 provider, or switch with `--provider <name>` or `--fallback-model <model>`."
                    .to_string()
            }
            CliError::UsageLimit {
                code,
                recovery_href,
                ..
            } if code == USAGE_CREDITS_SPENT_CODE => credits_spent_hint(recovery_href.as_deref()),
            CliError::UsageLimit {
                recovery_href,
                resets_in,
                alternative_model,
                ..
            } => usage_limit_hint(
                recovery_href.as_deref(),
                resets_in.as_deref(),
                alternative_model.as_deref(),
            ),
        }
    }
}

fn plan_alternative(unavailable: &str) -> Option<String> {
    crate::models::gateway_models::cached_picker_models()
        .into_iter()
        .map(|model| model.id)
        .find(|id| id != unavailable)
        .or_else(|| {
            crate::tier_cache::read_tier_cache()
                .and_then(|cached| crate::model_catalog::open_model_for_tier(&cached.tier))
                .filter(|id| id != unavailable)
        })
}

/// Whether `agi usage` can say when a limit resets. A Free account's usage
/// screen is Upgrade-only (D-2026-12-02-06), so for one the hint does not send
/// the user there.
fn usage_screen_names_reset() -> bool {
    !crate::usage_summary::cached_account_is_free()
}

fn paywall_first_step(usage_names_reset: bool) -> &'static str {
    if usage_names_reset {
        "Run `agi usage` to see when the limit resets, or switch to your own provider key with \
         `--provider <name>`."
    } else {
        "Switch to your own provider key with `--provider <name>`."
    }
}

fn reset_sentence(resets_in: Option<&str>, usage_names_reset: bool) -> String {
    match resets_in {
        Some(resets_in) => format!("It resets in {resets_in}."),
        None if usage_names_reset => "Run `agi usage` to see when it resets.".to_string(),
        None => "It resets automatically.".to_string(),
    }
}

/// The code for bought credits that do not cover a turn. No wait restores
/// them, so the hint names no reset.
const USAGE_CREDITS_SPENT_CODE: &str = "usage_credits_spent";

fn credits_spent_hint(recovery_href: Option<&str>) -> String {
    let href = recovery_href.unwrap_or(crate::usage_summary::BILLING_PATH);
    format!(
        "Your credits are used up. Buy more in your browser at {}, or choose a model your plan includes with `/model` or `--model <model>`.",
        crate::usage_summary::recovery_link(href)
    )
}

fn usage_limit_hint(
    recovery_href: Option<&str>,
    resets_in: Option<&str>,
    alternative_model: Option<&str>,
) -> String {
    usage_limit_hint_for(
        recovery_href,
        resets_in,
        alternative_model,
        usage_screen_names_reset(),
    )
}

fn usage_limit_hint_for(
    recovery_href: Option<&str>,
    resets_in: Option<&str>,
    alternative_model: Option<&str>,
    usage_names_reset: bool,
) -> String {
    let mut sentences = vec![reset_sentence(resets_in, usage_names_reset)];
    if let Some(model) = alternative_model {
        sentences.push(format!(
            "Your plan also includes {}, which this limit does not cover: switch with `/model {model}` or `--model {model}`.",
            crate::model_catalog::display_name(model)
        ));
    }
    if let Some(href) = recovery_href {
        sentences.push(crate::usage_summary::recovery_sentence(href));
    }
    sentences.join(" ")
}

// ---------------------------------------------------------------------------
// Conversions
// ---------------------------------------------------------------------------

// `CliError` implements `std::error::Error + Send + Sync + 'static`, so
// anyhow's blanket `impl<E: StdError + Send + Sync + 'static> From<E> for
// anyhow::Error` already provides `anyhow::Error::from(cli_err)` and the `?`
// operator in `Result<T, anyhow::Error>` contexts.  No explicit `From` impl
// is needed (and would conflict with the blanket impl).

// ---------------------------------------------------------------------------
// Constructors
// ---------------------------------------------------------------------------

#[allow(dead_code)]
impl CliError {
    /// Create an API error.
    pub fn api(provider: impl Into<String>, status: u16, message: impl Into<String>) -> Self {
        CliError::Api {
            provider: provider.into(),
            status,
            message: message.into(),
        }
    }

    /// Create an authentication error for a credential that was rejected.
    pub fn auth(provider: impl Into<String>, message: impl Into<String>) -> Self {
        CliError::Auth {
            provider: provider.into(),
            message: message.into(),
        }
    }

    /// Create an authentication error for a route with no credential at all.
    pub fn auth_missing(provider: impl Into<String>, message: impl Into<String>) -> Self {
        CliError::AuthMissing {
            provider: provider.into(),
            message: message.into(),
        }
    }

    /// Create a configuration error.
    pub fn config(message: impl Into<String>) -> Self {
        CliError::Config {
            message: message.into(),
        }
    }

    /// Create a tool execution error.
    pub fn tool(tool_name: impl Into<String>, message: impl Into<String>) -> Self {
        CliError::Tool {
            tool_name: tool_name.into(),
            message: message.into(),
        }
    }

    /// Create a network error.
    pub fn network(url: impl Into<String>, message: impl Into<String>) -> Self {
        CliError::Network {
            url: url.into(),
            message: message.into(),
        }
    }

    /// Create a context overflow error.
    pub fn context_overflow(model: impl Into<String>, token_count: usize, limit: usize) -> Self {
        CliError::ContextOverflow {
            model: model.into(),
            token_count,
            limit,
        }
    }

    /// Create a rate-limited error.
    pub fn rate_limited(provider: impl Into<String>, retry_after: Option<u64>) -> Self {
        CliError::RateLimited {
            provider: provider.into(),
            retry_after,
        }
    }

    /// Create a stream error (mid-stream disconnect, malformed chunk, etc.).
    pub fn stream_error(
        provider: impl Into<String>,
        message: impl Into<String>,
        is_retryable: bool,
    ) -> Self {
        CliError::StreamError {
            provider: provider.into(),
            message: message.into(),
            is_retryable,
            detail: StreamFailureDetail::default(),
        }
    }

    /// A stream error with what the gateway's own error frame stated.
    pub fn stream_failure(
        provider: impl Into<String>,
        message: impl Into<String>,
        is_retryable: bool,
        detail: StreamFailureDetail,
    ) -> Self {
        CliError::StreamError {
            provider: provider.into(),
            message: message.into(),
            is_retryable,
            detail,
        }
    }

    /// A generation that finished without a turn to deliver.
    pub fn incomplete_turn(provider: impl Into<String>, cause: IncompleteTurnCause) -> Self {
        CliError::IncompleteTurn {
            provider: provider.into(),
            cause,
        }
    }

    /// Create a paywall error (AGI Workforce managed-cloud tier cap exceeded).
    pub fn paywall(
        feature: impl Into<String>,
        required_tier: impl Into<String>,
        reason: impl Into<String>,
    ) -> Self {
        CliError::Paywall {
            feature: feature.into(),
            required_tier: required_tier.into(),
            reason: reason.into(),
        }
    }

    pub fn usage_limit(
        code: impl Into<String>,
        message: impl Into<String>,
        recovery_href: Option<String>,
        retry_after: Option<u64>,
    ) -> Self {
        CliError::UsageLimit {
            code: code.into(),
            message: message.into(),
            recovery_href,
            retry_after,
            resets_in: None,
            resets_at: None,
            alternative_model: None,
        }
    }

    /// The account is refused, with the words and the page to resolve it.
    pub fn account_unavailable(refusal: crate::account_refusal::AccountRefusal) -> Self {
        CliError::AccountUnavailable(refusal)
    }

    /// Returns true if this error is a paywall response (exits with EX_CONFIG = 78).
    pub fn is_paywall(&self) -> bool {
        matches!(self, CliError::Paywall { .. })
    }

    /// Which class of failure a caller is looking at. Every variant answers,
    /// so a new one cannot quietly join the undifferentiated pile.
    pub fn exit_class(&self) -> ExitClass {
        match self {
            CliError::Api { status, .. } if (500..600).contains(status) => ExitClass::Unavailable,
            CliError::Api { .. } => ExitClass::Failure,
            CliError::Auth { .. } | CliError::AuthMissing { .. } => ExitClass::NoPermission,
            CliError::AccountSignedOut { .. } | CliError::AccountUnavailable(_) => {
                ExitClass::NoPermission
            }
            CliError::Config { .. } => ExitClass::Configuration,
            // A turn that came back empty is worth sending again; one the
            // safety layer stopped, or one already cut at the model's limit,
            // reproduces itself, so it is not a temporary failure.
            CliError::IncompleteTurn { cause, .. } => {
                if cause.code().is_retryable() {
                    ExitClass::TemporaryFailure
                } else {
                    ExitClass::Failure
                }
            }
            CliError::Tool { .. } => ExitClass::Failure,
            CliError::Network { .. }
            | CliError::PlanUnreadable { .. }
            | CliError::SignInUnavailable { .. } => ExitClass::Unavailable,
            CliError::ContextOverflow { .. } | CliError::LocalContextOverflow(_) => {
                ExitClass::DataError
            }
            CliError::RateLimited { .. } => ExitClass::TemporaryFailure,
            CliError::StreamError { is_retryable, .. } => {
                if *is_retryable {
                    ExitClass::TemporaryFailure
                } else {
                    ExitClass::Failure
                }
            }
            CliError::PlanExcludesModel { .. }
            | CliError::Paywall { .. }
            | CliError::UsageLimit { .. } => ExitClass::Configuration,
            CliError::ModelUnavailable { .. } => ExitClass::Unavailable,
            CliError::ClientUpdateRequired { .. } | CliError::PlanNotRecognised { .. } => {
                ExitClass::ProtocolTooOld
            }
        }
    }

    /// Exit code for this error, from its class.
    pub fn exit_code(&self) -> i32 {
        self.exit_class().code()
    }

    /// Project this error onto the protocol's closed turn-failure set.
    ///
    /// The `error` string a client receives today is prose: it names a
    /// provider, a status code and a remedy in one sentence that changes with
    /// every provider. A client cannot branch on it. This is the same
    /// information as a code the client can act on.
    pub fn turn_failure(&self) -> TurnFailure {
        let (code, provider) = match self {
            CliError::AuthMissing { provider, .. } => {
                (TurnFailureCode::ProviderAuthMissing, Some(provider))
            }
            CliError::Auth { provider, .. } => {
                (TurnFailureCode::ProviderAuthInvalid, Some(provider))
            }
            CliError::RateLimited { provider, .. } => {
                (TurnFailureCode::ProviderRateLimited, Some(provider))
            }
            // A paywall is a quota the account has spent, not a broken
            // credential and not the provider refusing traffic: the remedy is
            // the plan, and a reader told to retry in a moment waits out a
            // window that only the billing period reopens.
            CliError::AccountSignedOut { .. } => (TurnFailureCode::AccountSignedOut, None),
            CliError::PlanExcludesModel { .. } => (TurnFailureCode::PlanExcludesModel, None),
            CliError::ModelUnavailable { .. } | CliError::SignInUnavailable { .. } => {
                (TurnFailureCode::ProviderUnavailable, None)
            }
            // A plan without the capability is a plan question, not a spent
            // window: the reader's remedy is the plan, never a wait.
            CliError::Paywall { feature, .. } if feature == crate::plans::DEVELOPER_SURFACES => {
                (TurnFailureCode::PlanExcludesModel, None)
            }
            // The reader's own account at the provider, which no plan window
            // reopens. The protocol has no member for it, so the message below
            // carries the remedy, as for a refused account.
            quota if quota.is_spent_provider_quota() => (TurnFailureCode::InvalidRequest, None),
            CliError::Paywall { .. } | CliError::UsageLimit { .. } => {
                (TurnFailureCode::UsageLimitReached, None)
            }
            // The gateway refused this one account, so the failure is neither a
            // broken credential (AccountSignedOut would send the reader to a
            // sign-in that cannot work) nor a plan question. The protocol has no
            // member for it; the message and `recovery_href` carry the page.
            CliError::AccountUnavailable(_) => (TurnFailureCode::InvalidRequest, None),
            CliError::Api {
                provider, status, ..
            } => (
                match status {
                    403 if provider
                        == crate::models::provider_name(&crate::models::Provider::ManagedCloud) =>
                    {
                        TurnFailureCode::InvalidRequest
                    }
                    401 | 403 => TurnFailureCode::ProviderAuthInvalid,
                    429 => TurnFailureCode::ProviderRateLimited,
                    408 | 504 => TurnFailureCode::Timeout,
                    500..=599 => TurnFailureCode::ProviderUnavailable,
                    _ => TurnFailureCode::InvalidRequest,
                },
                Some(provider),
            ),
            // The provider had begun answering and the connection ended, which
            // is not the same failure as a provider that never answered: the
            // reply the reader can see is real and only the rest is missing.
            CliError::StreamError {
                provider, detail, ..
            } => (
                detail
                    .code
                    .as_deref()
                    .and_then(turn_failure_code_for_gateway_code)
                    .unwrap_or(TurnFailureCode::StreamInterrupted),
                Some(provider),
            ),
            CliError::IncompleteTurn { provider, cause } => (cause.code(), Some(provider)),
            CliError::Network { .. } | CliError::PlanUnreadable { .. } => {
                (TurnFailureCode::Network, None)
            }
            CliError::ContextOverflow { .. } => (TurnFailureCode::ContextWindowExceeded, None),
            CliError::LocalContextOverflow(overflow) => (
                TurnFailureCode::ContextWindowExceeded,
                Some(&overflow.context.provider),
            ),
            CliError::Tool { .. } => (TurnFailureCode::ToolDenied, None),
            CliError::Config { .. } => (TurnFailureCode::InvalidRequest, None),
            CliError::ClientUpdateRequired { .. } | CliError::PlanNotRecognised { .. } => {
                (TurnFailureCode::InvalidRequest, None)
            }
        };
        let code = if matches!(
            code,
            TurnFailureCode::ProviderAuthMissing | TurnFailureCode::ProviderAuthInvalid
        ) && provider.is_some_and(|provider| {
            provider == crate::models::provider_name(&crate::models::Provider::ManagedCloud)
        }) {
            TurnFailureCode::AccountSignedOut
        } else {
            code
        };
        let failure = if self.is_spent_provider_quota() {
            let mut failure = TurnFailure::new(
                code,
                format!("{} {SPENT_PROVIDER_QUOTA_REMEDY}", self.detail().trim()),
            );
            failure.action = TurnFailureAction::None;
            failure
        } else {
            TurnFailure::new(code, self.detail())
        };
        // Only a figure the provider itself sent in `Retry-After` ever becomes
        // a wait a surface states.
        let failure = match self {
            CliError::RateLimited { retry_after, .. }
            | CliError::UsageLimit { retry_after, .. } => {
                failure.with_retry_after_seconds(*retry_after)
            }
            CliError::StreamError { detail, .. } => failure
                .with_retry_after_seconds(detail.retry_after)
                .with_request_id(detail.request_id.clone()),
            _ => failure,
        };
        let failure = match self {
            CliError::UsageLimit {
                recovery_href,
                resets_at,
                alternative_model,
                ..
            } => failure.with_limit_recovery(
                alternative_model.clone(),
                resets_at.clone(),
                recovery_href
                    .as_deref()
                    .map(crate::usage_summary::recovery_link),
            ),
            _ => failure,
        };
        let failure = match self {
            // Nothing for a client to offer but the page: not a retry, not a
            // sign-in and not the settings the plain InvalidRequest opens.
            CliError::AccountUnavailable(refusal) => {
                let mut failure =
                    failure.with_limit_recovery(None, None, Some(refusal.recovery_url()));
                failure.action = TurnFailureAction::None;
                failure
            }
            CliError::LocalContextOverflow(overflow) => {
                failure.with_local_context(overflow.status())
            }
            _ => failure,
        };
        match (provider, self) {
            (Some(provider), _) => failure.with_provider(provider.clone()),
            (None, CliError::ModelUnavailable { .. }) => failure.with_provider(
                crate::models::provider_name(&crate::models::Provider::ManagedCloud),
            ),
            (None, _) => failure,
        }
    }
}

/// Below this a local model has too little context to work on code with.
const CODING_CONTEXT_TOKENS: usize = 25_000;

/// The context a server on this machine loaded a model with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalContext {
    /// The server's id, `lmstudio` or `ollama`.
    pub provider: String,
    pub model: String,
    /// Tokens the server holds for the model, when it said so.
    pub loaded: Option<usize>,
    /// Tokens the model could be loaded with at most, when the server said so.
    pub most: Option<usize>,
}

impl LocalContext {
    fn remedy(&self) -> LocalContextRemedy {
        if let (Some(loaded), Some(most)) = (self.loaded, self.most) {
            if loaded >= most {
                return LocalContextRemedy::ChooseAnotherModel;
            }
        }
        let reaches = |tokens: Option<usize>| tokens.is_none_or(|n| n >= CODING_CONTEXT_TOKENS);
        let short = self.loaded.is_none_or(|n| n < CODING_CONTEXT_TOKENS);
        if short && reaches(self.most) {
            LocalContextRemedy::RaiseContextForCoding
        } else {
            LocalContextRemedy::RaiseContext
        }
    }

    /// What the person can do about it, as one sentence.
    pub(crate) fn remedy_text(&self) -> String {
        let server = local_server_label(&self.provider);
        let raise = format!("Raise the context length in {server} and load the model again");
        match self.remedy() {
            LocalContextRemedy::RaiseContext => format!("{raise}."),
            LocalContextRemedy::RaiseContextForCoding => format!(
                "{raise}; coding needs about {} tokens or more.",
                grouped(CODING_CONTEXT_TOKENS)
            ),
            LocalContextRemedy::ChooseAnotherModel => {
                "That is the most this model holds; choose a model that holds more, or start a new chat."
                    .to_string()
            }
        }
    }

    /// The same facts for a client that has its own words for them.
    pub(crate) fn status(
        &self,
        state: LocalContextState,
        needed: Option<usize>,
    ) -> LocalContextStatus {
        let stated = |tokens: Option<usize>| tokens.and_then(|n| u32::try_from(n).ok());
        LocalContextStatus {
            provider: self.provider.clone(),
            model: remote_text(&self.model).into_owned(),
            state,
            loaded_tokens: stated(self.loaded),
            needed_tokens: stated(needed),
            remedy: self.remedy(),
        }
    }
}

/// What a chat needed of a model on this machine and what its server loaded
/// it with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalOverflow {
    pub context: LocalContext,
    /// Tokens the request came to, as far as they can be counted here.
    pub needed: usize,
    /// Whether earlier steps were already summarized to make room.
    pub summarized: bool,
}

impl LocalOverflow {
    fn status(&self) -> LocalContextStatus {
        let needed = self
            .context
            .loaded
            .is_some_and(|loaded| self.needed > loaded)
            .then_some(self.needed);
        self.context.status(LocalContextState::Exceeded, needed)
    }

    fn sentence(&self) -> String {
        let server = local_server_label(&self.context.provider);
        let model = remote_text(&self.context.model);
        let after = if self.summarized {
            ", even with its earlier steps summarized"
        } else {
            ""
        };
        match self.context.loaded {
            Some(loaded) if self.needed > loaded => format!(
                "{server} loaded {model} with {} tokens of context, and this chat needs about {}{after}.",
                grouped(loaded),
                grouped(self.needed)
            ),
            Some(loaded) => format!(
                "{server} loaded {model} with {} tokens of context, and this chat is longer than that{after}.",
                grouped(loaded)
            ),
            None => format!(
                "This chat is longer than what {server} loaded {model} with{after}."
            ),
        }
    }
}

fn local_server_label(provider: &str) -> &str {
    match provider {
        "lmstudio" => "LM Studio",
        "ollama" => "Ollama",
        other => other,
    }
}

/// `8192` as `8,192`.
pub(crate) fn grouped(count: usize) -> String {
    let digits = count.to_string();
    let mut grouped = String::with_capacity(digits.len() + digits.len() / 3);
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            grouped.push(',');
        }
        grouped.push(digit);
    }
    grouped
}

/// The sentence under a refused account. It names no sign-in and no retry:
/// both reach the same refusal.
const ACCOUNT_UNAVAILABLE_HINT: &str =
    "Retrying, switching models or signing in again does not change this; the account is restored on the web.";

/// Local mode needs no account and no plan, so every refusal that turns on the
/// account offers it.
const LOCAL_MODE_OFFER: &str =
    "use Local mode with `--provider ollama` or `--provider lmstudio`, no account needed";

/// Whether upgrades are open or staged is decided by the server at run time,
/// so a compiled-in hint may state neither: it names the page that knows.
fn plans_and_availability() -> String {
    format!(
        "Plans and availability: {}",
        crate::usage_summary::web_link(crate::usage_summary::PRICING_PATH)
    )
}

/// The next move for a failure the gateway reported inside an open stream. A
/// wait is stated only when the provider stated one.
fn stream_failure_hint(is_retryable: bool, detail: &StreamFailureDetail) -> String {
    let code = detail
        .code
        .as_deref()
        .and_then(turn_failure_code_for_gateway_code);
    let next = match code {
        Some(TurnFailureCode::FreeAllowanceExhausted) => {
            "This is the allowance every Free account shares, not a limit on yours. Try again \
             later, or switch to your own provider key with `--provider <name>`."
        }
        Some(TurnFailureCode::RefusedBySafety) => "Rephrase the request and send it again.",
        Some(TurnFailureCode::OutputLimitReached) => {
            "Ask for a shorter answer, or split the request."
        }
        Some(TurnFailureCode::ContextWindowExceeded) => {
            "Try `/compact` to summarize history, or switch to a model with a larger context \
             window."
        }
        Some(TurnFailureCode::InvalidRequest) => {
            "Change the request or the attachment it names, then send it again."
        }
        Some(TurnFailureCode::Interrupted) => "Send it again when you are ready.",
        _ if is_retryable => {
            "Stream disconnected. Retrying automatically; if it persists, check provider status."
        }
        _ => "Pick another model with `agi models list`, or try again later.",
    };
    let wait = detail
        .retry_after
        .map(|secs| format!("Wait {secs}s before sending it again. "))
        .unwrap_or_default();
    let reference = detail
        .request_id
        .as_deref()
        .map(|id| format!("\nReference: {id}"))
        .unwrap_or_default();
    format!("{wait}{next}{reference}")
}

/// The gateway's in-stream failure code as the protocol's closed set. A code
/// this does not know stays a stream interruption, which is what was observed.
fn turn_failure_code_for_gateway_code(code: &str) -> Option<TurnFailureCode> {
    Some(match code {
        "provider_rate_limited" => TurnFailureCode::ProviderRateLimited,
        "free_allowance_exhausted" => TurnFailureCode::FreeAllowanceExhausted,
        // The platform's own route failed; the reader's key and plan are fine.
        "provider_quota_exhausted"
        | "provider_billing_exhausted"
        | "provider_credentials_rejected"
        | "provider_overloaded"
        | "provider_unreachable"
        | "provider_paused_turn"
        | "provider_error"
        | "model_not_found"
        | "empty_response" => TurnFailureCode::ProviderUnavailable,
        "provider_timeout" => TurnFailureCode::Timeout,
        "context_length_exceeded" => TurnFailureCode::ContextWindowExceeded,
        "max_output_tokens_exceeded" => TurnFailureCode::OutputLimitReached,
        "content_filter" | "content_blocked" => TurnFailureCode::RefusedBySafety,
        "request_cancelled" => TurnFailureCode::Interrupted,
        "attachment_too_large"
        | "unsupported_attachment"
        | "tool_call_invalid"
        | "provider_rejected_request" => TurnFailureCode::InvalidRequest,
        _ => return None,
    })
}

// ---------------------------------------------------------------------------
// Retry logic
// ---------------------------------------------------------------------------

/// What a client says after the provider's own sentence for a spent quota.
/// It names no command, because editors and the desktop show it too.
const SPENT_PROVIDER_QUOTA_REMEDY: &str = "This is your account with the provider, not your \
     AGI plan. Add credit or raise the limit with the provider, or choose another model.";

/// Default retry delay when no explicit `retry_after` is available.
const DEFAULT_RETRY_DELAY_SECS: u64 = 2;

/// The longest a turn sleeps on a provider's stated wait before sending again.
/// A longer wait is a window the person decides about, so the error is shown
/// with its wait instead of freezing the terminal for it.
const MAX_AUTOMATIC_RETRY_WAIT_SECS: u64 = 60;

impl CliError {
    /// Returns `true` if the error is transient and the request can be retried.
    ///
    /// Retryable errors:
    /// - `RateLimited` (always)
    /// - `Network` (always, transient by nature)
    /// - `Api` with a status the shared LLM crate classifies retryable (429, 5xx
    ///   gateway errors, Anthropic 529)
    /// - `StreamError` when `is_retryable` is set
    pub fn is_retryable(&self) -> bool {
        if self
            .stated_wait_secs()
            .is_some_and(|secs| secs > MAX_AUTOMATIC_RETRY_WAIT_SECS)
        {
            return false;
        }
        match self {
            CliError::RateLimited { .. }
            | CliError::Network { .. }
            | CliError::ModelUnavailable { .. } => true,
            CliError::Api { status, .. } => {
                agiworkforce_llm::error::is_retryable_api_status(*status)
            }
            CliError::StreamError { is_retryable, .. } => *is_retryable,
            // The protocol already decides which of these a caller may send
            // again; a second table here would let the two drift.
            CliError::IncompleteTurn { cause, .. } => cause.code().is_retryable(),
            _ => false,
        }
    }

    /// Whether the provider answered that this account's own quota or billing
    /// is spent. Sending the same request again fails the same way, so it is
    /// not retried, but another model in a fallback chain may be on an account
    /// that still has quota.
    pub fn is_spent_provider_quota(&self) -> bool {
        matches!(
            self,
            CliError::UsageLimit { code, .. }
                if code == agiworkforce_llm::error::PROVIDER_QUOTA_EXHAUSTED_CODE
        )
    }

    /// The wait the provider itself stated, in seconds.
    fn stated_wait_secs(&self) -> Option<u64> {
        match self {
            CliError::RateLimited { retry_after, .. } => *retry_after,
            CliError::StreamError { detail, .. } => detail.retry_after,
            _ => None,
        }
    }

    /// Suggested delay before retrying.
    ///
    /// Respects the provider's stated wait, up to
    /// [`MAX_AUTOMATIC_RETRY_WAIT_SECS`]; an error that states more is not
    /// retried at all. Falls back to a 2-second default otherwise.
    pub fn retry_delay(&self) -> Duration {
        Duration::from_secs(
            self.stated_wait_secs()
                .map_or(DEFAULT_RETRY_DELAY_SECS, |secs| {
                    secs.min(MAX_AUTOMATIC_RETRY_WAIT_SECS)
                }),
        )
    }

    /// Returns `true` if this error represents a context/token overflow,
    /// either as an explicit `ContextOverflow` variant, by the code a failure
    /// inside an open stream carries, or by detecting provider-specific
    /// overflow messages in `Api` errors.
    pub fn is_context_overflow(&self) -> bool {
        match self {
            CliError::ContextOverflow { .. } | CliError::LocalContextOverflow(_) => true,
            CliError::Api { message, .. } => detect_context_overflow(message),
            CliError::StreamError { detail, .. } => {
                detail
                    .code
                    .as_deref()
                    .and_then(turn_failure_code_for_gateway_code)
                    == Some(TurnFailureCode::ContextWindowExceeded)
            }
            _ => false,
        }
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    /// An unreadable plan on a held managed route is not retried by the turn
    /// loop, but a client reports it as a connection failure it may offer to
    /// retry: a send made again reads the plan again (the held-route test in
    /// `models::streaming` proves that), so the retry can work. No existing
    /// failure code is both non-retryable and honest here, and a new code
    /// would need every client's failure switch to move with it.
    #[test]
    fn an_unreadable_plan_is_not_retried_and_reports_as_a_connection_failure() {
        let error = CliError::PlanUnreadable {
            message: "Your plan could not be read.".to_string(),
        };
        assert!(!error.is_retryable());
        assert!(error.turn_failure().retryable);
        assert!(
            CliError::network("AGI account", "down").is_retryable(),
            "a dropped connection stays retryable"
        );
        assert_eq!(error.kind(), "plan_unreadable");
        assert_eq!(error.exit_class(), ExitClass::Unavailable);
        assert_eq!(error.turn_failure().code, TurnFailureCode::Network);
        assert_eq!(error.to_string(), "Your plan could not be read.");
    }

    /// A plan this build does not know is a build that is out of date, not a
    /// connection that dropped: no retry on its own, and the client is sent to
    /// settings rather than offered a retry.
    #[test]
    fn an_unrecognised_plan_is_an_update_not_a_connection_failure() {
        let error = CliError::PlanNotRecognised {
            message: "Your plan is not recognised by this version.".to_string(),
        };
        assert!(!error.is_retryable());
        assert_eq!(error.kind(), "plan_not_recognised");
        assert_eq!(error.exit_class(), ExitClass::ProtocolTooOld);
        let failure = error.turn_failure();
        assert_eq!(failure.code, TurnFailureCode::InvalidRequest);
        assert!(!failure.retryable);
        assert!(!error.hint().contains("connection"), "{}", error.hint());
        assert!(
            error.hint().contains("`agi update --install`"),
            "a bare `agi update` only checks for a release: {}",
            error.hint()
        );
        assert_eq!(
            error.to_string(),
            "Your plan is not recognised by this version."
        );
    }

    fn suspended_account() -> CliError {
        let refusal = crate::account_refusal::AccountRefusal::from_api_value(&serde_json::json!({
            "error": {
                "code": "ACCOUNT_UNAVAILABLE",
                "message": "Your account has been suspended.",
                "details": { "reason": "suspended", "recoveryPath": "/appeal" },
            }
        }))
        .expect("an account refusal");
        CliError::account_unavailable(refusal)
    }

    /// The terminal reads the heading, the server's own sentence and the page
    /// that resolves it, and is never sent to a sign-in that cannot work.
    #[test]
    fn a_suspended_account_is_told_what_happened_and_where_to_appeal() {
        let shown = terminal_text(&anyhow::Error::new(suspended_account()));
        let lines: Vec<&str> = shown.lines().collect();
        assert_eq!(lines[0], "This account is suspended");
        assert_eq!(lines[1], "Your account has been suspended.");
        assert!(lines[2].starts_with("Appeal this suspension: "), "{shown}");
        assert!(lines[2].ends_with("/appeal"), "{shown}");
        assert_eq!(lines[3], ACCOUNT_UNAVAILABLE_HINT);
        assert!(!shown.contains("agi login"), "{shown}");
        assert!(!shown.contains("HTTP"), "{shown}");
    }

    #[test]
    fn a_refused_account_is_not_retried_not_rotated_and_not_offered_a_sign_in() {
        let error = suspended_account();
        assert!(!error.is_retryable());
        assert!(!error.is_paywall());
        assert!(!error.is_spent_provider_quota());
        assert_eq!(error.kind(), "account_unavailable");
        assert_eq!(error.exit_class(), ExitClass::NoPermission);
        let failure = error.turn_failure();
        assert_ne!(failure.code, TurnFailureCode::AccountSignedOut);
        assert_eq!(failure.code, TurnFailureCode::InvalidRequest);
        assert_eq!(failure.action, TurnFailureAction::None);
        assert!(!failure.retryable);
        assert!(failure.message.contains("Your account has been suspended."));
        let page = failure.recovery_href.as_deref().expect("the page to go to");
        assert!(page.ends_with("/appeal") && page.contains("://"));
        assert!(failure.message.contains(page));
        for on in [
            crate::routing::fallback::FallbackOn::RateLimit,
            crate::routing::fallback::FallbackOn::Transient,
            crate::routing::fallback::FallbackOn::Any,
        ] {
            let chain = crate::routing::fallback::FallbackChain {
                primaries: vec!["a".into(), "b".into()],
                on,
            };
            assert!(!chain.should_rotate(&error), "{on:?}");
        }
    }

    #[test]
    fn the_json_result_of_a_refused_account_carries_the_page() {
        let result = result_error_json(&anyhow::Error::new(suspended_account()));
        assert_eq!(result["kind"], "account_unavailable");
        let text = result["error"].as_str().expect("the error text");
        assert!(text.contains("Appeal this suspension: "), "{text}");
        assert!(!result["hint"].as_str().unwrap().contains("agi login"));
    }

    #[test]
    fn a_provider_or_server_message_carries_no_terminal_escape() {
        let hostile = "\u{1b}]52;c;cm0gLXJmIC8=\u{7}\u{1b}[2Jpwned";
        let errors = [
            CliError::api("openai", 500, hostile),
            CliError::auth("openai", hostile),
            CliError::stream_error("openai", hostile, false),
            CliError::Network {
                url: "https://example.test".to_string(),
                message: hostile.to_string(),
            },
            CliError::Paywall {
                feature: "chat".to_string(),
                required_tier: "premium".to_string(),
                reason: hostile.to_string(),
            },
            CliError::ClientUpdateRequired {
                message: Some(hostile.to_string()),
                minimum_api_version: None,
            },
            CliError::UsageLimit {
                code: "limit".to_string(),
                message: hostile.to_string(),
                recovery_href: None,
                retry_after: None,
                resets_in: None,
                resets_at: None,
                alternative_model: None,
            },
        ];
        for error in errors {
            let shown = error.to_string();
            assert!(
                !shown.chars().any(|c| c.is_control() && c != '\n'),
                "control character survived: {shown:?}"
            );
            assert!(shown.contains("pwned"), "{shown}");
        }
    }

    #[test]
    fn the_terminal_error_text_carries_no_terminal_escape() {
        let error = anyhow::Error::new(std::io::Error::other("\u{1b}[2Jpwned"))
            .context("request failed \u{1b}]0;title\u{7}");
        let shown = terminal_text(&error);
        assert!(
            !shown.chars().any(|c| c.is_control() && c != '\n'),
            "control character survived: {shown:?}"
        );
        assert!(shown.contains("pwned"), "{shown}");
    }

    // -- Display --

    #[test]
    fn display_api_error() {
        let err = CliError::api("openai", 401, "invalid api key");
        assert_eq!(
            err.to_string(),
            "[openai] API error (HTTP 401): invalid api key"
        );
    }

    #[test]
    fn display_auth_error() {
        let err = CliError::auth("anthropic", "key expired");
        assert_eq!(
            err.to_string(),
            "[anthropic] Authentication failed: key expired"
        );
    }

    #[test]
    fn display_config_error() {
        let err = CliError::config("missing default model");
        assert_eq!(
            err.to_string(),
            "Configuration error: missing default model"
        );
    }

    #[test]
    fn display_tool_error() {
        let err = CliError::tool("run_command", "timeout after 30s");
        assert_eq!(
            err.to_string(),
            "Tool 'run_command' failed: timeout after 30s"
        );
    }

    #[test]
    fn display_network_error() {
        let err = CliError::network("https://api.openai.com/v1/chat", "connection refused");
        assert_eq!(
            err.to_string(),
            "Network error (https://api.openai.com/v1/chat): connection refused"
        );
    }

    #[test]
    fn display_context_overflow() {
        let err = CliError::context_overflow("fixture-overflow-model", 200_000, 128_000);
        assert_eq!(
            err.to_string(),
            "Context overflow for model 'fixture-overflow-model': 200000 tokens exceeds limit of 128000"
        );
    }

    #[test]
    fn display_rate_limited_with_retry() {
        let err = CliError::rate_limited("anthropic", Some(30));
        assert_eq!(err.to_string(), "[anthropic] Rate limited, retry after 30s");
    }

    #[test]
    fn display_rate_limited_without_retry() {
        let err = CliError::rate_limited("google", None);
        assert_eq!(
            err.to_string(),
            "[google] Rate limited, please wait before retrying"
        );
    }

    #[test]
    fn a_sign_in_held_for_another_server_is_named_instead_of_no_session() {
        let text = account_signed_out_text(
            "fixture-model",
            Some((
                "http://localhost:3000".to_string(),
                "https://agiworkforce.com".to_string(),
            )),
        );
        assert!(text.starts_with(
            "Signed in to http://localhost:3000; this run uses https://agiworkforce.com."
        ));
        assert!(text.ends_with("No provider key for 'fixture-model' is set either."));
        assert!(!text.contains("No AGI session"));
        assert_eq!(
            account_signed_out_text("fixture-model", None),
            "No AGI session, and no provider key for 'fixture-model'."
        );
    }

    #[test]
    fn display_account_signed_out_states_the_fact_without_a_terminal_remedy() {
        let err = CliError::AccountSignedOut {
            model: "fixture-model".to_string(),
        };
        assert_eq!(
            err.to_string(),
            "No AGI session, and no provider key for 'fixture-model'."
        );
        assert!(!err.turn_failure().message.contains("agi login"));
    }

    #[test]
    fn a_withheld_plan_model_fails_as_a_route_outage_without_a_terminal_hint() {
        let err = CliError::ModelUnavailable {
            model: "fixture-model".to_string(),
        };
        let failure = err.turn_failure();
        assert_eq!(failure.code, TurnFailureCode::ProviderUnavailable);
        assert_eq!(failure.provider.as_deref(), Some("managed_cloud"));
        assert!(failure.retryable);
        assert_eq!(
            failure.message,
            "'fixture-model' is unavailable on your plan right now."
        );
        assert!(err.hint().contains("agi models list"));
    }

    #[test]
    fn the_protocol_message_drops_the_terminal_prefix() {
        let sentence = "The model failed to produce a response.";
        let stream = CliError::stream_error("managed_cloud", sentence, false);
        assert_eq!(stream.turn_failure().message, sentence);
        assert_eq!(
            stream.to_string(),
            format!("[managed_cloud] Stream error: {sentence}")
        );
        let api = CliError::api("openai", 400, "messages.0.content: Invalid input");
        assert_eq!(
            api.turn_failure().message,
            "messages.0.content: Invalid input"
        );
        assert_eq!(
            CliError::rate_limited("anthropic", Some(30))
                .turn_failure()
                .message,
            "Rate limited, retry after 30s"
        );
    }

    #[test]
    fn terminal_text_adds_the_remedy_under_the_error() {
        let error = anyhow::Error::new(CliError::AccountSignedOut {
            model: "fixture-model".to_string(),
        })
        .context("while running the turn");
        let text = terminal_text(&error);
        assert!(text.starts_with("while running the turn: No AGI session"));
        assert!(text.ends_with(
            "Run `agi login` to use your AGI plan, set the provider's own key, or use Local \
             mode with `--provider ollama` or `--provider lmstudio`, no account needed."
        ));
        assert_eq!(terminal_text(&anyhow::anyhow!("plain")), "plain");
    }

    #[test]
    fn the_json_result_carries_the_kind_and_the_remedy_beside_the_text() {
        let error = anyhow::Error::new(CliError::AccountSignedOut {
            model: "fixture-model".to_string(),
        });
        let json = result_error_json(&error);
        assert_eq!(json["is_error"], true);
        assert_eq!(json["kind"], "account_signed_out");
        assert!(json["error"]
            .as_str()
            .unwrap()
            .starts_with("No AGI session"));
        assert!(json["hint"].as_str().unwrap().contains("agi login"));
        let limited = result_error_json(&anyhow::Error::new(CliError::UsageLimit {
            code: "five_hour_limit".to_string(),
            message: "Your rolling 5-hour usage limit is reached.".to_string(),
            recovery_href: None,
            retry_after: None,
            resets_in: Some("31m".to_string()),
            resets_at: Some("2026-11-26T03:00:00Z".to_string()),
            alternative_model: None,
        }));
        assert_eq!(limited["kind"], "usage_limit");
        assert_eq!(limited["resets_at"], "2026-11-26T03:00:00Z");
        let plain = result_error_json(&anyhow::anyhow!("plain"));
        assert!(plain["kind"].is_null() && plain["hint"].is_null());
    }

    /// A script reads the wait and the reference as fields. Before they were
    /// carried, the only way to get either was to parse them back out of the
    /// English sentence, which changes whenever the copy does.
    #[test]
    fn the_json_result_carries_the_wait_and_the_reference_as_fields() {
        let timed = result_error_json(&anyhow::Error::new(CliError::RateLimited {
            provider: "deepseek".to_string(),
            retry_after: Some(45),
        }));
        assert_eq!(timed["retry_after_seconds"], 45);

        let untimed = result_error_json(&anyhow::Error::new(CliError::RateLimited {
            provider: "deepseek".to_string(),
            retry_after: None,
        }));
        assert!(
            untimed["retry_after_seconds"].is_null(),
            "no header, no figure: {untimed}"
        );
        assert!(untimed["reference"].is_null());

        let referenced = result_error_json(&anyhow::Error::new(
            agiworkforce_protocol::error::AgiworkforceErr::RetryLimit(
                agiworkforce_protocol::error::RetryLimitReachedError {
                    status: reqwest::StatusCode::SERVICE_UNAVAILABLE,
                    request_id: Some("req_7f3a".to_string()),
                },
            ),
        ));
        assert_eq!(referenced["reference"], "req_7f3a");
    }

    /// The wait a provider asked for reaches the clients that render it, and
    /// nothing else does. A figure the CLI made up is worse than no figure.
    #[test]
    fn the_typed_failure_carries_only_a_wait_the_provider_sent() {
        let timed = CliError::RateLimited {
            provider: "deepseek".to_string(),
            retry_after: Some(45),
        }
        .turn_failure();
        assert_eq!(timed.code, TurnFailureCode::ProviderRateLimited);
        assert_eq!(timed.retry_after_seconds, Some(45));

        let untimed = CliError::RateLimited {
            provider: "deepseek".to_string(),
            retry_after: None,
        }
        .turn_failure();
        assert_eq!(untimed.retry_after_seconds, None);

        // A spent account quota is the reader's own limit, and a connection
        // that ended part way through is not a provider that never answered.
        assert_eq!(
            CliError::paywall("chat", "premium", "quota")
                .turn_failure()
                .code,
            TurnFailureCode::UsageLimitReached
        );
        assert_eq!(
            CliError::stream_error("deepseek", "dropped", true)
                .turn_failure()
                .code,
            TurnFailureCode::StreamInterrupted
        );
    }

    fn gateway_failure(code: &str) -> CliError {
        CliError::stream_failure(
            "managed_cloud",
            "The gateway's own sentence.",
            false,
            StreamFailureDetail {
                code: Some(code.to_string()),
                retry_after: Some(42),
                request_id: Some("req_7f3a".to_string()),
            },
        )
    }

    #[test]
    fn a_gateway_stream_failure_keeps_its_code_wait_and_reference() {
        let failure = gateway_failure("provider_rate_limited").turn_failure();
        assert_eq!(failure.code, TurnFailureCode::ProviderRateLimited);
        assert_eq!(failure.retry_after_seconds, Some(42));
        assert_eq!(failure.request_id.as_deref(), Some("req_7f3a"));
        assert_eq!(failure.message, "The gateway's own sentence.");

        for (code, expected) in [
            (
                "free_allowance_exhausted",
                TurnFailureCode::FreeAllowanceExhausted,
            ),
            ("content_filter", TurnFailureCode::RefusedBySafety),
            (
                "max_output_tokens_exceeded",
                TurnFailureCode::OutputLimitReached,
            ),
            (
                "context_length_exceeded",
                TurnFailureCode::ContextWindowExceeded,
            ),
            // The platform's credential, never the reader's: no "fix your key".
            (
                "provider_credentials_rejected",
                TurnFailureCode::ProviderUnavailable,
            ),
            (
                "a_code_from_a_newer_gateway",
                TurnFailureCode::StreamInterrupted,
            ),
        ] {
            assert_eq!(
                gateway_failure(code).turn_failure().code,
                expected,
                "{code}"
            );
        }
    }

    #[test]
    fn a_gateway_stream_failure_hint_states_only_what_was_sent() {
        let timed = gateway_failure("provider_rate_limited").hint();
        assert!(
            timed.starts_with("Wait 42s before sending it again."),
            "{timed}"
        );
        assert!(timed.ends_with("Reference: req_7f3a"), "{timed}");

        let untimed = CliError::stream_error("managed_cloud", "dropped", false).hint();
        assert!(!untimed.contains("Wait"), "{untimed}");
        assert!(!untimed.contains("Reference"), "{untimed}");

        let shared = gateway_failure("free_allowance_exhausted").hint();
        assert!(shared.contains("not a limit on yours"), "{shared}");
        assert!(gateway_failure("content_filter")
            .hint()
            .contains("Rephrase"));
    }

    #[test]
    fn no_hint_offers_a_self_serve_upgrade() {
        for hint in [
            CliError::paywall("chat", "premium", "quota").hint(),
            CliError::paywall(crate::plans::DEVELOPER_SURFACES, "premium", "").hint(),
            CliError::PlanExcludesModel {
                model: "fixture-model".to_string(),
                tier: "free".to_string(),
                alternative_model: None,
            }
            .hint(),
        ] {
            assert!(hint.contains("https://agiworkforce.com/pricing"), "{hint}");
            assert!(!hint.to_lowercase().contains("waitlist"), "{hint}");
            assert!(!hint.to_lowercase().contains("access code"), "{hint}");
            assert!(!hint.to_lowercase().contains("upgrade to"), "{hint}");
            assert!(!hint.contains("Upgrade at"), "{hint}");
        }
    }

    #[test]
    fn a_plan_without_cloud_in_the_cli_reads_as_its_plan_not_a_spent_quota() {
        let server_sentence =
            "Your plan does not include Cloud in the CLI and VS Code. Upgrade to \
                               Premium, Max, Ultra, Team, or Enterprise to use it.";
        let error = CliError::paywall(crate::plans::DEVELOPER_SURFACES, "premium", server_sentence);
        assert_eq!(error.to_string(), server_sentence);
        assert_eq!(error.kind(), "paywall");
        assert_eq!(error.exit_class(), ExitClass::Configuration);

        let failure = error.turn_failure();
        assert_eq!(failure.code, TurnFailureCode::PlanExcludesModel);
        assert_eq!(
            failure.action,
            agiworkforce_protocol::developer_session::TurnFailureAction::UpgradePlan
        );
        assert_eq!(failure.message, server_sentence);
        assert!(!failure.retryable);

        let hint = error.hint();
        assert!(hint.contains("--provider ollama"), "{hint}");
        assert!(hint.contains("own provider key"), "{hint}");
        assert!(!hint.contains("agi usage"), "{hint}");
        assert!(!hint.contains("resets"), "{hint}");
    }

    #[test]
    fn a_plan_refusal_without_a_sentence_still_says_what_the_plan_lacks() {
        assert_eq!(
            CliError::paywall(crate::plans::DEVELOPER_SURFACES, "premium", " ").to_string(),
            "Your plan does not include Cloud in the CLI and VS Code."
        );
    }

    #[test]
    fn a_spent_quota_names_the_plan_it_needs_by_its_display_name() {
        let shown = CliError::paywall("chat", "premium", "quota").to_string();
        assert!(
            shown.starts_with("Cloud chat requires the Premium plan."),
            "{shown}"
        );
        assert!(shown.contains("tier=premium&feature=chat"), "{shown}");
    }

    #[test]
    fn signed_out_offers_local_mode_beside_sign_in_and_a_provider_key() {
        let hint = CliError::AccountSignedOut {
            model: "fixture-model".to_string(),
        }
        .hint();
        assert!(hint.contains("agi login"), "{hint}");
        assert!(hint.contains("Local mode"), "{hint}");
        assert!(hint.contains("--provider ollama"), "{hint}");
    }

    // CLI-MANAGED-DEFAULT-MODEL-PLAN-01
    #[test]
    fn a_refused_model_is_named_as_a_person_knows_it_not_by_its_id() {
        let model = open_model();
        let name = crate::model_catalog::display_name(&model);
        assert_ne!(name, model);
        for error in [
            CliError::AccountSignedOut {
                model: model.clone(),
            },
            CliError::PlanExcludesModel {
                model: model.clone(),
                tier: "Premium".to_string(),
                alternative_model: None,
            },
            CliError::ModelUnavailable {
                model: model.clone(),
            },
        ] {
            let text = error.to_string();
            assert!(text.contains(&format!("'{name}'")), "{text}");
        }
    }

    fn open_model() -> String {
        crate::model_catalog::open_model_for_tier(&crate::tier_cache::UserTier::Ultra)
            .expect("the catalog names an open model an Ultra plan includes")
    }

    #[test]
    fn a_plan_limit_prints_its_message_its_reset_a_model_it_spares_and_where_to_go() {
        let model = open_model();
        let error = anyhow::Error::new(CliError::UsageLimit {
            code: "flagship_weekly_limit_reached".to_string(),
            message: "You've used this week's share for proprietary models.".to_string(),
            recovery_href: Some("/settings/usage".to_string()),
            retry_after: None,
            resets_in: Some("1d 12h".to_string()),
            resets_at: None,
            alternative_model: Some(model.clone()),
        });
        assert_eq!(
            terminal_text(&error),
            format!(
                "You've used this week's share for proprietary models.\nIt resets in \
                 1d 12h. Your plan also includes {}, which this limit does not cover: switch \
                 with `/model {model}` or `--model {model}`. See every usage window at \
                 https://agiworkforce.com/settings/usage.",
                crate::model_catalog::display_name(&model)
            )
        );
    }

    #[test]
    fn a_free_limit_with_no_known_reset_does_not_send_the_reader_to_an_upgrade_only_screen() {
        let hint = usage_limit_hint_for(None, None, None, false);
        assert_eq!(hint, "It resets automatically.");
        assert!(!hint.contains("agi usage"), "{hint}");
        let paid = usage_limit_hint_for(None, None, None, true);
        assert_eq!(paid, "Run `agi usage` to see when it resets.");
        assert_eq!(
            usage_limit_hint_for(None, Some("31m"), None, false),
            "It resets in 31m."
        );
    }

    #[test]
    fn a_free_plan_required_notice_does_not_send_the_reader_to_agi_usage() {
        assert!(!paywall_first_step(false).contains("agi usage"));
        assert!(paywall_first_step(true).contains("agi usage"));
        assert!(paywall_first_step(false).contains("--provider <name>"));
    }

    #[test]
    fn a_plan_limit_with_no_known_reset_sends_the_reader_to_agi_usage() {
        let hint = |href: Option<&str>| {
            CliError::usage_limit(
                "monthly_credit_limit_reached",
                "Your plan usage for this billing period is used up.",
                href.map(str::to_string),
                None,
            )
            .hint()
        };
        assert_eq!(hint(None), "Run `agi usage` to see when it resets.");
        assert_eq!(
            hint(Some("/settings/billing")),
            "Run `agi usage` to see when it resets. Add credits or fix billing at \
             https://agiworkforce.com/settings/billing."
        );
        assert_eq!(
            hint(Some("/pricing")),
            "Run `agi usage` to see when it resets. Compare plans at \
             https://agiworkforce.com/pricing."
        );
        assert_eq!(
            hint(Some("/support")),
            "Run `agi usage` to see when it resets. More options at \
             https://agiworkforce.com/support."
        );
    }

    #[test]
    fn spent_credits_say_where_to_buy_more_and_never_wait_for_a_reset() {
        let spent = CliError::usage_limit(
            USAGE_CREDITS_SPENT_CODE,
            "Your credits do not cover this message, so nothing was sent or charged.",
            Some("/settings/billing".to_string()),
            None,
        );
        assert!(!spent.is_retryable());
        assert_eq!(
            spent.turn_failure().code,
            TurnFailureCode::UsageLimitReached
        );
        assert_eq!(spent.turn_failure().retry_after_seconds, None);
        for error in [
            spent,
            CliError::usage_limit(USAGE_CREDITS_SPENT_CODE, "Spent.", None, None),
        ] {
            let hint = error.hint();
            assert!(
                hint.contains("used up") && hint.contains("in your browser"),
                "{hint}"
            );
            assert!(
                hint.contains("https://agiworkforce.com/settings/billing"),
                "{hint}"
            );
            assert!(!hint.contains("reset"), "{hint}");
        }
    }

    #[test]
    fn a_plan_limit_is_never_retried_and_states_only_the_wait_the_server_sent() {
        let limit = CliError::usage_limit(
            "rolling_five_hour_limit_reached",
            "You have used your rolling 5-hour capacity.",
            None,
            Some(120),
        );
        assert!(!limit.is_retryable());
        assert_eq!(limit.exit_code(), ExitClass::Configuration.code());
        let failure = limit.turn_failure();
        assert_eq!(failure.code, TurnFailureCode::UsageLimitReached);
        assert_eq!(failure.retry_after_seconds, Some(120));
        assert_eq!(
            CliError::usage_limit("insufficient_credits", "Used up.", None, None)
                .turn_failure()
                .retry_after_seconds,
            None
        );
    }

    #[test]
    fn a_plan_that_excludes_a_model_names_one_it_includes() {
        let model = open_model();
        let hint = CliError::PlanExcludesModel {
            model: "fixture-flagship-model".to_string(),
            tier: "Premium".to_string(),
            alternative_model: Some(model.clone()),
        }
        .hint();
        assert!(
            hint.starts_with(&format!(
                "Choose a model your plan includes, such as {} (`--model {model}`), or set that \
                 provider's own key. Run `agi plans` to see what each plan includes.",
                crate::model_catalog::display_name(&model)
            )),
            "{hint}"
        );
        assert!(hint.ends_with(&plans_and_availability()), "{hint}");
    }

    #[test]
    fn a_stream_failure_with_no_stated_wait_states_none() {
        let failure = CliError::stream_error("managed_cloud", "dropped", true).turn_failure();
        assert_eq!(failure.retry_after_seconds, None);
        assert_eq!(failure.request_id, None);
    }

    #[test]
    fn a_missing_managed_session_hint_names_only_the_plan_sign_in() {
        let err = CliError::auth_missing("managed_cloud", "No AGI session found.");
        assert_eq!(err.hint(), "Run `agi login` to use your AGI plan.");
        for failure in [err, CliError::api("managed_cloud", 401, "Expired session")] {
            assert_eq!(
                failure.turn_failure().code,
                TurnFailureCode::AccountSignedOut
            );
        }
    }

    #[test]
    fn a_managed_refusal_hint_points_at_the_model_list() {
        let refused = CliError::api(
            "managed_cloud",
            503,
            "This model is unavailable right now because of a problem on our side.",
        );
        assert_eq!(
            refused.hint(),
            "Pick another model with `agi models list`, or try again later."
        );
        let vendor = CliError::api("openai", 503, "upstream failed");
        assert!(vendor.hint().contains("Retry the request"));
    }

    #[test]
    fn fallback_hints_name_the_real_flag() {
        let limited = CliError::RateLimited {
            provider: "openai".to_string(),
            retry_after: Some(12),
        };
        assert_eq!(
            limited.hint(),
            "openai is rate-limiting. Wait 12s, or run again with `--fallback-model <model>`."
        );
        let vendor = CliError::api("openai", 503, "upstream failed");
        assert!(vendor.hint().contains("`--fallback-model <model>`"));
        assert!(!vendor.hint().contains("agi features"));
    }

    #[test]
    fn display_stream_error() {
        let err = CliError::stream_error("anthropic", "connection reset mid-stream", true);
        assert_eq!(
            err.to_string(),
            "[anthropic] Stream error: connection reset mid-stream"
        );
    }

    // -- is_retryable --

    #[test]
    fn retryable_rate_limited() {
        let err = CliError::rate_limited("openai", Some(5));
        assert!(err.is_retryable());
    }

    #[test]
    fn retryable_network() {
        let err = CliError::network("https://api.example.com", "timeout");
        assert!(err.is_retryable());
    }

    #[test]
    fn retryable_api_429() {
        let err = CliError::api("openai", 429, "too many requests");
        assert!(err.is_retryable());
    }

    #[test]
    fn retryable_api_500() {
        let err = CliError::api("anthropic", 500, "internal server error");
        assert!(err.is_retryable());
    }

    #[test]
    fn retryable_api_502() {
        let err = CliError::api("google", 502, "bad gateway");
        assert!(err.is_retryable());
    }

    #[test]
    fn retryable_api_503() {
        let err = CliError::api("ollama", 503, "service unavailable");
        assert!(err.is_retryable());
    }

    #[test]
    fn retryable_api_504() {
        let err = CliError::api("openai", 504, "gateway timeout");
        assert!(err.is_retryable());
    }

    #[test]
    fn retryable_stream_error() {
        let err = CliError::stream_error("openai", "stream interrupted", true);
        assert!(err.is_retryable());
    }

    #[test]
    fn not_retryable_stream_error() {
        let err = CliError::stream_error("openai", "invalid json in stream", false);
        assert!(!err.is_retryable());
    }

    #[test]
    fn not_retryable_api_401() {
        let err = CliError::api("openai", 401, "unauthorized");
        assert!(!err.is_retryable());
    }

    #[test]
    fn not_retryable_api_400() {
        let err = CliError::api("anthropic", 400, "bad request");
        assert!(!err.is_retryable());
    }

    #[test]
    fn not_retryable_auth() {
        let err = CliError::auth("openai", "missing key");
        assert!(!err.is_retryable());
    }

    #[test]
    fn not_retryable_config() {
        let err = CliError::config("bad toml");
        assert!(!err.is_retryable());
    }

    #[test]
    fn not_retryable_tool() {
        let err = CliError::tool("read_file", "not found");
        assert!(!err.is_retryable());
    }

    #[test]
    fn not_retryable_context_overflow() {
        let err = CliError::context_overflow("fixture-overflow-model", 200_000, 128_000);
        assert!(!err.is_retryable());
    }

    // -- retry_delay --

    #[test]
    fn retry_delay_from_rate_limit_header() {
        let err = CliError::rate_limited("anthropic", Some(60));
        assert_eq!(err.retry_delay(), Duration::from_secs(60));
    }

    #[test]
    fn a_stated_in_stream_wait_is_honoured() {
        let err = CliError::stream_failure(
            "managed_cloud",
            "busy",
            true,
            StreamFailureDetail {
                retry_after: Some(42),
                ..StreamFailureDetail::default()
            },
        );
        assert_eq!(err.retry_delay(), Duration::from_secs(42));
        let unstated = CliError::stream_failure(
            "managed_cloud",
            "busy",
            true,
            StreamFailureDetail::default(),
        );
        assert_eq!(
            unstated.retry_delay(),
            Duration::from_secs(DEFAULT_RETRY_DELAY_SECS)
        );
    }

    #[test]
    fn a_missing_model_points_to_the_model_list() {
        let hint = CliError::api("openai", 404, "Model not found or not available").hint();
        assert!(hint.contains("agi models list"), "{hint}");
        assert!(!hint.contains("auth-status"), "{hint}");
    }

    #[test]
    fn a_context_overflow_without_figures_prints_none() {
        let text = CliError::context_overflow("fixture-overflow-model", 0, 0).to_string();
        assert!(!text.contains("0 tokens"), "{text}");
        let text = CliError::context_overflow("fixture-overflow-model", 0, 32_000).to_string();
        assert!(text.contains("32000 token window"), "{text}");
        assert!(!text.contains("0 tokens"), "{text}");
    }

    #[test]
    fn a_stated_wait_past_the_cap_is_shown_not_slept() {
        let long = CliError::rate_limited("anthropic", Some(MAX_AUTOMATIC_RETRY_WAIT_SECS + 1));
        assert!(!long.is_retryable());
        assert_eq!(
            long.retry_delay(),
            Duration::from_secs(MAX_AUTOMATIC_RETRY_WAIT_SECS)
        );
        assert!(long.hint().contains("Wait 61s"), "{}", long.hint());

        let at_cap = CliError::rate_limited("anthropic", Some(MAX_AUTOMATIC_RETRY_WAIT_SECS));
        assert!(at_cap.is_retryable());
        assert_eq!(
            at_cap.retry_delay(),
            Duration::from_secs(MAX_AUTOMATIC_RETRY_WAIT_SECS)
        );

        let streamed = CliError::stream_failure(
            "managed_cloud",
            "busy",
            true,
            StreamFailureDetail {
                retry_after: Some(3_600),
                ..StreamFailureDetail::default()
            },
        );
        assert!(!streamed.is_retryable());
        assert_eq!(
            streamed.retry_delay(),
            Duration::from_secs(MAX_AUTOMATIC_RETRY_WAIT_SECS)
        );
    }

    #[test]
    fn a_spent_provider_quota_is_never_retried_and_points_at_the_provider() {
        let err = CliError::usage_limit(
            agiworkforce_llm::error::PROVIDER_QUOTA_EXHAUSTED_CODE,
            "You exceeded your current quota.",
            None,
            Some(1),
        );
        assert!(!err.is_retryable());
        assert!(err.is_spent_provider_quota());
        assert_eq!(err.exit_code(), 78);
        let hint = err.hint();
        assert!(hint.contains("quota or billing is used up"), "{hint}");
        assert!(!hint.contains("agi usage"), "{hint}");
    }

    // CLI-QUOTA-429-AS-RATE-LIMIT-01
    #[test]
    fn a_spent_provider_quota_never_reaches_a_client_as_a_plan_limit() {
        let failure = CliError::usage_limit(
            agiworkforce_llm::error::PROVIDER_QUOTA_EXHAUSTED_CODE,
            "You exceeded your current quota.",
            None,
            None,
        )
        .turn_failure();
        assert_eq!(failure.code, TurnFailureCode::InvalidRequest);
        assert_eq!(failure.action, TurnFailureAction::None);
        assert!(!failure.retryable);
        // A client shows this code's message as it stands only without one.
        assert_eq!(failure.provider, None);
        assert_eq!(
            failure.message,
            "You exceeded your current quota. This is your account with the provider, not your \
             AGI plan. Add credit or raise the limit with the provider, or choose another model."
        );
    }

    #[test]
    fn retry_delay_rate_limit_no_header() {
        let err = CliError::rate_limited("openai", None);
        assert_eq!(
            err.retry_delay(),
            Duration::from_secs(DEFAULT_RETRY_DELAY_SECS)
        );
    }

    #[test]
    fn retry_delay_network_uses_default() {
        let err = CliError::network("https://api.example.com", "dns failure");
        assert_eq!(
            err.retry_delay(),
            Duration::from_secs(DEFAULT_RETRY_DELAY_SECS)
        );
    }

    #[test]
    fn retry_delay_api_uses_default() {
        let err = CliError::api("openai", 500, "internal error");
        assert_eq!(
            err.retry_delay(),
            Duration::from_secs(DEFAULT_RETRY_DELAY_SECS)
        );
    }

    // -- is_context_overflow --

    #[test]
    fn context_overflow_variant_detected() {
        let err = CliError::context_overflow("fixture-overflow-model", 200_000, 128_000);
        assert!(err.is_context_overflow());
    }

    #[test]
    fn api_error_with_overflow_message_detected() {
        let err = CliError::api(
            "openai",
            400,
            "This model's maximum context length is 128000 tokens",
        );
        assert!(err.is_context_overflow());
    }

    #[test]
    fn api_error_without_overflow_not_detected() {
        let err = CliError::api("openai", 400, "invalid request body");
        assert!(!err.is_context_overflow());
    }

    #[test]
    fn non_api_error_not_context_overflow() {
        let err = CliError::network("https://api.example.com", "timeout");
        assert!(!err.is_context_overflow());
    }

    #[test]
    fn a_local_overflow_states_the_figures_and_what_to_do() {
        let overflow = LocalOverflow {
            context: LocalContext {
                provider: "ollama".to_string(),
                model: "fixture-local-model".to_string(),
                loaded: Some(4_096),
                most: None,
            },
            needed: 1_009_016,
            summarized: true,
        };
        let error = CliError::LocalContextOverflow(overflow.clone());
        assert_eq!(
            error.to_string(),
            "Ollama loaded fixture-local-model with 4,096 tokens of context, and this chat needs about 1,009,016, even with its earlier steps summarized."
        );
        assert!(error
            .hint()
            .starts_with("Raise the context length in Ollama"));
        assert!(error.is_context_overflow());
        let failure = error.turn_failure();
        assert_eq!(failure.code, TurnFailureCode::ContextWindowExceeded);
        assert_eq!(failure.provider.as_deref(), Some("ollama"));
        assert_eq!(
            failure.message,
            error.to_string(),
            "the client gives the remedy in its own words"
        );
        assert_eq!(
            failure.local_context,
            Some(LocalContextStatus {
                provider: "ollama".to_string(),
                model: "fixture-local-model".to_string(),
                state: LocalContextState::Exceeded,
                loaded_tokens: Some(4_096),
                needed_tokens: Some(1_009_016),
                remedy: LocalContextRemedy::RaiseContextForCoding,
            })
        );

        let unmeasured = CliError::LocalContextOverflow(LocalOverflow {
            needed: 900,
            summarized: false,
            ..overflow
        });
        assert!(!unmeasured.to_string().contains("900"));
    }

    #[test]
    fn stream_error_not_context_overflow() {
        let err = CliError::stream_error("openai", "connection reset", true);
        assert!(!err.is_context_overflow());
    }

    #[test]
    fn an_overflow_reported_inside_the_stream_is_a_context_overflow() {
        let err = CliError::stream_failure(
            "lmstudio",
            "prompt exceeds the context window",
            false,
            StreamFailureDetail {
                code: Some(agiworkforce_llm::error::CONTEXT_OVERFLOW_CODE.to_string()),
                ..StreamFailureDetail::default()
            },
        );
        assert!(err.is_context_overflow());
        assert_eq!(
            err.turn_failure().code,
            TurnFailureCode::ContextWindowExceeded
        );
    }

    // -- detect_context_overflow patterns --

    #[test]
    fn overflow_anthropic_prompt_too_long() {
        assert!(detect_context_overflow("prompt is too long"));
        assert!(detect_context_overflow(
            "Error: Prompt is too long for this model"
        ));
    }

    #[test]
    fn overflow_bedrock_input_too_long() {
        assert!(detect_context_overflow("input is too long"));
        assert!(detect_context_overflow(
            "The input is too long for the model."
        ));
    }

    #[test]
    fn overflow_openai_context_window() {
        assert!(detect_context_overflow(
            "This request exceeds the context window for fixture-context-model"
        ));
    }

    #[test]
    fn overflow_gemini_input_token_count() {
        assert!(detect_context_overflow(
            "input token count of 150000 exceeds the maximum of 128000"
        ));
    }

    #[test]
    fn overflow_xai_maximum_prompt_length() {
        assert!(detect_context_overflow("maximum prompt length exceeded"));
    }

    #[test]
    fn overflow_groq_reduce_length() {
        assert!(detect_context_overflow(
            "Please reduce the length of the messages or completion"
        ));
    }

    #[test]
    fn overflow_openrouter_maximum_context_length() {
        assert!(detect_context_overflow(
            "maximum context length is 128000 tokens"
        ));
        assert!(detect_context_overflow(
            "This model's maximum context length is 8192 tokens"
        ));
    }

    #[test]
    fn overflow_github_copilot_exceeds_limit() {
        assert!(detect_context_overflow("Input exceeds the limit"));
    }

    #[test]
    fn overflow_llamacpp_available_context_size() {
        assert!(detect_context_overflow(
            "the request exceeds the available context size"
        ));
    }

    #[test]
    fn overflow_lmstudio_greater_than_context() {
        assert!(detect_context_overflow(
            "input length is greater than the context length"
        ));
    }

    #[test]
    fn overflow_minimax_context_window() {
        assert!(detect_context_overflow("context window exceeds limit"));
    }

    #[test]
    fn overflow_kimi_model_token_limit() {
        assert!(detect_context_overflow("exceeded model token limit"));
    }

    #[test]
    fn overflow_generic_context_length_exceeded() {
        assert!(detect_context_overflow("context length exceeded"));
        assert!(detect_context_overflow("context_length_exceeded"));
    }

    #[test]
    fn overflow_http_413() {
        assert!(detect_context_overflow("request entity too large"));
        assert!(detect_context_overflow("413 Request Entity Too Large"));
    }

    #[test]
    fn overflow_token_limit_exceeded() {
        assert!(detect_context_overflow("token limit exceeded"));
    }

    #[test]
    fn overflow_too_many_tokens() {
        assert!(detect_context_overflow("too many tokens in the request"));
    }

    #[test]
    fn overflow_cohere_total_tokens() {
        assert!(detect_context_overflow(
            "total number of tokens has exceeded the allowed limit"
        ));
    }

    #[test]
    fn no_overflow_normal_messages() {
        assert!(!detect_context_overflow("invalid api key"));
        assert!(!detect_context_overflow("rate limit exceeded"));
        assert!(!detect_context_overflow("internal server error"));
        assert!(!detect_context_overflow("connection refused"));
        assert!(!detect_context_overflow("model not found"));
    }

    #[test]
    fn overflow_case_insensitive() {
        assert!(detect_context_overflow("PROMPT IS TOO LONG"));
        assert!(detect_context_overflow(
            "Maximum Context Length Is 8192 Tokens"
        ));
        assert!(detect_context_overflow("CONTEXT_LENGTH_EXCEEDED"));
    }

    // -- From<CliError> for anyhow::Error --

    #[test]
    fn converts_to_anyhow() {
        let err = CliError::config("bad config");
        let anyhow_err: anyhow::Error = err.into();
        assert!(anyhow_err.to_string().contains("Configuration error"));
    }

    /// Every failure a caller can be handed, so a class added to `CliError`
    /// without a place in the contract shows up here rather than silently
    /// joining the pile that exits 1.
    fn every_failure() -> Vec<CliError> {
        vec![
            CliError::api("anthropic", 400, "bad request"),
            CliError::api("anthropic", 503, "upstream down"),
            CliError::auth("openai", "expired"),
            CliError::auth_missing("openai", "no key"),
            CliError::config("unreadable"),
            CliError::tool("bash", "exit 1"),
            CliError::network("https://example.invalid", "refused"),
            CliError::context_overflow("m", 10, 5),
            CliError::rate_limited("anthropic", None),
            CliError::stream_error("anthropic", "cut", true),
            CliError::stream_error("anthropic", "malformed", false),
            CliError::AccountSignedOut { model: "m".into() },
            CliError::PlanExcludesModel {
                model: "m".into(),
                tier: "free".into(),
                alternative_model: None,
            },
            CliError::ModelUnavailable { model: "m".into() },
            CliError::paywall("chat", "premium", "quota"),
            CliError::usage_limit("rolling_weekly_limit_reached", "Weekly limit.", None, None),
            CliError::ClientUpdateRequired {
                message: None,
                minimum_api_version: None,
            },
        ]
    }

    #[test]
    fn each_kind_of_failure_exits_on_its_own_class_and_never_on_the_parser_status() {
        let expected: Vec<(&str, ExitClass)> = vec![
            ("api_http_error", ExitClass::Failure),
            ("api_server_error", ExitClass::Unavailable),
            ("auth_expired", ExitClass::NoPermission),
            ("auth_missing", ExitClass::NoPermission),
            ("config_invalid", ExitClass::Configuration),
            ("tool_failed", ExitClass::Failure),
            ("network", ExitClass::Unavailable),
            ("context_overflow", ExitClass::DataError),
            ("api_rate_limit", ExitClass::TemporaryFailure),
            ("stream_disconnect", ExitClass::TemporaryFailure),
            ("stream_disconnect", ExitClass::Failure),
            ("account_signed_out", ExitClass::NoPermission),
            ("plan_excludes_model", ExitClass::Configuration),
            ("model_unavailable", ExitClass::Unavailable),
            ("paywall", ExitClass::Configuration),
            ("usage_limit", ExitClass::Configuration),
            ("client_update_required", ExitClass::ProtocolTooOld),
        ];
        let actual: Vec<(&str, ExitClass)> = every_failure()
            .iter()
            .map(|error| (error.kind(), error.exit_class()))
            .collect();
        assert_eq!(actual, expected);

        for error in every_failure() {
            let code = error.exit_code();
            assert_ne!(code, 0, "{} exits as a success", error.kind());
            assert_ne!(
                code,
                USAGE_EXIT_CODE,
                "{} is indistinguishable from a usage mistake",
                error.kind()
            );
        }
    }

    #[test]
    fn a_signed_out_account_an_unreachable_host_and_a_stale_build_are_three_different_statuses() {
        let codes = [
            CliError::auth_missing("agiworkforce", "no session").exit_code(),
            CliError::network("https://example.invalid", "refused").exit_code(),
            CliError::ClientUpdateRequired {
                message: None,
                minimum_api_version: None,
            }
            .exit_code(),
            CliError::tool("bash", "exit 1").exit_code(),
        ];
        let mut distinct = codes;
        distinct.sort_unstable();
        distinct_check(&distinct, codes.len());
    }

    fn distinct_check(sorted: &[i32], expected: usize) {
        let mut unique = sorted.to_vec();
        unique.dedup();
        assert_eq!(
            unique.len(),
            expected,
            "two failures a script must tell apart share an exit status: {sorted:?}"
        );
    }

    #[test]
    fn every_exit_class_has_a_distinct_status_and_a_sentence_of_its_own() {
        let mut codes: Vec<i32> = ExitClass::ALL.iter().map(|class| class.code()).collect();
        let count = codes.len();
        codes.sort_unstable();
        distinct_check(&codes, count);
        for class in ExitClass::ALL.iter().copied() {
            assert!(class.code() > 0, "{class:?} exits as a success");
            assert_ne!(
                class.code(),
                USAGE_EXIT_CODE,
                "{class:?} took the parser's status"
            );
            assert!(class.label().len() > 10, "{class:?} has no sentence");
        }
    }

    // -- A turn that came back with nothing to deliver --

    /// The three sentences, exactly. `output_limit_reached` and
    /// `refused_by_safety` are word for word what
    /// `apps/web/features/code/local-code.ts` and the VS Code sidebar already
    /// show, so a reader who meets one in the terminal and again in the editor
    /// is told one story.
    #[test]
    fn an_incomplete_turn_says_what_happened_then_the_one_next_move() {
        assert_eq!(
            CliError::incomplete_turn("openai", IncompleteTurnCause::OutputLimitReached)
                .to_string(),
            "[openai] The answer reached this model's maximum length and stopped there."
        );
        assert_eq!(
            IncompleteTurnCause::OutputLimitReached.next_move(),
            "Ask for a shorter answer, or split the request."
        );
        assert_eq!(
            CliError::incomplete_turn("openai", IncompleteTurnCause::RefusedBySafety).to_string(),
            "[openai] The safety system stopped this response."
        );
        assert_eq!(
            IncompleteTurnCause::RefusedBySafety.next_move(),
            "Rephrase the request and send it again."
        );
        assert_eq!(
            CliError::incomplete_turn("openai", IncompleteTurnCause::NoResponse).to_string(),
            "[openai] The model returned no response for this turn."
        );
        assert_eq!(
            IncompleteTurnCause::NoResponse.next_move(),
            "Send it again, or rephrase your message."
        );
    }

    #[test]
    fn an_incomplete_turn_notice_is_the_two_sentences_a_reader_sees_beside_the_answer() {
        assert_eq!(
            IncompleteTurnCause::OutputLimitReached.notice(),
            "The answer reached this model's maximum length and stopped there. Ask for a \
             shorter answer, or split the request."
        );
    }

    #[test]
    fn the_terminal_prints_the_failure_and_its_remedy_for_an_incomplete_turn() {
        let error = anyhow::Error::new(CliError::incomplete_turn(
            "google",
            IncompleteTurnCause::NoResponse,
        ));
        assert_eq!(
            terminal_text(&error),
            "[google] The model returned no response for this turn.\nSend it again, or rephrase \
             your message."
        );
    }

    /// Each cause maps onto the protocol's own member, and nothing here decides
    /// retryability a second time: a caller may send an empty turn again
    /// because `ProviderUnavailable` says so, and may not send a refusal or a
    /// truncation again because those reproduce themselves.
    #[test]
    fn every_incomplete_cause_takes_its_code_and_its_retryability_from_the_protocol() {
        for (cause, code) in [
            (
                IncompleteTurnCause::NoResponse,
                TurnFailureCode::ProviderUnavailable,
            ),
            (
                IncompleteTurnCause::RefusedBySafety,
                TurnFailureCode::RefusedBySafety,
            ),
            (
                IncompleteTurnCause::OutputLimitReached,
                TurnFailureCode::OutputLimitReached,
            ),
            (
                IncompleteTurnCause::StreamEndedEarly,
                TurnFailureCode::StreamInterrupted,
            ),
            (
                IncompleteTurnCause::StepLimitReached,
                TurnFailureCode::Interrupted,
            ),
        ] {
            assert_eq!(cause.code(), code);
            let error = CliError::incomplete_turn("anthropic", cause);
            assert_eq!(error.turn_failure().code, code);
            assert_eq!(error.turn_failure().provider.as_deref(), Some("anthropic"));
            assert_eq!(
                error.is_retryable(),
                code.is_retryable(),
                "{cause:?} must not answer retryability differently from the protocol"
            );
        }
        assert!(
            CliError::incomplete_turn("anthropic", IncompleteTurnCause::NoResponse).is_retryable()
        );
        assert!(
            !CliError::incomplete_turn("anthropic", IncompleteTurnCause::RefusedBySafety)
                .is_retryable()
        );
        assert!(
            !CliError::incomplete_turn("anthropic", IncompleteTurnCause::OutputLimitReached)
                .is_retryable()
        );
    }

    #[test]
    fn an_incomplete_turn_exits_on_whether_the_same_command_may_survive() {
        assert_eq!(
            CliError::incomplete_turn("openai", IncompleteTurnCause::NoResponse).exit_class(),
            ExitClass::TemporaryFailure
        );
        for reproduces in [
            IncompleteTurnCause::RefusedBySafety,
            IncompleteTurnCause::OutputLimitReached,
        ] {
            assert_eq!(
                CliError::incomplete_turn("openai", reproduces).exit_class(),
                ExitClass::Failure
            );
        }
    }

    #[test]
    fn the_json_result_of_an_incomplete_turn_carries_its_kind_and_its_hint() {
        let json = result_error_json(&anyhow::Error::new(CliError::incomplete_turn(
            "google",
            IncompleteTurnCause::RefusedBySafety,
        )));
        assert_eq!(json["kind"], "refused_by_safety");
        assert_eq!(json["hint"], "Rephrase the request and send it again.");
        assert_eq!(
            json["error"],
            "[google] The safety system stopped this response."
        );
        assert_eq!(json["retry_after_seconds"], serde_json::Value::Null);
    }

    /// The `--json-events` kind and the protocol code are two spellings of one
    /// decision; a cause that grew a third would be inventing a vocabulary.
    #[test]
    fn every_incomplete_cause_has_a_kind_and_a_code_a_client_can_branch_on() {
        let mut kinds = std::collections::HashSet::new();
        let mut codes: Vec<TurnFailureCode> = Vec::new();
        for cause in [
            IncompleteTurnCause::NoResponse,
            IncompleteTurnCause::RefusedBySafety,
            IncompleteTurnCause::OutputLimitReached,
        ] {
            assert!(!cause.summary().is_empty());
            assert!(!cause.next_move().is_empty());
            assert!(kinds.insert(cause.kind()), "{cause:?} shares a kind");
            assert!(!codes.contains(&cause.code()), "{cause:?} shares a code");
            codes.push(cause.code());
            assert!(
                agiworkforce_protocol::developer_session::TURN_FAILURE_CODES
                    .contains(&cause.code()),
                "{cause:?} names a code the protocol does not carry"
            );
        }
    }
}
