//! Model catalog compiled from the shared `packages/contracts/types/src/models.json`.
//!
//! To add/update models: edit `packages/ai/model-registry/catalog/models.curation.json`, run
//! `pnpm sync:models`, then the CLI picks up the generated shared
//! catalog through `include_str!`. Do not maintain a separate CLI model table.
//!
//! Last updated: 2026-06-03

#![allow(dead_code, unused_imports)]

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use agiworkforce_model_registry::{
    resolve_auto_route, AutoRouteDecision, AutoRoutingRequest, RoutingTaskType, TrustMode,
};

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

pub const SHARED_MODELS_JSON: &str =
    include_str!("../../../packages/contracts/types/src/models.json");
const SUPPORTED_SHARED_PROVIDERS: &[&str] = &[
    "anthropic",
    "openai",
    "google",
    "minimax",
    "xai",
    "deepseek",
    "perplexity",
    "qwen",
    "moonshot",
    "zhipu",
    "open_router",
    "nvidia_nim",
];
const FALLBACK_DEFAULT_PROVIDER: &str = "anthropic";

fn canonical_cli_provider(provider: &str) -> &str {
    match provider {
        "open_router" | "openrouter" | "open-router" => "openrouter",
        "nvidia_nim" | "nvidia-nim" | "nvidia" | "nim" => "nvidia",
        other => other,
    }
}

fn pick_fallback_default_model() -> String {
    if let Ok(model) = std::env::var("AGIWORKFORCE_DEFAULT_MODEL") {
        let model = model.trim();
        if !model.is_empty() {
            return model.to_string();
        }
    }
    if let Some(model) = raw_catalog_default_model() {
        return model;
    }
    panic!(
        "rule-models-json: packages/contracts/types/src/models.json failed to parse; \
         cannot derive a default model without hardcoded model IDs"
    )
}

fn raw_catalog_default_model() -> Option<String> {
    let root: serde_json::Value = serde_json::from_str(SHARED_MODELS_JSON).ok()?;
    let provider = root
        .get("providers")
        .and_then(|providers| providers.get(FALLBACK_DEFAULT_PROVIDER));

    for canonical in [
        provider
            .and_then(|p| p.get("taskRouting"))
            .and_then(|routing| routing.get("complex_reasoning"))
            .and_then(|value| value.as_str()),
        provider
            .and_then(|p| p.get("defaultModel"))
            .and_then(|value| value.as_str()),
    ]
    .into_iter()
    .flatten()
    {
        if let Some(model) = raw_api_model_id_for(&root, canonical) {
            return Some(model);
        }
    }

    raw_best_model_for_provider(&root, FALLBACK_DEFAULT_PROVIDER)
        .or_else(|| raw_first_supported_model(&root))
}

fn raw_api_model_id_for(root: &serde_json::Value, canonical_id: &str) -> Option<String> {
    root.get("models")
        .and_then(|models| models.get(canonical_id))
        .and_then(raw_model_id)
}

fn raw_best_model_for_provider(root: &serde_json::Value, provider: &str) -> Option<String> {
    root.get("models")
        .and_then(|models| models.as_object())
        .and_then(|models| {
            models
                .values()
                .filter(|model| raw_model_provider(model) == Some(provider))
                .filter(|model| !raw_model_deprecated(model))
                .filter(|model| raw_model_servable(model))
                .filter(|model| {
                    model
                        .get("modelType")
                        .and_then(|value| value.as_str())
                        .is_some_and(supports_cli_model_type)
                })
                .max_by_key(|model| {
                    (
                        raw_quality_rank(model),
                        model
                            .get("contextWindow")
                            .and_then(|value| value.as_u64())
                            .unwrap_or(0),
                    )
                })
                .and_then(raw_model_id)
        })
}

fn raw_first_supported_model(root: &serde_json::Value) -> Option<String> {
    root.get("models")
        .and_then(|models| models.as_object())
        .and_then(|models| {
            models
                .values()
                .filter(|model| !raw_model_deprecated(model))
                .filter(|model| raw_model_servable(model))
                .filter(|model| {
                    model
                        .get("modelType")
                        .and_then(|value| value.as_str())
                        .is_some_and(supports_cli_model_type)
                })
                .max_by_key(|model| {
                    (
                        raw_quality_rank(model),
                        model
                            .get("contextWindow")
                            .and_then(|value| value.as_u64())
                            .unwrap_or(0),
                    )
                })
                .and_then(raw_model_id)
        })
}

fn raw_model_id(model: &serde_json::Value) -> Option<String> {
    model
        .get("apiModelId")
        .and_then(|value| value.as_str())
        .or_else(|| model.get("id").and_then(|value| value.as_str()))
        .map(str::to_string)
}

fn raw_model_provider(model: &serde_json::Value) -> Option<&str> {
    model.get("provider").and_then(|value| value.as_str())
}

fn raw_model_deprecated(model: &serde_json::Value) -> bool {
    model
        .get("deprecated")
        .and_then(|value| value.as_bool())
        .unwrap_or(false)
}

fn raw_model_servable(model: &serde_json::Value) -> bool {
    is_servable_availability(model.get("availability").and_then(|value| value.as_str()))
}

fn is_servable_availability(availability: Option<&str>) -> bool {
    !matches!(availability, Some("coming_soon" | "unavailable"))
}

fn raw_quality_rank(model: &serde_json::Value) -> u8 {
    match model.get("qualityTier").and_then(|value| value.as_str()) {
        Some("best") => 3,
        Some("balanced") => 2,
        Some("fast") => 1,
        _ => 0,
    }
}

/// Fallback defaults for model metadata when upstream data is missing.
const DEFAULT_CONTEXT_WINDOW: usize = 128_000;
const DEFAULT_MAX_OUTPUT: usize = 4_096;
const DEFAULT_PRICE: f64 = 0.0;

// ─────────────────────────────────────────────────────────────────────────────
// Model type, shared by all tiers
// ─────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Model {
    pub id: String,
    pub provider: String,
    pub display_name: String,
    pub context_window: usize,
    pub max_output_tokens: usize,
    pub input_price_per_1m: f64,
    pub output_price_per_1m: f64,
    #[serde(default)]
    pub cache_read_price_per_1m: f64,
    #[serde(default)]
    pub cache_write_price_per_1m: f64,
    pub supports_tools: bool,
    pub supports_vision: bool,
    pub supports_reasoning: bool,
    #[serde(default)]
    pub supports_audio_input: bool,
    #[serde(default)]
    pub supports_audio_output: bool,
    #[serde(default)]
    pub supports_pdf: bool,
    #[serde(default)]
    pub release_date: String,
    #[serde(default = "default_model_status")]
    pub status: String,
    #[serde(default)]
    pub cloud_eligible: bool,
    /// OPTIONAL environment gate signal, mirroring the TS catalog's
    /// `requiresEnvironment?: 'e2b' | 'local-runtime'` field.
    ///
    /// `None` on all current models (absent from models.json).
    /// Phase B wires the real env-availability check; Phase A stubs it as always-false
    /// so any model that would carry this flag is hidden until the env is live.
    #[serde(default, rename = "requiresEnvironment")]
    pub requires_environment: Option<String>,
}

/// Absolute token rates selected for one request after catalog thresholds.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TokenPricing {
    pub input_price_per_1m: f64,
    pub output_price_per_1m: f64,
    pub cache_read_price_per_1m: f64,
    pub cache_write_price_per_1m: f64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct InputTokenPricingTier {
    pub threshold_tokens: u64,
    pub threshold_boundary: PricingTierThresholdBoundary,
    pub pricing: TokenPricing,
}

impl InputTokenPricingTier {
    /// Lowest request-input token count billed at this band's rates.
    pub fn first_billable_token(&self) -> u64 {
        match self.threshold_boundary {
            PricingTierThresholdBoundary::Inclusive => self.threshold_tokens,
            PricingTierThresholdBoundary::Exclusive => self.threshold_tokens.saturating_add(1),
        }
    }
}

fn default_model_status() -> String {
    "active".to_string()
}

#[derive(Debug, Deserialize)]
struct SharedModelsCatalog {
    providers: HashMap<String, SharedProviderConfig>,
    models: HashMap<String, SharedModelMetadata>,
    #[serde(rename = "tierAllowedModels")]
    tier_allowed_models: SharedTierAllowedModels,
}

#[derive(Debug, Deserialize)]
struct SharedProviderConfig {
    #[serde(rename = "defaultModel")]
    default_model: Option<String>,
    #[serde(default, rename = "taskRouting")]
    task_routing: Option<SharedTaskRouting>,
    #[serde(default)]
    canonicalization: HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
struct SharedTaskRouting {
    #[serde(default)]
    complex_reasoning: Option<String>,
    #[serde(default)]
    fast_completion: Option<String>,
}

#[derive(Debug, Deserialize)]
struct SharedTierAllowedModels {
    economy: Vec<String>,
    premium_additions: Vec<String>,
    flagship_additions: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct SharedModelMetadata {
    id: String,
    #[serde(default, rename = "apiModelId")]
    api_model_id: Option<String>,
    name: String,
    provider: String,
    #[serde(rename = "modelType")]
    model_type: String,
    #[serde(default, rename = "inputModalities")]
    input_modalities: Vec<String>,
    #[serde(default, rename = "imageInput")]
    image_input: Option<SharedImageInput>,
    #[serde(default, rename = "providerCompatibility")]
    provider_compatibility: SharedProviderCompatibility,
    /// Prompt-consuming models must publish this. Media APIs may omit it
    /// because token context is inapplicable; those entries are parsed so the
    /// shared catalog remains readable, then excluded by the CLI model-type
    /// boundary below rather than receiving an invented chat window.
    #[serde(default, rename = "contextWindow")]
    context_window: Option<usize>,
    #[serde(default, rename = "maxOutputTokens")]
    max_output_tokens: Option<usize>,
    #[serde(rename = "inputCost")]
    input_cost: f64,
    #[serde(rename = "outputCost")]
    output_cost: f64,
    #[serde(default, rename = "cached_input")]
    cached_input: Option<f64>,
    #[serde(
        default,
        rename = "cached_write",
        alias = "cache_write",
        alias = "cacheWrite",
        alias = "cache_creation",
        alias = "cacheCreation"
    )]
    cache_write: Option<f64>,
    capabilities: SharedModelCapabilities,
    #[serde(default, rename = "openWeight")]
    open_weight: Option<bool>,
    #[serde(default)]
    released: Option<String>,
    #[serde(default)]
    deprecated: Option<bool>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    availability: Option<String>,
    /// "fast" | "balanced" | "best", from models.json qualityTier field.
    #[serde(default, rename = "qualityTier")]
    quality_tier: Option<String>,
    #[serde(default, rename = "bestFor")]
    best_for: Vec<String>,
    #[serde(default)]
    deprecation_date: Option<String>,
    /// Optional env gate from models.json `requiresEnvironment` field.
    /// Absent on all current models → always deserializes to None.
    #[serde(default, rename = "requiresEnvironment")]
    requires_environment: Option<String>,
    #[serde(default)]
    reasoning: Option<SharedModelReasoning>,
    #[serde(default, rename = "inputTokenPricingTiers")]
    input_token_pricing_tiers: Vec<SharedLongContextPricing>,
    /// Backward-compatible singular tier while generated catalogs migrate.
    #[serde(default, rename = "longContext")]
    long_context: Option<SharedLongContextPricing>,
    /// UTC instant an introductory price ends, and the rates from then on.
    #[serde(default)]
    promo_expires_at: Option<String>,
    #[serde(default)]
    post_promo_prices: Option<SharedPostPromoPrices>,
}

#[derive(Debug, Deserialize)]
struct SharedPostPromoPrices {
    #[serde(default)]
    input: Option<f64>,
    #[serde(default)]
    output: Option<f64>,
    #[serde(default)]
    cached_input: Option<f64>,
    #[serde(default)]
    cached_write: Option<f64>,
}

/// A model's per-million rates on one date.
#[derive(Debug, Clone, Copy, PartialEq)]
struct DatedRates {
    input: f64,
    output: f64,
    cached_input: Option<f64>,
    cached_write: Option<f64>,
}

impl SharedModelMetadata {
    /// The rates in force at `now`: the listed ones until the promotion's expiry
    /// instant and the post-promotion ones from it, as the TypeScript catalog
    /// resolves them. An unparseable expiry keeps the listed rates.
    fn rates_at(&self, now: chrono::DateTime<chrono::Utc>) -> DatedRates {
        let listed = DatedRates {
            input: self.input_cost,
            output: self.output_cost,
            cached_input: self.cached_input,
            cached_write: self.cache_write,
        };
        let (Some(expires_at), Some(after)) = (&self.promo_expires_at, &self.post_promo_prices)
        else {
            return listed;
        };
        let Ok(expiry) = chrono::DateTime::parse_from_rfc3339(expires_at) else {
            return listed;
        };
        if now < expiry {
            return listed;
        }
        DatedRates {
            input: after.input.unwrap_or(listed.input),
            output: after.output.unwrap_or(listed.output),
            cached_input: after.cached_input.or(listed.cached_input),
            cached_write: after.cached_write.or(listed.cached_write),
        }
    }
}

#[derive(Debug, Deserialize)]
struct SharedImageInput {
    #[serde(default, rename = "maxImagesPerRequest")]
    max_images_per_request: Option<u64>,
}

/// Whether a band's threshold token count is billed at the band's rates or at
/// the preceding band's, mirroring `PricingTierThresholdBoundary` in
/// `packages/contracts/types/src/model-catalog.ts`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PricingTierThresholdBoundary {
    #[default]
    Exclusive,
    Inclusive,
}

#[derive(Debug, Deserialize)]
struct SharedLongContextPricing {
    #[serde(rename = "thresholdTokens")]
    threshold_tokens: u64,
    #[serde(default, rename = "thresholdBoundary")]
    threshold_boundary: PricingTierThresholdBoundary,
    #[serde(rename = "inputCost")]
    input_cost: f64,
    #[serde(rename = "outputCost")]
    output_cost: f64,
    #[serde(default, rename = "cached_input")]
    cached_input: Option<f64>,
    #[serde(default, rename = "cached_write")]
    cached_write: Option<f64>,
    #[serde(default, rename = "cached_write_1h")]
    _cached_write_1h: Option<f64>,
}

impl SharedLongContextPricing {
    fn admits(&self, input_tokens: u64) -> bool {
        match self.threshold_boundary {
            PricingTierThresholdBoundary::Inclusive => input_tokens >= self.threshold_tokens,
            PricingTierThresholdBoundary::Exclusive => input_tokens > self.threshold_tokens,
        }
    }
}

fn select_input_token_pricing_tier<'a>(
    tiers: &'a [SharedLongContextPricing],
    legacy_tier: Option<&'a SharedLongContextPricing>,
    input_tokens: u64,
) -> Option<&'a SharedLongContextPricing> {
    let tiers = if tiers.is_empty() {
        legacy_tier.map(std::slice::from_ref).unwrap_or(&[])
    } else {
        tiers
    };
    tiers
        .iter()
        .filter(|tier| tier.admits(input_tokens))
        .max_by_key(|tier| tier.threshold_tokens)
}

fn input_token_pricing_thresholds(metadata: &SharedModelMetadata) -> Vec<u64> {
    let tiers = if metadata.input_token_pricing_tiers.is_empty() {
        metadata.long_context.as_slice()
    } else {
        metadata.input_token_pricing_tiers.as_slice()
    };
    let mut thresholds: Vec<u64> = tiers.iter().map(|tier| tier.threshold_tokens).collect();
    thresholds.sort_unstable();
    thresholds.dedup();
    thresholds
}

#[derive(Debug, Deserialize)]
struct SharedModelCapabilities {
    tools: bool,
    vision: bool,
    thinking: bool,
    #[serde(default)]
    search: bool,
}

#[derive(Debug, Default, Deserialize)]
struct SharedProviderCompatibility {
    #[serde(default, rename = "forcedToolChoice")]
    forced_tool_choice: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct SharedModelReasoning {
    /// models.json `reasoning.rejectsSamplingParameters`, the provider errors on
    /// `temperature` / `top_p` / `top_k` for this model.
    #[serde(default, rename = "rejectsSamplingParameters")]
    rejects_sampling_parameters: Option<bool>,
    #[serde(default)]
    capable: Option<bool>,
    #[serde(default, rename = "supportedEfforts")]
    supported_efforts: Vec<String>,
    #[serde(default)]
    request: Option<SharedReasoningRequest>,
}

#[derive(Debug, Default, Deserialize)]
struct SharedReasoningRequest {
    #[serde(default, rename = "effortPath")]
    effort_path: Option<String>,
    #[serde(default, rename = "budgetPath")]
    budget_path: Option<String>,
}

static SHARED_CATALOG: OnceLock<Option<SharedModelsCatalog>> = OnceLock::new();
static DEFAULT_MODEL_ID: OnceLock<String> = OnceLock::new();
static DEFAULT_PROVIDER_ID: OnceLock<String> = OnceLock::new();

fn shared_catalog() -> Option<&'static SharedModelsCatalog> {
    SHARED_CATALOG
        .get_or_init(|| serde_json::from_str(SHARED_MODELS_JSON).ok())
        .as_ref()
}

fn api_model_id_for(catalog: &SharedModelsCatalog, canonical_id: &str) -> Option<String> {
    catalog.models.get(canonical_id).map(|model| {
        model
            .api_model_id
            .clone()
            .unwrap_or_else(|| model.id.clone())
    })
}

fn api_model_id_for_any(catalog: &SharedModelsCatalog, model_id: &str) -> Option<String> {
    if let Some(api_id) = api_model_id_for(catalog, model_id) {
        return Some(api_id);
    }

    direct_model_for_any(catalog, model_id).map(|model| {
        model
            .api_model_id
            .clone()
            .unwrap_or_else(|| model.id.clone())
    })
}

fn shared_model_for_any<'a>(
    catalog: &'a SharedModelsCatalog,
    model_id: &str,
) -> Option<&'a SharedModelMetadata> {
    if let Some(model) = catalog.models.get(model_id) {
        return Some(model);
    }

    if let Some(model) = catalog.models.values().find(|model| {
        let api_id = model.api_model_id.as_deref().unwrap_or(&model.id);
        api_id.eq_ignore_ascii_case(model_id) || model.id.eq_ignore_ascii_case(model_id)
    }) {
        return Some(model);
    }

    catalog.providers.values().find_map(|provider| {
        provider
            .canonicalization
            .get(model_id)
            .and_then(|canonical| catalog.models.get(canonical))
    })
}

/// The model a direct provider request for `model_id` means. A provider's
/// canonicalization map only renames models that provider serves, so the
/// managed gateway's migrations to another vendor's model never rewrite what a
/// direct, local or custom route sends.
fn direct_model_for_any<'a>(
    catalog: &'a SharedModelsCatalog,
    model_id: &str,
) -> Option<&'a SharedModelMetadata> {
    catalog
        .models
        .values()
        .find(|model| {
            let api_id = model.api_model_id.as_deref().unwrap_or(&model.id);
            api_id.eq_ignore_ascii_case(model_id) || model.id.eq_ignore_ascii_case(model_id)
        })
        .or_else(|| {
            catalog
                .providers
                .iter()
                .find_map(|(provider_id, provider)| {
                    provider
                        .canonicalization
                        .iter()
                        .find(|(alias, _)| alias.eq_ignore_ascii_case(model_id))
                        .and_then(|(_, canonical)| catalog.models.get(canonical))
                        .filter(|model| model.provider == *provider_id)
                })
        })
}

/// Resolve a user- or config-supplied model identifier to the **wire id** the
/// provider API expects (`apiModelId`). The shared `models.json` catalog carries
/// both the cross-surface display `id` and provider `apiModelId`. Callers
/// that put a model into a provider request body must resolve through this so a
/// display id that differs from its wire id does not 404 the provider.
///
/// Falls back to the input unchanged when the id is not in the shared catalog
/// (local/Ollama/custom models, or already-wire ids), so it is safe to apply at
/// the request boundary for every provider. Display, pricing, and provider
/// inference intentionally keep the dotted catalog `id` and must NOT call this.
pub fn api_wire_id(model_id: &str) -> String {
    shared_catalog()
        .and_then(|catalog| api_model_id_for_any(catalog, model_id))
        .unwrap_or_else(|| model_id.to_string())
}

/// The shared catalog's own id for a model named by either its id or its
/// vendor wire id. The managed gateway and the hosted model list speak this
/// id; a vendor's dated wire id is an unknown selection to them.
pub fn canonical_model_id(model_id: &str) -> String {
    shared_catalog()
        .and_then(|catalog| shared_model_for_any(catalog, model_id).map(|model| model.id.clone()))
        .unwrap_or_else(|| model_id.to_string())
}

/// The name a person knows the model by, from the shared catalog first and
/// the CLI's own catalog second; the id when neither names it.
pub fn display_name(model_id: &str) -> String {
    shared_catalog()
        .and_then(|catalog| shared_model_for_any(catalog, model_id).map(|model| model.name.clone()))
        .or_else(|| {
            catalog()
                .all()
                .iter()
                .find(|model| model.id == model_id)
                .map(|model| model.display_name.clone())
        })
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| model_id.to_string())
}

fn shared_catalog_lookup_aliases() -> Vec<(String, String)> {
    let Some(catalog) = shared_catalog() else {
        return Vec::new();
    };

    let mut aliases = Vec::new();

    for model in catalog.models.values() {
        if let Some(api_id) = model.api_model_id.as_deref() {
            aliases.push((model.id.clone(), api_id.to_string()));
            aliases.push((api_id.to_string(), api_id.to_string()));
        } else {
            aliases.push((model.id.clone(), model.id.clone()));
        }
    }

    for provider in catalog.providers.values() {
        for (alias, target) in &provider.canonicalization {
            if let Some(api_id) = api_model_id_for_any(catalog, target) {
                aliases.push((alias.clone(), api_id));
            }
        }
    }

    aliases
}

fn cache_read_price(_provider: &str, input_price_per_1m: f64, explicit: Option<f64>) -> f64 {
    if let Some(price) = explicit {
        return price;
    }
    if input_price_per_1m > DEFAULT_PRICE {
        // Missing cache metadata must not invent a discount. This matches the
        // Web, gateway, and Desktop billing fallback.
        return input_price_per_1m;
    }
    DEFAULT_PRICE
}

fn cache_write_price(provider: &str, input_price_per_1m: f64, explicit: Option<f64>) -> f64 {
    if let Some(price) = explicit {
        return price;
    }
    if input_price_per_1m <= DEFAULT_PRICE {
        return DEFAULT_PRICE;
    }
    if provider == "anthropic" {
        return input_price_per_1m * 1.25;
    }
    input_price_per_1m
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CliAutoModelSelection {
    pub model_key: String,
    pub provider_model_id: String,
    pub upstream_provider: String,
    pub harness_id: String,
    pub fallback_provider_model_ids: Vec<String>,
}

/// Resolve a CLI Auto profile through the same generated policy used by the
/// TypeScript surfaces and Desktop. The caller still owns the transport
/// boundary: Managed Cloud uses the AGI gateway, while BYOK uses the selected
/// provider directly.
pub fn resolve_auto_model(
    selection: &str,
    task_type: RoutingTaskType,
    tier: &str,
    trust_mode: TrustMode,
) -> Result<CliAutoModelSelection, String> {
    resolve_auto_model_with_context(selection, task_type, tier, trust_mode, None, None)
}

/// Resolve Auto for a subsequent developer-session turn while preserving the
/// previous concrete model when the central cache-continuity policy permits
/// it and re-evaluating when the task genuinely changes.
pub fn resolve_auto_model_with_context(
    selection: &str,
    task_type: RoutingTaskType,
    tier: &str,
    trust_mode: TrustMode,
    current_model_key: Option<&str>,
    previous_task_type: Option<RoutingTaskType>,
) -> Result<CliAutoModelSelection, String> {
    resolve_auto_model_with_speed(
        selection,
        task_type,
        tier,
        trust_mode,
        current_model_key,
        previous_task_type,
        false,
    )
}

pub fn resolve_auto_model_with_speed(
    selection: &str,
    task_type: RoutingTaskType,
    tier: &str,
    trust_mode: TrustMode,
    current_model_key: Option<&str>,
    previous_task_type: Option<RoutingTaskType>,
    speed_first: bool,
) -> Result<CliAutoModelSelection, String> {
    let prefer_slots = if speed_first {
        agiworkforce_model_registry::speed_first_slots().map_err(|error| error.to_string())?
    } else {
        Vec::new()
    };
    let runtime_profile_id = match trust_mode {
        TrustMode::ManagedCloud => "cli/managed-chat",
        TrustMode::Byok => "cli/byok-chat",
        TrustMode::Local | TrustMode::OnDevice => "cli/local-chat",
    };
    let request = AutoRoutingRequest {
        selection: Some(selection),
        task_type,
        subscription_tier: Some(tier),
        trust_mode,
        current_model_key,
        previous_task_type,
        runtime_profile_id: Some(runtime_profile_id),
        prefer_slots: &prefer_slots,
        ..AutoRoutingRequest::default()
    };

    match resolve_auto_route(&request).map_err(|error| error.to_string())? {
        AutoRouteDecision::Selected(selected) => {
            let provider_model_id =
                cli_dispatchable_model_id(&selected.model_key, &selected.provider_model_id);
            let mut routed_models = HashSet::from([selected.model_key.clone()]);
            Ok(CliAutoModelSelection {
                model_key: selected.model_key,
                upstream_provider: selected.provider,
                harness_id: selected.harness_id,
                // Several ladder slots can resolve to one model through
                // different harnesses. The CLI rotates its BYOK chain through
                // direct providers, so each model may appear once, never as the
                // primary again, and never as an id this catalog cannot
                // dispatch.
                fallback_provider_model_ids: selected
                    .fallbacks
                    .into_iter()
                    .filter(|fallback| routed_models.insert(fallback.model_key.clone()))
                    .map(|fallback| {
                        cli_dispatchable_model_id(&fallback.model_key, &fallback.provider_model_id)
                    })
                    .filter(|fallback_id| {
                        *fallback_id != provider_model_id && find(fallback_id).is_some()
                    })
                    .collect(),
                provider_model_id,
            })
        }
        AutoRouteDecision::Unavailable(unavailable) => Err(format!(
            "Auto routing is unavailable ({:?}): {}",
            unavailable.code,
            unavailable.reasons.join("; ")
        )),
    }
}

/// A gateway or marketplace route states an upstream-namespaced model id that
/// can collide with an unrelated catalog row carrying that string as its own
/// `apiModelId`. Resolving through the route's canonical model key instead
/// keeps eligibility and dispatch pointed at the model the router chose.
fn cli_dispatchable_model_id(model_key: &str, provider_model_id: &str) -> String {
    shared_catalog()
        .and_then(|catalog| api_model_id_for(catalog, model_key))
        .filter(|model_id| find(model_id).is_some())
        .unwrap_or_else(|| provider_model_id.to_string())
}

pub fn served_model_id(model_key: &str) -> String {
    cli_dispatchable_model_id(model_key, model_key)
}

pub fn default_model() -> &'static str {
    DEFAULT_MODEL_ID
        .get_or_init(|| {
            let Some(catalog) = shared_catalog() else {
                return pick_fallback_default_model();
            };
            catalog
                .providers
                .get("anthropic")
                .and_then(|provider| {
                    provider
                        .task_routing
                        .as_ref()
                        .and_then(|routing| routing.complex_reasoning.as_deref())
                        .and_then(|canonical_id| api_model_id_for(catalog, canonical_id))
                        .or_else(|| {
                            provider
                                .default_model
                                .as_deref()
                                .and_then(|canonical_id| api_model_id_for(catalog, canonical_id))
                        })
                })
                .unwrap_or_else(pick_fallback_default_model)
        })
        .as_str()
}

pub fn default_provider() -> &'static str {
    DEFAULT_PROVIDER_ID
        .get_or_init(|| {
            provider_for(default_model())
                .unwrap_or(FALLBACK_DEFAULT_PROVIDER)
                .to_string()
        })
        .as_str()
}

/// Return the API model ID for the `fast_completion` task slot of the named
/// provider, as declared in `models.json`'s `providers.<name>.taskRouting.fast_completion`.
///
/// Resolution order:
///   1. `taskRouting.fast_completion` canonical id → resolve to `apiModelId` if present.
///   2. Provider `defaultModel` → resolve to `apiModelId`.
///   3. Fail loudly if models.json is unavailable; callers must not hardcode
///      model IDs as a fallback.
///
/// Do NOT hardcode model ID strings in callers, call this function instead.
pub fn fast_completion_model(provider: &str) -> String {
    let Some(catalog) = shared_catalog() else {
        return pick_fallback_default_model();
    };
    catalog
        .providers
        .get(provider)
        .and_then(|pc| {
            pc.task_routing
                .as_ref()
                .and_then(|tr| tr.fast_completion.as_deref())
                .and_then(|canonical| api_model_id_for(catalog, canonical))
                .or_else(|| {
                    pc.default_model
                        .as_deref()
                        .and_then(|canonical| api_model_id_for(catalog, canonical))
                })
        })
        .unwrap_or_else(pick_fallback_default_model)
}

/// Return the API model ID for the economy tier's first allowed model, as read
/// from `models.json`'s `tierAllowedModels.economy` list.
///
/// This is the tier-appropriate default when the user has no explicit `--model`
/// flag and their tier is free/hobby.  It is NOT the workhorse routing slot
/// (that lives in `packages/contracts/types/src/model-catalog.ts` SLOT_REGISTRY), it is
/// simply the first entry of the economy bucket so CLI users get a cheap,
/// capable model by default without touching the TS type catalog.
///
/// Fails loudly if the shared catalog is unavailable; hardcoded model fallbacks
/// would drift from the source of truth.
pub fn economy_default_model() -> &'static str {
    static ECONOMY_MODEL_ID: OnceLock<String> = OnceLock::new();
    ECONOMY_MODEL_ID
        .get_or_init(|| {
            let Some(catalog) = shared_catalog() else {
                return pick_fallback_default_model();
            };
            let first = catalog.tier_allowed_models.economy.first().cloned();
            // Resolve the canonical id to an apiModelId if one is specified.
            first
                .as_deref()
                .and_then(|canonical_id| api_model_id_for(catalog, canonical_id))
                .or(first)
                .unwrap_or_else(pick_fallback_default_model)
        })
        .as_str()
}

/// Return the list of model IDs allowed for the given named tier slot.
///
/// Slot names: `"economy"`, `"premium_additions"`, `"flagship_additions"`.
/// Returns an empty slice for unknown slot names, callers treat that as
/// "allow all" so existing behavior is preserved.
pub fn tier_allowed_models(tier_slot: &str) -> Vec<String> {
    let Some(catalog) = shared_catalog() else {
        return Vec::new();
    };
    match tier_slot {
        "economy" => catalog.tier_allowed_models.economy.clone(),
        "premium_additions" => catalog.tier_allowed_models.premium_additions.clone(),
        "flagship_additions" => catalog.tier_allowed_models.flagship_additions.clone(),
        _ => Vec::new(),
    }
}

pub fn managed_plan_needed(model_id: &str) -> Option<&'static str> {
    let in_slot = |slot: &str| tier_allowed_models(slot).iter().any(|id| id == model_id);
    if in_slot("flagship_additions") {
        Some(crate::tier_cache::UserTier::Max.label())
    } else if in_slot("premium_additions") || in_slot("economy") {
        Some(crate::tier_cache::UserTier::Premium.label())
    } else {
        None
    }
}

pub fn managed_catalog_models() -> Vec<String> {
    let mut models: Vec<String> = ["economy", "premium_additions", "flagship_additions"]
        .into_iter()
        .flat_map(tier_allowed_models)
        .collect();
    let mut seen = std::collections::HashSet::new();
    models.retain(|id| seen.insert(id.clone()));
    models
}

/// The open-weight model a plan-limit refusal offers once the proprietary share
/// is spent (owner rule of 2026-12-01): open models keep the plan's whole
/// allowance. Mirrors `resolvePlanLimitAlternativeModel` with kind
/// `open_weight` in apps/web/lib/server/plan-limit-alternative.ts.
pub fn open_model_for_tier(tier: &crate::tier_cache::UserTier) -> Option<String> {
    ["flagship_additions", "premium_additions", "economy"]
        .into_iter()
        .flat_map(tier_allowed_models)
        .find(|model_id| is_open_weight(model_id) && can_access_model_for_tier(model_id, tier))
}

/// True when the shared catalog marks the model's weights as published.
pub fn is_open_weight(model_id: &str) -> bool {
    shared_catalog()
        .and_then(|catalog| catalog.models.get(model_id))
        .and_then(|model| model.open_weight)
        .unwrap_or(false)
}

/// True when `tier` can actually route the managed-cloud model `model_id`.
///
/// CLI composition of `canAccessModelForSubscriptionTier` and the
/// `developer_surfaces` capability
/// (`packages/contracts/types/src/model-catalog.ts` and
/// `packages/contracts/types/src/billing-catalog.ts`). It reads the same
/// `tierAllowedModels` slots from the same `models.json` and keeps the CLI's
/// Premium-or-higher product gate visible in the picker:
///
/// - a plan without `developer_surfaces` (Free, Basic, BYOK, Local Mode) → no
///   managed-cloud model from the CLI. That is each plan's own catalog access,
///   not a reading of the plan as Free: Basic includes managed chat on Web,
///   Mobile and Desktop, and BYOK reaches providers with the user's own key in
///   the picker's separate BYOK section.
/// - Premium / Team → `economy` + `premium_additions`
/// - Max / Ultra / Enterprise → all three slots
///
/// Applies to the picker's **Cloud** section only. Local and BYOK models are
/// user-provided access and are never gated by subscription tier.
pub fn can_access_model_for_tier(model_id: &str, tier: &crate::tier_cache::UserTier) -> bool {
    use crate::tier_cache::UserTier;

    // The CLI is a developer surface: managed cloud here needs the plan's own
    // `developer_surfaces` capability (billing-catalog.ts), which starts at Premium.
    if !crate::plans::plan_allows(tier, "developer_surfaces") {
        return false;
    }

    let in_slot = |slot: &str| tier_allowed_models(slot).iter().any(|id| id == model_id);

    if in_slot("flagship_additions") {
        return matches!(
            tier,
            UserTier::Max | UserTier::Ultra | UserTier::TeamPremium | UserTier::Enterprise
        );
    }
    if in_slot("premium_additions") {
        return matches!(
            tier,
            UserTier::Premium
                | UserTier::Team
                | UserTier::TeamPremium
                | UserTier::Max
                | UserTier::Ultra
                | UserTier::Enterprise
        );
    }
    in_slot("economy")
        && matches!(
            tier,
            UserTier::Premium
                | UserTier::Team
                | UserTier::TeamPremium
                | UserTier::Max
                | UserTier::Ultra
                | UserTier::Enterprise
        )
}

// ─────────────────────────────────────────────────────────────────────────────
// Tier 1, BUNDLED DEFAULTS (compiled into binary, works offline)
// ─────────────────────────────────────────────────────────────────────────────
// The embedded shared JSON catalog is the only source of model IDs. Do not add
// Rust-side model ID fallbacks.

fn bundled_models() -> Vec<Model> {
    if let Some(shared_models) = shared_bundled_models() {
        return shared_models;
    }
    panic!(
        "rule-models-json: packages/contracts/types/src/models.json failed to parse; \
         cannot build model catalog without hardcoded model IDs"
    )
}

fn shared_bundled_models() -> Option<Vec<Model>> {
    shared_bundled_models_at(chrono::Utc::now())
}

/// The bundled models priced at the rates in force at `now`. A process reads the
/// catalog once, so a session that runs across a price change keeps the rates it
/// started with until it restarts.
fn shared_bundled_models_at(now: chrono::DateTime<chrono::Utc>) -> Option<Vec<Model>> {
    let catalog = shared_catalog()?;
    // Fail closed if a model the CLI could actually route is missing a token
    // contract. Contextless image/video APIs are intentionally outside
    // `supports_cli_model_type` and must not make the entire shared catalog
    // unparsable or inherit DEFAULT_CONTEXT_WINDOW.
    if catalog.models.values().any(|model| {
        SUPPORTED_SHARED_PROVIDERS.contains(&model.provider.as_str())
            && supports_cli_model_type(&model.model_type)
            && !model.deprecated.unwrap_or(false)
            && is_servable_availability(model.availability.as_deref())
            && model.context_window.filter(|window| *window > 0).is_none()
    }) {
        return None;
    }
    let cloud_eligible_ids = HashSet::<String>::from_iter(
        catalog
            .tier_allowed_models
            .economy
            .iter()
            .chain(catalog.tier_allowed_models.premium_additions.iter())
            .chain(catalog.tier_allowed_models.flagship_additions.iter())
            .cloned(),
    );

    let mut models: Vec<Model> = catalog
        .models
        .values()
        .filter(|model| SUPPORTED_SHARED_PROVIDERS.contains(&model.provider.as_str()))
        .filter(|model| supports_cli_model_type(&model.model_type))
        .filter(|model| !model.deprecated.unwrap_or(false))
        .filter(|model| is_servable_availability(model.availability.as_deref()))
        .map(|model| {
            let api_id = model
                .api_model_id
                .clone()
                .unwrap_or_else(|| model.id.clone());
            let supports_input_modality = |modality: &str| {
                model
                    .input_modalities
                    .iter()
                    .any(|candidate| candidate.eq_ignore_ascii_case(modality))
            };
            let rates = model.rates_at(now);
            Model {
                id: api_id.clone(),
                provider: canonical_cli_provider(&model.provider).to_string(),
                display_name: model.name.clone(),
                context_window: model
                    .context_window
                    .filter(|window| *window > 0)
                    .expect("validated CLI model context window"),
                max_output_tokens: model.max_output_tokens.unwrap_or(DEFAULT_MAX_OUTPUT),
                input_price_per_1m: rates.input,
                output_price_per_1m: rates.output,
                cache_read_price_per_1m: cache_read_price(
                    &model.provider,
                    rates.input,
                    rates.cached_input,
                ),
                cache_write_price_per_1m: cache_write_price(
                    &model.provider,
                    rates.input,
                    rates.cached_write,
                ),
                supports_tools: model.capabilities.tools,
                supports_vision: model.capabilities.vision,
                supports_reasoning: model.capabilities.thinking,
                supports_audio_input: supports_input_modality("audio"),
                supports_audio_output: false,
                supports_pdf: supports_input_modality("pdf"),
                release_date: normalize_release_date(model.released.as_deref()),
                status: model.status.clone().unwrap_or_else(|| "active".to_string()),
                cloud_eligible: cloud_eligible_ids.contains(&model.id)
                    || cloud_eligible_ids.contains(&api_id),
                requires_environment: model.requires_environment.clone(),
            }
        })
        .collect();

    models.sort_by(|left, right| {
        left.provider
            .cmp(&right.provider)
            .then(left.display_name.cmp(&right.display_name))
    });

    let mut seen = HashSet::new();
    models.retain(|model| seen.insert(model.id.clone()));
    Some(models)
}

fn supports_cli_model_type(model_type: &str) -> bool {
    matches!(
        model_type,
        "chat" | "code" | "reasoning" | "multimodal" | "search"
    )
}

fn normalize_release_date(released: Option<&str>) -> String {
    let Some(released) = released.map(str::trim).filter(|value| !value.is_empty()) else {
        return String::new();
    };
    if released.len() >= 7
        && released.chars().take(4).all(|c| c.is_ascii_digit())
        && released.as_bytes().get(4) == Some(&b'-')
    {
        return released[..7].to_string();
    }
    if released.len() == 4 && released.chars().all(|c| c.is_ascii_digit()) {
        return format!("{released}-01");
    }
    // Accepts both "April 2026" and "October 15, 2025", the year is always
    // the last whitespace token in the catalog's human-readable forms.
    let mut parts = released.split_whitespace();
    let month = parts.next().unwrap_or_default();
    let year = parts.last().unwrap_or_default();
    let month_number = match month.to_ascii_lowercase().as_str() {
        "january" => Some("01"),
        "february" => Some("02"),
        "march" => Some("03"),
        "april" => Some("04"),
        "may" => Some("05"),
        "june" => Some("06"),
        "july" => Some("07"),
        "august" => Some("08"),
        "september" => Some("09"),
        "october" => Some("10"),
        "november" => Some("11"),
        "december" => Some("12"),
        _ => None,
    };
    match (
        month_number,
        year.len() == 4 && year.chars().all(|c| c.is_ascii_digit()),
    ) {
        (Some(month), true) => format!("{year}-{month}"),
        _ => released.to_string(),
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Catalog
// ─────────────────────────────────────────────────────────────────────────────

/// The model catalog built from the bundled shared catalog.
pub struct Catalog {
    models: Vec<Model>,
    /// Index by model ID for O(1) lookup.
    index: HashMap<String, usize>,
}

impl Catalog {
    /// Build catalog from bundled defaults only (no I/O, instant).
    pub fn bundled() -> Self {
        let models = bundled_models();
        Self::from_models(models)
    }

    fn from_models(models: Vec<Model>) -> Self {
        let mut index = HashMap::new();
        for (i, m) in models.iter().enumerate() {
            index.insert(m.id.to_lowercase(), i);
        }
        for (alias, target) in shared_catalog_lookup_aliases() {
            if let Some(&idx) = index.get(&target.to_lowercase()) {
                index.insert(alias.to_lowercase(), idx);
            }
        }
        Self { models, index }
    }

    // ── Lookups ──────────────────────────────────────────────────

    pub fn find(&self, id: &str) -> Option<&Model> {
        let key = id.to_lowercase();
        self.index.get(&key).map(|&i| &self.models[i])
    }

    pub fn all(&self) -> &[Model] {
        &self.models
    }

    pub fn cloud_models(&self) -> Vec<&Model> {
        self.models.iter().filter(|m| m.cloud_eligible).collect()
    }

    pub fn models_for(&self, provider: &str) -> Vec<&Model> {
        self.models
            .iter()
            .filter(|m| m.provider == provider)
            .collect()
    }

    pub fn providers(&self) -> Vec<&str> {
        let mut seen = Vec::new();
        for m in &self.models {
            if !seen.contains(&m.provider.as_str()) {
                seen.push(m.provider.as_str());
            }
        }
        seen
    }

    pub fn count(&self) -> usize {
        self.models.len()
    }

    pub fn context_window(&self, model_id: &str) -> usize {
        if let Some(m) = self.find(model_id) {
            return m.context_window;
        }
        DEFAULT_CONTEXT_WINDOW
    }

    pub fn pricing(&self, model_id: &str) -> (f64, f64) {
        if let Some(m) = self.find(model_id) {
            return (m.input_price_per_1m, m.output_price_per_1m);
        }
        (0.0, 0.0)
    }

    pub fn provider_for(&self, model_id: &str) -> Option<&str> {
        if let Some(m) = self.find(model_id) {
            return Some(&m.provider);
        }
        None
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Global singleton, use catalog() to access
// ─────────────────────────────────────────────────────────────────────────────

static GLOBAL_CATALOG: OnceLock<Catalog> = OnceLock::new();

/// Get the global catalog (initialized on first call).
pub fn catalog() -> &'static Catalog {
    GLOBAL_CATALOG.get_or_init(Catalog::bundled)
}

/// Convenience: find a model by ID.
pub fn find(id: &str) -> Option<&'static Model> {
    catalog().find(id)
}

/// Convenience: context window for a model.
pub fn context_window(model_id: &str) -> usize {
    catalog().context_window(model_id)
}

/// Convenience: pricing for a model.
pub fn pricing(model_id: &str) -> (f64, f64) {
    catalog().pricing(model_id)
}

/// Catalog rates for one request. The greatest token-pricing threshold that
/// the request input strictly exceeds wins; an exact threshold remains on the
/// preceding tier.
pub fn token_pricing(model_id: &str, input_tokens: u32) -> Option<TokenPricing> {
    let model = find(model_id)?;
    let mut pricing = TokenPricing {
        input_price_per_1m: model.input_price_per_1m,
        output_price_per_1m: model.output_price_per_1m,
        cache_read_price_per_1m: model.cache_read_price_per_1m,
        cache_write_price_per_1m: model.cache_write_price_per_1m,
    };

    let metadata = shared_catalog().and_then(|catalog| shared_model_for_any(catalog, model_id));
    let Some(tier) = metadata.and_then(|metadata| {
        select_input_token_pricing_tier(
            &metadata.input_token_pricing_tiers,
            metadata.long_context.as_ref(),
            u64::from(input_tokens),
        )
    }) else {
        return Some(pricing);
    };

    pricing.input_price_per_1m = tier.input_cost;
    pricing.output_price_per_1m = tier.output_cost;
    pricing.cache_read_price_per_1m = tier.cached_input.unwrap_or(pricing.cache_read_price_per_1m);
    pricing.cache_write_price_per_1m = tier
        .cached_write
        .unwrap_or(pricing.cache_write_price_per_1m);
    Some(pricing)
}

/// All catalog request-input pricing bands, ordered by strict threshold.
pub fn input_token_pricing_tiers(model_id: &str) -> Vec<InputTokenPricingTier> {
    let Some(base_model) = find(model_id) else {
        return Vec::new();
    };
    let Some(metadata) =
        shared_catalog().and_then(|catalog| shared_model_for_any(catalog, model_id))
    else {
        return Vec::new();
    };
    let tiers = if metadata.input_token_pricing_tiers.is_empty() {
        metadata.long_context.as_slice()
    } else {
        metadata.input_token_pricing_tiers.as_slice()
    };
    let base = TokenPricing {
        input_price_per_1m: base_model.input_price_per_1m,
        output_price_per_1m: base_model.output_price_per_1m,
        cache_read_price_per_1m: base_model.cache_read_price_per_1m,
        cache_write_price_per_1m: base_model.cache_write_price_per_1m,
    };
    let mut result: Vec<InputTokenPricingTier> = tiers
        .iter()
        .map(|tier| InputTokenPricingTier {
            threshold_tokens: tier.threshold_tokens,
            threshold_boundary: tier.threshold_boundary,
            pricing: TokenPricing {
                input_price_per_1m: tier.input_cost,
                output_price_per_1m: tier.output_cost,
                cache_read_price_per_1m: tier.cached_input.unwrap_or(base.cache_read_price_per_1m),
                cache_write_price_per_1m: tier
                    .cached_write
                    .unwrap_or(base.cache_write_price_per_1m),
            },
        })
        .collect();
    result.sort_by_key(|tier| tier.threshold_tokens);
    result
}

/// Lowest request-wide input pricing threshold for a catalog model, if any.
/// Kept under the old name for callers compiled against the singular schema.
pub fn long_context_threshold(model_id: &str) -> Option<u64> {
    shared_catalog()
        .and_then(|catalog| shared_model_for_any(catalog, model_id))
        .and_then(|metadata| input_token_pricing_thresholds(metadata).into_iter().next())
}

/// Convenience: provider for a model.
pub fn provider_for(model_id: &str) -> Option<&'static str> {
    catalog().provider_for(model_id)
}

/// Convenience: cloud-eligible models.
pub fn cloud_models() -> Vec<&'static Model> {
    catalog().cloud_models()
}

/// Convenience: all models for a provider.
pub fn models_for(provider: &str) -> Vec<&'static Model> {
    catalog().models_for(provider)
}

/// Convenience: all providers.
pub fn providers() -> Vec<&'static str> {
    catalog().providers()
}

/// Select the preferred live provider model for a catalog model type.
///
/// Model identity stays registry-owned: callers name only the provider and
/// semantic type, while quality and release metadata determine the preferred
/// row. The returned value is the provider wire ID.
pub fn preferred_model_for_type(provider: &str, model_type: &str) -> Option<String> {
    let catalog = shared_catalog()?;
    catalog
        .models
        .values()
        .filter(|model| model.provider == provider && model.model_type == model_type)
        .filter(|model| model.deprecated != Some(true))
        .filter(|model| model.status.as_deref() != Some("deprecated"))
        .max_by(|left, right| {
            let rank = |model: &SharedModelMetadata| match model.quality_tier.as_deref() {
                Some("best") => 3,
                Some("balanced") => 2,
                Some("fast") | Some("economy") => 1,
                _ => 0,
            };
            rank(left)
                .cmp(&rank(right))
                .then_with(|| left.released.cmp(&right.released))
                .then_with(|| left.id.cmp(&right.id))
        })
        .map(|model| {
            model
                .api_model_id
                .clone()
                .unwrap_or_else(|| model.id.clone())
        })
}

/// Return the qualityTier string for a model as declared in models.json.
///
/// Returns `None` for models not in the bundled shared catalog (e.g. Ollama local
/// models or user-defined BYO models).  The returned string is one of:
///   "fast" | "balanced" | "best" | "economy"
///
/// Callers that want a CapabilityTier enum should use `design_system::capability_for_model`
/// which delegates to this function.
pub struct ModelDetail {
    pub best_for: Vec<String>,
    pub deprecation_date: Option<String>,
    pub status: Option<String>,
}

pub fn model_detail(model_id: &str) -> Option<ModelDetail> {
    let catalog = shared_catalog()?;
    let meta = catalog.models.values().find(|meta| {
        let api_id = meta.api_model_id.as_deref().unwrap_or(&meta.id);
        api_id.eq_ignore_ascii_case(model_id) || meta.id.eq_ignore_ascii_case(model_id)
    })?;
    Some(ModelDetail {
        best_for: meta.best_for.clone(),
        deprecation_date: meta.deprecation_date.clone(),
        status: meta.status.clone(),
    })
}

pub fn quality_tier_for_model(model_id: &str) -> Option<String> {
    let Some(catalog) = shared_catalog() else {
        return None;
    };
    // The shared catalog is keyed by canonical ID, but model_id may be an
    // apiModelId. Try both forms without copying either identity here.
    let canonical = catalog
        .models
        .iter()
        .find(|(_, meta)| {
            let api_id = meta.api_model_id.as_deref().unwrap_or(&meta.id);
            api_id.eq_ignore_ascii_case(model_id) || meta.id.eq_ignore_ascii_case(model_id)
        })
        .map(|(k, _)| k.as_str())
        .unwrap_or(model_id);
    catalog
        .models
        .get(canonical)
        .and_then(|m| m.quality_tier.clone())
}

/// True when models.json declares that this model's provider rejects sampling
/// parameters (`temperature`, `top_p`, `top_k`).
///
/// Unknown models return `false`, a local or BYO endpoint gets the caller's
/// normal sampling defaults rather than being silently stripped. Adding a model
/// to this set is a catalog edit (`reasoning.rejectsSamplingParameters` in
/// `models.curation.json`), never a new branch at a call site.
pub enum EffortSupport {
    NotInCatalog,
    Unsupported,
    Any,
    Levels(Vec<String>),
}

pub fn effort_support(model_id: &str) -> EffortSupport {
    let Some(meta) = shared_catalog().and_then(|catalog| direct_model_for_any(catalog, model_id))
    else {
        return EffortSupport::NotInCatalog;
    };
    match meta.reasoning.as_ref() {
        Some(reasoning) if reasoning.capable == Some(true) => {
            if reasoning.supported_efforts.is_empty() {
                EffortSupport::Any
            } else {
                EffortSupport::Levels(reasoning.supported_efforts.clone())
            }
        }
        _ => EffortSupport::Unsupported,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EffortParameter {
    OutputConfigEffort,
    ReasoningEffort,
    ThinkingLevel,
}

fn capable_reasoning_request(model_id: &str) -> Option<&'static SharedReasoningRequest> {
    shared_catalog()
        .and_then(|catalog| direct_model_for_any(catalog, model_id))
        .and_then(|meta| meta.reasoning.as_ref())
        .filter(|reasoning| reasoning.capable == Some(true))
        .and_then(|reasoning| reasoning.request.as_ref())
}

pub fn effort_parameter(model_id: &str) -> Option<EffortParameter> {
    match capable_reasoning_request(model_id)?
        .effort_path
        .as_deref()?
    {
        "output_config.effort" => Some(EffortParameter::OutputConfigEffort),
        "reasoning_effort" => Some(EffortParameter::ReasoningEffort),
        "thinkingConfig.thinkingLevel" => Some(EffortParameter::ThinkingLevel),
        _ => None,
    }
}

pub fn accepts_thinking_budget(model_id: &str) -> bool {
    capable_reasoning_request(model_id).is_some_and(|request| request.budget_path.is_some())
}

const EFFORT_ORDER: [&str; 7] = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];

pub fn nearest_supported_effort<'a>(requested: &str, levels: &'a [String]) -> Option<&'a str> {
    let rank = |level: &str| EFFORT_ORDER.iter().position(|known| *known == level);
    if let Some(exact) = levels.iter().find(|level| *level == requested) {
        return Some(exact.as_str());
    }
    let wanted = rank(requested)?;
    levels
        .iter()
        .filter(|level| level.as_str() != "none")
        .filter_map(|level| rank(level).map(|position| (level, position)))
        .min_by_key(|(_, position)| (position.abs_diff(wanted), usize::MAX - position))
        .map(|(level, _)| level.as_str())
}

pub fn supports_web_search(model_id: &str) -> bool {
    shared_catalog()
        .and_then(|catalog| shared_model_for_any(catalog, model_id))
        .is_some_and(|model| model.capabilities.search || model.capabilities.tools)
}

pub fn accepts_forced_tool_choice(model_id: &str) -> bool {
    shared_catalog()
        .and_then(|catalog| shared_model_for_any(catalog, model_id))
        .and_then(|model| model.provider_compatibility.forced_tool_choice)
        != Some(false)
}

pub fn max_images_per_request(model_id: &str) -> Option<u64> {
    let catalog = shared_catalog()?;
    shared_model_for_any(catalog, model_id)?
        .image_input
        .as_ref()?
        .max_images_per_request
}

pub fn model_rejects_sampling_parameters(model_id: &str) -> bool {
    let Some(catalog) = shared_catalog() else {
        return false;
    };
    direct_model_for_any(catalog, model_id)
        .and_then(|meta| meta.reasoning.as_ref())
        .and_then(|reasoning| reasoning.rejects_sampling_parameters)
        .unwrap_or(false)
}

/// Return the three canonical Anthropic primary models for the v3 model picker,
/// in display order: Opus (flagship) → Sonnet (balanced) → Haiku (fast).
///
/// Each entry is `(api_model_id, display_name, quality_tier)`.
///
/// Resolution: reads `taskRouting.complex_reasoning`, the default model, and
/// `taskRouting.fast_completion` from the shared catalog's anthropic provider
/// block. Returns no entries if models.json is unavailable.
pub fn anthropic_primary_models() -> Vec<(String, String, String)> {
    let Some(catalog) = shared_catalog() else {
        return Vec::new();
    };

    let anthropic = match catalog.providers.get("anthropic") {
        Some(p) => p,
        None => return Vec::new(),
    };

    let routing = anthropic.task_routing.as_ref();

    // Collect the three canonical slot IDs (canonical key → apiModelId).
    let slots: Vec<Option<String>> = vec![
        // complex_reasoning → flagship (Opus)
        routing
            .and_then(|r| r.complex_reasoning.as_deref())
            .and_then(|canonical| api_model_id_for(catalog, canonical)),
        // default model → balanced (Sonnet)
        anthropic
            .default_model
            .as_deref()
            .and_then(|canonical| api_model_id_for(catalog, canonical)),
        // fast_completion → fast (Haiku)
        routing
            .and_then(|r| r.fast_completion.as_deref())
            .and_then(|canonical| api_model_id_for(catalog, canonical)),
    ];

    let mut seen = std::collections::HashSet::new();
    slots
        .into_iter()
        .flatten()
        .filter(|id| seen.insert(id.clone()))
        .map(|api_id| {
            // Resolve display name and quality tier from catalog.
            let (name, tier) = catalog
                .models
                .values()
                .find(|m| m.api_model_id.as_deref().unwrap_or(&m.id) == api_id || m.id == api_id)
                .map(|m| {
                    (
                        m.name.clone(),
                        m.quality_tier
                            .clone()
                            .unwrap_or_else(|| "balanced".to_string()),
                    )
                })
                .unwrap_or_else(|| (api_id.clone(), "balanced".to_string()));
            (api_id, name, tier)
        })
        .collect()
}

/// Return true if a model ID is known to the bundled shared catalog.
///
/// "Known" means the catalog has an entry whose `id` or `apiModelId` matches
/// (case-insensitive).  Ollama local models, user-defined BYO models, and any
/// model ID not yet added to models.json will return `false`.
pub fn is_known_model(model_id: &str) -> bool {
    let Some(catalog) = shared_catalog() else {
        // Can't verify without the catalog, treat as unknown.
        return false;
    };
    let resolved = api_model_id_for_any(catalog, model_id);
    catalog.models.values().any(|meta| {
        let api_id = meta.api_model_id.as_deref().unwrap_or(&meta.id);
        api_id.eq_ignore_ascii_case(model_id)
            || meta.id.eq_ignore_ascii_case(model_id)
            || resolved.as_deref().is_some_and(|id| {
                api_id.eq_ignore_ascii_case(id) || meta.id.eq_ignore_ascii_case(id)
            })
    })
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_vendor_wire_id_resolves_to_the_catalog_id_and_unknown_ids_pass_through() {
        let catalog = shared_catalog().expect("embedded catalog must deserialize");
        let dated = catalog
            .models
            .values()
            .find(|model| {
                model
                    .api_model_id
                    .as_deref()
                    .is_some_and(|api| api != model.id)
            })
            .expect("some model carries a vendor wire id that differs from its id");
        let api_id = dated.api_model_id.clone().expect("checked above");
        assert_eq!(canonical_model_id(&api_id), dated.id);
        assert_eq!(canonical_model_id(&dated.id), dated.id);
        assert_eq!(
            canonical_model_id("a-model-nobody-ships"),
            "a-model-nobody-ships"
        );
    }

    fn assert_source_has_no_catalog_model_literals(file: &str, source: &str) {
        let catalog = shared_catalog().expect("embedded catalog must deserialize");
        for model in catalog.models.values() {
            for id in [Some(model.id.as_str()), model.api_model_id.as_deref()]
                .into_iter()
                .flatten()
            {
                assert!(
                    !source.contains(id),
                    "{file} contains catalog model literal {id}; derive it from model_catalog"
                );
            }
        }
    }

    fn fixture_pricing_tier(
        threshold_tokens: u64,
        threshold_boundary: PricingTierThresholdBoundary,
        input_cost: f64,
    ) -> SharedLongContextPricing {
        SharedLongContextPricing {
            threshold_tokens,
            threshold_boundary,
            input_cost,
            output_cost: input_cost * 2.0,
            cached_input: None,
            cached_write: None,
            _cached_write_1h: None,
        }
    }

    #[test]
    fn ordered_input_pricing_tiers_select_the_greatest_strict_threshold() {
        let tiers = [
            fixture_pricing_tier(128_000, PricingTierThresholdBoundary::Exclusive, 2.0),
            fixture_pricing_tier(256_000, PricingTierThresholdBoundary::Exclusive, 4.0),
        ];
        let selected = |tokens| {
            select_input_token_pricing_tier(&tiers, None, tokens).map(|tier| tier.input_cost)
        };
        assert_eq!(selected(128_000), None);
        assert_eq!(selected(128_001), Some(2.0));
        assert_eq!(selected(256_000), Some(2.0));
        assert_eq!(selected(256_001), Some(4.0));
    }

    /// A band declared `thresholdBoundary: "inclusive"` bills the threshold
    /// token itself, which is how the canonical `applyInputTokenPricingTiers`
    /// in `packages/contracts/types/src/model-catalog.ts` reads it.
    #[test]
    fn inclusive_pricing_tiers_bill_the_threshold_token_itself() {
        let tiers = [fixture_pricing_tier(
            200_000,
            PricingTierThresholdBoundary::Inclusive,
            4.0,
        )];
        let selected = |tokens| {
            select_input_token_pricing_tier(&tiers, None, tokens).map(|tier| tier.input_cost)
        };
        assert_eq!(selected(199_999), None);
        assert_eq!(selected(200_000), Some(4.0));
        assert_eq!(selected(200_001), Some(4.0));
    }

    /// An absent `thresholdBoundary` deserializes to the canonical default, so
    /// a mirror that drops the key keeps billing the threshold token at base.
    #[test]
    fn an_absent_threshold_boundary_defaults_to_exclusive() {
        let tier: SharedLongContextPricing =
            serde_json::from_str(r#"{"thresholdTokens":128000,"inputCost":2,"outputCost":4}"#)
                .expect("a band without a boundary must deserialize");
        assert_eq!(
            tier.threshold_boundary,
            PricingTierThresholdBoundary::Exclusive
        );
        assert!(!tier.admits(128_000));
        assert!(tier.admits(128_001));
    }

    /// Walk every band the shipped catalog declares, not one hand-picked model:
    /// the token below a band's first billable token keeps the preceding rates
    /// and the first billable token itself moves to the band's rates.
    #[test]
    fn every_bundled_pricing_band_bills_from_its_first_billable_token() {
        let catalog = shared_catalog().expect("bundled shared catalog must deserialize");
        let mut banded_models = 0usize;
        let mut bands = 0usize;
        for metadata in catalog.models.values() {
            if metadata.input_token_pricing_tiers.is_empty() {
                continue;
            }
            let Some(model) = find(&metadata.id) else {
                continue;
            };
            let base = TokenPricing {
                input_price_per_1m: model.input_price_per_1m,
                output_price_per_1m: model.output_price_per_1m,
                cache_read_price_per_1m: model.cache_read_price_per_1m,
                cache_write_price_per_1m: model.cache_write_price_per_1m,
            };
            let apply = |tier: &SharedLongContextPricing| TokenPricing {
                input_price_per_1m: tier.input_cost,
                output_price_per_1m: tier.output_cost,
                cache_read_price_per_1m: tier.cached_input.unwrap_or(base.cache_read_price_per_1m),
                cache_write_price_per_1m: tier
                    .cached_write
                    .unwrap_or(base.cache_write_price_per_1m),
            };
            let mut tiers: Vec<&SharedLongContextPricing> =
                metadata.input_token_pricing_tiers.iter().collect();
            tiers.sort_by_key(|tier| tier.threshold_tokens);
            for (index, tier) in tiers.iter().enumerate() {
                let start = match tier.threshold_boundary {
                    PricingTierThresholdBoundary::Inclusive => tier.threshold_tokens,
                    PricingTierThresholdBoundary::Exclusive => tier.threshold_tokens + 1,
                };
                let start =
                    u32::try_from(start).expect("catalog threshold must fit the CLI token counter");
                let below = start
                    .checked_sub(1)
                    .expect("a pricing band must leave a token below it");
                let expected_below = index
                    .checked_sub(1)
                    .map_or(base, |previous| apply(tiers[previous]));
                assert_eq!(
                    token_pricing(&metadata.id, below),
                    Some(expected_below),
                    "{} bills {below} tokens outside the band starting at {start}",
                    metadata.id
                );
                assert_eq!(
                    token_pricing(&metadata.id, start),
                    Some(apply(tier)),
                    "{} bills {start} tokens outside its own band",
                    metadata.id
                );
                bands += 1;
            }
            banded_models += 1;
        }
        assert!(
            banded_models > 0 && bands >= banded_models,
            "the bundled catalog must expose request-input pricing bands, got {bands} across {banded_models} models"
        );
    }

    #[test]
    fn bundled_catalog_not_empty() {
        let cat = Catalog::bundled();
        assert!(cat.count() >= 15);
    }

    #[test]
    fn default_model_exists() {
        let cat = Catalog::bundled();
        assert!(cat.find(default_model()).is_some());
    }

    #[test]
    fn cli_auto_selection_uses_the_canonical_registry_policy() {
        let request = agiworkforce_model_registry::AutoRoutingRequest {
            selection: Some("auto-premium"),
            task_type: agiworkforce_model_registry::RoutingTaskType::Coding,
            subscription_tier: Some("byok"),
            trust_mode: agiworkforce_model_registry::TrustMode::Byok,
            runtime_profile_id: Some("cli/byok-chat"),
            ..agiworkforce_model_registry::AutoRoutingRequest::default()
        };
        let expected = match agiworkforce_model_registry::resolve_auto_route(&request)
            .expect("generated registry must resolve")
        {
            agiworkforce_model_registry::AutoRouteDecision::Selected(selected) => selected,
            agiworkforce_model_registry::AutoRouteDecision::Unavailable(unavailable) => {
                panic!("BYOK coding route unavailable: {:?}", unavailable.reasons)
            }
        };
        let selected = resolve_auto_model(
            "auto-premium",
            agiworkforce_model_registry::RoutingTaskType::Coding,
            "byok",
            agiworkforce_model_registry::TrustMode::Byok,
        )
        .expect("BYOK coding route should be available");

        assert_eq!(selected.model_key, expected.model_key);
        assert_eq!(selected.provider_model_id, expected.provider_model_id);
        assert_eq!(selected.upstream_provider, expected.provider);
        assert!(!selected.provider_model_id.starts_with("auto"));
    }

    /// A managed Auto route reaches the dispatch gate in
    /// `provider_dispatch::resolve_selected_provider`, which rejects any model
    /// the catalog does not mark cloud-eligible. Resolving a gateway route's
    /// upstream id against the catalog once matched an unrelated row and made
    /// the economy default undispatchable, so every managed tier is checked.
    #[test]
    fn managed_auto_routes_resolve_to_cloud_eligible_catalog_models() {
        let mut checked = 0;
        for tier in [
            "free",
            "basic",
            "premium",
            "max",
            "ultra",
            "team",
            "enterprise",
        ] {
            for selection in ["auto-economy", "auto-balanced", "auto-premium"] {
                let Ok(selected) = resolve_auto_model(
                    selection,
                    RoutingTaskType::SimpleChat,
                    tier,
                    TrustMode::ManagedCloud,
                ) else {
                    continue;
                };
                let model = find(&selected.provider_model_id).unwrap_or_else(|| {
                    panic!(
                        "{tier}/{selection} resolved to '{}', which this catalog cannot dispatch",
                        selected.provider_model_id
                    )
                });
                assert!(
                    model.cloud_eligible,
                    "{tier}/{selection} resolved to '{}', which the catalog does not mark cloud-eligible",
                    selected.provider_model_id
                );
                checked += 1;
            }
        }
        assert!(checked > 0, "no managed Auto route resolved to check");
    }

    /// Several ladder slots can resolve to one model through different
    /// harnesses. Rotating through the same model twice wastes a retry.
    #[test]
    fn auto_fallback_chains_never_repeat_a_model() {
        for tier in ["byok", "free", "premium", "max"] {
            for trust in [TrustMode::Byok, TrustMode::ManagedCloud] {
                let Ok(selected) =
                    resolve_auto_model("auto-economy", RoutingTaskType::SimpleChat, tier, trust)
                else {
                    continue;
                };
                let mut seen = HashSet::from([selected.provider_model_id.clone()]);
                for fallback in &selected.fallback_provider_model_ids {
                    assert!(
                        seen.insert(fallback.clone()),
                        "{tier}/{trust:?} rotates through '{fallback}' twice"
                    );
                }
            }
        }
    }

    /// The registry ladder spans gateway and marketplace routes whose upstream
    /// id is namespaced. Those cannot be rotated to by a direct BYOK transport,
    /// so the CLI adapter must drop them rather than hand out a dead fallback.
    #[test]
    fn cli_auto_fallbacks_are_all_dispatchable_catalog_models() {
        let selected = resolve_auto_model(
            "auto-economy",
            RoutingTaskType::SimpleChat,
            "byok",
            TrustMode::Byok,
        )
        .expect("BYOK economy route should be available");

        let mut seen = HashSet::new();
        for provider_model_id in &selected.fallback_provider_model_ids {
            assert!(
                seen.insert(provider_model_id.clone()),
                "duplicate fallback {provider_model_id}"
            );
            assert_ne!(*provider_model_id, selected.provider_model_id);
            assert!(
                find(provider_model_id).is_some(),
                "fallback {provider_model_id} is not a dispatchable catalog model"
            );
        }
    }

    #[test]
    fn every_effort_parameter_the_catalog_names_is_one_the_cli_can_send() {
        let catalog = shared_catalog().expect("embedded catalog must deserialize");
        let mut named = 0;
        for model in catalog.models.values() {
            let Some(request) = model
                .reasoning
                .as_ref()
                .filter(|reasoning| reasoning.capable == Some(true))
                .and_then(|reasoning| reasoning.request.as_ref())
            else {
                continue;
            };
            if let Some(path) = request.effort_path.as_deref() {
                named += 1;
                assert!(
                    effort_parameter(&model.id).is_some(),
                    "{} names {path}, which the CLI does not send",
                    model.id
                );
            }
            assert_eq!(
                accepts_thinking_budget(&model.id),
                request.budget_path.is_some(),
                "{}",
                model.id
            );
        }
        assert!(named > 0);
    }

    #[test]
    fn api_wire_id_resolves_dotted_display_id_to_wire_id() {
        let catalog = shared_catalog().expect("embedded catalog must deserialize");
        for model in catalog.models.values() {
            let expected = model.api_model_id.as_deref().unwrap_or(&model.id);
            assert_eq!(api_wire_id(&model.id), expected);
            assert_eq!(api_wire_id(expected), expected);
            assert_eq!(api_wire_id(&model.id.to_ascii_uppercase()), expected);
        }
        // Unknown ids (local/Ollama/custom) fall through unchanged.
        assert_eq!(
            api_wire_id("fixture-local-model:latest"),
            "fixture-local-model:latest"
        );
    }

    #[test]
    fn a_providers_own_alias_projects_its_successor_and_foreign_migrations_do_not() {
        let catalog = shared_catalog().expect("embedded catalog must deserialize");
        let mut own_aliases = 0;
        for (provider_id, provider) in &catalog.providers {
            for (alias, canonical) in &provider.canonicalization {
                let Some(successor) = catalog.models.get(canonical) else {
                    continue;
                };
                let known_model = catalog.models.values().any(|model| {
                    model.id.eq_ignore_ascii_case(alias)
                        || model
                            .api_model_id
                            .as_deref()
                            .is_some_and(|api_id| api_id.eq_ignore_ascii_case(alias))
                });
                if known_model {
                    continue;
                }
                let successor_wire = successor.api_model_id.as_deref().unwrap_or(&successor.id);
                if successor.provider == *provider_id {
                    own_aliases += 1;
                    assert_eq!(api_wire_id(alias), successor_wire, "{alias}");
                    assert_eq!(
                        api_wire_id(&alias.to_ascii_uppercase()),
                        successor_wire,
                        "{alias}"
                    );
                    assert_eq!(
                        model_rejects_sampling_parameters(alias),
                        model_rejects_sampling_parameters(successor_wire),
                        "{alias}"
                    );
                    match (effort_support(alias), effort_support(successor_wire)) {
                        (EffortSupport::NotInCatalog, _) => {
                            panic!("{alias} must resolve to its successor's effort support")
                        }
                        (EffortSupport::Levels(alias_levels), EffortSupport::Levels(levels)) => {
                            assert_eq!(alias_levels, levels, "{alias}");
                        }
                        (EffortSupport::Any, EffortSupport::Any)
                        | (EffortSupport::Unsupported, EffortSupport::Unsupported) => {}
                        _ => panic!("{alias} must carry its successor's effort support"),
                    }
                } else {
                    assert_eq!(api_wire_id(alias), alias.as_str(), "{alias}");
                    assert!(
                        matches!(effort_support(alias), EffortSupport::NotInCatalog),
                        "{alias}"
                    );
                }
            }
        }
        assert!(
            own_aliases > 0,
            "the catalog must declare a provider alias for this proof to read"
        );
    }

    #[test]
    fn all_providers_represented() {
        // nvidia_nim and open_router are supported provider slots but the
        // 2026-07 catalog restructure zeroed out their model lists (dead
        // free-tier entries retired), no bundled models to assert on. perplexity
        // has no bundled model for the same reason: its search chat models were
        // retired on 2026-09-27 and the catalog marks every one of them
        // deprecated, so its grouping is checked on a catalog that holds one.
        let mut models = bundled_models();
        let template = models
            .iter()
            .find(|model| model.provider == "anthropic")
            .expect("a bundled model to copy")
            .clone();
        models.push(Model {
            id: "fixture-perplexity-model".to_string(),
            provider: "perplexity".to_string(),
            ..template
        });
        let cat = Catalog::from_models(models);
        for p in [
            "anthropic",
            "openai",
            "google",
            "minimax",
            "xai",
            "deepseek",
            "perplexity",
            "qwen",
            "zhipu",
            "moonshot",
        ] {
            assert!(!cat.models_for(p).is_empty(), "Missing: {}", p);
        }
        assert!(
            Catalog::bundled().models_for("perplexity").is_empty(),
            "a retired provider must not list a model the CLI would route to"
        );
    }

    #[test]
    fn introductory_prices_end_on_their_published_dates() {
        use chrono::{TimeZone, Utc};
        let catalog = shared_catalog().expect("the shared catalog parses");
        let at = |year, month, day, hour, minute, second| {
            Utc.with_ymd_and_hms(year, month, day, hour, minute, second)
                .single()
                .expect("a valid instant")
        };
        let mut served = 0;
        // The introductory price that ended on 2026-12-01 is gone from the catalog, which now
        // lists that model's post-rise price as its base, so 2027-01-01 is the one date left.
        for (expiry, last_second_before, first_second_after) in [(
            "2027-01-01T00:00:00Z",
            at(2026, 12, 31, 23, 59, 59),
            at(2027, 1, 1, 0, 0, 0),
        )] {
            let ending: Vec<&SharedModelMetadata> = catalog
                .models
                .values()
                .filter(|model| model.promo_expires_at.as_deref() == Some(expiry))
                .collect();
            assert!(!ending.is_empty(), "no model's promotion ends at {expiry}");
            let before_models = shared_bundled_models_at(last_second_before).expect("catalog");
            let after_models = shared_bundled_models_at(first_second_after).expect("catalog");
            for model in ending {
                let before = model.rates_at(last_second_before);
                let after = model.rates_at(first_second_after);
                assert_eq!(after.input, before.input * 2.0, "{} input", model.id);
                assert_eq!(after.output, before.output * 2.0, "{} output", model.id);
                let wire_id = model
                    .api_model_id
                    .clone()
                    .unwrap_or_else(|| model.id.clone());
                let price_of = |models: &[Model]| {
                    models
                        .iter()
                        .find(|candidate| candidate.id == wire_id)
                        .map(|candidate| {
                            (candidate.input_price_per_1m, candidate.output_price_per_1m)
                        })
                };
                // A promotional model the CLI does not serve (speech, for one) is
                // not in the list; the ones it does serve must follow the date.
                if let Some(before_price) = price_of(&before_models) {
                    assert_eq!(before_price, (before.input, before.output));
                    assert_eq!(price_of(&after_models), Some((after.input, after.output)));
                    served += 1;
                }
            }
        }
        // An expiry may belong only to a model the CLI does not serve (the 2027-01-01 one belongs
        // to a speech model). When no served model carries a promotion, a served model's own
        // catalog entry, given a doubling promotion, stands in: the CLI lists a model at
        // `rates_at`, so this is the rule a served model's listed price follows.
        if served == 0 {
            let today = at(2026, 12, 2, 0, 0, 0);
            let listed = shared_bundled_models_at(today).expect("catalog");
            let wire_id_of = |model: &SharedModelMetadata| {
                model
                    .api_model_id
                    .clone()
                    .unwrap_or_else(|| model.id.clone())
            };
            let (key, model) = catalog
                .models
                .iter()
                .find(|(_, model)| {
                    model.input_cost > 0.0
                        && listed
                            .iter()
                            .any(|candidate| candidate.id == wire_id_of(model))
                })
                .expect("the CLI serves a priced model");
            let mut root: serde_json::Value =
                serde_json::from_str(SHARED_MODELS_JSON).expect("the shared catalog parses");
            let entry = root["models"][key.as_str()]
                .as_object_mut()
                .expect("the served model's entry");
            entry.insert("promo_expires_at".into(), "2030-01-01T00:00:00Z".into());
            entry.insert(
                "post_promo_prices".into(),
                serde_json::json!({
                    "input": model.input_cost * 2.0,
                    "output": model.output_cost * 2.0,
                }),
            );
            let stand_in: SharedModelMetadata =
                serde_json::from_value(serde_json::Value::Object(entry.clone()))
                    .expect("the stand-in parses");
            let before = stand_in.rates_at(at(2029, 12, 31, 23, 59, 59));
            let after = stand_in.rates_at(at(2030, 1, 1, 0, 0, 0));
            assert_eq!(
                (before.input, before.output),
                (model.input_cost, model.output_cost)
            );
            assert_eq!(
                (after.input, after.output),
                (model.input_cost * 2.0, model.output_cost * 2.0)
            );
            served += 1;
        }
        assert!(
            served > 0,
            "the CLI serves no model with an introductory price"
        );
    }

    #[test]
    fn cloud_models_carry_prices() {
        let cat = Catalog::bundled();
        for m in cat.cloud_models() {
            assert!(m.input_price_per_1m >= 0.0, "{} price must parse", m.id);
            assert!(m.output_price_per_1m >= 0.0, "{} price must parse", m.id);
        }
        assert!(
            cat.cloud_models()
                .iter()
                .any(|m| m.input_price_per_1m > 0.0),
            "paid cloud models must remain in the catalog"
        );
    }

    #[test]
    fn context_window_lookup() {
        let cat = Catalog::bundled();
        // context_window() resolves every catalog model by the id the catalog
        // actually uses (its apiModelId) and returns that model's declared
        // window, no hardcoded ids, so it never goes stale and it catches
        // id-form regressions across the whole catalog.
        for m in cat.cloud_models() {
            assert!(
                m.context_window > 0,
                "{} should declare a positive context window",
                m.id
            );
            assert_eq!(
                cat.context_window(&m.id),
                m.context_window,
                "{} window lookup",
                m.id
            );
        }
        assert_eq!(
            cat.context_window("fixture-unknown-model"),
            DEFAULT_CONTEXT_WINDOW
        );

        let shared = shared_catalog().expect("the embedded shared catalog must parse");
        let media = shared
            .models
            .values()
            .find(|model| {
                model.context_window.is_none() && !supports_cli_model_type(&model.model_type)
            })
            .expect("canonical catalog must contain a contextless media entry");
        assert_eq!(media.context_window, None);
        assert!(
            !supports_cli_model_type(&media.model_type),
            "a contextless media API must be excluded instead of inheriting the CLI fallback"
        );
    }

    #[test]
    fn unreleased_models_stay_out_of_the_catalog_and_the_default() {
        let shared = shared_catalog().expect("the embedded shared catalog must parse");
        let unreleased: Vec<&SharedModelMetadata> = shared
            .models
            .values()
            .filter(|model| !is_servable_availability(model.availability.as_deref()))
            .collect();
        assert!(
            !unreleased.is_empty(),
            "canonical catalog must contain an unreleased entry, or this test checks nothing"
        );
        let cat = Catalog::bundled();
        let default_model = pick_fallback_default_model();
        for model in unreleased {
            let api_id = model.api_model_id.as_deref().unwrap_or(&model.id);
            assert!(
                cat.all().iter().all(|entry| entry.id != api_id),
                "{} is not released and must not be selectable",
                model.id
            );
            assert_ne!(
                default_model, api_id,
                "{} must never be the default",
                model.id
            );
        }
    }

    #[test]
    fn pricing_lookup() {
        let cat = Catalog::bundled();
        // pricing() resolves every cloud model by its own id (catches id-form
        // regressions) and returns its declared prices; cloud models are paid.
        for m in cat.cloud_models() {
            assert_eq!(
                cat.pricing(&m.id),
                (m.input_price_per_1m, m.output_price_per_1m),
                "{} pricing lookup",
                m.id
            );
            assert!(
                m.input_price_per_1m >= 0.0,
                "{} pricing must parse (input)",
                m.id
            );
        }
        // Unknown model → no pricing.
        assert_eq!(cat.pricing("totally-unknown-model"), (0.0, 0.0));
    }

    #[test]
    fn provider_detection() {
        // nvidia and openrouter carry no bundled models post-restructure;
        // see all_providers_represented above.
        let cat = Catalog::bundled();
        for provider in ["anthropic", "openai", "google", "xai", "deepseek", "qwen"] {
            let model = cat
                .models_for(provider)
                .into_iter()
                .next()
                .unwrap_or_else(|| panic!("expected {provider} model in bundled catalog"));
            assert_eq!(cat.provider_for(&model.id), Some(provider), "{}", model.id);
        }
        assert_eq!(cat.provider_for("fixture-unknown-model-one"), None);
        assert_eq!(cat.provider_for("fixture-unknown-model-two"), None);
    }

    #[test]
    fn no_duplicate_ids() {
        let cat = Catalog::bundled();
        let mut ids: Vec<&str> = cat.all().iter().map(|m| m.id.as_str()).collect();
        let count = ids.len();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), count, "Duplicate model IDs");
    }

    /// rule-models-json: fast_completion_model must resolve to a model that exists
    /// in the bundled catalog for both anthropic and openai providers.
    #[test]
    fn fast_completion_model_exists_in_catalog() {
        let cat = Catalog::bundled();
        for provider in ["anthropic", "openai", "google"] {
            let model_id = fast_completion_model(provider);
            assert!(
                cat.find(&model_id).is_some(),
                "fast_completion_model({provider}) returned \"{model_id}\" \
                 which is not in the bundled catalog, add it to bundled_models() \
                 or fix the models.json taskRouting entry"
            );
        }
    }

    /// rule-models-json: the fast_completion_model for openai must be an openai model.
    #[test]
    fn fast_completion_model_correct_provider() {
        let cat = Catalog::bundled();
        let openai_fast = fast_completion_model("openai");
        let m = cat.find(&openai_fast).unwrap_or_else(|| {
            panic!("fast_completion_model(openai) = {openai_fast} not in catalog")
        });
        assert_eq!(
            m.provider, "openai",
            "fast_completion_model(openai) should be an openai model, got provider={}",
            m.provider
        );

        let anthropic_fast = fast_completion_model("anthropic");
        let m = cat.find(&anthropic_fast).unwrap_or_else(|| {
            panic!("fast_completion_model(anthropic) = {anthropic_fast} not in catalog")
        });
        assert_eq!(
            m.provider, "anthropic",
            "fast_completion_model(anthropic) should be an anthropic model, got provider={}",
            m.provider
        );
    }

    /// Keep the live TUI free of every current catalog identity, including
    /// provider wire IDs that differ from canonical keys.
    #[test]
    fn no_hardcoded_model_ids_in_tui() {
        let tui_app_src = include_str!("tui/tui_app.rs");
        assert_source_has_no_catalog_model_literals("tui_app.rs", tui_app_src);
    }

    // ── New tests for the 4 hardcoded-model-id violation fixes ──────────────

    /// Site 2 fix: quality_tier_for_model() resolves to meaningful tiers for
    /// known models, driving capability_for_model() without hardcoded literals.
    #[test]
    fn quality_tier_for_known_models() {
        let shared = shared_catalog().expect("embedded catalog must deserialize");
        for model in shared
            .models
            .values()
            .filter(|model| model.quality_tier.is_some())
        {
            assert_eq!(
                quality_tier_for_model(&model.id),
                model.quality_tier,
                "quality tier must come from catalog metadata for {}",
                model.id
            );
        }
    }

    /// Site 2 fix: quality_tier_for_model() returns None for models not in the
    /// shared catalog (e.g. local Ollama models, user BYO endpoints).
    #[test]
    fn quality_tier_for_unknown_model_is_none() {
        assert!(
            quality_tier_for_model("fixture-local-model:latest").is_none(),
            "a synthetic local model is not in the shared catalog, \
             quality_tier_for_model should return None"
        );
        assert!(
            quality_tier_for_model("fixture-custom-byo-endpoint").is_none(),
            "user BYO model ID should return None from quality_tier_for_model"
        );
    }

    /// is_known_model() returns true for catalog IDs and false for unknown IDs.
    #[test]
    fn is_known_model_reflects_catalog() {
        // Active models present in models.json must be known.
        for model in catalog()
            .all()
            .iter()
            .filter(|model| model.status == "active")
        {
            assert!(is_known_model(&model.id), "{} should be known", model.id);
        }
        // Models that are NOT in models.json must be unknown.
        assert!(!is_known_model("fixture-unknown-provider-model"));
    }

    /// Site 4 fix: pick_fallback_default_model() returns a non-empty model ID
    /// derived from the embedded catalog or explicit env, not a hardcoded literal.
    #[test]
    fn fallback_default_model_is_derivable() {
        let fallback = pick_fallback_default_model();
        assert!(
            !fallback.is_empty(),
            "pick_fallback_default_model() must not return an empty string"
        );
        assert!(
            is_known_model(&fallback),
            "pick_fallback_default_model() = \"{fallback}\" is not in the shared catalog"
        );
    }

    /// Onboarding must derive every displayed model from the catalog.
    #[test]
    fn no_hardcoded_model_ids_in_onboarding() {
        let onboarding_src = include_str!("onboarding.rs");
        assert_source_has_no_catalog_model_literals("onboarding.rs", onboarding_src);
    }

    /// Voice transcription selects a live OpenAI STT row from canonical metadata.
    #[test]
    fn preferred_voice_stt_model_is_live_openai_catalog_row() {
        let model_id = preferred_model_for_type("openai", "stt")
            .expect("catalog must contain a live OpenAI speech-to-text model");
        let catalog = shared_catalog().expect("bundled models.json must parse");
        let entry = shared_model_for_any(catalog, &model_id)
            .expect("selected speech-to-text model must resolve in catalog");
        assert_eq!(entry.model_type, "stt");
        assert_eq!(entry.provider, "openai");
        assert_ne!(entry.deprecated, Some(true));
    }

    /// design_system.rs derives production capability tiers from the catalog.
    #[test]
    fn no_hardcoded_model_ids_in_design_system() {
        let ds_src = include_str!("design_system.rs");
        let production_src = ds_src.split("#[cfg(test)]").next().unwrap_or(ds_src);
        assert_source_has_no_catalog_model_literals("design_system.rs", production_src);
    }

    #[test]
    fn a_locked_model_names_the_plan_by_the_tier_label_the_cli_shows() {
        use crate::tier_cache::UserTier;
        let flagship = tier_allowed_models("flagship_additions");
        let premium_model = ["premium_additions", "economy"]
            .into_iter()
            .flat_map(tier_allowed_models)
            .find(|id| !flagship.contains(id))
            .expect("catalog must list a model below the flagship slot");
        let max_model = flagship
            .first()
            .expect("catalog must list a flagship model");
        assert_eq!(
            managed_plan_needed(&premium_model),
            Some(UserTier::Premium.label())
        );
        assert_eq!(managed_plan_needed(max_model), Some(UserTier::Max.label()));
        assert_eq!(managed_plan_needed("a-model-nobody-ships"), None);
    }

    #[test]
    fn the_cli_model_admission_and_minimum_plan_answer_as_recorded_for_every_spelling() {
        use crate::tier_cache::plan_conformance::{conform, OwnedCopy, Probe, Scope};
        use serde_json::{json, Value};

        const COPIES: [OwnedCopy; 2] = [
            OwnedCopy {
                id: "cli.canAccessModel",
                scope: Scope::Spelling,
                question: "modelAdmission",
                source: "apps/cli/src/model_catalog.rs can_access_model_for_tier after tier_cache::parse_tier",
                per_sample: true,
            },
            OwnedCopy {
                id: "cli.managedPlanNeeded",
                scope: Scope::Model,
                question: "minimumPlanLabel",
                source: "apps/cli/src/model_catalog.rs managed_plan_needed",
                per_sample: false,
            },
        ];

        conform(&COPIES, &|probe: &Probe| {
            let model = &probe.model.expect("model answers name a sample").model_id;
            match probe.copy {
                "cli.canAccessModel" => crate::tier_cache::parse_tier(
                    probe.spelling.expect("admission answers are per spelling"),
                )
                .map_or(Value::Null, |tier| {
                    json!(can_access_model_for_tier(model, &tier))
                }),
                "cli.managedPlanNeeded" => {
                    managed_plan_needed(model).map_or(Value::Null, |plan| json!(plan))
                }
                other => panic!("model_catalog does not own the {other} answer"),
            }
        });
    }
}
