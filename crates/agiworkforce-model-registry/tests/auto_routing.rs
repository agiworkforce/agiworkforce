use agiworkforce_model_registry::{
    AutoRouteDecision, AutoRoutingRequest, BILLING_PLAN_UNRECOGNIZED_CODE, RegistryError,
    RouteReason, RoutingProfile, RoutingTaskType, TrustMode, UnavailableCode,
    is_auto_routing_selection, model_keys_for_provider, resolve_auto_route, routing_tier,
    runtime_profile,
};

fn generated_registry() -> serde_json::Value {
    serde_json::from_str(include_str!("../src/generated/model_registry.json"))
        .expect("generated model registry JSON should parse independently")
}

fn slot_model(slot: &str) -> String {
    generated_registry()["policies"]["auto"]["slots"][slot]["modelKey"]
        .as_str()
        .unwrap_or_else(|| panic!("generated Auto slot {slot} should name a model"))
        .to_owned()
}

fn managed_provider_model_id(model_key: &str) -> String {
    generated_registry()["routes"]
        .as_object()
        .expect("generated registry should expose routes")
        .values()
        .find(|route| {
            route["modelKey"].as_str() == Some(model_key)
                && route["trustModes"].as_array().is_some_and(|modes| {
                    modes
                        .iter()
                        .any(|mode| mode.as_str() == Some("managed_cloud"))
                })
        })
        .and_then(|route| route["providerModelId"].as_str())
        .unwrap_or_else(|| panic!("generated managed route should exist for {model_key}"))
        .to_owned()
}

#[test]
fn distinguishes_auto_profiles_from_concrete_model_ids() {
    assert!(is_auto_routing_selection("auto"));
    assert!(is_auto_routing_selection("AUTO-BALANCED"));
    assert!(!is_auto_routing_selection(&slot_model("flagship_coding")));
}

#[test]
fn exposes_the_generated_provider_model_index() {
    let openai_models = model_keys_for_provider("openai")
        .expect("generated registry should load")
        .expect("OpenAI should have a canonical provider index");

    assert!(
        openai_models
            .iter()
            .any(|model| model == &slot_model("general_balanced"))
    );
    assert_eq!(
        model_keys_for_provider("not-a-provider").expect("generated registry should load"),
        None
    );
}

fn request<'a>(
    selection: &'a str,
    task_type: RoutingTaskType,
    subscription_tier: &'a str,
    trust_mode: TrustMode,
) -> AutoRoutingRequest<'a> {
    AutoRoutingRequest {
        selection: Some(selection),
        task_type,
        subscription_tier: Some(subscription_tier),
        trust_mode,
        ..AutoRoutingRequest::default()
    }
}

#[test]
fn honors_economy_profile_when_tier_allows_premium() {
    let decision = resolve_auto_route(&request(
        "auto-economy",
        RoutingTaskType::Coding,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("coding_fast"));
    assert_eq!(selected.requested_profile, Some(RoutingProfile::Economy));
    assert_eq!(selected.effective_profile, Some(RoutingProfile::Economy));
    assert_eq!(selected.reason, RouteReason::PreferredSlot);
}

#[test]
fn single_auto_computes_economy_for_a_trivial_chat_on_a_max_tier() {
    let decision = resolve_auto_route(&request(
        "auto",
        RoutingTaskType::SimpleChat,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("workhorse_general"));
    assert_eq!(selected.requested_profile, Some(RoutingProfile::Economy));
    assert_eq!(selected.effective_profile, Some(RoutingProfile::Economy));
}

#[test]
fn single_auto_computes_premium_for_a_hard_coding_task_without_a_flagship_on_a_max_tier() {
    let decision = resolve_auto_route(&request(
        "auto",
        RoutingTaskType::Coding,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("coding_balanced"));
    assert_ne!(selected.model_key, slot_model("flagship_coding"));
    assert_eq!(selected.requested_profile, Some(RoutingProfile::Premium));
    assert_eq!(selected.effective_profile, Some(RoutingProfile::Premium));
}

#[test]
fn clamps_premium_to_free_tier_maximum() {
    let decision = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Coding,
        "free",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    let economy = resolve_auto_route(&request(
        "auto-economy",
        RoutingTaskType::Coding,
        "free",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");
    let AutoRouteDecision::Selected(economy) = economy else {
        panic!("expected economy route");
    };
    assert_eq!(selected.model_key, economy.model_key);
    assert_eq!(selected.effective_profile, Some(RoutingProfile::Economy));
}

/// An account still stored on the removed Basic plan routes exactly as Free,
/// while Premium reaches past Free's slots.
#[test]
fn routes_the_removed_basic_plan_as_free_and_team_premium_as_max() {
    let premium = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Coding,
        "premium",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");
    let basic = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Coding,
        "basic",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");
    let free = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Coding,
        "free",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");
    let max_plus = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Coding,
        "team_premium",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(basic) = basic else {
        panic!("expected the removed Basic plan to route as Free");
    };
    let AutoRouteDecision::Selected(free) = free else {
        panic!("expected Free to select its route");
    };
    let AutoRouteDecision::Selected(max_plus) = max_plus else {
        panic!("expected Team Premium to select its Max route");
    };
    let AutoRouteDecision::Selected(premium) = premium else {
        panic!("expected Premium to select its route");
    };
    assert_eq!(basic.model_key, free.model_key);
    assert_eq!(basic.route_id, free.route_id);
    assert_ne!(premium.model_key, free.model_key);
    assert_eq!(free.model_key, slot_model("free_workhorse"));
    assert_eq!(basic.effective_profile, Some(RoutingProfile::Economy));
    assert_eq!(free.effective_profile, Some(RoutingProfile::Economy));
    assert_eq!(max_plus.effective_profile, Some(RoutingProfile::Premium));
    assert_eq!(max_plus.model_key, slot_model("coding_balanced"));
    assert_ne!(max_plus.model_key, slot_model("flagship_coding"));
}

#[test]
fn a_plan_key_outside_the_catalog_is_refused_never_routed_as_free() {
    for raw in [
        "hobby",
        "pro_plus",
        "max_20x",
        "max+",
        "unknown_tier",
        " Professional ",
    ] {
        let error = resolve_auto_route(&request(
            "auto",
            RoutingTaskType::General,
            raw,
            TrustMode::ManagedCloud,
        ))
        .expect_err("a plan key the catalog does not name must be refused");
        let RegistryError::UnrecognizedPlan { raw: refused } = &error else {
            panic!("{raw:?} was refused for the wrong reason: {error}");
        };
        assert_eq!(refused, raw.trim());
        assert!(
            error
                .to_string()
                .starts_with(BILLING_PLAN_UNRECOGNIZED_CODE)
        );
    }
}

#[test]
fn an_absent_plan_routes_as_free_and_every_catalog_key_is_accepted() {
    assert_eq!(routing_tier(None).expect("absent is Free"), "free");
    assert_eq!(routing_tier(Some("  ")).expect("blank is absent"), "free");
    for (key, tier) in [
        ("free", "free"),
        ("local-only", "free"),
        ("byok", "byok"),
        ("basic", "free"),
        ("Basic", "free"),
        ("premium", "premium"),
        ("team", "premium"),
        ("max", "max"),
        ("ultra", "max"),
        ("team_premium", "max"),
        ("enterprise", "enterprise"),
        ("ULTRA", "max"),
    ] {
        assert_eq!(routing_tier(Some(key)).expect("catalog key"), tier, "{key}");
    }
}

#[test]
fn treats_max_15x_as_max_for_auto_routing() {
    let ultra = resolve_auto_route(&request(
        "auto",
        RoutingTaskType::Coding,
        "ultra",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");
    let max = resolve_auto_route(&request(
        "auto",
        RoutingTaskType::Coding,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(ultra) = ultra else {
        panic!("expected Ultra to select its Max-class route");
    };
    let AutoRouteDecision::Selected(max) = max else {
        panic!("expected Max to select its route");
    };
    assert_eq!(ultra.model_key, max.model_key);
    assert_eq!(ultra.effective_profile, Some(RoutingProfile::Premium));
}

/// The free tier is granted only its own slots, so a reasoning request it
/// sends falls back to the tier's own first allowed slot rather than to the
/// policy-wide fallback, which free is not granted. `reasoning_economy` carries
/// a model the free plan may not reach and is deliberately not on that list.
#[test]
fn routes_free_reasoning_to_a_free_slot() {
    let decision = resolve_auto_route(&request(
        "auto",
        RoutingTaskType::Reasoning,
        "free",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected a free reasoning route");
    };
    assert_eq!(selected.model_key, slot_model("free_workhorse"));
    assert_ne!(selected.model_key, slot_model("reasoning_economy"));
    assert_eq!(selected.effective_profile, Some(RoutingProfile::Economy));
}

#[test]
fn auto_premium_coding_never_reaches_a_flagship_slot() {
    let decision = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Coding,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("coding_balanced"));
    assert_eq!(
        selected.provider_model_id,
        managed_provider_model_id(&selected.model_key)
    );
    let flagships = [
        slot_model("flagship_coding"),
        slot_model("flagship_general"),
    ];
    assert!(
        selected
            .fallbacks
            .iter()
            .all(|route| !flagships.contains(&route.model_key))
    );
    let substitutes: Vec<_> = selected
        .fallbacks
        .iter()
        .filter(|route| route.model_key != selected.model_key)
        .collect();
    // A fallback never repeats a provider, so a preferred substitute is offered
    // only when an admitted managed route serves it through a provider neither
    // the selected route nor the model's own fallbacks already use.
    let used_providers: Vec<&str> = std::iter::once(selected.provider.as_str())
        .chain(
            selected
                .fallbacks
                .iter()
                .filter(|route| route.model_key == selected.model_key)
                .map(|route| route.provider.as_str()),
        )
        .collect();
    let reachable_substitutes: Vec<_> = [slot_model("escalation_coding")]
        .into_iter()
        .filter(|model_key| {
            let AutoRouteDecision::Selected(substitute) = resolve_auto_route(&request(
                model_key,
                RoutingTaskType::Coding,
                "max",
                TrustMode::ManagedCloud,
            ))
            .expect("generated registry should load") else {
                return false;
            };
            std::iter::once(&substitute)
                .map(|route| route.provider.as_str())
                .chain(
                    substitute
                        .fallbacks
                        .iter()
                        .filter(|route| route.model_key == *model_key)
                        .map(|route| route.provider.as_str()),
                )
                .any(|provider| !used_providers.contains(&provider))
        })
        .collect();
    let mut fallback_providers: Vec<&str> = selected
        .fallbacks
        .iter()
        .map(|route| route.provider.as_str())
        .collect();
    fallback_providers.sort_unstable();
    fallback_providers.dedup();
    assert_eq!(fallback_providers.len(), selected.fallbacks.len());
    assert_eq!(
        substitutes
            .iter()
            .take(reachable_substitutes.len())
            .map(|route| route.model_key.clone())
            .collect::<Vec<_>>(),
        reachable_substitutes
    );
}

#[test]
fn emits_only_cross_provider_fallbacks_in_registry_policy_order() {
    let decision = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Research,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("search_premium"));
    let mut providers = vec![selected.provider.clone()];
    providers.extend(
        selected
            .fallbacks
            .iter()
            .map(|route| route.provider.clone()),
    );
    let distinct = providers.iter().collect::<std::collections::HashSet<_>>();
    assert_eq!(distinct.len(), providers.len());
}

#[test]
fn applies_us_only_provider_overlay() {
    let mut routing_request = request(
        "auto-premium",
        RoutingTaskType::Reasoning,
        "max",
        TrustMode::ManagedCloud,
    );
    routing_request.us_only = true;

    let decision = resolve_auto_route(&routing_request).expect("generated registry should load");
    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("general_balanced"));
    assert_ne!(selected.model_key, slot_model("flagship_general"));
    assert!(
        !["deepseek", "qwen", "moonshot", "zhipu", "minimax"].contains(&selected.provider.as_str())
    );
}

#[test]
fn routes_image_generation_by_intrinsic_capability() {
    let decision = resolve_auto_route(&request(
        "auto-balanced",
        RoutingTaskType::ImageGeneration,
        "premium",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("image_generation"));
    assert_eq!(selected.harness_id, "google/media");
}

#[test]
fn preserves_an_explicit_eligible_model() {
    let explicit_model = slot_model("general_balanced");
    let decision = resolve_auto_route(&request(
        &explicit_model,
        RoutingTaskType::Coding,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, explicit_model);
    assert_eq!(selected.reason, RouteReason::Explicit);
    assert!(
        selected
            .fallbacks
            .iter()
            .all(|route| route.model_key == explicit_model)
    );
}

#[test]
fn fails_closed_in_local_trust_mode() {
    let decision = resolve_auto_route(&request(
        "auto-balanced",
        RoutingTaskType::General,
        "premium",
        TrustMode::Local,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Unavailable(unavailable) = decision else {
        panic!("expected unavailable route");
    };
    assert_eq!(unavailable.code, UnavailableCode::NoEligibleRoute);
}

#[test]
fn routes_research_when_a_native_search_harness_is_implemented() {
    let decision = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Research,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("search_premium"));
    assert_eq!(selected.harness_id, "google/generate-content");
}

#[test]
fn accepts_ga_models_when_the_runtime_supports_their_harness() {
    let explicit_model = slot_model("flagship_general");
    let decision = resolve_auto_route(&request(
        &explicit_model,
        RoutingTaskType::Reasoning,
        "max",
        TrustMode::ManagedCloud,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, explicit_model);
    assert_eq!(selected.reason, RouteReason::Explicit);
}

#[test]
fn runtime_adapter_admission_blocks_an_unexecutable_media_harness() {
    let mut routing_request = request(
        "auto-balanced",
        RoutingTaskType::ImageGeneration,
        "premium",
        TrustMode::ManagedCloud,
    );
    routing_request.allowed_harnesses = Some(&["openai/responses", "anthropic/messages"]);

    let decision = resolve_auto_route(&routing_request).expect("generated registry should load");
    let AutoRouteDecision::Unavailable(unavailable) = decision else {
        panic!("expected unavailable route");
    };
    assert_eq!(unavailable.code, UnavailableCode::NoEligibleRoute);
    assert!(
        unavailable
            .reasons
            .iter()
            .any(|reason| reason.contains("google/media"))
    );
}

#[test]
fn byok_is_not_clamped_by_managed_subscription_tiers() {
    let decision = resolve_auto_route(&request(
        "auto-premium",
        RoutingTaskType::Coding,
        "byok",
        TrustMode::Byok,
    ))
    .expect("generated registry should load");

    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("coding_balanced"));
    assert_ne!(selected.model_key, slot_model("flagship_coding"));
    assert_eq!(selected.effective_profile, Some(RoutingProfile::Premium));
}

#[test]
fn runtime_profiles_are_generated_once_for_cli_and_desktop_byok() {
    let cli = runtime_profile("cli/byok-chat")
        .expect("generated registry should load")
        .expect("CLI profile should exist");
    let desktop = runtime_profile("desktop/byok-chat")
        .expect("generated registry should load")
        .expect("Desktop profile should exist");

    assert_eq!(cli.allowed_harness_ids, desktop.allowed_harness_ids);
    assert_eq!(cli.trust_mode, TrustMode::Byok);
    assert_eq!(cli.status, "implemented");
}

#[test]
fn desktop_managed_cloud_profile_routes_after_dcl4_cutover() {
    let mut routing_request = request(
        "auto-balanced",
        RoutingTaskType::General,
        "premium",
        TrustMode::ManagedCloud,
    );
    routing_request.runtime_profile_id = Some("desktop/cloud-chat");

    let decision = resolve_auto_route(&routing_request).expect("generated registry should load");
    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("general_balanced"));
    assert!(!selected.harness_id.is_empty());
}

#[test]
fn web_runtime_profile_admits_its_server_side_search_implementation() {
    let mut routing_request = request(
        "auto-premium",
        RoutingTaskType::Research,
        "max",
        TrustMode::ManagedCloud,
    );
    routing_request.runtime_profile_id = Some("web/cloud-chat");

    let decision = resolve_auto_route(&routing_request).expect("generated registry should load");
    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("search_premium"));
    assert_eq!(selected.harness_id, "google/generate-content");
}

#[test]
fn mobile_runtime_profile_admits_its_server_side_search_implementation() {
    let mut routing_request = request(
        "auto-premium",
        RoutingTaskType::Research,
        "max",
        TrustMode::ManagedCloud,
    );
    routing_request.runtime_profile_id = Some("mobile/cloud-chat");

    let decision = resolve_auto_route(&routing_request).expect("generated registry should load");
    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("search_premium"));
    assert_eq!(selected.harness_id, "google/generate-content");
}

#[test]
fn preserves_cache_route_on_task_change_when_current_model_remains_preferred() {
    let current_model = slot_model("coding_fast");
    let mut routing_request = request(
        "auto-economy",
        RoutingTaskType::Coding,
        "max",
        TrustMode::ManagedCloud,
    );
    routing_request.current_model_key = Some(&current_model);
    routing_request.previous_task_type = Some(RoutingTaskType::SimpleChat);

    let decision = resolve_auto_route(&routing_request).expect("generated registry should load");
    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, current_model);
    assert_eq!(selected.reason, RouteReason::Continuity);
}

#[test]
fn reroutes_on_task_change_when_current_model_is_not_preferred() {
    let current_model = slot_model("general_balanced");
    let mut routing_request = request(
        "auto-premium",
        RoutingTaskType::Research,
        "max",
        TrustMode::ManagedCloud,
    );
    routing_request.current_model_key = Some(&current_model);
    routing_request.previous_task_type = Some(RoutingTaskType::General);

    let decision = resolve_auto_route(&routing_request).expect("generated registry should load");
    let AutoRouteDecision::Selected(selected) = decision else {
        panic!("expected selected route");
    };
    assert_eq!(selected.model_key, slot_model("search_premium"));
    assert_eq!(selected.reason, RouteReason::PreferredSlot);
}

/// Owner rule of 2026-12-22: a closed model comes from its creator, with a gateway only as backup.
/// Mirrors `creator-first-routes.test.ts` in `packages/ai/routing`.
#[test]
fn a_closed_model_is_served_by_its_creator() {
    let registry = generated_registry();
    let models = registry["models"].as_object().expect("models");
    let mut checked = 0;
    for (model_key, model) in models {
        if model["identity"]["openWeight"] != serde_json::Value::Bool(false) {
            continue;
        }
        let Ok(AutoRouteDecision::Selected(route)) = resolve_auto_route(&request(
            model_key,
            RoutingTaskType::SimpleChat,
            "max",
            TrustMode::ManagedCloud,
        )) else {
            continue;
        };
        assert_eq!(
            Some(route.provider.as_str()),
            model["identity"]["provider"].as_str(),
            "{model_key}"
        );
        checked += 1;
    }
    assert!(checked > 5, "only {checked} closed models were served");
}
