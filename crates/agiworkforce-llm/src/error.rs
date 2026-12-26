//! Structured provider errors and HTTP error-response classification.
//!
//! [`LlmError`] is the crate's app-neutral error type: apps map it onto their
//! own error enums at the facade boundary (the CLI maps to `CliError`, the
//! desktop to its stream error strings).

use std::time::Duration;

/// What a gateway's in-stream error frame says beyond its sentence. Each is
/// the sender's own statement; an absent field stays absent, never guessed.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct StreamFailureDetail {
    /// The gateway's closed failure code, e.g. `provider_rate_limited`.
    pub code: Option<String>,
    /// Seconds the provider itself said to wait.
    pub retry_after: Option<u64>,
    /// The reference a reader quotes to support.
    pub request_id: Option<String>,
}

/// A wait outside this range is a fault in the sender, not a fact to show.
const MAX_STATED_WAIT_SECS: u64 = 86_400;

impl StreamFailureDetail {
    /// Read the optional fields of an `x_stream_error` frame.
    pub fn from_frame(frame: &serde_json::Value) -> Self {
        let text = |key: &str| {
            frame
                .get(key)
                .and_then(serde_json::Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
        };
        Self {
            code: text("code"),
            retry_after: frame
                .get("retryAfterSeconds")
                .and_then(serde_json::Value::as_u64)
                .filter(|secs| (1..=MAX_STATED_WAIT_SECS).contains(secs)),
            request_id: text("requestId"),
        }
    }
}

/// Structured error from provider request/stream mechanics.
#[derive(Debug, thiserror::Error)]
pub enum LlmError {
    /// API-level errors from LLM providers (HTTP status, humanized body).
    #[error("[{provider}] API error (HTTP {status}): {message}")]
    Api {
        provider: String,
        status: u16,
        message: String,
    },
    /// Authentication failures (missing key, expired token, revoked).
    #[error("[{provider}] Authentication failed: {message}")]
    Auth { provider: String, message: String },
    /// The provider reported a failure inside an open stream, after the HTTP
    /// status was already sent; `retryable` is the provider's own verdict.
    #[error("[{provider}] Stream error: {message}")]
    StreamError {
        provider: String,
        message: String,
        retryable: bool,
        detail: StreamFailureDetail,
    },
    /// Rate limiting from the provider (`Retry-After` seconds when sent).
    #[error("[{provider}] Rate limited{}", retry_after.map(|s| format!(", retry after {s}s")).unwrap_or_default())]
    RateLimited {
        provider: String,
        retry_after: Option<u64>,
    },
    /// Network errors (connection refused, timeout, DNS) while sending.
    #[error("Network error ({url}): {message}")]
    Network { url: String, message: String },
    /// Context window overflow detected from the provider's error body.
    #[error("Context overflow for model '{model}'")]
    ContextOverflow { model: String },
    /// AGI Workforce managed-cloud paywall: the user's tier cap was reached
    /// (HTTP 429 + `{"kind":"paywall", ...}`), or the plan does not include
    /// the capability the request needs (a managed 403 whose code is in
    /// [`MANAGED_PLAN_REFUSAL_CODES`]; `feature` is then the capability id).
    #[error("Paywall: feature '{feature}' requires the {required_tier} plan: {reason}")]
    Paywall {
        feature: String,
        required_tier: String,
        reason: String,
    },
    #[error("[{provider}] {message}")]
    UsageLimit {
        provider: String,
        code: String,
        message: String,
        recovery_href: Option<String>,
        retry_after: Option<u64>,
    },
    /// The managed gateway refused the request because the account itself may
    /// not be used (locked, mid-recovery, suspended or deleted). Every model on
    /// the route gets the same answer, so it is neither retried nor rotated.
    /// `reason` and `recovery_path` are the gateway's own statements, absent
    /// when it sent none; `recovery_path` is already checked to be same-origin.
    #[error("[{provider}] {message}")]
    AccountUnavailable {
        provider: String,
        reason: Option<String>,
        message: String,
        recovery_path: Option<String>,
    },
    /// The stream produced no data within the idle window.
    ///
    /// The Display text intentionally reproduces the CLI's historical message
    /// (for a 300s window: "Streaming timed out: no data received for 5
    /// minutes"), the CLI facade surfaces it verbatim.
    #[error("Streaming timed out: no data received for {}", humanize_duration(*after))]
    IdleTimeout { after: Duration },
    /// Mid-stream read failure (connection dropped, TLS error, …).
    #[error("Error reading stream: {message}")]
    Read { message: String },
    /// The conversation carries content this provider cannot accept, so the
    /// request was never sent.
    #[error("[{provider}] {message}")]
    UnsupportedInput { provider: String, message: String },
}

impl LlmError {
    /// Stable machine-readable kind, used by conformance fixtures and app-side
    /// mapping tables.
    pub fn kind(&self) -> &'static str {
        match self {
            LlmError::Api { .. } => "api",
            LlmError::Auth { .. } => "auth",
            LlmError::RateLimited { .. } => "rate_limited",
            LlmError::Network { .. } => "network",
            LlmError::ContextOverflow { .. } => "context_overflow",
            LlmError::Paywall { .. } => "paywall",
            LlmError::UsageLimit { .. } => "usage_limit",
            LlmError::AccountUnavailable { .. } => "account_unavailable",
            LlmError::IdleTimeout { .. } => "idle_timeout",
            LlmError::Read { .. } => "read",
            LlmError::StreamError { .. } => "stream_error",
            LlmError::UnsupportedInput { .. } => "unsupported_input",
        }
    }

    /// Retry classification: rate limits and network errors always retry; API
    /// errors retry on 429/500/502/503/504 and Anthropic's 529 overload.
    pub fn is_retryable(&self) -> bool {
        match self {
            LlmError::RateLimited { .. } | LlmError::Network { .. } => true,
            LlmError::Api { status, .. } => is_retryable_api_status(*status),
            LlmError::StreamError { retryable, .. } => *retryable,
            _ => false,
        }
    }

    /// The wait the provider itself stated, when it stated one.
    pub fn retry_after(&self) -> Option<u64> {
        match self {
            LlmError::RateLimited { retry_after, .. } => *retry_after,
            LlmError::UsageLimit { retry_after, .. } => *retry_after,
            LlmError::StreamError { detail, .. } => detail.retry_after,
            _ => None,
        }
    }
}

/// HTTP statuses a provider answers when a later attempt may succeed:
/// 429/500/502/503/504 and Anthropic's 529 overload.
pub fn is_retryable_api_status(status: u16) -> bool {
    matches!(status, 429 | 500 | 502 | 503 | 504 | 529)
}

/// Render a duration the way the CLI's historical timeout message did:
/// whole minutes as "N minutes", everything else as seconds.
fn humanize_duration(d: Duration) -> String {
    let secs = d.as_secs();
    if secs >= 60 && secs.is_multiple_of(60) {
        let minutes = secs / 60;
        if minutes == 1 {
            "1 minute".to_string()
        } else {
            format!("{minutes} minutes")
        }
    } else if secs == 1 {
        "1 second".to_string()
    } else {
        format!("{secs} seconds")
    }
}

/// Managed-cloud paywall body, parsed from
/// `{"kind":"paywall","feature":"chat","requiredTier":"premium","reason":"..."}`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PaywallNotice {
    pub feature: String,
    pub required_tier: String,
    pub reason: String,
}

/// Attempt to parse a paywall JSON body returned by the AGI Workforce
/// managed-cloud API when a user exceeds 150% of their tier quota. Returns
/// `None` when the body is not a paywall payload so callers can fall back to
/// regular rate-limit handling.
pub fn parse_paywall_body(body: &str) -> Option<PaywallNotice> {
    let v: serde_json::Value = serde_json::from_str(body).ok()?;
    if v.get("kind").and_then(|k| k.as_str()) != Some("paywall") {
        return None;
    }
    let feature = v
        .get("feature")
        .and_then(|f| f.as_str())
        .unwrap_or("chat")
        .to_string();
    let required_tier = v
        .get("requiredTier")
        .and_then(|t| t.as_str())
        .unwrap_or("premium")
        .to_string();
    let reason = v
        .get("reason")
        .and_then(|r| r.as_str())
        .unwrap_or("Monthly token quota exceeded")
        .to_string();
    Some(PaywallNotice {
        feature,
        required_tier,
        reason,
    })
}

/// Managed 403 codes that refuse a request because the account's plan lacks a
/// capability, paired with that capability's billing-catalog id
/// (`packages/contracts/types/src/billing-catalog.ts`). The server sends each
/// from `managedCloudSurfaceRefusal` in
/// `apps/web/app/api/llm/v1/chat/completions/lib/request-surface.ts`.
pub const MANAGED_PLAN_REFUSAL_CODES: [(&str, &str); 1] =
    [("developer_surface_plan_required", "developer_surfaces")];

/// Parse a managed-cloud plan refusal,
/// `{"error":{"code":"developer_surface_plan_required","message":"...","requiredTier":"premium"}}`,
/// into the paywall it describes. `None` for any other body, and for a refusal
/// that names no plan, so the caller keeps its generic handling.
pub fn parse_plan_refusal_body(body: &str) -> Option<PaywallNotice> {
    let v: serde_json::Value = serde_json::from_str(body.trim()).ok()?;
    let error = v.get("error")?;
    let code = error.get("code")?.as_str()?.trim();
    let (_, capability) = MANAGED_PLAN_REFUSAL_CODES
        .iter()
        .find(|(known, _)| *known == code)?;
    let required_tier = error
        .get("requiredTier")
        .and_then(|t| t.as_str())
        .map(str::trim)
        .filter(|t| !t.is_empty())?
        .to_string();
    let reason = error
        .get("message")
        .and_then(|m| m.as_str())
        .map(str::trim)
        .filter(|m| !m.is_empty())
        .unwrap_or_default()
        .to_string();
    Some(PaywallNotice {
        feature: (*capability).to_string(),
        required_tier,
        reason,
    })
}

/// A managed 403 that refuses the account rather than the request, parsed from
/// `{"error":{"code":"ACCOUNT_UNAVAILABLE","message":"...","details":{"reason":"suspended","recoveryPath":"/appeal"}}}`.
/// The chat gateway sends the code in lower case, the API routes in upper case.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountRefusalNotice {
    pub reason: Option<String>,
    pub message: String,
    pub recovery_path: Option<String>,
}

/// Only a path on our own origin: a protocol-relative `//host` or `/\host` is
/// another site.
pub fn same_origin_path(value: &str) -> Option<&str> {
    (value.starts_with('/') && !value.starts_with("//") && !value.starts_with("/\\"))
        .then_some(value)
}

/// Read the account refusal out of a parsed error body. `None` for any other
/// body, and for a refusal with no sentence, so the caller keeps its generic
/// handling.
pub fn parse_account_refusal_value(body: &serde_json::Value) -> Option<AccountRefusalNotice> {
    let error = body.get("error")?;
    let code = error.get("code")?.as_str()?;
    if !code.eq_ignore_ascii_case("ACCOUNT_UNAVAILABLE") {
        return None;
    }
    let message = error
        .get("message")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|message| !message.is_empty())?
        .to_string();
    let details = error.get("details");
    let detail = |key: &str| {
        details
            .and_then(|details| details.get(key))
            .and_then(serde_json::Value::as_str)
    };
    Some(AccountRefusalNotice {
        reason: detail("reason").map(str::to_string),
        message,
        recovery_path: detail("recoveryPath")
            .and_then(same_origin_path)
            .map(str::to_string),
    })
}

/// [`parse_account_refusal_value`] for a response body still as text.
pub fn parse_account_refusal_body(body: &str) -> Option<AccountRefusalNotice> {
    parse_account_refusal_value(&serde_json::from_str(body.trim()).ok()?)
}

pub const MANAGED_USAGE_LIMIT_CODES: [&str; 13] = [
    "free_trial_token_budget_reached",
    "free_trial_model_only",
    "free_trial_feature_unavailable",
    "plan_upgrade_required",
    "rolling_five_hour_limit_reached",
    "rolling_weekly_limit_reached",
    "flagship_weekly_limit_reached",
    "insufficient_credits",
    "monthly_limit_exceeded",
    "monthly_credit_limit_reached",
    // An explicitly chosen model the usage left cannot cover; the server's
    // message names the lighter model it offers instead.
    "model_exceeds_remaining_usage",
    // A paid plan whose billing period ended without renewing (743a53a914).
    "billing_period_not_renewed",
    // Bought credits were to pay and do not cover the turn or its next step.
    "usage_credits_spent",
];

/// The `UsageLimit` code for a provider whose own quota or billing is spent.
/// The managed codes above name a window AGI Workforce meters; this one names
/// the reader's account at the provider, which no wait reopens.
pub const PROVIDER_QUOTA_EXHAUSTED_CODE: &str = "provider_quota_exhausted";

/// Error codes and types providers put on a 429 that means the account's
/// quota or billing is spent, not that requests are arriving too fast:
/// OpenAI and the hosts that copy it put `insufficient_quota` in `error.type`
/// (its `error.code` then names the cause, such as `credit_balance_exhausted`
/// or `organization_spend_limit_exceeded`), and Moonshot sends
/// `exceeded_current_quota_error`. Both are in the providers' own error
/// tables (developers.openai.com error codes, platform.kimi.ai errors).
const SPENT_QUOTA_CODES: [&str; 2] = ["insufficient_quota", "exceeded_current_quota_error"];

/// The provider's own sentence when a 429 body says the account's quota or
/// billing is spent. `None` for an ordinary rate limit, whose body carries no
/// such code, so the caller keeps its retry handling.
pub fn spent_quota_message(body: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(body.trim()).ok()?;
    let named = |node: &serde_json::Value| {
        ["code", "type"].iter().any(|key| {
            node.get(*key)
                .and_then(serde_json::Value::as_str)
                .map(|value| value.trim().to_ascii_lowercase())
                .is_some_and(|value| SPENT_QUOTA_CODES.contains(&value.as_str()))
        })
    };
    if !(v.get("error").is_some_and(named) || named(&v)) {
        return None;
    }
    Some(humanize_error_body(body).unwrap_or_else(|| {
        "The provider reports this account's quota or billing is used up.".to_string()
    }))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UsageLimitNotice {
    pub code: String,
    pub message: String,
    pub recovery_href: Option<String>,
}

pub fn parse_usage_limit_body(body: &str) -> Option<UsageLimitNotice> {
    let v: serde_json::Value = serde_json::from_str(body.trim()).ok()?;
    let error = v.get("error")?;
    let code = error.get("code")?.as_str()?.trim().to_ascii_lowercase();
    if !MANAGED_USAGE_LIMIT_CODES.contains(&code.as_str()) {
        return None;
    }
    let message = error
        .get("message")
        .and_then(|m| m.as_str())
        .map(str::trim)
        .filter(|m| !m.is_empty())
        .unwrap_or("Usage limit reached.")
        .to_string();
    let recovery_href = error
        .pointer("/recovery/href")
        .and_then(|h| h.as_str())
        .filter(|h| h.starts_with('/') && !h.starts_with("//"))
        .map(str::to_string);
    Some(UsageLimitNotice {
        code,
        message,
        recovery_href,
    })
}

/// The code a request too long for the model's context window is reported by.
pub const CONTEXT_OVERFLOW_CODE: &str = "context_length_exceeded";

/// Check whether an error message looks like a context window overflow.
pub fn looks_like_context_overflow(msg: &str) -> bool {
    let lower = msg.to_lowercase();
    // "context deadline exceeded" is a server's own time limit.
    (lower.contains("context")
        && !lower.contains("deadline")
        && (lower.contains("exceed")
            || lower.contains("too long")
            || lower.contains("overflow")
            || lower.contains("maximum")))
        || lower.contains("prompt is too long")
        || (lower.contains("input token count") && lower.contains("exceed"))
}

/// Whether an in-stream failure is a request too long for the model. A code
/// that names another cause decides before the sentence does; a general one,
/// such as `server_error`, does not.
pub(crate) fn is_context_overflow(code: Option<&str>, message: &str) -> bool {
    code == Some(CONTEXT_OVERFLOW_CODE)
        || (!code.is_some_and(names_a_passing_condition) && looks_like_context_overflow(message))
}

/// A server that relays another one's failure can put the whole JSON body in
/// its own sentence; a sentence nested deeper than this is shown as it came.
const MAX_NESTED_ERRORS: usize = 4;

/// What an `error` frame inside an open stream says: the sentence of whoever
/// failed, and its code. `None` for `null`, which some servers send on every
/// frame to say that nothing is wrong.
pub(crate) fn in_stream_failure(
    provider: &str,
    error: &serde_json::Value,
    unstated: &str,
) -> Option<LlmError> {
    if error.is_null() {
        return None;
    }
    let (message, code) = innermost_failure(error, MAX_NESTED_ERRORS);
    let message = message.unwrap_or_else(|| unstated.to_string());
    let overflow = is_context_overflow(code.as_deref(), &message);
    Some(LlmError::StreamError {
        provider: provider.to_string(),
        retryable: !overflow && code.as_deref().is_some_and(is_transient_failure_code),
        message,
        detail: StreamFailureDetail {
            code: if overflow {
                Some(CONTEXT_OVERFLOW_CODE.to_string())
            } else {
                code
            },
            ..StreamFailureDetail::default()
        },
    })
}

fn innermost_failure(error: &serde_json::Value, depth: usize) -> (Option<String>, Option<String>) {
    let sentence = error
        .as_str()
        .or_else(|| error.get("message").and_then(serde_json::Value::as_str))
        .or_else(|| error.get("error").and_then(serde_json::Value::as_str))
        .map(str::trim)
        .filter(|text| !text.is_empty());
    let named = |key: &str| {
        error
            .get(key)
            .and_then(serde_json::Value::as_str)
            .map(str::trim)
            .filter(|code| !code.is_empty())
            .map(str::to_string)
    };
    let numbered = || {
        error
            .get("code")
            .and_then(serde_json::Value::as_u64)
            .map(|code| code.to_string())
    };
    let code = named("code")
        .or_else(|| named("status"))
        .or_else(numbered)
        .or_else(|| named("type"));
    let nested = error
        .pointer("/metadata/raw")
        .and_then(serde_json::Value::as_str)
        .and_then(json_object_in)
        .or_else(|| sentence.and_then(json_object_in))
        .or_else(|| {
            error
                .get("error")
                .filter(|inner| inner.is_object())
                .cloned()
        })
        .filter(|_| depth > 0);
    let Some(nested) = nested else {
        return (sentence.map(str::to_string), code);
    };
    let (inner_message, inner_code) = innermost_failure(&nested, depth - 1);
    match inner_message {
        Some(message) => (Some(message), inner_code.or(code)),
        None => (sentence.map(str::to_string), code),
    }
}

/// The JSON object a sentence carries, such as the body of another server's
/// answer after "returned 400:".
fn json_object_in(text: &str) -> Option<serde_json::Value> {
    let start = text.find('{')?;
    serde_json::Deserializer::from_str(&text[start..])
        .into_iter::<serde_json::Value>()
        .next()?
        .ok()
        .filter(serde_json::Value::is_object)
}

/// Whether a failure code names something that sending the same request again
/// may not meet.
fn is_transient_failure_code(code: &str) -> bool {
    if let Ok(status) = code.parse::<u16>() {
        return is_retryable_api_status(status);
    }
    names_a_passing_condition(code)
        || matches!(
            code.to_ascii_lowercase().as_str(),
            "api_error" | "server_error" | "internal_server_error" | "internal"
        )
}

/// A code that says the server is busy, limited or too slow.
fn names_a_passing_condition(code: &str) -> bool {
    if let Ok(status) = code.parse::<u16>() {
        return is_passing_status(status);
    }
    matches!(
        code.to_ascii_lowercase().as_str(),
        "overloaded_error"
            | "overloaded"
            | "service_unavailable"
            | "rate_limit_error"
            | "rate_limit_exceeded"
            | "timeout"
            | "unavailable"
            | "resource_exhausted"
            | "deadline_exceeded"
    )
}

fn is_passing_status(status: u16) -> bool {
    matches!(status, 408 | 429 | 502 | 503 | 504 | 529)
}

/// Infer provider name from a base URL for error reporting.
///
/// Best-effort fallback only, callers that know the provider should pass its
/// name via [`crate::ProviderSpec::id`]. Local OpenAI-compatible servers
/// (LM Studio, Ollama, …) can't be distinguished from each other by host
/// alone, so a `localhost`/`127.0.0.1` URL is labeled the generic "local".
pub fn provider_name_from_url(url: &str) -> &'static str {
    if url.contains("anthropic") {
        "anthropic"
    } else if url.contains("openai") {
        "openai"
    } else if url.contains("mistral") {
        "mistral"
    } else if url.contains("xai") || url.contains("grok") {
        "xai"
    } else if url.contains("deepseek") {
        "deepseek"
    } else if url.contains("groq") {
        "groq"
    } else if url.contains("openrouter") {
        "openrouter"
    } else if url.contains("ollama.com") {
        "ollama-cloud"
    } else if url.contains("localhost") || url.contains("127.0.0.1") {
        "local"
    } else {
        "unknown"
    }
}

/// Extract the best human-readable message from a provider error body. Handles
/// the common shapes, `{"error":{"message":"…"}}` (OpenAI/OpenRouter),
/// `{"error":"…"}`, `{"message":"…"}`, `{"detail":"…"}`, plus OpenRouter's
/// nested `{"error":{"metadata":{"raw":"{…}"}}}` where the real provider message
/// is a JSON string buried inside `metadata.raw`. Returns `None` when nothing
/// usable is found so callers can pick an appropriate fallback.
pub fn humanize_error_body(body: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(body.trim()).ok()?;

    // OpenRouter wraps the upstream provider's error as a JSON *string* under
    // error.metadata.raw, unwrap it for the most specific message.
    if let Some(raw) = v.pointer("/error/metadata/raw").and_then(|r| r.as_str())
        && let Ok(inner) = serde_json::from_str::<serde_json::Value>(raw)
    {
        let inner_msg = inner
            .get("error")
            .and_then(|e| {
                e.as_str()
                    .or_else(|| e.get("message").and_then(|m| m.as_str()))
            })
            .or_else(|| inner.get("message").and_then(|m| m.as_str()));
        if let Some(m) = inner_msg.map(str::trim).filter(|m| !m.is_empty()) {
            return Some(m.to_string());
        }
    }

    let msg = v
        .get("error")
        .and_then(|e| {
            e.get("message")
                .and_then(|m| m.as_str())
                .or_else(|| e.as_str())
        })
        .or_else(|| v.get("message").and_then(|m| m.as_str()))
        .or_else(|| v.get("detail").and_then(|m| m.as_str()));
    msg.map(str::trim)
        .filter(|m| !m.is_empty())
        .map(str::to_string)
}

/// Turn a provider's 401/403 error body into a concise, human-readable message
/// instead of dumping raw JSON at the user. Falls back to a generic auth line
/// when the body is empty or unparseable, so we never echo raw JSON/HTML.
fn humanize_auth_error_body(body: &str) -> String {
    humanize_error_body(body).unwrap_or_else(|| "invalid or expired API key".to_string())
}

/// Classify a non-success HTTP response into a structured [`LlmError`].
///
/// Order of precedence (matching the CLI's historical per-dialect flow):
/// 1. context-overflow sniffing on the body, unless the status names a passing
///    condition such as a rate limit or a timeout
/// 2. provider-specific overrides (Anthropic 529, OpenAI 404, Google 400 key)
/// 3. 401 and upstream 403 → Auth; a managed 403 plan refusal → Paywall, any
///    other managed 403 retains its access refusal
/// 4. 429 → managed-cloud paywall body, a provider's spent-quota code
///    (`UsageLimit`, never retried), else RateLimited (with `Retry-After`)
/// 5. everything else → Api with a humanized message
pub fn classify_error_response(
    provider: &str,
    model: &str,
    status: u16,
    retry_after: Option<&str>,
    body: &str,
) -> LlmError {
    if matches!(status, 402 | 429)
        && let Some(limit) = parse_usage_limit_body(body)
    {
        return LlmError::UsageLimit {
            provider: provider.to_string(),
            code: limit.code,
            message: limit.message,
            recovery_href: limit.recovery_href,
            retry_after: retry_after.and_then(|s| s.trim().parse::<u64>().ok()),
        };
    }

    if status == 403
        && provider == "managed_cloud"
        && let Some(refusal) = parse_plan_refusal_body(body)
    {
        return LlmError::Paywall {
            feature: refusal.feature,
            required_tier: refusal.required_tier,
            reason: refusal.reason,
        };
    }

    // Ahead of the overflow sniff: a refusal sentence is prose the account
    // owner reads, and it must never be mistaken for a request-size failure.
    if status == 403
        && provider == "managed_cloud"
        && let Some(refusal) = parse_account_refusal_body(body)
    {
        return LlmError::AccountUnavailable {
            provider: provider.to_string(),
            reason: refusal.reason,
            message: refusal.message,
            recovery_path: refusal.recovery_path,
        };
    }

    if !is_passing_status(status) && looks_like_context_overflow(body) {
        return LlmError::ContextOverflow {
            model: model.to_string(),
        };
    }

    // Provider-specific error messages
    match (provider, status) {
        ("anthropic", 529) => {
            return LlmError::Api {
                provider: provider.to_string(),
                status,
                message: "Anthropic is overloaded. Try again in a moment.".to_string(),
            };
        }
        ("openai", 404) => {
            return LlmError::Api {
                provider: provider.to_string(),
                status,
                message: "Model not found or not available".to_string(),
            };
        }
        ("google", 400) if body.to_lowercase().contains("api key") => {
            return LlmError::Auth {
                provider: provider.to_string(),
                message: "Invalid Google API key".to_string(),
            };
        }
        _ => {}
    }

    match status {
        401 | 403 if status == 401 || provider != "managed_cloud" => LlmError::Auth {
            provider: provider.to_string(),
            message: humanize_auth_error_body(body),
        },
        429 => {
            // AGI Workforce managed-cloud paywall: 429 + {"kind":"paywall", ...}
            // Takes precedence over generic rate-limit handling.
            if let Some(pw) = parse_paywall_body(body) {
                return LlmError::Paywall {
                    feature: pw.feature,
                    required_tier: pw.required_tier,
                    reason: pw.reason,
                };
            }
            let secs = retry_after.and_then(|s| s.trim().parse::<u64>().ok());
            // A spent quota is the reader's own account, and a retry sends the
            // same request into the same refusal. The managed gateway's own
            // upstream quota is the platform's to fix, so it stays a 429 here.
            if provider != "managed_cloud"
                && let Some(message) = spent_quota_message(body)
            {
                return LlmError::UsageLimit {
                    provider: provider.to_string(),
                    code: PROVIDER_QUOTA_EXHAUSTED_CODE.to_string(),
                    message,
                    recovery_href: None,
                    // No wait reopens a spent quota, so none is stated.
                    retry_after: None,
                };
            }
            LlmError::RateLimited {
                provider: provider.to_string(),
                retry_after: secs,
            }
        }
        _ => {
            // Never surface a raw JSON/HTML body to the user. Extract the
            // human-readable message; fall back to a terse HTTP line.
            let message = humanize_error_body(body)
                .unwrap_or_else(|| format!("request failed (HTTP {status})"));
            LlmError::Api {
                provider: provider.to_string(),
                status,
                message,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn managed_developer_surface_refusal_is_a_paywall_with_its_tier() {
        let body = r#"{"error":{"code":"developer_surface_plan_required","message":"Your plan does not include Cloud in the CLI and VS Code.","requiredTier":"premium","type":"invalid_request_error"}}"#;
        let error = classify_error_response("managed_cloud", "owned-model", 403, None, body);
        assert!(
            matches!(
                &error,
                LlmError::Paywall { feature, required_tier, reason }
                    if feature == "developer_surfaces"
                        && required_tier == "premium"
                        && reason == "Your plan does not include Cloud in the CLI and VS Code."
            ),
            "{error}"
        );
        assert!(!error.is_retryable());
    }

    const SUSPENDED_BODY: &str = r#"{"error":{"code":"ACCOUNT_UNAVAILABLE","message":"Your account has been suspended.","details":{"reason":"suspended","recoveryPath":"/appeal"}}}"#;

    #[test]
    fn a_managed_account_refusal_keeps_its_reason_and_recovery_path() {
        let error =
            classify_error_response("managed_cloud", "owned-model", 403, None, SUSPENDED_BODY);
        assert!(
            matches!(
                &error,
                LlmError::AccountUnavailable { reason, message, recovery_path, .. }
                    if reason.as_deref() == Some("suspended")
                        && message == "Your account has been suspended."
                        && recovery_path.as_deref() == Some("/appeal")
            ),
            "{error}"
        );
        assert_eq!(error.kind(), "account_unavailable");
        assert!(!error.is_retryable());
    }

    #[test]
    fn the_gateway_spells_the_refusal_code_in_lower_case() {
        let body = r#"{"error":{"code":"account_unavailable","message":"This account has been deleted.","details":{"reason":"deleted"}}}"#;
        let error = classify_error_response("managed_cloud", "owned-model", 403, None, body);
        assert!(
            matches!(
                &error,
                LlmError::AccountUnavailable { reason, recovery_path: None, .. }
                    if reason.as_deref() == Some("deleted")
            ),
            "{error}"
        );
    }

    #[test]
    fn a_recovery_path_on_another_origin_is_dropped() {
        for hostile in [
            "//evil.example/appeal",
            "/\\evil.example",
            "https://evil.example",
            "appeal",
        ] {
            let body = serde_json::json!({"error": {"code": "ACCOUNT_UNAVAILABLE", "message": "No.", "details": {"reason": "suspended", "recoveryPath": hostile}}});
            let notice = parse_account_refusal_value(&body).expect("a refusal with a sentence");
            assert_eq!(notice.recovery_path, None, "{hostile}");
        }
    }

    #[test]
    fn an_account_refusal_needs_a_sentence_a_managed_403_and_the_code() {
        let silent = r#"{"error":{"code":"ACCOUNT_UNAVAILABLE","message":"  ","details":{"reason":"locked"}}}"#;
        assert!(parse_account_refusal_body(silent).is_none());
        assert!(matches!(
            classify_error_response("managed_cloud", "owned-model", 403, None, silent),
            LlmError::Api { status: 403, .. }
        ));
        // Another provider's 403 never reads as the AGI account refusal.
        assert!(matches!(
            classify_error_response("anthropic", "owned-model", 403, None, SUSPENDED_BODY),
            LlmError::Auth { .. }
        ));
        // A 401 is a credential problem, not an account standing.
        assert!(matches!(
            classify_error_response("managed_cloud", "owned-model", 401, None, SUSPENDED_BODY),
            LlmError::Auth { .. }
        ));
        let other = r#"{"error":{"code":"FORBIDDEN","message":"Nope."}}"#;
        assert!(parse_account_refusal_body(other).is_none());
        assert!(parse_account_refusal_body("not json").is_none());
    }

    #[test]
    fn a_plan_refusal_body_on_401_or_an_upstream_403_stays_an_auth_failure() {
        let body = r#"{"error":{"code":"developer_surface_plan_required","message":"Managed coding requires a plan upgrade.","requiredTier":"premium"}}"#;
        assert!(matches!(
            classify_error_response("managed_cloud", "owned-model", 401, None, body),
            LlmError::Auth { .. }
        ));
        assert!(matches!(
            classify_error_response("anthropic", "owned-model", 403, None, body),
            LlmError::Auth { .. }
        ));
    }

    #[test]
    fn any_other_managed_forbidden_preserves_its_access_refusal() {
        let body = r#"{"error":{"code":"managed_cloud_surface_unknown","message":"This credential is not bound to an AGI client."}}"#;
        let error = classify_error_response("managed_cloud", "owned-model", 403, None, body);
        assert!(
            matches!(&error, LlmError::Api { status: 403, message, .. } if message == "This credential is not bound to an AGI client."),
            "{error}"
        );
        assert!(!error.is_retryable());
    }

    #[test]
    fn a_plan_refusal_that_names_no_plan_is_not_a_paywall() {
        let body = r#"{"error":{"code":"developer_surface_plan_required","message":"Upgrade."}}"#;
        assert!(parse_plan_refusal_body(body).is_none());
        assert!(matches!(
            classify_error_response("managed_cloud", "owned-model", 403, None, body),
            LlmError::Api { status: 403, .. }
        ));
    }

    // -- Context overflow detection --

    #[test]
    fn context_overflow_detects_exceed() {
        assert!(looks_like_context_overflow(
            "This request's context exceeds the model's maximum"
        ));
    }

    #[test]
    fn context_overflow_detects_too_long() {
        assert!(looks_like_context_overflow(
            "The context is too long for this model"
        ));
    }

    #[test]
    fn context_overflow_detects_overflow() {
        assert!(looks_like_context_overflow(
            "context overflow: token limit reached"
        ));
    }

    #[test]
    fn context_overflow_detects_maximum() {
        assert!(looks_like_context_overflow(
            "context length exceeds maximum allowed"
        ));
    }

    #[test]
    fn context_overflow_ignores_unrelated() {
        assert!(!looks_like_context_overflow("invalid api key"));
        assert!(!looks_like_context_overflow("rate limited"));
        assert!(!looks_like_context_overflow("exceeded quota")); // no "context"
        assert!(!looks_like_context_overflow("context deadline exceeded"));
    }

    #[test]
    fn a_passing_status_is_not_a_request_that_is_too_long() {
        let body = r#"{"error":{"message":"Maximum context tokens per minute reached"}}"#;
        for status in [429, 503, 504] {
            let error = classify_error_response("local", "owned-model", status, None, body);
            assert!(
                !matches!(error, LlmError::ContextOverflow { .. }),
                "{status}: {error}"
            );
        }
        assert!(matches!(
            classify_error_response("local", "owned-model", 400, None, body),
            LlmError::ContextOverflow { .. }
        ));
    }

    // -- Provider-specific error messages --

    #[test]
    fn anthropic_529_overloaded() {
        let err = classify_error_response("anthropic", "m", 529, None, "overloaded");
        assert!(
            err.to_string().contains("Anthropic is overloaded"),
            "Expected overloaded message, got: {err}"
        );
        assert!(err.is_retryable());
    }

    #[test]
    fn openai_404_model_not_found() {
        let err = classify_error_response("openai", "m", 404, None, "model does not exist");
        assert!(
            err.to_string().contains("Model not found or not available"),
            "Expected model-not-found message, got: {err}"
        );
    }

    #[test]
    fn google_400_bad_api_key() {
        let err = classify_error_response(
            "google",
            "m",
            400,
            None,
            "API key not valid. Please pass a valid API key.",
        );
        assert!(
            err.to_string().contains("Invalid Google API key"),
            "Expected api-key message, got: {err}"
        );
    }

    #[test]
    fn google_400_without_api_key_text_is_generic() {
        let err = classify_error_response("google", "m", 400, None, "some other bad request");
        assert!(
            !err.to_string().contains("Invalid Google API key"),
            "Should not show api-key message for unrelated 400: {err}"
        );
    }

    // -- Standard codes --

    #[test]
    fn classify_401_as_auth() {
        let err = classify_error_response("openai", "m", 401, None, "invalid key");
        assert!(
            matches!(err, LlmError::Auth { .. }),
            "401 should be auth: {err}"
        );
        assert!(err.to_string().contains("Authentication failed"));
    }

    #[test]
    fn classify_429_as_rate_limited_with_retry_after() {
        let err = classify_error_response("anthropic", "m", 429, Some("30"), "rate limited");
        assert!(matches!(
            err,
            LlmError::RateLimited {
                retry_after: Some(30),
                ..
            }
        ));
        assert!(err.is_retryable());
        assert_eq!(err.retry_after(), Some(30));
    }

    #[test]
    fn classify_500_as_retryable_api_error() {
        let err = classify_error_response("google", "m", 500, None, "internal error");
        assert!(matches!(err, LlmError::Api { status: 500, .. }));
        assert!(err.is_retryable());
    }

    // WEB-DURABLE-FALLBACK-ROUTE-UNTESTED-01: the managed chat route answers a
    // turn still held by its durable run with this body. A resend carries a new
    // Idempotency-Key and would start the turn a second time.
    #[test]
    fn managed_turn_still_running_is_not_retried() {
        let body = r#"{"error":{"message":"This reply is still being worked on but could not be shown here. Reload the chat in a moment to see it.","type":"server_error","code":"agent_turn_unreachable","run_id":"run-1"}}"#;
        let err = classify_error_response("managed_cloud", "m", 409, None, body);
        assert!(matches!(err, LlmError::Api { status: 409, .. }), "{err}");
        assert!(!err.is_retryable());
        assert!(err.to_string().contains("still being worked on"), "{err}");
    }

    #[test]
    fn classify_400_api_error_is_not_retryable() {
        let err = classify_error_response("openai", "m", 400, None, "bad request");
        assert!(!err.is_retryable());
    }

    #[test]
    fn classify_402_humanizes_nested_openrouter_error_no_raw_json() {
        // OpenRouter buries the real provider message in error.metadata.raw.
        let body = r#"{"error":{"message":"Provider returned error","code":402,"metadata":{"raw":"{\"error\":\"API key USD spend limit exceeded.\"}","provider_name":"Venice"}}}"#;
        let err = classify_error_response("openrouter", "m", 402, None, body);
        let msg = err.to_string();
        assert!(
            msg.contains("spend limit"),
            "should surface the nested provider message: {msg}"
        );
        assert!(
            !msg.contains("metadata") && !msg.contains("{\""),
            "must not echo raw JSON: {msg}"
        );
    }

    #[test]
    fn humanize_error_body_extracts_standard_and_nested_shapes() {
        assert_eq!(
            humanize_error_body(r#"{"error":{"message":"boom"}}"#).as_deref(),
            Some("boom")
        );
        assert_eq!(
            humanize_error_body(r#"{"message":"hi"}"#).as_deref(),
            Some("hi")
        );
        assert_eq!(
            humanize_error_body(r#"{"error":"plain"}"#).as_deref(),
            Some("plain")
        );
        assert_eq!(humanize_error_body("not json at all"), None);
        let nested = r#"{"error":{"metadata":{"raw":"{\"error\":\"real msg\"}"}}}"#;
        assert_eq!(humanize_error_body(nested).as_deref(), Some("real msg"));
    }

    // -- Paywall detection --

    #[test]
    fn parse_paywall_body_detects_paywall_json() {
        let body = r#"{"kind":"paywall","feature":"chat","requiredTier":"premium","reason":"Monthly token quota exceeded (150%)"}"#;
        let pw = parse_paywall_body(body).expect("should parse paywall body");
        assert_eq!(pw.feature, "chat");
        assert_eq!(pw.required_tier, "premium");
        assert_eq!(pw.reason, "Monthly token quota exceeded (150%)");
    }

    #[test]
    fn parse_paywall_body_returns_none_for_non_paywall_429() {
        let body = r#"{"error":{"type":"rate_limit_error","message":"Rate limit exceeded"}}"#;
        assert!(parse_paywall_body(body).is_none());
    }

    #[test]
    fn parse_paywall_body_returns_none_for_empty_body() {
        assert!(parse_paywall_body("").is_none());
        assert!(parse_paywall_body("null").is_none());
    }

    #[test]
    fn classify_returns_paywall_for_managed_cloud_429() {
        let body = r#"{"kind":"paywall","feature":"chat","requiredTier":"premium","reason":"Premium features require upgrade"}"#;
        let err = classify_error_response("agiworkforce", "m", 429, None, body);
        assert!(matches!(err, LlmError::Paywall { .. }), "got: {err}");
    }

    #[test]
    fn classify_returns_rate_limited_for_plain_429() {
        let err = classify_error_response(
            "agiworkforce",
            "m",
            429,
            None,
            r#"{"error":"rate limited"}"#,
        );
        assert!(matches!(
            err,
            LlmError::RateLimited {
                retry_after: None,
                ..
            }
        ));
    }

    #[test]
    fn a_429_that_names_a_spent_quota_is_a_usage_limit_that_is_never_retried() {
        let body = r#"{"error":{"message":"You exceeded your current quota, please check your plan and billing details.","type":"insufficient_quota","param":null,"code":"insufficient_quota"}}"#;
        let err = classify_error_response("openai", "m", 429, Some("1"), body);
        assert!(
            matches!(
                &err,
                LlmError::UsageLimit { code, message, .. }
                    if code == PROVIDER_QUOTA_EXHAUSTED_CODE
                        && message.starts_with("You exceeded your current quota")
            ),
            "{err}"
        );
        assert!(!err.is_retryable());
        assert!(
            matches!(
                &err,
                LlmError::UsageLimit {
                    retry_after: None,
                    ..
                }
            ),
            "a spent quota states no wait: {err}"
        );
    }

    #[test]
    fn each_spent_quota_code_is_read_from_the_error_or_the_top_level() {
        for body in [
            r#"{"error":{"code":"insufficient_quota","message":"out"}}"#,
            r#"{"error":{"type":"INSUFFICIENT_QUOTA","message":"out"}}"#,
            r#"{"error":{"type":"insufficient_quota","code":"credit_balance_exhausted","message":"out"}}"#,
            r#"{"error":{"type":"exceeded_current_quota_error","message":"out"}}"#,
            r#"{"code":"insufficient_quota","message":"out"}"#,
        ] {
            assert_eq!(spent_quota_message(body).as_deref(), Some("out"), "{body}");
        }
    }

    #[test]
    fn an_ordinary_429_body_is_not_a_spent_quota() {
        for body in [
            r#"{"error":{"type":"rate_limit_error","message":"Rate limit exceeded"}}"#,
            r#"{"error":{"code":"rate_limit_exceeded","message":"Rate limit reached for requests"}}"#,
            "too many requests",
            "",
        ] {
            assert_eq!(spent_quota_message(body), None, "{body}");
            let err = classify_error_response("openai", "m", 429, Some("2"), body);
            assert!(
                matches!(
                    err,
                    LlmError::RateLimited {
                        retry_after: Some(2),
                        ..
                    }
                ),
                "{body}: {err}"
            );
            assert!(err.is_retryable());
        }
    }

    #[test]
    fn the_managed_gateways_own_upstream_quota_stays_a_rate_limit() {
        let body = r#"{"error":{"code":"insufficient_quota","message":"upstream"}}"#;
        let err = classify_error_response("managed_cloud", "m", 429, None, body);
        assert!(matches!(err, LlmError::RateLimited { .. }), "{err}");
    }

    // -- Idle timeout display parity with the legacy CLI message --

    #[test]
    fn idle_timeout_display_matches_cli_legacy_text_for_300s() {
        let err = LlmError::IdleTimeout {
            after: Duration::from_secs(300),
        };
        assert_eq!(
            err.to_string(),
            "Streaming timed out: no data received for 5 minutes"
        );
    }

    #[test]
    fn idle_timeout_display_for_other_windows() {
        assert_eq!(
            LlmError::IdleTimeout {
                after: Duration::from_secs(30)
            }
            .to_string(),
            "Streaming timed out: no data received for 30 seconds"
        );
        assert_eq!(
            LlmError::IdleTimeout {
                after: Duration::from_secs(60)
            }
            .to_string(),
            "Streaming timed out: no data received for 1 minute"
        );
    }

    #[test]
    fn provider_name_from_url_covers_known_hosts() {
        assert_eq!(
            provider_name_from_url("https://api.anthropic.com/v1"),
            "anthropic"
        );
        assert_eq!(
            provider_name_from_url("https://api.openai.com/v1"),
            "openai"
        );
        assert_eq!(provider_name_from_url("http://localhost:1234/v1"), "local");
        assert_eq!(
            provider_name_from_url("https://ollama.com/v1"),
            "ollama-cloud"
        );
        assert_eq!(provider_name_from_url("https://example.com"), "unknown");
    }
}
