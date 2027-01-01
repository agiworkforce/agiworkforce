//! Live AGI Workforce managed-gateway model discovery.
//!
//! The bundled catalog remains the offline metadata source, while the gateway's
//! OpenAI-compatible `/models` endpoint is authoritative for the models visible
//! to the signed-in account. Responses are additionally filtered through the
//! CLI developer-surface tier policy before they are exposed in the TUI.

use std::collections::HashSet;
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{Context, Result};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};

use crate::model_catalog::Model;
use crate::tier_cache::{UnrecognisedPlan, UserTier};

const FETCH_TIMEOUT: Duration = Duration::from_secs(12);
const MAX_RESPONSE_BYTES: usize = 1_048_576;
const MAX_MODELS: usize = 512;
const INSUFFICIENT_SCOPE_CODE: &str = "insufficient_scope";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GatewayModel {
    pub id: String,
    #[serde(default)]
    pub owned_by: String,
    #[serde(default)]
    pub tier: String,
    #[serde(default)]
    pub context_window: usize,
    #[serde(default, rename = "max_output")]
    pub max_output_tokens: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RoutingProfileOption {
    pub id: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GatewayCatalog {
    #[serde(skip)]
    cache_owner: Option<String>,
    pub user_tier: String,
    pub authenticated: bool,
    pub models: Vec<GatewayModel>,
    #[serde(default)]
    pub temporarily_unavailable: Vec<String>,
    #[serde(default)]
    pub routing_profiles: Vec<RoutingProfileOption>,
}

#[derive(Debug, Deserialize)]
struct ModelsResponse {
    object: String,
    data: Vec<GatewayModel>,
    x_agi_workforce: GatewayMetadata,
}

#[derive(Debug, Deserialize)]
struct GatewayMetadata {
    user_tier: String,
    #[serde(default)]
    temporarily_unavailable: Vec<String>,
    #[serde(default)]
    routing_profiles: Vec<RoutingProfileOption>,
}

fn models_endpoint(raw_base: &str) -> Result<String> {
    let base = crate::tier_cache::resolve_agi_api_base(raw_base).ok_or_else(|| {
        anyhow::anyhow!("managed model discovery requires a trusted AGI Workforce HTTPS host")
    })?;
    Ok(if base.ends_with("/api") {
        format!("{base}/llm/v1/models")
    } else {
        format!("{base}/api/llm/v1/models")
    })
}

fn refusal_message(status: u16, body: &serde_json::Value) -> String {
    if status == 503 {
        return "managed model discovery is temporarily unavailable (HTTP 503); try again in a few seconds"
            .to_string();
    }
    let error = body.get("error");
    let code = error
        .and_then(|error| error.get("code"))
        .and_then(serde_json::Value::as_str)
        .unwrap_or("");
    if code.eq_ignore_ascii_case(INSUFFICIENT_SCOPE_CODE) {
        return "managed model discovery credential lacks the models:read scope (HTTP 403)"
            .to_string();
    }
    error
        .and_then(|error| error.get("message"))
        .and_then(serde_json::Value::as_str)
        .map(|message| {
            crate::approval_audit::sanitize_field(message)
                .trim()
                .to_string()
        })
        .filter(|message| !message.is_empty())
        .unwrap_or_else(|| {
            format!(
                "managed model discovery was refused (HTTP {status}); sign in on the web to see why"
            )
        })
}

async fn fetch_from_endpoint(
    client: &reqwest::Client,
    endpoint: &str,
    jwt: Option<&str>,
) -> Result<GatewayCatalog> {
    let mut request = client
        .get(endpoint)
        .header("Accept", "application/json")
        .header("X-Requested-With", "XMLHttpRequest");
    if let Some(jwt) = jwt.filter(|token| !token.is_empty()) {
        request = request.header("Authorization", format!("Bearer {jwt}"));
    }

    let response = request
        .send()
        .await
        .context("managed model discovery request failed")?;
    let status = response.status();
    if status.as_u16() == 401 {
        anyhow::bail!(
            "managed model discovery rejected the saved credential (HTTP 401); run `agi login`"
        );
    }
    if matches!(status.as_u16(), 403 | 503) {
        let body: serde_json::Value = response.json().await.unwrap_or_default();
        if status.as_u16() == 403 {
            // The account itself is refused: its heading and the page that
            // resolves it, not only the sentence a missing scope also sends.
            if let Some(refusal) = crate::account_refusal::AccountRefusal::from_api_value(&body) {
                return Err(crate::errors::CliError::account_unavailable(refusal).into());
            }
        }
        let refusal = refusal_message(status.as_u16(), &body);
        anyhow::bail!("{refusal}");
    }
    if !status.is_success() {
        anyhow::bail!("managed model discovery returned HTTP {}", status.as_u16());
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_RESPONSE_BYTES as u64)
    {
        anyhow::bail!("managed model discovery response exceeded {MAX_RESPONSE_BYTES} bytes");
    }

    let mut bytes = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.context("failed to read managed model discovery response")?;
        if bytes.len().saturating_add(chunk.len()) > MAX_RESPONSE_BYTES {
            anyhow::bail!("managed model discovery response exceeded {MAX_RESPONSE_BYTES} bytes");
        }
        bytes.extend_from_slice(&chunk);
    }
    let mut payload: ModelsResponse = serde_json::from_slice(&bytes)
        .context("managed model discovery returned an invalid response")?;
    if payload.object != "list" {
        anyhow::bail!(
            "managed model discovery returned object '{}', expected 'list'",
            payload.object
        );
    }
    if payload.data.len() > MAX_MODELS {
        anyhow::bail!("managed model discovery returned more than {MAX_MODELS} models");
    }

    for model in &mut payload.data {
        model.id = model.id.trim().to_string();
    }
    let mut seen = HashSet::new();
    payload.data.retain(|model| {
        !model.id.is_empty()
            && model.id.len() <= 256
            && !model.id.chars().any(char::is_control)
            && seen.insert(model.id.clone())
    });

    let mut temporarily_unavailable = payload.x_agi_workforce.temporarily_unavailable;
    temporarily_unavailable
        .retain(|id| !id.trim().is_empty() && id.len() <= 256 && !id.chars().any(char::is_control));
    temporarily_unavailable.truncate(MAX_MODELS);
    Ok(GatewayCatalog {
        cache_owner: None,
        user_tier: payload.x_agi_workforce.user_tier,
        authenticated: jwt.is_some_and(|token| !token.is_empty()),
        models: payload.data,
        temporarily_unavailable,
        routing_profiles: payload.x_agi_workforce.routing_profiles,
    })
}

/// Discover the managed models visible to the current account.
///
/// A configured credential is never retried anonymously after a 401/403. The
/// trusted-host check runs before the credential can be attached.
pub async fn discover_gateway_models() -> Result<GatewayCatalog> {
    let context = crate::tier_cache::ManagedRequestContext::capture()?;
    discover_gateway_models_for(&context).await
}

pub(crate) async fn discover_gateway_models_for(
    context: &crate::tier_cache::ManagedRequestContext,
) -> Result<GatewayCatalog> {
    let endpoint = models_endpoint(&context.base)?;
    let client = reqwest::Client::builder()
        .timeout(FETCH_TIMEOUT)
        .build()
        .context("failed to initialize managed model discovery client")?;
    let mut catalog = fetch_from_endpoint(&client, &endpoint, context.jwt.as_deref()).await?;
    catalog.cache_owner = context.owner.clone();
    context
        .with_current(|| catalog)
        .ok_or_else(|| anyhow::anyhow!("Your AGI account changed; retry model discovery"))
}

/// The plan the gateway states, read by the one CLI plan parser: a key the
/// catalog does not name is refused, never listed as Free.
fn user_tier(value: &str) -> Result<UserTier, UnrecognisedPlan> {
    crate::tier_cache::parse_plan(Some(value))
}

/// Convert a live gateway response into Cloud rows for the model picker.
///
/// The server response supplies availability and limits. Bundled metadata
/// supplies display/capability/pricing details when the client knows the model.
/// Unknown newly-launched gateway models still remain selectable with safe
/// capability defaults instead of being hidden until the next CLI release.
pub fn picker_models(catalog: &GatewayCatalog) -> Vec<Model> {
    let Ok(tier) = user_tier(&catalog.user_tier) else {
        return Vec::new();
    };
    if !matches!(
        tier,
        UserTier::Premium
            | UserTier::Max
            | UserTier::Ultra
            | UserTier::Team
            | UserTier::TeamPremium
            | UserTier::Enterprise
    ) {
        return Vec::new();
    }
    let bundled = crate::model_catalog::catalog();
    catalog
        .models
        .iter()
        .map(|remote| {
            let mut model = bundled.find(&remote.id).cloned().unwrap_or_else(|| Model {
                id: remote.id.clone(),
                provider: "agi-cloud".to_string(),
                display_name: remote.id.clone(),
                context_window: remote.context_window,
                max_output_tokens: remote.max_output_tokens,
                input_price_per_1m: 0.0,
                output_price_per_1m: 0.0,
                cache_read_price_per_1m: 0.0,
                cache_write_price_per_1m: 0.0,
                supports_tools: false,
                supports_vision: false,
                supports_reasoning: false,
                supports_audio_input: false,
                supports_audio_output: false,
                supports_pdf: false,
                release_date: String::new(),
                status: "active".to_string(),
                cloud_eligible: true,
                requires_environment: None,
            });
            model.provider = "agi-cloud".to_string();
            model.cloud_eligible = true;
            if remote.context_window > 0 {
                model.context_window = remote.context_window;
            }
            if remote.max_output_tokens > 0 {
                model.max_output_tokens = remote.max_output_tokens;
            }
            model
        })
        .collect()
}

static LIVE_CATALOG: Mutex<Option<GatewayCatalog>> = Mutex::new(None);

pub(crate) fn clear_live_catalog() {
    if let Ok(mut slot) = LIVE_CATALOG.lock() {
        *slot = None;
    }
}

pub fn current_discovery(catalog: GatewayCatalog) -> Result<GatewayCatalog> {
    let context = crate::tier_cache::ManagedRequestContext::capture()?;
    anyhow::ensure!(
        catalog.cache_owner.is_some() && catalog.cache_owner == context.owner,
        "Your AGI account changed or cannot be identified; retry model discovery"
    );
    context
        .with_current(|| catalog)
        .ok_or_else(|| anyhow::anyhow!("Your AGI account changed; retry model discovery"))
}

pub fn store_live_catalog(catalog: GatewayCatalog) {
    let Ok(context) = crate::tier_cache::ManagedRequestContext::capture() else {
        return;
    };
    if catalog.cache_owner.is_none() || catalog.cache_owner != context.owner {
        return;
    }
    context.with_current(|| {
        if let Ok(mut slot) = LIVE_CATALOG.lock() {
            *slot = Some(catalog);
        }
    });
}

fn current_catalog() -> Option<GatewayCatalog> {
    let context = crate::tier_cache::ManagedRequestContext::capture().ok()?;
    let owner = context.owner.as_ref()?;
    context
        .with_current(|| {
            LIVE_CATALOG
                .lock()
                .ok()?
                .as_ref()
                .filter(|catalog| catalog.cache_owner.as_ref() == Some(owner))
                .cloned()
        })
        .flatten()
}

pub async fn ensure_live_catalog() {
    if current_catalog().is_some() {
        return;
    }
    match discover_gateway_models().await {
        Ok(catalog) => store_live_catalog(catalog),
        Err(error) => tracing::debug!("managed model list not read: {error}"),
    }
}

pub fn cached_picker_models() -> Vec<Model> {
    current_catalog()
        .as_ref()
        .map(picker_models)
        .unwrap_or_default()
}

pub fn catalog_user_tier(catalog: &GatewayCatalog) -> Result<UserTier, UnrecognisedPlan> {
    user_tier(&catalog.user_tier)
}

pub fn cached_routing_profiles() -> Vec<RoutingProfileOption> {
    current_catalog()
        .map(|catalog| catalog.routing_profiles)
        .unwrap_or_default()
}

pub fn cached_user_tier() -> Option<Result<UserTier, UnrecognisedPlan>> {
    current_catalog().map(|catalog| user_tier(&catalog.user_tier))
}

pub fn cached_model_is_available(model_id: &str) -> bool {
    cached_picker_models()
        .iter()
        .any(|model| model.id == model_id)
}

#[cfg(test)]
mod tests {
    use axum::{
        extract::Request, http::StatusCode, response::IntoResponse, routing::get, Json, Router,
    };

    use super::*;

    async fn spawn_server(router: Router) -> (String, tokio::task::JoinHandle<()>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind test server");
        let address = listener.local_addr().expect("test server address");
        let server = axum::serve(listener, router);
        let task = tokio::spawn(async move {
            server.await.expect("test server");
        });
        (format!("http://{address}/models"), task)
    }

    #[test]
    fn endpoint_handles_root_and_api_bases() {
        assert_eq!(
            models_endpoint("https://agiworkforce.com").expect("root endpoint"),
            "https://agiworkforce.com/api/llm/v1/models"
        );
        assert_eq!(
            models_endpoint("https://api.agiworkforce.com/api").expect("api endpoint"),
            "https://api.agiworkforce.com/api/llm/v1/models"
        );
        assert!(models_endpoint("https://attacker.example").is_err());
    }

    #[tokio::test]
    async fn authenticated_discovery_sends_token_and_parses_bounded_catalog() {
        let router = Router::new().route(
            "/models",
            get(|request: Request| async move {
                assert_eq!(
                    request
                        .headers()
                        .get("authorization")
                        .and_then(|value| value.to_str().ok()),
                    Some("Bearer secret-token")
                );
                Json(serde_json::json!({
                    "object": "list",
                    "data": [
                        {"id": "model-a", "owned_by": "openai", "tier": "premium", "context_window": 128000, "max_output": 8192},
                        {"id": "model-a", "owned_by": "openai", "tier": "premium", "context_window": 128000, "max_output": 8192},
                        {"id": "model-b", "owned_by": "anthropic", "tier": "max", "context_window": 200000, "max_output": 64000},
                        {"id": "bad\u{001b}[2J", "owned_by": "untrusted", "tier": "premium"}
                    ],
                    "x_agi_workforce": {"user_tier": "max"}
                }))
            }),
        );
        let (endpoint, server) = spawn_server(router).await;

        let client = reqwest::Client::new();
        let catalog = fetch_from_endpoint(&client, &endpoint, Some("secret-token"))
            .await
            .expect("discover models");
        server.abort();

        assert!(catalog.authenticated);
        assert_eq!(catalog.user_tier, "max");
        assert_eq!(catalog.models.len(), 2, "duplicate ids are removed");
        assert_eq!(catalog.models[1].max_output_tokens, 64_000);
    }

    #[tokio::test]
    async fn rejected_credential_is_not_silently_downgraded() {
        let router = Router::new().route(
            "/models",
            get(|| async move { (StatusCode::UNAUTHORIZED, "expired").into_response() }),
        );
        let (endpoint, server) = spawn_server(router).await;
        let error = fetch_from_endpoint(&reqwest::Client::new(), &endpoint, Some("expired"))
            .await
            .expect_err("401 must be surfaced");
        server.abort();
        assert!(error.to_string().contains("run `agi login`"));
    }

    #[tokio::test]
    async fn a_locked_down_workspace_is_reported_with_the_server_sentence() {
        let router = Router::new().route(
            "/models",
            get(|| async move {
                (
                    StatusCode::FORBIDDEN,
                    Json(serde_json::json!({
                        "error": {
                            "code": "FORBIDDEN",
                            "message": "This workspace is locked down while an incident is investigated. Contact support."
                        },
                        "requestId": "r1"
                    })),
                )
                    .into_response()
            }),
        );
        let (endpoint, server) = spawn_server(router).await;
        let error = fetch_from_endpoint(&reqwest::Client::new(), &endpoint, Some("token"))
            .await
            .expect_err("403 must be surfaced");
        server.abort();
        let text = error.to_string();
        assert!(text.contains("locked down"), "{text}");
        assert!(!text.contains("scope"), "{text}");
    }

    #[tokio::test]
    async fn a_suspended_account_is_told_what_happened_and_where_to_appeal() {
        let router = Router::new().route(
            "/models",
            get(|| async move {
                (
                    StatusCode::FORBIDDEN,
                    Json(serde_json::json!({"error": {
                        "code": "account_unavailable",
                        "message": "Your account has been suspended.",
                        "details": {"reason": "suspended", "recoveryPath": "/appeal"}
                    }})),
                )
                    .into_response()
            }),
        );
        let (endpoint, server) = spawn_server(router).await;
        let error = fetch_from_endpoint(&reqwest::Client::new(), &endpoint, Some("token"))
            .await
            .expect_err("403 must be surfaced");
        server.abort();
        let text = crate::errors::terminal_text(&error);
        assert!(text.starts_with("This account is suspended\nYour account has been suspended.\nAppeal this suspension: "), "{text}");
        assert!(text.contains("/appeal"), "{text}");
        assert!(!text.contains("agi login"), "{text}");
        let cli = crate::errors::cli_cause(&error).expect("a typed refusal");
        assert!(!cli.is_retryable());
    }

    #[test]
    fn a_refusal_shows_the_server_sentence_whatever_the_code_case() {
        for body in [
            serde_json::json!({"error": {"code": "ACCOUNT_UNAVAILABLE", "message": "This account is suspended."}}),
            serde_json::json!({"error": {"code": "PASSKEY_REQUIRED", "message": "This account is suspended."}}),
            serde_json::json!({"error": {"type": "organization_policy", "code": "surface_not_allowed", "message": "This account is suspended."}}),
            serde_json::json!({"error": {"code": "SUBSCRIPTION_REQUIRED", "message": "This account is suspended.", "details": {"code": "schedules_not_in_plan"}}}),
        ] {
            assert_eq!(refusal_message(403, &body), "This account is suspended.");
        }
    }

    #[test]
    fn only_a_scope_refusal_names_the_scope() {
        for code in ["insufficient_scope", "INSUFFICIENT_SCOPE"] {
            let body = serde_json::json!({"error": {"code": code, "message": "API key does not have the required scope"}});
            assert!(refusal_message(403, &body).contains("models:read scope"));
        }
        let unexplained = refusal_message(403, &serde_json::Value::Null);
        assert!(!unexplained.contains("scope"), "{unexplained}");
        assert!(unexplained.contains("HTTP 403"), "{unexplained}");
    }

    #[test]
    fn an_unavailable_service_asks_for_a_retry_instead_of_a_scope() {
        let body = serde_json::json!({"error": {"code": "SERVICE_UNAVAILABLE", "message": "Service temporarily unavailable"}});
        let text = refusal_message(503, &body);
        assert!(text.contains("temporarily unavailable"), "{text}");
        assert!(text.contains("try again"), "{text}");
    }

    #[test]
    fn a_refusal_sentence_is_one_line_without_terminal_escapes() {
        let body =
            serde_json::json!({"error": {"code": "FORBIDDEN", "message": "Locked\n\u{1b}[2Jdown"}});
        assert_eq!(refusal_message(403, &body), "Locked down");
    }

    #[tokio::test]
    async fn oversized_discovery_response_is_rejected_before_parsing() {
        let router = Router::new().route(
            "/models",
            get(|| async move { vec![b'x'; MAX_RESPONSE_BYTES + 1] }),
        );
        let (endpoint, server) = spawn_server(router).await;
        let error = fetch_from_endpoint(&reqwest::Client::new(), &endpoint, None)
            .await
            .expect_err("oversized body must be rejected");
        server.abort();
        assert!(error.to_string().contains("exceeded"));
    }

    #[test]
    fn picker_models_apply_cli_tier_policy_and_cloud_transport() {
        let pro_model = crate::model_catalog::tier_allowed_models("premium_additions")
            .into_iter()
            .next()
            .or_else(|| {
                crate::model_catalog::tier_allowed_models("economy")
                    .into_iter()
                    .next()
            })
            .expect("managed catalog model");
        let remote = GatewayModel {
            id: pro_model.clone(),
            owned_by: "upstream".to_string(),
            tier: "premium".to_string(),
            context_window: 321_000,
            max_output_tokens: 12_345,
        };

        let free = GatewayCatalog {
            cache_owner: None,
            user_tier: "free".to_string(),
            authenticated: false,
            models: vec![remote.clone()],
            temporarily_unavailable: Vec::new(),
            routing_profiles: Vec::new(),
        };
        assert!(picker_models(&free).is_empty());

        let pro = GatewayCatalog {
            cache_owner: None,
            user_tier: "premium".to_string(),
            authenticated: true,
            models: vec![remote],
            temporarily_unavailable: Vec::new(),
            routing_profiles: Vec::new(),
        };
        let models = picker_models(&pro);
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].id, pro_model);
        assert_eq!(models[0].provider, "agi-cloud");
        assert_eq!(models[0].context_window, 321_000);
        assert_eq!(models[0].max_output_tokens, 12_345);

        let retired = GatewayCatalog {
            cache_owner: None,
            user_tier: "professional".to_string(),
            ..pro
        };
        assert!(
            picker_models(&retired).is_empty(),
            "a plan key the catalog does not name must list no paid models"
        );
    }

    #[test]
    fn a_plan_key_outside_the_catalog_is_refused_never_read_as_free() {
        let refused = |raw: &str| {
            catalog_user_tier(&GatewayCatalog {
                cache_owner: None,
                user_tier: raw.to_string(),
                authenticated: true,
                models: Vec::new(),
                temporarily_unavailable: Vec::new(),
                routing_profiles: Vec::new(),
            })
            .expect_err("refused, not Free")
        };
        let message = refused("unknown_tier").to_string();
        assert!(
            message.starts_with(crate::tier_cache::PLAN_NOT_RECOGNISED),
            "{message}"
        );
        // Retired spellings: each must refuse, none may be listed as Free.
        assert_eq!(refused("hobby").raw, "hobby");
        assert_eq!(refused("pro_plus").raw, "pro_plus");
        assert_eq!(refused("max_20x").raw, "max_20x");
        for (raw, tier) in [
            ("", UserTier::Free),
            ("free", UserTier::Free),
            ("ultra", UserTier::Ultra),
        ] {
            assert_eq!(user_tier(raw), Ok(tier), "{raw:?}");
        }
    }
}
