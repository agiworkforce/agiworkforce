//! Mirror of `packages/contracts/types/src/design-system/`.
//!
//! This file is a manual Rust mirror of the TypeScript design-system contracts.
//! The TypeScript side is the single source of truth, update both when the TS
//! contract changes.  Surfaces: provider-display.ts, effort.ts.

// ---------------------------------------------------------------------------
// ProviderId, mirrors ProviderId union in provider-display.ts
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ProviderId {
    Anthropic,
    OpenAI,
    Google,
    XAI,
    DeepSeek,
    Perplexity,
    Qwen,
    Moonshot,
    MiniMax,
    Zhipu,
    OpenRouter,
    Nvidia,
    OllamaCloud,
    Ollama,
    LMStudio,
    CustomOpenAICompatible,
    AGICloud,
}

impl ProviderId {
    /// All provider IDs in the canonical display order (matches PROVIDER_DISPLAY key order).
    pub const ALL: &'static [ProviderId] = &[
        ProviderId::Anthropic,
        ProviderId::OpenAI,
        ProviderId::Google,
        ProviderId::XAI,
        ProviderId::DeepSeek,
        ProviderId::Perplexity,
        ProviderId::Qwen,
        ProviderId::Moonshot,
        ProviderId::MiniMax,
        ProviderId::Zhipu,
        ProviderId::OpenRouter,
        ProviderId::Nvidia,
        ProviderId::OllamaCloud,
        ProviderId::Ollama,
        ProviderId::LMStudio,
        ProviderId::CustomOpenAICompatible,
        ProviderId::AGICloud,
    ];

    /// Parse from the lowercase string used in `models.rs` / `model_catalog.rs`.
    pub fn from_catalog_name(name: &str) -> Option<ProviderId> {
        match name.to_lowercase().as_str() {
            "anthropic" => Some(ProviderId::Anthropic),
            "openai" => Some(ProviderId::OpenAI),
            "google" => Some(ProviderId::Google),
            "xai" | "grok" => Some(ProviderId::XAI),
            "deepseek" => Some(ProviderId::DeepSeek),
            "perplexity" => Some(ProviderId::Perplexity),
            "qwen" | "dashscope" => Some(ProviderId::Qwen),
            "moonshot" | "kimi" => Some(ProviderId::Moonshot),
            "minimax" => Some(ProviderId::MiniMax),
            "zhipu" | "glm" => Some(ProviderId::Zhipu),
            "openrouter" | "open-router" | "open_router" => Some(ProviderId::OpenRouter),
            "nvidia" | "nvidia-nim" | "nvidia_nim" | "nim" => Some(ProviderId::Nvidia),
            "ollama" | "ollama-local" | "ollama_local" => Some(ProviderId::Ollama),
            "ollama-cloud" | "ollama_cloud" | "ollamacloud" => Some(ProviderId::OllamaCloud),
            "lmstudio" | "lm-studio" | "lm_studio" => Some(ProviderId::LMStudio),
            "custom" | "custom-openai-compatible" => Some(ProviderId::CustomOpenAICompatible),
            "agi-cloud" | "agicloud" | "agi_cloud" => Some(ProviderId::AGICloud),
            _ => None,
        }
    }

    /// Which access mode / trust boundary this provider belongs to.
    ///
    /// This is purely a *presentation* grouping for pickers and status, it
    /// never changes routing or mixes trust boundaries. Local = on-device or a
    /// user-controlled endpoint (data stays with the user); Cloud = the
    /// AGI-managed subscription; everything else is BYOK (the user supplies the
    /// provider key and pays the provider directly).
    pub fn access_mode(self) -> AccessMode {
        match self {
            ProviderId::Ollama | ProviderId::LMStudio | ProviderId::CustomOpenAICompatible => {
                AccessMode::Local
            }
            ProviderId::AGICloud => AccessMode::Cloud,
            _ => AccessMode::Byok,
        }
    }
}

// ---------------------------------------------------------------------------
// AccessMode, the three trust boundaries AGI exposes to users
// ---------------------------------------------------------------------------

/// The access mode a model is reached through. Surfaced as the top-level
/// grouping in the model picker so a new user immediately sees the AGI value
/// proposition: run local, bring your own key, or use a managed subscription.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum AccessMode {
    /// On-device (Ollama, LM Studio) or a user-controlled endpoint.
    Local,
    /// A cloud provider reached with the user's own API key.
    Byok,
    /// The AGI-managed cloud subscription.
    Cloud,
}

impl AccessMode {
    /// Display order: local first (the privacy-first default), then BYOK, then
    /// managed cloud.
    pub const ORDER: &'static [AccessMode] =
        &[AccessMode::Local, AccessMode::Byok, AccessMode::Cloud];

    /// Classify the runtime provider into an access mode. Presentation only,
    /// it never affects routing, and it follows the session's privacy
    /// classification so the label never claims more locality than the route
    /// has: local Ollama and a keyless endpoint on this machine are Local; the
    /// AGI-managed endpoint is Cloud; anything else is BYOK.
    pub fn for_provider(provider: &crate::models::Provider) -> AccessMode {
        use crate::agent::{provider_privacy_mode, PrivacyMode};
        use crate::models::Provider;
        if let Provider::OpenAICompatible { name, .. } = provider {
            if name.eq_ignore_ascii_case("agi-cloud") || name.eq_ignore_ascii_case("agicloud") {
                return AccessMode::Cloud;
            }
        }
        match provider_privacy_mode(provider) {
            PrivacyMode::Local => AccessMode::Local,
            PrivacyMode::Byok => AccessMode::Byok,
            PrivacyMode::Managed => AccessMode::Cloud,
        }
    }

    /// What a zero-dollar session total means for this access mode. Zero cost
    /// is only "free" when the model runs on the device: a BYOK session is
    /// billed by the provider and a managed session against the plan.
    pub fn zero_cost_note(self) -> &'static str {
        match self {
            AccessMode::Local => "no cost, local model",
            AccessMode::Byok => "billed by your provider",
            AccessMode::Cloud => "included in your plan",
        }
    }

    /// Short section label.
    pub fn label(self) -> &'static str {
        match self {
            AccessMode::Local => "Local",
            AccessMode::Byok => "Your key",
            AccessMode::Cloud => "Cloud subscription",
        }
    }

    /// The trust-boundary word shown to a person in the welcome banner and the
    /// status-bar chip: "Local" / "Your key" / "AGI Cloud", the same vocabulary
    /// the VS Code extension uses. `label`/`tagline` stay full-sentence forms
    /// for the model picker's section headers.
    pub fn trust_word(self) -> &'static str {
        match self {
            AccessMode::Local => "Local",
            AccessMode::Byok => "Your key",
            AccessMode::Cloud => "AGI Cloud",
        }
    }

    /// One-line value-prop tagline shown under the section header. Kept short so
    /// it fits beside the label inside a narrow (≈70-col) picker without
    /// truncating.
    pub fn tagline(self) -> &'static str {
        match self {
            AccessMode::Local => "on-device · private · free",
            AccessMode::Byok => "billed by your provider",
            AccessMode::Cloud => "managed by AGI subscription",
        }
    }
}

// ---------------------------------------------------------------------------
// ProviderDisplay, mirrors ProviderDisplay interface in provider-display.ts
// ---------------------------------------------------------------------------

pub struct ProviderDisplay {
    #[allow(dead_code)] // retained for completeness of the TS contract mirror
    pub id: ProviderId,
    /// Human-readable label shown in pickers (matches `label` in TS).
    pub label: &'static str,
    /// Brand-neutral hex for CLI dot indicators (matches `brandColor` in TS).
    #[allow(dead_code)] // available for future colour-mode rendering
    pub brand_color: &'static str,
    /// True for Ollama / LMStudio (matches `isLocal` in TS).
    pub is_local: bool,
    /// True when provider has an explicit thinking/effort axis (matches `supportsEffort` in TS).
    pub supports_effort: bool,
}

impl ProviderId {
    /// Classify a runtime provider. The `OpenAICompatible` and `Custom`
    /// variants carry the vendor in their `name`, which is the same spelling
    /// the catalog uses.
    pub fn for_provider(provider: &crate::models::Provider) -> Option<ProviderId> {
        use crate::models::{OllamaMode, Provider};
        match provider {
            Provider::ManagedCloud => Some(ProviderId::AGICloud),
            Provider::Anthropic => Some(ProviderId::Anthropic),
            Provider::Google => Some(ProviderId::Google),
            Provider::Ollama(OllamaMode::Local) => Some(ProviderId::Ollama),
            Provider::Ollama(OllamaMode::Cloud) => Some(ProviderId::OllamaCloud),
            Provider::OpenAICompatible { name, .. } => ProviderId::from_catalog_name(name),
            Provider::Custom { name, .. } => ProviderId::from_catalog_name(name),
        }
    }
}

/// The provider's human-readable name, the one the model picker and
/// `agi models list` print. Falls back to the endpoint's own name for a
/// user-defined provider the catalog does not know. An address set in place of
/// the provider's own is named: what answers there is not known to be the
/// provider.
pub fn provider_label(provider: &crate::models::Provider) -> String {
    let name = provider_own_label(provider);
    match crate::models::endpoint::launch_host(provider) {
        Some(host) => format!("{name} via {host}"),
        None => name,
    }
}

fn provider_own_label(provider: &crate::models::Provider) -> String {
    use crate::models::Provider;
    if let Some(id) = ProviderId::for_provider(provider) {
        return provider_display(id).label.to_string();
    }
    match provider {
        Provider::OpenAICompatible { name, .. } => (*name).to_string(),
        Provider::Custom { name, .. } => name.clone(),
        other => format!("{other:?}"),
    }
}

/// Returns the canonical display metadata for a provider.
///
/// Values mirror `PROVIDER_DISPLAY` in `packages/contracts/types/src/design-system/provider-display.ts`.
pub fn provider_display(id: ProviderId) -> ProviderDisplay {
    match id {
        ProviderId::Anthropic => ProviderDisplay {
            id,
            label: "Anthropic",
            brand_color: "#D4A27F",
            is_local: false,
            supports_effort: true,
        },
        ProviderId::OpenAI => ProviderDisplay {
            id,
            label: "OpenAI",
            brand_color: "#10A37F",
            is_local: false,
            supports_effort: true,
        },
        ProviderId::Google => ProviderDisplay {
            id,
            label: "Google",
            brand_color: "#4285F4",
            is_local: false,
            supports_effort: true,
        },
        ProviderId::XAI => ProviderDisplay {
            id,
            label: "xAI",
            brand_color: "#000000",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::DeepSeek => ProviderDisplay {
            id,
            label: "DeepSeek",
            brand_color: "#4D6BFE",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::Perplexity => ProviderDisplay {
            id,
            label: "Perplexity",
            brand_color: "#1FB8CD",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::Qwen => ProviderDisplay {
            id,
            label: "Qwen",
            brand_color: "#615CED",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::Moonshot => ProviderDisplay {
            id,
            label: "Moonshot",
            brand_color: "#16A34A",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::MiniMax => ProviderDisplay {
            id,
            label: "MiniMax",
            brand_color: "#E73562",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::Zhipu => ProviderDisplay {
            id,
            label: "Zhipu",
            brand_color: "#3B82F6",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::OpenRouter => ProviderDisplay {
            id,
            label: "OpenRouter",
            brand_color: "#6467F2",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::Nvidia => ProviderDisplay {
            id,
            label: "NVIDIA NIM",
            brand_color: "#76B900",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::OllamaCloud => ProviderDisplay {
            id,
            label: "Ollama Cloud",
            brand_color: "#000000",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::Ollama => ProviderDisplay {
            id,
            label: "Ollama",
            brand_color: "#000000",
            is_local: true,
            supports_effort: false,
        },
        ProviderId::LMStudio => ProviderDisplay {
            id,
            label: "LM Studio",
            brand_color: "#7C3AED",
            is_local: true,
            supports_effort: false,
        },
        ProviderId::CustomOpenAICompatible => ProviderDisplay {
            id,
            label: "Custom (OpenAI-compatible)",
            brand_color: "#71717A",
            is_local: false,
            supports_effort: false,
        },
        ProviderId::AGICloud => ProviderDisplay {
            id,
            label: "AGI Cloud",
            brand_color: "#F59E0B",
            is_local: false,
            supports_effort: true,
        },
    }
}

// ---------------------------------------------------------------------------
// CapabilityTier, mirrors CapabilityTier in provider-display.ts
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CapabilityTier {
    Fastest,
    Balanced,
    MostCapable,
}

pub fn capability_label(tier: CapabilityTier) -> &'static str {
    match tier {
        CapabilityTier::Fastest => "Fastest",
        CapabilityTier::Balanced => "Balanced",
        CapabilityTier::MostCapable => "Most capable",
    }
}

impl From<&str> for CapabilityTier {
    /// Convert a qualityTier string from models.json to a CapabilityTier.
    /// Values: "fast" → Fastest, "best" → MostCapable, anything else → Balanced.
    fn from(tier: &str) -> Self {
        match tier {
            "fast" | "economy" => CapabilityTier::Fastest,
            "best" => CapabilityTier::MostCapable,
            _ => CapabilityTier::Balanced,
        }
    }
}

/// Map a model ID to its capability tier for the picker sub-label.
///
/// Looks up the `qualityTier` field from the bundled models.json catalog via
/// `model_catalog::quality_tier_for_model()`.  Unknown model IDs (Ollama local
/// models, user-defined BYO endpoints) default to `Balanced`.
///
/// This replaces the former 30-arm hard-coded match, no model ID literals live here.
pub fn capability_for_model(model_id: &str) -> CapabilityTier {
    crate::model_catalog::quality_tier_for_model(model_id)
        .as_deref()
        .map(CapabilityTier::from)
        .unwrap_or(CapabilityTier::Balanced)
}

// ---------------------------------------------------------------------------
// Effort, mirrors Effort union in effort.ts
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Effort {
    None,
    Minimal,
    Low,
    #[default]
    Medium,
    High,
    Xhigh,
    Max,
}

impl Effort {
    pub const ALL: &'static [Effort] = &[
        Effort::None,
        Effort::Minimal,
        Effort::Low,
        Effort::Medium,
        Effort::High,
        Effort::Xhigh,
        Effort::Max,
    ];

    /// A level is shown by the value the model's API spells, as every chat surface does;
    /// mirrors `EFFORT_LABEL` in the shared design-system contract.
    pub fn label(self) -> &'static str {
        self.wire_value()
    }

    /// The shared ladder spelling: the wire value, the catalog level and the
    /// persisted `[default] reasoning_effort` value.
    pub fn wire_value(self) -> &'static str {
        match self {
            Effort::None => "none",
            Effort::Minimal => "minimal",
            Effort::Low => "low",
            Effort::Medium => "medium",
            Effort::High => "high",
            Effort::Xhigh => "xhigh",
            Effort::Max => "max",
        }
    }

    /// Parse the `[default] reasoning_effort` config value onboarding writes.
    pub fn from_config_value(value: &str) -> Option<Effort> {
        let value = value.trim();
        Self::ALL
            .iter()
            .copied()
            .find(|effort| effort.wire_value().eq_ignore_ascii_case(value))
    }

    /// Anthropic `thinking.budget_tokens` value (mirrors `ANTHROPIC_THINKING_BUDGET`);
    /// zero for the levels that take no thinking budget.
    pub fn anthropic_budget_tokens(self) -> u32 {
        match self {
            Effort::None | Effort::Minimal => 0,
            Effort::Low => 4_096,
            Effort::Medium => 16_384,
            Effort::High => 32_768,
            Effort::Xhigh => 49_152,
            Effort::Max => 65_536,
        }
    }

    /// Returns the Anthropic extended-thinking budget for this effort level,
    /// or `None` up to Medium, where standard inference is used.
    pub fn thinking_budget_for_anthropic(self) -> Option<u32> {
        match self {
            Effort::None | Effort::Minimal | Effort::Low | Effort::Medium => None,
            Effort::High | Effort::Xhigh | Effort::Max => Some(self.anthropic_budget_tokens()),
        }
    }

    /// OpenAI `reasoning.effort` for a model whose catalog row names no levels.
    /// Only low, medium and high are safe to send without a level list, so the
    /// levels outside them fall back to the nearest of the three.
    pub fn openai_effort_str(self) -> &'static str {
        match self {
            Effort::None | Effort::Minimal | Effort::Low => "low",
            Effort::Medium => "medium",
            Effort::High | Effort::Xhigh | Effort::Max => "high",
        }
    }

    /// Gemini `thinkingConfig.thinkingBudget` value (mirrors `GEMINI_THINKING_BUDGET`).
    pub fn gemini_thinking_budget(self) -> u32 {
        match self {
            Effort::None | Effort::Minimal => 1_024,
            Effort::Low => 4_096,
            Effort::Medium => 16_384,
            Effort::High => 32_768,
            Effort::Xhigh => 49_152,
            Effort::Max => 65_536,
        }
    }

    fn position(self) -> usize {
        Self::ALL
            .iter()
            .position(|effort| *effort == self)
            .unwrap_or_default()
    }

    /// Advance to the next effort level (wraps around).
    pub fn next(self) -> Effort {
        Self::ALL[(self.position() + 1) % Self::ALL.len()]
    }

    /// Retreat to the previous effort level (wraps around).
    pub fn prev(self) -> Effort {
        Self::ALL[(self.position() + Self::ALL.len() - 1) % Self::ALL.len()]
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_providers_have_display() {
        for &id in ProviderId::ALL {
            let d = provider_display(id);
            assert_eq!(d.id, id);
            assert!(!d.label.is_empty());
            assert!(d.brand_color.starts_with('#'));
        }
    }

    /// The welcome banner and status chip must read for a person: no bare
    /// "BYOK" acronym, matching the words the VS Code extension shows.
    #[test]
    fn access_mode_trust_words_have_no_jargon() {
        assert_eq!(AccessMode::Local.trust_word(), "Local");
        assert_eq!(AccessMode::Byok.trust_word(), "Your key");
        assert_eq!(AccessMode::Cloud.trust_word(), "AGI Cloud");
        for &mode in AccessMode::ORDER {
            assert!(!mode.trust_word().to_uppercase().contains("BYOK"));
        }
    }

    #[test]
    fn keyless_custom_provider_is_local_only_on_this_machine() {
        use crate::models::{OllamaMode, Provider};

        let custom = |base_url: &str, api_key_env: Option<&str>| Provider::Custom {
            name: "remote-lab".to_string(),
            base_url: base_url.to_string(),
            api_key_env: api_key_env.map(str::to_string),
        };
        assert_eq!(
            AccessMode::for_provider(&custom("http://localhost:8080/v1", None)),
            AccessMode::Local
        );
        assert_eq!(
            AccessMode::for_provider(&custom("https://inference.example/v1", None)),
            AccessMode::Byok
        );
        assert_eq!(
            AccessMode::for_provider(&custom("https://inference.example/v1", Some("LAB_KEY"))),
            AccessMode::Byok
        );
        assert_eq!(
            AccessMode::for_provider(&Provider::OpenAICompatible {
                name: "remote-lab",
                base_url: "https://inference.example/v1/chat/completions",
                api_key_env: None,
            }),
            AccessMode::Byok
        );
        assert_eq!(
            AccessMode::for_provider(&crate::models::lmstudio_provider()),
            AccessMode::Local
        );
        assert_eq!(
            AccessMode::for_provider(&Provider::Ollama(OllamaMode::Local)),
            AccessMode::Local
        );
        assert_eq!(
            AccessMode::for_provider(&Provider::Ollama(OllamaMode::Cloud)),
            AccessMode::Byok
        );
        assert_eq!(
            AccessMode::for_provider(&Provider::ManagedCloud),
            AccessMode::Cloud
        );
    }

    #[test]
    fn effort_supports_effort_providers() {
        // Providers with supportsEffort=true in the TS source
        assert!(provider_display(ProviderId::Anthropic).supports_effort);
        assert!(provider_display(ProviderId::OpenAI).supports_effort);
        assert!(provider_display(ProviderId::Google).supports_effort);
        assert!(provider_display(ProviderId::AGICloud).supports_effort);
        // Providers with supportsEffort=false
        assert!(!provider_display(ProviderId::XAI).supports_effort);
        assert!(!provider_display(ProviderId::Ollama).supports_effort);
        assert!(!provider_display(ProviderId::LMStudio).supports_effort);
    }

    #[test]
    fn effort_labels_match_ts() {
        // The shared ladder: every level by the value its API spells, lowest first.
        let contract =
            include_str!("../../../packages/contracts/types/src/design-system/effort.ts");
        let ladder = contract
            .split("EFFORT_VALUES: readonly Effort[] = Object.freeze([")
            .nth(1)
            .and_then(|rest| rest.split("]);").next())
            .expect("the shared contract declares EFFORT_VALUES");
        let shared: Vec<&str> = ladder
            .split('\'')
            .enumerate()
            .filter(|(index, _)| index % 2 == 1)
            .map(|(_, value)| value)
            .collect();
        let local: Vec<&str> = Effort::ALL.iter().map(|effort| effort.label()).collect();
        assert_eq!(
            local, shared,
            "the CLI labels each level as the shared ladder does"
        );
        for &effort in Effort::ALL {
            assert_eq!(effort.label(), effort.wire_value());
        }
    }

    #[test]
    fn effort_ladder_round_trips_and_cycles() {
        for &effort in Effort::ALL {
            assert_eq!(Effort::from_config_value(effort.wire_value()), Some(effort));
            assert_eq!(effort.next().prev(), effort);
        }
        assert_eq!(Effort::Max.next(), Effort::None);
        assert_eq!(Effort::None.prev(), Effort::Max);
        assert_eq!(Effort::from_config_value("XHIGH"), Some(Effort::Xhigh));
        assert_eq!(Effort::from_config_value("ultra"), None);
        assert_eq!(Effort::Xhigh.thinking_budget_for_anthropic(), Some(49_152));
        assert_eq!(Effort::Minimal.thinking_budget_for_anthropic(), None);
        assert_eq!(Effort::None.openai_effort_str(), "low");
        assert_eq!(Effort::Xhigh.openai_effort_str(), "high");
    }

    #[test]
    fn capability_tier_for_known_models() {
        for model in crate::model_catalog::catalog().all() {
            let expected = crate::model_catalog::quality_tier_for_model(&model.id)
                .as_deref()
                .map(CapabilityTier::from)
                .unwrap_or(CapabilityTier::Balanced);
            assert_eq!(capability_for_model(&model.id), expected, "{}", model.id);
        }
        // default fallback for models not in the shared catalog (e.g. local Ollama)
        assert_eq!(
            capability_for_model("some-unknown-model"),
            CapabilityTier::Balanced
        );
    }

    #[test]
    fn provider_from_catalog_name_roundtrip() {
        assert_eq!(
            ProviderId::from_catalog_name("anthropic"),
            Some(ProviderId::Anthropic)
        );
        assert_eq!(
            ProviderId::from_catalog_name("lmstudio"),
            Some(ProviderId::LMStudio)
        );
        assert_eq!(ProviderId::from_catalog_name("unknown-xyz"), None);
    }

    #[test]
    fn effort_cycle() {
        assert_eq!(Effort::Low.next(), Effort::Medium);
        assert_eq!(Effort::High.next(), Effort::Xhigh);
        assert_eq!(Effort::Max.next(), Effort::None);
        assert_eq!(Effort::Medium.prev(), Effort::Low);
        assert_eq!(Effort::Low.prev(), Effort::Minimal);
        assert_eq!(Effort::None.prev(), Effort::Max);
    }

    #[test]
    fn anthropic_budget_tokens_order() {
        assert!(Effort::Low.anthropic_budget_tokens() < Effort::Medium.anthropic_budget_tokens());
        assert!(Effort::Medium.anthropic_budget_tokens() < Effort::High.anthropic_budget_tokens());
        assert!(Effort::High.anthropic_budget_tokens() < Effort::Max.anthropic_budget_tokens());
    }
}
