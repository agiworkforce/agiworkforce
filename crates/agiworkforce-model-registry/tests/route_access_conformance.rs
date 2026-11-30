//! The Rust half of the route-access conformance contract.
//!
//! `packages/ai/routing/src/__tests__/route-access-conformance.test.ts` writes
//! `fixtures/route-access-conformance.json`: named workspace policies, the
//! answer `evaluateRouteAccess` gives every registry route under each, and the
//! Auto and explicit decisions the TypeScript resolver reaches when the policy
//! governs the request. This replays all of it through `evaluate_route_access`
//! and `resolve_auto_route`, so the two cannot disagree on what an
//! organisation's restriction admits.

use std::collections::BTreeMap;

use agiworkforce_model_registry::{
    AutoRouteDecision, AutoRoutingRequest, RouteAccessPolicy, RoutingTaskType, TrustMode,
    evaluate_route_access, resolve_auto_route,
};
use serde::Deserialize;

const FIXTURE: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../packages/ai/routing/src/__tests__/fixtures/route-access-conformance.json"
));

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Fixture {
    sole_pinned_model: String,
    policies: BTreeMap<String, RouteAccessPolicy>,
    evaluations: BTreeMap<String, String>,
    decisions: BTreeMap<String, String>,
}

fn fixture() -> Fixture {
    serde_json::from_str(FIXTURE).expect("route-access fixture should parse")
}

fn task_type(key: &str) -> RoutingTaskType {
    match key {
        "simple_chat" => RoutingTaskType::SimpleChat,
        "general" => RoutingTaskType::General,
        "coding" => RoutingTaskType::Coding,
        "reasoning" => RoutingTaskType::Reasoning,
        other => panic!("unrecognized task type in fixture: {other}"),
    }
}

fn trust_mode(key: &str) -> TrustMode {
    match key {
        "managed_cloud" => TrustMode::ManagedCloud,
        "byok" => TrustMode::Byok,
        other => panic!("unrecognized trust mode in fixture: {other}"),
    }
}

fn encode(decision: &AutoRouteDecision) -> String {
    use agiworkforce_model_registry::UnavailableCode as Code;
    match decision {
        AutoRouteDecision::Selected(selected) => format!(
            "selected;{};{};{}",
            selected.model_key,
            selected.route_id,
            selected
                .fallbacks
                .iter()
                .map(|fallback| fallback.route_id.as_str())
                .collect::<Vec<_>>()
                .join(",")
        ),
        AutoRouteDecision::Unavailable(unavailable) => {
            let code = match unavailable.code {
                Code::UnknownSelection => "unknown_selection",
                Code::UnknownTask => "unknown_task",
                Code::UnknownRuntimeProfile => "unknown_runtime_profile",
                Code::RuntimeProfileUnavailable => "runtime_profile_unavailable",
                Code::RuntimeProfileMismatch => "runtime_profile_mismatch",
                Code::ExplicitModelIneligible => "explicit_model_ineligible",
                Code::ModelNotAvailableInRegion => "model_not_available_in_region",
                Code::NoEligibleRoute => "no_eligible_route",
            };
            format!("unavailable;{code}")
        }
    }
}

#[test]
fn rust_evaluates_every_route_as_typescript_does() {
    let fixture = fixture();
    assert!(
        !fixture.evaluations.is_empty(),
        "route-access fixture has no evaluations"
    );
    let drifted = fixture
        .evaluations
        .iter()
        .filter_map(|(case, expected)| {
            let (policy_name, route_id) = case.split_once('|').expect("case is policy|route");
            let policy = &fixture.policies[policy_name];
            let actual = evaluate_route_access(policy, route_id)
                .expect("generated registry should load")
                .map(|decision| decision.code)
                .unwrap_or("unknown_route");
            (actual != expected).then(|| format!("{case}: typescript {expected}, rust {actual}"))
        })
        .collect::<Vec<_>>();
    assert!(
        drifted.is_empty(),
        "{} of {} route-access evaluations drifted:\n{}",
        drifted.len(),
        fixture.evaluations.len(),
        drifted.join("\n")
    );
}

#[test]
fn rust_resolves_governed_requests_as_typescript_does() {
    let fixture = fixture();
    assert!(
        !fixture.decisions.is_empty(),
        "route-access fixture has no decisions"
    );
    let drifted = fixture
        .decisions
        .iter()
        .filter_map(|(case, expected)| {
            let parts = case.split('|').collect::<Vec<_>>();
            let [policy_name, selection, task, trust] = parts.as_slice() else {
                panic!("unrecognized route-access case: {case}");
            };
            let request = AutoRoutingRequest {
                selection: Some(selection),
                task_type: task_type(task),
                subscription_tier: Some("max"),
                trust_mode: trust_mode(trust),
                route_policy: Some(&fixture.policies[*policy_name]),
                ..AutoRoutingRequest::default()
            };
            let actual =
                encode(&resolve_auto_route(&request).expect("generated registry should load"));
            (&actual != expected)
                .then(|| format!("{case}\n  typescript: {expected}\n  rust:       {actual}"))
        })
        .collect::<Vec<_>>();
    assert!(
        drifted.is_empty(),
        "{} of {} governed decisions drifted between the resolvers:\n{}",
        drifted.len(),
        fixture.decisions.len(),
        drifted.join("\n")
    );
}

#[test]
fn an_explicit_pick_the_policy_forbids_is_refused_not_substituted() {
    let fixture = fixture();
    let request = AutoRoutingRequest {
        selection: Some(&fixture.sole_pinned_model),
        task_type: RoutingTaskType::General,
        subscription_tier: Some("max"),
        trust_mode: TrustMode::ManagedCloud,
        route_policy: Some(&fixture.policies["block_pinned_operators"]),
        ..AutoRoutingRequest::default()
    };
    match resolve_auto_route(&request).expect("generated registry should load") {
        AutoRouteDecision::Unavailable(unavailable) => assert!(
            unavailable
                .reasons
                .iter()
                .any(|reason| reason.contains("operator_blocked")),
            "the refusal should name the operator block: {:?}",
            unavailable.reasons
        ),
        AutoRouteDecision::Selected(selected) => {
            panic!(
                "{} was served on {} despite the operator block",
                fixture.sole_pinned_model, selected.route_id
            )
        }
    }
}
