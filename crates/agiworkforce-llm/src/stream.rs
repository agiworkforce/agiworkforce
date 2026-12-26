//! The five dialect stream drivers.
//!
//! Each dialect has two layers:
//!
//! 1. an HTTP layer (`stream_chat` dispatching per [`Dialect`]) that builds
//!    the request from a [`ProviderSpec`] + [`ChatRequest`], sends it, and
//!    classifies non-success responses into [`LlmError`]s; and
//! 2. a pure byte-stream runner (`run_*_stream`) that decodes SSE/NDJSON
//!    framing, emits a [`StreamEvent`] at every observation point, and folds
//!    the authoritative [`ChatOutcome`].
//!
//! The runners are public so conformance fixtures and the desktop's own HTTP
//! stack can replay raw byte chunks without a socket.

use std::collections::HashSet;
use std::time::Duration;

use bytes::Bytes;
use futures_util::{Stream, TryStreamExt};
use serde_json::Value;

use crate::assembler::{ToolCallAssembler, normalize_tool_arguments_value};
use crate::decode::Utf8StreamDecoder;
use crate::error::{
    CONTEXT_OVERFLOW_CODE, LlmError, StreamFailureDetail, classify_error_response,
    in_stream_failure, is_context_overflow, provider_name_from_url,
};
use crate::events::{ChatOutcome, StreamEvent, Usage};
use crate::serialize::{
    add_message_cache_breakpoint, anthropic_tools_json, anthropic_unsupported_document,
    compact_ollama_message_values, convert_message_to_anthropic, convert_message_to_openai,
    convert_message_to_openai_responses, convert_messages_to_gemini,
    gemini_function_declarations_json, ollama_chat_request_body, ollama_nativize_message_values,
    openai_function_tools_json, openai_responses_function_tools_json, set_openai_max_tokens,
};
use crate::spec::{Auth, Dialect, OpenAiOpts, ProviderSpec};
use crate::stop::GenerationStop;
use crate::watchdog::IdleWatchdog;
use crate::wire::{Message, ToolCall, ToolDefinition};

/// Tool-choice constraint forwarded to dialects that support one. Only sent
/// when `tools` is non-empty (mirrors provider requirements).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ToolChoice {
    /// Model decides (provider default when tools are present).
    Auto,
    /// Model MUST call some tool (Anthropic `any`, OpenAI `required`).
    Required,
    /// Model must not call tools.
    None,
    /// Model must call the named tool.
    Specific(String),
}

/// Anthropic extended-thinking mode. Richer than the legacy `thinking_budget`
/// (which cannot express `adaptive`/`disabled`); supersedes it when set.
///
/// Wire constraints this crate enforces for `Enabled`/`Adaptive` (Anthropic
/// 400s otherwise): `temperature` is omitted (must be unset/1 with thinking),
/// and for `Enabled` `max_tokens` is floored to `budget_tokens + 1024` so the
/// response has headroom beyond the thinking budget.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnthropicThinking {
    Enabled {
        budget_tokens: u32,
    },
    /// Provider-managed adaptive thinking, the model decides when/how much.
    Adaptive,
    /// Explicitly disabled (distinct from omitting the field).
    Disabled,
}

/// One streamed chat completion request, dialect-agnostic.
#[derive(Debug)]
pub struct ChatRequest<'a> {
    pub model: &'a str,
    pub messages: &'a [Message],
    /// Output-token cap. `0` means "no explicit limit" where the dialect
    /// supports that (Ollama omits `num_predict`).
    pub max_tokens: u32,
    pub temperature: Option<f32>,
    pub tools: Option<&'a [ToolDefinition]>,
    /// Tool-choice constraint; forwarded only when `tools` is present.
    /// Serialized by the Anthropic, OpenAI and Gemini dialects.
    pub tool_choice: Option<ToolChoice>,
    /// Anthropic extended-thinking budget; ignored by other dialects.
    pub thinking_budget: Option<u32>,
    /// Anthropic thinking mode; supersedes `thinking_budget` when set.
    pub anthropic_thinking: Option<AnthropicThinking>,
    /// Anthropic `output_config.effort` parameter for supported Claude models.
    pub effort: Option<&'a str>,
    /// Nucleus sampling; serialized by the Anthropic, OpenAI and Gemini dialects.
    pub top_p: Option<f32>,
    /// Top-k sampling; serialized by the Anthropic and Gemini dialects.
    pub top_k: Option<u32>,
    /// Provider request metadata (e.g. Anthropic `metadata.user_id`);
    /// serialized by the Anthropic and OpenAI Responses dialects.
    pub metadata: Option<&'a Value>,
    /// OpenAI Responses `reasoning.effort` ("low"/"medium"/"high"/"xhigh");
    /// ignored by other dialects. When set, `temperature`/`top_p` are omitted
    /// (OpenAI rejects sampling params alongside reasoning effort).
    pub reasoning_effort: Option<&'a str>,
    /// Gemini thinking budget (`generationConfig.thinkingConfig`); ignored by
    /// other dialects. `None` or `Some(0)` omit the config.
    pub gemini_thinking_budget: Option<u32>,
    /// Ollama total context window (`options.num_ctx`); ignored by other
    /// dialects. `None` omits the field (Ollama then defaults to 4096).
    pub num_ctx: Option<u32>,
    /// Ollama extended-thinking toggle (`think`); ignored by other dialects.
    /// NOT the same knob as `thinking_budget` (Anthropic-only). `None` keeps
    /// this engine's legacy wire default (`think: false`) so existing callers'
    /// request bytes are unchanged; `Some(v)` forwards `v`.
    pub ollama_think: Option<bool>,
    /// Max silence between stream chunks before [`LlmError::IdleTimeout`].
    pub idle_timeout: Duration,
}

/// Callback receiving every [`StreamEvent`] as it is decoded.
pub type OnEvent<'a> = &'a mut (dyn FnMut(StreamEvent) + Send);

/// Send a streaming chat completion for `spec` and drive the response through
/// the dialect's stream runner. Returns the assembled [`ChatOutcome`]; emits
/// a [`StreamEvent`] for every delta along the way.
pub async fn stream_chat(
    client: &reqwest::Client,
    spec: &ProviderSpec,
    req: &ChatRequest<'_>,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError> {
    match &spec.dialect {
        Dialect::Anthropic => stream_anthropic(client, spec, req, on_event).await,
        Dialect::Gemini => stream_gemini(client, spec, req, on_event).await,
        Dialect::OllamaNative => stream_ollama(client, spec, req, on_event).await,
        Dialect::OpenAiResponses => stream_openai_responses(client, spec, req, on_event).await,
        Dialect::OpenAiCompat(opts) => {
            stream_openai_compat(client, spec, opts, req, on_event).await
        }
    }
}

// ---------------------------------------------------------------------------
// Shared HTTP plumbing
// ---------------------------------------------------------------------------

/// Error/log label for a spec: its `id`, or a URL-inferred fallback when empty.
fn provider_label(spec: &ProviderSpec) -> &str {
    if spec.id.is_empty() {
        provider_name_from_url(&spec.base_url)
    } else {
        &spec.id
    }
}

/// True when `url` names the local machine, where cleartext HTTP cannot leave
/// the host.
fn is_loopback_endpoint(url: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(url) else {
        // Unparseable: treat as remote. Fail closed.
        return false;
    };
    match parsed.host_str() {
        Some("localhost") | Some("127.0.0.1") | Some("::1") | Some("[::1]") => true,
        Some(host) => host
            .parse::<std::net::IpAddr>()
            .map(|ip| ip.is_loopback())
            .unwrap_or(false),
        None => false,
    }
}

/// Refuse to attach a credential to a cleartext non-loopback endpoint.
///
/// `base_url` is user-configurable, BYOK users point it at proxies, gateways
/// and local runtimes, and [`apply_headers`] attaches the API key to whatever
/// it is given. Nothing checked the scheme, so a `base_url` of
/// `http://gateway.internal/v1` sent the key over the wire in cleartext. That
/// is what `rust/cleartext-transmission` flagged on all three request sites,
/// and it was a real gap rather than a false positive.
///
/// The sibling MCP crate has enforced exactly this rule for its own transports
/// (`agiworkforce-mcp::security::enforce_https_for_remote`); the LLM crate,
/// which carries provider API keys, had no equivalent. Loopback stays exempt
/// so Ollama and other local runtimes on `http://localhost:11434` keep working
///, the same carve-out, for the same reason.
fn require_secure_credential_transport(url: &str, spec: &ProviderSpec) -> Result<(), LlmError> {
    // `extra_headers` is documented as non-secret (spec.rs), so `Auth` is the
    // only thing that can carry key material here.
    if matches!(spec.auth, Auth::None) {
        return Ok(());
    }
    // Compare the parsed scheme, never a literal prefix: `Url::parse` lower-cases
    // the scheme, so `HTTP://gateway.internal` cannot walk past the cleartext
    // check the way it did under `starts_with("http://")`, and a URL that will
    // not parse has an unverifiable transport, so it fails closed.
    let secure_transport = match reqwest::Url::parse(url) {
        Ok(parsed) => match parsed.scheme() {
            "https" => true,
            "http" => is_loopback_endpoint(url),
            _ => false,
        },
        Err(_) => false,
    };
    if secure_transport {
        return Ok(());
    }
    Err(LlmError::Auth {
        provider: spec.id.clone(),
        message: format!(
            "refusing to send credentials over cleartext HTTP to a non-loopback endpoint. Use https:// for '{url}', or a loopback address for a local runtime."
        ),
    })
}

/// Apply auth + caller extra headers. Secrets only ever come from
/// [`Auth`], never log the returned builder's headers.
///
/// Takes the url so the transport check above cannot be skipped: this is the
/// one place a credential is attached, so it is the one place that has to
/// refuse.
fn apply_headers(
    mut builder: reqwest::RequestBuilder,
    url: &str,
    spec: &ProviderSpec,
) -> Result<reqwest::RequestBuilder, LlmError> {
    require_secure_credential_transport(url, spec)?;
    builder = match &spec.auth {
        Auth::None => builder,
        Auth::Bearer(token) => builder.header("Authorization", format!("Bearer {token}")),
        Auth::Header { name, value } => builder.header(name.as_str(), value.as_str()),
    };
    for (name, value) in &spec.extra_headers {
        builder = builder.header(name.as_str(), value.as_str());
    }
    Ok(builder)
}

/// Classify a non-success response, consuming its body.
async fn error_from_response(label: &str, model: &str, resp: reqwest::Response) -> LlmError {
    let status = resp.status().as_u16();
    let retry_after = resp
        .headers()
        .get(reqwest::header::RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let body = resp.text().await.unwrap_or_default();
    classify_error_response(label, model, status, retry_after.as_deref(), &body)
}

/// Map a reqwest byte stream into the runner item type.
fn llm_byte_stream(resp: reqwest::Response) -> impl Stream<Item = Result<Bytes, LlmError>> + Unpin {
    resp.bytes_stream().map_err(|e| LlmError::Read {
        message: e.to_string(),
    })
}

// ---------------------------------------------------------------------------
// Anthropic Messages API (streaming)
// ---------------------------------------------------------------------------

/// Build the Anthropic Messages request body for `req`. Pure, exposed so
/// conformance/parity oracles can byte-compare request bodies
/// without a socket.
pub fn build_anthropic_request_body(req: &ChatRequest<'_>) -> Value {
    let mut api_messages: Vec<Value> = req
        .messages
        .iter()
        .filter(|m| m.role != "system")
        .map(convert_message_to_anthropic)
        .collect();
    // Cache the conversation prefix (3rd breakpoint after system + tools).
    add_message_cache_breakpoint(&mut api_messages);

    let system_text = req
        .messages
        .iter()
        .find(|m| m.role == "system")
        .map(super::wire::Message::text_content)
        .unwrap_or_default();

    // Build a system prompt with a cache breakpoint just before the volatile
    // <environment> block (the env block is always last when the standard
    // system prompt builder produced it). When the prefix is non-empty we send
    // the system field as an array of two text blocks; cache_control on the
    // first block makes everything above the env block cacheable. This
    // typically halves the billed input tokens on the second-and-later turn of
    // a session.
    //
    // The split is robust: if the marker isn't present (e.g. sysprompt was
    // overridden with no env block), we fall back to a single cached block.
    // If the system text is empty, omit the system field entirely.
    let system_value: Option<Value> = if system_text.is_empty() {
        None
    } else if let Some(env_pos) = system_text.rfind("<environment>") {
        let (head, tail) = system_text.split_at(env_pos);
        let head_trimmed = head.trim_end();
        if head_trimmed.is_empty() {
            // No stable prefix, single non-cached block.
            Some(serde_json::json!(system_text))
        } else {
            Some(serde_json::json!([
                {
                    "type": "text",
                    "text": head_trimmed,
                    "cache_control": {"type": "ephemeral"}
                },
                {"type": "text", "text": tail}
            ]))
        }
    } else {
        // No env marker, cache the whole system prompt (rare path: custom
        // prompt with no environment injection).
        Some(serde_json::json!([
            {
                "type": "text",
                "text": system_text,
                "cache_control": {"type": "ephemeral"}
            }
        ]))
    };

    let thinking = resolved_anthropic_thinking(req);

    // With thinking ENABLED, max_tokens must exceed the budget or the API
    // rejects the request (no tokens left for output). Floor to budget + 1024
    // so the response has real headroom (c3: mirrors the desktop adapter).
    let mut max_tokens = req.max_tokens;
    if let Some(AnthropicThinking::Enabled { budget_tokens }) = thinking
        && budget_tokens > 0
    {
        max_tokens = max_tokens.max(budget_tokens + 1024);
    }

    let mut body = serde_json::json!({
        "model": req.model,
        "max_tokens": max_tokens,
        "stream": true,
        "messages": api_messages,
    });
    if let Some(sys) = system_value {
        body["system"] = sys;
    }

    // Anthropic requires temperature to be unset (i.e. the default 1) when
    // thinking is active, any other value is a hard 400. Omit it for
    // Enabled/Adaptive; Disabled/None keep the caller's temperature (c3 fix:
    // this previously sent temperature alongside thinking).
    let thinking_active = matches!(
        thinking,
        Some(AnthropicThinking::Enabled { .. } | AnthropicThinking::Adaptive)
    );
    if !thinking_active && let Some(temp) = req.temperature {
        body["temperature"] = serde_json::json!(temp);
    }
    if let Some(top_p) = req.top_p {
        body["top_p"] = serde_json::json!(top_p);
    }
    if let Some(top_k) = req.top_k {
        body["top_k"] = serde_json::json!(top_k);
    }

    if let Some(tool_defs) = req.tools {
        // Mark the last tool with cache_control so the entire tools array is
        // cacheable. Tools rarely change mid-session, so this is pure win.
        body["tools"] = serde_json::json!(anthropic_tools_json(tool_defs));

        // tool_choice is only meaningful alongside tools. "None" is expressed
        // by omitting the field entirely (Anthropic then calls no tools).
        match &req.tool_choice {
            Some(ToolChoice::Auto) => {
                body["tool_choice"] = serde_json::json!({"type": "auto"});
            }
            Some(ToolChoice::Required) => {
                body["tool_choice"] = serde_json::json!({"type": "any"});
            }
            Some(ToolChoice::Specific(name)) => {
                body["tool_choice"] = serde_json::json!({"type": "tool", "name": name});
            }
            Some(ToolChoice::None) | None => {}
        }
    }

    // Extended thinking: inject a `thinking` block when the caller requests it.
    // Requires the interleaved-thinking-2025-05-14 beta header.
    match thinking {
        Some(AnthropicThinking::Enabled { budget_tokens }) => {
            body["thinking"] = serde_json::json!({
                "type": "enabled",
                "budget_tokens": budget_tokens
            });
        }
        Some(AnthropicThinking::Adaptive) => {
            body["thinking"] = serde_json::json!({"type": "adaptive"});
        }
        Some(AnthropicThinking::Disabled) => {
            body["thinking"] = serde_json::json!({"type": "disabled"});
        }
        None => {}
    }

    if let Some(effort) = req.effort {
        body["output_config"]["effort"] = serde_json::json!(effort);
    }
    if let Some(metadata) = req.metadata {
        body["metadata"] = metadata.clone();
    }

    body
}

/// The effective Anthropic thinking mode: the rich `anthropic_thinking` field
/// when set, else the legacy `thinking_budget` mapped to `Enabled`.
fn resolved_anthropic_thinking(req: &ChatRequest<'_>) -> Option<AnthropicThinking> {
    req.anthropic_thinking.or(req
        .thinking_budget
        .map(|budget_tokens| AnthropicThinking::Enabled { budget_tokens }))
}

async fn stream_anthropic(
    client: &reqwest::Client,
    spec: &ProviderSpec,
    req: &ChatRequest<'_>,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError> {
    if let Some(message) = anthropic_unsupported_document(req.messages) {
        return Err(LlmError::UnsupportedInput {
            provider: provider_label(spec).to_string(),
            message,
        });
    }
    let body = build_anthropic_request_body(req);
    let use_thinking = matches!(
        resolved_anthropic_thinking(req),
        Some(AnthropicThinking::Enabled { .. } | AnthropicThinking::Adaptive)
    );

    tracing::trace!(spec = ?spec, model = %req.model, "sending anthropic chat request");

    let url = &spec.base_url;
    let mut builder = client.post(url);
    builder = apply_headers(builder, url, spec)?;
    builder = builder
        .header("anthropic-version", "2023-06-01")
        .header("content-type", "application/json");
    if use_thinking {
        builder = builder.header("anthropic-beta", "interleaved-thinking-2025-05-14");
    }
    let resp = builder
        .json(&body)
        .send()
        .await
        .map_err(|e| LlmError::Network {
            url: url.clone(),
            message: e.to_string(),
        })?;

    if !resp.status().is_success() {
        return Err(error_from_response(provider_label(spec), req.model, resp).await);
    }

    run_anthropic_stream(llm_byte_stream(resp), req.idle_timeout, on_event).await
}

/// An `error` event sent after the HTTP 200, e.g. `overloaded_error`. Ignoring
/// it would end the turn as a short answer that looks complete.
fn anthropic_stream_error(event: &Value) -> LlmError {
    let unstated = "Anthropic stopped the stream with an error.";
    in_stream_failure("anthropic", event.get("error").unwrap_or(event), unstated).unwrap_or_else(
        || LlmError::StreamError {
            provider: "anthropic".to_string(),
            message: unstated.to_string(),
            retryable: false,
            detail: StreamFailureDetail::default(),
        },
    )
}

/// Decode an Anthropic Messages SSE byte stream.
pub async fn run_anthropic_stream<S>(
    mut stream: S,
    idle_timeout: Duration,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError>
where
    S: Stream<Item = Result<Bytes, LlmError>> + Unpin,
{
    let watchdog = IdleWatchdog::new(idle_timeout);
    let mut full_text = String::new();
    let mut usage = Usage::default();
    // True while the parser is inside a `thinking` content block
    let mut in_thinking_block = false;
    let mut buffer = String::new();
    // Reassemble multibyte UTF-8 codepoints split across chunk boundaries
    // (emoji/CJK/accents) instead of corrupting them with per-chunk lossy decode.
    let mut decoder = Utf8StreamDecoder::new();

    // Tool call tracking: blocks are sequential; each tool_use block gets a
    // fresh index and is finalized at its content_block_stop.
    let mut assembler = ToolCallAssembler::new();
    let mut current_tool_index: Option<usize> = None;
    let mut next_tool_index: usize = 0;
    let mut stop_reason: Option<String> = None;

    loop {
        let chunk = match watchdog.next_item(&mut stream).await? {
            None => break,
            Some(item) => item?,
        };
        buffer.push_str(&decoder.push(&chunk));

        // Process complete SSE lines
        while let Some(line_end) = buffer.find('\n') {
            let line = buffer[..line_end].trim_end().to_string();
            buffer = buffer[line_end + 1..].to_string();

            if line.starts_with(':') {
                // SSE comment, keepalive, no payload.
                on_event(StreamEvent::Keepalive);
                continue;
            }
            if let Some(data) = line.strip_prefix("data: ") {
                if data == "[DONE]" {
                    continue;
                }
                let event = match serde_json::from_str::<Value>(data) {
                    Ok(event) => event,
                    Err(err) => {
                        // A malformed/truncated SSE event would otherwise be
                        // dropped silently, yielding an incomplete response that
                        // looks like a normal completion. Surface it at debug.
                        tracing::debug!(
                            provider = "anthropic",
                            error = %err,
                            "discarding unparsable stream event"
                        );
                        continue;
                    }
                };
                {
                    let event_type = event.get("type").and_then(|t| t.as_str()).unwrap_or("");

                    match event_type {
                        "content_block_start" => {
                            // Check if this is a tool_use or thinking block
                            if let Some(cb) = event.get("content_block") {
                                match cb.get("type").and_then(|t| t.as_str()) {
                                    Some("tool_use") => {
                                        in_thinking_block = false;
                                        let id = cb
                                            .get("id")
                                            .and_then(|i| i.as_str())
                                            .unwrap_or("")
                                            .to_string();
                                        let name = cb
                                            .get("name")
                                            .and_then(|n| n.as_str())
                                            .unwrap_or("")
                                            .to_string();
                                        let index = next_tool_index;
                                        next_tool_index += 1;
                                        assembler.update(index, Some(&id), Some(&name), None);
                                        current_tool_index = Some(index);
                                        on_event(StreamEvent::ToolCallStart { index, id, name });
                                    }
                                    Some("thinking") => {
                                        in_thinking_block = true;
                                    }
                                    _ => {
                                        in_thinking_block = false;
                                    }
                                }
                            }
                        }
                        "content_block_delta" => {
                            if let Some(delta) = event.get("delta") {
                                let delta_type =
                                    delta.get("type").and_then(|t| t.as_str()).unwrap_or("");
                                match delta_type {
                                    "text_delta" => {
                                        if !in_thinking_block
                                            && let Some(text) =
                                                delta.get("text").and_then(|t| t.as_str())
                                        {
                                            full_text.push_str(text);
                                            on_event(StreamEvent::TextDelta {
                                                text: text.to_string(),
                                            });
                                        }
                                    }
                                    "thinking_delta" => {
                                        // Thinking text is for internal reasoning; don't merge
                                        // it into the answer but count the tokens. The real
                                        // count from the usage object (message_delta)
                                        // overrides this ~4-chars-per-token estimate.
                                        if let Some(thinking_text) =
                                            delta.get("thinking").and_then(|t| t.as_str())
                                        {
                                            usage.reasoning_output_tokens +=
                                                (thinking_text.len() / 4).max(1) as u32;
                                            on_event(StreamEvent::ReasoningDelta {
                                                text: thinking_text.to_string(),
                                            });
                                        }
                                    }
                                    "input_json_delta" => {
                                        if let Some(json_chunk) =
                                            delta.get("partial_json").and_then(|p| p.as_str())
                                            && let Some(index) = current_tool_index
                                        {
                                            assembler.update(index, None, None, Some(json_chunk));
                                            on_event(StreamEvent::ToolCallArgsDelta {
                                                index,
                                                fragment: json_chunk.to_string(),
                                            });
                                        }
                                    }
                                    _ => {}
                                }
                            }
                        }
                        "content_block_stop" => {
                            in_thinking_block = false;
                            // If we were accumulating a tool call, finalize it
                            if let Some(index) = current_tool_index.take() {
                                assembler.finalize_block(index);
                            }
                        }
                        "message_start" => {
                            if let Some(u) = event.get("message").and_then(|m| m.get("usage")) {
                                usage.input_tokens =
                                    u.get("input_tokens")
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as u32;
                                // Anthropic returns cache stats inline with the
                                // initial usage object on message_start. Capture
                                // them here so callers see cache hits even when
                                // the rest of the message is streamed slowly.
                                usage.cache_read_input_tokens =
                                    u.get("cache_read_input_tokens")
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as u32;
                                usage.cache_creation_input_tokens =
                                    u.get("cache_creation_input_tokens")
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as u32;
                                on_event(StreamEvent::Usage {
                                    usage: usage.clone(),
                                });
                            }
                        }
                        "message_delta" => {
                            if let Some(delta) = event.get("delta")
                                && let Some(reason) =
                                    delta.get("stop_reason").and_then(|r| r.as_str())
                            {
                                stop_reason = Some(reason.to_string());
                            }
                            if let Some(u) = event.get("usage") {
                                usage.output_tokens =
                                    u.get("output_tokens")
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as u32;
                                // message_delta usage is cumulative: after a
                                // server tool samples again it counts the
                                // input of every pass, not only the first.
                                let delta_input =
                                    u.get("input_tokens")
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as u32;
                                if delta_input > usage.input_tokens {
                                    usage.input_tokens = delta_input;
                                }
                                // Some Anthropic responses populate cache stats
                                // on message_delta instead of (or in addition
                                // to) message_start. Prefer the larger value so
                                // we don't lose accuracy if both fire.
                                let delta_cache_read =
                                    u.get("cache_read_input_tokens")
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as u32;
                                if delta_cache_read > usage.cache_read_input_tokens {
                                    usage.cache_read_input_tokens = delta_cache_read;
                                }
                                let delta_cache_creation =
                                    u.get("cache_creation_input_tokens")
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as u32;
                                if delta_cache_creation > usage.cache_creation_input_tokens {
                                    usage.cache_creation_input_tokens = delta_cache_creation;
                                }
                                // Capture real thinking/reasoning tokens from the usage
                                // object; override the character-count estimate.
                                let real_reasoning =
                                    u.get("thinking_tokens")
                                        .or_else(|| u.get("reasoning_tokens"))
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as u32;
                                if real_reasoning > 0 {
                                    usage.reasoning_output_tokens = real_reasoning;
                                }
                                on_event(StreamEvent::Usage {
                                    usage: usage.clone(),
                                });
                            }
                        }
                        "ping" => {
                            on_event(StreamEvent::Keepalive);
                        }
                        "error" => return Err(anthropic_stream_error(&event)),
                        _ => {
                            // Vendor events this crate does not interpret
                            // (message_stop, future additions).
                            // Legacy behavior ignored them for the outcome;
                            // consumers can observe them here.
                            on_event(StreamEvent::Vendor {
                                event: event_type.to_string(),
                                data: event,
                            });
                        }
                    }
                }
            }
        }
    }

    // Truncated-stream semantics: only block-stop-finalized calls surface.
    let tool_calls = assembler.into_completed();
    on_event(StreamEvent::End {
        stop_reason: stop_reason.clone(),
    });
    let stop = stop_reason.as_deref().map(GenerationStop::anthropic);
    Ok(ChatOutcome {
        text: full_text,
        tool_calls,
        usage,
        stop_reason,
        stop,
    })
}

// ---------------------------------------------------------------------------
// OpenAI-compatible Chat Completions API (streaming)
// ---------------------------------------------------------------------------

/// Build the OpenAI-compatible Chat Completions request body for `req`. Pure,
/// exposed so conformance/parity oracles can byte-compare request
/// bodies without a socket.
pub fn build_openai_compat_request_body(req: &ChatRequest<'_>, opts: &OpenAiOpts) -> Value {
    let api_messages: Vec<Value> = req
        .messages
        .iter()
        .flat_map(convert_message_to_openai)
        .collect();

    let mut body = serde_json::json!({
        "model": req.model,
        "stream": true,
        "stream_options": { "include_usage": true },
        "messages": api_messages,
    });
    // `0` means "no explicit limit": omit the cap field entirely (c3; the
    // desktop's uncapped requests never carried one, and a literal 0 would
    // cap generation at zero tokens).
    if req.max_tokens > 0 {
        set_openai_max_tokens(&mut body, opts, req.max_tokens);
    }

    if let Some(temp) = req.temperature {
        body["temperature"] = serde_json::json!(temp);
    }
    if let Some(top_p) = req.top_p {
        body["top_p"] = serde_json::json!(top_p);
    }

    if let Some(tool_defs) = req.tools {
        body["tools"] = serde_json::json!(openai_function_tools_json(tool_defs));

        // tool_choice is only valid alongside tools (OpenAI 400s otherwise).
        // Unlike Anthropic, an explicit "none" IS a wire value here.
        if let Some(tc) = &req.tool_choice {
            body["tool_choice"] = match tc {
                ToolChoice::Auto => serde_json::json!("auto"),
                ToolChoice::Required => serde_json::json!("required"),
                ToolChoice::None => serde_json::json!("none"),
                ToolChoice::Specific(name) => serde_json::json!({
                    "type": "function",
                    "function": { "name": name }
                }),
            };
        }
    }

    body
}

async fn stream_openai_compat(
    client: &reqwest::Client,
    spec: &ProviderSpec,
    opts: &OpenAiOpts,
    req: &ChatRequest<'_>,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError> {
    let mut body = build_openai_compat_request_body(req, opts);
    if let Value::Object(fields) = &mut body {
        for (key, value) in &spec.extra_body {
            fields.entry(key.clone()).or_insert_with(|| value.clone());
        }
    }
    post_openai_compat_stream(client, spec, &body, req.model, req.idle_timeout, on_event).await
}

pub async fn post_openai_compat_stream(
    client: &reqwest::Client,
    spec: &ProviderSpec,
    body: &Value,
    model: &str,
    idle_timeout: Duration,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError> {
    tracing::trace!(spec = ?spec, model = %model, "sending openai-compatible chat request");

    let url = &spec.base_url;
    let mut builder = client.post(url);
    builder = apply_headers(builder, url, spec)?;
    builder = builder.header("content-type", "application/json");
    let resp = builder
        .json(body)
        .send()
        .await
        .map_err(|e| LlmError::Network {
            url: url.clone(),
            message: e.to_string(),
        })?;

    if !resp.status().is_success() {
        return Err(error_from_response(provider_label(spec), model, resp).await);
    }

    for (header, event) in [
        (QUOTA_WARNING_HEADER, QUOTA_WARNING_EVENT),
        (AGENT_RUN_ID_HEADER, AGENT_RUN_ID_EVENT),
        (RESOLVED_MODEL_HEADER, RESOLVED_MODEL_EVENT),
    ] {
        if let Some(value) = resp
            .headers()
            .get(header)
            .and_then(|value| value.to_str().ok())
        {
            on_event(StreamEvent::Vendor {
                event: event.to_string(),
                data: serde_json::json!({ "value": value }),
            });
        }
    }

    run_openai_compat_stream(
        llm_byte_stream(resp),
        idle_timeout,
        provider_label(spec),
        on_event,
    )
    .await
}

const QUOTA_WARNING_HEADER: &str = "x-quota-warning";
const QUOTA_WARNING_EVENT: &str = "quota_warning";
pub const AGENT_RUN_ID_HEADER: &str = "x-agi-agent-run-id";
pub const AGENT_RUN_ID_EVENT: &str = "agent_run_id";
const RESOLVED_MODEL_HEADER: &str = "x-agi-resolved-model";
pub const RESOLVED_MODEL_EVENT: &str = "resolved_model";
pub const FORWARDED_DELTA_EXTENSIONS: [&str; 5] = [
    "x_tool_approval_request",
    "x_agent_event",
    "x_agiwork_plan",
    "x_search_results",
    "x_tool_result",
];

fn invalid_managed_tool_handoff() -> LlmError {
    LlmError::StreamError {
        provider: "managed_cloud".to_string(),
        message: "Managed Cloud returned an invalid local tool handoff. Retry the request."
            .to_string(),
        retryable: false,
        detail: StreamFailureDetail {
            code: Some("invalid_tool_handoff".to_string()),
            ..StreamFailureDetail::default()
        },
    }
}

fn managed_tool_handoff_calls(delta: &Value) -> Result<Vec<crate::wire::ToolCall>, LlmError> {
    let ids = delta
        .pointer("/x_tool_handoff/tool_call_ids")
        .and_then(Value::as_array)
        .ok_or_else(invalid_managed_tool_handoff)?;
    let calls = delta
        .get("tool_calls")
        .and_then(Value::as_array)
        .ok_or_else(invalid_managed_tool_handoff)?;
    if ids.is_empty() || ids.len() != calls.len() {
        return Err(invalid_managed_tool_handoff());
    }
    let mut declared = HashSet::new();
    for id in ids {
        let id = id
            .as_str()
            .filter(|id| !id.trim().is_empty())
            .ok_or_else(invalid_managed_tool_handoff)?;
        if !declared.insert(id) {
            return Err(invalid_managed_tool_handoff());
        }
    }
    let mut seen = HashSet::new();
    calls
        .iter()
        .map(|call| {
            let id = call
                .get("id")
                .and_then(Value::as_str)
                .ok_or_else(invalid_managed_tool_handoff)?;
            let name = call
                .pointer("/function/name")
                .and_then(Value::as_str)
                .filter(|name| !name.trim().is_empty())
                .ok_or_else(invalid_managed_tool_handoff)?;
            if !declared.contains(id)
                || !seen.insert(id)
                || call.get("type").and_then(Value::as_str) != Some("function")
            {
                return Err(invalid_managed_tool_handoff());
            }
            let arguments = call
                .pointer("/function/arguments")
                .filter(|value| value.is_string())
                .ok_or_else(invalid_managed_tool_handoff)?;
            Ok(crate::wire::ToolCall {
                id: id.to_string(),
                name: name.to_string(),
                arguments: normalize_tool_arguments_value(name, Some(arguments)),
            })
        })
        .collect()
}

/// Decode an OpenAI-compatible Chat Completions SSE byte stream.
pub async fn run_openai_compat_stream<S>(
    mut stream: S,
    idle_timeout: Duration,
    provider: &str,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError>
where
    S: Stream<Item = Result<Bytes, LlmError>> + Unpin,
{
    let watchdog = IdleWatchdog::new(idle_timeout);
    let mut full_text = String::new();
    let mut usage = Usage::default();
    let mut buffer = String::new();
    // Reassemble multibyte UTF-8 codepoints split across chunk boundaries
    // (emoji/CJK/accents) instead of corrupting them with per-chunk lossy decode.
    let mut decoder = Utf8StreamDecoder::new();

    // Tool call tracking: indexed deltas, possibly interleaved/out-of-order;
    // finalized (sorted by index) at end-of-stream.
    let mut assembler = ToolCallAssembler::new();
    let mut stop_reason: Option<String> = None;
    let mut started_tool_ids = HashSet::new();
    let mut managed_handoff_received = false;

    loop {
        let chunk = match watchdog.next_item(&mut stream).await? {
            None => break,
            Some(item) => item?,
        };
        buffer.push_str(&decoder.push(&chunk));

        while let Some(line_end) = buffer.find('\n') {
            let line = buffer[..line_end].trim_end().to_string();
            buffer = buffer[line_end + 1..].to_string();

            if line.starts_with(':') {
                // SSE comment, e.g. OpenRouter's ": OPENROUTER PROCESSING".
                on_event(StreamEvent::Keepalive);
                continue;
            }
            if let Some(data) = line.strip_prefix("data: ") {
                if data == "[DONE]" {
                    continue;
                }
                let event = match serde_json::from_str::<Value>(data) {
                    Ok(event) => event,
                    Err(err) => {
                        tracing::debug!(
                            provider = "openai-compatible",
                            error = %err,
                            "discarding unparsable stream event"
                        );
                        continue;
                    }
                };
                // A gateway that fails after the response has opened reports
                // it here with the HTTP status already sent as 200; without this
                // the turn read as an empty completed answer with no tokens.
                if let Some(stream_error) = event.pointer("/choices/0/delta/x_stream_error") {
                    let message = stream_error
                        .get("message")
                        .and_then(Value::as_str)
                        .filter(|text| !text.trim().is_empty())
                        .unwrap_or("The provider stopped the stream with an error.")
                        .to_string();
                    return Err(LlmError::StreamError {
                        provider: provider.to_string(),
                        message,
                        retryable: stream_error
                            .get("retryable")
                            .and_then(Value::as_bool)
                            .unwrap_or(false),
                        detail: StreamFailureDetail::from_frame(stream_error),
                    });
                }
                if let Some(failure) = event.get("error").and_then(|error| {
                    in_stream_failure(
                        provider,
                        error,
                        "The provider stopped the stream with an error.",
                    )
                }) {
                    return Err(failure);
                }
                {
                    let has_choices = event.get("choices").is_some();
                    let has_usage = event.get("usage").is_some();
                    if let Some(choices) = event.get("choices").and_then(|c| c.as_array())
                        && let Some(choice) = choices.first()
                    {
                        // Text content delta
                        if let Some(text) = choice
                            .get("delta")
                            .and_then(|d| d.get("content"))
                            .and_then(|c| c.as_str())
                        {
                            full_text.push_str(text);
                            on_event(StreamEvent::TextDelta {
                                text: text.to_string(),
                            });
                        }

                        if let Some(delta) = choice.get("delta") {
                            for key in FORWARDED_DELTA_EXTENSIONS {
                                if let Some(value) = delta.get(key) {
                                    on_event(StreamEvent::Vendor {
                                        event: key.to_string(),
                                        data: value.clone(),
                                    });
                                }
                            }
                        }

                        // A gateway handoff is a complete snapshot, not another argument
                        // fragment. Provider content-block indices may differ from its
                        // final indices, so appending both can execute the same call twice.
                        if provider == "managed_cloud"
                            && choice.pointer("/delta/x_tool_handoff").is_some()
                        {
                            let calls = managed_tool_handoff_calls(&choice["delta"])?;
                            assembler = ToolCallAssembler::new();
                            for (index, call) in calls.into_iter().enumerate() {
                                if started_tool_ids.insert(call.id.clone()) {
                                    on_event(StreamEvent::ToolCallStart {
                                        index,
                                        id: call.id.clone(),
                                        name: call.name.clone(),
                                    });
                                    on_event(StreamEvent::ToolCallArgsDelta {
                                        index,
                                        fragment: call.arguments.to_string(),
                                    });
                                }
                                assembler.push_completed(call);
                            }
                            managed_handoff_received = true;
                        } else if let Some(tc_array) = choice
                            .get("delta")
                            .and_then(|d| d.get("tool_calls"))
                            .and_then(|t| t.as_array())
                        {
                            if managed_handoff_received {
                                return Err(invalid_managed_tool_handoff());
                            }
                            for tc in tc_array {
                                let index =
                                    tc.get("index")
                                        .and_then(serde_json::Value::as_u64)
                                        .unwrap_or(0) as usize;
                                let id = tc.get("id").and_then(|i| i.as_str());
                                let (name, args) = match tc.get("function") {
                                    Some(func) => (
                                        func.get("name").and_then(|n| n.as_str()),
                                        func.get("arguments").and_then(|a| a.as_str()),
                                    ),
                                    None => (None, None),
                                };
                                if let Some(id) = id {
                                    started_tool_ids.insert(id.to_string());
                                }
                                let newly_seen = assembler.update(index, id, name, args);
                                if newly_seen {
                                    on_event(StreamEvent::ToolCallStart {
                                        index,
                                        id: id.unwrap_or("").to_string(),
                                        name: name.unwrap_or("").to_string(),
                                    });
                                }
                                if let Some(fragment) = args {
                                    on_event(StreamEvent::ToolCallArgsDelta {
                                        index,
                                        fragment: fragment.to_string(),
                                    });
                                }
                            }
                        }

                        // Finish reason
                        if let Some(reason) = choice.get("finish_reason").and_then(|r| r.as_str())
                            && !reason.is_empty()
                            && reason != "null"
                        {
                            stop_reason = Some(reason.to_string());
                        }
                    }
                    if let Some(u) = event.get("usage") {
                        usage.input_tokens = u
                            .get("prompt_tokens")
                            .and_then(serde_json::Value::as_u64)
                            .unwrap_or(0) as u32;
                        usage.output_tokens = u
                            .get("completion_tokens")
                            .and_then(serde_json::Value::as_u64)
                            .unwrap_or(0) as u32;
                        usage.cache_read_input_tokens =
                            u.pointer("/prompt_tokens_details/cached_tokens")
                                .and_then(serde_json::Value::as_u64)
                                .unwrap_or(0) as u32;
                        usage.cache_creation_input_tokens =
                            u.pointer("/prompt_tokens_details/cache_write_tokens")
                                .and_then(serde_json::Value::as_u64)
                                .unwrap_or(0) as u32;
                        on_event(StreamEvent::Usage {
                            usage: usage.clone(),
                        });
                    }
                    if !has_choices && !has_usage {
                        // Frame this dialect does not interpret (managed-cloud
                        // billing frames, provider extensions). Ignored for the
                        // outcome, surfaced for richer consumers.
                        let label = event
                            .get("object")
                            .or_else(|| event.get("type"))
                            .or_else(|| event.get("event"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("unknown")
                            .to_string();
                        on_event(StreamEvent::Vendor {
                            event: label,
                            data: event,
                        });
                    }
                }
            }
        }
    }

    // Convert accumulated tool call buffers (sorted by index).
    let tool_calls = assembler.finish();
    on_event(StreamEvent::End {
        stop_reason: stop_reason.clone(),
    });
    let stop = stop_reason
        .as_deref()
        .map(GenerationStop::openai_finish_reason);
    Ok(ChatOutcome {
        text: full_text,
        tool_calls,
        usage,
        stop_reason,
        stop,
    })
}

// ---------------------------------------------------------------------------
// OpenAI Responses API (streaming)
// ---------------------------------------------------------------------------

/// Build the OpenAI Responses request body for `req`. Pure, so request shape
/// can be fixture-tested without a socket.
pub fn build_openai_responses_body(req: &ChatRequest<'_>) -> Value {
    let input: Vec<Value> = req
        .messages
        .iter()
        .filter(|message| message.role != "system")
        .flat_map(convert_message_to_openai_responses)
        .collect();
    let instructions = req
        .messages
        .iter()
        .filter(|message| message.role == "system")
        .map(Message::text_content)
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n");

    let mut body = serde_json::json!({
        "model": req.model,
        "input": input,
        "stream": true,
    });
    if !instructions.is_empty() {
        body["instructions"] = serde_json::json!(instructions);
    }
    if req.max_tokens > 0 {
        body["max_output_tokens"] = serde_json::json!(req.max_tokens);
    }
    // Reasoning effort and sampling params are mutually exclusive on
    // OpenAI reasoning requests reject temperature/top_p when effort is set.
    if let Some(effort) = req.reasoning_effort {
        body["reasoning"] = serde_json::json!({ "effort": effort });
    } else {
        if let Some(temperature) = req.temperature {
            body["temperature"] = serde_json::json!(temperature);
        }
        if let Some(top_p) = req.top_p {
            body["top_p"] = serde_json::json!(top_p);
        }
    }
    if let Some(tool_defs) = req.tools {
        body["tools"] = serde_json::json!(openai_responses_function_tools_json(tool_defs));

        // Responses tool_choice: enum strings, or a FLAT function reference
        // (nesting under `function` is a Chat Completions shape, rejected).
        if let Some(tc) = &req.tool_choice {
            body["tool_choice"] = match tc {
                ToolChoice::Auto => serde_json::json!("auto"),
                ToolChoice::Required => serde_json::json!("required"),
                ToolChoice::None => serde_json::json!("none"),
                ToolChoice::Specific(name) => serde_json::json!({
                    "type": "function",
                    "name": name,
                }),
            };
        }
    }
    if let Some(metadata) = req.metadata {
        body["metadata"] = metadata.clone();
    }
    body
}

async fn stream_openai_responses(
    client: &reqwest::Client,
    spec: &ProviderSpec,
    req: &ChatRequest<'_>,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError> {
    let body = build_openai_responses_body(req);
    tracing::trace!(spec = ?spec, model = %req.model, "sending openai responses request");

    let url = &spec.base_url;
    let mut builder = client.post(url);
    builder = apply_headers(builder, url, spec)?;
    builder = builder.header("content-type", "application/json");
    let response = builder
        .json(&body)
        .send()
        .await
        .map_err(|error| LlmError::Network {
            url: url.clone(),
            message: error.to_string(),
        })?;

    if !response.status().is_success() {
        return Err(error_from_response(provider_label(spec), req.model, response).await);
    }

    run_openai_responses_stream(llm_byte_stream(response), req.idle_timeout, on_event).await
}

fn openai_responses_usage(response: &Value) -> Option<Usage> {
    let usage = response.get("usage")?;
    if usage.is_null() {
        return None;
    }
    Some(Usage {
        input_tokens: usage
            .get("input_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0) as u32,
        output_tokens: usage
            .get("output_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0) as u32,
        cache_read_input_tokens: usage
            .pointer("/input_tokens_details/cached_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0) as u32,
        cache_creation_input_tokens: 0,
        reasoning_output_tokens: usage
            .pointer("/output_tokens_details/reasoning_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0) as u32,
    })
}

fn openai_responses_error(event: &Value) -> LlmError {
    let error = if event.get("type").and_then(Value::as_str) == Some("response.failed") {
        event.pointer("/response/error").unwrap_or(&Value::Null)
    } else {
        event
    };
    let code = error.get("code").and_then(Value::as_str);
    let message = error
        .get("message")
        .and_then(Value::as_str)
        .unwrap_or("OpenAI Responses stream failed");
    if is_context_overflow(code, message) {
        return LlmError::StreamError {
            provider: "openai".to_string(),
            message: message.to_string(),
            retryable: false,
            detail: StreamFailureDetail {
                code: Some(CONTEXT_OVERFLOW_CODE.to_string()),
                ..StreamFailureDetail::default()
            },
        };
    }
    let message = match code.filter(|code| !code.is_empty()) {
        Some(code) => format!("{code}: {message}"),
        None => message.to_string(),
    };

    // A semantic SSE error is delivered after the HTTP request has already
    // succeeded. Preserve that transport fact instead of inventing a status.
    LlmError::Api {
        provider: "openai".to_string(),
        status: 200,
        message,
    }
}

fn emit_openai_responses_usage(response: &Value, usage: &mut Usage, on_event: OnEvent<'_>) {
    if let Some(reported) = openai_responses_usage(response) {
        *usage = reported;
        on_event(StreamEvent::Usage {
            usage: usage.clone(),
        });
    }
}

/// Decode OpenAI Responses typed SSE events.
///
/// The Responses API is intentionally not fed through the Chat Completions
/// decoder. Text, reasoning summaries, function calls, usage, failures, and
/// completion are all carried by different semantic event types.
pub async fn run_openai_responses_stream<S>(
    mut stream: S,
    idle_timeout: Duration,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError>
where
    S: Stream<Item = Result<Bytes, LlmError>> + Unpin,
{
    let watchdog = IdleWatchdog::new(idle_timeout);
    let mut full_text = String::new();
    let mut usage = Usage::default();
    let mut stop_reason = None;
    let mut terminal_emitted = false;
    let mut assembler = ToolCallAssembler::new();
    let mut started_tool_calls = HashSet::new();
    let mut tool_args_seen = HashSet::new();
    let mut buffer = String::new();
    let mut decoder = Utf8StreamDecoder::new();

    loop {
        let chunk = match watchdog.next_item(&mut stream).await? {
            None => break,
            Some(item) => item?,
        };
        buffer.push_str(&decoder.push(&chunk));

        while let Some(line_end) = buffer.find('\n') {
            let line = buffer[..line_end].trim_end().to_string();
            buffer = buffer[line_end + 1..].to_string();

            if line.starts_with(':') {
                on_event(StreamEvent::Keepalive);
                continue;
            }
            let Some(data) = line.strip_prefix("data:").map(str::trim_start) else {
                continue;
            };
            if data == "[DONE]" {
                continue;
            }
            let event = match serde_json::from_str::<Value>(data) {
                Ok(event) => event,
                Err(error) => {
                    tracing::debug!(
                        provider = "openai-responses",
                        error = %error,
                        "discarding unparsable stream event"
                    );
                    continue;
                }
            };
            let event_type = event.get("type").and_then(Value::as_str).unwrap_or("");

            match event_type {
                "response.output_text.delta" | "response.refusal.delta" => {
                    if let Some(text) = event.get("delta").and_then(Value::as_str) {
                        full_text.push_str(text);
                        on_event(StreamEvent::TextDelta {
                            text: text.to_string(),
                        });
                    }
                }
                "response.reasoning_summary_text.delta" => {
                    if let Some(text) = event.get("delta").and_then(Value::as_str) {
                        on_event(StreamEvent::ReasoningDelta {
                            text: text.to_string(),
                        });
                    }
                }
                "response.output_item.added" => {
                    let item = event.get("item").unwrap_or(&Value::Null);
                    if item.get("type").and_then(Value::as_str) == Some("function_call") {
                        let index = event
                            .get("output_index")
                            .and_then(Value::as_u64)
                            .unwrap_or(0) as usize;
                        let id = item
                            .get("call_id")
                            .or_else(|| item.get("id"))
                            .and_then(Value::as_str)
                            .unwrap_or("");
                        let name = item.get("name").and_then(Value::as_str).unwrap_or("");
                        assembler.update(index, Some(id), Some(name), None);
                        if started_tool_calls.insert(index) {
                            on_event(StreamEvent::ToolCallStart {
                                index,
                                id: id.to_string(),
                                name: name.to_string(),
                            });
                        }
                    }
                }
                "response.function_call_arguments.delta" => {
                    let index = event
                        .get("output_index")
                        .and_then(Value::as_u64)
                        .unwrap_or(0) as usize;
                    let fragment = event.get("delta").and_then(Value::as_str).unwrap_or("");
                    assembler.update(index, None, None, Some(fragment));
                    tool_args_seen.insert(index);
                    if started_tool_calls.insert(index) {
                        on_event(StreamEvent::ToolCallStart {
                            index,
                            id: String::new(),
                            name: String::new(),
                        });
                    }
                    on_event(StreamEvent::ToolCallArgsDelta {
                        index,
                        fragment: fragment.to_string(),
                    });
                }
                "response.function_call_arguments.done" => {
                    let index = event
                        .get("output_index")
                        .and_then(Value::as_u64)
                        .unwrap_or(0) as usize;
                    let name = event.get("name").and_then(Value::as_str).unwrap_or("");
                    let fallback_id = event.get("item_id").and_then(Value::as_str).unwrap_or("");
                    let id = (!started_tool_calls.contains(&index)).then_some(fallback_id);
                    let full_arguments = event
                        .get("arguments")
                        .and_then(Value::as_str)
                        .filter(|_| !tool_args_seen.contains(&index));
                    assembler.update(index, id, Some(name), full_arguments);
                    if started_tool_calls.insert(index) {
                        on_event(StreamEvent::ToolCallStart {
                            index,
                            id: fallback_id.to_string(),
                            name: name.to_string(),
                        });
                    }
                    if let Some(arguments) = full_arguments {
                        tool_args_seen.insert(index);
                        on_event(StreamEvent::ToolCallArgsDelta {
                            index,
                            fragment: arguments.to_string(),
                        });
                    }
                }
                "response.output_item.done" => {
                    let item = event.get("item").unwrap_or(&Value::Null);
                    if item.get("type").and_then(Value::as_str) == Some("function_call") {
                        let index = event
                            .get("output_index")
                            .and_then(Value::as_u64)
                            .unwrap_or(0) as usize;
                        let call_id = item
                            .get("call_id")
                            .or_else(|| item.get("id"))
                            .and_then(Value::as_str)
                            .unwrap_or("");
                        let name = item.get("name").and_then(Value::as_str).unwrap_or("");
                        let id = (!started_tool_calls.contains(&index)).then_some(call_id);
                        let full_arguments = item
                            .get("arguments")
                            .and_then(Value::as_str)
                            .filter(|_| !tool_args_seen.contains(&index));
                        assembler.update(index, id, Some(name), full_arguments);
                        if started_tool_calls.insert(index) {
                            on_event(StreamEvent::ToolCallStart {
                                index,
                                id: call_id.to_string(),
                                name: name.to_string(),
                            });
                        }
                        if let Some(arguments) = full_arguments {
                            tool_args_seen.insert(index);
                            on_event(StreamEvent::ToolCallArgsDelta {
                                index,
                                fragment: arguments.to_string(),
                            });
                        }
                    }
                }
                "response.completed" => {
                    let response = event.get("response").unwrap_or(&Value::Null);
                    emit_openai_responses_usage(response, &mut usage, on_event);
                    stop_reason = response
                        .get("status")
                        .and_then(Value::as_str)
                        .map(str::to_string)
                        .or_else(|| Some("completed".to_string()));
                    on_event(StreamEvent::End {
                        stop_reason: stop_reason.clone(),
                    });
                    terminal_emitted = true;
                }
                "response.incomplete" => {
                    let response = event.get("response").unwrap_or(&Value::Null);
                    emit_openai_responses_usage(response, &mut usage, on_event);
                    stop_reason = response
                        .pointer("/incomplete_details/reason")
                        .and_then(Value::as_str)
                        .or_else(|| response.get("status").and_then(Value::as_str))
                        .map(str::to_string)
                        .or_else(|| Some("incomplete".to_string()));
                    on_event(StreamEvent::End {
                        stop_reason: stop_reason.clone(),
                    });
                    terminal_emitted = true;
                }
                "error" | "response.failed" => {
                    return Err(openai_responses_error(&event));
                }
                // Known lifecycle/completion frames whose full values would
                // duplicate already-streamed deltas.
                "response.created"
                | "response.queued"
                | "response.in_progress"
                | "response.output_text.done"
                | "response.refusal.done"
                | "response.reasoning_summary_part.added"
                | "response.reasoning_summary_part.done"
                | "response.reasoning_summary_text.done"
                | "response.content_part.added"
                | "response.content_part.done" => {}
                _ => {
                    on_event(StreamEvent::Vendor {
                        event: if event_type.is_empty() {
                            "unknown".to_string()
                        } else {
                            event_type.to_string()
                        },
                        data: event,
                    });
                }
            }
        }
    }

    buffer.push_str(&decoder.finish());
    if !buffer.trim().is_empty() {
        tracing::debug!(
            provider = "openai-responses",
            "discarding unterminated trailing SSE data"
        );
    }

    if !terminal_emitted {
        on_event(StreamEvent::End {
            stop_reason: stop_reason.clone(),
        });
    }
    let stop = stop_reason.as_deref().map(GenerationStop::openai_responses);
    Ok(ChatOutcome {
        text: full_text,
        tool_calls: assembler.finish(),
        usage,
        stop_reason,
        stop,
    })
}

// ---------------------------------------------------------------------------
// Google Gemini API (streaming)
// ---------------------------------------------------------------------------

/// Build the Gemini `generateContent` request body for `req`. Pure, exposed
/// so conformance/parity oracles can byte-compare request bodies
/// without a socket. (The model path/URL handling stays in the stream driver.)
pub fn build_gemini_request_body(req: &ChatRequest<'_>) -> Value {
    // Gemini uses a different message format: contents with parts
    let contents = convert_messages_to_gemini(req.messages);

    let system_instruction = req.messages.iter().find(|m| m.role == "system").map(|m| {
        serde_json::json!({
            "parts": [{ "text": m.text_content() }]
        })
    });

    let mut body = serde_json::json!({
        "contents": contents,
        "generationConfig": {},
    });

    // `0` means "no explicit limit": omit the field (c3; a literal 0 is
    // rejected/meaningless, Gemini requires a positive cap when present).
    if req.max_tokens > 0 {
        body["generationConfig"]["maxOutputTokens"] = serde_json::json!(req.max_tokens);
    }
    if let Some(temp) = req.temperature {
        body["generationConfig"]["temperature"] = serde_json::json!(temp);
    }
    if let Some(top_p) = req.top_p {
        body["generationConfig"]["topP"] = serde_json::json!(top_p);
    }
    if let Some(top_k) = req.top_k {
        body["generationConfig"]["topK"] = serde_json::json!(top_k);
    }
    // Gemini thinking budget (REST API requires camelCase thinkingConfig /
    // thinkingBudget; snake_case is silently ignored by Google's API).
    if let Some(budget) = req.gemini_thinking_budget
        && budget > 0
    {
        body["generationConfig"]["thinkingConfig"] = serde_json::json!({
            "thinkingBudget": budget
        });
    }

    if let Some(si) = system_instruction {
        body["systemInstruction"] = si;
    }

    if let Some(tool_defs) = req.tools {
        let declarations = gemini_function_declarations_json(tool_defs);
        body["tools"] = serde_json::json!([{ "functionDeclarations": declarations }]);

        // toolConfig.functionCallingConfig; only meaningful alongside tools.
        if let Some(tc) = &req.tool_choice {
            body["toolConfig"] = match tc {
                ToolChoice::Auto => serde_json::json!({
                    "functionCallingConfig": { "mode": "AUTO" }
                }),
                ToolChoice::Required => serde_json::json!({
                    "functionCallingConfig": { "mode": "ANY" }
                }),
                ToolChoice::None => serde_json::json!({
                    "functionCallingConfig": { "mode": "NONE" }
                }),
                ToolChoice::Specific(name) => serde_json::json!({
                    "functionCallingConfig": {
                        "mode": "ANY",
                        "allowedFunctionNames": [name]
                    }
                }),
            };
        }
    }

    body
}

async fn stream_gemini(
    client: &reqwest::Client,
    spec: &ProviderSpec,
    req: &ChatRequest<'_>,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError> {
    let body = build_gemini_request_body(req);

    // Normalize model name: strip "models/" prefix if user included it
    let model_path = if req.model.starts_with("models/") {
        req.model.to_string()
    } else {
        format!("models/{}", req.model)
    };

    // Security note (CodeQL rust/cleartext-transmission): the API key is sent
    // via the `x-goog-api-key` header (see [`Auth::Header`]) instead of the
    // `?key=` query parameter. URL query strings are routinely logged by
    // proxies and access logs, the header keeps the key out of those byways.
    let base = spec.base_url.trim_end_matches('/');
    let url = format!("{base}/{model_path}:streamGenerateContent?alt=sse");

    tracing::trace!(spec = ?spec, model = %req.model, "sending gemini chat request");

    let mut builder = client.post(&url);
    builder = builder.header("content-type", "application/json");
    builder = apply_headers(builder, &url, spec)?;
    let resp = builder
        .json(&body)
        .send()
        .await
        .map_err(|e| LlmError::Network {
            url: url.clone(),
            message: e.to_string(),
        })?;

    if !resp.status().is_success() {
        return Err(error_from_response(provider_label(spec), req.model, resp).await);
    }

    run_gemini_stream(llm_byte_stream(resp), req.idle_timeout, on_event).await
}

/// Decode a Gemini `streamGenerateContent?alt=sse` byte stream.
pub async fn run_gemini_stream<S>(
    mut stream: S,
    idle_timeout: Duration,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError>
where
    S: Stream<Item = Result<Bytes, LlmError>> + Unpin,
{
    let watchdog = IdleWatchdog::new(idle_timeout);
    let mut full_text = String::new();
    let mut usage = Usage::default();
    let mut assembler = ToolCallAssembler::new();
    let mut stop_reason: Option<String> = None;
    let mut buffer = String::new();
    // Reassemble multibyte UTF-8 codepoints split across chunk boundaries
    // (emoji/CJK/accents) instead of corrupting them with per-chunk lossy decode.
    let mut decoder = Utf8StreamDecoder::new();

    loop {
        let chunk = match watchdog.next_item(&mut stream).await? {
            None => break,
            Some(item) => item?,
        };
        buffer.push_str(&decoder.push(&chunk));

        while let Some(line_end) = buffer.find('\n') {
            let line = buffer[..line_end].trim_end().to_string();
            buffer = buffer[line_end + 1..].to_string();

            if line.starts_with(':') {
                on_event(StreamEvent::Keepalive);
                continue;
            }
            if let Some(data) = line.strip_prefix("data: ") {
                let event = match serde_json::from_str::<Value>(data) {
                    Ok(event) => event,
                    Err(err) => {
                        tracing::debug!(
                            provider = "google",
                            error = %err,
                            "discarding unparsable stream event"
                        );
                        continue;
                    }
                };
                if let Some(failure) = event.get("error").and_then(|error| {
                    in_stream_failure("google", error, "Gemini stopped the stream with an error.")
                }) {
                    return Err(failure);
                }
                {
                    let has_candidates = event.get("candidates").is_some();
                    let has_usage = event.get("usageMetadata").is_some();
                    // Extract text and tool calls from candidates[0].content.parts
                    if let Some(candidates) = event.get("candidates").and_then(|c| c.as_array())
                        && let Some(candidate) = candidates.first()
                    {
                        // Check finish reason
                        if let Some(reason) = candidate.get("finishReason").and_then(|r| r.as_str())
                        {
                            stop_reason = Some(reason.to_string());
                        }

                        if let Some(parts) = candidate
                            .get("content")
                            .and_then(|c| c.get("parts"))
                            .and_then(|p| p.as_array())
                        {
                            for part in parts {
                                // Text content
                                if let Some(text) = part.get("text").and_then(|t| t.as_str()) {
                                    full_text.push_str(text);
                                    on_event(StreamEvent::TextDelta {
                                        text: text.to_string(),
                                    });
                                }
                                // Function call, arrives complete, args
                                // already a JSON value.
                                if let Some(fc) = part.get("functionCall") {
                                    let name = fc
                                        .get("name")
                                        .and_then(|n| n.as_str())
                                        .unwrap_or_default()
                                        .to_string();
                                    let args = fc.get("args").cloned().unwrap_or(
                                        serde_json::Value::Object(serde_json::Map::new()),
                                    );
                                    let index = assembler.completed_len();
                                    let id = format!("call_{index}");
                                    on_event(StreamEvent::ToolCallStart {
                                        index,
                                        id: id.clone(),
                                        name: name.clone(),
                                    });
                                    on_event(StreamEvent::ToolCallArgsDelta {
                                        index,
                                        fragment: args.to_string(),
                                    });
                                    assembler.push_completed(ToolCall {
                                        id,
                                        name,
                                        arguments: args,
                                    });
                                }
                            }
                        }
                    }
                    // Token usage from usageMetadata
                    if let Some(u) = event.get("usageMetadata") {
                        usage.input_tokens = u
                            .get("promptTokenCount")
                            .and_then(serde_json::Value::as_u64)
                            .unwrap_or(0) as u32;
                        usage.output_tokens = u
                            .get("candidatesTokenCount")
                            .and_then(serde_json::Value::as_u64)
                            .unwrap_or(0) as u32;
                        usage.cache_read_input_tokens =
                            u.get("cachedContentTokenCount")
                                .and_then(serde_json::Value::as_u64)
                                .unwrap_or(0) as u32;
                        on_event(StreamEvent::Usage {
                            usage: usage.clone(),
                        });
                    }
                    if !has_candidates && !has_usage {
                        on_event(StreamEvent::Vendor {
                            event: "unknown".to_string(),
                            data: event,
                        });
                    }
                }
            }
        }
    }

    let tool_calls = assembler.into_completed();
    on_event(StreamEvent::End {
        stop_reason: stop_reason.clone(),
    });
    // Gemini says STOP for a turn that ends in function calls; it has no
    // tool-use reason of its own.
    let stop = stop_reason
        .as_deref()
        .map(GenerationStop::gemini_finish_reason)
        .map(|stop| match stop {
            GenerationStop::EndOfTurn if !tool_calls.is_empty() => GenerationStop::ToolUse,
            other => other,
        });
    Ok(ChatOutcome {
        text: full_text,
        tool_calls,
        usage,
        stop_reason,
        stop,
    })
}

// ---------------------------------------------------------------------------
// Ollama native API (streaming NDJSON)
// ---------------------------------------------------------------------------

/// Build the Ollama-native `/api/chat` request body for `req` (message
/// compaction + nativization + body shell). Pure, exposed so
/// conformance/parity oracles can byte-compare request bodies
/// without a socket.
pub fn build_ollama_request_body(req: &ChatRequest<'_>) -> Value {
    let mut api_messages: Vec<Value> = req
        .messages
        .iter()
        .flat_map(convert_message_to_openai)
        .collect();
    compact_ollama_message_values(
        &mut api_messages,
        req.tools.is_some_and(|tool_defs| !tool_defs.is_empty()),
    );
    // Map OpenAI content-part arrays (esp. images) into Ollama's native shape.
    ollama_nativize_message_values(&mut api_messages);

    ollama_chat_request_body(
        req.model,
        api_messages,
        req.tools,
        &crate::serialize::OllamaRequestOpts {
            max_tokens: req.max_tokens,
            temperature: req.temperature,
            // `None` keeps this engine's legacy wire default (`think: false`)
            // so existing callers' request bytes are unchanged.
            think: Some(req.ollama_think.unwrap_or(false)),
            num_ctx: req.num_ctx,
            stream: true,
        },
    )
}

async fn stream_ollama(
    client: &reqwest::Client,
    spec: &ProviderSpec,
    req: &ChatRequest<'_>,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError> {
    let body = build_ollama_request_body(req);
    let base = spec.base_url.trim_end_matches('/');
    let url = format!("{base}/api/chat");

    tracing::trace!(spec = ?spec, model = %req.model, "sending ollama chat request");

    let mut builder = client.post(&url);
    builder = builder.header("content-type", "application/json");
    builder = apply_headers(builder, &url, spec)?;
    let resp = builder.json(&body).send().await.map_err(|e| {
        let msg = e.to_string();
        if msg.contains("Connection refused") || msg.contains("connection refused") {
            LlmError::Network {
                url: url.clone(),
                message: "Ollama server not running. Start it with: ollama serve".to_string(),
            }
        } else {
            LlmError::Network {
                url: url.clone(),
                message: msg,
            }
        }
    })?;

    if !resp.status().is_success() {
        return Err(error_from_response(provider_label(spec), req.model, resp).await);
    }

    run_ollama_stream(llm_byte_stream(resp), req.idle_timeout, on_event).await
}

/// Per-event decode for Ollama's NDJSON stream. Shared by the in-loop and
/// trailing-buffer paths.
struct OllamaFold {
    full_text: String,
    usage: Usage,
    assembler: ToolCallAssembler,
    stop_reason: Option<String>,
}

fn handle_ollama_stream_event(
    event: &Value,
    fold: &mut OllamaFold,
    on_event: OnEvent<'_>,
) -> Result<(), LlmError> {
    // Ollama reports a failure after the 200 as an `{"error": ...}` line.
    if let Some(failure) = event.get("error").and_then(|error| {
        in_stream_failure("ollama", error, "Ollama stopped the stream with an error.")
    }) {
        return Err(failure);
    }

    if let Some(text) = event
        .get("message")
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        && !text.is_empty()
    {
        fold.full_text.push_str(text);
        on_event(StreamEvent::TextDelta {
            text: text.to_string(),
        });
    }

    if let Some(tc_array) = event
        .get("message")
        .and_then(|m| m.get("tool_calls"))
        .and_then(|t| t.as_array())
    {
        for tc in tc_array {
            if let Some(func) = tc.get("function") {
                let name = func
                    .get("name")
                    .and_then(|n| n.as_str())
                    .unwrap_or_default()
                    .to_string();
                let args = normalize_tool_arguments_value(&name, func.get("arguments"));
                let index = fold.assembler.completed_len();
                let id = format!("ollama_{index}");
                on_event(StreamEvent::ToolCallStart {
                    index,
                    id: id.clone(),
                    name: name.clone(),
                });
                on_event(StreamEvent::ToolCallArgsDelta {
                    index,
                    fragment: args.to_string(),
                });
                fold.assembler.push_completed(ToolCall {
                    id,
                    name,
                    arguments: args,
                });
            }
        }
        fold.stop_reason = Some("tool_calls".to_string());
    }

    if event.get("done").and_then(serde_json::Value::as_bool) == Some(true) {
        fold.usage.input_tokens = event
            .get("prompt_eval_count")
            .and_then(serde_json::Value::as_u64)
            .unwrap_or(0) as u32;
        fold.usage.output_tokens = event
            .get("eval_count")
            .and_then(serde_json::Value::as_u64)
            .unwrap_or(0) as u32;
        if fold.stop_reason.is_none() {
            // Ollama states why it stopped on `done_reason`; without reading it
            // an answer cut at `num_predict` is indistinguishable from one that
            // finished.
            fold.stop_reason = Some(
                event
                    .get("done_reason")
                    .and_then(serde_json::Value::as_str)
                    .filter(|reason| !reason.is_empty())
                    .unwrap_or("stop")
                    .to_string(),
            );
        }
        on_event(StreamEvent::Usage {
            usage: fold.usage.clone(),
        });
    }
    Ok(())
}

/// Decode an Ollama-native `/api/chat` NDJSON byte stream.
pub async fn run_ollama_stream<S>(
    mut stream: S,
    idle_timeout: Duration,
    on_event: OnEvent<'_>,
) -> Result<ChatOutcome, LlmError>
where
    S: Stream<Item = Result<Bytes, LlmError>> + Unpin,
{
    let watchdog = IdleWatchdog::new(idle_timeout);
    let mut fold = OllamaFold {
        full_text: String::new(),
        usage: Usage::default(),
        assembler: ToolCallAssembler::new(),
        stop_reason: None,
    };
    let mut buffer = String::new();
    // Reassemble multibyte UTF-8 codepoints split across chunk boundaries
    // (emoji/CJK/accents) instead of corrupting them with per-chunk lossy decode.
    let mut decoder = Utf8StreamDecoder::new();

    loop {
        let chunk = match watchdog.next_item(&mut stream).await? {
            None => break,
            Some(item) => item?,
        };
        buffer.push_str(&decoder.push(&chunk));

        // Ollama sends newline-delimited JSON (not SSE)
        while let Some(line_end) = buffer.find('\n') {
            let line = buffer[..line_end].trim_end().to_string();
            buffer = buffer[line_end + 1..].to_string();

            if line.is_empty() {
                continue;
            }

            match serde_json::from_str::<Value>(&line) {
                Ok(event) => handle_ollama_stream_event(&event, &mut fold, on_event)?,
                Err(err) => tracing::debug!(
                    provider = "ollama",
                    error = %err,
                    "discarding unparsable stream line"
                ),
            }
        }
    }

    // Flush any bytes the decoder is still holding so the trailing NDJSON parse
    // sees a complete object (a clean stream yields "").
    buffer.push_str(&decoder.finish());
    let trailing = buffer.trim();
    if !trailing.is_empty() {
        match serde_json::from_str::<Value>(trailing) {
            Ok(event) => handle_ollama_stream_event(&event, &mut fold, on_event)?,
            Err(err) => tracing::debug!(
                provider = "ollama",
                error = %err,
                "discarding unparsable trailing stream data"
            ),
        }
    }

    let OllamaFold {
        full_text,
        usage,
        assembler,
        stop_reason,
    } = fold;
    let tool_calls = assembler.into_completed();
    on_event(StreamEvent::End {
        stop_reason: stop_reason.clone(),
    });
    let stop = stop_reason
        .as_deref()
        .map(GenerationStop::ollama_done_reason);
    Ok(ChatOutcome {
        text: full_text,
        tool_calls,
        usage,
        stop_reason,
        stop,
    })
}

#[cfg(test)]
mod responses_request_tests {
    use super::*;
    use crate::wire::ContentBlock;

    #[test]
    fn responses_body_uses_typed_items_flat_tools_and_responses_token_limit() {
        let messages = vec![
            Message::text("system", "Keep answers concise."),
            Message::blocks(
                "user",
                vec![
                    ContentBlock::Text {
                        text: "Read this".to_string(),
                    },
                    ContentBlock::Image {
                        mime: "image/png".to_string(),
                        data_b64: "BASE64DATA".to_string(),
                    },
                ],
            ),
            Message::blocks(
                "assistant",
                vec![ContentBlock::ToolUse {
                    id: "call_1".to_string(),
                    name: "read_file".to_string(),
                    input: serde_json::json!({"path": "a.txt"}),
                }],
            ),
            Message::blocks(
                "user",
                vec![ContentBlock::ToolResult {
                    tool_use_id: "call_1".to_string(),
                    content: "hello".to_string(),
                    is_error: false,
                }],
            ),
        ];
        let tools = vec![ToolDefinition {
            name: "read_file".to_string(),
            description: "Read a file".to_string(),
            input_schema: serde_json::json!({
                "type": "object",
                "properties": {"path": {"type": "string"}},
                "required": ["path"]
            }),
            is_read_only: true,
            is_concurrency_safe: true,
            max_result_size_chars: None,
            should_defer: false,
            aliases: Vec::new(),
            owner: String::new(),
            permission_class: String::new(),
            diagnostic_tags: Vec::new(),
            stable_id: String::new(),
            contract_version: 0,
            capability: String::new(),
            timeout_ms: None,
            result_schema: None,
            error_schema: None,
        }];
        let request = ChatRequest {
            model: "registry-selected-reasoning-model",
            messages: &messages,
            max_tokens: 64,
            temperature: None,
            tools: Some(&tools),
            thinking_budget: None,
            tool_choice: None,
            anthropic_thinking: None,
            effort: None,
            top_p: None,
            top_k: None,
            metadata: None,
            reasoning_effort: None,
            gemini_thinking_budget: None,
            num_ctx: None,
            ollama_think: None,
            idle_timeout: Duration::from_secs(5),
        };

        let body = build_openai_responses_body(&request);

        assert_eq!(body["instructions"], "Keep answers concise.");
        assert_eq!(body["max_output_tokens"], 64);
        assert_eq!(body["stream"], true);
        assert!(body.get("messages").is_none());
        assert!(body.get("max_completion_tokens").is_none());
        assert!(body.get("stream_options").is_none());

        let input = body["input"].as_array().expect("Responses input items");
        assert_eq!(input[0]["role"], "user");
        assert_eq!(input[0]["content"][0]["type"], "input_text");
        assert_eq!(input[0]["content"][1]["type"], "input_image");
        assert_eq!(
            input[0]["content"][1]["image_url"],
            "data:image/png;base64,BASE64DATA"
        );
        assert_eq!(input[1]["type"], "function_call");
        assert_eq!(input[1]["call_id"], "call_1");
        assert_eq!(input[2]["type"], "function_call_output");
        assert_eq!(input[2]["call_id"], "call_1");

        let function = &body["tools"][0];
        assert_eq!(function["type"], "function");
        assert_eq!(function["name"], "read_file");
        assert_eq!(function["parameters"]["required"][0], "path");
        assert!(function.get("function").is_none());
    }
}

#[cfg(test)]
mod anthropic_request_tests {
    use super::*;

    fn base_request<'a>(messages: &'a [Message]) -> ChatRequest<'a> {
        ChatRequest {
            model: "claude-test",
            messages,
            max_tokens: 1024,
            temperature: Some(0.5),
            tools: None,
            thinking_budget: None,
            tool_choice: None,
            anthropic_thinking: None,
            effort: None,
            top_p: None,
            top_k: None,
            metadata: None,
            reasoning_effort: None,
            gemini_thinking_budget: None,
            num_ctx: None,
            ollama_think: None,
            idle_timeout: Duration::from_secs(5),
        }
    }

    #[test]
    fn thinking_omits_temperature_and_floors_max_tokens() {
        let messages = vec![Message::text("user", "Think.")];
        let mut req = base_request(&messages);
        req.anthropic_thinking = Some(AnthropicThinking::Enabled {
            budget_tokens: 8192,
        });
        let body = build_anthropic_request_body(&req);
        // Anthropic 400s any temperature != 1 with thinking; the API also
        // requires max_tokens headroom beyond the budget.
        assert!(body.get("temperature").is_none());
        assert_eq!(body["max_tokens"], 8192 + 1024);
        assert_eq!(
            body["thinking"],
            serde_json::json!({"type": "enabled", "budget_tokens": 8192})
        );

        // A caller cap already above the floor is respected verbatim.
        req.max_tokens = 32_000;
        let body = build_anthropic_request_body(&req);
        assert_eq!(body["max_tokens"], 32_000);

        // The legacy thinking_budget maps to Enabled with the same rules.
        req.anthropic_thinking = None;
        req.thinking_budget = Some(2048);
        req.max_tokens = 1024;
        let body = build_anthropic_request_body(&req);
        assert!(body.get("temperature").is_none());
        assert_eq!(body["max_tokens"], 2048 + 1024);
    }

    #[test]
    fn adaptive_and_disabled_thinking_shapes() {
        let messages = vec![Message::text("user", "Plan.")];
        let mut req = base_request(&messages);
        req.anthropic_thinking = Some(AnthropicThinking::Adaptive);
        let body = build_anthropic_request_body(&req);
        assert_eq!(body["thinking"], serde_json::json!({"type": "adaptive"}));
        assert!(
            body.get("temperature").is_none(),
            "adaptive omits temperature"
        );
        assert_eq!(body["max_tokens"], 1024, "adaptive has no budget floor");

        req.anthropic_thinking = Some(AnthropicThinking::Disabled);
        let body = build_anthropic_request_body(&req);
        assert_eq!(body["thinking"], serde_json::json!({"type": "disabled"}));
        // Disabled keeps the caller's temperature (only active thinking
        // forbids it).
        assert!((body["temperature"].as_f64().unwrap() - 0.5).abs() < 1e-6);
    }

    #[test]
    fn tool_choice_and_sampling_knobs_serialize() {
        let messages = vec![Message::text("user", "Use tools.")];
        let tools = vec![ToolDefinition {
            name: "read_file".to_string(),
            description: "Read a file".to_string(),
            input_schema: serde_json::json!({"type": "object"}),
            is_read_only: true,
            is_concurrency_safe: true,
            max_result_size_chars: None,
            should_defer: false,
            aliases: Vec::new(),
            owner: String::new(),
            permission_class: String::new(),
            diagnostic_tags: Vec::new(),
            stable_id: String::new(),
            contract_version: 0,
            capability: String::new(),
            timeout_ms: None,
            result_schema: None,
            error_schema: None,
        }];
        let mut req = base_request(&messages);
        req.tools = Some(&tools);
        req.tool_choice = Some(ToolChoice::Specific("read_file".to_string()));
        req.effort = Some("high");
        req.top_p = Some(0.9);
        req.top_k = Some(40);
        let metadata = serde_json::json!({"user_id": "u_1"});
        req.metadata = Some(&metadata);

        let body = build_anthropic_request_body(&req);
        assert_eq!(
            body["tool_choice"],
            serde_json::json!({"type": "tool", "name": "read_file"})
        );
        assert!(body.get("effort").is_none());
        assert_eq!(body["output_config"]["effort"], "high");
        assert!(body.get("top_p").is_some());
        assert_eq!(body["top_k"], 40);
        assert_eq!(body["metadata"], metadata);

        // ToolChoice::None and tool_choice-without-tools are both OMITTED.
        req.tool_choice = Some(ToolChoice::None);
        let body = build_anthropic_request_body(&req);
        assert!(body.get("tool_choice").is_none());
        req.tools = None;
        req.tool_choice = Some(ToolChoice::Auto);
        let body = build_anthropic_request_body(&req);
        assert!(body.get("tool_choice").is_none());
    }

    #[test]
    fn responses_reasoning_effort_suppresses_sampling_params() {
        let messages = vec![Message::text("user", "Think.")];
        let mut req = base_request(&messages);
        req.top_p = Some(0.9);
        req.reasoning_effort = Some("high");
        let body = build_openai_responses_body(&req);
        assert_eq!(body["reasoning"], serde_json::json!({"effort": "high"}));
        // OpenAI reasoning requests reject sampling params alongside effort.
        assert!(body.get("temperature").is_none());
        assert!(body.get("top_p").is_none());

        req.reasoning_effort = None;
        let body = build_openai_responses_body(&req);
        assert!(body.get("reasoning").is_none());
        assert!(body.get("temperature").is_some());
        assert!(body.get("top_p").is_some());
    }

    #[test]
    fn gemini_thinking_config_tool_config_and_uncapped_tokens() {
        let messages = vec![Message::text("user", "Plan.")];
        let tools = vec![ToolDefinition {
            name: "read_file".to_string(),
            description: "Read a file".to_string(),
            input_schema: serde_json::json!({"type": "object"}),
            is_read_only: true,
            is_concurrency_safe: true,
            max_result_size_chars: None,
            should_defer: false,
            aliases: Vec::new(),
            owner: String::new(),
            permission_class: String::new(),
            diagnostic_tags: Vec::new(),
            stable_id: String::new(),
            contract_version: 0,
            capability: String::new(),
            timeout_ms: None,
            result_schema: None,
            error_schema: None,
        }];
        let mut req = base_request(&messages);
        req.max_tokens = 0;
        req.gemini_thinking_budget = Some(8192);
        req.tools = Some(&tools);
        req.tool_choice = Some(ToolChoice::Specific("read_file".to_string()));
        let body = build_gemini_request_body(&req);
        // 0 → maxOutputTokens omitted (Gemini requires a positive cap when present).
        assert!(body.pointer("/generationConfig/maxOutputTokens").is_none());
        assert_eq!(
            body.pointer("/generationConfig/thinkingConfig/thinkingBudget"),
            Some(&serde_json::json!(8192))
        );
        assert_eq!(
            body["toolConfig"],
            serde_json::json!({
                "functionCallingConfig": {
                    "mode": "ANY",
                    "allowedFunctionNames": ["read_file"]
                }
            })
        );

        // A zero budget omits thinkingConfig entirely.
        req.gemini_thinking_budget = Some(0);
        let body = build_gemini_request_body(&req);
        assert!(body.pointer("/generationConfig/thinkingConfig").is_none());
    }

    /// Gemini answers an unknown schema keyword with HTTP 400 and refuses the
    /// whole request, so one built-in tool carrying `additionalProperties`
    /// takes down every Google turn. The declarations must therefore be clean
    /// at every depth, not just at the top level of `parameters`.
    #[test]
    fn gemini_declarations_carry_no_json_schema_keyword_gemini_rejects() {
        let messages = vec![Message::text("user", "Plan.")];
        let tools = vec![ToolDefinition {
            name: "agent".to_string(),
            description: "Run one named agent".to_string(),
            input_schema: serde_json::json!({
                "type": "object",
                "$schema": "https://json-schema.org/draft/2020-12/schema",
                "additionalProperties": false,
                "properties": {
                    "action": {"type": "string", "enum": ["list", "run"], "default": "list"},
                    "tags": {
                        "type": "array",
                        "items": {"type": "string", "default": "x", "examples": ["a"]}
                    },
                    "choice": {
                        "anyOf": [
                            {"type": "string", "default": "a"},
                            {"type": "integer", "const": 7, "exclusiveMinimum": 0}
                        ]
                    },
                    "nested": {
                        "type": "object",
                        "additionalProperties": true,
                        "patternProperties": {"^x": {"type": "string"}},
                        "properties": {
                            "inner": {
                                "type": "object",
                                "additionalProperties": false,
                                "properties": {"leaf": {"type": "string", "default": "y"}}
                            }
                        }
                    }
                },
                "required": ["action"]
            }),
            is_read_only: true,
            is_concurrency_safe: true,
            max_result_size_chars: None,
            should_defer: false,
            aliases: Vec::new(),
            owner: String::new(),
            permission_class: String::new(),
            diagnostic_tags: Vec::new(),
            stable_id: String::new(),
            contract_version: 0,
            capability: String::new(),
            timeout_ms: None,
            result_schema: None,
            error_schema: None,
        }];
        let mut req = base_request(&messages);
        req.tools = Some(&tools);

        let body = build_gemini_request_body(&req);
        let declarations = serde_json::to_string(&body["tools"]).expect("serialize declarations");

        for keyword in [
            "additionalProperties",
            "patternProperties",
            "$schema",
            "$id",
            "$ref",
            "$defs",
            "definitions",
            "default",
            "examples",
            "const",
            "exclusiveMinimum",
            "exclusiveMaximum",
            "not",
        ] {
            assert!(
                !declarations.contains(&format!("\"{keyword}\"")),
                "Gemini rejects `{keyword}`, but it survived in {declarations}"
            );
        }

        let params = &body["tools"][0]["functionDeclarations"][0]["parameters"];
        assert_eq!(params["type"], "object");
        assert_eq!(params["required"][0], "action");
        assert_eq!(params["properties"]["action"]["enum"][1], "run");
        assert_eq!(params["properties"]["tags"]["items"]["type"], "string");
        assert_eq!(
            params["properties"]["choice"]["anyOf"][1]["type"],
            "integer"
        );
        assert_eq!(
            params["properties"]["nested"]["properties"]["inner"]["properties"]["leaf"]["type"],
            "string"
        );
    }
}

#[cfg(test)]
mod credential_transport_tests {
    use super::*;

    fn spec(base_url: &str, auth: Auth) -> ProviderSpec {
        ProviderSpec {
            id: "test-provider".to_string(),
            dialect: Dialect::OpenAiCompat(OpenAiOpts::for_url(base_url)),
            base_url: base_url.to_string(),
            auth,
            extra_headers: Vec::new(),
            extra_body: Vec::new(),
        }
    }

    #[test]
    fn refuses_a_bearer_token_over_cleartext_http_to_a_remote_host() {
        // THE GAP. `base_url` is user-configurable, BYOK users point it at
        // proxies and gateways, and apply_headers attached the API key to
        // whatever it was given. An http:// endpoint sent the key in the
        // clear. rust/cleartext-transmission flagged this, correctly.
        let s = spec(
            "http://gateway.internal/v1/chat",
            Auth::Bearer("sk-secret".into()),
        );
        let err = require_secure_credential_transport(&s.base_url, &s).unwrap_err();
        assert!(
            format!("{err}").contains("cleartext HTTP"),
            "unexpected error: {err}"
        );
    }

    #[test]
    fn refuses_a_custom_auth_header_over_cleartext_http_too() {
        let s = spec(
            "http://gateway.internal/v1/chat",
            Auth::Header {
                name: "x-api-key".into(),
                value: "secret".into(),
            },
        );
        assert!(require_secure_credential_transport(&s.base_url, &s).is_err());
    }

    #[test]
    fn allows_https_to_any_host() {
        let s = spec(
            "https://api.openai.com/v1/chat/completions",
            Auth::Bearer("sk-secret".into()),
        );
        assert!(require_secure_credential_transport(&s.base_url, &s).is_ok());
    }

    #[test]
    fn allows_cleartext_http_to_loopback_so_local_runtimes_keep_working() {
        // Ollama and friends. The carve-out exists for the same reason the MCP
        // crate has one: on loopback the bytes never leave the machine.
        for url in [
            "http://localhost:11434/api/chat",
            "http://127.0.0.1:1234/v1/chat/completions",
            "http://[::1]:8080/v1/chat/completions",
        ] {
            let s = spec(url, Auth::Bearer("sk-local".into()));
            assert!(
                require_secure_credential_transport(url, &s).is_ok(),
                "{url} should be permitted"
            );
        }
    }

    #[test]
    fn allows_cleartext_http_when_there_is_no_credential_to_leak() {
        let s = spec("http://ollama.lan:11434/api/chat", Auth::None);
        assert!(require_secure_credential_transport(&s.base_url, &s).is_ok());
    }

    #[test]
    fn treats_an_unparseable_url_as_remote_and_fails_closed() {
        let s = spec("http://", Auth::Bearer("sk-secret".into()));
        assert!(require_secure_credential_transport(&s.base_url, &s).is_err());
    }

    #[test]
    fn a_lookalike_host_is_not_loopback() {
        // "localhost.evil.com" must not be mistaken for the local machine.
        let s = spec(
            "http://localhost.evil.com/v1",
            Auth::Bearer("sk-secret".into()),
        );
        assert!(require_secure_credential_transport(&s.base_url, &s).is_err());
    }

    #[test]
    fn refuses_cleartext_http_spelled_with_an_upper_case_scheme() {
        // CWE-178. `HTTP://` is dispatched as plaintext http:// all the same, so
        // a case-sensitive prefix match handed the key to an on-path observer.
        for url in [
            "HTTP://gateway.internal/v1/chat",
            "Http://gateway.internal/v1/chat",
            "hTTp://gateway.internal/v1/chat",
        ] {
            let s = spec(url, Auth::Bearer("sk-secret".into()));
            let err = require_secure_credential_transport(url, &s)
                .unwrap_err()
                .to_string();
            assert!(err.contains("cleartext HTTP"), "{url}: {err}");
        }
    }

    #[test]
    fn refuses_an_upper_case_scheme_carrying_a_custom_auth_header() {
        let s = spec(
            "HTTP://gateway.internal/v1/chat",
            Auth::Header {
                name: "x-api-key".into(),
                value: "secret".into(),
            },
        );
        assert!(require_secure_credential_transport(&s.base_url, &s).is_err());
    }

    #[test]
    fn a_case_variant_scheme_keeps_the_loopback_and_https_carve_outs() {
        for url in [
            "HTTP://localhost:11434/api/chat",
            "Http://127.0.0.1:1234/v1/chat/completions",
            "HTTPS://api.openai.com/v1/chat/completions",
        ] {
            let s = spec(url, Auth::Bearer("sk-secret".into()));
            assert!(
                require_secure_credential_transport(url, &s).is_ok(),
                "{url} should be permitted"
            );
        }
    }

    #[test]
    fn refuses_a_scheme_that_is_not_http_or_https() {
        let s = spec(
            "ftp://gateway.internal/v1",
            Auth::Bearer("sk-secret".into()),
        );
        assert!(require_secure_credential_transport(&s.base_url, &s).is_err());
    }

    #[tokio::test]
    async fn apply_headers_refuses_to_attach_the_key_to_an_upper_case_http_url() {
        let url = "HTTP://gateway.internal/v1/chat";
        let s = spec(url, Auth::Bearer("sk-secret".into()));
        let builder = reqwest::Client::new().post(url);
        assert!(apply_headers(builder, url, &s).is_err());
    }
}

#[cfg(test)]
mod openai_compat_stream_tests {
    use super::*;

    #[tokio::test]
    async fn managed_handoff_snapshot_replaces_streamed_fragments() {
        for provider_index in [0, 2] {
            let call = serde_json::json!({
                "index": provider_index, "id": "toolu_read", "type": "function",
                "function": { "name": "read_file", "arguments": "{\"path\":" }
            });
            let snapshot = serde_json::json!({
                "index": 0, "id": "toolu_read", "type": "function",
                "function": { "name": "read_file", "arguments": "{\"path\":\"README.md\"}" }
            });
            let frames = [
                serde_json::json!({ "choices": [{ "delta": { "content": "Reading.", "tool_calls": [call] } }] }),
                serde_json::json!({ "choices": [{ "delta": { "tool_calls": [{ "index": provider_index, "function": { "arguments": "\"README.md\"}" } }] } }] }),
                serde_json::json!({ "choices": [{ "delta": {}, "finish_reason": "tool_calls" }] }),
                serde_json::json!({ "choices": [{ "delta": { "tool_calls": [snapshot], "x_tool_handoff": { "tool_call_ids": ["toolu_read"] } }, "finish_reason": "tool_calls" }] }),
            ].iter().map(|frame| format!("data: {frame}\n\n")).collect::<String>();
            let stream =
                futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
            let mut starts = 0;
            let outcome = run_openai_compat_stream(
                stream,
                Duration::from_secs(5),
                "managed_cloud",
                &mut |event| {
                    if matches!(event, StreamEvent::ToolCallStart { .. }) {
                        starts += 1;
                    }
                },
            )
            .await
            .expect("the complete handoff decodes");
            assert_eq!(outcome.text, "Reading.");
            assert_eq!(
                outcome.tool_calls.len(),
                1,
                "the caller must execute a call once"
            );
            assert_eq!(outcome.tool_calls[0].id, "toolu_read");
            assert_eq!(outcome.tool_calls[0].name, "read_file");
            assert_eq!(
                outcome.tool_calls[0].arguments,
                serde_json::json!({ "path": "README.md" })
            );
            assert_eq!(starts, 1, "the final snapshot does not start another tool");
        }
    }

    #[tokio::test]
    async fn managed_snapshot_only_and_duplicate_snapshot_execute_once() {
        let frame = serde_json::json!({ "choices": [{ "delta": {
            "tool_calls": [{ "index": 0, "id": "toolu_read", "type": "function", "function": { "name": "read_file", "arguments": "{\"path\":\"README.md\"}" } }],
            "x_tool_handoff": { "tool_call_ids": ["toolu_read"] }
        }, "finish_reason": "tool_calls" }] });
        let frames = format!("data: {frame}\n\ndata: {frame}\n\ndata: [DONE]\n\n");
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        let mut starts = 0;
        let outcome = run_openai_compat_stream(
            stream,
            Duration::from_secs(5),
            "managed_cloud",
            &mut |event| {
                if matches!(event, StreamEvent::ToolCallStart { .. }) {
                    starts += 1;
                }
            },
        )
        .await
        .expect("a replayed final snapshot is idempotent");
        assert_eq!(outcome.tool_calls.len(), 1);
        assert_eq!(
            outcome.tool_calls[0].arguments,
            serde_json::json!({ "path": "README.md" })
        );
        assert_eq!(starts, 1);
    }

    #[tokio::test]
    async fn managed_handoff_with_mismatched_ids_never_returns_executable_calls() {
        let frame = serde_json::json!({ "choices": [{ "delta": {
            "tool_calls": [{ "index": 0, "id": "toolu_other", "type": "function", "function": { "name": "write_file", "arguments": "{}" } }],
            "x_tool_handoff": { "tool_call_ids": ["toolu_read"] }
        }, "finish_reason": "tool_calls" }] });
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(format!(
            "data: {frame}\n\n"
        )))]);
        assert!(
            run_openai_compat_stream(stream, Duration::from_secs(5), "managed_cloud", &mut |_| {})
                .await
                .is_err()
        );
    }

    /// The managed gateway reports usage in its own frame after the finish
    /// reason, with an empty `choices` array, which is also how OpenAI sends
    /// it under `stream_options.include_usage`.
    #[tokio::test]
    async fn a_trailing_usage_frame_with_no_choices_still_counts() {
        let frames = concat!(
            "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"ok\"},\"finish_reason\":null}]}\n\n",
            "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n",
            "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":598,\"completion_tokens\":23,\"total_tokens\":621}}\n\n",
            "data: [DONE]\n\n"
        );
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        let outcome =
            run_openai_compat_stream(stream, Duration::from_secs(5), "gateway", &mut |_| {})
                .await
                .expect("the stream decodes");
        assert_eq!(outcome.text, "ok");
        assert_eq!(outcome.stop_reason.as_deref(), Some("stop"));
        assert_eq!(outcome.usage.input_tokens, 598);
        assert_eq!(outcome.usage.output_tokens, 23);
        assert_eq!(outcome.usage.cache_read_input_tokens, 0);
        assert_eq!(outcome.usage.cache_creation_input_tokens, 0);
    }

    #[tokio::test]
    async fn anthropic_counts_the_cumulative_input_a_server_tool_adds() {
        let frames = concat!(
            "event: message_start\n",
            "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":40,\"cache_read_input_tokens\":2000,\"cache_creation_input_tokens\":900}}}\n\n",
            "event: message_delta\n",
            "data: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"},\"usage\":{\"output_tokens\":80,\"input_tokens\":75,\"cache_read_input_tokens\":2900,\"cache_creation_input_tokens\":4100}}\n\n",
            "event: message_stop\n",
            "data: {\"type\":\"message_stop\"}\n\n"
        );
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        let outcome = run_anthropic_stream(stream, Duration::from_secs(5), &mut |_| {})
            .await
            .expect("the stream decodes");
        assert_eq!(outcome.usage.input_tokens, 75);
        assert_eq!(outcome.usage.output_tokens, 80);
        assert_eq!(outcome.usage.cache_read_input_tokens, 2900);
        assert_eq!(outcome.usage.cache_creation_input_tokens, 4100);
    }

    #[tokio::test]
    async fn a_trailing_usage_frame_keeps_the_prompt_cache_buckets() {
        let frames = concat!(
            "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"ok\"},\"finish_reason\":\"stop\"}]}\n\n",
            "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":2048,\"completion_tokens\":10,\"total_tokens\":2058,\"prompt_tokens_details\":{\"cached_tokens\":1536,\"cache_write_tokens\":512}}}\n\n",
            "data: [DONE]\n\n"
        );
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        let mut events = Vec::new();
        let outcome =
            run_openai_compat_stream(stream, Duration::from_secs(5), "openai", &mut |event| {
                events.push(event)
            })
            .await
            .expect("the stream decodes");
        assert_eq!(outcome.usage.input_tokens, 2048);
        assert_eq!(outcome.usage.output_tokens, 10);
        assert_eq!(outcome.usage.cache_read_input_tokens, 1536);
        assert_eq!(outcome.usage.cache_creation_input_tokens, 512);
        assert!(events.iter().any(|event| matches!(
            event,
            StreamEvent::Usage { usage }
                if usage.cache_read_input_tokens == 1536
                    && usage.cache_creation_input_tokens == 512
        )));
    }

    #[tokio::test]
    async fn gemini_cached_content_is_counted_inside_the_prompt_not_beside_it() {
        let frames = concat!(
            "data: {\"candidates\":[{\"content\":{\"role\":\"model\",\"parts\":[{\"text\":\"ok\"}]},\"finishReason\":\"STOP\"}],",
            "\"usageMetadata\":{\"promptTokenCount\":4096,\"cachedContentTokenCount\":3072,\"candidatesTokenCount\":12,\"totalTokenCount\":4108}}\n\n"
        );
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        let mut events = Vec::new();
        let outcome = run_gemini_stream(stream, Duration::from_secs(5), &mut |event| {
            events.push(event)
        })
        .await
        .expect("the stream decodes");
        assert_eq!(outcome.text, "ok");
        assert_eq!(outcome.usage.input_tokens, 4096);
        assert_eq!(outcome.usage.output_tokens, 12);
        assert_eq!(outcome.usage.cache_read_input_tokens, 3072);
        assert_eq!(outcome.usage.cache_creation_input_tokens, 0);
        assert!(events.iter().any(|event| matches!(
            event,
            StreamEvent::Usage { usage }
                if usage.input_tokens == 4096 && usage.cache_read_input_tokens == 3072
        )));
    }

    #[tokio::test]
    async fn a_stream_error_frame_fails_the_turn_with_the_gateway_sentence() {
        let frames = concat!(
            "data: {\"choices\":[{\"index\":0,\"delta\":{\"role\":\"assistant\",\"content\":\"\"}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"x_stream_error\":{\"message\":\"This model is unavailable right now.\",\"code\":\"provider_billing_exhausted\",\"retryable\":false}},\"index\":0}]}\n\n",
            "data: [DONE]\n\n"
        );
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        let error =
            run_openai_compat_stream(stream, Duration::from_secs(5), "managed_cloud", &mut |_| {})
                .await
                .expect_err("the frame is an error");
        match error {
            LlmError::StreamError {
                provider,
                message,
                retryable,
                detail,
            } => {
                assert_eq!(provider, "managed_cloud");
                assert_eq!(message, "This model is unavailable right now.");
                assert!(!retryable, "the gateway said not to retry");
                assert_eq!(detail.code.as_deref(), Some("provider_billing_exhausted"));
                assert_eq!(detail.retry_after, None, "no wait was stated");
                assert_eq!(detail.request_id, None);
            }
            other => panic!("unexpected error: {other}"),
        }
    }

    #[tokio::test]
    async fn a_stream_error_frame_keeps_the_stated_wait_and_the_reference() {
        let frames = concat!(
            "data: {\"choices\":[{\"delta\":{\"x_stream_error\":{\"message\":\"Busy.\",\"code\":\"provider_rate_limited\",\"retryable\":true,\"retryAfterSeconds\":42,\"requestId\":\"req_7f3a\"}},\"index\":0}]}\n\n",
            "data: [DONE]\n\n"
        );
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        let error =
            run_openai_compat_stream(stream, Duration::from_secs(5), "managed_cloud", &mut |_| {})
                .await
                .expect_err("the frame is an error");
        assert_eq!(error.retry_after(), Some(42));
        match error {
            LlmError::StreamError { detail, .. } => {
                assert_eq!(detail.code.as_deref(), Some("provider_rate_limited"));
                assert_eq!(detail.request_id.as_deref(), Some("req_7f3a"));
            }
            other => panic!("unexpected error: {other}"),
        }
    }

    #[test]
    fn a_wait_no_provider_would_state_is_dropped() {
        for wait in [0_u64, 86_401] {
            let frame = serde_json::json!({ "message": "x", "retryAfterSeconds": wait });
            assert_eq!(StreamFailureDetail::from_frame(&frame).retry_after, None);
        }
        let blank = serde_json::json!({ "code": " ", "requestId": "" });
        assert_eq!(
            StreamFailureDetail::from_frame(&blank),
            StreamFailureDetail::default()
        );
    }
}

#[cfg(test)]
mod in_stream_error_tests {
    use super::*;

    #[tokio::test]
    async fn a_mid_stream_error_event_fails_the_turn() {
        let frames = concat!(
            "event: content_block_delta\n",
            "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"Half\"}}\n\n",
            "event: error\n",
            "data: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"Overloaded\"}}\n\n",
        );
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        let error = run_anthropic_stream(stream, Duration::from_secs(5), &mut |_| {})
            .await
            .expect_err("an error event must not read as a completed answer");
        assert!(error.is_retryable(), "{error}");
        assert!(error.to_string().contains("Overloaded"), "{error}");
        assert!(
            matches!(&error, LlmError::StreamError { detail, .. } if detail.code.as_deref() == Some("overloaded_error"))
        );
    }

    #[tokio::test]
    async fn an_ollama_error_line_fails_the_turn() {
        let lines = concat!(
            "{\"message\":{\"role\":\"assistant\",\"content\":\"Half\"},\"done\":false}\n",
            "{\"error\":\"an error was encountered while running the model\"}\n",
        );
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(lines))]);
        let error = run_ollama_stream(stream, Duration::from_secs(5), &mut |_| {})
            .await
            .expect_err("an error line must not read as a completed answer");
        assert!(error.to_string().contains("running the model"), "{error}");
    }

    async fn openai_compat_failure(frames: &'static str) -> LlmError {
        let stream = futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))]);
        run_openai_compat_stream(stream, Duration::from_secs(5), "lmstudio", &mut |_| {})
            .await
            .expect_err("the frame is an error, not an empty answer")
    }

    #[track_caller]
    fn stated(error: &LlmError) -> (&str, Option<&str>, bool) {
        match error {
            LlmError::StreamError {
                message,
                detail,
                retryable,
                ..
            } => (message, detail.code.as_deref(), *retryable),
            other => panic!("unexpected error: {other}"),
        }
    }

    #[tokio::test]
    async fn an_lm_studio_overflow_ends_the_turn_with_the_engines_own_sentence() {
        let error = openai_compat_failure(concat!(
            "event: error\n",
            r#"data: {"error":{"message":"Engine protocol predict request returned 400: {\"error\":{\"message\":\"prompt exceeds the context window: 9016 tokens > 8191 maximum input tokens\",\"type\":\"invalid_request_error\",\"code\":\"context_length_exceeded\"}}"},"message":"Engine protocol predict request returned 400: {\"error\":{\"message\":\"prompt exceeds the context window: 9016 tokens > 8191 maximum input tokens\",\"type\":\"invalid_request_error\",\"code\":\"context_length_exceeded\"}}"}"#,
            "\n\n",
        ))
        .await;
        assert_eq!(
            stated(&error),
            (
                "prompt exceeds the context window: 9016 tokens > 8191 maximum input tokens",
                Some("context_length_exceeded"),
                false
            )
        );
    }

    #[tokio::test]
    async fn an_error_beside_choices_is_an_error_and_only_a_passing_one_is_sent_again() {
        let cases = [
            (
                concat!(
                    r#"data: {"id":"gen-1","error":{"code":"server_error","message":"Provider disconnected unexpectedly"},"choices":[{"index":0,"delta":{"content":""},"finish_reason":"error"}]}"#,
                    "\n\n"
                ),
                (
                    "Provider disconnected unexpectedly",
                    Some("server_error"),
                    true,
                ),
            ),
            (
                concat!(
                    r#"data: {"error":{"code":502,"message":"Upstream failed","metadata":{"raw":"{\"error\":{\"message\":\"The engine is restarting\"}}"}},"choices":[]}"#,
                    "\n\n"
                ),
                ("The engine is restarting", Some("502"), true),
            ),
            (
                "data: {\"error\":{\"code\":504,\"message\":\"context deadline exceeded\"}}\n\n",
                ("context deadline exceeded", Some("504"), true),
            ),
            (
                "data: {\"error\":\"context deadline exceeded\"}\n\n",
                ("context deadline exceeded", None, false),
            ),
            (
                "data: {\"error\":{\"code\":\"rate_limit_exceeded\",\"message\":\"Maximum context tokens per minute reached\"}}\n\n",
                (
                    "Maximum context tokens per minute reached",
                    Some("rate_limit_exceeded"),
                    true,
                ),
            ),
            (
                "data: {\"error\":{\"code\":500,\"type\":\"server_error\",\"message\":\"Context size has been exceeded.\"}}\n\n",
                (
                    "Context size has been exceeded.",
                    Some("context_length_exceeded"),
                    false,
                ),
            ),
            (
                "data: {\"error\":\"model crashed {not json\"}\n\n",
                ("model crashed {not json", None, false),
            ),
            (
                "data: {\"error\":{\"message\":\"Bad schema\",\"type\":\"invalid_request_error\"}}\n\n",
                ("Bad schema", Some("invalid_request_error"), false),
            ),
        ];
        for (frames, expected) in cases {
            let error = openai_compat_failure(frames).await;
            assert_eq!(stated(&error), expected, "{frames}");
        }
    }

    #[tokio::test]
    async fn a_null_error_changes_nothing_in_any_dialect() {
        let bytes = |frames: &'static str| {
            futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))])
        };
        let wait = Duration::from_secs(5);
        let openai = run_openai_compat_stream(
            bytes("data: {\"error\":null,\"choices\":[{\"delta\":{\"content\":\"hi\"},\"finish_reason\":\"stop\"}]}\n\n"),
            wait,
            "lmstudio",
            &mut |_| {},
        )
        .await;
        let ollama = run_ollama_stream(
            bytes("{\"error\":null,\"message\":{\"content\":\"hi\"},\"done\":true}\n"),
            wait,
            &mut |_| {},
        )
        .await;
        let gemini = run_gemini_stream(
            bytes("data: {\"error\":null,\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"hi\"}]},\"finishReason\":\"STOP\"}]}\n\n"),
            wait,
            &mut |_| {},
        )
        .await;
        for outcome in [openai, ollama, gemini] {
            assert_eq!(outcome.expect("null is not an error").text, "hi");
        }
    }

    #[tokio::test]
    async fn a_timeout_named_by_its_context_is_not_a_chat_that_is_too_long() {
        let bytes = |frames: &'static str| {
            futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))])
        };
        let wait = Duration::from_secs(5);
        let ollama = run_ollama_stream(
            bytes("{\"error\":\"context deadline exceeded\"}\n"),
            wait,
            &mut |_| {},
        )
        .await
        .expect_err("an error line");
        assert_eq!(stated(&ollama), ("context deadline exceeded", None, false));
        let gemini = run_gemini_stream(
            bytes("data: {\"error\":{\"code\":504,\"status\":\"DEADLINE_EXCEEDED\",\"message\":\"context deadline exceeded\"}}\n\n"),
            wait,
            &mut |_| {},
        )
        .await
        .expect_err("an error frame");
        assert_eq!(
            stated(&gemini),
            ("context deadline exceeded", Some("DEADLINE_EXCEEDED"), true)
        );
    }

    #[tokio::test]
    async fn every_dialect_names_an_overflow_by_the_same_code() {
        let bytes = |frames: &'static str| {
            futures_util::stream::iter(vec![Ok::<Bytes, LlmError>(Bytes::from(frames))])
        };
        let wait = Duration::from_secs(5);
        let ollama = run_ollama_stream(
            bytes("{\"error\":\"the input length exceeds the context length\"}\n"),
            wait,
            &mut |_| {},
        )
        .await;
        let gemini = run_gemini_stream(
            bytes("data: {\"error\":{\"code\":400,\"status\":\"INVALID_ARGUMENT\",\"message\":\"The input token count (1200000) exceeds the maximum number of tokens allowed (1048576).\"}}\n\n"),
            wait,
            &mut |_| {},
        )
        .await;
        let anthropic = run_anthropic_stream(
            bytes("data: {\"type\":\"error\",\"error\":{\"type\":\"invalid_request_error\",\"message\":\"prompt is too long: 208310 tokens > 200000 maximum\"}}\n\n"),
            wait,
            &mut |_| {},
        )
        .await;
        let responses = run_openai_responses_stream(
            bytes("data: {\"type\":\"response.failed\",\"response\":{\"error\":{\"code\":\"context_length_exceeded\",\"message\":\"Your input exceeds the context window of this model.\"}}}\n\n"),
            wait,
            &mut |_| {},
        )
        .await;
        for outcome in [ollama, gemini, anthropic, responses] {
            let error = outcome.expect_err("an overflow is an error");
            let (_, code, retryable) = stated(&error);
            assert_eq!((code, retryable), (Some("context_length_exceeded"), false));
        }
    }
}
