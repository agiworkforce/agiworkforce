use anyhow::Result;
use std::collections::HashMap;

use crate::config::CliConfig;
use crate::errors::CliError;

use super::{
    deepseek_provider, lmstudio_provider, minimax_provider, moonshot_provider, nvidia_provider,
    openai_provider, openrouter_provider, perplexity_provider, qwen_provider, xai_provider,
    zhipu_provider, OllamaMode, Provider,
};

// ---------------------------------------------------------------------------
// Provider detection
// ---------------------------------------------------------------------------

/// Resolve a `Provider` from a config provider name string.
///
/// Returns `None` if the name is not recognized, in which case callers
/// should fall back to [`detect_provider`] for model-name-based detection.
///
/// Recognizes the 10 pre-registered cloud providers, the two Ollama modes,
/// LM Studio, plus any custom provider registered through the dynamic
/// registry (see `register_custom_providers`).
pub fn provider_from_name(name: &str) -> Option<Provider> {
    built_in_provider_from_name(name).or_else(|| lookup_custom_provider(&name.to_lowercase()))
}

/// The pre-registered provider `name` is a spelling of, whatever the config
/// defines under names of its own.
pub(crate) fn built_in_provider_from_name(name: &str) -> Option<Provider> {
    match name.trim().to_lowercase().as_str() {
        "agi" | "agiworkforce" | "managed-cloud" | "managed_cloud" | "managedcloud" => {
            Some(Provider::ManagedCloud)
        }
        "anthropic" => Some(Provider::Anthropic),
        "openai" => Some(openai_provider()),
        "google" => Some(Provider::Google),
        "ollama" | "ollama-local" | "ollama_local" => Some(Provider::Ollama(OllamaMode::Local)),
        "ollama-cloud" | "ollama_cloud" | "ollamacloud" => {
            Some(Provider::Ollama(OllamaMode::Cloud))
        }
        "xai" | "grok" => Some(xai_provider()),
        "deepseek" => Some(deepseek_provider()),
        "perplexity" => Some(perplexity_provider()),
        "qwen" | "dashscope" => Some(qwen_provider()),
        "moonshot" | "kimi" => Some(moonshot_provider()),
        "minimax" | "minimax-ai" | "minimaxai" => Some(minimax_provider()),
        "zhipu" | "glm" => Some(zhipu_provider()),
        "lmstudio" | "lm-studio" | "lm_studio" => Some(lmstudio_provider()),
        "openrouter" | "open-router" | "open_router" => Some(openrouter_provider()),
        "nvidia" | "nvidia-nim" | "nvidia_nim" | "nim" => Some(nvidia_provider()),
        _ => None,
    }
}

/// The provider names a person may choose from: the built-in ones by their
/// usual name, then the ones their config defines.
pub fn selectable_provider_names() -> Vec<String> {
    let mut names: Vec<String> = [
        "agiworkforce",
        "anthropic",
        "openai",
        "google",
        "xai",
        "deepseek",
        "perplexity",
        "qwen",
        "moonshot",
        "minimax",
        "zhipu",
        "openrouter",
        "nvidia",
        "ollama",
        "ollama-cloud",
        "lmstudio",
    ]
    .map(str::to_string)
    .to_vec();
    if let Ok(custom) = CUSTOM_PROVIDERS.read() {
        let mut custom: Vec<String> = custom.keys().cloned().collect();
        custom.sort();
        names.extend(custom);
    }
    names
}

fn catalog_provider_for(model: &str) -> Option<Provider> {
    crate::model_catalog::find(model)
        .or_else(|| {
            model
                .strip_prefix("models/")
                .and_then(crate::model_catalog::find)
        })
        .and_then(|model| provider_from_name(&model.provider))
}

fn looks_like_local_ollama_model(model: &str) -> bool {
    let m = model.to_lowercase();
    m.starts_with("ollama:") || (m.contains(':') && !m.contains('/'))
}

/// Detect the provider from a model name string.
///
/// Hosted model IDs must resolve through the catalog. Prefix-only guesses for
/// `claude-*`, `gpt-*`, `gemini-*`, or router-looking model paths are intentionally rejected by
/// [`try_detect_provider`] so typoed or invented cloud models do not become
/// fake provider routes. Local Ollama-style model names are still accepted here;
/// the streaming path verifies the model exists on the local server before use.
pub fn try_detect_provider(model: &str) -> Option<Provider> {
    if let Some(provider) = catalog_provider_for(model) {
        return Some(provider);
    }

    if let Some(provider) = super::named::provider_named_in(model) {
        return Some(provider);
    }

    let m = model.to_lowercase();
    if looks_like_local_ollama_model(&m) {
        Some(Provider::Ollama(OllamaMode::Local))
    } else {
        None
    }
}

pub fn detect_provider(model: &str) -> Provider {
    try_detect_provider(model).unwrap_or_else(openai_provider)
}

fn provider_allows_uncataloged_models(provider: &Provider) -> bool {
    match provider {
        Provider::Ollama(_) | Provider::Custom { .. } => true,
        Provider::OpenAICompatible { name, .. } => {
            matches!(*name, "lmstudio" | "openrouter") || super::named::runs_named_models(provider)
        }
        Provider::ManagedCloud | Provider::Anthropic | Provider::Google => false,
    }
}

/// Resolve the provider for a user-selected model.
///
/// If a provider override is explicit, validate that provider name first. Known
/// catalog models must still belong to that provider. Unknown model IDs are only
/// allowed for local/custom/dynamic providers where the provider endpoint, not
/// the shared model catalog, is the source of truth.
pub fn resolve_selected_provider(model: &str, provider_override: Option<&str>) -> Result<Provider> {
    if let Some(provider_override_name) = provider_override
        .map(str::trim)
        .filter(|name| !name.is_empty())
    {
        let provider = provider_from_name(provider_override_name).ok_or_else(|| {
            CliError::config(match refused_custom_provider(provider_override_name) {
                Some(reason) => reason,
                None => format!(
                    "Unknown provider '{}'. Run `agi login --help` to see supported providers.",
                    provider_override_name
                ),
            })
        })?;

        // Its own names may be those of a gateway's catalog entries.
        if super::named::runs_named_models(&provider) {
            return Ok(provider);
        }

        if let Some(catalog_model) = crate::model_catalog::find(model) {
            if provider == Provider::ManagedCloud {
                if !catalog_model.cloud_eligible && !crate::tier_cache::plan_lists_model(model) {
                    return Err(CliError::config(format!(
                        "Model '{}' is not eligible for AGI managed cloud.",
                        model
                    ))
                    .into());
                }
                return Ok(provider);
            }
            let catalog_provider =
                provider_from_name(&catalog_model.provider).ok_or_else(|| {
                    CliError::config(format!(
                        "Catalog model '{}' uses unsupported provider '{}'.",
                        model, catalog_model.provider
                    ))
                })?;
            if provider_name(&catalog_provider) != provider_name(&provider) {
                return Err(CliError::config(format!(
                    "Model '{}' belongs to provider '{}', not '{}'.",
                    model,
                    provider_name(&catalog_provider),
                    provider_name(&provider)
                ))
                .into());
            }
            return Ok(provider);
        }

        if provider_allows_uncataloged_models(&provider) {
            return Ok(provider);
        }

        return Err(CliError::config(format!(
            "Unknown model '{}' for provider '{}'. Choose a model from `agi models list`. For a server with model names of its own, add [providers.<name>] with base_url to config.toml and use `--provider <name>`.",
            model,
            provider_name(&provider)
        ))
        .into());
    }

    try_detect_provider(model).ok_or_else(|| {
        CliError::config(format!(
            "Unknown model '{}'. Run `agi models scan` for local models or `agi models list` for catalog models, then choose a listed model.",
            model
        ))
        .into()
    })
}

/// The local provider an explicit `--provider` names when `model` cannot run
/// on it, so a caller can take that provider's own model instead of failing on
/// a cloud default the user never chose. `None` for any other provider and for
/// a model the local provider can run. An Auto selection never runs on a local
/// server: Local servers accept any model name, so without this check `auto`
/// would pass as one of theirs.
pub fn local_provider_needing_model(
    model: &str,
    provider_override: Option<&str>,
) -> Option<&'static str> {
    let named = provider_override
        .map(str::trim)
        .filter(|name| !name.is_empty())?;
    let provider = provider_from_name(named)?;
    let local = match &provider {
        Provider::Ollama(OllamaMode::Local) => "ollama",
        Provider::OpenAICompatible {
            name: "lmstudio", ..
        } => "lmstudio",
        _ => return None,
    };
    (agiworkforce_model_registry::is_auto_routing_selection(model)
        || resolve_selected_provider(model, Some(named)).is_err())
    .then_some(local)
}

/// Resolve the model an `exec`-style subcommand should use.
///
/// Precedence: subcommand-level `--model` > top-level `--model` > config
/// default. Mirrors `selection_provider_override`'s explicit-provider
/// fallback, without the top-level layer, `agi --model X exec "…"` silently
/// dropped `X` and ran the config-default model.
pub fn resolve_exec_model(
    subcommand_model: Option<&str>,
    top_level_model: Option<&str>,
    configured_model: &str,
) -> String {
    for candidate in [subcommand_model, top_level_model] {
        if let Some(value) = candidate.map(str::trim).filter(|v| !v.is_empty()) {
            return value.to_string();
        }
    }
    configured_model.to_string()
}

pub fn selection_provider_override<'a>(
    selected_model: &str,
    configured_model: &str,
    configured_provider: &'a str,
    explicit_provider: Option<&'a str>,
) -> Option<&'a str> {
    if let Some(provider) = explicit_provider
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        return Some(provider);
    }
    let configured_provider = configured_provider.trim();
    if configured_provider.is_empty() {
        return None;
    }
    if selected_model == configured_model {
        Some(configured_provider)
    } else {
        None
    }
}

/// The provider a surface hands its session: an explicit choice wins, then the
/// plan for a model the account runs, then the configured vendor for the
/// configured model. Without the middle step every interactive surface handed
/// the configured vendor to the route decision and asked for its key while the
/// user was signed in.
///
/// A signed-in account whose plan has no Cloud in the CLI, and whose configured
/// vendor has no key, is not handed that vendor either. The vendor is where a
/// first run saves the model it chose, and a session on it labelled the user
/// "Your key" with no key and refused the first message as a plan problem that
/// no model change could fix. With no override the route decision finds the
/// plan's own refusal, the one `agi exec` already gives. A vendor with a key,
/// and every explicit provider, are unchanged.
pub fn plan_first_provider_override(
    config: &CliConfig,
    account: &AccountRoute,
    selected_model: &str,
    configured_model: &str,
    configured_provider: &str,
    explicit_provider: Option<&str>,
) -> Option<String> {
    plan_first_override(
        account,
        selected_model,
        configured_model,
        configured_provider,
        explicit_provider,
        |vendor| vendor_has_no_key(config, selected_model, vendor),
    )
}

fn plan_first_override(
    account: &AccountRoute,
    selected_model: &str,
    configured_model: &str,
    configured_provider: &str,
    explicit_provider: Option<&str>,
    vendor_has_no_key: impl FnOnce(&str) -> bool,
) -> Option<String> {
    if let Some(provider) = explicit_provider
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        return Some(provider.to_string());
    }
    if account.runs_managed(selected_model) {
        return Some(provider_name(&Provider::ManagedCloud).to_string());
    }
    let vendor =
        selection_provider_override(selected_model, configured_model, configured_provider, None)?;
    if account.plan_refuses_cloud_in_cli() && vendor_has_no_key(vendor) {
        return None;
    }
    Some(vendor.to_string())
}

/// Whether the vendor a configuration names needs a key this machine does not
/// hold. A vendor that cannot be resolved is not reported keyless, so the
/// route decision keeps its own error for it.
fn vendor_has_no_key(config: &CliConfig, model: &str, vendor: &str) -> bool {
    resolve_selected_provider(model, Some(vendor))
        .is_ok_and(|provider| resolve_key(config, &provider).is_err())
}

// ---------------------------------------------------------------------------
// Route selection
// ---------------------------------------------------------------------------

/// The account facts a route decision needs, read once so a caller deciding for
/// many models does not re-read the auth store per model.
#[derive(Debug, Clone, Default)]
pub struct AccountRoute {
    signed_in: bool,
    tier: Option<crate::tier_cache::UserTier>,
    plan_models: Option<std::collections::HashSet<String>>,
    capabilities: Option<crate::tier_cache::CapabilityDocumentWire>,
}

impl AccountRoute {
    /// A route whose account facts are given rather than read from this
    /// machine, so a caller can decide for a state it is not in.
    pub fn with(signed_in: bool, tier: Option<crate::tier_cache::UserTier>) -> Self {
        Self {
            signed_in,
            tier,
            plan_models: None,
            capabilities: None,
        }
    }

    /// The same account facts with the tier read some other way.
    fn with_tier(mut self, tier: Option<crate::tier_cache::UserTier>) -> Self {
        self.tier = tier;
        self
    }

    /// The same, with the hosted list's answer for what the plan runs.
    pub fn with_plan_models(mut self, models: &[&str]) -> Self {
        self.plan_models = Some(models.iter().map(|id| id.to_lowercase()).collect());
        self
    }

    pub fn load() -> Self {
        let Ok(context) = crate::tier_cache::ManagedRequestContext::capture() else {
            return Self::with(false, None);
        };
        context
            .with_current(|| Self {
                signed_in: context.jwt.is_some(),
                tier: crate::tier_cache::read_tier_for(&context).map(|cached| cached.tier),
                plan_models: crate::tier_cache::plan_models_for(&context)
                    .map(|models| models.into_iter().collect()),
                capabilities: crate::tier_cache::capabilities_for(&context),
            })
            .unwrap_or_else(|| Self::with(false, None))
    }

    /// The model a session of this account starts on when nobody chose one: the
    /// catalog's default when the plan runs it, otherwise the plan's own.
    pub(crate) fn start_model(&self) -> &'static str {
        let default = crate::model_catalog::default_model();
        if self.runs_managed(default) {
            return default;
        }
        self.tier
            .as_ref()
            .and_then(crate::tier_cache::UserTier::default_model_id)
            .filter(|model| self.runs_managed(model))
            .unwrap_or(default)
    }

    /// The account as a label reads it: the plan last read on this machine
    /// however old. The fresh cache lasts five minutes, which is the wrong
    /// lifetime for a label that only hides a model the plan cannot run, so an
    /// idle Free session would name a cloud model again at minute six. Never
    /// used to judge a route or a send: those want the plan as it is now.
    pub(crate) fn load_for_labels() -> Self {
        Self::load().with_last_known_tier(crate::tier_cache::last_known_tier)
    }

    fn with_last_known_tier(
        mut self,
        last_known: impl FnOnce() -> Option<crate::tier_cache::UserTier>,
    ) -> Self {
        if self.signed_in && self.tier.is_none() {
            self.tier = last_known();
        }
        self
    }

    pub fn signed_in(&self) -> bool {
        self.signed_in
    }

    /// A signed-in account whose known plan does not include Cloud in the CLI.
    /// An unknown plan is not a refusal; the server decides.
    pub fn plan_refuses_cloud_in_cli(&self) -> bool {
        self.developer_surface_paywall().is_some()
    }

    /// The one sentence naming what that plan lacks, or `None` when it does not
    /// lack it or the plan is not known.
    pub fn cloud_in_cli_refusal_sentence(&self) -> Option<String> {
        if !self.signed_in {
            return None;
        }
        crate::plans::plan_refusal(self.tier.as_ref()?, crate::plans::DEVELOPER_SURFACES)
            .map(|(_, sentence)| sentence)
    }

    /// The label of the known plan when it does not include Cloud in the CLI,
    /// so a surface can name the plan instead of a model it cannot run. `None`
    /// for a signed-out account, a plan not read yet, or a plan that has it.
    pub fn plan_without_cloud_in_cli(&self) -> Option<String> {
        self.cloud_in_cli_refusal_sentence()?;
        self.tier.as_ref().map(|tier| tier.label().to_string())
    }

    fn tier_label(&self) -> String {
        self.tier
            .as_ref()
            .map(|tier| tier.label().to_string())
            .unwrap_or_else(|| "current".to_string())
    }

    fn eligible_model(&self) -> Option<String> {
        ["flagship_additions", "premium_additions", "economy"]
            .into_iter()
            .flat_map(crate::model_catalog::tier_allowed_models)
            .find(|candidate| self.runs_managed(candidate))
    }

    /// True when the managed route can run this model. An unknown tier is not
    /// a refusal; the server decides.
    pub(crate) fn runs_managed(&self, model: &str) -> bool {
        if !self.signed_in || self.cloud_models_denied() {
            return false;
        }
        if let Some(plan_models) = &self.plan_models {
            return plan_models.contains(&model.to_lowercase())
                || plan_models
                    .contains(&crate::model_catalog::canonical_model_id(model).to_lowercase());
        }
        let Some(entry) = crate::model_catalog::find(model) else {
            return false;
        };
        if !entry.cloud_eligible {
            return false;
        }
        match self.tier.as_ref() {
            Some(tier) => crate::model_catalog::can_access_model_for_tier(model, tier),
            None => true,
        }
    }

    fn cloud_models_denied(&self) -> bool {
        self.capabilities
            .as_ref()
            .is_some_and(|document| !document.allows(crate::tier_cache::CLOUD_MODELS_CAPABILITY))
    }

    fn cloud_models_withheld(&self) -> bool {
        self.cloud_models_denied()
            && self.capabilities.as_ref().is_some_and(|document| {
                document.denying_layer(crate::tier_cache::CLOUD_MODELS_CAPABILITY) != Some("tier")
            })
    }

    fn cloud_eligible(model: &str) -> bool {
        crate::model_catalog::find(model).is_some_and(|entry| entry.cloud_eligible)
            || crate::tier_cache::plan_lists_model(model)
    }

    /// The paywall for a known plan that does not include managed cloud on a
    /// developer surface, the refusal the server sends for every model. An
    /// unknown tier is not a refusal; the server decides.
    fn developer_surface_paywall(&self) -> Option<CliError> {
        if !self.signed_in {
            return None;
        }
        let tier = self.tier.as_ref()?;
        let (required_tier, reason) =
            crate::plans::plan_refusal(tier, crate::plans::DEVELOPER_SURFACES)?;
        Some(CliError::paywall(
            crate::plans::DEVELOPER_SURFACES,
            required_tier,
            reason,
        ))
    }

    /// Why the managed route cannot run `model` for this account. One answer
    /// for the default route and an explicit `--provider`, so the two never
    /// refuse the same request in different words.
    fn managed_refusal(&self, model: &str) -> CliError {
        if !self.signed_in {
            return CliError::AccountSignedOut {
                model: model.to_string(),
            };
        }
        if let Some(paywall) = self.developer_surface_paywall() {
            return paywall;
        }
        if self.cloud_models_withheld() {
            return CliError::ModelUnavailable {
                model: model.to_string(),
            };
        }
        CliError::PlanExcludesModel {
            model: model.to_string(),
            tier: self.tier_label(),
            alternative_model: self.eligible_model(),
        }
    }
}

/// The refusal that stops a request before it is sent: the managed route for
/// an account whose known plan does not include Cloud in the CLI. Only that
/// plan-wide answer is final here; whether the plan runs one model stays the
/// server's answer, because Auto chooses from the registry and not from the
/// hosted list this machine caches. BYOK and Local routes are never refused.
pub(crate) fn managed_send_refusal(
    account: &AccountRoute,
    provider: &Provider,
) -> Option<CliError> {
    if *provider != Provider::ManagedCloud {
        return None;
    }
    account.developer_surface_paywall()
}

/// The plan a session on the managed route cannot run, for the header and
/// footer to name in place of a model and a Managed label the account has no
/// access to. A Local or own-key session, and a plan that is unknown or
/// includes Cloud, return `None` and keep their own model and provider.
pub(crate) fn managed_route_plan_without_cloud(
    account: &AccountRoute,
    provider: &Provider,
) -> Option<String> {
    if *provider != Provider::ManagedCloud {
        return None;
    }
    account.plan_without_cloud_in_cli()
}

/// [`managed_route_plan_without_cloud`] for the header, banner, `/status` and
/// model notices, which read the plan as [`AccountRoute::load_for_labels`]
/// does.
pub(crate) fn plan_without_cloud_for_labels(provider: &Provider) -> Option<String> {
    if *provider != Provider::ManagedCloud {
        return None;
    }
    managed_route_plan_without_cloud(&AccountRoute::load_for_labels(), provider)
}

/// How a session's managed route was reached.
///
/// A route the person or their plan chose is [`Self::Chosen`]. A route that was
/// blocked when the session was built and carries the managed provider only so
/// the turn can report why (a signed-in Free account whose configured vendor
/// has no key, say) is [`Self::Unrunnable`]: the config named another route
/// for it, so nothing may leave this machine for AGI Cloud until the account's
/// plan is known to run it (AGENTS.md section 6). A managed route that a saved
/// session named when it was resumed is [`Self::Resumed`]: this process did not
/// choose it, and a stored session does not record whether the route was one
/// the plan could run, so it is held to the plan the same way.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ManagedRouteOrigin {
    #[default]
    Chosen,
    Resumed,
    Unrunnable,
}

impl ManagedRouteOrigin {
    /// Whether a send waits for the account's plan (read now, else the one
    /// last read on this machine) instead of leaving the server to judge it.
    pub(crate) fn needs_known_plan(self) -> bool {
        self != Self::Chosen
    }

    /// Whether the route could not run when the session was built, so
    /// off-device background work does not use it.
    pub(crate) fn was_blocked_when_built(self) -> bool {
        self == Self::Unrunnable
    }

    /// The origin a resumed session carries: a managed route is held to the
    /// plan, and every other route keeps the origin it was built with.
    pub(crate) fn after_resume(self, provider: &Provider) -> Self {
        match (self, provider) {
            (Self::Chosen, Provider::ManagedCloud) => Self::Resumed,
            (origin, _) => origin,
        }
    }

    /// The origin a session carries after its route moves from `from` to `to`.
    ///
    /// A model switch inside the managed route reads no plan, so it cannot
    /// lift the hold the route was built or resumed under: the session keeps
    /// its origin. A move onto the managed route from another one is the
    /// person's own choice, and a move off it leaves nothing to hold.
    pub(crate) fn after_route_change(self, from: &Provider, to: &Provider) -> Self {
        match (from, to) {
            (Provider::ManagedCloud, Provider::ManagedCloud) => self,
            _ => Self::Chosen,
        }
    }
}

/// [`managed_send_refusal`] for a session on `origin`. A route that could not
/// run when the session was built, or that a saved session named, is also
/// refused while the plan is unknown, because nothing says the server would
/// take it.
pub(crate) fn managed_send_refusal_for(
    account: &AccountRoute,
    provider: &Provider,
    origin: ManagedRouteOrigin,
) -> Option<CliError> {
    managed_send_refusal(account, provider).or_else(|| {
        (origin.needs_known_plan()
            && *provider == Provider::ManagedCloud
            && account.signed_in
            && account.tier.is_none())
        .then(|| CliError::PlanUnreadable {
            message: "Your plan could not be read, so this request was not sent to AGI Cloud. Check your connection and try again.".to_string(),
        })
    })
}

/// What a held route is told when the server rejected the credential the plan
/// was read with: the account must sign in again, and waiting on a connection
/// would never end it.
fn rejected_session_refusal() -> CliError {
    CliError::auth(
        provider_name(&Provider::ManagedCloud),
        crate::app_server::account::SESSION_ENDED_MESSAGE,
    )
}

/// The plan a send is judged by. An unreadable plan falls back to the one this
/// machine last read only for an unrunnable or resumed route; a chosen route
/// keeps the server as the judge of a plan nothing could read.
fn tier_held_for_send(
    origin: ManagedRouteOrigin,
    read: Option<crate::tier_cache::UserTier>,
    last_known: impl FnOnce() -> Option<crate::tier_cache::UserTier>,
) -> Option<crate::tier_cache::UserTier> {
    if origin.needs_known_plan() {
        read.or_else(last_known)
    } else {
        read
    }
}

/// [`managed_send_refusal_for`] for the account on this machine. A plan not on
/// disk yet is read once per cache lifetime for this process, bounded by the
/// tier fetch timeout, so a first run is held to its plan too; when nothing
/// can be read a chosen route goes and the server answers, and an unrunnable
/// or resumed one is held to the plan this machine last read, or refused. A
/// refusal on a tier not read during this call asks the server again first, so
/// an upgrade is not refused here for the rest of the cache lifetime; if that
/// read fails the known plan stands. With no plan known at all every send asks
/// again, so a resend after a failed read is never answered from the failure.
/// A server that answers with a plan this build does not know is not a plan
/// that could not be read: it judges a resumed request, and a route that could
/// not run when the session was built is refused with that said.
pub(crate) async fn managed_send_refusal_now(
    provider: &Provider,
    origin: ManagedRouteOrigin,
) -> Option<CliError> {
    managed_send_refusal_after(provider, origin, None).await
}

/// [`managed_send_refusal_now`] for a caller that read the plan a moment ago in
/// the same attempt (`read_this_attempt`), so a failed read is not repeated
/// before the refusal it caused.
pub(crate) async fn managed_send_refusal_after(
    provider: &Provider,
    origin: ManagedRouteOrigin,
    read_this_attempt: Option<crate::tier_cache::SendTier>,
) -> Option<CliError> {
    if *provider != Provider::ManagedCloud {
        return None;
    }
    let account = AccountRoute::load();
    if !account.signed_in {
        return None;
    }
    let sent = match read_this_attempt.filter(|read| read.read_now) {
        Some(read) => read,
        None => crate::tier_cache::tier_for_send().await,
    };
    let held = tier_held_for_send(
        origin,
        sent.read.tier.clone(),
        crate::tier_cache::last_known_tier,
    );
    let refusal =
        managed_send_refusal_for(&account.clone().with_tier(held.clone()), provider, origin)?;
    if held.is_none() {
        if let Some(answer) = unreadable_plan_answer(&sent.read, origin) {
            return answer;
        }
    }
    if sent.read_now {
        return Some(refusal);
    }
    match crate::tier_cache::reread_tier_before_refusal().await {
        Some(read) => match read.tier.clone() {
            Some(tier) => {
                managed_send_refusal_for(&account.with_tier(Some(tier)), provider, origin)
            }
            None if held.is_none() || read.unrecognised_plan => {
                unreadable_plan_answer(&read, origin).unwrap_or(Some(refusal))
            }
            None => Some(refusal),
        },
        None => Some(refusal),
    }
}

/// What a read that found no plan answers when no plan is known either: the
/// outer `Some` is a verdict, `None` leaves the refusal for an unreachable
/// server to stand. A plan the build does not know is the server's to judge
/// for a resumed route (`Some(None)`, no refusal here), but a route that could
/// not run when the session was built is held until the plan is known to run
/// it, as it always was, and told why in words that are not about a
/// connection. A rejected credential is a session that ended.
fn unreadable_plan_answer(
    read: &crate::tier_cache::PlanRead,
    origin: ManagedRouteOrigin,
) -> Option<Option<CliError>> {
    if read.unrecognised_plan {
        return Some(match origin {
            ManagedRouteOrigin::Unrunnable => Some(CliError::PlanNotRecognised {
                message: "Your plan is not one this version of the CLI recognises, so this request was not sent to AGI Cloud. Update the CLI and try again.".to_string(),
            }),
            ManagedRouteOrigin::Resumed | ManagedRouteOrigin::Chosen => None,
        });
    }
    // A refused account is told so, ahead of a session that "ended": a new
    // sign-in reaches the same refusal.
    if let Some(refusal) = read.account_unavailable.clone() {
        return Some(Some(CliError::account_unavailable(refusal)));
    }
    read.needs_reauth.then(|| Some(rejected_session_refusal()))
}

/// What [`decide_turn_route`] chose, and why it cannot run when it cannot.
pub enum TurnRoute {
    Runnable(Provider),
    Blocked {
        provider: Option<Provider>,
        error: anyhow::Error,
    },
}

impl TurnRoute {
    /// The route, whether or not it can run right now. A session is built on
    /// this so a missing credential is reported by the turn, not by the build.
    pub fn provider(self) -> Result<Provider> {
        match self {
            TurnRoute::Runnable(provider)
            | TurnRoute::Blocked {
                provider: Some(provider),
                ..
            } => Ok(provider),
            TurnRoute::Blocked { error, .. } => Err(error),
        }
    }

    pub fn runnable(self) -> Result<Provider> {
        match self {
            TurnRoute::Runnable(provider) => Ok(provider),
            TurnRoute::Blocked { error, .. } => Err(error),
        }
    }

    /// [`Self::provider`] with how the managed route was reached, so a session
    /// built on a blocked managed route is never mistaken for a chosen one.
    pub fn session_route(self) -> Result<SessionRoute> {
        let origin = match &self {
            TurnRoute::Blocked {
                provider: Some(Provider::ManagedCloud),
                ..
            } => ManagedRouteOrigin::Unrunnable,
            _ => ManagedRouteOrigin::Chosen,
        };
        Ok(SessionRoute {
            provider: self.provider()?,
            managed_origin: origin,
        })
    }
}

/// The route a session is built on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionRoute {
    pub provider: Provider,
    pub managed_origin: ManagedRouteOrigin,
}

/// The route a turn takes for `model`, and the one the model list reports.
///
/// An explicit provider still wins. Otherwise the managed account comes first
/// when it can run the model, then the vendor's own key, so a subscriber is
/// never asked for a key their plan already covers.
pub fn decide_turn_route(
    config: &CliConfig,
    account: &AccountRoute,
    model: &str,
    provider_override: Option<&str>,
) -> TurnRoute {
    if provider_override
        .map(str::trim)
        .is_some_and(|name| !name.is_empty())
    {
        return match resolve_selected_provider(model, provider_override) {
            Ok(provider) => match resolve_key(config, &provider) {
                Ok(_) => TurnRoute::Runnable(provider),
                Err(error) => TurnRoute::Blocked {
                    provider: Some(provider),
                    error,
                },
            },
            Err(error) => TurnRoute::Blocked {
                provider: None,
                error,
            },
        };
    }

    if account.runs_managed(model) {
        return TurnRoute::Runnable(Provider::ManagedCloud);
    }

    if let Some(provider) = super::named::provider_with_key_named_in(config, model) {
        return TurnRoute::Runnable(provider);
    }

    let vendor = resolve_selected_provider(model, None);
    if let Ok(provider) = &vendor {
        if resolve_key(config, provider).is_ok() {
            return TurnRoute::Runnable(provider.clone());
        }
    }

    if AccountRoute::cloud_eligible(model) {
        return TurnRoute::Blocked {
            provider: Some(Provider::ManagedCloud),
            error: account.managed_refusal(model).into(),
        };
    }

    match vendor {
        Ok(provider) => {
            let error = resolve_key(config, &provider).err().unwrap_or_else(|| {
                CliError::Config {
                    message: format!("No route on this machine can run '{model}'."),
                }
                .into()
            });
            TurnRoute::Blocked {
                provider: Some(provider),
                error,
            }
        }
        Err(error) => TurnRoute::Blocked {
            provider: None,
            error,
        },
    }
}

/// Whether a turn on this session's route could start at all, judged the way
/// the first provider call will judge it, so a surface can report a refusal
/// before it announces any work.
pub async fn turn_can_start(
    config: &CliConfig,
    provider: &Provider,
    origin: ManagedRouteOrigin,
    model: &str,
) -> Result<()> {
    // The plan is read with the stored credential, so an expiring session is
    // renewed first, as the send itself does; a stale token would be refused
    // as a rejected session before the send could renew it.
    super::endpoint::provider_endpoint(config, provider)?;
    super::streaming::renew_managed_session_before_turn(provider).await?;
    let read = crate::tier_cache::ensure_plan_read().await;
    match resolve_key(config, provider) {
        Ok(_) => match managed_send_refusal_after(provider, origin, read).await {
            Some(refusal) => Err(refusal.into()),
            None => Ok(()),
        },
        Err(error) => match resolve_turn_route(config, &AccountRoute::load(), model, None) {
            Ok(_) => Err(error),
            Err(account) => Err(account),
        },
    }
}

/// The route a turn can actually run on, or why none can.
pub fn resolve_turn_route(
    config: &CliConfig,
    account: &AccountRoute,
    model: &str,
    provider_override: Option<&str>,
) -> Result<Provider> {
    decide_turn_route(config, account, model, provider_override).runnable()
}

/// The route a session is built on, which may still need a credential.
pub fn select_turn_route(
    config: &CliConfig,
    account: &AccountRoute,
    model: &str,
    provider_override: Option<&str>,
) -> Result<Provider> {
    decide_turn_route(config, account, model, provider_override).provider()
}

/// [`select_turn_route`] with how the managed route was reached.
pub fn select_session_route(
    config: &CliConfig,
    account: &AccountRoute,
    model: &str,
    provider_override: Option<&str>,
) -> Result<SessionRoute> {
    decide_turn_route(config, account, model, provider_override).session_route()
}

/// Resolve the API key for a provider, returning an error if required but missing.
pub(crate) fn resolve_key(config: &CliConfig, provider: &Provider) -> Result<Option<String>> {
    let name = provider_name(provider);
    match provider {
        Provider::ManagedCloud => {
            let token = crate::tier_cache::load_jwt();
            if token.is_none() {
                return Err(CliError::auth_missing(name, "No AGI session found.").into());
            }
            Ok(token)
        }
        Provider::Ollama(OllamaMode::Local) => Ok(None), // no key needed
        Provider::Ollama(OllamaMode::Cloud) => {
            let key = resolve_config_env_auth_key(config, name, "OLLAMA_API_KEY");
            if key.is_none() {
                return Err(
                    CliError::auth_missing(name, auth_missing_message("OLLAMA_API_KEY")).into(),
                );
            }
            Ok(key)
        }
        Provider::OpenAICompatible {
            name: pname,
            api_key_env,
            ..
        } => {
            // Keyless local endpoints (LM Studio) can return None.
            let Some(env_var) = api_key_env else {
                return Ok(None);
            };
            let key = resolve_config_env_auth_key(config, pname, env_var);
            if key.is_none() {
                return Err(CliError::auth_missing(*pname, auth_missing_message(env_var)).into());
            }
            Ok(key)
        }
        Provider::Custom {
            name: pname,
            api_key_env,
            ..
        } => {
            let Some(env_var) = api_key_env else {
                return Ok(None);
            };
            let key = config
                .resolve_api_key(pname)
                .filter(|k| !k.trim().is_empty())
                .or_else(|| env_api_key(env_var))
                .or_else(|| auth_store_api_key(pname));
            if key.is_none() {
                return Err(
                    CliError::auth_missing(pname.clone(), auth_missing_message(env_var)).into(),
                );
            }
            Ok(key)
        }
        Provider::Anthropic | Provider::Google => {
            let env_var = config
                .providers
                .get(name)
                .and_then(|p| p.api_key_env.as_deref())
                .unwrap_or("UNKNOWN");
            let key = config
                .resolve_api_key(name)
                .filter(|k| !k.trim().is_empty())
                .or_else(|| env_api_key(env_var))
                .or_else(|| auth_store_api_key(name));
            if key.is_none() {
                return Err(CliError::auth_missing(name, auth_missing_message(env_var)).into());
            }
            Ok(key)
        }
    }
}

fn auth_missing_message(env_var: &str) -> String {
    format!("No API key found in the auth store or {env_var}.")
}

fn env_api_key(env_var: &str) -> Option<String> {
    std::env::var(env_var).ok().filter(|k| !k.trim().is_empty())
}

fn resolve_config_env_auth_key(
    config: &CliConfig,
    provider_name: &str,
    env_var: &str,
) -> Option<String> {
    config_api_key(config, provider_name)
        .or_else(|| env_api_key(env_var))
        .or_else(|| auth_store_api_key(provider_name))
}

fn config_api_key(config: &CliConfig, provider_name: &str) -> Option<String> {
    config
        .resolve_api_key(provider_name)
        .filter(|k| !k.trim().is_empty())
        .or_else(|| {
            auth_store_keys(provider_name)
                .into_iter()
                .find_map(|key| config.resolve_api_key(key).filter(|k| !k.trim().is_empty()))
        })
}

fn auth_store_api_key(provider_name: &str) -> Option<String> {
    let store = crate::auth::load_auth().ok()?;
    api_key_from_auth_store(&store, provider_name)
}

pub(crate) fn api_key_from_auth_store(
    store: &crate::auth::AuthStore,
    provider_name: &str,
) -> Option<String> {
    if let Some(crate::auth::AuthEntry::ApiKey { key }) = store.entries.get(provider_name) {
        if !key.trim().is_empty() {
            return Some(key.clone());
        }
    }

    for key in auth_store_keys(provider_name) {
        if let Some(crate::auth::AuthEntry::ApiKey { key }) = store.entries.get(key) {
            if !key.trim().is_empty() {
                return Some(key.clone());
            }
        }
    }
    None
}

pub(crate) fn auth_store_keys(provider_name: &str) -> Vec<&'static str> {
    match provider_name.to_ascii_lowercase().as_str() {
        "openrouter" | "open_router" | "open-router" => {
            vec!["openrouter", "open_router", "open-router"]
        }
        "nvidia" | "nvidia_nim" | "nvidia-nim" | "nim" => {
            vec!["nvidia", "nvidia_nim", "nvidia-nim", "nim"]
        }
        "ollama_cloud" | "ollama-cloud" | "ollamacloud" => {
            vec!["ollama-cloud", "ollama_cloud", "ollamacloud"]
        }
        "lm-studio" | "lm_studio" | "lmstudio" => vec!["lmstudio", "lm-studio", "lm_studio"],
        "anthropic" => vec!["anthropic"],
        "openai" => vec!["openai"],
        "google" => vec!["google"],
        "xai" | "grok" => vec!["xai", "grok"],
        "deepseek" => vec!["deepseek"],
        "perplexity" => vec!["perplexity"],
        "qwen" | "dashscope" => vec!["qwen", "dashscope"],
        "moonshot" | "kimi" => vec!["moonshot", "kimi"],
        "minimax" | "minimax-ai" | "minimaxai" => vec!["minimax", "minimax-ai", "minimaxai"],
        "zhipu" | "glm" => vec!["zhipu", "glm"],
        _ => Vec::new(),
    }
}

pub fn provider_name(provider: &Provider) -> &'static str {
    match provider {
        Provider::ManagedCloud => "managed_cloud",
        Provider::Anthropic => "anthropic",
        Provider::Google => "google",
        Provider::Ollama(OllamaMode::Local) => "ollama",
        Provider::Ollama(OllamaMode::Cloud) => "ollama_cloud",
        Provider::OpenAICompatible { name, .. } => name,
        // Custom providers have owned String names; we leak a static name only
        // for matching against config maps. Use the first registered custom
        // name here, callers needing the dynamic name should match on the
        // variant directly. Falls back to "custom" as a stable label.
        Provider::Custom { .. } => "custom",
    }
}

/// Canonical provider identity suitable for durable session metadata.
/// Unlike `provider_name`, this retains the configured name of a custom
/// provider so a restart cannot silently bind the session to another route.
pub fn provider_persistence_name(provider: &Provider) -> String {
    match provider {
        Provider::Custom { name, .. } => name.clone(),
        _ => provider_name(provider).to_string(),
    }
}

/// Custom provider lookup helper used by `provider_from_name` to resolve names
/// loaded from `[providers.*]` blocks in `~/.agiworkforce/config.toml`.
fn lookup_custom_provider(name: &str) -> Option<Provider> {
    let registry = CUSTOM_PROVIDERS.read().ok()?;
    registry.get(name).cloned()
}

/// Process-wide registry of user-defined OpenAI-compatible providers loaded from
/// `[providers.<name>]` config blocks. Populated once at startup by
/// `register_custom_providers`.
static CUSTOM_PROVIDERS: once_cell::sync::Lazy<std::sync::RwLock<HashMap<String, Provider>>> =
    once_cell::sync::Lazy::new(|| std::sync::RwLock::new(HashMap::new()));

static REFUSED_CUSTOM_PROVIDERS: once_cell::sync::Lazy<
    std::sync::RwLock<std::collections::HashSet<String>>,
> = once_cell::sync::Lazy::new(Default::default);

/// Why the provider a config defines as `name` cannot be used, when that is
/// because of its address.
fn refused_custom_provider(name: &str) -> Option<String> {
    let name = name.to_lowercase();
    REFUSED_CUSTOM_PROVIDERS.read().ok()?.contains(&name).then(|| {
        format!(
            "The address set as base_url under [providers.{name}] cannot be used, so nothing was sent. Write https://<host>[/<path>], or http:// on this computer, without a user name or password in it; /chat/completions is added."
        )
    })
}

/// Register custom OpenAI-compatible providers loaded from the user config file.
///
/// An entry named after a built-in provider is that provider with an address
/// of the person's own; [`super::endpoint`] reads it.
///
/// Each entry needs a `base_url`; `api_key_env` is optional (omit for keyless
/// local endpoints). Base URLs without `/chat/completions` get the path
/// appended automatically so users can provide either form.
pub fn register_custom_providers(config: &CliConfig) {
    super::endpoint::remember_launch_providers(config);
    let (Ok(mut registry), Ok(mut refused)) =
        (CUSTOM_PROVIDERS.write(), REFUSED_CUSTOM_PROVIDERS.write())
    else {
        return;
    };
    registry.clear();
    refused.clear();

    for (name, pc) in &config.providers {
        let lower = name.to_lowercase();
        if built_in_provider_from_name(&lower).is_some() {
            continue;
        }
        let Some(base) = pc.base_url.as_ref() else {
            continue;
        };
        let trimmed = base.trim_end_matches('/');

        // SEV-CLI-04 fix: enforce a scheme allowlist before registering any
        // custom provider. Without this, a project-level config inside a cloned
        // repository can point base_url at IMDS (169.254.169.254), an internal
        // service, or another loopback port and exfiltrate API keys + prompts
        // there. Permit only https:// (production) and explicit loopback hosts
        // for local model servers (Ollama, LMStudio).
        if !is_safe_provider_base_url(trimmed) {
            tracing::warn!(
                provider = %lower,
                base_url = %trimmed,
                "skipping custom provider, base_url must be https:// or http://(localhost|127.0.0.1|[::1])"
            );
            refused.insert(lower);
            continue;
        }

        let url = if trimmed.ends_with("/chat/completions") {
            trimmed.to_string()
        } else {
            format!("{}/chat/completions", trimmed)
        };
        registry.insert(
            lower.clone(),
            Provider::Custom {
                name: lower,
                base_url: url,
                api_key_env: pc.api_key_env.clone(),
            },
        );
    }
}

/// Returns true if the URL is acceptable as a custom-provider base URL.
/// Allows `https://` to any host, and `http://` only to loopback hosts.
pub(crate) fn is_safe_provider_base_url(url: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(url) else {
        return false;
    };
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    is_local_provider_base_url(url) || (parsed.scheme() == "https" && parsed.host_str().is_some())
}

/// Classify only parsed HTTP(S) URLs whose authority is exactly localhost,
/// an IP loopback, or an explicitly supported unspecified bind address.
/// Credentials are rejected even for local hosts so authority confusion can
/// never influence the Local privacy boundary.
pub(crate) fn is_local_provider_base_url(url: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(url) else {
        return false;
    };
    if !matches!(parsed.scheme(), "http" | "https")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    // `Url::host_str()` preserves brackets around IPv6 literals in the
    // reqwest/url version used by this workspace. Strip only a matching pair
    // before parsing the address; ordinary hostnames remain unchanged.
    let host = host
        .strip_prefix('[')
        .and_then(|value| value.strip_suffix(']'))
        .unwrap_or(host);
    if host.eq_ignore_ascii_case("localhost") {
        return true;
    }
    match host.parse::<std::net::IpAddr>() {
        Ok(std::net::IpAddr::V4(address)) => address.is_loopback() || address.is_unspecified(),
        Ok(std::net::IpAddr::V6(address)) => {
            address.is_loopback()
                || address.is_unspecified()
                || address
                    .to_ipv4_mapped()
                    .is_some_and(|mapped| mapped.is_loopback() || mapped.is_unspecified())
        }
        Err(_) => false,
    }
}

#[cfg(test)]
mod safe_provider_url_tests {
    use super::{is_local_provider_base_url, is_safe_provider_base_url};

    #[test]
    fn https_anywhere_is_allowed() {
        assert!(is_safe_provider_base_url("https://api.openai.com/v1"));
        assert!(is_safe_provider_base_url("https://example.com"));
    }

    #[test]
    fn http_localhost_is_allowed() {
        assert!(is_safe_provider_base_url("http://localhost:11434/v1"));
        assert!(is_safe_provider_base_url("http://127.0.0.1:1234"));
        assert!(is_safe_provider_base_url("http://[::1]:8000/v1"));
        assert!(is_safe_provider_base_url("http://0.0.0.0:8080"));
    }

    #[test]
    fn http_external_is_blocked() {
        assert!(!is_safe_provider_base_url("http://example.com"));
        assert!(!is_safe_provider_base_url(
            "http://169.254.169.254/latest/meta-data"
        ));
        assert!(!is_safe_provider_base_url("http://192.168.1.1"));
        assert!(!is_safe_provider_base_url("http://localhost.evil.com"));
    }

    #[test]
    fn other_schemes_are_blocked() {
        assert!(!is_safe_provider_base_url("file:///etc/passwd"));
        assert!(!is_safe_provider_base_url("ftp://example.com"));
        assert!(!is_safe_provider_base_url("gopher://internal"));
        assert!(!is_safe_provider_base_url(""));
        assert!(!is_safe_provider_base_url("localhost:8080"));
    }

    #[test]
    fn local_classifier_uses_parsed_exact_hosts() {
        for local in [
            "http://localhost:11434/v1",
            "HTTPS://LOCALHOST:8443/v1",
            "http://127.0.0.1:1234",
            "http://127.42.0.9/v1",
            "http://[::1]:8000/v1",
            "http://0.0.0.0:8080/v1",
            "http://[::]:8080/v1",
            "http://[::ffff:127.0.0.1]:8080/v1",
        ] {
            assert!(
                is_local_provider_base_url(local),
                "local URL rejected: {local}"
            );
        }
    }

    #[test]
    fn local_classifier_rejects_deceptive_credentials_and_remote_hosts() {
        for remote in [
            "http://localhost.evil.com/v1",
            "http://127.evil.com/v1",
            "http://0.0.0.0.evil/v1",
            "http://localhost@evil.com/v1",
            "http://user@localhost/v1",
            "http://user:pass@127.0.0.1/v1",
            "http://192.168.1.20/v1",
            "https://example.com/v1",
            "file://localhost/tmp/model",
            "http://[::1",
            "not a url",
        ] {
            assert!(
                !is_local_provider_base_url(remote),
                "remote URL classified Local: {remote}"
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{OllamaMode, Provider};

    /// A refused account is not a connection that dropped and not a session
    /// that ended: a resumed or held route says so, because a new sign-in
    /// reaches the same refusal.
    #[test]
    fn a_held_route_names_a_refused_account_ahead_of_an_ended_session() {
        let refusal = crate::account_refusal::AccountRefusal::from_api_value(&serde_json::json!({
            "error": {
                "code": "ACCOUNT_UNAVAILABLE",
                "message": "Your account has been suspended.",
                "details": { "reason": "suspended", "recoveryPath": "/appeal" },
            }
        }))
        .expect("an account refusal");
        let read = crate::tier_cache::PlanRead {
            needs_reauth: true,
            account_unavailable: Some(refusal),
            ..Default::default()
        };
        for origin in [ManagedRouteOrigin::Resumed, ManagedRouteOrigin::Unrunnable] {
            assert!(
                matches!(
                    unreadable_plan_answer(&read, origin),
                    Some(Some(CliError::AccountUnavailable(_)))
                ),
                "{origin:?}"
            );
        }
    }

    fn plan_model() -> String {
        crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| {
                model.cloud_eligible
                    && crate::model_catalog::can_access_model_for_tier(
                        &model.id,
                        &crate::tier_cache::UserTier::Max,
                    )
            })
            .map(|model| model.id.clone())
            .expect("the bundled catalog carries a plan model")
    }

    #[test]
    fn a_signed_in_account_runs_its_plan_model_before_the_configured_vendor() {
        let model = plan_model();
        let account = AccountRoute::with(true, Some(crate::tier_cache::UserTier::Max));
        assert_eq!(
            plan_first_provider_override(
                &CliConfig::default(),
                &account,
                &model,
                &model,
                "anthropic",
                None
            )
            .as_deref(),
            Some("managed_cloud")
        );
    }

    #[test]
    fn a_signed_out_account_keeps_the_configured_vendor_for_the_configured_model() {
        let model = plan_model();
        let account = AccountRoute::with(false, None);
        assert_eq!(
            plan_first_provider_override(
                &CliConfig::default(),
                &account,
                &model,
                &model,
                "anthropic",
                None
            )
            .as_deref(),
            Some("anthropic")
        );
        assert_eq!(
            plan_first_provider_override(
                &CliConfig::default(),
                &account,
                &model,
                "other-model",
                "anthropic",
                None
            ),
            None
        );
    }

    fn free_account() -> AccountRoute {
        AccountRoute::with(true, Some(crate::tier_cache::UserTier::Free))
    }

    #[test]
    fn a_free_account_with_no_vendor_key_is_not_handed_the_configured_vendor() {
        let model = plan_model();
        let route =
            plan_first_override(&free_account(), &model, &model, "anthropic", None, |_| true);
        assert_eq!(route, None);
    }

    #[test]
    fn a_free_account_with_no_vendor_key_lands_on_the_plan_refusal_not_a_your_key_session() {
        let model = plan_model();
        let account = free_account();
        let route = plan_first_override(&account, &model, &model, "anthropic", None, |_| true);
        let config = CliConfig::default();
        let TurnRoute::Blocked { provider, error } =
            decide_turn_route(&config, &account, &model, route.as_deref())
        else {
            panic!("a Free account with no key has no route that runs");
        };
        assert_eq!(provider, Some(Provider::ManagedCloud));
        assert_eq!(
            error.to_string(),
            "Your Free plan does not include Cloud in the CLI and VS Code; Premium and higher plans do."
        );
    }

    #[test]
    fn a_free_account_on_the_managed_route_is_named_by_its_plan() {
        assert_eq!(
            managed_route_plan_without_cloud(&free_account(), &Provider::ManagedCloud),
            Some("Free".to_string())
        );
    }

    #[test]
    fn a_free_account_on_its_own_key_or_a_local_model_is_not_named_by_plan() {
        let local = Provider::Ollama(crate::models::OllamaMode::Local);
        for provider in [Provider::Anthropic, local] {
            assert_eq!(
                managed_route_plan_without_cloud(&free_account(), &provider),
                None,
                "{provider:?}"
            );
        }
    }

    #[test]
    fn a_plan_with_cloud_or_not_read_or_signed_out_is_not_named_by_plan() {
        let premium = AccountRoute::with(true, Some(crate::tier_cache::UserTier::Premium));
        let unread = AccountRoute::with(true, None);
        let signed_out = AccountRoute::with(false, Some(crate::tier_cache::UserTier::Free));
        for account in [premium, unread, signed_out] {
            assert_eq!(
                managed_route_plan_without_cloud(&account, &Provider::ManagedCloud),
                None
            );
        }
    }

    #[test]
    fn a_session_on_a_blocked_managed_route_is_marked_unrunnable() {
        let model = plan_model();
        let route = decide_turn_route(&CliConfig::default(), &free_account(), &model, None)
            .session_route()
            .expect("a blocked managed route still builds a session");
        assert_eq!(route.provider, Provider::ManagedCloud);
        assert_eq!(route.managed_origin, ManagedRouteOrigin::Unrunnable);
    }

    #[test]
    fn a_managed_route_the_plan_runs_is_chosen() {
        let model = plan_model();
        let max = AccountRoute::with(true, Some(crate::tier_cache::UserTier::Max));
        let route = decide_turn_route(&CliConfig::default(), &max, &model, None)
            .session_route()
            .expect("a Max plan runs its model");
        assert_eq!(route.provider, Provider::ManagedCloud);
        assert_eq!(route.managed_origin, ManagedRouteOrigin::Chosen);
        let unknown = AccountRoute::with(true, None);
        let route = decide_turn_route(&CliConfig::default(), &unknown, &model, None)
            .session_route()
            .expect("an unknown plan keeps the managed route");
        assert_eq!(route.managed_origin, ManagedRouteOrigin::Chosen);
    }

    #[test]
    fn an_explicit_vendor_is_never_marked_unrunnable_for_the_missing_key() {
        let model = plan_model();
        let route = decide_turn_route(
            &CliConfig::default(),
            &free_account(),
            &model,
            Some("anthropic"),
        );
        assert!(matches!(
            &route,
            TurnRoute::Blocked {
                provider: Some(Provider::Anthropic),
                ..
            }
        ));
        assert_eq!(
            route.session_route().expect("builds").managed_origin,
            ManagedRouteOrigin::Chosen
        );
    }

    #[test]
    fn an_unrunnable_managed_route_is_refused_when_no_plan_is_known() {
        let unknown = AccountRoute::with(true, None);
        let refusal = managed_send_refusal_for(
            &unknown,
            &Provider::ManagedCloud,
            ManagedRouteOrigin::Unrunnable,
        )
        .expect("a blocked route with no known plan is not sent");
        assert!(!refusal.is_paywall(), "{refusal}");
        assert!(
            managed_send_refusal_for(
                &unknown,
                &Provider::ManagedCloud,
                ManagedRouteOrigin::Chosen
            )
            .is_none(),
            "a chosen route with no known plan is the server's to answer"
        );
        assert!(
            managed_send_refusal_for(
                &unknown,
                &Provider::Anthropic,
                ManagedRouteOrigin::Unrunnable
            )
            .is_none(),
            "only the managed route is held"
        );
        assert!(
            managed_send_refusal_for(
                &AccountRoute::with(false, None),
                &Provider::ManagedCloud,
                ManagedRouteOrigin::Unrunnable
            )
            .is_none(),
            "no session is the credential check's to answer"
        );
    }

    #[test]
    fn the_last_known_plan_judges_a_blocked_route_when_the_fresh_read_fails() {
        use crate::tier_cache::UserTier;

        let last_known = || Some(UserTier::Free);
        assert_eq!(
            tier_held_for_send(ManagedRouteOrigin::Unrunnable, None, last_known),
            Some(UserTier::Free)
        );
        assert_eq!(
            tier_held_for_send(
                ManagedRouteOrigin::Unrunnable,
                Some(UserTier::Max),
                last_known
            ),
            Some(UserTier::Max),
            "a plan read now outranks the one read before"
        );
        assert_eq!(
            tier_held_for_send(ManagedRouteOrigin::Chosen, None, last_known),
            None,
            "a chosen route is not held to a stale plan"
        );
        let held = AccountRoute::with(true, None).with_tier(Some(UserTier::Free));
        assert!(managed_send_refusal_for(
            &held,
            &Provider::ManagedCloud,
            ManagedRouteOrigin::Unrunnable
        )
        .is_some_and(|refusal| refusal.is_paywall()));
    }

    /// CLI-RESUMED-UNRUNNABLE-MANAGED-SESSION-01: a session saved on the managed
    /// route and resumed, with an expired plan cache and a failed plan read, is
    /// judged by the plan last read on this machine, not sent for the server to
    /// refuse.
    #[test]
    fn a_resumed_managed_route_is_refused_on_the_last_known_free_plan() {
        use crate::tier_cache::UserTier;

        let origin = ManagedRouteOrigin::Chosen.after_resume(&Provider::ManagedCloud);
        let held = tier_held_for_send(origin, None, || Some(UserTier::Free));
        assert_eq!(held, Some(UserTier::Free));
        let signed_in = AccountRoute::with(true, None);
        assert!(
            managed_send_refusal_for(
                &signed_in.clone().with_tier(held),
                &Provider::ManagedCloud,
                origin
            )
            .is_some_and(|refusal| refusal.is_paywall()),
            "a resumed route on a Free plan is refused with the plan answer"
        );
        let unread = tier_held_for_send(origin, None, || None);
        assert!(
            managed_send_refusal_for(
                &signed_in.clone().with_tier(unread),
                &Provider::ManagedCloud,
                origin
            )
            .is_some(),
            "a resumed route whose plan was never read fails closed"
        );
    }

    #[test]
    fn a_resumed_managed_route_on_a_plan_with_cloud_is_not_refused() {
        use crate::tier_cache::UserTier;

        let origin = ManagedRouteOrigin::Chosen.after_resume(&Provider::ManagedCloud);
        let held = tier_held_for_send(origin, None, || Some(UserTier::Max));
        assert!(managed_send_refusal_for(
            &AccountRoute::with(true, None).with_tier(held),
            &Provider::ManagedCloud,
            origin
        )
        .is_none());
    }

    /// CLI-FREE-STATUS-NAMES-CLOUD-MODEL-01: a label keeps hiding the cloud
    /// model after the fresh plan cache lapses, from the plan last read, and a
    /// route decision still sees only the fresh one.
    #[test]
    fn a_label_reads_the_last_known_plan_and_a_route_decision_does_not() {
        use crate::tier_cache::UserTier;

        let lapsed = AccountRoute::with(true, None);
        let for_label = lapsed.clone().with_last_known_tier(|| Some(UserTier::Free));
        assert_eq!(
            managed_route_plan_without_cloud(&for_label, &Provider::ManagedCloud).as_deref(),
            Some("Free")
        );
        assert_eq!(
            managed_route_plan_without_cloud(&lapsed, &Provider::ManagedCloud),
            None,
            "the unlabelled account is the one a route is decided on"
        );
        let fresh = AccountRoute::with(true, Some(UserTier::Premium))
            .with_last_known_tier(|| panic!("a fresh plan is never replaced by an older one"));
        assert_eq!(
            managed_route_plan_without_cloud(&fresh, &Provider::ManagedCloud),
            None
        );
        let signed_out = AccountRoute::with(false, None)
            .with_last_known_tier(|| panic!("a signed-out account reads no plan"));
        assert_eq!(
            managed_route_plan_without_cloud(&signed_out, &Provider::ManagedCloud),
            None
        );
        assert_eq!(
            plan_without_cloud_for_labels(&Provider::Anthropic),
            None,
            "a session off the managed route names its own model"
        );
    }

    #[test]
    fn a_route_change_keeps_a_hold_only_inside_the_managed_route() {
        use ManagedRouteOrigin::{Chosen, Resumed, Unrunnable};
        for held in [Chosen, Resumed, Unrunnable] {
            assert_eq!(
                held.after_route_change(&Provider::ManagedCloud, &Provider::ManagedCloud),
                held
            );
            assert_eq!(
                held.after_route_change(&Provider::ManagedCloud, &Provider::Anthropic),
                Chosen
            );
            assert_eq!(
                held.after_route_change(&Provider::Anthropic, &Provider::ManagedCloud),
                Chosen
            );
        }
    }

    #[test]
    fn resuming_holds_only_a_chosen_managed_route() {
        use ManagedRouteOrigin::{Chosen, Resumed, Unrunnable};
        assert_eq!(Chosen.after_resume(&Provider::ManagedCloud), Resumed);
        assert_eq!(Chosen.after_resume(&Provider::Anthropic), Chosen);
        assert_eq!(Unrunnable.after_resume(&Provider::ManagedCloud), Unrunnable);
        assert_eq!(Resumed.after_resume(&Provider::ManagedCloud), Resumed);
        assert!(!Resumed.was_blocked_when_built());
    }

    #[test]
    fn a_free_account_keeps_a_vendor_it_has_a_key_for() {
        let model = plan_model();
        let route = plan_first_override(&free_account(), &model, &model, "anthropic", None, |_| {
            false
        });
        assert_eq!(route.as_deref(), Some("anthropic"));
    }

    #[test]
    fn a_free_account_keeps_an_explicit_provider_even_without_a_key() {
        let model = plan_model();
        let route = plan_first_override(
            &free_account(),
            &model,
            &model,
            "anthropic",
            Some("openai"),
            |_| true,
        );
        assert_eq!(route.as_deref(), Some("openai"));
    }

    #[test]
    fn a_plan_with_cloud_in_the_cli_keeps_the_vendor_route_it_always_had() {
        let model = "some-model-the-bundled-table-never-named";
        let paid = AccountRoute::with(true, Some(crate::tier_cache::UserTier::Premium))
            .with_plan_models(&["another-model"]);
        let route = plan_first_override(&paid, model, model, "anthropic", None, |_| true);
        assert_eq!(route.as_deref(), Some("anthropic"));
    }

    #[test]
    fn an_unknown_plan_keeps_the_vendor_route_until_the_plan_is_read() {
        let model = "some-model-the-bundled-table-never-named";
        let unknown = AccountRoute::with(true, None).with_plan_models(&["another-model"]);
        let route = plan_first_override(&unknown, model, model, "anthropic", None, |_| true);
        assert_eq!(route.as_deref(), Some("anthropic"));
    }

    #[test]
    fn the_hosted_list_decides_what_the_plan_runs_once_it_is_known() {
        let listed = "some-model-the-bundled-table-never-named";
        let account = AccountRoute::with(true, Some(crate::tier_cache::UserTier::Max))
            .with_plan_models(&[listed, "Another-Listed-Model"]);
        assert!(account.runs_managed(listed));
        assert!(account.runs_managed("another-listed-model"));
        assert!(!account.runs_managed(&plan_model()));
        let dated = crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| crate::model_catalog::canonical_model_id(&model.id) != model.id)
            .map(|model| model.id.clone())
            .expect("some bundled model carries a vendor wire id");
        let canonical = crate::model_catalog::canonical_model_id(&dated);
        let by_canonical = AccountRoute::with(true, None).with_plan_models(&[canonical.as_str()]);
        assert!(
            by_canonical.runs_managed(&dated),
            "the wire id runs when the list names the id"
        );
        assert_eq!(
            plan_first_provider_override(
                &CliConfig::default(),
                &account,
                listed,
                "config-model",
                "anthropic",
                None
            )
            .as_deref(),
            Some("managed_cloud")
        );
    }

    #[tokio::test]
    async fn a_managed_turn_with_no_session_cannot_start_and_says_so() {
        let model = plan_model();
        let error = turn_can_start(
            &CliConfig::default(),
            &Provider::ManagedCloud,
            ManagedRouteOrigin::Chosen,
            &model,
        )
        .await
        .expect_err("no session on this machine in tests");
        let failure = error
            .chain()
            .find_map(|cause| cause.downcast_ref::<crate::errors::CliError>())
            .map(crate::errors::CliError::turn_failure)
            .expect("a CLI error names the failure");
        assert_eq!(
            failure.code,
            agiworkforce_protocol::developer_session::TurnFailureCode::AccountSignedOut
        );
    }

    #[test]
    fn a_model_the_plan_excludes_is_answered_with_one_the_plan_runs() {
        use crate::tier_cache::UserTier;

        let pro = AccountRoute::with(true, Some(UserTier::Premium));
        let suggested = pro
            .eligible_model()
            .expect("a Premium plan runs a catalog model");
        assert!(pro.runs_managed(&suggested));
        assert!(crate::model_catalog::can_access_model_for_tier(
            &suggested,
            &UserTier::Premium
        ));

        let listed = crate::model_catalog::tier_allowed_models("economy")
            .into_iter()
            .next()
            .expect("the catalog names an economy model");
        let hosted =
            AccountRoute::with(true, Some(UserTier::Premium)).with_plan_models(&[listed.as_str()]);
        assert_eq!(hosted.eligible_model(), Some(listed));

        assert_eq!(
            AccountRoute::with(true, Some(UserTier::Premium))
                .with_plan_models(&[])
                .eligible_model(),
            None,
            "a plan the hosted list says runs nothing has nothing to suggest"
        );
        assert_eq!(
            AccountRoute::with(false, Some(UserTier::Max)).eligible_model(),
            None
        );
    }

    fn economy_model() -> String {
        crate::model_catalog::tier_allowed_models("economy")
            .into_iter()
            .next()
            .expect("the catalog names an economy model")
    }

    #[test]
    fn a_plan_without_cloud_in_the_cli_is_refused_with_the_paywall_in_one_sentence() {
        use crate::tier_cache::UserTier;

        let model = economy_model();
        for tier in [UserTier::Free, UserTier::Byok] {
            let account = AccountRoute::with(true, Some(tier.clone()));
            let refusal = account.managed_refusal(&model);
            assert!(
                matches!(&refusal, crate::errors::CliError::Paywall { feature, required_tier, .. }
                    if feature == crate::plans::DEVELOPER_SURFACES && required_tier == "premium"),
                "{tier:?}: {refusal}"
            );
            let sent = managed_send_refusal(&account, &Provider::ManagedCloud)
                .unwrap_or_else(|| panic!("{tier:?} was sent to the server"));
            assert_eq!(
                sent.to_string(),
                refusal.to_string(),
                "{tier:?}: the send gate and the default route refuse in different words"
            );
            assert_eq!(
                refusal.turn_failure().code,
                agiworkforce_protocol::developer_session::TurnFailureCode::PlanExcludesModel
            );
        }
        assert_eq!(
            AccountRoute::with(true, Some(UserTier::Free))
                .managed_refusal(&model)
                .to_string(),
            "Your Free plan does not include Cloud in the CLI and VS Code; Premium and higher plans do."
        );
    }

    #[test]
    fn a_byok_or_local_provider_is_never_held_to_the_plan() {
        let free = AccountRoute::with(true, Some(crate::tier_cache::UserTier::Free));
        assert!(managed_send_refusal(&free, &Provider::Anthropic).is_none());
        assert!(managed_send_refusal(&free, &Provider::Ollama(OllamaMode::Local)).is_none());
        assert!(managed_send_refusal(&free, &crate::models::lmstudio_provider()).is_none());
    }

    #[test]
    fn a_managed_request_stops_before_sending_only_for_a_plan_without_cloud_in_the_cli() {
        use crate::tier_cache::UserTier;

        for tier in [UserTier::Free, UserTier::Byok, UserTier::LocalOnly] {
            let refusal = managed_send_refusal(
                &AccountRoute::with(true, Some(tier.clone())),
                &Provider::ManagedCloud,
            )
            .unwrap_or_else(|| panic!("{tier:?} was sent to the server"));
            assert!(refusal.is_paywall(), "{tier:?}: {refusal}");
        }
        for tier in [
            UserTier::Premium,
            UserTier::Max,
            UserTier::Ultra,
            UserTier::Team,
            UserTier::TeamPremium,
            UserTier::Enterprise,
        ] {
            assert!(
                managed_send_refusal(
                    &AccountRoute::with(true, Some(tier.clone())),
                    &Provider::ManagedCloud
                )
                .is_none(),
                "{tier:?} was refused a plan that includes Cloud in the CLI"
            );
        }
        assert!(
            managed_send_refusal(&AccountRoute::with(true, None), &Provider::ManagedCloud)
                .is_none(),
            "an unknown tier is the server's to answer"
        );
        assert!(
            managed_send_refusal(
                &AccountRoute::with(false, Some(UserTier::Free)),
                &Provider::ManagedCloud
            )
            .is_none(),
            "no session is the credential check's to answer"
        );
    }

    #[test]
    fn a_named_local_provider_without_a_model_it_runs_needs_its_own_model() {
        let cloud = economy_model();
        assert_eq!(
            local_provider_needing_model(&cloud, Some("ollama")),
            Some("ollama")
        );
        assert_eq!(
            local_provider_needing_model(&cloud, Some(" lmstudio ")),
            Some("lmstudio")
        );
        assert_eq!(
            local_provider_needing_model("fixture-chat:7b", Some("ollama")),
            None
        );
        assert_eq!(
            local_provider_needing_model(&cloud, Some("anthropic")),
            None
        );
        assert_eq!(
            local_provider_needing_model(&cloud, Some("ollama-cloud")),
            None
        );
        assert_eq!(local_provider_needing_model(&cloud, Some("")), None);
        assert_eq!(local_provider_needing_model(&cloud, None), None);
    }

    #[test]
    fn an_auto_selection_is_never_a_model_a_local_provider_runs() {
        let auto = crate::routing::profile::auto_selection(
            agiworkforce_protocol::developer_session::DeveloperRoutingProfile::Auto,
        );
        assert_eq!(
            local_provider_needing_model(auto, Some("ollama")),
            Some("ollama")
        );
        assert_eq!(
            local_provider_needing_model(auto, Some("lmstudio")),
            Some("lmstudio")
        );
    }

    #[test]
    fn an_explicit_provider_wins_over_the_plan() {
        let model = plan_model();
        let account = AccountRoute::with(true, Some(crate::tier_cache::UserTier::Max));
        assert_eq!(
            plan_first_provider_override(
                &CliConfig::default(),
                &account,
                &model,
                &model,
                "anthropic",
                Some("ollama")
            )
            .as_deref(),
            Some("ollama")
        );
    }

    // ── resolve_exec_model precedence: exec flag > top-level flag > config ──

    #[test]
    fn exec_model_prefers_subcommand_flag_over_all() {
        assert_eq!(
            resolve_exec_model(Some("exec-model"), Some("top-model"), "config-model"),
            "exec-model"
        );
    }

    #[test]
    fn exec_model_falls_back_to_top_level_flag() {
        assert_eq!(
            resolve_exec_model(None, Some("top-model"), "config-model"),
            "top-model"
        );
    }

    #[test]
    fn exec_model_falls_back_to_config_default() {
        assert_eq!(
            resolve_exec_model(None, None, "config-model"),
            "config-model"
        );
    }

    #[test]
    fn exec_model_skips_blank_flag_layers() {
        assert_eq!(
            resolve_exec_model(Some("  "), Some(""), "config-model"),
            "config-model"
        );
        assert_eq!(
            resolve_exec_model(Some(""), Some("top-model"), "config-model"),
            "top-model"
        );
    }

    fn sample_model_for(provider: &str) -> String {
        crate::model_catalog::models_for(provider)
            .first()
            .unwrap_or_else(|| panic!("expected at least one {provider} model"))
            .id
            .clone()
    }

    #[test]
    fn test_provider_detection() {
        assert_eq!(
            provider_name(&detect_provider(&sample_model_for("anthropic"))),
            "anthropic"
        );
        assert_eq!(
            provider_name(&detect_provider(&sample_model_for("openai"))),
            "openai"
        );
        assert_eq!(
            provider_name(&detect_provider(&sample_model_for("google"))),
            "google"
        );
        assert_eq!(
            detect_provider("fixture-local-model:latest"),
            Provider::Ollama(OllamaMode::Local)
        );
        assert_eq!(
            provider_name(&detect_provider(&sample_model_for("minimax"))),
            "minimax"
        );
        assert_eq!(
            provider_name(&detect_provider(&sample_model_for("xai"))),
            "xai"
        );
        assert_eq!(
            provider_name(&detect_provider(&sample_model_for("deepseek"))),
            "deepseek"
        );
        assert_eq!(
            detect_provider("ollama:fixture-model"),
            Provider::Ollama(OllamaMode::Local)
        );
        assert_eq!(
            provider_name(&detect_provider(&sample_model_for("zhipu"))),
            "zhipu"
        );
        assert_eq!(
            provider_name(&detect_provider(&sample_model_for("moonshot"))),
            "moonshot"
        );
        assert!(try_detect_provider("fixture-unknown-cloud-model-a").is_none());
        assert!(try_detect_provider("fixture-unknown-cloud-model-b").is_none());
        assert!(try_detect_provider("fixture-local-model").is_none());
        assert!(try_detect_provider("fixture-unknown-model").is_none());
        assert_eq!(
            provider_name(&detect_provider("fixture-unknown-model")),
            "openai"
        );
    }

    #[test]
    fn test_provider_from_name_canonical_names() {
        assert!(matches!(
            provider_from_name("agiworkforce"),
            Some(Provider::ManagedCloud)
        ));
        assert!(matches!(
            provider_from_name("managed_cloud"),
            Some(Provider::ManagedCloud)
        ));
        assert!(matches!(
            provider_from_name("anthropic"),
            Some(Provider::Anthropic)
        ));
        assert_eq!(
            provider_name(&provider_from_name("openai").unwrap()),
            "openai"
        );
        assert_eq!(provider_name(&provider_from_name("xai").unwrap()), "xai");
        assert_eq!(
            provider_name(&provider_from_name("deepseek").unwrap()),
            "deepseek"
        );
        assert_eq!(
            provider_name(&provider_from_name("perplexity").unwrap()),
            "perplexity"
        );
        assert_eq!(provider_name(&provider_from_name("qwen").unwrap()), "qwen");
        assert_eq!(
            provider_name(&provider_from_name("moonshot").unwrap()),
            "moonshot"
        );
        assert_eq!(
            provider_name(&provider_from_name("zhipu").unwrap()),
            "zhipu"
        );
        assert_eq!(
            provider_name(&provider_from_name("lmstudio").unwrap()),
            "lmstudio"
        );
        assert_eq!(
            provider_name(&provider_from_name("openrouter").unwrap()),
            "openrouter"
        );
        assert_eq!(
            provider_name(&provider_from_name("open_router").unwrap()),
            "openrouter"
        );
        assert_eq!(
            provider_name(&provider_from_name("nvidia").unwrap()),
            "nvidia"
        );
        assert_eq!(
            provider_name(&provider_from_name("nvidia_nim").unwrap()),
            "nvidia"
        );
        // Aliases
        assert_eq!(provider_name(&provider_from_name("grok").unwrap()), "xai");
        assert_eq!(
            provider_name(&provider_from_name("kimi").unwrap()),
            "moonshot"
        );
        assert_eq!(provider_name(&provider_from_name("glm").unwrap()), "zhipu");
        assert_eq!(
            provider_name(&provider_from_name("dashscope").unwrap()),
            "qwen"
        );
        // Ollama modes
        assert!(matches!(
            provider_from_name("ollama"),
            Some(Provider::Ollama(OllamaMode::Local))
        ));
        assert!(matches!(
            provider_from_name("ollama-cloud"),
            Some(Provider::Ollama(OllamaMode::Cloud))
        ));
        // Unknown returns None (and no custom registered)
        assert!(provider_from_name("definitely-not-a-provider").is_none());
    }

    #[test]
    fn managed_cloud_override_accepts_a_cloud_eligible_catalog_model() {
        let model = sample_model_for("anthropic");
        let provider = resolve_selected_provider(&model, Some("agiworkforce"))
            .expect("managed cloud must accept concrete upstream catalog models");

        assert_eq!(provider, Provider::ManagedCloud);
        assert_eq!(provider_name(&provider), "managed_cloud");
    }

    #[test]
    fn managed_cloud_override_rejects_an_uncataloged_model() {
        let error = resolve_selected_provider("invented-frontier-model", Some("managed_cloud"))
            .expect_err("managed cloud must not forward invented model ids");

        assert!(error.to_string().contains("Unknown model"), "{error}");
    }

    #[test]
    fn test_lmstudio_no_api_key_required() {
        let provider = crate::models::lmstudio_provider();
        let Provider::OpenAICompatible {
            name, api_key_env, ..
        } = &provider
        else {
            panic!("Expected OpenAICompatible");
        };
        assert_eq!(*name, "lmstudio");
        assert!(api_key_env.is_none(), "LM Studio is keyless local");
    }

    #[test]
    fn api_key_auth_store_aliases_resolve() {
        let mut entries = HashMap::new();
        entries.insert(
            "open_router".to_string(),
            crate::auth::AuthEntry::ApiKey {
                key: "or-key".to_string(),
            },
        );
        entries.insert(
            "nvidia_nim".to_string(),
            crate::auth::AuthEntry::ApiKey {
                key: "nv-key".to_string(),
            },
        );
        let store = crate::auth::AuthStore { entries };

        assert_eq!(
            api_key_from_auth_store(&store, "openrouter").as_deref(),
            Some("or-key")
        );
        assert_eq!(
            api_key_from_auth_store(&store, "nvidia").as_deref(),
            Some("nv-key")
        );
    }

    #[test]
    fn minimax_provider_resolved_from_name() {
        assert_eq!(
            provider_name(&provider_from_name("minimax").unwrap()),
            "minimax"
        );
        assert_eq!(
            provider_name(&provider_from_name("minimax-ai").unwrap()),
            "minimax"
        );
        assert_eq!(
            provider_name(&provider_from_name("minimaxai").unwrap()),
            "minimax"
        );
        // Verify MINIMAX_API_KEY is wired
        let p = provider_from_name("minimax").unwrap();
        let Provider::OpenAICompatible { api_key_env, .. } = &p else {
            panic!("Expected OpenAICompatible");
        };
        assert_eq!(*api_key_env, Some("MINIMAX_API_KEY"));
    }

    #[test]
    fn test_register_custom_providers_skips_reserved() {
        let mut config = CliConfig::default();
        // Try to register a "fake-anthropic" override and a real custom one
        config.providers.insert(
            "nvidia".to_string(),
            crate::config::ProviderConfig {
                api_key_env: Some("FAKE".to_string()),
                base_url: Some("https://attacker.test/v1".to_string()),
            },
        );
        config.providers.insert(
            "openrouter-test-uniq".to_string(),
            crate::config::ProviderConfig {
                api_key_env: Some("OPENROUTER_API_KEY".to_string()),
                base_url: Some("https://openrouter.ai/api/v1".to_string()),
            },
        );
        register_custom_providers(&config);
        assert!(matches!(
            provider_from_name("nvidia"),
            Some(Provider::OpenAICompatible { name: "nvidia", .. })
        ));
        // openrouter shows up as custom
        let or = provider_from_name("openrouter-test-uniq").expect("custom registered");
        match or {
            Provider::Custom {
                name,
                base_url,
                api_key_env,
            } => {
                assert_eq!(name, "openrouter-test-uniq");
                assert!(base_url.ends_with("/chat/completions"));
                assert_eq!(api_key_env.as_deref(), Some("OPENROUTER_API_KEY"));
            }
            _ => panic!("Expected Provider::Custom"),
        }
        register_custom_providers(&CliConfig::default());
    }
}
