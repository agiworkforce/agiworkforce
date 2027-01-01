//! Signature-preserving facade over the shared `agiworkforce-llm` provider
//! engine (Wave 5c1, `docs/plans/rust-engine-extraction-2026-07-09.md`).
//!
//! The provider MECHANICS, dialect request building, SSE/NDJSON decoding,
//! UTF-8 chunk reassembly, tool-call delta assembly, idle watchdog, and error
//! classification, live in `crates/agiworkforce-llm`. This module keeps the
//! CLI-side POLICY exactly where it was:
//!
//! - `stream_completion(...)` keeps its historical shape and takes how the
//!   session reached a managed route, so one gate holds every send to it;
//! - provider selection + key resolution (`provider_dispatch`) stay here,
//!   the crate receives opaque credentials via `ProviderSpec`;
//! - Ollama-local preflight (model availability, tool-support probing, the
//!   "running without tools" TUI notice) stays here, the crate has no TUI;
//! - crate `LlmError`s are mapped back onto `CliError` / the historical
//!   anyhow messages so retry/fallback matching in `agent/chat.rs` and all
//!   user-facing error text are byte-identical.

use anyhow::Result;
use reqwest::Client;
use std::collections::HashMap;

use agiworkforce_llm::{
    stream_chat, Auth, ChatOutcome, ChatRequest, Dialect, LlmError, OpenAiOpts, ProviderSpec,
    StreamEvent, ToolChoice,
};

use crate::cloud::ConversationRefusal;
use crate::config::CliConfig;
use crate::design_system::Effort;
use crate::errors::CliError;
use crate::model_catalog::{EffortParameter, EffortSupport};

use super::managed_approvals::{self, ManagedApprovalPause};
use super::{
    provider_dispatch::resolve_key, CompletionResult, ContentBlock, Message, MessageContent,
    OllamaMode, Provider, StreamCallback, ToolDefinition, STREAM_IDLE_TIMEOUT,
};

pub const WEB_SEARCH_TOOL: &str = "web_search";

const REQUIRED_SEARCH_NUDGE: &str = "This turn requires live web results. Call the web search tool before you answer, base the answer on what it returns, and cite the pages you used. Do not answer from memory alone, and do not tell the user to search for themselves. If a search returns nothing usable, say so plainly instead of substituting your own recollection.";

tokio::task_local! {
    static SEARCH_TURN: ();
}

pub(crate) async fn searching<F: std::future::Future>(future: F) -> F::Output {
    SEARCH_TURN.scope((), future).await
}

fn search_turn() -> bool {
    SEARCH_TURN.try_with(|_| ()).is_ok()
}

tokio::task_local! {
    static SEARCH_OFFERED: ();
}

pub async fn offering_search<F: std::future::Future>(future: F) -> F::Output {
    SEARCH_OFFERED.scope((), future).await
}

fn search_offered() -> bool {
    SEARCH_OFFERED.try_with(|_| ()).is_ok()
}

tokio::task_local! {
    static ROUTING_PROFILE: &'static str;
}

pub(crate) async fn routed<F: std::future::Future>(
    profile: Option<&'static str>,
    future: F,
) -> F::Output {
    match profile {
        Some(profile) => ROUTING_PROFILE.scope(profile, future).await,
        None => future.await,
    }
}

fn routing_profile() -> Option<&'static str> {
    ROUTING_PROFILE.try_with(|profile| *profile).ok()
}

pub(crate) type ReasoningSink = std::sync::Arc<dyn Fn(&str) + Send + Sync>;

tokio::task_local! {
    static REASONING_SINK: ReasoningSink;
}

pub(crate) async fn forwarding_reasoning<F: std::future::Future>(
    sink: ReasoningSink,
    future: F,
) -> F::Output {
    REASONING_SINK.scope(sink, future).await
}

fn forward_reasoning(text: &str) {
    if text.is_empty() {
        return;
    }
    let _ = REASONING_SINK.try_with(|sink| sink(text));
}

fn with_search_nudge(messages: &[Message]) -> Vec<Message> {
    let mut nudged = messages.to_vec();
    if let Some(last_user) = nudged
        .iter_mut()
        .rev()
        .find(|message| message.role == "user")
    {
        match &mut last_user.content {
            MessageContent::Text(text) => {
                text.push_str("\n\n");
                text.push_str(REQUIRED_SEARCH_NUDGE);
            }
            MessageContent::Blocks(blocks) => blocks.push(ContentBlock::Text {
                text: REQUIRED_SEARCH_NUDGE.to_string(),
            }),
        }
    }
    nudged
}

/// Deadline for establishing a provider connection.
///
/// The engine's idle watchdog is constructed only after `send()` returns
/// headers, so before this bound existed a host that blackholes SYNs, a
/// captive portal, a dropped VPN, a firewalled egress, left the turn on the
/// spinner for the OS connect timeout with no diagnostic.
const PROVIDER_CONNECT_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);

/// The client for Managed and BYOK provider requests.
///
/// Built once: `stream_completion` used to construct a fresh `Client` per call,
/// which discards connection pooling and TLS session reuse on every tool-loop
/// continuation. The read deadline mirrors the engine's idle watchdog rather
/// than introducing a second bound, and there is deliberately no overall
/// request timeout, a streaming turn's total duration is legitimately
/// unbounded, so `.timeout()` here would cut long answers off mid-stream.
/// How long a stream from `provider_id` may go without a byte before it is
/// treated as dropped.
fn stream_idle_timeout(provider_id: &str) -> std::time::Duration {
    if provider_id == super::provider_name(&Provider::ManagedCloud) {
        super::MANAGED_STREAM_IDLE_TIMEOUT
    } else {
        STREAM_IDLE_TIMEOUT
    }
}

fn provider_client() -> &'static Client {
    static CLIENT: std::sync::OnceLock<Client> = std::sync::OnceLock::new();
    CLIENT.get_or_init(|| {
        provider_client_builder()
            .build()
            .unwrap_or_else(|_| Client::new())
    })
}

fn provider_client_builder() -> reqwest::ClientBuilder {
    let builder = Client::builder()
        .connect_timeout(PROVIDER_CONNECT_TIMEOUT)
        .read_timeout(STREAM_IDLE_TIMEOUT);
    #[cfg(test)]
    let builder = crate::native_process_test_fixture::refuse_outside(builder);
    builder
}

/// The client for an address the person set. It stays there: a redirect to
/// another host would carry the text and a key header with it.
fn own_address_client() -> Result<&'static Client> {
    static CLIENT: std::sync::OnceLock<std::result::Result<Client, reqwest::Error>> =
        std::sync::OnceLock::new();
    CLIENT
        .get_or_init(|| {
            provider_client_builder()
                .redirect(reqwest::redirect::Policy::custom(|attempt| {
                    let stays = attempt
                        .previous()
                        .last()
                        .is_some_and(|from| from.origin() == attempt.url().origin());
                    if !stays {
                        attempt.error(
                            "the address you set redirects to another one, which was not followed",
                        )
                    } else if attempt.previous().len() > 5 {
                        attempt.error("too many redirects")
                    } else {
                        attempt.follow()
                    }
                }))
                .build()
        })
        .as_ref()
        .map_err(|error| anyhow::anyhow!("failed to build the client for your address: {error}"))
}

fn local_provider_client() -> Result<&'static Client> {
    static CLIENT: std::sync::OnceLock<std::result::Result<Client, reqwest::Error>> =
        std::sync::OnceLock::new();
    CLIENT
        .get_or_init(|| {
            crate::local_models::local_client_builder()
                .connect_timeout(PROVIDER_CONNECT_TIMEOUT)
                .read_timeout(STREAM_IDLE_TIMEOUT)
                .build()
        })
        .as_ref()
        .map_err(|error| {
            anyhow::anyhow!("failed to build isolated Local inference client: {error}")
        })
}

/// An address on this machine is reached directly: a proxy from the
/// environment would take the text and the key off it.
pub(super) fn client_for_endpoint(
    provider: &Provider,
    endpoint: &super::endpoint::ProviderEndpoint,
) -> Result<&'static Client> {
    if crate::agent::provider_privacy_mode(provider) == crate::agent::PrivacyMode::Local
        || endpoint.is_on_this_machine()
    {
        local_provider_client()
    } else if endpoint.own_host.is_some() {
        own_address_client()
    } else {
        Ok(provider_client())
    }
}

/// Last-known Ollama tool-support result per model id, so a transient `/api/show`
/// probe failure can fall back to the last successful check instead of silently
/// stripping every tool from the turn.
static OLLAMA_TOOL_SUPPORT: std::sync::OnceLock<std::sync::Mutex<HashMap<String, bool>>> =
    std::sync::OnceLock::new();

fn cache_ollama_tool_support(model: &str, supported: bool) {
    if let Ok(mut m) = OLLAMA_TOOL_SUPPORT
        .get_or_init(|| std::sync::Mutex::new(HashMap::new()))
        .lock()
    {
        m.insert(model.to_string(), supported);
    }
}

fn cached_ollama_tool_support(model: &str) -> Option<bool> {
    OLLAMA_TOOL_SUPPORT
        .get()
        .and_then(|m| m.lock().ok().and_then(|g| g.get(model).copied()))
}

/// Surface a "running this turn without tools" notice: into the TUI transcript
/// when the full-screen UI owns the terminal, else to stderr (a raw `eprintln!`
/// would corrupt the alternate screen, which is why the TUI path is separate).
fn notify_tools_dropped(model: &str, reason: &str) {
    notify_without_tools(&format!("Local model '{model}': {reason}"));
}

fn notify_without_tools(reason: &str) {
    let msg = format!("{reason}. Running this turn without tools.");
    if crate::tui::tui_active() {
        crate::tui::push_tui_notice(msg);
    } else {
        eprintln!("AGI: {msg}");
    }
}

const QUOTA_WARNING_EVENT: &str = "quota_warning";
const USAGE_CREDITS_SCOPE: &str = "usage_credits";
const USAGE_CREDITS_NOTICE: &str = "Now using usage credits. Your plan limit is reached, so messages are billed to your credits. Run `agi usage` to see your balance.";

static LAST_QUOTA_WARNING: std::sync::Mutex<Option<(String, String)>> = std::sync::Mutex::new(None);

fn quota_warning_scope_label(scope: &str) -> Option<&'static str> {
    match scope {
        "rolling_five_hour" => Some("session allowance"),
        "rolling_weekly" => Some("weekly allowance"),
        "billing_period" => Some("billing period allowance"),
        _ => None,
    }
}

struct QuotaWarning {
    scope: String,
    level: String,
    notice: String,
}

fn quota_warning(data: &serde_json::Value) -> Option<QuotaWarning> {
    let header = data.get("value").and_then(|value| value.as_str())?;
    let fields: HashMap<&str, &str> = header
        .split(';')
        .filter_map(|part| part.split_once('='))
        .map(|(key, value)| (key.trim(), value.trim()))
        .collect();
    let level = fields.get("level").copied()?;
    let scope = fields.get("scope").copied()?;
    if scope == USAGE_CREDITS_SCOPE {
        return Some(QuotaWarning {
            scope: scope.to_string(),
            level: level.to_string(),
            notice: USAGE_CREDITS_NOTICE.to_string(),
        });
    }
    let used = fields
        .get("used_percent")
        .and_then(|value| value.parse::<u32>().ok())?;
    let window = quota_warning_scope_label(scope)?;
    Some(QuotaWarning {
        scope: scope.to_string(),
        level: level.to_string(),
        notice: format!(
            "You have used {}% of your {window}. Run `agi usage` to see what is left.",
            used.min(100)
        ),
    })
}

fn notify_quota_warning(data: &serde_json::Value) {
    let Some(warning) = quota_warning(data) else {
        return;
    };
    let key = (warning.scope, warning.level);
    let Ok(mut last) = LAST_QUOTA_WARNING.lock() else {
        return;
    };
    if last.as_ref() == Some(&key) {
        return;
    }
    *last = Some(key);
    drop(last);
    if crate::tui::tui_active() {
        crate::tui::push_tui_notice(warning.notice);
    } else {
        eprintln!("AGI: {}", warning.notice);
    }
}

async fn with_usage_limit_context(error: anyhow::Error, jwt: &str) -> anyhow::Error {
    let code = match error.downcast_ref::<CliError>() {
        Some(CliError::UsageLimit { code, .. }) => code.clone(),
        _ => return error,
    };
    let context = crate::usage_summary::usage_limit_context(jwt, &code).await;
    match error.downcast::<CliError>() {
        Ok(CliError::UsageLimit {
            code,
            message,
            recovery_href,
            retry_after,
            ..
        }) => CliError::UsageLimit {
            code,
            message,
            recovery_href,
            retry_after,
            resets_in: context.resets_in,
            resets_at: context.resets_at,
            alternative_model: context.alternative_model,
        }
        .into(),
        Ok(other) => other.into(),
        Err(error) => error,
    }
}

/// Attempt to parse a paywall JSON body returned by the AGI Workforce managed-cloud
/// API (`/api/llm/v1/chat/completions`) when a user exceeds 150 % of their tier quota.
///
/// Expected shape: `{"kind":"paywall","feature":"chat","requiredTier":"premium","reason":"..."}`
///
/// Returns `Some(CliError::Paywall {...})` when the body matches, `None` otherwise so
/// callers can fall back to the regular rate-limit error.
pub fn parse_paywall_body(body: &str) -> Option<CliError> {
    agiworkforce_llm::parse_paywall_body(body)
        .map(|pw| CliError::paywall(pw.feature, pw.required_tier, pw.reason))
}

// ---------------------------------------------------------------------------
// LlmError -> CliError / anyhow mapping
// ---------------------------------------------------------------------------

/// Map a crate error onto the CLI's historical error surface.
///
/// Structured variants become the equivalent `CliError` (preserving the
/// `downcast_ref::<CliError>()` retry/fallback contract in `agent/chat.rs`);
/// idle-timeout and mid-stream read errors stay plain anyhow errors with the
/// historical message text, which the fallback logic intentionally does NOT
/// retry or rotate on.
fn map_llm_error(err: LlmError) -> anyhow::Error {
    match err {
        LlmError::Api {
            provider,
            status,
            message,
        } => CliError::api(provider, status, message).into(),
        LlmError::Auth { provider, message } => CliError::auth(provider, message).into(),
        LlmError::StreamError {
            provider,
            message,
            retryable,
            detail,
        } => CliError::stream_failure(provider, message, retryable, detail).into(),
        LlmError::RateLimited {
            provider,
            retry_after,
        } => CliError::rate_limited(provider, retry_after).into(),
        LlmError::Network { url, message } => CliError::network(url, message).into(),
        LlmError::ContextOverflow { model } => {
            let limit = crate::model_catalog::find(&model)
                .map(|entry| entry.context_window)
                .unwrap_or_default();
            CliError::context_overflow(model, 0, limit).into()
        }
        LlmError::Paywall {
            feature,
            required_tier,
            reason,
        } => CliError::paywall(feature, required_tier, reason).into(),
        LlmError::UsageLimit {
            code,
            message,
            recovery_href,
            retry_after,
            ..
        } => CliError::usage_limit(code, message, recovery_href, retry_after).into(),
        LlmError::AccountUnavailable {
            reason,
            message,
            recovery_path,
            ..
        } => CliError::account_unavailable(crate::account_refusal::AccountRefusal::from_notice(
            agiworkforce_llm::AccountRefusalNotice {
                reason,
                message,
                recovery_path,
            },
        ))
        .into(),
        LlmError::UnsupportedInput { provider, message } => CliError::stream_failure(
            provider,
            message,
            false,
            agiworkforce_llm::StreamFailureDetail {
                code: Some("unsupported_attachment".to_string()),
                ..agiworkforce_llm::StreamFailureDetail::default()
            },
        )
        .into(),
        // "Streaming timed out: no data received for 5 minutes" for the CLI's
        // 300s window, same text as the historical `bail!`.
        err @ LlmError::IdleTimeout { .. } => anyhow::anyhow!("{err}"),
        // Historical shape: reqwest read error wrapped with this context.
        LlmError::Read { message } => anyhow::anyhow!(message).context("Error reading stream"),
    }
}

fn completion_result_from(outcome: ChatOutcome) -> CompletionResult {
    CompletionResult {
        text: outcome.text,
        tool_calls: outcome.tool_calls,
        input_tokens: outcome.usage.input_tokens,
        output_tokens: outcome.usage.output_tokens,
        cache_read_input_tokens: outcome.usage.cache_read_input_tokens,
        cache_creation_input_tokens: outcome.usage.cache_creation_input_tokens,
        via_subscription: false,
        stop_reason: outcome.stop_reason,
        stop: outcome.stop,
        reasoning_output_tokens: outcome.usage.reasoning_output_tokens,
        managed_request_id: None,
        resolved_model: None,
    }
}

fn managed_request_id(spec: &ProviderSpec) -> Option<String> {
    spec.extra_headers
        .iter()
        .find(|(name, _)| name.eq_ignore_ascii_case("Idempotency-Key"))
        .map(|(_, value)| value.clone())
}

// ---------------------------------------------------------------------------
// Provider -> ProviderSpec mapping
// ---------------------------------------------------------------------------

fn anthropic_spec(url: &str, api_key: &str) -> ProviderSpec {
    ProviderSpec {
        id: "anthropic".to_string(),
        dialect: Dialect::Anthropic,
        base_url: url.to_string(),
        auth: Auth::Header {
            name: "x-api-key".to_string(),
            value: api_key.to_string(),
        },
        extra_headers: Vec::new(),
        extra_body: Vec::new(),
    }
}

fn gemini_spec(url: &str, api_key: &str) -> ProviderSpec {
    ProviderSpec {
        id: "google".to_string(),
        dialect: Dialect::Gemini,
        base_url: url.to_string(),
        auth: Auth::Header {
            name: "x-goog-api-key".to_string(),
            value: api_key.to_string(),
        },
        extra_headers: Vec::new(),
        extra_body: Vec::new(),
    }
}

fn ollama_spec(base_url: &str) -> ProviderSpec {
    ProviderSpec {
        id: "ollama".to_string(),
        dialect: Dialect::OllamaNative,
        base_url: base_url.to_string(),
        auth: Auth::None,
        extra_headers: Vec::new(),
        extra_body: Vec::new(),
    }
}

/// OpenAI-compatible spec. Note: the historical wire behavior sends an
/// `Authorization: Bearer` header even for keyless local endpoints (empty
/// token), so this always uses `Auth::Bearer`.
///
/// `protocol_url` is the provider's own address, which decides the fields its
/// protocol wants when the request goes to an address the person set.
fn openai_compat_spec(
    name: &str,
    base_url: &str,
    protocol_url: Option<&str>,
    api_key: &str,
) -> ProviderSpec {
    ProviderSpec {
        id: name.to_string(),
        dialect: Dialect::OpenAiCompat(OpenAiOpts::for_url(protocol_url.unwrap_or(base_url))),
        base_url: base_url.to_string(),
        auth: Auth::Bearer(api_key.to_string()),
        extra_headers: Vec::new(),
        extra_body: Vec::new(),
    }
}

/// Build the AGI managed-cloud transport without conflating the gateway with
/// the selected upstream provider. The caller-supplied base is validated by
/// the same host allowlist used by tier lookup before the Bearer token can be
/// attached, closing the configuration-based credential-exfiltration path.
fn managed_cloud_url_for_base(raw_base: &str, path: &str) -> Result<String> {
    let base = crate::tier_cache::resolve_agi_api_base(raw_base).ok_or_else(|| {
        CliError::config("Managed cloud requires a trusted AGI Workforce HTTPS host.".to_string())
    })?;
    let base = base.trim_end_matches('/');
    Ok(if base.ends_with("/api") {
        format!("{base}/{path}")
    } else {
        format!("{base}/api/{path}")
    })
}

/// The same base the credential gate (`tier_cache::load_jwt`) checks the
/// stored sign-in against, so a token is only ever sent where it was issued.
fn managed_cloud_raw_base() -> String {
    std::env::var("AGIWORKFORCE_API_BASE")
        .unwrap_or_else(|_| crate::tier_cache::default_api_base().to_string())
}

#[cfg(feature = "voice")]
pub(crate) fn managed_cloud_url(path: &str) -> Result<String> {
    managed_cloud_url_for_base(&managed_cloud_raw_base(), path)
}

pub(crate) fn managed_cloud_client_headers() -> Vec<(String, String)> {
    crate::cloud::handshake::headers()
        .into_iter()
        .map(|(name, value)| (name.to_string(), value.to_string()))
        .chain([("X-Requested-With".to_string(), "XMLHttpRequest".to_string())])
        .collect()
}

/// Every managed-cloud chat request is built here: the turn, its continuations, context
/// summaries, side questions, drafted agents and the advisor all reach the gateway through
/// `stream_completion`. A session with memory off must say so on each of them, because the
/// gateway otherwise loads account memory and past chats into the request on its own.
fn managed_cloud_spec_for_base(jwt: &str, raw_base: &str) -> Result<ProviderSpec> {
    managed_cloud_spec_with_memory(jwt, raw_base, crate::agent::session_memory_enabled())
}

fn managed_cloud_spec_with_memory(
    jwt: &str,
    raw_base: &str,
    memory_enabled: bool,
) -> Result<ProviderSpec> {
    let endpoint = managed_chat_endpoint(raw_base)?;
    let bare = crate::cloud::account_context_withheld();

    Ok(ProviderSpec {
        id: "managed_cloud".to_string(),
        dialect: Dialect::OpenAiCompat(OpenAiOpts::for_url(&endpoint)),
        base_url: endpoint,
        auth: Auth::Bearer(jwt.to_string()),
        // Managed Cloud refuses a request that does not name its client
        // surface, and refuses one with no idempotency key. The key is minted
        // per spec, so only a transport retry inside one call reuses it. A
        // retried turn builds a new spec and a new key: the server answers a
        // reused key whose request has ended with 409 rather than a replay.
        extra_headers: managed_cloud_client_headers()
            .into_iter()
            .chain([(
                "Idempotency-Key".to_string(),
                format!("agi.cli.chat.{}", uuid::Uuid::new_v4()),
            )])
            .collect(),
        extra_body: crate::cloud::bound_conversation()
            .map(|conversation_id| {
                (
                    "conversation_id".to_string(),
                    serde_json::Value::String(conversation_id),
                )
            })
            .into_iter()
            .chain(
                (!bare && (search_turn() || search_offered()))
                    .then(|| ("web_search".to_string(), serde_json::Value::Bool(true))),
            )
            .chain((!bare && search_turn()).then(|| {
                (
                    "search_requested".to_string(),
                    serde_json::Value::Bool(true),
                )
            }))
            .chain(
                (bare || !memory_enabled)
                    .then(|| ("memory_enabled".to_string(), serde_json::Value::Bool(false))),
            )
            .chain(
                // A tool left out is one the gateway may add when the text
                // reads like a search or a file to make.
                [
                    "personalization",
                    "connector_tools_enabled",
                    "web_search",
                    "web_fetch",
                    "code_execution",
                    "office_creation",
                ]
                .into_iter()
                .filter(|_| bare)
                .map(|field| (field.to_string(), serde_json::Value::Bool(false))),
            )
            .chain(bare.then(|| {
                (
                    "tool_choice".to_string(),
                    serde_json::Value::String("none".to_string()),
                )
            }))
            .chain(routing_profile().map(|profile| {
                (
                    "routing_profile".to_string(),
                    serde_json::Value::String(profile.to_string()),
                )
            }))
            .collect(),
    })
}

pub(crate) fn managed_chat_endpoint(raw_base: &str) -> Result<String> {
    managed_cloud_url_for_base(raw_base, "llm/v1/chat/completions")
}

fn managed_cloud_spec(jwt: &str) -> Result<ProviderSpec> {
    managed_cloud_spec_for_base(jwt, &managed_cloud_raw_base())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ReasoningRoute {
    Anthropic,
    Gemini,
    Managed,
    ChatCompletions,
    Unsupported,
}

impl ReasoningRoute {
    fn of_spec(spec: &ProviderSpec) -> Self {
        if spec.id == super::provider_name(&Provider::ManagedCloud) {
            return ReasoningRoute::Managed;
        }
        match &spec.dialect {
            Dialect::Anthropic => ReasoningRoute::Anthropic,
            Dialect::Gemini => ReasoningRoute::Gemini,
            Dialect::OpenAiCompat(_) => ReasoningRoute::ChatCompletions,
            Dialect::OllamaNative | Dialect::OpenAiResponses => ReasoningRoute::Unsupported,
        }
    }

    fn of_provider(provider: &Provider) -> Self {
        match provider {
            Provider::ManagedCloud => ReasoningRoute::Managed,
            Provider::Anthropic => ReasoningRoute::Anthropic,
            Provider::Google => ReasoningRoute::Gemini,
            Provider::Ollama(OllamaMode::Local) => ReasoningRoute::Unsupported,
            Provider::Ollama(OllamaMode::Cloud)
            | Provider::OpenAICompatible { .. }
            | Provider::Custom { .. } => ReasoningRoute::ChatCompletions,
        }
    }
}

#[derive(Debug, Default, PartialEq, Eq)]
struct ReasoningWire {
    output_config_effort: Option<String>,
    thinking_budget: Option<u32>,
    gemini_thinking_budget: Option<u32>,
    body_field: Option<(&'static str, String)>,
}

impl ReasoningWire {
    fn apply<'a>(&'a self, req: &mut ChatRequest<'a>) {
        req.effort = self.output_config_effort.as_deref();
        req.thinking_budget = self.thinking_budget;
        req.gemini_thinking_budget = self.gemini_thinking_budget;
    }

    fn spec_for(&self, spec: &ProviderSpec) -> Option<ProviderSpec> {
        self.body_field.as_ref().map(|(field, level)| {
            let mut with_field = spec.clone();
            with_field.extra_body.push((
                (*field).to_string(),
                serde_json::Value::String(level.clone()),
            ));
            with_field
        })
    }
}

fn effort_level(model: &str, effort: Effort, managed: bool) -> Option<String> {
    match crate::model_catalog::effort_support(model) {
        EffortSupport::Levels(levels) => {
            crate::model_catalog::nearest_supported_effort(effort.wire_value(), &levels)
                .map(str::to_string)
        }
        EffortSupport::Any => Some(effort.openai_effort_str().to_string()),
        EffortSupport::NotInCatalog if managed => Some(effort.wire_value().to_string()),
        EffortSupport::NotInCatalog | EffortSupport::Unsupported => None,
    }
}

fn reasoning_wire(
    route: ReasoningRoute,
    model: &str,
    effort: Option<Effort>,
    thinking_budget: Option<u32>,
) -> ReasoningWire {
    let parameter = crate::model_catalog::effort_parameter(model);
    let budget_accepted = crate::model_catalog::accepts_thinking_budget(model);
    let level =
        effort.and_then(|effort| effort_level(model, effort, route == ReasoningRoute::Managed));
    match route {
        ReasoningRoute::Anthropic => ReasoningWire {
            output_config_effort: level
                .filter(|_| parameter == Some(EffortParameter::OutputConfigEffort)),
            thinking_budget: thinking_budget.filter(|_| budget_accepted),
            ..ReasoningWire::default()
        },
        ReasoningRoute::Gemini => ReasoningWire {
            gemini_thinking_budget: effort
                .filter(|_| budget_accepted)
                .map(Effort::gemini_thinking_budget),
            ..ReasoningWire::default()
        },
        ReasoningRoute::Managed => ReasoningWire {
            body_field: level.map(|level| ("effort", level)),
            ..ReasoningWire::default()
        },
        ReasoningRoute::ChatCompletions => ReasoningWire {
            body_field: level
                .filter(|_| parameter == Some(EffortParameter::ReasoningEffort))
                .map(|level| ("reasoning_effort", level)),
            ..ReasoningWire::default()
        },
        ReasoningRoute::Unsupported => ReasoningWire::default(),
    }
}

pub fn effort_reaches_model(provider: &Provider, model: &str, effort: Effort) -> bool {
    reasoning_wire(
        ReasoningRoute::of_provider(provider),
        model,
        Some(effort),
        effort.thinking_budget_for_anthropic(),
    ) != ReasoningWire::default()
}

/// Temperature to actually put in the request body for `model`.
///
/// `stream_completion` forwards `config.default.temperature` (set by
/// `--temperature` or `[default] temperature` in the config file) untouched, and
/// `agiworkforce-llm` serializes it verbatim for the Anthropic, OpenAI, Gemini
/// and Ollama dialects (`crates/agiworkforce-llm/src/stream.rs:342,725,988,1397`).
/// Models whose provider rejects sampling parameters therefore 400 on any
/// configured temperature. The set is declared once, in models.json
/// (`reasoning.rejectsSamplingParameters`), never as an ID list at a call
/// site. This is the CLI's copy of the boundary the desktop request builder
/// already applies in `core/llm/provider_adapter.rs`.
fn effective_temperature(model: &str, requested: Option<f32>) -> Option<f32> {
    if crate::model_catalog::model_rejects_sampling_parameters(model) {
        return None;
    }
    requested
}

/// Run one spec through the shared engine, adapting `StreamEvent::TextDelta`
/// onto the CLI's `StreamCallback` and the crate outcome/error onto
/// `CompletionResult` / `CliError`.
#[allow(clippy::too_many_arguments)]
async fn run_spec(
    client: &Client,
    spec: &ProviderSpec,
    model: &str,
    messages: &[Message],
    max_tokens: u32,
    temperature: Option<f32>,
    tools: Option<&[ToolDefinition]>,
    on_chunk: &mut StreamCallback,
    thinking_budget: Option<u32>,
    effort: Option<crate::design_system::Effort>,
) -> Result<CompletionResult> {
    run_spec_observing(
        client,
        spec,
        model,
        messages,
        max_tokens,
        temperature,
        tools,
        on_chunk,
        thinking_budget,
        effort,
        None,
    )
    .await
}

#[allow(clippy::too_many_arguments)]
async fn run_spec_observing(
    client: &Client,
    spec: &ProviderSpec,
    model: &str,
    messages: &[Message],
    max_tokens: u32,
    temperature: Option<f32>,
    tools: Option<&[ToolDefinition]>,
    on_chunk: &mut StreamCallback,
    thinking_budget: Option<u32>,
    effort: Option<crate::design_system::Effort>,
    pause: Option<&mut ManagedApprovalPause>,
) -> Result<CompletionResult> {
    // Resolve the (possibly dotted display) model id to the provider wire id
    // (`apiModelId`) ONLY here, at the request boundary. This lets a canonical
    // catalog selection work even when its provider wire ID differs;
    // display/pricing/provider-inference keep the dotted id. Unknown ids
    // (local/Ollama/custom) fall through unchanged.
    let named = super::named::wire_name(&spec.id, model);
    let wire_model = if spec.id == super::provider_name(&Provider::ManagedCloud) {
        crate::model_catalog::canonical_model_id(model)
    } else if named != model {
        named.to_string()
    } else {
        crate::model_catalog::api_wire_id(model)
    };
    let reasoning = reasoning_wire(
        ReasoningRoute::of_spec(spec),
        model,
        effort,
        thinking_budget,
    );
    let reasoning_spec = reasoning.spec_for(spec);
    let spec = reasoning_spec.as_ref().unwrap_or(spec);
    let searching = search_turn()
        && spec.id != super::provider_name(&Provider::ManagedCloud)
        && tools.is_some_and(|tools| tools.iter().any(|tool| tool.name == WEB_SEARCH_TOOL));
    let forced_search = searching
        && crate::model_catalog::accepts_forced_tool_choice(model)
        && !(matches!(spec.dialect, Dialect::Anthropic) && reasoning.thinking_budget.is_some());
    let nudged;
    let messages = if searching && !forced_search {
        nudged = with_search_nudge(messages);
        nudged.as_slice()
    } else {
        messages
    };
    let mut req = ChatRequest {
        model: &wire_model,
        messages,
        max_tokens,
        temperature: effective_temperature(model, temperature),
        tools,
        thinking_budget: None,
        tool_choice: forced_search.then(|| ToolChoice::Specific(WEB_SEARCH_TOOL.to_string())),
        anthropic_thinking: None,
        effort: None,
        top_p: None,
        top_k: None,
        metadata: None,
        reasoning_effort: None,
        gemini_thinking_budget: None,
        num_ctx: None,
        ollama_think: None,
        idle_timeout: stream_idle_timeout(&spec.id),
    };
    reasoning.apply(&mut req);
    let mut resolved_model = None;
    let mut thinking =
        (spec.id == super::provider_name(&Provider::ManagedCloud)).then(InlineThinking::default);
    let mut on_event =
        stream_event_handler(on_chunk, pause, &mut resolved_model, thinking.as_mut());
    let outcome = stream_chat(client, spec, &req, &mut on_event).await;
    drop(on_event);
    if let Some(thinking) = thinking.as_mut() {
        let rest = thinking.finish();
        forward_reasoning(&thinking.take_thought());
        if !rest.is_empty() {
            on_chunk(&rest);
        }
    }
    match outcome {
        Ok(outcome) => Ok(CompletionResult {
            resolved_model,
            ..managed_visible(completion_result_from(outcome), thinking.is_some())
        }),
        Err(err) => Err(map_llm_error(err)),
    }
}

/// The managed gateway inlines the reasoning summary between these tags in the
/// answer text, where it would be printed, kept and synced as the answer.
#[derive(Debug, Default)]
struct InlineThinking {
    held: String,
    inside: bool,
    thought: String,
}

const THINKING_OPEN: &str = "<thinking>";
const THINKING_CLOSE: &str = "</thinking>";

/// A tag can arrive split across two chunks.
fn partial_tag_len(text: &str, tag: &str) -> usize {
    (1..tag.len().min(text.len() + 1))
        .rev()
        .find(|length| {
            text.is_char_boundary(text.len() - length) && text.ends_with(&tag[..*length])
        })
        .unwrap_or(0)
}

impl InlineThinking {
    fn push(&mut self, chunk: &str) -> String {
        self.held.push_str(chunk);
        let mut visible = String::new();
        loop {
            let tag = if self.inside {
                THINKING_CLOSE
            } else {
                THINKING_OPEN
            };
            if let Some(at) = self.held.find(tag) {
                if self.inside {
                    self.thought.push_str(&self.held[..at]);
                } else {
                    visible.push_str(&self.held[..at]);
                }
                self.held.drain(..at + tag.len());
                self.inside = !self.inside;
                continue;
            }
            let keep = partial_tag_len(&self.held, tag);
            let cut = self.held.len() - keep;
            if self.inside {
                self.thought.push_str(&self.held[..cut]);
            } else {
                visible.push_str(&self.held[..cut]);
            }
            self.held.drain(..cut);
            return visible;
        }
    }

    fn finish(&mut self) -> String {
        let rest = if self.inside {
            self.thought.push_str(&self.held);
            String::new()
        } else {
            std::mem::take(&mut self.held)
        };
        self.held.clear();
        rest
    }

    fn take_thought(&mut self) -> String {
        std::mem::take(&mut self.thought)
    }
}

fn managed_visible(mut result: CompletionResult, managed: bool) -> CompletionResult {
    if managed {
        let mut thinking = InlineThinking::default();
        let mut text = thinking.push(&result.text);
        text.push_str(&thinking.finish());
        result.text = text;
    }
    result
}

fn stream_event_handler<'a>(
    on_chunk: &'a mut StreamCallback,
    mut pause: Option<&'a mut ManagedApprovalPause>,
    resolved_model: &'a mut Option<String>,
    mut thinking: Option<&'a mut InlineThinking>,
) -> impl FnMut(StreamEvent) + Send + 'a {
    move |event| match event {
        StreamEvent::TextDelta { text } => match thinking.as_deref_mut() {
            Some(thinking) => {
                let visible = thinking.push(&text);
                forward_reasoning(&thinking.take_thought());
                if !visible.is_empty() {
                    on_chunk(&visible);
                }
            }
            None => on_chunk(&text),
        },
        StreamEvent::ReasoningDelta { text } => forward_reasoning(&text),
        StreamEvent::Vendor { event, data } if event == QUOTA_WARNING_EVENT => {
            notify_quota_warning(&data)
        }
        StreamEvent::Vendor { event, data } if event == agiworkforce_llm::RESOLVED_MODEL_EVENT => {
            *resolved_model = data
                .get("value")
                .and_then(serde_json::Value::as_str)
                .map(str::trim)
                .filter(|model| !model.is_empty())
                .map(str::to_string);
        }
        StreamEvent::Vendor { event, data } if event == crate::sources::SEARCH_RESULTS_EVENT => {
            crate::sources::record(crate::sources::from_search_results_delta(&data))
        }
        StreamEvent::Vendor { event, data }
            if event == crate::cloud::connectors::TOOL_RESULT_EVENT =>
        {
            crate::cloud::connectors::observe_tool_result(&data)
        }
        StreamEvent::Vendor { event, data } => {
            if let Some(pause) = pause.as_deref_mut() {
                pause.observe(&event, &data);
            }
        }
        _ => {}
    }
}

fn conversation_refusal(error: &anyhow::Error) -> Option<ConversationRefusal> {
    let Some(CliError::Api {
        status, message, ..
    }) = error.downcast_ref::<CliError>()
    else {
        return None;
    };
    match status {
        404 if message.contains("Conversation not found") => Some(ConversationRefusal::NotShown),
        409 if message.contains("This project is archived, deleted, or unavailable") => {
            Some(ConversationRefusal::ProjectUnavailable)
        }
        _ => None,
    }
}

fn managed_approval_resume_spec(jwt: &str) -> Result<ProviderSpec> {
    let mut spec = managed_cloud_spec(jwt)?;
    spec.base_url.push_str("/approve");
    for (name, value) in &mut spec.extra_headers {
        if name.eq_ignore_ascii_case("Idempotency-Key") {
            *value = format!("agi.cli.tool-resume.{}", uuid::Uuid::new_v4());
        }
    }
    Ok(spec)
}

fn absorb_continuation(completed: &mut CompletionResult, next: CompletionResult) {
    completed.text.push_str(&next.text);
    completed.tool_calls.extend(next.tool_calls);
    completed.input_tokens += next.input_tokens;
    completed.output_tokens += next.output_tokens;
    completed.cache_read_input_tokens += next.cache_read_input_tokens;
    completed.cache_creation_input_tokens += next.cache_creation_input_tokens;
    completed.reasoning_output_tokens += next.reasoning_output_tokens;
    completed.stop_reason = next.stop_reason;
    completed.stop = next.stop;
    if next.resolved_model.is_some() {
        completed.resolved_model = next.resolved_model;
    }
}

#[allow(clippy::too_many_arguments)]
async fn run_managed_cloud(
    client: &Client,
    raw_base: &str,
    jwt: &str,
    model: &str,
    messages: &[Message],
    max_tokens: u32,
    temperature: Option<f32>,
    tools: Option<&[ToolDefinition]>,
    on_chunk: &mut StreamCallback,
    thinking_budget: Option<u32>,
    effort: Option<crate::design_system::Effort>,
) -> Result<CompletionResult> {
    let mut spec = managed_cloud_spec_for_base(jwt, raw_base)?;
    let mut pause = ManagedApprovalPause::default();
    let first = run_spec_observing(
        client,
        &spec,
        model,
        &crate::cloud::with_project_instructions(messages),
        max_tokens,
        temperature,
        tools,
        on_chunk,
        thinking_budget,
        effort,
        Some(&mut pause),
    )
    .await;
    let refusal = first
        .as_ref()
        .err()
        .and_then(conversation_refusal)
        .filter(|refusal| crate::cloud::can_leave_conversation_out(*refusal));
    let mut completed = if let Some(refusal) = refusal {
        crate::cloud::refuse_bound_conversation(refusal);
        spec = managed_cloud_spec_for_base(jwt, raw_base)?;
        run_spec_observing(
            client,
            &spec,
            model,
            &crate::cloud::with_project_instructions(messages),
            max_tokens,
            temperature,
            tools,
            on_chunk,
            thinking_budget,
            effort,
            Some(&mut pause),
        )
        .await?
    } else {
        first?
    };
    completed.managed_request_id = managed_request_id(&spec);
    while let Some((run_id, calls)) = pause.take_pending()? {
        let decisions = managed_approvals::decide(&calls).await;
        let body = serde_json::json!({ "run_id": run_id, "tool_approvals": decisions });
        let mut resolved_model = None;
        let mut thinking = InlineThinking::default();
        let mut on_event = stream_event_handler(
            on_chunk,
            Some(&mut pause),
            &mut resolved_model,
            Some(&mut thinking),
        );
        let next = agiworkforce_llm::post_openai_compat_stream(
            client,
            &managed_approval_resume_spec(jwt)?,
            &body,
            model,
            super::MANAGED_STREAM_IDLE_TIMEOUT,
            &mut on_event,
        )
        .await;
        drop(on_event);
        let rest = thinking.finish();
        forward_reasoning(&thinking.take_thought());
        if !rest.is_empty() {
            on_chunk(&rest);
        }
        let next = next.map_err(map_llm_error)?;
        absorb_continuation(
            &mut completed,
            CompletionResult {
                resolved_model,
                ..managed_visible(completion_result_from(next), true)
            },
        );
    }
    Ok(completed)
}

fn renews_session_before_turn(provider: &Provider) -> bool {
    matches!(provider, Provider::ManagedCloud)
}

/// Renew an expiring managed session before anything reads the plan or sends
/// with its credential. A server that refuses the account itself ends the turn
/// here: sending on the stale credential would be answered as a session that
/// ended, which a new sign-in cannot fix.
pub(crate) async fn renew_managed_session_before_turn(provider: &Provider) -> Result<(), CliError> {
    use crate::app_server::account::RenewalStop;
    // Nothing to renew without a stored credential, and renewing takes the
    // device-session lock.
    if !renews_session_before_turn(provider) || crate::tier_cache::load_jwt().is_none() {
        return Ok(());
    }
    match crate::app_server::account::renew_managed_session_if_expiring_checked().await {
        Some(RenewalStop::Account(refusal)) => Err(CliError::account_unavailable(refusal)),
        Some(RenewalStop::ServiceFailed(message)) => Err(CliError::SignInUnavailable { message }),
        Some(RenewalStop::Other(reason)) => {
            tracing::debug!("[streaming] session renewal before the turn: {reason}");
            Ok(())
        }
        None => Ok(()),
    }
}

// ---------------------------------------------------------------------------
// Streaming completion (main entry point)
// ---------------------------------------------------------------------------

/// Named models whose provider refused a request with tools in this process.
static NAMED_WITHOUT_TOOLS: std::sync::Mutex<std::collections::BTreeSet<String>> =
    std::sync::Mutex::new(std::collections::BTreeSet::new());

/// Run a model that is only a name. Whether it takes tools is not known, so
/// they are offered, and a refusal that names them is followed by the same
/// turn without them. A refused request answered nothing, so nothing is
/// shown twice.
#[allow(clippy::too_many_arguments)]
async fn run_named_model(
    client: &Client,
    spec: &ProviderSpec,
    model: &str,
    messages: &[Message],
    max_tokens: u32,
    temperature: Option<f32>,
    tools: Option<&[ToolDefinition]>,
    on_chunk: &mut StreamCallback,
    effort: Option<crate::design_system::Effort>,
) -> Result<CompletionResult> {
    let refused_before = NAMED_WITHOUT_TOOLS
        .lock()
        .is_ok_and(|models| models.contains(model));
    let tools = tools.filter(|tools| !tools.is_empty() && !refused_before);
    let answered = run_spec(
        client,
        spec,
        model,
        messages,
        max_tokens,
        temperature,
        tools,
        on_chunk,
        None,
        effort,
    )
    .await;
    match answered {
        Err(error) if tools.is_some() && super::named::refuses_tools(&error) => {
            if let Ok(mut models) = NAMED_WITHOUT_TOOLS.lock() {
                models.insert(model.to_string());
            }
            notify_without_tools(&format!("{model} does not take tools"));
            run_spec(
                client,
                spec,
                model,
                messages,
                max_tokens,
                temperature,
                None,
                on_chunk,
                None,
                effort,
            )
            .await
        }
        answered => answered,
    }
}

/// Send a streaming chat completion request and invoke `on_chunk` for each text delta.
/// Returns a `CompletionResult` with text, tool calls, and token usage.
#[allow(clippy::too_many_arguments)]
pub async fn stream_completion(
    config: &CliConfig,
    provider: &Provider,
    managed_origin: super::ManagedRouteOrigin,
    model: &str,
    messages: &[Message],
    max_tokens: u32,
    tools: Option<&[ToolDefinition]>,
    mut on_chunk: StreamCallback,
    thinking_budget: Option<u32>,
    effort: Option<crate::design_system::Effort>,
) -> Result<CompletionResult> {
    let endpoint = super::endpoint::provider_endpoint(config, provider)?;
    let client = client_for_endpoint(provider, &endpoint)?.clone();
    let temperature = config.default.temperature;
    let model = super::named::session_name(provider, model);
    let model = model.as_str();

    renew_managed_session_before_turn(provider).await?;

    let api_key = resolve_key(config, provider).map_err(|error| {
        match super::provider_dispatch::resolve_turn_route(
            config,
            &super::AccountRoute::load(),
            model,
            None,
        ) {
            Ok(_) => error,
            Err(account) => account,
        }
    })?;
    // However the managed route was chosen (the default route, `--provider`,
    // Auto), a plan without Cloud in the CLI is refused here rather than by
    // the server's 403, before any request leaves this machine.
    if let Some(refusal) =
        super::provider_dispatch::managed_send_refusal_now(provider, managed_origin).await
    {
        return Err(refusal.into());
    }
    let key = api_key.as_deref().unwrap_or_default();

    match provider {
        Provider::ManagedCloud => {
            match run_managed_cloud(
                &client,
                &managed_cloud_raw_base(),
                key,
                model,
                messages,
                max_tokens,
                temperature,
                tools,
                &mut on_chunk,
                thinking_budget,
                effort,
            )
            .await
            {
                Ok(completed) => Ok(completed),
                Err(error) => Err(with_usage_limit_context(error, key).await),
            }
        }
        Provider::Anthropic => {
            run_spec(
                &client,
                &anthropic_spec(&endpoint.url, key),
                model,
                messages,
                max_tokens,
                temperature,
                tools,
                &mut on_chunk,
                thinking_budget,
                effort,
            )
            .await
        }
        Provider::Google => {
            run_spec(
                &client,
                &gemini_spec(&endpoint.url, key),
                model,
                messages,
                max_tokens,
                temperature,
                tools,
                &mut on_chunk,
                None,
                effort,
            )
            .await
        }
        Provider::Ollama(OllamaMode::Local) => {
            let configured_base_url =
                crate::local_models::configured_local_base_url(config, "ollama");
            let base_url = crate::local_models::ensure_local_model_available(
                &client,
                "ollama",
                &configured_base_url,
                model,
            )
            .await?;
            let effective_tools = if let Some(tool_defs) = tools {
                if tool_defs.is_empty() {
                    None
                } else {
                    match crate::local_models::ollama_model_supports_tools(
                        &client, &base_url, model,
                    )
                    .await
                    {
                        Ok(true) => {
                            cache_ollama_tool_support(model, true);
                            Some(tool_defs)
                        }
                        Ok(false) => {
                            cache_ollama_tool_support(model, false);
                            notify_tools_dropped(model, "does not advertise tool support");
                            None
                        }
                        Err(error) => {
                            // A transient probe failure (Ollama busy/loading) must not
                            // strip tools the model is known to support, fall back to
                            // the last successful capability check.
                            match cached_ollama_tool_support(model) {
                                Some(true) => Some(tool_defs),
                                _ => {
                                    notify_tools_dropped(
                                        model,
                                        &format!("could not verify tool support ({error})"),
                                    );
                                    None
                                }
                            }
                        }
                    }
                }
            } else {
                None
            };
            run_spec(
                &client,
                &ollama_spec(&base_url),
                model,
                messages,
                max_tokens,
                temperature,
                effective_tools,
                &mut on_chunk,
                None,
                effort,
            )
            .await
        }
        Provider::Ollama(OllamaMode::Cloud) | Provider::OpenAICompatible { .. } => {
            let name = super::endpoint::config_key(provider);
            let completion_url = if name == "lmstudio" {
                let configured_base_url =
                    crate::local_models::configured_local_base_url(config, "lmstudio");
                let verified_base_url = crate::local_models::ensure_local_model_available(
                    &client,
                    "lmstudio",
                    &configured_base_url,
                    model,
                )
                .await?;
                crate::local_models::openai_chat_completions_url(&verified_base_url)?
            } else {
                endpoint.url.clone()
            };
            let spec = openai_compat_spec(
                name,
                &completion_url,
                super::endpoint::protocol_url(provider),
                key,
            );
            if super::named::runs_named_models(provider) {
                run_named_model(
                    &client,
                    &spec,
                    model,
                    messages,
                    max_tokens,
                    temperature,
                    tools,
                    &mut on_chunk,
                    effort,
                )
                .await
            } else {
                run_spec(
                    &client,
                    &spec,
                    model,
                    messages,
                    max_tokens,
                    temperature,
                    tools,
                    &mut on_chunk,
                    None,
                    effort,
                )
                .await
            }
        }
        Provider::Custom { name, .. } => {
            run_spec(
                &client,
                &openai_compat_spec(name, &endpoint.url, None, key),
                model,
                messages,
                max_tokens,
                temperature,
                tools,
                &mut on_chunk,
                None,
                effort,
            )
            .await
        }
    }
}

#[cfg(test)]
mod tests {

    #[test]
    fn a_managed_stream_is_dropped_sooner_than_a_direct_one() {
        let managed = super::super::provider_name(&Provider::ManagedCloud);
        assert_eq!(
            stream_idle_timeout(managed),
            super::super::MANAGED_STREAM_IDLE_TIMEOUT
        );
        assert!(super::super::MANAGED_STREAM_IDLE_TIMEOUT < STREAM_IDLE_TIMEOUT);
        // 30 times the service's 2 s heartbeat, so a slow network never trips it.
        assert!(super::super::MANAGED_STREAM_IDLE_TIMEOUT >= std::time::Duration::from_secs(60));
        assert_eq!(stream_idle_timeout("anthropic"), STREAM_IDLE_TIMEOUT);
    }

    use super::*;

    #[test]
    fn only_a_managed_turn_renews_the_session_first() {
        assert!(renews_session_before_turn(&Provider::ManagedCloud));
        assert!(!renews_session_before_turn(&Provider::Anthropic));
        assert!(!renews_session_before_turn(&Provider::Google));
    }

    #[test]
    fn a_request_to_this_machine_uses_the_isolated_client_whoever_holds_the_key() {
        let local = local_provider_client().expect("isolated Local client");
        let cases = [
            (Provider::Ollama(OllamaMode::Local), true),
            (super::super::lmstudio_provider(), true),
            (
                Provider::OpenAICompatible {
                    name: "fixture-compatible",
                    base_url: "http://127.0.0.1:43123/v1/chat/completions",
                    api_key_env: None,
                },
                true,
            ),
            (
                Provider::OpenAICompatible {
                    name: "fixture-compatible",
                    base_url: "http://127.0.0.1:43123/v1/chat/completions",
                    api_key_env: Some("FIXTURE_KEY"),
                },
                true,
            ),
            (
                Provider::Custom {
                    name: "fixture-custom".to_string(),
                    base_url: "http://[::1]:43123/v1/chat/completions".to_string(),
                    api_key_env: None,
                },
                true,
            ),
            (
                Provider::Custom {
                    name: "fixture-custom".to_string(),
                    base_url: "http://127.0.0.1:43123/v1/chat/completions".to_string(),
                    api_key_env: Some("FIXTURE_KEY".to_string()),
                },
                true,
            ),
            (
                Provider::Custom {
                    name: "fixture-custom".to_string(),
                    base_url: "https://provider.example/v1/chat/completions".to_string(),
                    api_key_env: None,
                },
                false,
            ),
            (Provider::Ollama(OllamaMode::Cloud), false),
            (Provider::ManagedCloud, false),
        ];
        for (provider, is_local) in cases {
            let endpoint =
                super::super::endpoint::provider_endpoint(&CliConfig::default(), &provider)
                    .expect("endpoint");
            let selected = client_for_endpoint(&provider, &endpoint).expect("selected client");
            assert_eq!(std::ptr::eq(selected, local), is_local, "{provider:?}");
            if !is_local {
                let expected = if endpoint.own_host.is_some() {
                    own_address_client().expect("client for an address of the person's")
                } else {
                    provider_client()
                };
                assert!(std::ptr::eq(selected, expected), "{provider:?}");
            }
        }
    }

    #[tokio::test]
    async fn local_inference_client_does_not_forward_redirected_prompts() {
        let origin_hits = Arc::new(AtomicUsize::new(0));
        let origin_hits_for_route = Arc::clone(&origin_hits);
        let target_hits = Arc::new(AtomicUsize::new(0));
        let target_hits_for_route = Arc::clone(&target_hits);
        let router = Router::new()
            .route(
                "/v1/chat/completions",
                post(move || {
                    let origin_hits = Arc::clone(&origin_hits_for_route);
                    async move {
                        origin_hits.fetch_add(1, Ordering::SeqCst);
                        axum::response::Redirect::temporary("/redirect-target")
                    }
                }),
            )
            .route(
                "/redirect-target",
                axum::routing::any(move || {
                    let target_hits = Arc::clone(&target_hits_for_route);
                    async move {
                        target_hits.fetch_add(1, Ordering::SeqCst);
                        "unexpected prompt forwarding"
                    }
                }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind Local inference fixture");
        let url = format!(
            "http://{}/v1/chat/completions",
            listener.local_addr().expect("fixture address")
        );
        let server = tokio::spawn(async move {
            axum::serve(listener, router).await.expect("serve fixture");
        });
        let provider = Provider::Custom {
            name: "fixture-custom".to_string(),
            base_url: url.clone(),
            api_key_env: None,
        };
        let endpoint = super::super::endpoint::provider_endpoint(&CliConfig::default(), &provider)
            .expect("endpoint");
        let client = client_for_endpoint(&provider, &endpoint).expect("isolated Local client");
        let mut on_chunk: StreamCallback = Box::new(|_| {});
        let result = run_spec(
            client,
            &openai_compat_spec("fixture-custom", &url, None, ""),
            "fixture-local-model",
            &[Message::text("user", "keep this fixture prompt local")],
            64,
            None,
            None,
            &mut on_chunk,
            None,
            None,
        )
        .await;
        server.abort();

        assert!(result.is_err());
        assert_eq!(origin_hits.load(Ordering::SeqCst), 1);
        assert_eq!(target_hits.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn reasoning_the_gateway_inlines_never_reaches_the_answer() {
        let mut thinking = InlineThinking::default();
        let mut shown = String::new();
        for chunk in [
            "<thin",
            "king>**Evaluating** warm ",
            "colours</th",
            "inking>Re",
            "d.",
        ] {
            shown.push_str(&thinking.push(chunk));
        }
        shown.push_str(&thinking.finish());
        assert_eq!(shown, "Red.");

        let result = managed_visible(
            completion_result_from(agiworkforce_llm::ChatOutcome {
                text: "<thinking>plan</thinking>Answer <b>bold</b> <thin".to_string(),
                ..Default::default()
            }),
            true,
        );
        assert_eq!(result.text, "Answer <b>bold</b> <thin");
        let untouched = managed_visible(
            completion_result_from(agiworkforce_llm::ChatOutcome {
                text: "<thinking>kept for direct providers</thinking>".to_string(),
                ..Default::default()
            }),
            false,
        );
        assert_eq!(
            untouched.text,
            "<thinking>kept for direct providers</thinking>"
        );
    }

    fn reasoning_recorder() -> (ReasoningSink, std::sync::Arc<std::sync::Mutex<Vec<String>>>) {
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let recorder = seen.clone();
        let sink: ReasoningSink = std::sync::Arc::new(move |delta: &str| {
            recorder.lock().unwrap().push(delta.to_string());
        });
        (sink, seen)
    }

    fn answer_recorder() -> (StreamCallback, std::sync::Arc<std::sync::Mutex<String>>) {
        let shown = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
        let recorder = shown.clone();
        let on_chunk: StreamCallback = Box::new(move |chunk: &str| {
            recorder.lock().unwrap().push_str(chunk);
        });
        (on_chunk, shown)
    }

    #[tokio::test]
    async fn a_providers_reasoning_reaches_the_turns_sink_and_never_the_answer() {
        let (sink, seen) = reasoning_recorder();
        let (mut on_chunk, shown) = answer_recorder();
        forwarding_reasoning(sink, async {
            let mut resolved_model = None;
            let mut on_event = stream_event_handler(&mut on_chunk, None, &mut resolved_model, None);
            on_event(StreamEvent::ReasoningDelta {
                text: "Comparing the two ".to_string(),
            });
            on_event(StreamEvent::ReasoningDelta {
                text: "configs".to_string(),
            });
            on_event(StreamEvent::TextDelta {
                text: "Use the second.".to_string(),
            });
        })
        .await;

        assert_eq!(*seen.lock().unwrap(), ["Comparing the two ", "configs"]);
        assert_eq!(*shown.lock().unwrap(), "Use the second.");
    }

    #[tokio::test]
    async fn the_gateways_inline_reasoning_reaches_the_turns_sink_as_it_streams() {
        let (sink, seen) = reasoning_recorder();
        let (mut on_chunk, shown) = answer_recorder();
        forwarding_reasoning(sink, async {
            let mut resolved_model = None;
            let mut thinking = InlineThinking::default();
            {
                let mut on_event = stream_event_handler(
                    &mut on_chunk,
                    None,
                    &mut resolved_model,
                    Some(&mut thinking),
                );
                for text in ["<thin", "king>Checking ", "the tests</th", "inking>Done."] {
                    on_event(StreamEvent::TextDelta {
                        text: text.to_string(),
                    });
                }
            }
            assert!(thinking.finish().is_empty());
            assert!(thinking.take_thought().is_empty());
        })
        .await;

        assert_eq!(seen.lock().unwrap().concat(), "Checking the tests");
        assert_eq!(*shown.lock().unwrap(), "Done.");
    }

    #[test]
    fn reasoning_outside_a_forwarding_turn_goes_nowhere() {
        let (mut on_chunk, shown) = answer_recorder();
        let mut resolved_model = None;
        let mut on_event = stream_event_handler(&mut on_chunk, None, &mut resolved_model, None);
        on_event(StreamEvent::ReasoningDelta {
            text: "private".to_string(),
        });
        drop(on_event);
        assert!(shown.lock().unwrap().is_empty());
    }

    #[test]
    fn reasoning_cut_off_by_the_end_of_the_stream_is_still_reasoning() {
        let mut thinking = InlineThinking::default();
        assert_eq!(thinking.push("<thinking>half a thought </thi"), "");
        assert_eq!(thinking.take_thought(), "half a thought ");
        assert_eq!(thinking.finish(), "");
        assert_eq!(thinking.take_thought(), "</thi");
    }
    use axum::{
        http::header,
        response::IntoResponse,
        routing::{get, post},
        Json, Router,
    };
    use std::{
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc, Mutex,
        },
        time::Duration,
    };

    /// A configured temperature must not reach a model whose provider rejects
    /// sampling parameters. Before this guard, selecting a flagged reasoning
    /// model with `--temperature 0.3` put `temperature` in the body and 400'd.
    #[test]
    fn effective_temperature_drops_sampling_for_models_the_catalog_flags() {
        let rejects_sampling = crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| crate::model_catalog::model_rejects_sampling_parameters(&model.id))
            .expect("catalog must contain a model that rejects sampling parameters");
        assert!(
            crate::model_catalog::model_rejects_sampling_parameters(&rejects_sampling.id),
            "selected catalog row must remain flagged rejectsSamplingParameters"
        );
        assert_eq!(effective_temperature(&rejects_sampling.id, Some(0.3)), None);

        // Everything else keeps the caller's value, the guard is a per-model
        // exclusion read from the catalog, not a blanket strip.
        for accepts_sampling in crate::model_catalog::catalog()
            .all()
            .iter()
            .filter(|model| !crate::model_catalog::model_rejects_sampling_parameters(&model.id))
            .take(2)
        {
            assert_eq!(
                effective_temperature(&accepts_sampling.id, Some(0.3)),
                Some(0.3)
            );
        }
        assert_eq!(
            effective_temperature("fixture-local-model:latest", Some(0.9)),
            Some(0.9)
        );
        assert_eq!(effective_temperature(&rejects_sampling.id, None), None);
    }

    #[tokio::test]
    async fn lmstudio_probe_and_stream_use_the_configured_loopback_endpoint() {
        let model_hits = Arc::new(AtomicUsize::new(0));
        let chat_hits = Arc::new(AtomicUsize::new(0));
        let model_hits_for_route = Arc::clone(&model_hits);
        let chat_hits_for_route = Arc::clone(&chat_hits);
        let router = Router::new()
            .route(
                "/v1/models",
                get(move || {
                    let model_hits = Arc::clone(&model_hits_for_route);
                    async move {
                        model_hits.fetch_add(1, Ordering::SeqCst);
                        Json(serde_json::json!({
                            "object": "list",
                            "data": [{"id": "agi-e2e-local-fixture"}]
                        }))
                    }
                }),
            )
            .route(
                "/v1/chat/completions",
                post(move || {
                    let chat_hits = Arc::clone(&chat_hits_for_route);
                    async move {
                        chat_hits.fetch_add(1, Ordering::SeqCst);
                        (
                            [(header::CONTENT_TYPE, "text/event-stream")],
                            concat!(
                                "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"configured-\"},\"finish_reason\":null}]}\n\n",
                                "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"endpoint\"},\"finish_reason\":null}]}\n\n",
                                "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":1,\"completion_tokens\":2}}\n\n",
                                "data: [DONE]\n\n"
                            ),
                        )
                            .into_response()
                    }
                }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind LM Studio fixture");
        let address = listener.local_addr().expect("fixture address");
        let server = tokio::spawn(async move {
            axum::serve(listener, router)
                .await
                .expect("serve LM Studio fixture");
        });

        let mut config = CliConfig::default();
        config.providers.insert(
            "lmstudio".to_string(),
            crate::config::ProviderConfig {
                api_key_env: None,
                base_url: Some(format!("http://{address}/v1")),
            },
        );
        let streamed = Arc::new(Mutex::new(String::new()));
        let streamed_for_callback = Arc::clone(&streamed);
        let result = stream_completion(
            &config,
            &crate::models::lmstudio_provider(),
            crate::models::ManagedRouteOrigin::Chosen,
            "agi-e2e-local-fixture",
            &[Message::text("user", "prove configured endpoint authority")],
            64,
            None,
            Box::new(move |chunk| {
                streamed_for_callback
                    .lock()
                    .expect("stream callback lock")
                    .push_str(chunk);
            }),
            None,
            None,
        )
        .await
        .expect("configured LM Studio turn");
        server.abort();

        assert_eq!(result.text, "configured-endpoint");
        assert_eq!(
            streamed.lock().expect("streamed text lock").as_str(),
            "configured-endpoint"
        );
        assert_eq!(model_hits.load(Ordering::SeqCst), 1);
        assert_eq!(chat_hits.load(Ordering::SeqCst), 1);
    }

    fn managed_paywall(error: &anyhow::Error) -> bool {
        error
            .chain()
            .find_map(|cause| cause.downcast_ref::<CliError>())
            .is_some_and(CliError::is_paywall)
    }

    /// The error a managed send ends in; every send in the fixture ends in one.
    async fn managed_send(model: &str) -> Option<anyhow::Error> {
        managed_send_as(crate::models::ManagedRouteOrigin::Chosen, model).await
    }

    async fn managed_send_as(
        origin: crate::models::ManagedRouteOrigin,
        model: &str,
    ) -> Option<anyhow::Error> {
        stream_completion(
            &CliConfig::default(),
            &Provider::ManagedCloud,
            origin,
            model,
            &[Message::text("user", "fixture turn")],
            16,
            None,
            Box::new(|_| {}),
            None,
            None,
        )
        .await
        .err()
    }

    /// Drives the real send path against a loopback deployment: a plan without
    /// Cloud in the CLI never reaches the chat route, an upgrade inside the
    /// cache lifetime does, and a credential whose tier the disk cache cannot
    /// hold asks `/api/me` once rather than once per model call.
    #[tokio::test]
    async fn a_managed_send_is_held_to_the_plan_before_any_chat_request_leaves() {
        const CHILD: &str = "AGI_MANAGED_SEND_GATE_CHILD";
        if std::env::var_os(CHILD).is_none() {
            let home = tempfile::tempdir().expect("isolated home");
            let output = tokio::process::Command::new(std::env::current_exe().expect("test binary"))
                .args([
                    "--exact",
                    "models::streaming::tests::a_managed_send_is_held_to_the_plan_before_any_chat_request_leaves",
                    "--test-threads=1",
                ])
                .env("AGIWORKFORCE_HOME", home.path())
                .env(CHILD, "1")
                .output()
                .await
                .expect("run the isolated child");
            assert!(
                output.status.success(),
                "{}\n{}",
                String::from_utf8_lossy(&output.stdout),
                String::from_utf8_lossy(&output.stderr)
            );
            return;
        }

        let stated_tier: Arc<Mutex<Option<&'static str>>> = Arc::new(Mutex::new(Some("free")));
        let me_hits = Arc::new(AtomicUsize::new(0));
        let chat_hits = Arc::new(AtomicUsize::new(0));
        let (tier_for_route, me_for_route, chat_for_route) = (
            Arc::clone(&stated_tier),
            Arc::clone(&me_hits),
            Arc::clone(&chat_hits),
        );
        let router = Router::new().fallback(move |uri: axum::http::Uri| {
            let (tier, me, chat) = (
                Arc::clone(&tier_for_route),
                Arc::clone(&me_for_route),
                Arc::clone(&chat_for_route),
            );
            async move {
                match uri.path() {
                    "/api/me" => {
                        me.fetch_add(1, Ordering::SeqCst);
                        match *tier.lock().expect("tier lock") {
                            Some(tier) => {
                                Json(serde_json::json!({"plan": {"tier": tier}})).into_response()
                            }
                            None => axum::http::StatusCode::INTERNAL_SERVER_ERROR.into_response(),
                        }
                    }
                    path if path.ends_with("/chat/completions") => {
                        chat.fetch_add(1, Ordering::SeqCst);
                        (
                            axum::http::StatusCode::BAD_REQUEST,
                            Json(serde_json::json!({"error": {"message": "fixture"}})),
                        )
                            .into_response()
                    }
                    _ => axum::http::StatusCode::NOT_FOUND.into_response(),
                }
            }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind the deployment fixture");
        let address = listener.local_addr().expect("fixture address");
        let server = tokio::spawn(async move {
            axum::serve(listener, router)
                .await
                .expect("serve the deployment fixture");
        });
        std::env::set_var("AGIWORKFORCE_API_BASE", format!("http://{address}"));
        let session = {
            use base64::Engine;
            let claims = serde_json::json!({"sub": "fixture-account", "sid": "fixture-session"});
            format!(
                "fixture.{}.signature",
                base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(claims.to_string())
            )
        };
        std::env::set_var("AGIWORKFORCE_JWT", &session);
        let model = crate::model_catalog::tier_allowed_models("economy")
            .into_iter()
            .next()
            .expect("the catalog names an economy model");
        let counts = || {
            (
                me_hits.load(Ordering::SeqCst),
                chat_hits.load(Ordering::SeqCst),
            )
        };

        // Free, first read: refused from the answer just read, nothing sent.
        let refused = managed_send(&model).await.expect("Free is refused");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(counts(), (1, 0));
        // The surface check refuses from the cached plan without asking again
        // inside the re-read interval.
        let refused = crate::models::turn_can_start(
            &CliConfig::default(),
            &Provider::ManagedCloud,
            crate::models::ManagedRouteOrigin::Chosen,
            &model,
        )
        .await
        .expect_err("Free cannot start a managed turn");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(counts(), (1, 0));

        // Past the re-read interval with the server unreachable: the known
        // plan stands and nothing is sent.
        *stated_tier.lock().expect("tier lock") = None;
        crate::tier_cache::forget_process_tier_read();
        let refused = managed_send(&model).await.expect("Free is refused");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(counts(), (2, 0));

        // An upgrade inside the cache lifetime: the cached Free refusal asks
        // again and the request goes.
        *stated_tier.lock().expect("tier lock") = Some("premium");
        crate::tier_cache::forget_process_tier_read();
        let sent = managed_send(&model)
            .await
            .expect("the fixture refuses the chat");
        assert!(!managed_paywall(&sent), "{sent:#}");
        assert_eq!(me_hits.load(Ordering::SeqCst), 3);
        assert!(
            chat_hits.load(Ordering::SeqCst) >= 1,
            "the paid turn never reached the chat route"
        );

        // A credential with no session identity: the disk cache cannot hold its
        // tier, so this process remembers it. Two sends, one read.
        std::env::set_var("AGIWORKFORCE_JWT", "opaque-fixture-credential");
        *stated_tier.lock().expect("tier lock") = Some("free");
        let (me_before, chat_before) = counts();
        for _ in 0..2 {
            let refused = managed_send(&model).await.expect("Free is refused");
            assert!(managed_paywall(&refused), "{refused:#}");
        }
        assert_eq!(counts(), (me_before + 1, chat_before));

        // A failed read is remembered too: the server answers each send, and
        // `/api/me` is asked once.
        std::env::set_var("AGIWORKFORCE_JWT", "opaque-fixture-credential-2");
        *stated_tier.lock().expect("tier lock") = None;
        let (me_before, chat_before) = counts();
        for _ in 0..2 {
            let sent = managed_send(&model)
                .await
                .expect("the fixture refuses the chat");
            assert!(!managed_paywall(&sent), "{sent:#}");
        }
        assert_eq!(me_hits.load(Ordering::SeqCst), me_before + 1);
        assert!(chat_hits.load(Ordering::SeqCst) >= chat_before + 2);

        server.abort();
    }

    /// A session built on a managed route that was blocked (a signed-in Free
    /// account whose configured vendor has no key), or resumed from a saved
    /// session, must not reach AGI Cloud once its plan cannot be read: the
    /// expired cache and a failed `/api/me` leave the last-known plan to refuse
    /// it, and with nothing known it is refused as unreadable. That holds for
    /// the turn and for the memory the session writes when it ends. A route the
    /// person chose keeps the server as the judge.
    #[tokio::test]
    async fn a_held_managed_route_never_sends_when_its_plan_cannot_be_read() {
        use crate::models::ManagedRouteOrigin::{Chosen, Resumed, Unrunnable};

        const CHILD: &str = "AGI_HELD_MANAGED_ROUTE_CHILD";
        if std::env::var_os(CHILD).is_none() {
            let home = tempfile::tempdir().expect("isolated home");
            let output = tokio::process::Command::new(std::env::current_exe().expect("test binary"))
                .args([
                    "--exact",
                    "models::streaming::tests::a_held_managed_route_never_sends_when_its_plan_cannot_be_read",
                    "--test-threads=1",
                ])
                .env("AGIWORKFORCE_HOME", home.path())
                .env(CHILD, "1")
                .output()
                .await
                .expect("run the isolated child");
            assert!(
                output.status.success(),
                "{}\n{}",
                String::from_utf8_lossy(&output.stdout),
                String::from_utf8_lossy(&output.stderr)
            );
            return;
        }

        let stated_tier: Arc<Mutex<Option<&'static str>>> = Arc::new(Mutex::new(Some("free")));
        let chat_hits = Arc::new(AtomicUsize::new(0));
        let (tier_for_route, chat_for_route) = (Arc::clone(&stated_tier), Arc::clone(&chat_hits));
        let router = Router::new().fallback(move |uri: axum::http::Uri| {
            let (tier, chat) = (Arc::clone(&tier_for_route), Arc::clone(&chat_for_route));
            async move {
                match uri.path() {
                    "/api/me" => match *tier.lock().expect("tier lock") {
                        Some(tier) => {
                            Json(serde_json::json!({"plan": {"tier": tier}})).into_response()
                        }
                        None => axum::http::StatusCode::INTERNAL_SERVER_ERROR.into_response(),
                    },
                    path if path.ends_with("/chat/completions") => {
                        chat.fetch_add(1, Ordering::SeqCst);
                        (
                            axum::http::StatusCode::BAD_REQUEST,
                            Json(serde_json::json!({"error": {"message": "fixture"}})),
                        )
                            .into_response()
                    }
                    _ => axum::http::StatusCode::NOT_FOUND.into_response(),
                }
            }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind the deployment fixture");
        let address = listener.local_addr().expect("fixture address");
        let server = tokio::spawn(async move {
            axum::serve(listener, router)
                .await
                .expect("serve the deployment fixture");
        });
        std::env::set_var("AGIWORKFORCE_API_BASE", format!("http://{address}"));
        let session = {
            use base64::Engine;
            let claims = serde_json::json!({"sub": "fixture-account", "sid": "fixture-session"});
            format!(
                "fixture.{}.signature",
                base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(claims.to_string())
            )
        };
        std::env::set_var("AGIWORKFORCE_JWT", &session);
        let model = crate::model_catalog::tier_allowed_models("economy")
            .into_iter()
            .next()
            .expect("the catalog names an economy model");

        // The plan is read once and cached: the session was built on a Free plan.
        let refused = managed_send_as(Unrunnable, &model)
            .await
            .expect("Free is refused");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(chat_hits.load(Ordering::SeqCst), 0);

        // The cache expires and the plan read fails. The last-known Free plan
        // refuses the blocked route; the chosen route is left to the server.
        let tier_file = crate::config::CliConfig::config_dir()
            .expect("config dir")
            .join("cache/tier.toml");
        let cached = std::fs::read_to_string(&tier_file).expect("the plan was cached");
        let expired = cached
            .lines()
            .map(|line| {
                if line.starts_with("cached_at") {
                    "cached_at = 1".to_string()
                } else {
                    line.to_string()
                }
            })
            .collect::<Vec<_>>()
            .join("\n");
        std::fs::write(&tier_file, expired).expect("expire the cached plan");
        *stated_tier.lock().expect("tier lock") = None;
        crate::tier_cache::forget_process_tier_read();
        // The plan cache has lapsed, so a route decision no longer sees Free,
        // while the header, banner and `/status` keep naming the plan.
        assert_eq!(
            crate::models::AccountRoute::load().plan_without_cloud_in_cli(),
            None
        );
        assert_eq!(
            crate::models::provider_dispatch::plan_without_cloud_for_labels(
                &Provider::ManagedCloud
            )
            .as_deref(),
            Some("Free")
        );
        let refused = managed_send_as(Unrunnable, &model)
            .await
            .expect("the last-known Free plan refuses");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(
            chat_hits.load(Ordering::SeqCst),
            0,
            "a blocked route sent its prompt to AGI Cloud"
        );
        crate::tier_cache::forget_process_tier_read();
        let refused = managed_send_as(Resumed, &model)
            .await
            .expect("the last-known Free plan refuses a resumed route");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(
            chat_hits.load(Ordering::SeqCst),
            0,
            "a resumed route sent its prompt to AGI Cloud"
        );
        crate::tier_cache::forget_process_tier_read();
        let sent = managed_send_as(Chosen, &model)
            .await
            .expect("the fixture refuses the chat");
        assert!(!managed_paywall(&sent), "{sent:#}");
        assert_eq!(
            chat_hits.load(Ordering::SeqCst),
            1,
            "a chosen route with an unreadable plan is the server's to answer"
        );

        // Nothing is known at all: the blocked route is refused as unreadable.
        std::fs::remove_file(&tier_file).expect("forget the cached plan");
        crate::tier_cache::forget_process_tier_read();
        let held = managed_send_as(Unrunnable, &model)
            .await
            .expect("an unreadable plan holds the blocked route");
        assert!(!managed_paywall(&held), "{held:#}");
        assert!(
            held.to_string().contains("not sent to AGI Cloud"),
            "{held:#}"
        );
        assert_eq!(chat_hits.load(Ordering::SeqCst), 1);
        crate::tier_cache::forget_process_tier_read();
        let held = managed_send_as(Resumed, &model)
            .await
            .expect("an unreadable plan holds the resumed route");
        assert!(
            held.to_string().contains("not sent to AGI Cloud"),
            "{held:#}"
        );
        // The same plan is read again inside the cache lifetime, so the turn
        // loop must not retry it on its own.
        assert!(
            held.downcast_ref::<CliError>()
                .is_some_and(|error| !error.is_retryable()),
            "{held:#}"
        );
        assert_eq!(chat_hits.load(Ordering::SeqCst), 1);
        crate::tier_cache::forget_process_tier_read();
        let sent = managed_send_as(Chosen, &model)
            .await
            .expect("the fixture refuses the chat");
        assert!(!managed_paywall(&sent), "{sent:#}");
        assert_eq!(chat_hits.load(Ordering::SeqCst), 2);

        // The memory a session writes when it ends goes through its own route
        // and the same gate. A resumed session whose plan cannot be read keeps
        // its transcript on the device; a chosen one is the server's to answer,
        // which also shows the fixture would see a request that left.
        let home = tempfile::tempdir().expect("memory home");
        let messages = vec![
            Message::text("system", "fixture system prompt"),
            Message::text("user", "remember that this project prefers tabs"),
            Message::text("assistant", "Noted: this project prefers tabs."),
        ];
        let route = |managed_origin| crate::subagent::InheritedRoute {
            model: model.clone(),
            provider: Provider::ManagedCloud,
            managed_origin,
            privacy_mode: crate::agent::PrivacyMode::Managed,
        };
        let extract = |session_id: &'static str, managed_origin| {
            let (home, messages, route) = (home.path(), &messages, route(managed_origin));
            async move {
                crate::memory_pipeline::MemoryPipeline::extract_session_summary(
                    home,
                    None,
                    session_id,
                    messages,
                    &CliConfig::default(),
                    Some(&route),
                )
                .await
                .expect("extraction never fails the session");
            }
        };
        crate::tier_cache::forget_process_tier_read();
        extract("resumed-session", Resumed).await;
        assert_eq!(
            chat_hits.load(Ordering::SeqCst),
            2,
            "a resumed session's transcript left the machine at its end"
        );
        let kept = std::fs::read_to_string(
            home.path()
                .join("memories/session_summaries/resumed-session.md"),
        )
        .expect("the summary was kept on the device");
        assert!(kept.contains("prefers tabs"), "{kept}");
        crate::tier_cache::forget_process_tier_read();
        extract("chosen-session", Chosen).await;
        assert_eq!(chat_hits.load(Ordering::SeqCst), 3);

        let consolidate = |managed_origin| {
            let (home, route) = (home.path(), route(managed_origin));
            async move {
                crate::memory_pipeline::MemoryPipeline::consolidate(
                    home,
                    &CliConfig::default(),
                    Some(&route),
                )
                .await
                .expect("consolidation never fails the session");
            }
        };
        crate::tier_cache::forget_process_tier_read();
        consolidate(Resumed).await;
        assert_eq!(
            chat_hits.load(Ordering::SeqCst),
            3,
            "a resumed session's summaries left the machine at consolidation"
        );
        crate::tier_cache::forget_process_tier_read();
        consolidate(Chosen).await;
        assert!(
            chat_hits.load(Ordering::SeqCst) > 3,
            "the fixture never saw the chosen consolidation request"
        );

        server.abort();
    }

    /// What the loopback deployment answers `/api/me` with for a credential it
    /// has not rejected.
    #[derive(Clone, Copy, Debug)]
    enum MeAnswer {
        Plan(&'static str),
        /// The server answers 500: the plan cannot be read.
        Down,
        /// The server rejects every credential with 401.
        Rejecting,
    }

    /// A loopback deployment for an account whose session is stored on this
    /// device: it renews the stale credential into a renewed one of the same
    /// device session, answers `/api/me` as the test states and counts what it
    /// is asked.
    struct DeviceDeployment {
        me_answer: Arc<Mutex<MeAnswer>>,
        suspended: Arc<std::sync::atomic::AtomicBool>,
        cannot_renew: Arc<std::sync::atomic::AtomicBool>,
        refresh_hits: Arc<AtomicUsize>,
        me_hits: Arc<AtomicUsize>,
        chat_hits: Arc<AtomicUsize>,
        renewed: String,
        server: tokio::task::JoinHandle<()>,
    }

    impl DeviceDeployment {
        /// Serves the deployment and stores a lapsed session for it.
        async fn start(plan: MeAnswer, renewed_lifetime_secs: i64) -> Self {
            use crate::auth::AuthEntry;
            use crate::tier_cache::test_fixture::session_token;

            let (stale, renewed) = (session_token("stale"), session_token("renewed"));
            let me_answer = Arc::new(Mutex::new(plan));
            let suspended = Arc::new(std::sync::atomic::AtomicBool::new(false));
            let cannot_renew = Arc::new(std::sync::atomic::AtomicBool::new(false));
            let (refresh_hits, me_hits, chat_hits) = (
                Arc::new(AtomicUsize::new(0)),
                Arc::new(AtomicUsize::new(0)),
                Arc::new(AtomicUsize::new(0)),
            );
            let router = {
                let (stale, renewed) = (stale.clone(), renewed.clone());
                let answer = Arc::clone(&me_answer);
                let suspended = Arc::clone(&suspended);
                let cannot_renew = Arc::clone(&cannot_renew);
                let (refresh, me, chat) = (
                    Arc::clone(&refresh_hits),
                    Arc::clone(&me_hits),
                    Arc::clone(&chat_hits),
                );
                Router::new().fallback(
                    move |uri: axum::http::Uri, headers: axum::http::HeaderMap| {
                        let (stale, renewed) = (stale.clone(), renewed.clone());
                        let answer = Arc::clone(&answer);
                        let suspended = Arc::clone(&suspended);
                        let cannot_renew = Arc::clone(&cannot_renew);
                        let (refresh, me, chat) =
                            (Arc::clone(&refresh), Arc::clone(&me), Arc::clone(&chat));
                        async move {
                            // The refusal each route of the real deployment sends
                            // for a suspended account: the device routes carry an
                            // absolute address, the API and gateway a path.
                            let standing = suspended.load(Ordering::SeqCst);
                            let origin = std::env::var("AGIWORKFORCE_API_BASE").unwrap_or_default();
                            let api_refusal = |code: &str| {
                                (
                                    axum::http::StatusCode::FORBIDDEN,
                                    Json(serde_json::json!({"error": {
                                        "code": code,
                                        "message": "Your account has been suspended.",
                                        "details": {"reason": "suspended", "recoveryPath": "/appeal"},
                                    }})),
                                )
                                    .into_response()
                            };
                            let bearer = headers
                                .get("authorization")
                                .and_then(|value| value.to_str().ok())
                                .and_then(|value| value.strip_prefix("Bearer "))
                                .unwrap_or_default()
                                .to_string();
                            match uri.path() {
                                "/api/auth/device/refresh" => {
                                    refresh.fetch_add(1, Ordering::SeqCst);
                                    if cannot_renew.load(Ordering::SeqCst) {
                                        return (
                                            axum::http::StatusCode::SERVICE_UNAVAILABLE,
                                            Json(serde_json::json!({"requestId": "req-7"})),
                                        )
                                            .into_response();
                                    }
                                    if standing {
                                        return (
                                            axum::http::StatusCode::FORBIDDEN,
                                            Json(serde_json::json!({
                                                "error": "account_unavailable",
                                                "error_description": "Your account has been suspended.",
                                                "recovery_url": format!("{origin}/appeal"),
                                            })),
                                        )
                                            .into_response();
                                    }
                                    Json(serde_json::json!({
                                        "access_token": renewed,
                                        "refresh_token": "refresh-renewed",
                                        "expires_in": renewed_lifetime_secs,
                                    }))
                                    .into_response()
                                }
                                "/api/me" => {
                                    me.fetch_add(1, Ordering::SeqCst);
                                    let answer = *answer.lock().expect("answer lock");
                                    match answer {
                                        _ if bearer == stale => {
                                            axum::http::StatusCode::UNAUTHORIZED.into_response()
                                        }
                                        _ if standing => api_refusal("ACCOUNT_UNAVAILABLE"),
                                        MeAnswer::Rejecting => {
                                            axum::http::StatusCode::UNAUTHORIZED.into_response()
                                        }
                                        MeAnswer::Down => {
                                            axum::http::StatusCode::INTERNAL_SERVER_ERROR
                                                .into_response()
                                        }
                                        MeAnswer::Plan(tier) => {
                                            Json(serde_json::json!({"plan": {"tier": tier}}))
                                                .into_response()
                                        }
                                    }
                                }
                                path if path.ends_with("/chat/completions") => {
                                    chat.fetch_add(1, Ordering::SeqCst);
                                    if standing {
                                        return api_refusal("account_unavailable");
                                    }
                                    axum::http::StatusCode::BAD_REQUEST.into_response()
                                }
                                _ => axum::http::StatusCode::NOT_FOUND.into_response(),
                            }
                        }
                    },
                )
            };
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
                .await
                .expect("bind the deployment fixture");
            let address = listener.local_addr().expect("fixture address");
            let server = tokio::spawn(async move {
                axum::serve(listener, router)
                    .await
                    .expect("serve the deployment fixture");
            });
            std::env::set_var("AGIWORKFORCE_API_BASE", format!("http://{address}"));
            std::env::set_var("AGI_AUTH_BASE", format!("http://{address}/api"));
            crate::app_server::account::save_device_grant(AuthEntry::OAuth {
                refresh: "refresh-stale".to_string(),
                access: stale,
                expires: chrono::Utc::now().timestamp_millis() - 3_600_000,
                issuer: None,
            })
            .expect("store the lapsed session");
            Self {
                me_answer,
                suspended,
                cannot_renew,
                refresh_hits,
                me_hits,
                chat_hits,
                renewed,
                server,
            }
        }

        /// The account is suspended from now on: every route refuses it.
        fn suspend(&self) {
            self.suspended
                .store(true, std::sync::atomic::Ordering::SeqCst);
        }

        fn answer(&self, answer: MeAnswer) {
            *self.me_answer.lock().expect("answer lock") = answer;
        }

        fn refreshes(&self) -> usize {
            self.refresh_hits.load(Ordering::SeqCst)
        }

        fn plan_reads(&self) -> usize {
            self.me_hits.load(Ordering::SeqCst)
        }

        fn chat_requests(&self) -> usize {
            self.chat_hits.load(Ordering::SeqCst)
        }
    }

    fn economy_model() -> String {
        crate::model_catalog::tier_allowed_models("economy")
            .into_iter()
            .next()
            .expect("the catalog names an economy model")
    }

    async fn can_start(origin: crate::models::ManagedRouteOrigin) -> Result<()> {
        crate::models::turn_can_start(
            &CliConfig::default(),
            &Provider::ManagedCloud,
            origin,
            &economy_model(),
        )
        .await
    }

    fn plan_unreadable(error: &anyhow::Error) -> bool {
        error.chain().any(|cause| {
            matches!(
                cause.downcast_ref::<CliError>(),
                Some(CliError::PlanUnreadable { .. })
            )
        })
    }

    fn cli_error(error: &anyhow::Error) -> &CliError {
        error
            .chain()
            .find_map(|cause| cause.downcast_ref::<CliError>())
            .expect("a CLI error")
    }

    /// A resumed route is held to its plan, and the plan is read with the
    /// stored credential. The surface check that runs before the send renews
    /// an expiring session first, so a paid account reopening a thread after
    /// its token lapsed is not refused for a read the send itself would have
    /// renewed; a credential the server still rejects is named as a session
    /// that ended, which no retry on a connection can fix.
    #[tokio::test]
    async fn a_resumed_route_renews_an_expiring_session_and_names_a_rejected_one() {
        use crate::models::ManagedRouteOrigin::{Chosen, Resumed};

        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "models::streaming::tests::a_resumed_route_renews_an_expiring_session_and_names_a_rejected_one",
        ) {
            return;
        }

        // A renewed credential that outlives the renewal window, so only the
        // first check renews and the loop below meets the stored rejection.
        let deployment = DeviceDeployment::start(MeAnswer::Plan("premium"), 7 * 24 * 3600).await;

        // Lapsed token, valid refresh, paid plan: renewed, then read, then run.
        can_start(Resumed)
            .await
            .expect("a paid account's resumed thread starts after its session is renewed");
        assert_eq!(deployment.refreshes(), 1);
        assert_eq!(
            crate::tier_cache::load_jwt().as_deref(),
            Some(deployment.renewed.as_str()),
            "the renewed credential was stored"
        );

        // The server now rejects every credential: a held route says the
        // session ended and does not offer a retry; a chosen one is the
        // server's to answer. The rejection is remembered, so the second
        // attempt is answered without asking the server again.
        deployment.answer(MeAnswer::Rejecting);
        crate::tier_cache::invalidate_tier_cache();
        let reads_before = deployment.plan_reads();
        for attempt in 0..2 {
            let ended = can_start(Resumed)
                .await
                .expect_err("a rejected credential holds the resumed route");
            let cli = cli_error(&ended);
            assert!(
                matches!(cli, CliError::Auth { message, .. }
                    if message.as_str() == crate::app_server::account::SESSION_ENDED_MESSAGE),
                "attempt {attempt}: {ended:#}"
            );
            assert!(!cli.is_retryable());
            assert_eq!(
                deployment.plan_reads(),
                reads_before + 1,
                "attempt {attempt}: the rejected credential was asked about again"
            );
        }
        assert_eq!(
            deployment.refreshes(),
            1,
            "the loop renewed the session, so it never met the stored rejection"
        );
        can_start(Chosen)
            .await
            .expect("a chosen route with a rejected credential is the server's to answer");
        assert_eq!(deployment.chat_requests(), 0);

        deployment.server.abort();
    }

    /// A suspended account is told what happened and where to appeal wherever
    /// the CLI meets the refusal on a turn: at the renewal that precedes it,
    /// at the plan read, and at the chat request itself. None of them sends the
    /// reader to a sign-in, retries, or lets a request on a stale credential
    /// leave; and the renewal's credential is kept, since the account may be
    /// restored.
    #[tokio::test]
    async fn a_suspended_account_stops_every_managed_call_with_its_notice() {
        use crate::models::ManagedRouteOrigin::{Chosen, Resumed};

        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "models::streaming::tests::a_suspended_account_stops_every_managed_call_with_its_notice",
        ) {
            return;
        }

        let deployment = DeviceDeployment::start(MeAnswer::Plan("pro"), 7 * 24 * 3600).await;
        let notice = |error: &anyhow::Error, heading: &str, action: &str| {
            let shown = crate::errors::terminal_text(error);
            let cli = cli_error(error);
            assert!(matches!(cli, CliError::AccountUnavailable(_)), "{shown}");
            assert!(!cli.is_retryable(), "{shown}");
            let mut lines = shown.lines();
            assert_eq!(lines.next(), Some(heading), "{shown}");
            assert_eq!(
                lines.next(),
                Some("Your account has been suspended."),
                "{shown}"
            );
            let page = lines.next().unwrap_or_default();
            assert!(page.starts_with(&format!("{action}: ")), "{shown}");
            assert!(page.ends_with("/appeal"), "{shown}");
            assert!(!shown.contains("agi login"), "{shown}");
            assert!(!shown.contains("session ended"), "{shown}");
            page.to_string()
        };
        // The device routes name no reason, so the renewal's heading is the
        // unrecognised one; the API and gateway routes name it.
        let (device_heading, device_action) =
            ("This account can\u{2019}t be used right now", "Get help");
        let (api_heading, api_action) = ("This account is suspended", "Appeal this suspension");

        // Lapsed token, refresh refused for the account: the check that runs
        // before a turn names the account, and nothing reaches the chat route.
        deployment.suspend();
        let ended = can_start(Resumed)
            .await
            .expect_err("a suspended account cannot start a turn");
        let page = notice(&ended, device_heading, device_action);
        assert_eq!(
            page,
            format!(
                "{device_action}: {}/appeal",
                std::env::var("AGIWORKFORCE_API_BASE").unwrap()
            ),
            "the page is the deployment's own"
        );
        assert_eq!(deployment.refreshes(), 1);
        assert_eq!(deployment.chat_requests(), 0);
        assert!(
            crate::tier_cache::load_jwt().is_some(),
            "the device credential is kept: the account may be restored"
        );

        // A send does the same, and never sends the request.
        let sent = managed_send_as(Chosen, &economy_model())
            .await
            .expect("a send to a suspended account fails");
        notice(&sent, device_heading, device_action);
        assert_eq!(deployment.chat_requests(), 0);
        deployment.server.abort();

        // A credential the server still honours reaches the chat route, and its
        // 403 is read as the account's standing, not as a failure to retry.
        crate::tier_cache::forget_process_tier_read();
        crate::tier_cache::invalidate_tier_cache();
        let live = DeviceDeployment::start(MeAnswer::Plan("pro"), 7 * 24 * 3600).await;
        can_start(Resumed)
            .await
            .expect("an active account renews and starts");
        assert_eq!(live.chat_requests(), 0);
        live.suspend();
        let refused = managed_send_as(Chosen, &economy_model())
            .await
            .expect("a send to a suspended account fails");
        notice(&refused, api_heading, api_action);
        assert_eq!(live.chat_requests(), 1, "the chat route said so once");
        live.server.abort();
    }

    /// An ended session that cannot be renewed because the account service is
    /// down says so, whole, and keeps the credential for later. Sending on it
    /// would be answered as a session that ended, which a new sign-in, down
    /// too, cannot fix.
    #[tokio::test]
    async fn an_ended_session_says_when_the_service_cannot_renew_it() {
        use crate::models::ManagedRouteOrigin::{Chosen, Resumed};

        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "models::streaming::tests::an_ended_session_says_when_the_service_cannot_renew_it",
        ) {
            return;
        }
        let shown = "Sign-in is not available right now. Try again later, or use a model on this \
                     computer with Ollama or LM Studio. For support: 503, req-7";

        let deployment = DeviceDeployment::start(MeAnswer::Plan("pro"), 3600).await;
        deployment.cannot_renew.store(true, Ordering::SeqCst);
        let ended = can_start(Resumed).await.expect_err("the session ended");
        assert_eq!(cli_error(&ended).turn_failure().message, shown);
        let sent = managed_send_as(Chosen, &economy_model())
            .await
            .expect("a send on an ended session fails");
        assert_eq!(cli_error(&sent).turn_failure().message, shown);
        assert_eq!(deployment.chat_requests(), 0);
        assert!(crate::tier_cache::load_jwt().is_some());

        // Renewed for an hour, the session is inside the renewal window: an
        // outage then does not stop a credential that still works.
        deployment.cannot_renew.store(false, Ordering::SeqCst);
        can_start(Resumed).await.expect("the service is back");
        deployment.cannot_renew.store(true, Ordering::SeqCst);
        can_start(Resumed)
            .await
            .expect("a live session starts through an outage");
        deployment.server.abort();
    }

    /// A renewal changes the credential, not the account: the plan this
    /// machine last read for it still holds a resumed route when the server
    /// cannot be asked right after. A paid account is sent on, and a Free one
    /// is refused as Free, with nothing sent to AGI Cloud.
    #[tokio::test]
    async fn a_renewed_session_keeps_the_plan_its_held_route_falls_back_on() {
        use crate::models::ManagedRouteOrigin::Resumed;

        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "models::streaming::tests::a_renewed_session_keeps_the_plan_its_held_route_falls_back_on",
        ) {
            return;
        }

        // The renewed credential lapses inside the renewal window, so every
        // check below renews the session again before it reads the plan.
        let deployment = DeviceDeployment::start(MeAnswer::Plan("premium"), 3600).await;
        can_start(Resumed)
            .await
            .expect("a paid account's resumed thread starts");
        assert_eq!(deployment.refreshes(), 1);

        deployment.answer(MeAnswer::Down);
        can_start(Resumed)
            .await
            .expect("a renewed paid session is not held by a plan read that failed");
        assert_eq!(
            deployment.refreshes(),
            2,
            "the session was not renewed, so the last-known plan was never at risk"
        );
        let sent = managed_send_as(Resumed, &economy_model())
            .await
            .expect("the fixture refuses the chat");
        assert!(
            !plan_unreadable(&sent) && !managed_paywall(&sent),
            "{sent:#}"
        );
        assert!(deployment.chat_requests() >= 1, "the paid turn was held");

        // The same renewal on a Free account keeps it Free: refused as Free,
        // nothing sent.
        crate::tier_cache::invalidate_tier_cache();
        deployment.answer(MeAnswer::Plan("free"));
        let refused = can_start(Resumed).await.expect_err("Free is refused");
        assert!(managed_paywall(&refused), "{refused:#}");
        let chat_before = deployment.chat_requests();
        let refreshes_before = deployment.refreshes();
        deployment.answer(MeAnswer::Down);
        let refused = can_start(Resumed)
            .await
            .expect_err("a Free account stays Free through a renewal");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert!(deployment.refreshes() > refreshes_before);
        let refused = managed_send_as(Resumed, &economy_model())
            .await
            .expect("a Free account's turn is refused");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(
            deployment.chat_requests(),
            chat_before,
            "a Free account's turn reached AGI Cloud"
        );

        deployment.server.abort();
    }

    /// A loopback deployment for a credential held in the environment, whose
    /// plan answer the test states (`None` answers 500) and whose requests it
    /// counts.
    struct PlanDeployment {
        stated: Arc<Mutex<Option<&'static str>>>,
        me_hits: Arc<AtomicUsize>,
        chat_hits: Arc<AtomicUsize>,
        server: tokio::task::JoinHandle<()>,
    }

    impl PlanDeployment {
        async fn start(plan: Option<&'static str>) -> Self {
            let stated = Arc::new(Mutex::new(plan));
            let (me_hits, chat_hits) =
                (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
            let (tier_for_route, me_for_route, chat_for_route) = (
                Arc::clone(&stated),
                Arc::clone(&me_hits),
                Arc::clone(&chat_hits),
            );
            let router = Router::new().fallback(move |uri: axum::http::Uri| {
                let (tier, me, chat) = (
                    Arc::clone(&tier_for_route),
                    Arc::clone(&me_for_route),
                    Arc::clone(&chat_for_route),
                );
                async move {
                    match uri.path() {
                        "/api/me" => {
                            me.fetch_add(1, Ordering::SeqCst);
                            match *tier.lock().expect("tier lock") {
                                Some(tier) => Json(serde_json::json!({"plan": {"tier": tier}}))
                                    .into_response(),
                                None => {
                                    axum::http::StatusCode::INTERNAL_SERVER_ERROR.into_response()
                                }
                            }
                        }
                        path if path.ends_with("/chat/completions") => {
                            chat.fetch_add(1, Ordering::SeqCst);
                            axum::http::StatusCode::BAD_REQUEST.into_response()
                        }
                        _ => axum::http::StatusCode::NOT_FOUND.into_response(),
                    }
                }
            });
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
                .await
                .expect("bind the deployment fixture");
            let address = listener.local_addr().expect("fixture address");
            let server = tokio::spawn(async move {
                axum::serve(listener, router)
                    .await
                    .expect("serve the deployment fixture");
            });
            std::env::set_var("AGIWORKFORCE_API_BASE", format!("http://{address}"));
            std::env::set_var(
                "AGIWORKFORCE_JWT",
                crate::tier_cache::test_fixture::session_token("first"),
            );
            Self {
                stated,
                me_hits,
                chat_hits,
                server,
            }
        }

        fn state(&self, plan: Option<&'static str>) {
            *self.stated.lock().expect("tier lock") = plan;
        }

        fn plan_reads(&self) -> usize {
            self.me_hits.load(Ordering::SeqCst)
        }

        fn chat_requests(&self) -> usize {
            self.chat_hits.load(Ordering::SeqCst)
        }
    }

    /// A held route whose plan could not be read refuses the send, and the
    /// person sending again is the answer to that failure: the resend asks the
    /// server instead of repeating what the failed read left in memory, so a
    /// paid account is not refused for the rest of the cache lifetime. No test
    /// step clears the process's memory of the last read; that is the state
    /// under test.
    #[tokio::test]
    async fn a_resend_after_an_unreadable_plan_asks_the_server_again() {
        use crate::models::ManagedRouteOrigin::Resumed;

        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "models::streaming::tests::a_resend_after_an_unreadable_plan_asks_the_server_again",
        ) {
            return;
        }
        let deployment = PlanDeployment::start(None).await;
        let model = economy_model();
        let unreadable = plan_unreadable;

        let held = managed_send_as(Resumed, &model)
            .await
            .expect("an unreadable plan holds the resumed route");
        assert!(unreadable(&held), "{held:#}");
        assert_eq!(deployment.plan_reads(), 1);

        // The resend asks again, once, and is still held while the server is down.
        let held = managed_send_as(Resumed, &model)
            .await
            .expect("an unreadable plan holds the resent turn");
        assert!(unreadable(&held), "{held:#}");
        assert_eq!(
            deployment.plan_reads(),
            2,
            "the resend replayed the failure"
        );

        // The check that runs before the send reads once for the attempt, not
        // once to fill the caches and once more to judge the send. This attempt
        // starts with nothing remembered, so its one read is the only one.
        crate::tier_cache::forget_process_tier_read();
        let held = can_start(Resumed)
            .await
            .expect_err("an unreadable plan holds the turn before it starts");
        assert!(unreadable(&held), "{held:#}");
        assert_eq!(
            deployment.plan_reads(),
            3,
            "one attempt read the plan twice"
        );

        // The server is back and the account is paid: the same resend goes.
        deployment.state(Some("premium"));
        let sent = managed_send_as(Resumed, &model)
            .await
            .expect("the fixture refuses the chat");
        assert!(!unreadable(&sent) && !managed_paywall(&sent), "{sent:#}");
        assert_eq!(deployment.plan_reads(), 4);
        assert_eq!(deployment.chat_requests(), 1, "the paid turn was held");

        deployment.server.abort();
    }

    /// A server that answers with a plan this build does not know has read the
    /// account; it is the server's to judge a resumed request, not a plan
    /// nothing could read, so the resumed turn is neither held with a
    /// connection message nor refused as Free. A route that could not run when
    /// the session was built stays held, with the reason named. The plan the machine last read is dropped:
    /// the server has said something else.
    #[tokio::test]
    async fn an_unrecognised_plan_is_the_servers_to_judge_not_an_unreadable_one() {
        use crate::models::ManagedRouteOrigin::{Resumed, Unrunnable};

        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "models::streaming::tests::an_unrecognised_plan_is_the_servers_to_judge_not_an_unreadable_one",
        ) {
            return;
        }
        let deployment = PlanDeployment::start(Some("free")).await;
        let model = economy_model();

        let refused = managed_send_as(Resumed, &model)
            .await
            .expect("Free is refused");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(
            crate::tier_cache::last_known_tier(),
            Some(crate::tier_cache::UserTier::Free)
        );

        // The plan changes to a key this build has never heard of.
        deployment.state(Some("plan-from-a-newer-catalog"));
        crate::tier_cache::expire_tier_cache();
        for (attempt, origin) in [Resumed, Resumed].into_iter().enumerate() {
            let sent = managed_send_as(origin, &model)
                .await
                .expect("the fixture refuses the chat");
            assert!(
                !plan_unreadable(&sent) && !managed_paywall(&sent),
                "attempt {attempt}: {sent:#}"
            );
            assert_eq!(
                deployment.chat_requests(),
                attempt + 1,
                "attempt {attempt}: the turn was held instead of left to the server"
            );
            assert_eq!(
                deployment.plan_reads(),
                2,
                "attempt {attempt}: the unrecognised answer was not remembered"
            );
        }
        assert_eq!(
            crate::tier_cache::last_known_tier(),
            None,
            "the plan the server contradicted still stands in for it"
        );

        // A route that could not run when the session was built stays held
        // until the plan is known to run it, and is told it is a plan this
        // build does not know, not that the connection failed.
        let chat_before = deployment.chat_requests();
        let held = managed_send_as(Unrunnable, &model)
            .await
            .expect("an unrecognised plan holds the blocked route");
        assert!(
            matches!(cli_error(&held), CliError::PlanNotRecognised { .. }),
            "{held:#}"
        );
        assert!(!plan_unreadable(&held) && !held.to_string().contains("connection"));
        assert_eq!(
            deployment.chat_requests(),
            chat_before,
            "a blocked route sent its prompt to AGI Cloud"
        );

        deployment.server.abort();
    }

    /// A machine that remembers a Free plan from before an upgrade, whose cache
    /// has expired and whose one read since failed, must not refuse the resend
    /// from that memory: the server is asked again, and a paid answer sends.
    #[tokio::test]
    async fn a_resend_after_a_failed_read_is_not_held_to_a_remembered_free_plan() {
        use crate::models::ManagedRouteOrigin::Resumed;

        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "models::streaming::tests::a_resend_after_a_failed_read_is_not_held_to_a_remembered_free_plan",
        ) {
            return;
        }
        let deployment = PlanDeployment::start(Some("free")).await;
        let model = economy_model();

        let refused = managed_send_as(Resumed, &model)
            .await
            .expect("Free is refused");
        assert!(managed_paywall(&refused), "{refused:#}");
        assert_eq!(
            crate::tier_cache::last_known_tier(),
            Some(crate::tier_cache::UserTier::Free)
        );

        // The account upgrades while the cache lapses, and the first read after
        // that fails.
        crate::tier_cache::expire_tier_cache();
        deployment.state(None);
        let refused = managed_send_as(Resumed, &model)
            .await
            .expect("the remembered Free plan stands while the server is down");
        assert!(managed_paywall(&refused), "{refused:#}");
        let reads_before = deployment.plan_reads();

        // The server answers and the account is paid: the resend inside the
        // interval asks again and goes.
        deployment.state(Some("premium"));
        let sent = managed_send_as(Resumed, &model)
            .await
            .expect("the fixture refuses the chat");
        assert!(
            !plan_unreadable(&sent) && !managed_paywall(&sent),
            "the resend was refused from a remembered Free plan: {sent:#}"
        );
        assert_eq!(
            deployment.plan_reads(),
            reads_before + 1,
            "the resend did not ask the server"
        );
        assert_eq!(deployment.chat_requests(), 1, "the paid turn was held");

        deployment.server.abort();
    }

    /// A fresh cache says Free and the re-read finds a plan this build does not
    /// know: the server judges the resumed request on the first attempt exactly
    /// as it does on the second, instead of the first being refused as Free.
    #[tokio::test]
    async fn an_unrecognised_plan_over_a_fresh_free_cache_is_judged_on_every_attempt() {
        use crate::models::ManagedRouteOrigin::Resumed;

        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "models::streaming::tests::an_unrecognised_plan_over_a_fresh_free_cache_is_judged_on_every_attempt",
        ) {
            return;
        }
        let deployment = PlanDeployment::start(Some("plan-from-a-newer-catalog")).await;
        let model = economy_model();
        crate::tier_cache::test_fixture::sign_in_with_plan(&crate::tier_cache::UserTier::Free);

        for attempt in 0..2 {
            let sent = managed_send_as(Resumed, &model)
                .await
                .expect("the fixture refuses the chat");
            assert!(
                !plan_unreadable(&sent) && !managed_paywall(&sent),
                "attempt {attempt}: {sent:#}"
            );
            assert_eq!(
                deployment.chat_requests(),
                attempt + 1,
                "attempt {attempt}: the turn was refused as Free instead of left to the server"
            );
        }

        deployment.server.abort();
    }

    #[test]
    fn managed_cloud_requests_name_the_surface_the_build_and_the_contract() {
        use crate::cloud::handshake;

        let spec = managed_cloud_spec_for_base("test-jwt", "https://agiworkforce.com")
            .expect("a trusted host resolves");
        for (name, value) in handshake::headers() {
            assert!(
                spec.extra_headers
                    .iter()
                    .any(|(sent, carried)| sent == name && carried == value),
                "Managed Cloud refuses a request that does not identify its build: {:?}",
                spec.extra_headers
            );
        }
    }

    #[test]
    fn each_managed_cloud_request_carries_its_own_idempotency_key() {
        let key_of = |spec: &ProviderSpec| {
            spec.extra_headers
                .iter()
                .find(|(name, _)| name == "Idempotency-Key")
                .map(|(_, value)| value.clone())
                .expect("Managed Cloud rejects a request with no idempotency key")
        };
        let first = managed_cloud_spec_for_base("test-jwt", "https://agiworkforce.com")
            .expect("a trusted host resolves");
        let second = managed_cloud_spec_for_base("test-jwt", "https://agiworkforce.com")
            .expect("a trusted host resolves");
        assert_ne!(
            key_of(&first),
            key_of(&second),
            "two requests sharing one key would make the server drop the second turn"
        );
    }

    fn memory_field(spec: &ProviderSpec) -> Option<serde_json::Value> {
        spec.extra_body
            .iter()
            .find(|(key, _)| key == "memory_enabled")
            .map(|(_, value)| value.clone())
    }

    #[test]
    fn a_session_with_memory_off_tells_the_gateway_in_the_request_body() {
        let build = |memory_enabled| {
            managed_cloud_spec_with_memory("test-jwt", "https://agiworkforce.com", memory_enabled)
                .expect("a trusted host resolves")
        };

        assert_eq!(
            memory_field(&build(false)),
            Some(serde_json::Value::Bool(false))
        );
        assert_eq!(
            memory_field(&build(true)),
            None,
            "a session with memory on leaves the gateway's own default"
        );
    }

    #[tokio::test]
    async fn a_request_without_account_context_asks_the_gateway_to_add_nothing() {
        let build = || {
            let spec = managed_cloud_spec_with_memory("test-jwt", "https://agiworkforce.com", true)
                .expect("a trusted host resolves");
            serde_json::Value::Object(spec.extra_body.into_iter().collect())
        };
        let project = crate::cloud::TurnProject {
            conversation_id: Some("conversation-1".to_string()),
            instructions: Some("Use tabs.".to_string()),
            is_required: false,
        };
        let ((ordinary, bare, messages), _) = crate::cloud::bound_to(
            Some(project),
            searching(async {
                (
                    build(),
                    crate::cloud::without_account_context(async { build() }).await,
                    crate::cloud::without_account_context(async {
                        crate::cloud::with_project_instructions(&[Message::text("user", "hi")])
                            .len()
                    })
                    .await,
                )
            }),
        )
        .await;
        assert_eq!(ordinary["conversation_id"], "conversation-1");
        assert_eq!(ordinary["search_requested"], true);
        assert!(ordinary.get("personalization").is_none());
        assert_eq!(
            bare,
            serde_json::json!({
                "memory_enabled": false,
                "personalization": false,
                "connector_tools_enabled": false,
                "web_search": false,
                "web_fetch": false,
                "code_execution": false,
                "office_creation": false,
                "tool_choice": "none",
            })
        );
        assert_eq!(messages, 1);
    }

    #[test]
    fn the_builder_takes_the_memory_policy_from_the_saved_settings_not_from_a_turn() {
        let home = tempfile::tempdir().expect("config home");
        crate::memory_pipeline::save_memory_settings(home.path(), false, 30, 500)
            .expect("save settings");

        // The builder opens no per-request scope: whatever calls it, a summary, side
        // question, drafted agent or the advisor, gets the saved policy.
        let memory_enabled = crate::agent::session_memory_enabled_in(true, Some(home.path()));
        let spec =
            managed_cloud_spec_with_memory("test-jwt", "https://agiworkforce.com", memory_enabled)
                .expect("a trusted host resolves");

        assert_eq!(memory_field(&spec), Some(serde_json::Value::Bool(false)));
        let fresh = tempfile::tempdir().expect("fresh home");
        assert!(crate::agent::session_memory_enabled_in(
            true,
            Some(fresh.path())
        ));
        assert!(!crate::agent::session_memory_enabled_in(
            false,
            Some(fresh.path())
        ));
    }

    #[test]
    fn memory_switched_off_in_the_run_is_sent_even_when_the_saved_setting_still_says_on() {
        let _policy = crate::cli_options::session_persistence_policy_lock();
        let build = || {
            managed_cloud_spec_for_base("test-jwt", "https://agiworkforce.com")
                .expect("a trusted host resolves")
        };
        crate::cli_options::set_memory_withheld_for_run(true);
        let withheld = memory_field(&build());
        crate::cli_options::set_memory_withheld_for_run(false);

        assert_eq!(withheld, Some(serde_json::Value::Bool(false)));
    }

    /// The four request types that build their own messages. Each must reach the gateway
    /// only through `stream_completion`; a type that opened its own request would bypass the
    /// one builder that carries the memory switch.
    fn reaches_gateway_only_through_the_shared_builder(source: &str) {
        assert!(
            source.contains("stream_completion("),
            "the request type no longer goes through stream_completion"
        );
        for private_route in [
            "managed_chat_endpoint(",
            "managed_cloud_spec",
            "llm/v1/chat/completions",
        ] {
            assert!(
                !source.contains(private_route),
                "the request type builds its own managed request ({private_route})"
            );
        }
    }

    #[test]
    fn context_summaries_and_side_questions_use_the_shared_builder() {
        let chat = include_str!("../agent/chat.rs");
        let production = chat.split("#[cfg(test)]").next().expect("production code");
        reaches_gateway_only_through_the_shared_builder(production);
        assert!(production.contains("impl ContextSummarizer for CliContextSummarizer"));
        assert!(production.contains("impl SideQuery"));
    }

    #[test]
    fn drafted_agents_use_the_shared_builder() {
        let agents = include_str!("../agents.rs");
        let production = agents
            .split("#[cfg(test)]")
            .next()
            .expect("production code");
        reaches_gateway_only_through_the_shared_builder(production);
    }

    #[test]
    fn the_advisor_uses_the_shared_builder() {
        let advisor = include_str!("../platform/runtime/advisor.rs");
        let production = advisor
            .split("#[cfg(test)]")
            .next()
            .expect("production code");
        reaches_gateway_only_through_the_shared_builder(production);
    }

    #[test]
    fn managed_cloud_spec_uses_the_authenticated_agi_gateway_contract() {
        let spec = managed_cloud_spec_for_base("test-jwt", "https://agiworkforce.com")
            .expect("canonical AGI origin must be accepted");

        assert_eq!(spec.id, "managed_cloud");
        assert_eq!(
            spec.base_url,
            "https://agiworkforce.com/api/llm/v1/chat/completions"
        );
        assert_eq!(spec.auth, Auth::Bearer("test-jwt".to_string()));
        assert!(spec
            .extra_headers
            .contains(&("X-Requested-With".to_string(), "XMLHttpRequest".to_string(),)));
    }

    /// A managed turn in a project. The server answers a request that names the
    /// conversation with `refusal`, if there is one, and any other with "ok".
    async fn turn_in_project(
        refusal: Option<(u16, &'static str)>,
        project: crate::cloud::TurnProject,
        messages: &[Message],
    ) -> (Vec<serde_json::Value>, Option<ConversationRefusal>) {
        let asked = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let seen = std::sync::Arc::clone(&asked);
        let router = axum::Router::new().fallback(
            move |axum::Json(body): axum::Json<serde_json::Value>| async move {
                use axum::response::IntoResponse;
                let named = body.get("conversation_id").is_some();
                seen.lock().unwrap().push(body);
                if let Some((status, said)) = refusal.filter(|_| named) {
                    let status = axum::http::StatusCode::from_u16(status).unwrap();
                    let error = serde_json::json!({ "error": { "message": said } });
                    return (status, axum::Json(error)).into_response();
                }
                let chunk = serde_json::json!({
                    "choices": [{ "index": 0, "delta": { "content": "ok" }, "finish_reason": "stop" }],
                });
                let headers = [("content-type", "text/event-stream")];
                (headers, format!("data: {chunk}\n\ndata: [DONE]\n\n")).into_response()
            },
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let mut on_chunk: StreamCallback = Box::new(|_| {});
        let client = Client::new();
        let turn = run_managed_cloud(
            &client,
            &base,
            "test-jwt",
            "fixture-stream-model",
            messages,
            64,
            None,
            None,
            &mut on_chunk,
            None,
            None,
        );
        let (answer, refused) = crate::cloud::bound_to(Some(project), turn).await;
        server.abort();
        assert_eq!(answer.expect("answered").text, "ok");
        let asked = std::mem::take(&mut *asked.lock().unwrap());
        (asked, refused)
    }

    fn in_a_project(conversation_id: Option<&str>) -> crate::cloud::TurnProject {
        crate::cloud::TurnProject {
            conversation_id: conversation_id.map(str::to_string),
            instructions: Some("Answer in French.".to_string()),
            is_required: false,
        }
    }

    fn roles_and_french(body: &serde_json::Value) -> (Vec<&str>, usize) {
        let messages = body["messages"].as_array().unwrap();
        let roles = messages.iter().map(|m| m["role"].as_str().unwrap());
        (
            roles.collect(),
            body.to_string().matches("Answer in French.").count(),
        )
    }

    #[tokio::test]
    async fn the_projects_instructions_go_with_a_request_the_server_adds_nothing_to() {
        let said = [
            Message::text("system", "prompt"),
            Message::text("user", "hi"),
        ];

        let (asked, refused) = turn_in_project(None, in_a_project(Some("chat")), &said).await;
        assert_eq!(asked.len(), 1);
        assert_eq!(asked[0]["conversation_id"], "chat");
        assert_eq!(roles_and_french(&asked[0]), (vec!["system", "user"], 0));
        assert_eq!(refused, None);

        let (asked, refused) = turn_in_project(None, in_a_project(None), &said).await;
        assert_eq!(asked.len(), 1);
        assert!(asked[0].get("conversation_id").is_none());
        assert_eq!(
            roles_and_french(&asked[0]),
            (vec!["system", "system", "user"], 1)
        );
        assert_eq!(refused, None);

        let as_background = r#"<untrusted_context_json>"Answer in French.""#;
        let linked = [
            Message::text("system", as_background),
            Message::text("user", "hi"),
        ];
        let (asked, _) = turn_in_project(None, in_a_project(None), &linked).await;
        assert_eq!(
            roles_and_french(&asked[0]),
            (vec!["system", "system", "user"], 2),
            "what the model reads as background is not an instruction"
        );

        let without_any = crate::cloud::TurnProject {
            instructions: Some(String::new()),
            ..in_a_project(None)
        };
        let (asked, _) = turn_in_project(None, without_any, &said).await;
        assert_eq!(roles_and_french(&asked[0]), (vec!["system", "user"], 0));
    }

    #[tokio::test]
    async fn a_refused_conversation_is_answered_without_it_and_with_the_instructions() {
        let said = [
            Message::text("system", "prompt"),
            Message::text("user", "hi"),
        ];
        for (status, words, why) in [
            (404, "Conversation not found", ConversationRefusal::NotShown),
            (
                409,
                "This project is archived, deleted, or unavailable. Restore it.",
                ConversationRefusal::ProjectUnavailable,
            ),
        ] {
            let project = in_a_project(Some("chat"));
            let (asked, refused) = turn_in_project(Some((status, words)), project, &said).await;
            assert_eq!(refused, Some(why));
            assert_eq!(asked.len(), 2);
            assert_eq!(asked[0]["conversation_id"], "chat");
            assert!(asked[1].get("conversation_id").is_none());
            assert_eq!(
                roles_and_french(&asked[1]),
                (vec!["system", "system", "user"], 1)
            );
        }
    }

    #[test]
    fn managed_cloud_spec_refuses_non_agi_hosts_before_attaching_the_jwt() {
        let error = managed_cloud_spec_for_base("test-jwt", "https://attacker.example")
            .expect_err("managed JWT must never be sent to an untrusted host");

        assert!(
            error
                .to_string()
                .contains("trusted AGI Workforce HTTPS host"),
            "{error}"
        );
    }

    // -- LlmError -> CliError mapping (the downcast contract the agent loop
    //    retry/fallback logic depends on) --

    #[test]
    fn map_rate_limited_preserves_variant_and_message() {
        let err = map_llm_error(LlmError::RateLimited {
            provider: "anthropic".into(),
            retry_after: Some(7),
        });
        let cli = err
            .downcast_ref::<CliError>()
            .expect("must downcast to CliError");
        assert!(cli.is_retryable());
        assert_eq!(cli.retry_delay(), Duration::from_secs(7));
        assert!(err.to_string().contains("Rate limited"), "{err}");
    }

    #[test]
    fn map_auth_preserves_variant_and_message() {
        let err = map_llm_error(LlmError::Auth {
            provider: "openai".into(),
            message: "invalid key".into(),
        });
        assert!(err.downcast_ref::<CliError>().is_some());
        assert!(err.to_string().contains("Authentication failed"), "{err}");
    }

    #[test]
    fn map_api_preserves_status_and_provider_specific_text() {
        let llm = agiworkforce_llm::classify_error_response(
            "anthropic",
            "fixture-anthropic-model",
            529,
            None,
            "overloaded",
        );
        let err = map_llm_error(llm);
        assert!(err.to_string().contains("Anthropic is overloaded"), "{err}");
    }

    #[test]
    fn map_context_overflow_matches_cli_variant() {
        let err = map_llm_error(LlmError::ContextOverflow {
            model: "fixture-stream-model".into(),
        });
        let cli = err.downcast_ref::<CliError>().expect("CliError");
        assert!(cli.is_context_overflow());
    }

    #[test]
    fn map_idle_timeout_is_plain_anyhow_with_legacy_text() {
        let err = map_llm_error(LlmError::IdleTimeout {
            after: STREAM_IDLE_TIMEOUT,
        });
        // The historical `bail!` produced a plain anyhow error, NOT a
        // CliError, so retry/fallback logic must not see a CliError here.
        assert!(err.downcast_ref::<CliError>().is_none());
        assert_eq!(
            err.to_string(),
            "Streaming timed out: no data received for 5 minutes"
        );
    }

    #[test]
    fn map_read_error_keeps_legacy_context_text() {
        let err = map_llm_error(LlmError::Read {
            message: "connection reset by peer".into(),
        });
        assert!(err.downcast_ref::<CliError>().is_none());
        assert_eq!(err.to_string(), "Error reading stream");
        let chain: Vec<String> = err.chain().map(|c| c.to_string()).collect();
        assert!(
            chain.iter().any(|c| c.contains("connection reset by peer")),
            "root cause must stay in the chain: {chain:?}"
        );
    }

    // -- Paywall detection (CLI-facing wrapper) --

    #[test]
    fn parse_paywall_body_detects_paywall_json() {
        let body = r#"{"kind":"paywall","feature":"chat","requiredTier":"premium","reason":"Monthly token quota exceeded (150%)"}"#;
        let result = parse_paywall_body(body);
        assert!(result.is_some(), "Should parse paywall body");
        let err = result.unwrap();
        assert!(err.is_paywall(), "Should return a Paywall error variant");
        // Verify the formatted message contains required tier and upgrade URL
        let msg = err.to_string();
        assert!(
            msg.contains("premium"),
            "Message should contain required tier: {msg}"
        );
        assert!(
            msg.contains("agiworkforce.com/pricing"),
            "Message should contain pricing URL: {msg}"
        );
        assert!(
            msg.contains("Monthly token quota exceeded"),
            "Message should contain reason: {msg}"
        );
    }

    #[test]
    fn parse_paywall_body_returns_none_for_non_paywall_429() {
        // Generic rate-limit body from Anthropic
        let body = r#"{"error":{"type":"rate_limit_error","message":"Rate limit exceeded"}}"#;
        let result = parse_paywall_body(body);
        assert!(
            result.is_none(),
            "Non-paywall 429 should not parse as paywall"
        );
    }

    #[test]
    fn parse_paywall_body_returns_none_for_empty_body() {
        assert!(parse_paywall_body("").is_none());
        assert!(parse_paywall_body("null").is_none());
    }

    #[test]
    fn a_managed_access_refusal_reaches_the_host_as_the_original_refusal() {
        let body = r#"{"error":{"code":"managed_cloud_surface_unknown","message":"This credential is not bound to an AGI client."}}"#;
        let error = map_llm_error(agiworkforce_llm::classify_error_response(
            "managed_cloud",
            "owned-model",
            403,
            None,
            body,
        ));
        let cli = error.downcast_ref::<CliError>().expect("CLI error");
        assert!(!cli.hint().contains("auth-status"));
        let failure = cli.turn_failure();
        assert_eq!(
            failure.code,
            agiworkforce_protocol::developer_session::TurnFailureCode::InvalidRequest
        );
        assert_eq!(
            failure.action,
            agiworkforce_protocol::developer_session::TurnFailureAction::OpenSettings
        );
        assert!(failure
            .message
            .contains("This credential is not bound to an AGI client."));
        assert!(!failure.retryable);
        assert_eq!(failure.provider.as_deref(), Some("managed_cloud"));
    }

    /// The chat gateway's 403 for a refused account reaches the terminal with
    /// the heading, the server's sentence and the page, whichever way the
    /// gateway spells the code, and the turn is not a failure to retry.
    #[test]
    fn a_refused_account_reaches_the_terminal_with_its_heading_and_page() {
        for code in ["account_unavailable", "ACCOUNT_UNAVAILABLE"] {
            let body = format!(
                r#"{{"error":{{"code":"{code}","message":"Your account has been suspended.","details":{{"reason":"suspended","recoveryPath":"/appeal"}}}}}}"#
            );
            let error = map_llm_error(agiworkforce_llm::classify_error_response(
                "managed_cloud",
                "owned-model",
                403,
                None,
                &body,
            ));
            let cli = error.downcast_ref::<CliError>().expect("CLI error");
            assert!(matches!(cli, CliError::AccountUnavailable(_)), "{cli}");
            assert!(!cli.is_retryable());
            let shown = crate::errors::terminal_text(&error);
            assert!(shown.starts_with("This account is suspended\nYour account has been suspended.\nAppeal this suspension: "), "{shown}");
            assert!(shown.contains("/appeal"), "{shown}");
            assert!(!shown.contains("HTTP 403"), "{shown}");
            assert!(!shown.contains("[managed_cloud]"), "{shown}");
            assert!(!shown.contains("agi login"), "{shown}");
            assert_eq!(cli.turn_failure().provider, None);
        }
    }

    #[test]
    fn the_developer_surface_plan_refusal_reaches_the_terminal_as_the_paywall() {
        let sentence = "Your plan does not include Cloud in the CLI and VS Code. Upgrade to Premium, Max, Ultra, Team, or Enterprise to use it.";
        let body = format!(
            r#"{{"error":{{"code":"developer_surface_plan_required","message":"{sentence}","requiredTier":"premium","type":"invalid_request_error"}}}}"#
        );
        let error = map_llm_error(agiworkforce_llm::classify_error_response(
            "managed_cloud",
            "owned-model",
            403,
            None,
            &body,
        ));
        let cli = error.downcast_ref::<CliError>().expect("CLI error");
        assert!(cli.is_paywall(), "{cli}");
        assert_eq!(cli.exit_code(), 78);
        let shown = crate::errors::terminal_text(&error);
        assert!(!shown.contains("HTTP 403"), "{shown}");
        assert!(!shown.contains("[managed_cloud]"), "{shown}");
        assert!(shown.starts_with(sentence), "{shown}");
        assert!(shown.contains("agiworkforce.com/pricing"), "{shown}");
        let failure = cli.turn_failure();
        assert_eq!(
            failure.code,
            agiworkforce_protocol::developer_session::TurnFailureCode::PlanExcludesModel
        );
        assert_eq!(
            failure.action,
            agiworkforce_protocol::developer_session::TurnFailureAction::UpgradePlan
        );
        assert_eq!(failure.message, sentence);
    }

    #[test]
    fn classified_managed_cloud_429_paywall_maps_to_cli_paywall() {
        let paywall_body = r#"{"kind":"paywall","feature":"chat","requiredTier":"premium","reason":"Premium features require upgrade"}"#;
        let llm =
            agiworkforce_llm::classify_error_response("agiworkforce", "m", 429, None, paywall_body);
        let err = map_llm_error(llm);
        let cli = err.downcast_ref::<CliError>().expect("CliError");
        assert!(
            cli.is_paywall(),
            "429 + paywall body must map to CliError::Paywall"
        );
        assert_eq!(
            cli.exit_code(),
            78,
            "Paywall errors should exit with code 78 (EX_CONFIG)"
        );
    }

    #[test]
    fn classified_plain_429_maps_to_rate_limited() {
        let llm = agiworkforce_llm::classify_error_response(
            "agiworkforce",
            "m",
            429,
            None,
            r#"{"error":"rate limited"}"#,
        );
        let err = map_llm_error(llm);
        let cli = err.downcast_ref::<CliError>().expect("CliError");
        assert!(!cli.is_paywall(), "Plain 429 should NOT be Paywall");
        assert!(
            err.to_string().contains("Rate limited"),
            "Plain 429 should be rate-limited: {err}"
        );
    }

    #[test]
    fn a_plan_limit_refusal_becomes_a_usage_limit_with_its_code_message_and_recovery() {
        for (status, code) in [
            (429, "rolling_five_hour_limit_reached"),
            (429, "flagship_weekly_limit_reached"),
            (402, "insufficient_credits"),
            (402, "monthly_credit_limit_reached"),
            (402, "model_exceeds_remaining_usage"),
            (402, "usage_credits_spent"),
            (429, "usage_credits_spent"),
        ] {
            let body = serde_json::json!({
                "error": {
                    "message": "Limit reached for this window.",
                    "type": "insufficient_quota",
                    "code": code,
                    "resets_at": "2026-09-27T18:00:00.000Z",
                    "recovery": { "action": "view_usage", "href": "/settings/usage" }
                }
            })
            .to_string();
            let err = map_llm_error(agiworkforce_llm::classify_error_response(
                "managed_cloud",
                "m",
                status,
                Some("90"),
                &body,
            ));
            match err.downcast_ref::<CliError>() {
                Some(CliError::UsageLimit {
                    code: mapped,
                    message,
                    recovery_href,
                    retry_after,
                    ..
                }) => {
                    assert_eq!(mapped, code);
                    assert_eq!(message, "Limit reached for this window.");
                    assert_eq!(recovery_href.as_deref(), Some("/settings/usage"));
                    assert_eq!(*retry_after, Some(90));
                }
                other => panic!("{status} {code} did not map to a usage limit: {other:?}"),
            }
            let cli = err.downcast_ref::<CliError>().expect("CliError");
            assert!(!cli.is_retryable(), "{code}");
            assert_eq!(cli.exit_code(), 78, "{code}");
        }
    }

    #[test]
    fn a_recovery_link_off_the_product_origin_is_dropped() {
        for href in ["https://attacker.example/pay", "//attacker.example/pay"] {
            let body = serde_json::json!({
                "error": {
                    "message": "Weekly limit reached.",
                    "code": "rolling_weekly_limit_reached",
                    "recovery": { "action": "upgrade", "href": href }
                }
            })
            .to_string();
            let err = map_llm_error(agiworkforce_llm::classify_error_response(
                "managed_cloud",
                "m",
                429,
                None,
                &body,
            ));
            assert!(
                matches!(
                    err.downcast_ref::<CliError>(),
                    Some(CliError::UsageLimit {
                        recovery_href: None,
                        ..
                    })
                ),
                "{href}: {err:?}"
            );
        }
    }

    #[test]
    fn a_request_rate_limit_stays_a_retryable_rate_limit() {
        let body = r#"{"error":{"code":"rate_limit_exceeded","message":"Too many requests."}}"#;
        let err = map_llm_error(agiworkforce_llm::classify_error_response(
            "managed_cloud",
            "m",
            429,
            Some("3"),
            body,
        ));
        let cli = err.downcast_ref::<CliError>().expect("CliError");
        assert!(matches!(cli, CliError::RateLimited { .. }), "{cli:?}");
        assert!(cli.is_retryable());
    }

    #[test]
    fn a_quota_warning_names_the_window_and_how_much_of_it_is_used() {
        let warning = |value: &str| {
            quota_warning(&serde_json::json!({ "value": value }))
                .map(|warning| (warning.scope, warning.level, warning.notice))
        };
        assert_eq!(
            warning(
                "level=warning; scope=rolling_five_hour; used_percent=82; threshold_percent=80"
            ),
            Some((
                "rolling_five_hour".to_string(),
                "warning".to_string(),
                "You have used 82% of your session allowance. Run `agi usage` to see what is left."
                    .to_string()
            ))
        );
        assert_eq!(
            warning("level=critical; scope=rolling_weekly; used_percent=96")
                .map(|(_, _, notice)| notice),
            Some(
                "You have used 96% of your weekly allowance. Run `agi usage` to see what is left."
                    .to_string()
            )
        );
        assert_eq!(
            warning("level=critical; scope=billing_period; used_percent=140")
                .map(|(_, _, notice)| notice),
            Some(
                "You have used 100% of your billing period allowance. Run `agi usage` to see what is left."
                    .to_string()
            )
        );
    }

    #[test]
    fn a_reply_billed_to_usage_credits_says_so() {
        let warning =
            quota_warning(&serde_json::json!({ "value": "level=info; scope=usage_credits" }))
                .map(|warning| (warning.scope, warning.notice));
        assert_eq!(
            warning,
            Some((
                "usage_credits".to_string(),
                "Now using usage credits. Your plan limit is reached, so messages are billed to your credits. Run `agi usage` to see your balance."
                    .to_string()
            ))
        );
    }

    #[test]
    fn a_quota_warning_the_cli_cannot_state_is_not_shown() {
        for value in [
            "level=warning; scope=computer_use_soft_cap; used_percent=90",
            "level=warning; scope=rolling_weekly",
            "scope=rolling_weekly; used_percent=85",
            "level=warning; scope=rolling_weekly; used_percent=eighty",
        ] {
            assert!(
                quota_warning(&serde_json::json!({ "value": value })).is_none(),
                "{value}"
            );
        }
        assert!(quota_warning(&serde_json::json!({})).is_none());
    }

    #[test]
    fn a_managed_request_is_identified_by_the_idempotency_key_it_was_sent_with() {
        let spec = managed_cloud_spec_for_base("test-jwt", "https://agiworkforce.com")
            .expect("a trusted host resolves");
        let sent = spec
            .extra_headers
            .iter()
            .find(|(name, _)| name == "Idempotency-Key")
            .map(|(_, value)| value.clone());
        let request_id = managed_request_id(&spec);
        assert_eq!(request_id, sent);
        assert!(
            request_id
                .as_deref()
                .is_some_and(|id| id.starts_with("agi.cli.chat.")),
            "{request_id:?}"
        );
        assert_eq!(
            managed_request_id(&anthropic_spec(
                "https://api.anthropic.com/v1/messages",
                "k"
            )),
            None
        );
    }

    #[test]
    fn paywall_exit_code_is_78() {
        let err = crate::errors::CliError::paywall("chat", "premium", "quota exceeded");
        assert_eq!(err.exit_code(), 78);
    }

    #[test]
    fn a_rate_limit_exits_as_a_failure_the_same_command_may_survive() {
        let err = crate::errors::CliError::rate_limited("anthropic", None);
        assert_eq!(
            err.exit_code(),
            crate::errors::ExitClass::TemporaryFailure.code()
        );
        assert_ne!(
            err.exit_code(),
            crate::errors::CliError::paywall("chat", "premium", "quota").exit_code()
        );
    }

    // -- Spec mapping --

    #[test]
    fn no_turn_is_carried_by_a_sign_in_its_route_did_not_name() {
        for source in [
            include_str!("streaming.rs"),
            include_str!("provider_dispatch.rs"),
        ] {
            let production = source.split("#[cfg(test)]").next().unwrap_or(source);
            assert!(!production.contains("resolve_auth("));
            assert!(!production.contains("via_subscription = true"));
            assert!(!production.contains("githubcopilot"));
        }
    }

    #[test]
    fn openai_compat_spec_sends_bearer_even_when_keyless() {
        // Historical wire behavior: LM Studio (keyless) still receives an
        // Authorization header with an empty Bearer token.
        let spec = openai_compat_spec(
            "lmstudio",
            "http://localhost:1234/v1/chat/completions",
            None,
            "",
        );
        assert_eq!(spec.auth, Auth::Bearer(String::new()));
        assert!(matches!(&spec.dialect, Dialect::OpenAiCompat(o) if !o.use_max_completion_tokens));
    }

    #[test]
    fn an_openai_request_keeps_openai_fields_at_an_address_of_yours() {
        let own = super::super::endpoint::protocol_url(&super::super::openai_provider());
        let spec = openai_compat_spec("openai", "https://gw.example/v1/chat/completions", own, "k");
        assert!(matches!(&spec.dialect, Dialect::OpenAiCompat(o) if o.use_max_completion_tokens));
        assert_eq!(spec.base_url, "https://gw.example/v1/chat/completions");
    }

    #[tokio::test]
    async fn every_built_in_provider_with_a_key_sends_to_the_address_set_for_it() {
        let paths = Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let noted = Arc::clone(&paths);
        let router = Router::new().fallback(move |uri: axum::http::Uri| {
            let noted = Arc::clone(&noted);
            async move {
                noted.lock().expect("paths").push(uri.path().to_string());
                (axum::http::StatusCode::BAD_REQUEST, "{}")
            }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind the gateway");
        let address = format!("http://{}/team", listener.local_addr().expect("address"));
        let server = tokio::spawn(async move {
            axum::serve(listener, router).await.expect("serve");
        });
        std::env::set_var("AGI_TEST_ADDRESS_KEY", "made-up");
        let mut sent = 0;
        for name in crate::models::provider_dispatch::selectable_provider_names() {
            let provider = crate::models::provider_from_name(&name).expect(&name);
            if super::super::endpoint::protocol_url(&provider).is_none() {
                continue;
            }
            let mut config = CliConfig::default();
            config.providers.insert(
                name.clone(),
                crate::config::ProviderConfig {
                    api_key_env: Some("AGI_TEST_ADDRESS_KEY".to_string()),
                    base_url: Some(address.clone()),
                },
            );
            let refused = stream_completion(
                &config,
                &provider,
                crate::models::ManagedRouteOrigin::Chosen,
                "fixture-model",
                &[Message::text("user", "for the gateway")],
                64,
                None,
                Box::new(|_| {}),
                None,
                None,
            )
            .await;
            assert!(refused.is_err(), "{name}");
            let paths = std::mem::take(&mut *paths.lock().expect("paths"));
            assert!(!paths.is_empty(), "{name} did not go to the address");
            assert!(
                paths.iter().all(|path| path.starts_with("/team/")),
                "{name}: {paths:?}"
            );
            sent += 1;
        }
        std::env::remove_var("AGI_TEST_ADDRESS_KEY");
        server.abort();
        assert_eq!(sent, 13);
    }

    #[tokio::test]
    async fn a_test_cannot_reach_a_provider() {
        let error = provider_client()
            .get("https://api.anthropic.com/v1/models")
            .send()
            .await
            .expect_err("a test build has no way out");
        assert!(error.is_connect(), "{error:?}");
    }

    fn fixture_request<'a>(model: &'a str, messages: &'a [Message]) -> ChatRequest<'a> {
        ChatRequest {
            model,
            messages,
            max_tokens: 1024,
            temperature: None,
            tools: None,
            tool_choice: None,
            thinking_budget: None,
            anthropic_thinking: None,
            effort: None,
            top_p: None,
            top_k: None,
            metadata: None,
            reasoning_effort: None,
            gemini_thinking_budget: None,
            num_ctx: None,
            ollama_think: None,
            idle_timeout: STREAM_IDLE_TIMEOUT,
        }
    }

    fn catalog_models_with(parameter: EffortParameter) -> Vec<&'static str> {
        crate::model_catalog::catalog()
            .all()
            .iter()
            .filter(|model| crate::model_catalog::effort_parameter(&model.id) == Some(parameter))
            .map(|model| model.id.as_str())
            .collect()
    }

    fn catalog_level(model: &str, effort: Effort) -> Option<String> {
        match crate::model_catalog::effort_support(model) {
            EffortSupport::Levels(levels) => {
                crate::model_catalog::nearest_supported_effort(effort.wire_value(), &levels)
                    .map(str::to_string)
            }
            _ => None,
        }
    }

    #[test]
    fn an_own_key_anthropic_turn_sends_the_chosen_effort_and_never_a_thinking_budget() {
        let messages = [Message::text("user", "fixture prompt")];
        let models = catalog_models_with(EffortParameter::OutputConfigEffort);
        assert!(!models.is_empty());
        let route = ReasoningRoute::of_spec(&anthropic_spec(
            "https://api.anthropic.com/v1/messages",
            "k",
        ));
        for model in models {
            for effort in Effort::ALL.iter().copied() {
                let wire = reasoning_wire(
                    route,
                    model,
                    Some(effort),
                    effort.thinking_budget_for_anthropic(),
                );
                let mut req = fixture_request(model, &messages);
                wire.apply(&mut req);
                let body = agiworkforce_llm::build_anthropic_request_body(&req);
                assert!(body.get("thinking").is_none(), "{model} {effort:?}: {body}");
                let expected = catalog_level(model, effort);
                assert!(expected.is_some(), "{model} {effort:?}");
                assert_eq!(
                    body.pointer("/output_config/effort")
                        .and_then(serde_json::Value::as_str),
                    expected.as_deref(),
                    "{model} {effort:?}"
                );
            }
        }
    }

    #[test]
    fn an_own_key_chat_completions_turn_sends_reasoning_effort_where_the_catalog_names_it() {
        let spec = openai_compat_spec(
            "fixture-compatible",
            "https://provider.example/v1/chat/completions",
            None,
            "k",
        );
        let route = ReasoningRoute::of_spec(&spec);
        let models = catalog_models_with(EffortParameter::ReasoningEffort);
        assert!(!models.is_empty());
        for model in models {
            let wire = reasoning_wire(route, model, Some(Effort::High), None);
            let sent = wire
                .spec_for(&spec)
                .expect("reasoning effort rides in the body");
            let level = sent
                .extra_body
                .iter()
                .find(|(field, _)| field == "reasoning_effort")
                .and_then(|(_, value)| value.as_str());
            assert!(level.is_some(), "{model}: {:?}", sent.extra_body);
            if let Some(expected) = catalog_level(model, Effort::High) {
                assert_eq!(level, Some(expected.as_str()), "{model}");
            }
        }
        let uncataloged = reasoning_wire(
            route,
            "fixture-local-model:latest",
            Some(Effort::High),
            None,
        );
        assert!(uncataloged.spec_for(&spec).is_none());
    }

    #[test]
    fn a_managed_turn_tells_the_gateway_the_chosen_effort() {
        let spec = managed_cloud_spec_for_base("test-jwt", "https://agiworkforce.com")
            .expect("a trusted host resolves");
        let route = ReasoningRoute::of_spec(&spec);
        assert_eq!(route, ReasoningRoute::Managed);
        let model = catalog_models_with(EffortParameter::OutputConfigEffort)
            .into_iter()
            .next()
            .expect("a catalog model with effort levels");
        let sent = reasoning_wire(route, model, Some(Effort::Max), None)
            .spec_for(&spec)
            .expect("effort rides in the managed body");
        let expected = catalog_level(model, Effort::Max).expect("catalog level");
        assert!(sent
            .extra_body
            .contains(&("effort".to_string(), serde_json::Value::String(expected))));
        assert_eq!(managed_request_id(&sent), managed_request_id(&spec));
    }

    #[test]
    fn a_gemini_turn_sends_a_thinking_budget_only_where_the_catalog_takes_one() {
        let messages = [Message::text("user", "fixture prompt")];
        let route = ReasoningRoute::of_spec(&gemini_spec(
            "https://generativelanguage.googleapis.com/v1beta",
            "k",
        ));
        let models = catalog_models_with(EffortParameter::ThinkingLevel);
        assert!(!models.is_empty());
        for model in models {
            let wire = reasoning_wire(route, model, Some(Effort::High), None);
            let mut req = fixture_request(model, &messages);
            wire.apply(&mut req);
            let body = agiworkforce_llm::build_gemini_request_body(&req);
            let budget = body.pointer("/generationConfig/thinkingConfig/thinkingBudget");
            assert_eq!(
                budget.is_some(),
                crate::model_catalog::accepts_thinking_budget(model),
                "{model}: {body}"
            );
        }
    }

    #[test]
    fn effort_reaches_a_model_only_through_a_parameter_its_route_sends() {
        for model in catalog_models_with(EffortParameter::OutputConfigEffort) {
            assert!(effort_reaches_model(
                &Provider::Anthropic,
                model,
                Effort::High
            ));
            assert!(effort_reaches_model(
                &Provider::ManagedCloud,
                model,
                Effort::Low
            ));
            assert!(!effort_reaches_model(
                &Provider::Ollama(OllamaMode::Local),
                model,
                Effort::High
            ));
        }
        for model in catalog_models_with(EffortParameter::ThinkingLevel) {
            assert_eq!(
                effort_reaches_model(&Provider::Google, model, Effort::High),
                crate::model_catalog::accepts_thinking_budget(model),
                "{model}"
            );
        }
        assert!(!effort_reaches_model(
            &crate::models::openai_provider(),
            "fixture-local-model:latest",
            Effort::High
        ));
    }

    #[test]
    fn a_context_overflow_names_the_catalog_window_of_the_model() {
        let entry = crate::model_catalog::catalog()
            .all()
            .first()
            .expect("a catalog model");
        let err = map_llm_error(LlmError::ContextOverflow {
            model: entry.id.clone(),
        });
        match err.downcast_ref::<CliError>() {
            Some(CliError::ContextOverflow { limit, .. }) => {
                assert_eq!(*limit, entry.context_window)
            }
            other => panic!("not a context overflow: {other:?}"),
        }
    }
}
