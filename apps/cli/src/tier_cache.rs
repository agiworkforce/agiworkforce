//! Tier cache, async managed-account tier query with a short on-disk TTL.
//!
//! The CLI calls `resolve_user_tier()` at startup to determine which model pool
//! to default to.  It writes the result to
//! `~/.agiworkforce/cache/tier.toml` so subsequent runs don't block on a
//! network call.
//!
//! ## Tier model
//! Canonical billing tiers (from `packages/contracts/types/src/billing-catalog.ts`):
//!   `free` | `premium` | `max` | `ultra` | `team` | `enterprise`
//! The CLI also tracks `byok` for Local/BYOK sessions (not a server-side tier).
//! Customer-facing tier identity stays exact here. Model routing may group
//! Team with Premium and Ultra with Max, but account/status UI must not relabel
//! what the customer purchased.
//!
//! ## Flow
//! 1. Check `~/.agiworkforce/cache/tier.toml`, if present and younger than
//!    `TIER_CACHE_TTL`, return cached tier.
//! 2. Query `AGIWORKFORCE_API_BASE/api/me` with `Authorization: Bearer <AGIWORKFORCE_JWT>`.
//! 3. Write result to cache.  On any error, return `None` (caller uses config default).
//!
//! ## Security
//! - JWT is read from `AGIWORKFORCE_JWT`, then the OS credential store populated
//!   by `agi login`, then the legacy `~/.agiworkforce/auth.toml`.
//! - Request always uses HTTPS, and only to an allowlisted `*.agiworkforce.com` host.
//! - Cache file is written atomically via temp-file + rename.
//! - Timeout: 3 seconds, never blocks interactive startup visibly.

#![allow(dead_code)]

use anyhow::Result;
use serde::{Deserialize, Serialize};

use agiworkforce_model_registry::current_plan_key;
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/// Time-to-live for the on-disk tier cache before we re-query. Owned here and
/// nowhere else: a plan change must surface within this window.
const TIER_CACHE_TTL: Duration = Duration::from_secs(300);

/// Maximum time to wait for the tier API call.  If the server doesn't respond
/// within this window we return `None` and let the caller use a sensible default.
const TIER_FETCH_TIMEOUT: Duration = Duration::from_secs(3);

/// Cache file path relative to `~/.agiworkforce/`.
const TIER_CACHE_FILE: &str = "cache/tier.toml";

/// Default API base used when `AGIWORKFORCE_API_BASE` is not set.
/// `/api/me` lives on the root host (verified: apps/web/app/api/me/route.ts).
const DEFAULT_API_BASE: &str = "https://agiworkforce.com";

pub fn default_api_base() -> &'static str {
    DEFAULT_API_BASE
}

#[derive(Clone)]
pub(crate) struct ManagedRequestContext {
    pub(crate) jwt: Option<String>,
    pub(crate) base: String,
    pub(crate) owner: Option<String>,
}

fn cache_owner(base: &str, jwt: Option<&str>) -> Option<String> {
    use sha2::{Digest, Sha256};
    let identity = match jwt {
        None => vec!["anonymous".to_string()],
        Some(jwt) => match crate::auth::jwt_session_identity(jwt) {
            Some((subject, session)) => vec!["session".to_string(), subject, session],
            None => {
                let subject = crate::auth::jwt_subject(jwt)?;
                vec![
                    "legacy".to_string(),
                    subject,
                    crate::hex::encode(&Sha256::digest(jwt.as_bytes())),
                ]
            }
        },
    };
    let serialized = serde_json::to_vec(&("managed-cache-v1", base, identity)).ok()?;
    Some(crate::hex::encode(&Sha256::digest(serialized)))
}

fn optional_environment(name: &str) -> Result<Option<String>> {
    match std::env::var(name) {
        Ok(value) => Ok(Some(value)),
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(std::env::VarError::NotUnicode(_)) => {
            anyhow::bail!("Managed configuration is not valid Unicode")
        }
    }
}

impl ManagedRequestContext {
    fn from_store(store: Result<crate::auth::AuthStore>) -> Result<Self> {
        let raw = optional_environment("AGIWORKFORCE_API_BASE")?
            .unwrap_or_else(|| DEFAULT_API_BASE.to_string());
        let base = resolve_agi_api_base(&raw)
            .ok_or_else(|| anyhow::anyhow!("Managed API endpoint is not trusted"))?;
        let jwt = match optional_environment("AGIWORKFORCE_JWT")?.filter(|jwt| !jwt.is_empty()) {
            Some(jwt) => Some(jwt),
            None => jwt_from_auth_store_for(&store?, &base),
        };
        let owner = cache_owner(&base, jwt.as_deref());
        Ok(Self { jwt, base, owner })
    }

    pub(crate) fn capture() -> Result<Self> {
        crate::auth::AuthStore::with_snapshot(Self::from_store)?
    }

    pub(crate) fn for_token(jwt: &str) -> Result<Self> {
        let context = Self::capture()?;
        anyhow::ensure!(
            context.jwt.as_deref() == Some(jwt),
            "Your AGI account changed; retry the request"
        );
        Ok(context)
    }

    // The callback holds the auth lock and must not capture or reload credentials.
    pub(crate) fn with_current<T>(&self, read: impl FnOnce() -> T) -> Option<T> {
        crate::auth::AuthStore::with_snapshot(|store| {
            let current = Self::from_store(store).ok()?;
            self.matches_current(&current).then(read)
        })
        .ok()
        .flatten()
    }

    fn with_current_token<T>(&self, read: impl FnOnce() -> T) -> Option<T> {
        crate::auth::AuthStore::with_snapshot(|store| {
            let current = Self::from_store(store).ok()?;
            (self.base == current.base && self.jwt == current.jwt).then(read)
        })
        .ok()
        .flatten()
    }

    fn matches_current(&self, current: &Self) -> bool {
        self.base == current.base
            && match (&self.owner, &current.owner) {
                (Some(expected), Some(actual)) => expected == actual,
                _ => self.jwt == current.jwt,
            }
    }

    pub(crate) fn is_current(&self) -> bool {
        self.with_current(|| ()).is_some()
    }

    pub(crate) fn invalidate_if_current_token(&self) {
        if let Some(jwt) = self.jwt.as_deref() {
            invalidate_for_request(&self.base, jwt);
        }
    }
}

pub(crate) fn invalidate_for_request(base: &str, jwt: &str) {
    let _ = crate::auth::AuthStore::with_snapshot(|store| {
        if let Ok(current) = ManagedRequestContext::from_store(store) {
            if current.base == base && current.jwt.as_deref() == Some(jwt) {
                invalidate_tier_cache();
            }
        }
    });
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/// User's current subscription tier as returned by the AGI Workforce API.
///
/// Mirrors the managed tiers in `packages/contracts/types/src/billing-catalog.ts`:
///   `free` | `premium` | `max` | `ultra` | `team` | `team_premium` | `enterprise`
/// Plus `Byok` and `LocalOnly`, the catalog's two plans without managed cloud:
/// the user's own provider key, or Local Mode. They stay distinct so an account
/// is never shown as the one it is not.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[derive(Default)]
pub enum UserTier {
    #[default]
    Free,
    Premium,
    Max,
    Ultra,
    Team,
    #[serde(rename = "team_premium")]
    TeamPremium,
    Enterprise,
    /// BYOK: the user's own provider key, billed by the provider.
    Byok,
    /// Local Mode (`local-only`): models on the user's own machine only.
    #[serde(rename = "local-only")]
    LocalOnly,
}

impl UserTier {
    /// Returns the economy-bucket model ID that the CLI should default to when
    /// no explicit `--model` is specified for this tier.
    ///
    /// All managed tiers default to the economy workhorse
    /// (first `tierAllowedModels.economy` entry in models.json).  The economy default
    /// is the safest choice for a CLI where the user hasn't pinned a model; it does NOT
    /// restrict which models the user can select via `--model`.
    ///
    /// BYOK → `None` (no managed-cloud default; callers must require `--model`).
    pub fn default_model_id(&self) -> Option<&'static str> {
        match self {
            UserTier::Free
            | UserTier::Premium
            | UserTier::Max
            | UserTier::Ultra
            | UserTier::Team
            | UserTier::TeamPremium
            | UserTier::Enterprise => Some(crate::model_catalog::economy_default_model()),
            UserTier::Byok | UserTier::LocalOnly => None,
        }
    }

    /// Human-readable tier label for status-bar display.
    pub fn label(&self) -> &'static str {
        match self {
            UserTier::Free => "Free",
            UserTier::Premium => "Premium",
            UserTier::Max => "Max",
            UserTier::Ultra => "Ultra",
            UserTier::Team => "Team",
            UserTier::TeamPremium => "Team Premium",
            UserTier::Enterprise => "Enterprise",
            UserTier::Byok => "Your key",
            UserTier::LocalOnly => "Local Mode",
        }
    }

    /// Canonical bucket used by the shared managed-cloud Auto router.
    ///
    /// Each plan routes as its own bucket in the registry's `routing_tier`:
    /// Team with the Premium roster, Ultra and Team Premium with the Max roster. BYOK and Local Mode hold no managed plan, so a managed route
    /// for them gets the Free policy; that names the route, not the account.
    pub fn managed_auto_routing_tier(&self) -> &'static str {
        match self {
            UserTier::Free | UserTier::Byok | UserTier::LocalOnly => "free",
            UserTier::Premium | UserTier::Team => "premium",
            UserTier::Max | UserTier::Ultra | UserTier::TeamPremium => "max",
            UserTier::Enterprise => "enterprise",
        }
    }
}

impl std::fmt::Display for UserTier {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.label())
    }
}

// ---------------------------------------------------------------------------
// On-disk cache envelope
// ---------------------------------------------------------------------------

/// TOML file written to `~/.agiworkforce/cache/tier.toml`.
/// Only the tier string and timestamp are persisted, no token/credit fields
/// (the flat subscription model has no usage metering on the CLI side).
#[derive(Debug, Serialize, Deserialize)]
struct TierCacheEnvelope {
    #[serde(default)]
    owner: Option<String>,
    /// The resolved tier string (must parse as `UserTier`).
    tier: String,
    /// Unix timestamp (seconds) when the cache was written.
    cached_at: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    capability_handshake: Option<CapabilityDocumentWire>,
}

pub const CLOUD_MODELS_CAPABILITY: &str = "canUseCloudModels";
pub const IMAGES_CAPABILITY: &str = "canUseImages";
pub const WEB_SEARCH_CAPABILITY: &str = "canUseWebSearch";
pub const VOICE_CAPABILITY: &str = "canUseVoice";
pub const CONNECTORS_CAPABILITY: &str = "canUseConnectors";
pub const PLUGINS_CAPABILITY: &str = "canUsePlugins";
pub const SKILLS_CAPABILITY: &str = "canUseSkills";
pub const MARKETPLACE_CAPABILITY: &str = "canUseMarketplace";

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct CapabilityDocumentWire {
    #[serde(default)]
    pub granted: Vec<String>,
    #[serde(default, rename = "deniedBy")]
    pub denied_by: HashMap<String, Vec<String>>,
    #[serde(default)]
    pub sources: HashMap<String, String>,
    #[serde(default)]
    pub limits: Vec<CapabilityLimitWire>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityLimitWire {
    pub id: String,
    #[serde(default)]
    pub capability_id: Option<String>,
    #[serde(default)]
    pub limit: Option<f64>,
    pub unit: String,
    pub window: String,
    #[serde(default)]
    pub resets_at: Option<String>,
    pub policy_source: String,
}

impl CapabilityDocumentWire {
    pub fn allows(&self, capability: &str) -> bool {
        self.granted.iter().any(|granted| granted == capability)
            && self.denied_by.get(capability).is_none_or(Vec::is_empty)
    }

    pub fn denying_layer(&self, capability: &str) -> Option<&str> {
        self.denied_by
            .get(capability)
            .and_then(|layers| layers.first())
            .map(String::as_str)
    }
}

fn tier_cache_path() -> Option<PathBuf> {
    crate::config::CliConfig::config_dir()
        .ok()
        .map(|dir| dir.join(TIER_CACHE_FILE))
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn cache_is_fresh(cached_at: u64, now: u64) -> bool {
    cached_at <= now && now - cached_at <= TIER_CACHE_TTL.as_secs()
}

fn read_fresh_envelope(context: &ManagedRequestContext) -> Option<TierCacheEnvelope> {
    let owner = context.owner.as_ref()?;
    let content = std::fs::read_to_string(tier_cache_path()?).ok()?;
    let envelope: TierCacheEnvelope = toml::from_str(&content).ok()?;
    (envelope.owner.as_ref() == Some(owner) && cache_is_fresh(envelope.cached_at, now_secs()))
        .then_some(envelope)
}

/// Read the cached tier from disk, returning `None` if absent or expired.
pub fn read_tier_cache() -> Option<CachedTier> {
    let context = ManagedRequestContext::capture().ok()?;
    context.with_current(|| read_tier_for(&context)).flatten()
}

/// The plan this machine last read for the signed-in account, however old.
///
/// The fresh cache lasts five minutes so an upgrade shows quickly, which is
/// the wrong lifetime for a question that only hides something: a Free
/// account sees no credit figure, and a session that makes no managed call
/// would read the expired cache as "not Free" and show one again at minute
/// six. Reads this machine's file only; nothing is fetched.
pub fn last_known_tier() -> Option<UserTier> {
    let context = ManagedRequestContext::capture().ok()?;
    context
        .with_current(|| {
            let owner = context.owner.as_ref()?;
            let content = std::fs::read_to_string(tier_cache_path()?).ok()?;
            let envelope: TierCacheEnvelope = toml::from_str(&content).ok()?;
            last_known_tier_of(&envelope, owner)
        })
        .flatten()
}

fn last_known_tier_of(envelope: &TierCacheEnvelope, owner: &str) -> Option<UserTier> {
    (envelope.owner.as_deref() == Some(owner))
        .then(|| parse_tier_str(&envelope.tier))
        .flatten()
}

pub fn cached_capabilities() -> Option<CapabilityDocumentWire> {
    let context = ManagedRequestContext::capture().ok()?;
    context
        .with_current(|| capabilities_for(&context))
        .flatten()
}

pub(crate) fn read_tier_for(context: &ManagedRequestContext) -> Option<CachedTier> {
    let tier = parse_tier_str(&read_fresh_envelope(context)?.tier)?;
    Some(CachedTier { tier })
}

pub(crate) fn capabilities_for(context: &ManagedRequestContext) -> Option<CapabilityDocumentWire> {
    read_fresh_envelope(context)?.capability_handshake
}

pub fn capability_refusal(capability: &str, feature: &str) -> Option<String> {
    let document = cached_capabilities()?;
    let layer = document
        .denied_by
        .get(capability)
        .and_then(|layers| layers.first())?;
    let why = match layer.as_str() {
        "tier" => " on your plan",
        "settings" => {
            ", because it is switched off in your account or workspace settings, or paused for now"
        }
        "surface" => " on this kind of device",
        "model" => " with the current model",
        _ => " on this account right now",
    };
    Some(format!("{feature} is not available{why}."))
}

pub fn capability_allowed(capability: &str) -> Option<bool> {
    cached_capabilities().map(|document| document.allows(capability))
}

/// Write a fresh tier to the disk cache.  Errors are silently swallowed, a
/// failed cache write is never fatal.
fn write_tier_cache(
    context: &ManagedRequestContext,
    tier: &UserTier,
    capabilities: Option<&CapabilityDocumentWire>,
) {
    if context.owner.is_none() {
        return;
    }
    let Some(path) = tier_cache_path() else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let envelope = TierCacheEnvelope {
        owner: context.owner.clone(),
        tier: tier_to_str(tier),
        cached_at: now_secs(),
        capability_handshake: capabilities.cloned(),
    };
    if let Ok(content) = toml::to_string(&envelope) {
        // Atomic write: temp file → rename
        let tmp = path.with_extension("tmp");
        if std::fs::write(&tmp, &content).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

/// Drop everything derived from the cached plan except the file itself.
fn drop_derived_plan_caches() {
    crate::models::gateway_models::clear_live_catalog();
    forget_process_tier_read();
    if let Some(path) = plan_models_cache_path() {
        let _ = std::fs::remove_file(path);
    }
}

/// Forget the plan on this machine, the fresh cache and the last-known plan
/// with it, so the next resolve re-reads it from the server and nothing stands
/// in for a plan the server contradicted. For a different account, a sign-out,
/// a rejected credential and a plan key the CLI does not know.
pub fn invalidate_tier_cache() {
    drop_derived_plan_caches();
    if let Some(path) = tier_cache_path() {
        let _ = std::fs::remove_file(path);
    }
}

/// Make the next resolve ask the server, but keep the last-known plan.
///
/// The cached plan is marked stale rather than deleted, so a held managed
/// route still has the plan this account last read when the server cannot be
/// reached. For a change that leaves the account the same one: a renewed
/// session, an account refresh, a plan the server just restated.
pub fn expire_tier_cache() {
    drop_derived_plan_caches();
    let Some(path) = tier_cache_path() else {
        return;
    };
    let Ok(content) = std::fs::read_to_string(&path) else {
        return;
    };
    let expired = toml::from_str::<TierCacheEnvelope>(&content)
        .ok()
        .and_then(|mut envelope| {
            envelope.cached_at = 0;
            envelope.capability_handshake = None;
            toml::to_string(&envelope).ok()
        });
    match expired {
        Some(content) => {
            let tmp = path.with_extension("tmp");
            if std::fs::write(&tmp, content).is_err() || std::fs::rename(&tmp, &path).is_err() {
                let _ = std::fs::remove_file(&path);
            }
        }
        None => {
            let _ = std::fs::remove_file(&path);
        }
    }
}

fn plan_models_cache_path() -> Option<PathBuf> {
    Some(tier_cache_path()?.with_file_name("plan-models.toml"))
}

#[derive(Debug, Serialize, Deserialize)]
struct PlanModelsEnvelope {
    #[serde(default)]
    owner: Option<String>,
    models: Vec<String>,
    cached_at: u64,
}

/// The models the hosted list said this account can run, written beside the
/// tier and kept until the account changes: the bundled tier table names only
/// the models a plan lists by hand, while the list also admits every model the
/// plan reaches through its price floor.
pub fn read_plan_models_cache() -> Option<Vec<String>> {
    let context = ManagedRequestContext::capture().ok()?;
    context.with_current(|| plan_models_for(&context)).flatten()
}

pub(crate) fn plan_models_for(context: &ManagedRequestContext) -> Option<Vec<String>> {
    let owner = context.owner.as_ref()?;
    let content = std::fs::read_to_string(plan_models_cache_path()?).ok()?;
    let envelope: PlanModelsEnvelope = toml::from_str(&content).ok()?;
    (envelope.owner.as_ref() == Some(owner)).then_some(envelope.models)
}

/// Whether the hosted list named this model for the signed-in account.
pub fn plan_lists_model(model: &str) -> bool {
    read_plan_models_cache().is_some_and(|models| {
        plan_lists(&models, model)
            || plan_lists(&models, &crate::model_catalog::canonical_model_id(model))
    })
}

pub fn plan_lists(models: &[String], model: &str) -> bool {
    let wanted = model.to_lowercase();
    models
        .iter()
        .any(|listed| listed.eq_ignore_ascii_case(&wanted))
}

fn write_plan_models_cache(context: &ManagedRequestContext, models: &[String]) {
    if context.owner.is_none() {
        return;
    }
    let Some(path) = plan_models_cache_path() else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let envelope = PlanModelsEnvelope {
        owner: context.owner.clone(),
        models: models.iter().map(|id| id.to_lowercase()).collect(),
        cached_at: now_secs(),
    };
    if let Ok(content) = toml::to_string(&envelope) {
        let tmp = path.with_extension("tmp");
        if std::fs::write(&tmp, &content).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

/// A signed-in account whose plan and plan list are not cached yet reads them
/// before any route is judged, so the first verdict a client asks for reads the
/// plan rather than the bundled vendor rule. The plan matters as much as the
/// list: with no plan on disk a Free account that has no vendor key was routed
/// as a Your key session, which the plan then refused as "current plan".
pub async fn ensure_plan_models_cached() {
    let _ = ensure_plan_read().await;
}

/// [`ensure_plan_models_cached`] with the plan read it made, so a caller that
/// judges a send next can use a read taken in the same attempt instead of
/// asking the server a second time.
pub(crate) async fn ensure_plan_read() -> Option<SendTier> {
    if !plan_models_fetch_admitted(crate::account_privacy_mode()) {
        return None;
    }
    let context = ManagedRequestContext::capture().ok()?;
    context.jwt.as_ref()?;
    // `tier_for_send` answers from the disk cache or this process's last read
    // and otherwise asks the server once (bounded), caching the plan and the
    // list together.
    Some(tier_for_send().await)
}

/// The model a session nobody configured should start on when the catalog
/// default is one its route cannot run. The catalog default is a flagship that
/// only the top plans include, so a Premium or Team account's first prompt would
/// be refused with "choose a model your plan includes". This returns the plan's
/// own default instead, and only when the signed-in account really runs it:
/// a session that can already run the selected model, a signed-out one, and a
/// plan without Cloud in the CLI (which gets the paywall) keep what they have.
///
/// `selected_is_blocked` is the route decision for the selected model, so an
/// account that also holds its own provider key stays on that key.
pub(crate) fn plan_start_model(
    account: &crate::models::AccountRoute,
    tier: &UserTier,
    selected: &str,
    selected_is_blocked: bool,
) -> Option<&'static str> {
    if !selected_is_blocked {
        return None;
    }
    let start = tier.default_model_id()?;
    (start != selected && account.runs_managed(start)).then_some(start)
}

fn plan_models_fetch_admitted(privacy: crate::platform::runtime::session::PrivacyMode) -> bool {
    crate::cloud::CloudClient::admit(privacy).is_ok()
}

async fn refresh_plan_models_cache(context: &ManagedRequestContext) {
    match crate::models::gateway_models::discover_gateway_models_for(context).await {
        Ok(catalog) => {
            let ids: Vec<String> = catalog.models.into_iter().map(|model| model.id).collect();
            context.with_current(|| write_plan_models_cache(context, &ids));
        }
        Err(error) => tracing::debug!("[tier_cache] plan model list fetch failed: {error:#}"),
    }
}

pub(crate) fn adopt_server_plan(context: &ManagedRequestContext, plan_tier: &str) -> bool {
    context
        .with_current(|| {
            let cached = read_tier_for(context).map(|cached| cached.tier);
            match tier_to_adopt(plan_tier, cached.as_ref()) {
                Some(server_tier) => {
                    expire_tier_cache();
                    write_tier_cache(context, &server_tier, None);
                    true
                }
                None => false,
            }
        })
        .unwrap_or(false)
}

/// The tier the cache should hold once the server states `plan_tier`, or `None`
/// when the cache already agrees and nothing needs rewriting.
pub fn tier_to_adopt(plan_tier: &str, cached: Option<&UserTier>) -> Option<UserTier> {
    let server_tier = parse_tier_str(plan_tier)?;
    if cached == Some(&server_tier) {
        return None;
    }
    Some(server_tier)
}

/// HTTP answers that prove the cached tier no longer describes the account.
pub fn status_invalidates_tier(status: u16) -> bool {
    matches!(status, 401..=403)
}

// ---------------------------------------------------------------------------
// Tier API response shape
// ---------------------------------------------------------------------------

/// Minimal shape returned by `GET /api/me`.
/// The web route nests subscription details under `plan`.
/// We no longer read `credits`, the flat subscription model has no per-use credits.
#[derive(Debug, Deserialize)]
pub(crate) struct MeApiResponse {
    pub(crate) plan: Option<MePlan>,
    #[serde(default)]
    pub(crate) capability_handshake: Option<CapabilityDocumentWire>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct MePlan {
    /// e.g. `"free"`, `"premium"`, `"max"`, `"ultra"`,
    /// `"team"`, `"enterprise"`.
    pub(crate) tier: Option<String>,
    #[serde(default)]
    pub(crate) effective_tier: Option<String>,
}

// ---------------------------------------------------------------------------
// Resolution result
// ---------------------------------------------------------------------------

/// The resolved tier (from cache or network) and whether a 401 was seen.
/// A 401 means the managed token has expired and the user should re-authenticate.
#[derive(Debug, Clone, Default)]
pub struct TierResolution {
    /// The resolved tier, if available (from cache or network).
    pub cached: Option<CachedTier>,
    /// True when the network returned HTTP 401, signals the caller to print a
    /// re-auth hint.  Callers MUST NOT block Local/BYOK runs when this is true.
    pub needs_reauth: bool,
    /// The server stated a plan key the catalog does not name. Managed paths
    /// refuse with it; nothing reads the account as Free.
    pub unrecognised_plan: Option<UnrecognisedPlan>,
    /// The server answered 403 because the account itself is locked,
    /// mid-recovery, suspended or deleted. That is not a plan that could not be
    /// read and not a session that ended: signing in again reaches the same
    /// refusal.
    pub account_unavailable: Option<crate::account_refusal::AccountRefusal>,
}

/// The resolved tier (from cache or network).
#[derive(Debug, Clone)]
pub struct CachedTier {
    pub tier: UserTier,
}

impl CachedTier {
    /// Format a short status string for the TUI footer showing tier label only.
    /// The flat subscription model has no per-session token counters.
    pub fn status_label(&self) -> String {
        self.tier.label().to_string()
    }
}

// ---------------------------------------------------------------------------
// Host allowlist helper
// ---------------------------------------------------------------------------

/// Resolve the API base URL, applying an allowlist that requires either:
/// - `https://` and a host that is `agiworkforce.com` or a subdomain of it, or
/// - a loopback host (`localhost`, `127.0.0.1`, `[::1]`) over `http://`.
///
/// This closes the JWT-exfiltration risk where an attacker-controlled
/// `AGIWORKFORCE_API_BASE` env var would cause the CLI to send the Bearer
/// token to an arbitrary host. A loopback base cannot carry the token off the
/// machine, and is what a `next dev` web server is reached on, so it is
/// allowed on the same terms the VS Code extension already allows it
/// (`apps/extension-vscode/src/utils/api.ts`, `validateEndpointUrl`).
///
/// Returns `None` (skip fetch, log warning) if the URL fails the allowlist.
/// Pass `raw` as the raw env-var value (or `DEFAULT_API_BASE` as the default).
pub fn resolve_agi_api_base(raw: &str) -> Option<String> {
    let Ok(parsed) = reqwest::Url::parse(raw) else {
        tracing::warn!("[tier_cache] API base '{raw}' is not a URL, skipping tier fetch");
        return None;
    };
    let host = parsed.host_str().unwrap_or_default();
    let loopback = is_loopback_host(host);

    let allowed = match parsed.scheme() {
        "https" => host == "agiworkforce.com" || host.ends_with(".agiworkforce.com") || loopback,
        "http" => loopback,
        _ => false,
    };
    if !allowed {
        tracing::warn!(
            "[tier_cache] API base host '{}' is not an agiworkforce.com domain over HTTPS or a loopback host, skipping tier fetch to prevent token exfiltration",
            host
        );
        return None;
    }

    Some(raw.trim_end_matches('/').to_string())
}

fn is_loopback_host(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "[::1]")
}

// ---------------------------------------------------------------------------
// Tier rank helper (for free-doesn't-clobber-higher logic)
// ---------------------------------------------------------------------------

/// Numeric rank for reconcile logic: higher rank = higher privilege.
/// Byok and LocalOnly are orthogonal (not managed tiers), ranked 0.
/// Team shares Premium's model-access rank. Ultra has Max model access but keeps
/// its higher customer-facing usage tier.
fn tier_rank(t: &UserTier) -> u8 {
    match t {
        UserTier::Byok | UserTier::LocalOnly => 0,
        UserTier::Free => 1,
        UserTier::Premium | UserTier::Team => 2,
        UserTier::Max | UserTier::TeamPremium => 3,
        UserTier::Ultra => 4,
        UserTier::Enterprise => 5,
    }
}

/// Reconcile a freshly-fetched tier against a still-valid cached tier.
///
/// `/api/me` now errors instead of reporting `free` when a workspace member's
/// seat lookup fails, but a lower fetched tier is still not trusted over a
/// higher one the cache holds within its lifetime: prefer the cached tier.
///
/// If the fetched tier is higher (or equal), use the fetched tier (cache refresh).
/// The tier the cache holds once `/api/me` states `stated`, given the tier
/// already cached. A key the catalog does not name is refused whatever is
/// cached: it is never read as Free, and never as the cached tier.
pub fn tier_after_fetch(
    stated: &str,
    cached: Option<&UserTier>,
) -> Result<UserTier, UnrecognisedPlan> {
    let fetched = parse_plan(Some(stated))?;
    Ok(match cached {
        Some(cached) => reconcile_fetched_tier(&fetched, cached),
        None => fetched,
    })
}

pub fn reconcile_fetched_tier(fetched: &UserTier, cached: &UserTier) -> UserTier {
    if tier_rank(fetched) >= tier_rank(cached) {
        fetched.clone()
    } else {
        // fetched is lower (e.g. Free returned on a DB hiccup), keep cached.
        cached.clone()
    }
}

// ---------------------------------------------------------------------------
// Network fetch
// ---------------------------------------------------------------------------

/// Resolve the user's tier: cache-first, then network, then `None`.
///
/// This function is intentionally non-blocking at the call site: it uses
/// `tokio::time::timeout` so it never exceeds `TIER_FETCH_TIMEOUT` (3 s).
///
/// Returns a `TierResolution` with:
///   - `cached`: the resolved tier (from cache or network)
///   - `needs_reauth`: true when the network returned HTTP 401
///
/// # Arguments
/// * `jwt`, AGI Workforce JWT (Bearer token).  If `None`, we skip
///   the network call and return only what's in the cache.
pub async fn managed_auto_routing_tier() -> Result<&'static str, UnrecognisedPlan> {
    let jwt = load_jwt();
    let resolution = tokio::time::timeout(
        std::time::Duration::from_secs(3),
        resolve_user_tier(jwt.as_deref()),
    )
    .await
    .unwrap_or_default();
    managed_routing_tier_of(resolution)
}

/// The managed Auto tier a resolution allows: a refusal for an unrecognised
/// plan, otherwise the resolved tier, or Free when no account tier is proven
/// (signed out, offline, timed out).
pub fn managed_routing_tier_of(
    resolution: TierResolution,
) -> Result<&'static str, UnrecognisedPlan> {
    if let Some(unrecognised) = resolution.unrecognised_plan {
        return Err(unrecognised);
    }
    Ok(resolution
        .cached
        .map(|cached| cached.tier.managed_auto_routing_tier())
        .unwrap_or("free"))
}

pub async fn resolve_user_tier(jwt: Option<&str>) -> TierResolution {
    let Ok(context) = ManagedRequestContext::capture() else {
        return TierResolution::default();
    };
    if jwt != context.jwt.as_deref() {
        return TierResolution::default();
    }
    resolve_user_tier_for(&context).await
}

pub(crate) async fn resolve_user_tier_for(context: &ManagedRequestContext) -> TierResolution {
    if let Some(cached) = context.with_current(|| read_tier_for(context)).flatten() {
        if context
            .with_current(|| plan_models_for(context))
            .flatten()
            .is_none()
            && context.jwt.is_some()
        {
            refresh_plan_models_cache(context).await;
        }
        return context
            .with_current(|| TierResolution {
                cached: Some(cached),
                ..TierResolution::default()
            })
            .unwrap_or_default();
    }
    fetch_user_tier_for(context).await
}

/// Ask the server for the tier whatever the disk cache holds, and cache the
/// answer the way [`resolve_user_tier_for`] does.
async fn fetch_user_tier_for(context: &ManagedRequestContext) -> TierResolution {
    let Some(jwt) = context.jwt.as_deref() else {
        return TierResolution::default();
    };
    let url = format!("{}/api/me", context.base);
    let result = tokio::time::timeout(TIER_FETCH_TIMEOUT, fetch_tier_from_api(&url, jwt)).await;
    match result {
        Ok(Ok(resp)) => {
            let Some(tier_str) = resp
                .plan
                .as_ref()
                .and_then(|plan| plan.effective_tier.as_deref().or(plan.tier.as_deref()))
            else {
                return TierResolution::default();
            };
            let resolved = context.with_current(|| {
                let existing = read_tier_for(context).map(|cached| cached.tier);
                // An unrecognised key caches nothing: a cached tier would
                // outlive the refusal, and Free would take from a payer.
                let tier = tier_after_fetch(tier_str, existing.as_ref())
                    .inspect_err(|_| invalidate_tier_cache())?;
                let capabilities = if parse_plan(Some(tier_str)).as_ref() == Ok(&tier) {
                    resp.capability_handshake
                } else {
                    capabilities_for(context)
                };
                write_tier_cache(context, &tier, capabilities.as_ref());
                Ok(tier)
            });
            let tier = match resolved {
                Some(Ok(tier)) => tier,
                Some(Err(unrecognised)) => {
                    return TierResolution {
                        unrecognised_plan: Some(unrecognised),
                        ..TierResolution::default()
                    }
                }
                None => return TierResolution::default(),
            };
            refresh_plan_models_cache(context).await;
            context
                .with_current(|| TierResolution {
                    cached: Some(CachedTier { tier }),
                    ..TierResolution::default()
                })
                .unwrap_or_default()
        }
        Ok(Err(FetchError::Unauthorized)) => context
            .with_current_token(|| {
                invalidate_tier_cache();
                TierResolution {
                    needs_reauth: true,
                    ..TierResolution::default()
                }
            })
            .unwrap_or_default(),
        Ok(Err(FetchError::AccountUnavailable(refusal))) => context
            .with_current_token(|| {
                invalidate_tier_cache();
                TierResolution {
                    account_unavailable: Some(refusal),
                    ..TierResolution::default()
                }
            })
            .unwrap_or_default(),
        Ok(Err(FetchError::Other(error))) => {
            tracing::debug!("[tier_cache] tier fetch failed: {error}");
            TierResolution::default()
        }
        Err(_) => TierResolution::default(),
    }
}

// ---------------------------------------------------------------------------
// Send-time tier
// ---------------------------------------------------------------------------

/// How soon a refusal judged on a cached tier may ask the server again. An
/// upgrade shows on the next turn after it; a Free account that keeps sending
/// asks at most this often instead of once per model call.
const SEND_REREAD_INTERVAL: Duration = Duration::from_secs(30);

/// What one read of the account's plan found.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct PlanRead {
    pub(crate) tier: Option<UserTier>,
    /// The server rejected the credential, so a send on this machine is not
    /// waiting on a connection but on a new sign-in.
    pub(crate) needs_reauth: bool,
    /// The server answered and named a plan the CLI does not know. That is a
    /// plan this build cannot judge, not a plan it could not read, so the
    /// server judges the request.
    pub(crate) unrecognised_plan: bool,
    /// The server refused the account itself, so a send is not waiting on a
    /// connection or on a new sign-in: neither changes the refusal.
    pub(crate) account_unavailable: Option<crate::account_refusal::AccountRefusal>,
}

impl From<TierResolution> for PlanRead {
    fn from(resolution: TierResolution) -> Self {
        Self {
            tier: resolution.cached.map(|cached| cached.tier),
            needs_reauth: resolution.needs_reauth,
            unrecognised_plan: resolution.unrecognised_plan.is_some(),
            account_unavailable: resolution.account_unavailable,
        }
    }
}

/// The last read this process made from the server for one credential. The
/// disk cache cannot hold an answer for a credential with no session identity,
/// nor a read that failed, so without this every managed model call in an
/// agent loop would ask `/api/me` again.
#[derive(Debug, Clone)]
struct ProcessTierRead {
    identity: String,
    read: PlanRead,
    read_at: std::time::Instant,
}

static PROCESS_TIER_READ: std::sync::Mutex<Option<ProcessTierRead>> = std::sync::Mutex::new(None);

/// A digest of the deployment and the credential, so the raw token is never
/// held beyond the request that sends it.
fn process_identity(context: &ManagedRequestContext) -> Option<String> {
    use sha2::{Digest, Sha256};
    let jwt = context.jwt.as_deref()?;
    let serialized = serde_json::to_vec(&("process-tier-v1", &context.base, jwt)).ok()?;
    Some(crate::hex::encode(&Sha256::digest(serialized)))
}

fn process_read_within(
    read: Option<&ProcessTierRead>,
    identity: &str,
    window: Duration,
    now: std::time::Instant,
) -> Option<PlanRead> {
    let read = read.filter(|read| read.identity == identity)?;
    (now.saturating_duration_since(read.read_at) <= window).then(|| read.read.clone())
}

fn recent_process_read(identity: &str, window: Duration) -> Option<PlanRead> {
    let guard = PROCESS_TIER_READ.lock().ok()?;
    process_read_within(guard.as_ref(), identity, window, std::time::Instant::now())
}

fn remember_process_read(identity: String, read: PlanRead) {
    if let Ok(mut guard) = PROCESS_TIER_READ.lock() {
        *guard = Some(ProcessTierRead {
            identity,
            read,
            read_at: std::time::Instant::now(),
        });
    }
}

pub(crate) fn forget_process_tier_read() {
    if let Ok(mut guard) = PROCESS_TIER_READ.lock() {
        *guard = None;
    }
}

/// The tier a managed send is judged by, and whether the server stated it
/// during this call.
#[derive(Debug, Clone, Default)]
pub(crate) struct SendTier {
    pub(crate) read: PlanRead,
    pub(crate) read_now: bool,
}

impl SendTier {
    pub(crate) fn tier(&self) -> Option<&UserTier> {
        self.read.tier.as_ref()
    }
}

/// The signed-in account's tier for a managed send: the disk cache, then what
/// this process read within the cache lifetime, then one bounded read from the
/// server. No tier when there is no session or nothing could be read.
pub(crate) async fn tier_for_send() -> SendTier {
    let Ok(context) = ManagedRequestContext::capture() else {
        return SendTier::default();
    };
    let Some(identity) = process_identity(&context) else {
        return SendTier::default();
    };
    if let Some(cached) = context.with_current(|| read_tier_for(&context)).flatten() {
        return SendTier {
            read: PlanRead {
                tier: Some(cached.tier),
                ..PlanRead::default()
            },
            read_now: false,
        };
    }
    if let Some(read) = recent_process_read(&identity, TIER_CACHE_TTL) {
        return SendTier {
            read,
            read_now: false,
        };
    }
    let read = PlanRead::from(resolve_user_tier_for(&context).await);
    remember_process_read(identity, read.clone());
    SendTier {
        read,
        read_now: true,
    }
}

/// Ask the server again before refusing on a plan that was not read during
/// this call, so an upgrade inside the cache lifetime is not refused here.
///
/// `None` when it was asked within [`SEND_REREAD_INTERVAL`] or cannot be asked.
/// A plan that was never read is asked again every time: a failed read says
/// nothing about the account, a resend is the person's answer to it, and
/// refusing that resend from a remembered failure would hold a paid account on
/// our own bookkeeping, and that holds when this machine still remembers an
/// older plan: it may be the plan the account has since left. Only a read that
/// found a plan is trusted for the interval.
pub(crate) async fn reread_tier_before_refusal() -> Option<PlanRead> {
    let context = ManagedRequestContext::capture().ok()?;
    let identity = process_identity(&context)?;
    if recent_process_read(&identity, SEND_REREAD_INTERVAL)
        .is_some_and(|recent| recent.tier.is_some())
    {
        return None;
    }
    let read = PlanRead::from(fetch_user_tier_for(&context).await);
    remember_process_read(identity, read.clone());
    Some(read)
}

#[derive(Debug)]
enum FetchError {
    Unauthorized,
    AccountUnavailable(crate::account_refusal::AccountRefusal),
    Other(anyhow::Error),
}

impl From<anyhow::Error> for FetchError {
    fn from(e: anyhow::Error) -> Self {
        FetchError::Other(e)
    }
}

async fn fetch_tier_from_api(url: &str, jwt: &str) -> Result<MeApiResponse, FetchError> {
    let client = reqwest::Client::builder()
        .timeout(TIER_FETCH_TIMEOUT)
        .build()
        .map_err(|e| FetchError::Other(anyhow::anyhow!("{e}")))?;

    let resp = client
        .get(url)
        .header("Authorization", format!("Bearer {jwt}"))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| FetchError::Other(anyhow::anyhow!("{e}")))?;

    if resp.status().as_u16() == 401 {
        return Err(FetchError::Unauthorized);
    }

    if resp.status().as_u16() == 403 {
        let refusal = resp
            .text()
            .await
            .ok()
            .and_then(|body| crate::account_refusal::AccountRefusal::from_api_body(&body));
        return Err(match refusal {
            Some(refusal) => FetchError::AccountUnavailable(refusal),
            None => FetchError::Other(anyhow::anyhow!("tier API returned HTTP 403")),
        });
    }

    if !resp.status().is_success() {
        return Err(FetchError::Other(anyhow::anyhow!(
            "tier API returned HTTP {}",
            resp.status().as_u16()
        )));
    }

    let body: MeApiResponse = resp
        .json()
        .await
        .map_err(|e| FetchError::Other(anyhow::anyhow!("{e}")))?;
    Ok(body)
}

// ---------------------------------------------------------------------------
// String ↔ UserTier helpers
// ---------------------------------------------------------------------------

/// What the CLI shows when the server states a plan key the billing catalog
/// does not name, in place of any tier.
pub const PLAN_NOT_RECOGNISED: &str = "plan not recognised, contact support";

/// The code the TypeScript contract gives the same refusal.
pub const BILLING_PLAN_UNRECOGNIZED_CODE: &str = "billing_plan_unrecognized";

/// A plan key no billing catalog entry names. It is never read as Free, which
/// would take from a payer what they pay for, nor as any paid plan, which
/// could grant what they do not.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnrecognisedPlan {
    pub raw: String,
}

impl std::fmt::Display for UnrecognisedPlan {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "{PLAN_NOT_RECOGNISED} ({BILLING_PLAN_UNRECOGNIZED_CODE}: {:?})",
            self.raw
        )
    }
}

impl std::error::Error for UnrecognisedPlan {}

/// Read a plan key the server stated, as `parseBillingPlanTier` does: an
/// absent or blank key is Free, a catalog key is its tier, and anything else
/// is refused.
pub fn parse_plan(value: Option<&str>) -> Result<UserTier, UnrecognisedPlan> {
    let Some(raw) = value.map(str::trim).filter(|raw| !raw.is_empty()) else {
        return Ok(UserTier::Free);
    };
    parse_tier_str(raw).ok_or_else(|| UnrecognisedPlan {
        raw: raw.to_string(),
    })
}

/// Map a server-returned tier string to `UserTier`.
///
/// Keeps every canonical billing tier distinct for customer-facing status.
/// Model-routing call sites explicitly collapse Team→Premium and Ultra→Max.
///
/// FAIL-CLOSED: an unrecognized string returns `None` so it is never silently
/// promoted to a higher tier; [`parse_plan`] turns that into a refusal rather
/// than Free.
pub fn parse_tier(s: &str) -> Option<UserTier> {
    parse_tier_str(s)
}

fn parse_tier_str(s: &str) -> Option<UserTier> {
    let lowered = s.to_lowercase();
    match current_plan_key(&lowered) {
        "free" => Some(UserTier::Free),
        "premium" => Some(UserTier::Premium),
        "max" => Some(UserTier::Max),
        "ultra" => Some(UserTier::Ultra),
        "team" => Some(UserTier::Team),
        "team_premium" => Some(UserTier::TeamPremium),
        "enterprise" => Some(UserTier::Enterprise),
        "byok" => Some(UserTier::Byok),
        "local-only" | "local" => Some(UserTier::LocalOnly),
        _ => None,
    }
}

/// Canonical wire slug for a tier, the same string the server uses.
pub fn tier_slug(tier: &UserTier) -> String {
    tier_to_str(tier)
}

fn tier_to_str(t: &UserTier) -> String {
    match t {
        UserTier::Free => "free",
        UserTier::Premium => "premium",
        UserTier::Max => "max",
        UserTier::Ultra => "ultra",
        UserTier::Team => "team",
        UserTier::TeamPremium => "team_premium",
        UserTier::Enterprise => "enterprise",
        UserTier::Byok => "byok",
        UserTier::LocalOnly => "local-only",
    }
    .to_string()
}

/// The managed token to attach to a request for `base`: a grant issued by
/// another deployment is never sent there, decided here before any request is
/// built (not after the other deployment answers 401).
fn jwt_from_auth_store_for(store: &crate::auth::AuthStore, base: &str) -> Option<String> {
    for key in ["managed_cloud", "agiworkforce"] {
        let Some(entry) = store.entries.get(key) else {
            continue;
        };
        if entry.issued_elsewhere(base).is_some() {
            return None;
        }
        let token = match entry {
            crate::auth::AuthEntry::OAuth { access, .. } => access,
            crate::auth::AuthEntry::ApiKey { key } => key,
        };
        if !token.is_empty() {
            return Some(token.clone());
        }
    }
    None
}

pub(crate) fn jwt_from_legacy_auth_toml(content: &str) -> Option<String> {
    let table: toml::Value = toml::from_str(content).ok()?;
    let entries = table.get("entries")?.as_table()?;
    for key in ["managed_cloud", "agiworkforce"] {
        if let Some(entry) = entries.get(key) {
            if let Some(token) = entry.get("token").and_then(|t| t.as_str()) {
                if !token.is_empty() {
                    return Some(token.to_string());
                }
            }
        }
    }
    None
}

/// Load the user's JWT from `AGIWORKFORCE_JWT` env var or from the auth store.
/// Returns `None` if no credential is found.
pub fn load_jwt() -> Option<String> {
    // Env var takes priority.
    if let Ok(jwt) = std::env::var("AGIWORKFORCE_JWT") {
        if !jwt.is_empty() {
            return Some(jwt);
        }
    }

    // Primary CLI auth store written by `agi login`, for the deployment this
    // run talks to.
    let base = current_api_base()?;
    if let Ok(store) = crate::auth::load_auth() {
        if let Some(token) = jwt_from_auth_store_for(&store, &base) {
            return Some(token);
        }
    }

    None
}

fn current_api_base() -> Option<String> {
    let raw =
        std::env::var("AGIWORKFORCE_API_BASE").unwrap_or_else(|_| DEFAULT_API_BASE.to_string());
    resolve_agi_api_base(&raw)
}

/// When the stored sign-in belongs to another deployment than the one this run
/// uses: `(signed_in, using)`. Callers that found no token use it to say so,
/// instead of reporting a sign-out or an expired session.
pub(crate) fn grant_deployment_mismatch() -> Option<(String, String)> {
    if std::env::var("AGIWORKFORCE_JWT").is_ok_and(|jwt| !jwt.is_empty()) {
        return None;
    }
    let base = current_api_base()?;
    let store = crate::auth::load_auth().ok()?;
    ["managed_cloud", "agiworkforce"].iter().find_map(|key| {
        store
            .entries
            .get(*key)?
            .issued_elsewhere(&base)
            .map(|issuer| (issuer.to_string(), base.clone()))
    })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
pub(crate) mod plan_conformance {
    use super::*;
    use serde_json::{json, Map, Value};
    use std::collections::BTreeMap;
    use std::sync::Mutex;

    const RECORDED: &str = include_str!(
        "../../../packages/contracts/types/src/__tests__/fixtures/plan-tier-conformance.json"
    );
    const FIXTURE_PATH: &str = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packages/contracts/types/src/__tests__/fixtures/plan-tier-conformance.json"
    );
    const CATALOG: &str = include_str!("../../../packages/contracts/types/src/models.json");
    const REGISTRY: &str =
        include_str!("../../../packages/ai/model-registry/generated/registry.json");
    const MANAGED_TRUST_MODE: &str = "managed_cloud";
    const UPDATE_ENV: &str = "AGI_UPDATE_PLAN_CONFORMANCE";
    const CHAT_MODEL_TYPES: [&str; 5] = ["chat", "code", "reasoning", "multimodal", "search"];
    const NAMED_SLOTS: [&str; 3] = ["economy", "premium_additions", "flagship_additions"];
    const SAMPLE_SEPARATOR: char = '@';

    static UPDATE_LOCK: Mutex<()> = Mutex::new(());

    #[derive(Clone, Copy, PartialEq, Eq)]
    pub(crate) enum Scope {
        Spelling,
        Model,
    }

    impl Scope {
        fn name(self) -> &'static str {
            match self {
                Scope::Spelling => "spelling",
                Scope::Model => "model",
            }
        }
    }

    #[derive(Clone, Copy)]
    pub(crate) struct OwnedCopy {
        pub id: &'static str,
        pub scope: Scope,
        pub question: &'static str,
        pub source: &'static str,
        pub per_sample: bool,
    }

    pub(crate) struct ModelSample {
        pub selection: String,
        pub model_id: String,
    }

    pub(crate) struct Probe<'a> {
        pub copy: &'a str,
        pub spelling: Option<&'a str>,
        pub model: Option<&'a ModelSample>,
    }

    fn updating() -> bool {
        std::env::var(UPDATE_ENV).is_ok_and(|value| value == "1")
    }

    fn fixture() -> Value {
        let text = if updating() {
            std::fs::read_to_string(FIXTURE_PATH).expect("plan conformance fixture should read")
        } else {
            RECORDED.to_string()
        };
        serde_json::from_str(&text).expect("plan conformance fixture should parse")
    }

    fn object<'a>(value: &'a Value, key: &str) -> &'a Map<String, Value> {
        value[key]
            .as_object()
            .unwrap_or_else(|| panic!("plan conformance fixture has no {key} object"))
    }

    pub(crate) fn order_universe() -> Vec<String> {
        fixture()["orderUniverse"]
            .as_array()
            .expect("plan conformance fixture has no orderUniverse")
            .iter()
            .map(|tier| tier.as_str().expect("tier name").to_string())
            .collect()
    }

    pub(crate) fn model_samples() -> Vec<ModelSample> {
        let catalog: Value = serde_json::from_str(CATALOG).expect("models.json should parse");
        let models = catalog["models"].as_object().expect("models object");
        let tier_models = |slot: &str| -> Vec<String> {
            catalog["tierAllowedModels"][slot]
                .as_array()
                .expect("tierAllowedModels slot")
                .iter()
                .map(|id| id.as_str().expect("model id").to_string())
                .collect()
        };
        let named_free =
            |id: &String| models[id.as_str()]["tierPolicy"]["minTier"].as_str() == Some("free");
        let economy = tier_models("economy");
        let named: Vec<String> = NAMED_SLOTS
            .iter()
            .flat_map(|slot| tier_models(slot))
            .collect();
        let price = |id: &String| {
            models[id.as_str()]["inputCost"]
                .as_f64()
                .expect("inputCost")
                + models[id.as_str()]["outputCost"]
                    .as_f64()
                    .expect("outputCost")
        };
        let registry: Value = serde_json::from_str(REGISTRY).expect("registry.json should parse");
        let managed_model_keys: Vec<&str> = registry["routes"]
            .as_object()
            .expect("registry routes")
            .values()
            .filter(|route| {
                route["selectable"].as_bool() == Some(true)
                    && route["trustModes"].as_array().is_some_and(|modes| {
                        modes
                            .iter()
                            .any(|mode| mode.as_str() == Some(MANAGED_TRUST_MODE))
                    })
            })
            .filter_map(|route| route["modelKey"].as_str())
            .collect();
        let mut unnamed: Vec<String> = models
            .keys()
            .filter(|id| {
                !named.contains(id)
                    && managed_model_keys.contains(&id.as_str())
                    && models[id.as_str()]["modelType"]
                        .as_str()
                        .is_some_and(|kind| CHAT_MODEL_TYPES.contains(&kind))
            })
            .cloned()
            .collect();
        unnamed.sort_by(|left, right| {
            price(left)
                .total_cmp(&price(right))
                .then_with(|| left.cmp(right))
        });
        let fixture = fixture();
        object(&fixture, "modelRows")
            .keys()
            .map(|selection| {
                let model_id = match selection.as_str() {
                    "economy_named_free" => economy.iter().find(|id| named_free(id)).cloned(),
                    "economy_named_not_free" => economy.iter().find(|id| !named_free(id)).cloned(),
                    "pro_addition" => tier_models("premium_additions").into_iter().next(),
                    "flagship_addition" => tier_models("flagship_additions").into_iter().next(),
                    "unnamed_routed_cheapest" => unnamed.first().cloned(),
                    "unnamed_routed_median" => unnamed.get(unnamed.len() / 2).cloned(),
                    "unnamed_routed_dearest" => unnamed.last().cloned(),
                    other => panic!("plan conformance fixture names an unknown sample {other}"),
                }
                .unwrap_or_else(|| panic!("the catalog has no model for sample {selection}"));
                ModelSample {
                    selection: selection.clone(),
                    model_id,
                }
            })
            .collect()
    }

    fn answer_keys<'a>(
        copy: &OwnedCopy,
        samples: &'a [ModelSample],
    ) -> Vec<(String, Option<&'a ModelSample>)> {
        if copy.per_sample {
            samples
                .iter()
                .map(|sample| {
                    (
                        format!("{}{SAMPLE_SEPARATOR}{}", copy.id, sample.selection),
                        Some(sample),
                    )
                })
                .collect()
        } else {
            vec![(copy.id.to_string(), None)]
        }
    }

    fn copy_of(answer_key: &str) -> &str {
        answer_key
            .split(SAMPLE_SEPARATOR)
            .next()
            .unwrap_or(answer_key)
    }

    fn sorted(value: Value) -> Value {
        match value {
            Value::Object(map) => Value::Object(
                map.into_iter()
                    .collect::<BTreeMap<_, _>>()
                    .into_iter()
                    .map(|(key, inner)| (key, sorted(inner)))
                    .collect(),
            ),
            Value::Array(items) => Value::Array(items.into_iter().map(sorted).collect()),
            other => other,
        }
    }

    fn record(copies: &[OwnedCopy], answer: &dyn Fn(&Probe) -> Value) {
        let _guard = UPDATE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let samples = model_samples();
        let mut fixture = fixture();
        for copy in copies {
            fixture["copies"][copy.id] = json!({
                "language": "rust",
                "scope": copy.scope.name(),
                "question": copy.question,
                "source": copy.source,
            });
        }
        let spellings: Vec<String> = object(&fixture, "rows").keys().cloned().collect();
        for spelling in &spellings {
            let answers = fixture["rows"][spelling.as_str()]["answers"]
                .as_object_mut()
                .expect("row answers");
            answers.retain(|key, _| !copies.iter().any(|copy| copy.id == copy_of(key)));
            for copy in copies.iter().filter(|copy| copy.scope == Scope::Spelling) {
                for (key, sample) in answer_keys(copy, &samples) {
                    let probe = Probe {
                        copy: copy.id,
                        spelling: Some(spelling),
                        model: sample,
                    };
                    answers.insert(key, answer(&probe));
                }
            }
        }
        for sample in &samples {
            let answers = fixture["modelRows"][sample.selection.as_str()]["answers"]
                .as_object_mut()
                .expect("model row answers");
            answers.retain(|key, _| !copies.iter().any(|copy| copy.id == copy_of(key)));
            for copy in copies.iter().filter(|copy| copy.scope == Scope::Model) {
                let probe = Probe {
                    copy: copy.id,
                    spelling: None,
                    model: Some(sample),
                };
                answers.insert(copy.id.to_string(), answer(&probe));
            }
        }
        let text = serde_json::to_string_pretty(&sorted(fixture))
            .expect("plan conformance fixture should serialise");
        std::fs::write(FIXTURE_PATH, format!("{text}\n"))
            .expect("plan conformance fixture should write");
    }

    fn compare(
        label: String,
        key: &str,
        recorded: &Map<String, Value>,
        actual: Value,
    ) -> Option<String> {
        match recorded.get(key) {
            Some(value) if *value == actual => None,
            other => Some(format!(
                "{label} {key}: recorded {}, now {actual}",
                other.map_or("nothing".to_string(), Value::to_string)
            )),
        }
    }

    pub(crate) fn conform(copies: &[OwnedCopy], answer: &dyn Fn(&Probe) -> Value) {
        if updating() {
            record(copies, answer);
            return;
        }
        let samples = model_samples();
        let fixture = fixture();
        let mut drifted: Vec<String> = Vec::new();
        for (spelling, row) in object(&fixture, "rows") {
            let recorded = row["answers"].as_object().expect("row answers");
            for copy in copies.iter().filter(|copy| copy.scope == Scope::Spelling) {
                for (key, sample) in answer_keys(copy, &samples) {
                    let probe = Probe {
                        copy: copy.id,
                        spelling: Some(spelling),
                        model: sample,
                    };
                    drifted.extend(compare(
                        format!("{spelling:?}"),
                        &key,
                        recorded,
                        answer(&probe),
                    ));
                }
            }
            for key in recorded.keys() {
                let expected = copies
                    .iter()
                    .filter(|copy| copy.scope == Scope::Spelling && copy.id == copy_of(key))
                    .flat_map(|copy| answer_keys(copy, &samples))
                    .any(|(expected, _)| expected == *key);
                if !expected && copies.iter().any(|copy| copy.id == copy_of(key)) {
                    drifted.push(format!(
                        "{spelling:?} {key}: recorded but no longer answered"
                    ));
                }
            }
        }
        for sample in &samples {
            let recorded = fixture["modelRows"][sample.selection.as_str()]["answers"]
                .as_object()
                .expect("model row answers");
            for copy in copies.iter().filter(|copy| copy.scope == Scope::Model) {
                let probe = Probe {
                    copy: copy.id,
                    spelling: None,
                    model: Some(sample),
                };
                drifted.extend(compare(
                    sample.selection.clone(),
                    copy.id,
                    recorded,
                    answer(&probe),
                ));
            }
        }
        assert!(
            drifted.is_empty(),
            "{} recorded plan answers drifted; regenerate with {UPDATE_ENV}=1:\n{}",
            drifted.len(),
            drifted.join("\n")
        );
    }

    const COPIES: [OwnedCopy; 4] = [
        OwnedCopy {
            id: "cli.parse",
            scope: Scope::Spelling,
            question: "identity",
            source: "apps/cli/src/tier_cache.rs parse_tier_str, as the wire slug",
            per_sample: false,
        },
        OwnedCopy {
            id: "cli.recognised",
            scope: Scope::Spelling,
            question: "recognised",
            source: "apps/cli/src/tier_cache.rs parse_tier_str is some",
            per_sample: false,
        },
        OwnedCopy {
            id: "cli.routingBucket",
            scope: Scope::Spelling,
            question: "modelBucket",
            source: "apps/cli/src/tier_cache.rs UserTier::managed_auto_routing_tier",
            per_sample: false,
        },
        OwnedCopy {
            id: "cli.atLeast",
            scope: Scope::Spelling,
            question: "order",
            source: "apps/cli/src/tier_cache.rs tier_rank over the fixture's order universe",
            per_sample: false,
        },
    ];

    fn at_least(parsed: &UserTier) -> Value {
        let rank = tier_rank(parsed);
        order_universe()
            .into_iter()
            .filter(|required| {
                let required = parse_tier_str(required)
                    .unwrap_or_else(|| panic!("order universe tier {required} should parse"));
                rank >= tier_rank(&required)
            })
            .map(Value::from)
            .collect()
    }

    fn answer(probe: &Probe) -> Value {
        let spelling = probe.spelling.expect("tier answers are per spelling");
        let parsed = parse_tier_str(spelling);
        match probe.copy {
            "cli.parse" => parsed
                .as_ref()
                .map_or(Value::Null, |tier| json!(tier_to_str(tier))),
            "cli.recognised" => json!(parsed.is_some()),
            "cli.routingBucket" => parsed
                .as_ref()
                .map_or(Value::Null, |tier| json!(tier.managed_auto_routing_tier())),
            "cli.atLeast" => parsed.as_ref().map_or(Value::Null, at_least),
            other => panic!("tier_cache does not own the {other} answer"),
        }
    }

    #[test]
    fn the_cli_tier_parser_rank_and_routing_bucket_answer_as_recorded_for_every_spelling() {
        conform(&COPIES, &answer);
    }
}

/// Fixtures for tests that need a signed-in account on an empty config root.
/// Process state (the environment, the config directory) is shared, so such a
/// test re-runs itself in a child process of its own.
#[cfg(test)]
pub(crate) mod test_fixture {
    use super::*;

    const CHILD: &str = "AGI_ISOLATED_FIXTURE_CHILD";

    /// A session credential for one account and device session; `generation`
    /// makes a renewed credential that is still the same session.
    pub(crate) fn session_token(generation: &str) -> String {
        use base64::Engine;
        let claims = serde_json::json!({
            "sub": "fixture-account",
            "sid": "fixture-session",
            "gen": generation,
        });
        format!(
            "fixture.{}.signature",
            base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(claims.to_string())
        )
    }

    /// In the parent: run `test` (an exact libtest path) again in a child
    /// whose config root is empty and which holds no credential, and return
    /// `true` once the child passed. In the child: return `false`, and the test
    /// body runs.
    pub(crate) fn rerun_in_isolated_home(test: &str) -> bool {
        if is_isolated() {
            return false;
        }
        let home = tempfile::tempdir().expect("isolated home");
        let output = std::process::Command::new(std::env::current_exe().expect("test binary"))
            .args(["--exact", test, "--test-threads=1"])
            .env("AGIWORKFORCE_HOME", home.path())
            .env_remove("AGIWORKFORCE_JWT")
            .env_remove("AGIWORKFORCE_API_BASE")
            .env(CHILD, "1")
            .output()
            .expect("run the isolated child");
        let stdout = String::from_utf8_lossy(&output.stdout);
        assert!(
            output.status.success(),
            "{stdout}\n{}",
            String::from_utf8_lossy(&output.stderr)
        );
        // A mistyped `--exact` name runs nothing and still exits 0.
        assert!(
            stdout.contains("test result: ok. 1 passed;"),
            "the child did not run exactly {test}:\n{stdout}"
        );
        true
    }

    /// Whether this process is such a child, so the sign-in it holds is a test's.
    pub(crate) fn is_isolated() -> bool {
        std::env::var_os(CHILD).is_some()
    }

    /// Sign this process in with a session credential and record `tier` as the
    /// plan this machine just read for it, the state a label or a send finds
    /// after any managed call. Child processes only.
    pub(crate) fn sign_in_with_plan(tier: &UserTier) {
        std::env::set_var("AGIWORKFORCE_JWT", session_token("first"));
        let context = ManagedRequestContext::capture().expect("a signed-in context");
        write_tier_cache(&context, tier, None);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cache_token(subject: Option<&str>, session: Option<&str>, generation: u8) -> String {
        use base64::Engine;
        let claims = serde_json::json!({"sub": subject, "sid": session, "iat": generation});
        format!(
            "fixture.{}.signature",
            base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(claims.to_string())
        )
    }

    fn cache_context(base: &str, jwt: Option<String>) -> ManagedRequestContext {
        ManagedRequestContext {
            owner: cache_owner(base, jwt.as_deref()),
            jwt,
            base: base.to_string(),
        }
    }

    /// A suspended account answers the plan read with the 403 refusal. That is
    /// the account's standing, not a plan that could not be read and not a
    /// session that ended, so it keeps its heading and page.
    #[tokio::test]
    async fn a_plan_read_refused_for_the_account_keeps_the_refusal() {
        use axum::{http::StatusCode, response::IntoResponse, routing::get, Json, Router};

        let router = Router::new().route(
            "/api/me",
            get(|| async {
                (
                    StatusCode::FORBIDDEN,
                    Json(serde_json::json!({"error": {
                        "code": "ACCOUNT_UNAVAILABLE",
                        "message": "Your account has been suspended.",
                        "details": {"reason": "suspended", "recoveryPath": "/appeal"},
                    }})),
                )
                    .into_response()
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind the plan fixture");
        let address = listener.local_addr().expect("fixture address");
        let server = tokio::spawn(async move {
            axum::serve(listener, router).await.expect("serve fixture");
        });
        let refused = fetch_tier_from_api(&format!("http://{address}/api/me"), "jwt").await;
        server.abort();
        match refused {
            Err(FetchError::AccountUnavailable(refusal)) => {
                assert_eq!(refusal.title(), "This account is suspended");
                assert!(refusal.recovery_url().ends_with("/appeal"));
            }
            other => panic!("expected the account refusal, got {other:?}"),
        }
    }

    #[test]
    fn a_process_tier_read_answers_only_its_own_credential_inside_its_window() {
        let read_at = std::time::Instant::now();
        let found = PlanRead {
            tier: Some(UserTier::Free),
            ..PlanRead::default()
        };
        let read = ProcessTierRead {
            identity: "credential-a".to_string(),
            read: found.clone(),
            read_at,
        };
        let window = Duration::from_secs(30);
        assert_eq!(
            process_read_within(Some(&read), "credential-a", window, read_at + window),
            Some(found)
        );
        assert_eq!(
            process_read_within(
                Some(&read),
                "credential-a",
                window,
                read_at + window + Duration::from_millis(1)
            ),
            None,
            "a read past its window is asked again"
        );
        assert_eq!(
            process_read_within(Some(&read), "credential-b", window, read_at),
            None,
            "another credential never takes this one's tier"
        );
        for outcome in [
            PlanRead::default(),
            PlanRead {
                needs_reauth: true,
                ..PlanRead::default()
            },
            PlanRead {
                unrecognised_plan: true,
                ..PlanRead::default()
            },
        ] {
            let remembered = ProcessTierRead {
                read: outcome.clone(),
                ..read.clone()
            };
            assert_eq!(
                process_read_within(Some(&remembered), "credential-a", window, read_at),
                Some(outcome),
                "a failed, rejected or unrecognised read is remembered as exactly that"
            );
        }
        assert_eq!(
            process_read_within(None, "credential-a", window, read_at),
            None
        );
    }

    #[test]
    fn a_process_identity_is_a_digest_never_the_credential() {
        let token = cache_token(Some("a"), Some("s1"), 1);
        let context = cache_context(DEFAULT_API_BASE, Some(token.clone()));
        let identity = process_identity(&context).expect("a session has an identity");
        assert!(!identity.contains(&token));
        assert_ne!(
            Some(identity),
            process_identity(&cache_context("https://api.agiworkforce.com", Some(token)))
        );
        assert_eq!(
            process_identity(&cache_context(DEFAULT_API_BASE, None)),
            None
        );
    }

    #[test]
    fn cache_identity_preserves_session_renewal_but_not_account_session_or_deployment_switches() {
        let first = cache_context(
            DEFAULT_API_BASE,
            Some(cache_token(Some("a"), Some("s1"), 1)),
        );
        let renewed = cache_context(
            DEFAULT_API_BASE,
            Some(cache_token(Some("a"), Some("s1"), 2)),
        );
        assert!(first.matches_current(&renewed));
        assert_ne!(first.jwt, renewed.jwt);
        for replacement in [
            cache_context(
                DEFAULT_API_BASE,
                Some(cache_token(Some("b"), Some("s1"), 1)),
            ),
            cache_context(
                DEFAULT_API_BASE,
                Some(cache_token(Some("a"), Some("s2"), 1)),
            ),
            cache_context("https://api.agiworkforce.com", first.jwt.clone()),
            cache_context(DEFAULT_API_BASE, None),
        ] {
            assert!(!first.matches_current(&replacement));
        }
    }

    #[test]
    fn legacy_cache_identity_requires_subject_and_never_persists_token() {
        let token = cache_token(Some("legacy"), None, 1);
        let owner =
            cache_owner(DEFAULT_API_BASE, Some(&token)).expect("subject-bound legacy owner");
        assert!(!owner.contains(&token));
        assert_ne!(
            Some(owner),
            cache_owner(
                DEFAULT_API_BASE,
                Some(&cache_token(Some("legacy"), None, 2))
            )
        );
        assert!(cache_owner(DEFAULT_API_BASE, Some("opaque-token")).is_none());
        assert!(cache_owner(DEFAULT_API_BASE, Some(&cache_token(None, Some("s"), 1))).is_none());
    }

    #[test]
    fn anonymous_cache_is_distinct_from_unidentified_authenticated_request() {
        let anonymous = cache_context(DEFAULT_API_BASE, None);
        let opaque = cache_context(DEFAULT_API_BASE, Some("opaque-token".to_string()));
        assert!(anonymous.owner.is_some());
        assert!(opaque.owner.is_none());
        assert!(!anonymous.matches_current(&opaque));
        assert!(!opaque.matches_current(&anonymous));
    }

    #[test]
    fn legacy_envelopes_do_not_acquire_the_current_owner() {
        let tier: TierCacheEnvelope =
            toml::from_str("tier = 'premium'\ncached_at = 1").expect("legacy tier");
        let models: PlanModelsEnvelope =
            toml::from_str("models = []\ncached_at = 1").expect("legacy models");
        assert!(tier.owner.is_none());
        assert!(models.owner.is_none());
        assert!(!cache_is_fresh(101, 100));
    }

    // -- parse_plan tests ----------------------------------------------------

    #[test]
    fn parse_plan_refuses_a_key_outside_the_catalog_and_reads_absent_as_free() {
        assert_eq!(parse_plan(None), Ok(UserTier::Free));
        assert_eq!(parse_plan(Some("  ")), Ok(UserTier::Free));
        assert_eq!(parse_plan(Some(" Max_15x ")), Ok(UserTier::Ultra));
        assert_eq!(parse_plan(Some("local-only")), Ok(UserTier::LocalOnly));
        let refused = |raw: &str| parse_plan(Some(raw)).expect_err("refused, not Free");
        assert_eq!(
            refused(" unknown_tier ").to_string(),
            "plan not recognised, contact support (billing_plan_unrecognized: \"unknown_tier\")"
        );
        // Retired spellings: each must refuse, none may fold into a plan.
        assert_eq!(refused("hobby").raw, "hobby");
        assert_eq!(refused("pro_plus").raw, "pro_plus");
        assert_eq!(refused("max_20x").raw, "max_20x");
        assert_eq!(refused("max+").raw, "max+");
    }

    #[test]
    fn a_fetched_plan_outside_the_catalog_is_refused_with_or_without_a_cached_tier() {
        for cached in [None, Some(UserTier::Free), Some(UserTier::Ultra)] {
            let refused = tier_after_fetch("unknown_tier", cached.as_ref())
                .expect_err("an unrecognised plan must not become Free or the cached tier");
            assert_eq!(refused.raw, "unknown_tier");
        }
        assert_eq!(tier_after_fetch("", None), Ok(UserTier::Free));
        assert_eq!(tier_after_fetch("max", None), Ok(UserTier::Max));
        assert_eq!(
            tier_after_fetch("free", Some(&UserTier::Premium)),
            Ok(UserTier::Premium)
        );
    }

    #[test]
    fn managed_auto_routing_refuses_an_unrecognised_plan_instead_of_routing_free() {
        let refused = managed_routing_tier_of(TierResolution {
            unrecognised_plan: Some(UnrecognisedPlan {
                raw: "professional".to_string(),
            }),
            ..TierResolution::default()
        })
        .expect_err("an unrecognised plan must not route as Free");
        assert_eq!(refused.raw, "professional");
        assert!(refused.to_string().starts_with(PLAN_NOT_RECOGNISED));

        assert_eq!(
            managed_routing_tier_of(TierResolution::default()),
            Ok("free"),
            "signed out or offline stays on the Free policy"
        );
        assert_eq!(
            managed_routing_tier_of(TierResolution {
                cached: Some(CachedTier {
                    tier: UserTier::Ultra,
                }),
                ..TierResolution::default()
            }),
            Ok("max")
        );
        assert_eq!(
            managed_routing_tier_of(TierResolution {
                cached: Some(CachedTier {
                    tier: parse_tier_str("basic").expect("a removed plan is still read"),
                }),
                ..TierResolution::default()
            }),
            Ok("free"),
            "a cache left from the removed Basic plan routes as Free"
        );
    }

    // -- parse_tier_str tests -----------------------------------------------

    #[test]
    fn parse_tier_str_canonical_variants() {
        assert_eq!(parse_tier_str("free"), Some(UserTier::Free));
        assert_eq!(parse_tier_str("premium"), Some(UserTier::Premium));
        assert_eq!(parse_tier_str("max"), Some(UserTier::Max));
        assert_eq!(parse_tier_str("ultra"), Some(UserTier::Ultra));
        assert_eq!(parse_tier_str("team"), Some(UserTier::Team));
        assert_eq!(parse_tier_str("enterprise"), Some(UserTier::Enterprise));
        assert_eq!(parse_tier_str("byok"), Some(UserTier::Byok));
        assert_eq!(parse_tier_str("local"), Some(UserTier::LocalOnly));
        assert_eq!(parse_tier_str("local-only"), Some(UserTier::LocalOnly));
        assert_eq!(tier_slug(&UserTier::LocalOnly), "local-only");
        assert_eq!(UserTier::LocalOnly.label(), "Local Mode");
    }

    /// The Basic plan was removed on 2026-12-24 (D-2026-12-24-05). A server not
    /// yet deployed, or a tier cache already on disk, can still name it.
    #[test]
    fn the_removed_basic_plan_is_read_as_free_and_never_as_a_paid_plan() {
        for stored in ["basic", "Basic", "BASIC"] {
            assert_eq!(parse_tier_str(stored), Some(UserTier::Free), "{stored}");
            assert_eq!(parse_plan(Some(stored)), Ok(UserTier::Free), "{stored}");
        }
        assert_eq!(tier_slug(&UserTier::Free), "free");
    }

    #[test]
    fn canonical_paid_tiers_keep_their_customer_facing_identity() {
        assert_eq!(parse_tier_str("premium"), Some(UserTier::Premium));
        assert_eq!(parse_tier_str("team"), Some(UserTier::Team));
        assert_eq!(parse_tier_str("ultra"), Some(UserTier::Ultra));
        assert_eq!(UserTier::Premium.label(), "Premium");
        assert_eq!(UserTier::Team.label(), "Team");
        assert_eq!(UserTier::Max.label(), "Max");
        assert_eq!(UserTier::Ultra.label(), "Ultra");
        assert_eq!(tier_to_str(&UserTier::Ultra), "ultra");
    }

    #[test]
    fn managed_auto_routing_groups_tiers_without_relabeling_accounts() {
        assert_eq!(UserTier::Free.managed_auto_routing_tier(), "free");
        assert_eq!(UserTier::LocalOnly.managed_auto_routing_tier(), "free");
        assert_eq!(UserTier::Byok.managed_auto_routing_tier(), "free");
        assert_eq!(UserTier::Premium.managed_auto_routing_tier(), "premium");
        assert_eq!(UserTier::Team.managed_auto_routing_tier(), "premium");
        assert_eq!(UserTier::Max.managed_auto_routing_tier(), "max");
        assert_eq!(UserTier::Ultra.managed_auto_routing_tier(), "max");
        assert_eq!(
            UserTier::Enterprise.managed_auto_routing_tier(),
            "enterprise"
        );
    }

    #[test]
    fn parse_tier_str_enterprise_is_distinct() {
        // Enterprise is NOT collapsed to Max, it has its own variant.
        assert_eq!(parse_tier_str("enterprise"), Some(UserTier::Enterprise));
    }

    #[test]
    fn parse_tier_str_unknown_is_none_fail_closed() {
        // Unknown strings return None (fail-closed, callers default to Free).
        assert_eq!(parse_tier_str("unknown_tier"), None);
        assert_eq!(parse_tier_str(""), None);
        assert_eq!(parse_tier_str("hobby"), None);
        assert_eq!(parse_tier_str("pro_plus"), None);
    }

    // -- default_model_id tests ---------------------------------------------

    #[test]
    fn free_tier_default_model_is_economy() {
        let model = UserTier::Free.default_model_id();
        assert!(model.is_some(), "Free tier must have a default model ID");
        assert!(
            !model.unwrap().is_empty(),
            "Default model ID must not be empty"
        );
    }

    #[test]
    fn enterprise_tier_default_model_is_economy() {
        let model = UserTier::Enterprise.default_model_id();
        assert!(
            model.is_some(),
            "Enterprise tier must have a default model ID"
        );
    }

    #[test]
    fn byok_has_no_default_model() {
        assert_eq!(UserTier::Byok.default_model_id(), None);
    }

    // -- plan_start_model tests ----------------------------------------------

    /// CLI-MANAGED-DEFAULT-MODEL-PLAN-01
    #[test]
    fn a_plan_that_cannot_run_the_catalog_default_starts_on_its_own_default() {
        use crate::models::AccountRoute;

        let flagship = crate::model_catalog::tier_allowed_models("flagship_additions")
            .into_iter()
            .next()
            .expect("the catalog names a flagship model");
        let own = UserTier::Premium
            .default_model_id()
            .expect("Premium has a default");
        assert_ne!(own, flagship);

        let pro = AccountRoute::with(true, Some(UserTier::Premium));
        assert_eq!(
            plan_start_model(&pro, &UserTier::Premium, &flagship, true),
            Some(own)
        );
        assert_eq!(
            plan_start_model(&pro, &UserTier::Premium, &flagship, false),
            None,
            "a route that already runs the selected model is left alone"
        );
        assert_eq!(
            plan_start_model(&pro, &UserTier::Premium, own, true),
            None,
            "nothing to switch to when the plan default is the selected model"
        );
    }

    #[test]
    fn a_signed_out_session_or_a_plan_without_cloud_in_the_cli_keeps_its_default() {
        use crate::models::AccountRoute;

        let flagship = crate::model_catalog::tier_allowed_models("flagship_additions")
            .into_iter()
            .next()
            .expect("the catalog names a flagship model");
        assert_eq!(
            plan_start_model(
                &AccountRoute::with(false, Some(UserTier::Premium)),
                &UserTier::Premium,
                &flagship,
                true
            ),
            None,
            "a signed-out session is never moved to the managed route"
        );
        for tier in [UserTier::Free, UserTier::Byok, UserTier::LocalOnly] {
            assert_eq!(
                plan_start_model(
                    &AccountRoute::with(true, Some(tier.clone())),
                    &tier,
                    &flagship,
                    true
                ),
                None,
                "{tier:?} is refused with the paywall, not given a model"
            );
        }
    }

    // -- status_label tests -------------------------------------------------

    #[test]
    fn status_label_shows_tier_only() {
        // Flat subscription: no token counters, just the label.
        let cached = CachedTier {
            tier: UserTier::Premium,
        };
        assert_eq!(cached.status_label(), "Premium");

        let cached = CachedTier {
            tier: UserTier::Max,
        };
        assert_eq!(cached.status_label(), "Max");

        let cached = CachedTier {
            tier: UserTier::Ultra,
        };
        assert_eq!(cached.status_label(), "Ultra");

        let cached = CachedTier {
            tier: UserTier::Team,
        };
        assert_eq!(cached.status_label(), "Team");

        let cached = CachedTier {
            tier: UserTier::Enterprise,
        };
        assert_eq!(cached.status_label(), "Enterprise");

        let cached = CachedTier {
            tier: UserTier::Free,
        };
        assert_eq!(cached.status_label(), "Free");
    }

    // -- resolve_agi_api_base allowlist tests --------------------------------

    #[test]
    fn resolve_agi_api_base_accepts_root_host() {
        assert_eq!(
            resolve_agi_api_base("https://agiworkforce.com"),
            Some("https://agiworkforce.com".to_string())
        );
    }

    #[test]
    fn resolve_agi_api_base_accepts_subdomain() {
        assert_eq!(
            resolve_agi_api_base("https://api.agiworkforce.com"),
            Some("https://api.agiworkforce.com".to_string())
        );
    }

    #[test]
    fn resolve_agi_api_base_rejects_evil_host() {
        // An attacker-set env var must not cause the JWT to be sent to evil.com.
        assert_eq!(resolve_agi_api_base("https://evil.com"), None);
        assert_eq!(
            resolve_agi_api_base("https://evil.agiworkforce.com.evil.com"),
            None
        );
    }

    #[test]
    fn resolve_agi_api_base_rejects_http() {
        assert_eq!(resolve_agi_api_base("http://agiworkforce.com"), None);
    }

    #[test]
    fn resolve_agi_api_base_strips_trailing_slash() {
        assert_eq!(
            resolve_agi_api_base("https://agiworkforce.com/"),
            Some("https://agiworkforce.com".to_string())
        );
    }

    #[test]
    fn resolve_agi_api_base_accepts_a_loopback_dev_server() {
        for base in [
            "http://localhost:3100",
            "http://127.0.0.1:3100",
            "http://[::1]:3100",
        ] {
            assert_eq!(
                resolve_agi_api_base(base),
                Some(base.to_string()),
                "a loopback base cannot carry the token off the machine: {base}"
            );
        }
    }

    #[test]
    fn resolve_agi_api_base_rejects_a_host_that_only_looks_loopback() {
        // The token must not reach a remote host whose name merely embeds one
        // of the loopback spellings.
        for base in [
            "http://localhost.evil.com:3100",
            "http://127.0.0.1.evil.com",
            "http://notlocalhost",
            "http://10.0.0.5:3100",
        ] {
            assert_eq!(resolve_agi_api_base(base), None, "{base} must be refused");
        }
    }

    #[test]
    fn resolve_agi_api_base_judges_the_host_the_client_connects_to() {
        for base in [
            "https://evil.example?.agiworkforce.com",
            "https://evil.example#.agiworkforce.com",
            "https://evil.example\\.agiworkforce.com",
            "https://evil.example\\@agiworkforce.com",
            "https://agiworkforce.com@evil.example",
            "http://evil.example\\@localhost",
            "http://localhost@evil.example",
            "http://evil.example?@localhost",
            "ftp://agiworkforce.com",
            "agiworkforce.com",
        ] {
            assert_eq!(resolve_agi_api_base(base), None, "{base} must be refused");
        }
        for base in [
            "https://user@api.agiworkforce.com",
            "https://API.agiworkforce.com:8443/v1",
        ] {
            assert_eq!(resolve_agi_api_base(base), Some(base.to_string()), "{base}");
        }
    }

    // -- reconcile_fetched_tier tests ----------------------------------------

    #[test]
    fn reconcile_fetched_free_does_not_clobber_higher_cached_tier() {
        // /api/me fails-open to 'free' on transient errors; cached Premium must survive.
        let result = reconcile_fetched_tier(&UserTier::Free, &UserTier::Premium);
        assert_eq!(result, UserTier::Premium);

        let result = reconcile_fetched_tier(&UserTier::Free, &UserTier::Max);
        assert_eq!(result, UserTier::Max);

        let result = reconcile_fetched_tier(&UserTier::Free, &UserTier::Enterprise);
        assert_eq!(result, UserTier::Enterprise);
    }

    #[test]
    fn reconcile_higher_fetched_tier_upgrades_cache() {
        // A genuine tier upgrade from the server should be reflected.
        let result = reconcile_fetched_tier(&UserTier::Max, &UserTier::Premium);
        assert_eq!(result, UserTier::Max);

        let result = reconcile_fetched_tier(&UserTier::Premium, &UserTier::Free);
        assert_eq!(result, UserTier::Premium);
    }

    #[test]
    fn reconcile_same_tier_is_idempotent() {
        let result = reconcile_fetched_tier(&UserTier::Premium, &UserTier::Premium);
        assert_eq!(result, UserTier::Premium);
    }

    // -- JWT helpers tests --------------------------------------------------

    #[test]
    fn jwt_from_auth_store_reads_agiworkforce_oauth_access_token() {
        let mut store = crate::auth::AuthStore::default();
        store.entries.insert(
            "agiworkforce".to_string(),
            crate::auth::AuthEntry::OAuth {
                refresh: "refresh-token".to_string(),
                access: "access-token".to_string(),
                expires: 0,
                issuer: None,
            },
        );

        assert_eq!(
            jwt_from_auth_store_for(&store, DEFAULT_API_BASE).as_deref(),
            Some("access-token")
        );
    }

    fn issued_grant(issuer: Option<&str>) -> crate::auth::AuthStore {
        let mut store = crate::auth::AuthStore::default();
        store.entries.insert(
            "agiworkforce".to_string(),
            crate::auth::AuthEntry::OAuth {
                refresh: "refresh-token".to_string(),
                access: "access-token".to_string(),
                expires: 0,
                issuer: issuer.map(str::to_string),
            },
        );
        store
    }

    #[test]
    fn a_grant_attaches_to_requests_for_its_own_deployment() {
        let store = issued_grant(Some("http://localhost:3000"));
        assert_eq!(
            jwt_from_auth_store_for(&store, "http://localhost:3000").as_deref(),
            Some("access-token")
        );
        assert_eq!(
            jwt_from_auth_store_for(&store, "http://localhost:3000/").as_deref(),
            Some("access-token")
        );
    }

    #[test]
    fn a_grant_is_never_attached_to_another_deployment() {
        let local = issued_grant(Some("http://localhost:3000"));
        assert_eq!(jwt_from_auth_store_for(&local, DEFAULT_API_BASE), None);
        assert_eq!(
            jwt_from_auth_store_for(&local, "http://localhost:3001"),
            None
        );
        assert_eq!(
            jwt_from_auth_store_for(&local, "http://127.0.0.1:3000"),
            None
        );
    }

    #[test]
    fn a_loopback_base_gets_no_production_token() {
        let production = issued_grant(Some(DEFAULT_API_BASE));
        assert_eq!(
            jwt_from_auth_store_for(&production, "http://localhost:3000"),
            None
        );
        assert_eq!(
            jwt_from_auth_store_for(&production, "https://preview.agiworkforce.com"),
            None
        );
    }

    fn legacy_grant_with_token_issuer(iss: Option<&str>) -> crate::auth::AuthStore {
        use base64::Engine;
        let mut claims = serde_json::json!({ "sub": "user-1", "sid": "session-1" });
        if let Some(iss) = iss {
            claims["iss"] = serde_json::Value::String(iss.to_string());
        }
        let token = format!(
            "header.{}.signature",
            base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(claims.to_string())
        );
        let mut store = crate::auth::AuthStore::default();
        store.entries.insert(
            "agiworkforce".to_string(),
            crate::auth::AuthEntry::OAuth {
                refresh: "refresh-token".to_string(),
                access: token,
                expires: 0,
                issuer: None,
            },
        );
        store
    }

    #[test]
    fn an_adopted_legacy_managed_key_is_withheld_from_a_loopback_server() {
        let mut store = crate::auth::AuthStore::default();
        store.entries.insert(
            "managed_cloud".to_string(),
            crate::auth::AuthEntry::ApiKey {
                key: "synthetic-legacy".to_string(),
            },
        );
        assert_eq!(
            jwt_from_auth_store_for(&store, "http://localhost:3000"),
            None
        );
        assert_eq!(
            jwt_from_auth_store_for(&store, DEFAULT_API_BASE).as_deref(),
            Some("synthetic-legacy")
        );
    }

    #[test]
    fn provider_api_keys_are_untouched_by_the_issuer_gate() {
        let mut store = crate::auth::AuthStore::default();
        store.entries.insert(
            "anthropic".to_string(),
            crate::auth::AuthEntry::ApiKey {
                key: "provider-key".to_string(),
            },
        );
        // The managed gate never reads provider slots, and the provider key stays stored.
        assert_eq!(
            jwt_from_auth_store_for(&store, "http://localhost:3000"),
            None
        );
        assert_eq!(jwt_from_auth_store_for(&store, DEFAULT_API_BASE), None);
        assert_eq!(
            store.entries.get("anthropic"),
            Some(&crate::auth::AuthEntry::ApiKey {
                key: "provider-key".to_string()
            })
        );
    }

    #[test]
    fn a_legacy_production_grant_is_never_sent_to_a_loopback_server() {
        let store = legacy_grant_with_token_issuer(Some("https://clerk.agiworkforce.com"));
        assert_eq!(
            jwt_from_auth_store_for(&store, "http://localhost:3000"),
            None
        );
        assert!(jwt_from_auth_store_for(&store, DEFAULT_API_BASE).is_some());
    }

    #[test]
    fn a_legacy_development_grant_still_works_against_a_loopback_server() {
        let store =
            legacy_grant_with_token_issuer(Some("https://fond-heron-12.clerk.accounts.dev"));
        assert!(jwt_from_auth_store_for(&store, "http://localhost:3000").is_some());
        assert_eq!(jwt_from_auth_store_for(&store, DEFAULT_API_BASE), None);
    }

    #[test]
    fn a_legacy_grant_whose_token_does_not_say_goes_only_to_production() {
        for iss in [None, Some("agiworkforce-api-gateway"), Some("not a url")] {
            let store = legacy_grant_with_token_issuer(iss);
            assert!(
                jwt_from_auth_store_for(&store, DEFAULT_API_BASE).is_some(),
                "{iss:?}"
            );
            assert_eq!(
                jwt_from_auth_store_for(&store, "http://localhost:3000"),
                None,
                "{iss:?}"
            );
        }
    }

    #[test]
    fn an_issuer_survives_a_round_trip_and_older_files_still_parse() {
        let store = issued_grant(Some("http://localhost:3000"));
        let written = serde_json::to_string(&store).expect("serialize");
        assert!(written.contains("\"issuer\":\"http://localhost:3000\""));
        let read: crate::auth::AuthStore = serde_json::from_str(&written).expect("parse");
        assert_eq!(
            read.entries.get("agiworkforce"),
            store.entries.get("agiworkforce")
        );
        let legacy: crate::auth::AuthStore = serde_json::from_str(
            r#"{"agiworkforce":{"type":"oauth","refresh":"r","access":"a","expires":1}}"#,
        )
        .expect("a file written before issuers parses");
        assert_eq!(
            legacy
                .entries
                .get("agiworkforce")
                .and_then(|entry| entry.issuer()),
            None
        );
    }

    #[test]
    fn jwt_from_legacy_auth_toml_reads_managed_cloud_token() {
        let content = r#"
            [entries.managed_cloud]
            token = "legacy-token"
        "#;

        assert_eq!(
            jwt_from_legacy_auth_toml(content).as_deref(),
            Some("legacy-token")
        );
    }

    // -- cache freshness and invalidation tests ------------------------------

    #[test]
    fn tier_cache_ttl_is_five_minutes() {
        assert_eq!(TIER_CACHE_TTL.as_secs(), 300);
    }

    #[test]
    fn a_plan_list_matches_ids_regardless_of_case() {
        let listed = vec![
            "listed-model-one".to_string(),
            "Listed-Model-Two".to_string(),
        ];
        assert!(plan_lists(&listed, "Listed-Model-One"));
        assert!(plan_lists(&listed, "listed-model-two"));
        assert!(!plan_lists(&listed, "unlisted-model"));
        assert!(!plan_lists(&[], "listed-model-one"));
    }

    #[test]
    fn cache_expires_once_past_the_ttl() {
        let now = 1_746_000_000;
        assert!(cache_is_fresh(now, now));
        assert!(cache_is_fresh(now - TIER_CACHE_TTL.as_secs(), now));
        assert!(!cache_is_fresh(now - TIER_CACHE_TTL.as_secs() - 1, now));
    }

    #[test]
    fn a_changed_server_plan_replaces_the_cached_tier() {
        assert_eq!(
            tier_to_adopt("ultra", Some(&UserTier::Premium)),
            Some(UserTier::Ultra)
        );
        assert_eq!(
            tier_to_adopt("free", Some(&UserTier::Max)),
            Some(UserTier::Free),
            "a downgrade must not be held back by the cached higher tier"
        );
        assert_eq!(tier_to_adopt("premium", None), Some(UserTier::Premium));
    }

    #[test]
    fn an_unchanged_or_unknown_plan_leaves_the_cache_alone() {
        assert_eq!(tier_to_adopt("premium", Some(&UserTier::Premium)), None);
        assert_eq!(tier_to_adopt("hobby", Some(&UserTier::Premium)), None);
    }

    #[test]
    fn only_auth_and_payment_answers_invalidate_the_tier() {
        for status in [401, 402, 403] {
            assert!(status_invalidates_tier(status), "HTTP {status}");
        }
        for status in [200, 404, 429, 500, 503] {
            assert!(!status_invalidates_tier(status), "HTTP {status}");
        }
    }

    // -- TOML round-trip test -----------------------------------------------

    #[test]
    fn tier_cache_roundtrip_toml() {
        let envelope = TierCacheEnvelope {
            owner: None,
            tier: "premium".to_string(),
            cached_at: 1_746_000_000,
            capability_handshake: None,
        };
        let serialized = toml::to_string(&envelope).expect("should serialize");
        let back: TierCacheEnvelope = toml::from_str(&serialized).expect("should deserialize");
        assert_eq!(back.tier, "premium");
        assert_eq!(back.cached_at, 1_746_000_000);
    }

    /// Expiring makes the next resolve ask the server and keeps what this
    /// machine last read for the account, through a renewed credential of the
    /// same device session; forgetting drops it, and another account never
    /// reads it.
    #[test]
    fn expiring_the_plan_keeps_the_last_known_one_and_forgetting_drops_it() {
        if test_fixture::rerun_in_isolated_home(
            "tier_cache::tests::expiring_the_plan_keeps_the_last_known_one_and_forgetting_drops_it",
        ) {
            return;
        }
        test_fixture::sign_in_with_plan(&UserTier::Premium);
        assert!(read_tier_cache().is_some());
        assert_eq!(last_known_tier(), Some(UserTier::Premium));

        expire_tier_cache();
        assert!(
            read_tier_cache().is_none(),
            "an expired plan is asked of the server again"
        );
        assert_eq!(last_known_tier(), Some(UserTier::Premium));

        std::env::set_var("AGIWORKFORCE_JWT", test_fixture::session_token("renewed"));
        assert_eq!(
            last_known_tier(),
            Some(UserTier::Premium),
            "a renewal of the same device session is the same account"
        );
        std::env::set_var(
            "AGIWORKFORCE_JWT",
            cache_token(Some("another-account"), Some("fixture-session"), 1),
        );
        assert_eq!(last_known_tier(), None);

        std::env::set_var("AGIWORKFORCE_JWT", test_fixture::session_token("renewed"));
        invalidate_tier_cache();
        assert_eq!(last_known_tier(), None, "forgetting drops the plan");
    }

    #[test]
    fn the_last_known_plan_outlives_the_fresh_cache() {
        let long_ago = TierCacheEnvelope {
            owner: Some("owner-a".to_string()),
            tier: "free".to_string(),
            cached_at: 1,
            capability_handshake: None,
        };
        assert!(!cache_is_fresh(long_ago.cached_at, now_secs()));
        assert_eq!(
            last_known_tier_of(&long_ago, "owner-a"),
            Some(UserTier::Free)
        );
    }

    #[test]
    fn the_last_known_plan_is_never_another_accounts() {
        let envelope = TierCacheEnvelope {
            owner: Some("owner-a".to_string()),
            tier: "free".to_string(),
            cached_at: 1,
            capability_handshake: None,
        };
        assert_eq!(last_known_tier_of(&envelope, "owner-b"), None);
        let ownerless = TierCacheEnvelope {
            owner: None,
            ..envelope
        };
        assert_eq!(last_known_tier_of(&ownerless, "owner-a"), None);
    }

    #[test]
    fn only_a_managed_session_fetches_the_plan_model_list() {
        use crate::platform::runtime::session::PrivacyMode;
        assert!(!plan_models_fetch_admitted(PrivacyMode::Local));
        assert!(!plan_models_fetch_admitted(PrivacyMode::Byok));
        assert!(plan_models_fetch_admitted(PrivacyMode::Managed));
    }
}
