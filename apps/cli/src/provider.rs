//! Model catalog view used for listing, lookup and provider detection.

use crate::model_catalog;

/// Static model catalog entry.
#[derive(Debug, Clone)]
pub struct ModelInfo {
    pub id: String,
    pub provider: String,
    pub context_window: usize,
    pub input_price_per_1m: f64,  // USD per 1M input tokens
    pub output_price_per_1m: f64, // USD per 1M output tokens
    pub supports_tools: bool,
    pub supports_vision: bool,
    pub supports_reasoning: bool, // extended thinking / reasoning
    pub supports_audio_input: bool,
    pub supports_audio_output: bool,
    pub supports_pdf: bool,
    pub max_output_tokens: usize,
    pub status: String,       // "active", "beta", "deprecated"
    pub release_date: String, // "2025-03" etc.
}

/// Built-in model catalog with capabilities and pricing.
pub fn model_catalog() -> Vec<ModelInfo> {
    model_catalog::catalog()
        .all()
        .iter()
        .map(ModelInfo::from)
        .collect()
}

impl From<&model_catalog::Model> for ModelInfo {
    fn from(model: &model_catalog::Model) -> Self {
        Self {
            id: model.id.clone(),
            provider: model.provider.clone(),
            context_window: model.context_window,
            input_price_per_1m: model.input_price_per_1m,
            output_price_per_1m: model.output_price_per_1m,
            supports_tools: model.supports_tools,
            supports_vision: model.supports_vision,
            supports_reasoning: model.supports_reasoning,
            supports_audio_input: model.supports_audio_input,
            supports_audio_output: model.supports_audio_output,
            supports_pdf: model.supports_pdf,
            max_output_tokens: model.max_output_tokens,
            status: model.status.clone(),
            release_date: model.release_date.clone(),
        }
    }
}

/// Look up a model by ID (case-insensitive, exact match preferred, then an
/// *unambiguous* prefix match).
///
/// The prefix fallback only resolves when exactly one catalog entry matches the
/// bidirectional prefix relation. A truncated query that matches
/// several entries returns `None` rather than silently binding to whichever
/// model happens to come first in catalog order, otherwise capability,
/// pricing, and deprecation lookups could bind to the wrong model.
pub fn find_model(model_id: &str) -> Option<ModelInfo> {
    let lower = model_id.to_lowercase();
    let catalog = model_catalog();

    // Prefer exact match first
    if let Some(exact) = catalog.iter().find(|m| m.id.to_lowercase() == lower) {
        return Some(exact.clone());
    }

    // Fall back to prefix match, but only when it is unambiguous.
    let mut matches = catalog.iter().filter(|m| {
        let id = m.id.to_lowercase();
        lower.starts_with(&id) || id.starts_with(&lower)
    });
    let first = matches.next()?;
    match matches.next() {
        // Exactly one prefix match → safe to resolve.
        None => Some(first.clone()),
        // Two or more candidates → ambiguous, refuse to guess.
        Some(_) => None,
    }
}

fn looks_like_local_ollama_model(model_id: &str) -> bool {
    let lower = model_id.to_lowercase();
    lower.starts_with("ollama:") || (lower.contains(':') && !lower.contains('/'))
}

/// Auto-detect the provider name from a model ID string.
///
/// Hosted model IDs must be known to the catalog. This deliberately avoids
/// prefix-only guesses like `claude-*` or `gpt-*`, which made typoed or
/// invented cloud model IDs look valid. Local Ollama-style names are accepted
/// and then verified by the local provider at request time.
pub fn provider_for_model(model_id: &str) -> Option<&'static str> {
    let lower = model_id.to_lowercase();

    if let Some(model) = model_catalog::find(model_id) {
        return Some(model.provider.as_str());
    }
    if let Some(model) = lower.strip_prefix("models/").and_then(model_catalog::find) {
        return Some(model.provider.as_str());
    }
    if let Some(provider) = crate::models::named::provider_named_in(model_id) {
        return Some(crate::models::endpoint::config_key(&provider));
    }
    if looks_like_local_ollama_model(&lower) {
        Some("ollama")
    } else {
        None
    }
}

/// Format a verbose detail string for a single model.
///
/// Example output:
/// ```text
/// catalog-selected-model  (provider)  [active]
///   Context window:  1M tokens
///   Max output:      128K tokens
///   Pricing:         $5.00 / $25.00 per 1M tokens (input/output)
///   Tool use:        yes
///   Vision:          yes
///   Reasoning:       yes
///   Audio in/out:    no / no
///   PDF:             yes
/// ```
pub fn format_model_detail(model: &ModelInfo) -> String {
    let ctx = format_context_size(model.context_window);
    let max_out = format_context_size(model.max_output_tokens);
    let price = if model.input_price_per_1m == 0.0 && model.output_price_per_1m == 0.0 {
        "free (local)".to_string()
    } else {
        let tier_note = if model_catalog::input_token_pricing_tiers(&model.id).is_empty() {
            "base"
        } else {
            "base; request tiers available"
        };
        format!(
            "{} (input/output, {tier_note})",
            crate::cost_ledger::format_credits_per_million_tokens(
                model.input_price_per_1m,
                model.output_price_per_1m,
            ),
        )
    };
    let yes_no = |b: bool| if b { "yes" } else { "no" };

    format!(
        "{}  ({})  [{}]\n  Context window:  {} tokens\n  Max output:      {} tokens\n  Pricing:         {}\n  Tool use:        {}\n  Vision:          {}\n  Reasoning:       {}\n  Audio in/out:    {} / {}\n  PDF:             {}",
        model.id,
        model.provider,
        model.status,
        ctx,
        max_out,
        price,
        yes_no(model.supports_tools),
        yes_no(model.supports_vision),
        yes_no(model.supports_reasoning),
        yes_no(model.supports_audio_input),
        yes_no(model.supports_audio_output),
        yes_no(model.supports_pdf),
    )
}

/// What is known about the model a person names, and `None` for no model.
pub fn model_detail(model_id: &str) -> Option<String> {
    find_model(model_id)
        .map(|model| format_model_detail(&model))
        .or_else(|| crate::models::named::describe(model_id))
}

/// Format the model catalog as a display string for --list-models / /models.
pub fn format_model_list() -> String {
    let mut out = String::new();
    let catalog = model_catalog();

    let mut current_provider = String::new();
    for model in &catalog {
        if model.provider != current_provider {
            if !out.is_empty() {
                out.push('\n');
            }
            out.push_str(&format!("{}:\n", model.provider.to_uppercase()));
            current_provider = model.provider.clone();
        }

        let status_icon = match model.status.as_str() {
            "beta" => "B",
            "deprecated" => "!",
            _ => " ", // "active"
        };
        let tools_icon = if model.supports_tools { "T" } else { " " };
        let vision_icon = if model.supports_vision { "V" } else { " " };
        let reasoning_icon = if model.supports_reasoning { "R" } else { " " };
        let pdf_icon = if model.supports_pdf { "P" } else { " " };
        let audio_icon = if model.supports_audio_input { "A" } else { " " };
        let ctx = format_context_size(model.context_window);
        let max_out = format_context_size(model.max_output_tokens);
        let price = if model.input_price_per_1m == 0.0 {
            "free".to_string()
        } else {
            let tier_note = if model_catalog::input_token_pricing_tiers(&model.id).is_empty() {
                "base"
            } else {
                "base+tiered"
            };
            format!(
                "{} {tier_note}",
                crate::cost_ledger::format_credits_per_million_tokens(
                    model.input_price_per_1m,
                    model.output_price_per_1m,
                ),
            )
        };

        out.push_str(&format!(
            "  {}{:<30} [{}{}{}{}{}] {:>6} ctx {:>5} out  {}\n",
            status_icon,
            model.id,
            tools_icon,
            vision_icon,
            reasoning_icon,
            pdf_icon,
            audio_icon,
            ctx,
            max_out,
            price
        ));
        if let Some(date) =
            model_catalog::model_detail(&model.id).and_then(|detail| detail.deprecation_date)
        {
            out.push_str(&format!("      deprecated, leaves the catalog {date}\n"));
        }
    }

    out.push_str(
        "\nFlags: T=tools, V=vision, R=reasoning, P=reads PDFs, A=audio input. !=deprecated, B=beta.\n\
         Prices per 1M tokens (input/output); `base+tiered` has request-input bands shown by `agi --cost MODEL`.\n",
    );
    out
}

/// Format static catalog models plus live managed-gateway and local discovery.
pub async fn format_model_list_with_discovery(config: &crate::config::CliConfig) -> String {
    let mut out = format_model_list();
    let (probes, gateway, named) = tokio::join!(
        crate::local_models::discover_all(config),
        crate::models::gateway_models::discover_gateway_models(),
        crate::models::named::list(config),
    );
    for listed in named {
        out.push_str(&format!(
            "\n{} (live, your key). {}\n",
            listed.label.to_uppercase(),
            crate::models::named::FACTS_UNKNOWN
        ));
        match listed.models {
            Ok(models) => {
                for model in models {
                    out.push_str(&format!("  {}\n", model.id));
                }
            }
            Err(error) => out.push_str(&format!(
                "  The list could not be read ({}). Type the name: --model <provider>/<model>\n",
                crate::terminal_text::sanitize_single_line(&error.to_string())
            )),
        }
    }
    let gateway = gateway.and_then(crate::models::gateway_models::current_discovery);
    match gateway {
        Ok(catalog) => {
            out.push('\n');
            out.push_str(&format!(
                "AGI MANAGED CLOUD (live · {}{}):\n",
                catalog.user_tier,
                if catalog.authenticated {
                    " · authenticated"
                } else {
                    " · public"
                }
            ));
            let plan = crate::models::gateway_models::catalog_user_tier(&catalog);
            let models = crate::models::gateway_models::picker_models(&catalog);
            if let Err(unrecognised) = &plan {
                out.push_str(&format!("  {unrecognised}\n"));
            } else if models.is_empty() {
                out.push_str("  No models available to this CLI account tier.\n");
            } else {
                for model in &models {
                    out.push_str(&format!(
                        "  {:<34} {:>6} ctx {:>5} out\n",
                        model.id,
                        format_context_size(model.context_window),
                        format_context_size(model.max_output_tokens),
                    ));
                }
            }
            if !catalog.temporarily_unavailable.is_empty() {
                out.push_str(
                    "  Temporarily unavailable, on your plan but not answering right now; try again later:\n",
                );
                for id in &catalog.temporarily_unavailable {
                    out.push_str(&format!("    {id}\n"));
                }
            }
            if let Ok(tier) = plan {
                let (locked, withheld): (Vec<String>, Vec<String>) =
                    crate::model_catalog::managed_catalog_models()
                        .into_iter()
                        .filter(|id| {
                            !catalog.models.iter().any(|remote| &remote.id == id)
                                && !models.iter().any(|model| &model.id == id)
                                && !catalog
                                    .temporarily_unavailable
                                    .iter()
                                    .any(|down| down == id)
                        })
                        .partition(|id| {
                            !crate::model_catalog::can_access_model_for_tier(id, &tier)
                        });
                if !locked.is_empty() {
                    out.push_str(&format!(
                        "  Locked on your {} plan (`agi plans` shows what each plan includes):\n",
                        catalog.user_tier
                    ));
                    for id in &locked {
                        match crate::model_catalog::managed_plan_needed(id) {
                            Some(plan) => out.push_str(&format!("    {id:<32} needs {plan}\n")),
                            None => out.push_str(&format!("    {id}\n")),
                        }
                    }
                }
                if !withheld.is_empty() {
                    out.push_str("  On your plan but not offered by this deployment right now:\n");
                    for id in &withheld {
                        out.push_str(&format!("    {id}\n"));
                    }
                }
            }
        }
        Err(error) => {
            out.push('\n');
            out.push_str(&format!(
                "AGI MANAGED CLOUD: discovery unavailable ({error})\n"
            ));
        }
    }

    let discovered = crate::local_models::discovered_models(&probes);
    if !discovered.is_empty() {
        out.push('\n');
        out.push_str("INSTALLED LOCAL MODELS:\n");
        for model in discovered {
            out.push_str(&format!(
                "  {:<12} {:<34} {}\n",
                model.provider, model.id, model.base_url
            ));
        }
    }
    out
}

fn format_context_size(tokens: usize) -> String {
    if tokens >= 1_000_000 {
        format!("{}M", tokens / 1_000_000)
    } else {
        format!("{}K", tokens / 1_000)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn openai_catalog_models() -> Vec<ModelInfo> {
        model_catalog()
            .into_iter()
            .filter(|model| model.provider == "openai")
            .collect()
    }

    fn first_openai_model() -> ModelInfo {
        openai_catalog_models()
            .into_iter()
            .next()
            .expect("embedded catalog must include an OpenAI text model")
    }

    fn catalog_models_for(provider: &str) -> Vec<ModelInfo> {
        model_catalog()
            .into_iter()
            .filter(|model| model.provider == provider)
            .collect()
    }

    // ── model_catalog ──────────────────────────────────────────

    #[test]
    fn test_model_catalog_not_empty() {
        assert!(!model_catalog().is_empty());
    }

    #[test]
    fn test_catalog_has_expected_provider_families() {
        let catalog = model_catalog();
        for provider in [
            "anthropic",
            "openai",
            "google",
            "xai",
            "minimax",
            "moonshot",
            "deepseek",
            "zhipu",
        ] {
            assert!(
                catalog.iter().any(|model| model.provider == provider),
                "CLI catalog must expose the registry's {provider} family"
            );
        }
    }

    #[test]
    fn test_all_models_have_positive_context() {
        for model in model_catalog() {
            assert!(
                model.context_window > 0,
                "Model {} has zero context window",
                model.id
            );
        }
    }

    #[test]
    fn test_no_duplicate_model_ids() {
        let catalog = model_catalog();
        let mut ids: Vec<String> = catalog.iter().map(|m| m.id.clone()).collect();
        let original_len = ids.len();
        ids.sort();
        ids.dedup();
        assert_eq!(
            ids.len(),
            original_len,
            "Catalog contains duplicate model IDs"
        );
    }

    // ── capability matrix fields ──────────────────────────────

    #[test]
    fn test_all_models_have_valid_status() {
        for model in model_catalog() {
            assert!(
                ["active", "beta", "deprecated"].contains(&model.status.as_str()),
                "Model {} has invalid status: {}",
                model.id,
                model.status
            );
        }
    }

    /// Presence is asserted against the SSOT rather than demanded outright: a
    /// model whose curated entry carries no published date keeps an empty
    /// string, and inventing one would be worse than reporting the gap. Every
    /// date the SSOT does publish must still normalize to `YYYY-MM`.
    #[test]
    fn test_all_models_have_release_date() {
        let mut dated = 0usize;
        for model in model_catalog() {
            let published = ssot_string_field(&model.id, "released").unwrap_or_default();
            assert_eq!(
                model.release_date.is_empty(),
                published.trim().is_empty(),
                "release_date for {} disagrees with models.json released {:?}",
                model.id,
                published
            );
            if model.release_date.is_empty() {
                continue;
            }
            let (year, month) = model
                .release_date
                .split_once('-')
                .unwrap_or_else(|| panic!("{} release_date must be YYYY-MM", model.id));
            assert!(
                year.len() == 4 && year.chars().all(|c| c.is_ascii_digit()),
                "Model {} release_date should be YYYY-MM, got: {}",
                model.id,
                model.release_date
            );
            assert!(
                month.len() == 2 && (1..=12).contains(&month.parse::<u8>().unwrap_or_default()),
                "Model {} release_date should be YYYY-MM, got: {}",
                model.id,
                model.release_date
            );
            dated += 1;
        }
        assert!(
            dated >= 10,
            "expected the catalog to carry at least 10 published release dates, got {dated}"
        );
    }

    #[test]
    fn test_all_models_have_positive_max_output() {
        for model in model_catalog() {
            assert!(
                model.max_output_tokens > 0,
                "Model {} has zero max_output_tokens",
                model.id
            );
        }
    }

    #[test]
    fn test_reasoning_models_flagged() {
        assert!(model_catalog().iter().any(|model| model.supports_reasoning));
    }

    #[test]
    fn test_google_catalog_includes_a_reasoning_model() {
        assert!(catalog_models_for("google")
            .iter()
            .any(|model| model.supports_reasoning));
    }

    fn ssot_models() -> &'static serde_json::Map<String, serde_json::Value> {
        static SSOT: std::sync::OnceLock<serde_json::Value> = std::sync::OnceLock::new();
        SSOT.get_or_init(|| {
            serde_json::from_str(crate::model_catalog::SHARED_MODELS_JSON)
                .expect("models.json must parse")
        })
        .get("models")
        .and_then(|models| models.as_object())
        .expect("models.json must have a models object")
    }

    fn ssot_entry(api_id: &str) -> Option<&'static serde_json::Value> {
        ssot_models().iter().find_map(|(canonical_id, entry)| {
            let entry_api_id = entry
                .get("apiModelId")
                .and_then(|value| value.as_str())
                .unwrap_or(canonical_id);
            (entry_api_id == api_id).then_some(entry)
        })
    }

    fn ssot_string_field(api_id: &str, field: &str) -> Option<String> {
        ssot_entry(api_id)
            .and_then(|entry| entry.get(field))
            .and_then(|value| value.as_str())
            .map(str::to_string)
    }

    /// Guard against test-vs-SSOT drift: derive reasoning expectations from
    /// `packages/contracts/types/src/models.json` (the SSOT the catalog is compiled
    /// from) instead of hardcoding per-model booleans. A capability flip in
    /// the SSOT (e.g. Haiku 4.5 thinking=true in the effort-catalog wave)
    /// must never leave this suite asserting stale values.
    ///
    /// The lookup is exact, never `find_model`: its unambiguous-prefix fallback
    /// binds an SSOT id the CLI catalog excludes to a sibling that shares its
    /// prefix, and then compares that sibling's capabilities to the wrong entry.
    #[test]
    fn test_reasoning_flags_match_ssot_thinking_capability() {
        let catalog = model_catalog();
        let mut checked = 0usize;
        for (canonical_id, entry) in ssot_models() {
            let api_id = entry
                .get("apiModelId")
                .and_then(|v| v.as_str())
                .unwrap_or(canonical_id);
            let thinking = entry
                .get("capabilities")
                .and_then(|c| c.get("thinking"))
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            // Only models that made it into the CLI catalog (supported
            // provider, CLI-compatible modelType, not deprecated) are checked.
            if let Some(model) = catalog.iter().find(|model| model.id == api_id) {
                assert_eq!(
                    model.supports_reasoning, thinking,
                    "supports_reasoning for '{}' diverged from models.json capabilities.thinking",
                    api_id
                );
                checked += 1;
            }
        }
        assert!(
            checked >= 10,
            "expected to cross-check at least 10 catalog models against the SSOT, got {}",
            checked
        );
    }

    #[test]
    fn test_capabilities_match_shared_catalog() {
        for model in model_catalog() {
            let shared = crate::model_catalog::find(&model.id)
                .expect("provider view model must resolve in shared catalog");
            assert_eq!(model.supports_tools, shared.supports_tools, "{}", model.id);
            assert_eq!(
                model.supports_vision, shared.supports_vision,
                "{}",
                model.id
            );
            assert_eq!(
                model.supports_reasoning, shared.supports_reasoning,
                "{}",
                model.id
            );
            assert_eq!(
                model.supports_audio_input, shared.supports_audio_input,
                "{}",
                model.id
            );
            assert_eq!(
                model.supports_audio_output, shared.supports_audio_output,
                "{}",
                model.id
            );
            assert_eq!(model.supports_pdf, shared.supports_pdf, "{}", model.id);
        }
    }

    // ── find_model ─────────────────────────────────────────────

    #[test]
    fn test_find_model_exact() {
        let id = first_openai_model().id;
        let model = find_model(&id);
        assert!(model.is_some());
        assert_eq!(model.unwrap().provider, "openai");
    }

    #[test]
    fn test_find_model_case_insensitive() {
        let id = first_openai_model().id.to_ascii_uppercase();
        let model = find_model(&id);
        assert!(model.is_some());
    }

    #[test]
    fn test_find_model_not_found() {
        assert!(find_model("nonexistent-model-xyz").is_none());
    }

    #[test]
    fn test_find_model_resolves_every_catalog_entry() {
        for model in model_catalog() {
            assert!(find_model(&model.id).is_some(), "{}", model.id);
        }
    }

    // ── provider_for_model ─────────────────────────────────────

    fn first_model_id_for(provider: &str) -> String {
        catalog_models_for(provider)
            .first()
            .unwrap_or_else(|| panic!("expected at least one {provider} model"))
            .id
            .clone()
    }

    #[test]
    fn test_provider_for_model_catalog_anthropic() {
        let model = first_model_id_for("anthropic");
        assert_eq!(provider_for_model(&model), Some("anthropic"));
        assert_eq!(provider_for_model("fixture-unknown-anthropic-model"), None);
    }

    #[test]
    fn test_provider_for_model_catalog_openai() {
        let model = first_model_id_for("openai");
        assert_eq!(provider_for_model(&model), Some("openai"));
        assert_eq!(provider_for_model("fixture-unknown-cloud-model"), None);
    }

    #[test]
    fn test_provider_for_model_catalog_google() {
        let model = first_model_id_for("google");
        assert_eq!(provider_for_model(&model), Some("google"));
        assert_eq!(provider_for_model("fixture-unknown-google-model"), None);
    }

    #[test]
    fn test_provider_for_model_catalog_minimax() {
        let model = first_model_id_for("minimax");
        assert_eq!(provider_for_model(&model), Some("minimax"));
        assert_eq!(provider_for_model("fixture-unknown-minimax-model"), None);
    }

    #[test]
    fn test_provider_for_model_catalog_xai() {
        let model = first_model_id_for("xai");
        assert_eq!(provider_for_model(&model), Some("xai"));
        assert_eq!(provider_for_model("fixture-unknown-xai-model"), None);
    }

    #[test]
    fn test_provider_for_model_catalog_deepseek() {
        let model = first_model_id_for("deepseek");
        assert_eq!(provider_for_model(&model), Some("deepseek"));
        assert_eq!(provider_for_model("fixture-unknown-deepseek-model"), None);
    }

    #[test]
    fn test_provider_for_model_local_ollama_names() {
        assert_eq!(provider_for_model("ollama:fixture-model"), Some("ollama"));
        assert_eq!(
            provider_for_model("fixture-local-model:latest"),
            Some("ollama")
        );
        assert_eq!(provider_for_model("fixture-local-model"), None);
    }

    #[test]
    fn test_provider_for_model_case_insensitive() {
        let model = first_model_id_for("anthropic").to_uppercase();
        assert_eq!(provider_for_model(&model), Some("anthropic"));
    }

    #[test]
    fn test_provider_for_model_unknown() {
        assert_eq!(provider_for_model("totally-unknown-model"), None);
    }

    // ── format_model_detail ────────────────────────────────────

    #[test]
    fn test_format_model_detail_paid_model() {
        let model = model_catalog()
            .into_iter()
            .find(|model| model.input_price_per_1m > 0.0 && model.output_price_per_1m > 0.0)
            .expect("catalog must contain a paid model");
        let detail = format_model_detail(&model);
        assert!(detail.contains(&model.id));
        assert!(detail.contains(&format!("({})", model.provider)));
        assert!(detail.contains(&format!("[{}]", model.status)));
        assert!(
            detail.contains(&crate::cost_ledger::format_credits_per_million_tokens(
                model.input_price_per_1m,
                model.output_price_per_1m
            ))
        );
    }

    #[test]
    fn test_format_model_detail_free_model() {
        let model = ModelInfo {
            id: "fixture-local-model".to_string(),
            provider: "ollama".to_string(),
            context_window: 128_000,
            input_price_per_1m: 0.0,
            output_price_per_1m: 0.0,
            supports_tools: false,
            supports_vision: false,
            supports_reasoning: false,
            supports_audio_input: false,
            supports_audio_output: false,
            supports_pdf: false,
            max_output_tokens: 4_096,
            status: "active".to_string(),
            release_date: "local".to_string(),
        };
        let detail = format_model_detail(&model);
        assert!(detail.contains("fixture-local-model"));
        assert!(detail.contains("(ollama)"));
        assert!(detail.contains("[active]"));
        assert!(detail.contains("128K tokens"));
        assert!(detail.contains("free (local)"));
        assert!(detail.contains("Tool use:        no"));
        assert!(detail.contains("Vision:          no"));
        assert!(detail.contains("Reasoning:       no"));
    }

    #[test]
    fn test_format_model_detail_deepseek_capable_tier() {
        let model = catalog_models_for("deepseek")
            .into_iter()
            .filter(|model| {
                model.supports_tools && model.supports_vision && model.supports_reasoning
            })
            .max_by(|left, right| left.input_price_per_1m.total_cmp(&right.input_price_per_1m))
            .expect("catalog must contain a fully capable DeepSeek tier");
        let detail = format_model_detail(&model);
        assert!(detail.contains("Tool use:        yes"));
        assert!(detail.contains("Vision:          yes"));
        assert!(detail.contains("Reasoning:       yes"));
        assert!(!detail.contains("free (local)"));
        assert!(
            detail.contains(&crate::cost_ledger::format_credits_per_million_tokens(
                model.input_price_per_1m,
                model.output_price_per_1m
            ))
        );
        assert!(model.input_price_per_1m > 0.0 && model.output_price_per_1m > 0.0);
    }

    // ── format_model_list ──────────────────────────────────────

    #[test]
    fn test_format_model_list_contains_providers() {
        let list = format_model_list();
        assert!(list.contains("ANTHROPIC:"));
        assert!(list.contains("OPENAI:"));
        assert!(list.contains("GOOGLE:"));
        assert!(!list.contains("OLLAMA:"));
    }

    #[test]
    fn test_format_model_list_contains_new_models() {
        let list = format_model_list();
        assert!(model_catalog().iter().all(|model| list.contains(&model.id)));
    }

    #[test]
    fn test_format_model_list_free_label() {
        let list = format_model_list();
        assert!(
            !list.contains("OLLAMA:"),
            "Ollama is discovered live; the static cloud catalog should not hardcode local models"
        );
    }

    #[test]
    fn test_format_model_list_shows_flags_legend() {
        let list = format_model_list();
        assert!(list.contains("T=tools"));
        assert!(list.contains("V=vision"));
        assert!(list.contains("R=reasoning"));
        assert!(list.contains("!=deprecated"));
        assert!(list.contains("B=beta"));
    }

    #[test]
    fn test_format_model_list_shows_output_tokens() {
        let list = format_model_list();
        // Should contain "out" column for max output tokens
        assert!(list.contains("out"));
    }

    #[test]
    fn tiered_catalog_prices_are_labeled_as_base_projections() {
        let tiered = model_catalog()
            .into_iter()
            .find(|model| !model_catalog::input_token_pricing_tiers(&model.id).is_empty())
            .expect("embedded catalog must include a request-tiered model");

        let detail = format_model_detail(&tiered);
        let list = format_model_list();

        assert!(detail.contains("base; request tiers available"));
        assert!(list
            .lines()
            .any(|line| { line.contains(&tiered.id) && line.contains("base+tiered") }));
    }

    // ── format_context_size ────────────────────────────────────

    #[test]
    fn test_format_context_size() {
        assert_eq!(format_context_size(128_000), "128K");
        assert_eq!(format_context_size(1_000_000), "1M");
        assert_eq!(format_context_size(2_000_000), "2M");
    }

    /// The built-in catalog is authored as JSON Schema and several tools carry
    /// `additionalProperties`. Gemini rejects the whole request on the first
    /// unknown keyword, so every declaration it builds must already be clean.
    #[test]
    fn built_in_tool_catalog_reaches_gemini_without_rejected_keywords() {
        let tools = crate::platform::runtime::tool_catalog::all_builtin_tool_definitions();
        assert!(
            tools.iter().any(|tool| {
                serde_json::to_string(&tool.input_schema)
                    .expect("serialize schema")
                    .contains("additionalProperties")
            }),
            "catalog must still exercise the keyword the sanitizer exists for"
        );

        let declarations = serde_json::to_string(
            &agiworkforce_llm::serialize::gemini_function_declarations_json(&tools),
        )
        .expect("serialize declarations");

        for keyword in [
            "additionalProperties",
            "patternProperties",
            "$schema",
            "$ref",
            "$defs",
            "definitions",
            "exclusiveMinimum",
            "exclusiveMaximum",
        ] {
            assert!(
                !declarations.contains(&format!("\"{keyword}\"")),
                "Gemini rejects `{keyword}`, but a built-in tool still sends it"
            );
        }
    }
}
