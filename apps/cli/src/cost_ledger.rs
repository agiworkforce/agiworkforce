//! Per-turn cost ledger sourced from the shared model catalog.

use std::collections::HashMap;

use crate::model_catalog;

pub const MICROUSD_PER_CREDIT: f64 = 5_000.0;
const MICROUSD_PER_USD: f64 = 1_000_000.0;

pub fn credits_for_usd(usd: f64) -> f64 {
    if usd.is_finite() && usd > 0.0 {
        usd * MICROUSD_PER_USD / MICROUSD_PER_CREDIT
    } else {
        0.0
    }
}

pub fn credit_amount(credits: f64) -> String {
    let value = if credits.is_finite() {
        credits.max(0.0)
    } else {
        0.0
    };
    let fixed = format!("{value:.2}");
    let (whole, fraction) = fixed.split_once('.').unwrap_or((fixed.as_str(), ""));
    let mut grouped = String::with_capacity(whole.len() + whole.len() / 3);
    for (index, digit) in whole.chars().enumerate() {
        if index > 0 && (whole.len() - index).is_multiple_of(3) {
            grouped.push(',');
        }
        grouped.push(digit);
    }
    let fraction = fraction.trim_end_matches('0');
    if fraction.is_empty() {
        grouped
    } else {
        format!("{grouped}.{fraction}")
    }
}

pub fn format_credits(credits: f64) -> String {
    let amount = credit_amount(credits);
    if amount == "1" {
        "1 credit".to_string()
    } else {
        format!("{amount} credits")
    }
}

pub fn format_usd_as_credits(usd: f64) -> String {
    format_credits(credits_for_usd(usd))
}

/// A spend as the person pays it: credits in Cloud, money on their own key.
pub fn format_spend(usd: f64, access: crate::design_system::AccessMode) -> String {
    if access == crate::design_system::AccessMode::Cloud {
        return format_usd_as_credits(usd);
    }
    if usd > 0.0 && usd < 0.01 {
        format!("${}", format!("{usd:.6}").trim_end_matches('0'))
    } else {
        format!("${usd:.2}")
    }
}

pub fn format_credits_per_million_tokens(input_usd: f64, output_usd: f64) -> String {
    format!(
        "{} / {} credits per 1M tokens",
        credit_amount(credits_for_usd(input_usd)),
        credit_amount(credits_for_usd(output_usd))
    )
}

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct PricingRates {
    /// $ per 1M input tokens
    pub input_per_mtok: f64,
    /// $ per 1M output tokens
    pub output_per_mtok: f64,
    /// $ per 1M cache read tokens
    pub cache_read_per_mtok: f64,
    /// $ per 1M cache write/create tokens
    pub cache_write_per_mtok: f64,
}

/// Pricing table sourced from the shared model catalog.
///
/// Unknown or user-defined models without explicit pricing are recorded as
/// zero-cost rather than estimated from provider/model-name strings. This avoids
/// stale or fictional billing numbers when providers rename models.
pub fn rates_for(model: &str) -> PricingRates {
    rates_for_input(model, 0)
}

/// Pricing for one request after applying any catalog long-context threshold.
pub fn rates_for_input(model: &str, input_tokens: u32) -> PricingRates {
    let Some(pricing) = model_catalog::token_pricing(model, input_tokens) else {
        return PricingRates::default();
    };

    PricingRates {
        input_per_mtok: pricing.input_price_per_1m,
        output_per_mtok: pricing.output_price_per_1m,
        cache_read_per_mtok: pricing.cache_read_price_per_1m,
        cache_write_per_mtok: pricing.cache_write_price_per_1m,
    }
}

fn cache_tokens_are_disjoint(model: &str) -> bool {
    model_catalog::provider_for(model) == Some("anthropic")
}

/// Every token of the prompt `model` read, whether or not it came from a cache.
pub(crate) fn prompt_tokens(
    model: &str,
    input_tokens: u32,
    cache_read_tokens: u32,
    cache_write_tokens: u32,
) -> usize {
    request_input_tokens(
        input_tokens,
        cache_read_tokens.saturating_add(cache_write_tokens),
        cache_tokens_are_disjoint(model),
    ) as usize
}

pub fn dollars_for(
    model: &str,
    input_tokens: u32,
    output_tokens: u32,
    cache_read_tokens: u32,
    cache_write_tokens: u32,
) -> f64 {
    // Anthropic reports cache counters disjoint from input_tokens. OpenAI and
    // other compatible providers report them as subsets of prompt/input, so
    // subtract both buckets before rebilling them at their catalog rates.
    let cache_tokens_are_disjoint = cache_tokens_are_disjoint(model);
    dollars_for_with_rates(
        input_tokens,
        output_tokens,
        cache_read_tokens,
        cache_write_tokens,
        cache_tokens_are_disjoint,
        |tier_input_tokens| rates_for_input(model, tier_input_tokens),
    )
}

fn dollars_for_with_rates(
    input_tokens: u32,
    output_tokens: u32,
    cache_read_tokens: u32,
    cache_write_tokens: u32,
    cache_tokens_are_disjoint: bool,
    rates_for_request: impl FnOnce(u32) -> PricingRates,
) -> f64 {
    let cache_tokens = cache_read_tokens.saturating_add(cache_write_tokens);
    let tier_input_tokens =
        request_input_tokens(input_tokens, cache_tokens, cache_tokens_are_disjoint);
    let r = rates_for_request(tier_input_tokens);
    let mtok = |n: u32| (n as f64) / 1_000_000.0;
    let billable_input = if cache_tokens_are_disjoint {
        input_tokens
    } else {
        input_tokens.saturating_sub(cache_tokens)
    };
    mtok(billable_input) * r.input_per_mtok
        + mtok(output_tokens) * r.output_per_mtok
        + mtok(cache_read_tokens) * r.cache_read_per_mtok
        + mtok(cache_write_tokens) * r.cache_write_per_mtok
}

fn request_input_tokens(input_tokens: u32, cache_tokens: u32, cache_disjoint: bool) -> u32 {
    if cache_disjoint {
        input_tokens.saturating_add(cache_tokens)
    } else {
        input_tokens
    }
}

/// One provider request inside an agent turn. Tool loops may make several
/// completions, and long-context thresholds apply to each request separately.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CompletionUsage {
    pub model: String,
    pub input_tokens: u32,
    pub output_tokens: u32,
    pub cache_read_tokens: u32,
    pub cache_write_tokens: u32,
    /// Included-plan completions consume tokens but are not a metered USD cost.
    pub included_in_subscription: bool,
}

impl CompletionUsage {
    pub fn for_result(requested_model: &str, result: &crate::models::CompletionResult) -> Self {
        Self {
            model: result
                .resolved_model
                .clone()
                .unwrap_or_else(|| requested_model.to_string()),
            input_tokens: result.input_tokens,
            output_tokens: result.output_tokens,
            cache_read_tokens: result.cache_read_input_tokens,
            cache_write_tokens: result.cache_creation_input_tokens,
            included_in_subscription: result.via_subscription,
        }
    }

    pub fn dollars(&self) -> f64 {
        if self.included_in_subscription {
            return 0.0;
        }
        dollars_for(
            &self.model,
            self.input_tokens,
            self.output_tokens,
            self.cache_read_tokens,
            self.cache_write_tokens,
        )
    }
}

/// Sum per-provider-request costs without applying a model threshold to
/// aggregate turn or session tokens.
pub fn dollars_for_completions(completions: &[CompletionUsage]) -> f64 {
    completions.iter().map(CompletionUsage::dollars).sum()
}

tokio::task_local! {
    static SIDE_REQUESTS: std::cell::RefCell<Vec<CompletionUsage>>;
}

/// Runs `future` and returns every provider request a tool made inside it on
/// the turn's behalf, such as an advisor consultation, so the turn's spend
/// and budget include them.
pub async fn collect_side_requests<F: std::future::Future>(
    future: F,
) -> (F::Output, Vec<CompletionUsage>) {
    SIDE_REQUESTS
        .scope(std::cell::RefCell::new(Vec::new()), async move {
            let output = future.await;
            let requests =
                SIDE_REQUESTS.with(|requests| std::mem::take(&mut *requests.borrow_mut()));
            (output, requests)
        })
        .await
}

pub fn record_side_request(usage: CompletionUsage) {
    let _ = SIDE_REQUESTS.try_with(|requests| requests.borrow_mut().push(usage));
}

pub fn side_request_dollars_so_far() -> f64 {
    SIDE_REQUESTS
        .try_with(|requests| dollars_for_completions(&requests.borrow()))
        .unwrap_or(0.0)
}

/// A spend cap and what has been charged against it. The cloud Work runtime
/// enforces the same shape, so a refusal means the same thing on either engine.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CostBudget {
    pub cap_usd: f64,
    pub spent_usd: f64,
}

impl CostBudget {
    pub fn new(cap_usd: f64, spent_usd: f64) -> Self {
        let sane = |value: f64| {
            if value.is_finite() {
                value.max(0.0)
            } else {
                0.0
            }
        };
        Self {
            cap_usd: sane(cap_usd),
            spent_usd: sane(spent_usd),
        }
    }

    pub fn remaining_usd(&self) -> f64 {
        (self.cap_usd - self.spent_usd).max(0.0)
    }

    pub fn is_exhausted(&self) -> bool {
        self.remaining_usd() <= 0.0
    }

    /// One child's even share of what is left, so `slots` children together
    /// cannot outspend the parent's remaining budget. `None` once nothing is
    /// left to share, which is a refusal rather than an unbounded child.
    pub fn child_cap_usd(&self, slots: usize) -> Option<f64> {
        if slots == 0 || self.is_exhausted() {
            return None;
        }
        Some(self.remaining_usd() / slots as f64)
    }
}

#[derive(Debug, Clone, Default)]
pub struct CostLedger {
    /// Total accumulated cost across all turns this session.
    pub total_usd: f64,
    /// Per-model breakdown for /usage reporting.
    pub by_model: HashMap<String, f64>,
    /// Turn count.
    pub turns: u32,
    /// The share of `total_usd` spent by subagents this session spawned.
    pub subagent_usd: f64,
    pub subagent_runs: u32,
}

impl CostLedger {
    pub fn record_turn(
        &mut self,
        model: &str,
        input_tokens: u32,
        output_tokens: u32,
        cache_read_tokens: u32,
        cache_write_tokens: u32,
    ) -> f64 {
        self.record_completions(&[CompletionUsage {
            model: model.to_string(),
            input_tokens,
            output_tokens,
            cache_read_tokens,
            cache_write_tokens,
            included_in_subscription: false,
        }])
    }

    /// Record one logical agent turn containing one or more provider requests.
    /// The turn counter advances once while the model breakdown keeps each
    /// request's actual model (including a first-request fallback).
    pub fn record_completions(&mut self, completions: &[CompletionUsage]) -> f64 {
        let mut delta = 0.0;
        for completion in completions {
            let completion_cost = completion.dollars();
            delta += completion_cost;
            *self.by_model.entry(completion.model.clone()).or_insert(0.0) += completion_cost;
        }
        self.total_usd += delta;
        self.turns += 1;
        delta
    }

    pub fn model_breakdown(&self) -> Vec<(String, f64)> {
        let mut rows: Vec<(String, f64)> = self
            .by_model
            .iter()
            .map(|(model, usd)| (model.clone(), *usd))
            .collect();
        rows.sort_by(|left, right| {
            right
                .1
                .total_cmp(&left.1)
                .then_with(|| left.0.cmp(&right.0))
        });
        rows
    }

    /// Attribute a finished subagent's turn to this session. It is not one of
    /// this session's own turns, so the turn counter does not move.
    pub fn record_subagent_run(&mut self, model: &str, cost_usd: f64) -> f64 {
        let cost = if cost_usd.is_finite() && cost_usd > 0.0 {
            cost_usd
        } else {
            0.0
        };
        *self.by_model.entry(model.to_string()).or_insert(0.0) += cost;
        self.total_usd += cost;
        self.subagent_usd += cost;
        self.subagent_runs += 1;
        cost
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_credit_is_half_a_cent_of_provider_cost() {
        assert_eq!(credits_for_usd(0.005), 1.0);
        assert_eq!(credits_for_usd(1.0), 200.0);
        assert_eq!(credits_for_usd(12.34), 2_468.0);
        for unpriced in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert_eq!(credits_for_usd(unpriced), 0.0, "{unpriced}");
        }
    }

    #[test]
    fn a_spend_is_money_everywhere_but_in_cloud() {
        use crate::design_system::AccessMode;
        for access in [AccessMode::Local, AccessMode::Byok] {
            assert_eq!(format_spend(0.5, access), "$0.50");
            assert_eq!(format_spend(0.0, access), "$0.00");
            assert_eq!(format_spend(0.0015, access), "$0.0015");
        }
        assert_eq!(format_spend(0.5, AccessMode::Cloud), "100 credits");
    }

    #[test]
    fn a_credit_figure_is_grouped_and_keeps_at_most_two_decimals() {
        assert_eq!(credit_amount(20_000.0), "20,000");
        assert_eq!(credit_amount(4_200.5), "4,200.5");
        assert_eq!(credit_amount(0.25), "0.25");
        assert_eq!(credit_amount(0.004), "0");
        assert_eq!(credit_amount(-3.0), "0");
        assert_eq!(format_credits(1.0), "1 credit");
        assert_eq!(format_credits(0.0), "0 credits");
        assert_eq!(format_credits(2.5), "2.5 credits");
        assert_eq!(format_usd_as_credits(0.005), "1 credit");
        assert_eq!(format_usd_as_credits(1_234.5), "246,900 credits");
        assert_eq!(
            format_credits_per_million_tokens(3.0, 15.0),
            "600 / 3,000 credits per 1M tokens"
        );
    }

    #[test]
    fn a_budget_reports_what_is_left_and_refuses_once_it_is_spent() {
        let budget = CostBudget::new(1.0, 0.25);
        assert!((budget.remaining_usd() - 0.75).abs() < 1e-12);
        assert!(!budget.is_exhausted());

        let spent = CostBudget::new(1.0, 1.0);
        assert!(spent.is_exhausted());
        assert_eq!(spent.remaining_usd(), 0.0);
        assert_eq!(spent.child_cap_usd(7), None);

        let overrun = CostBudget::new(1.0, 4.0);
        assert!(overrun.is_exhausted());
        assert_eq!(overrun.remaining_usd(), 0.0);
    }

    #[test]
    fn children_share_the_parent_remaining_budget_and_never_exceed_it() {
        let budget = CostBudget::new(2.0, 0.5);
        let slots = 3usize;
        let child = budget
            .child_cap_usd(slots)
            .expect("a budget with headroom must yield a child cap");
        assert!((child * slots as f64 - budget.remaining_usd()).abs() < 1e-12);
        assert_eq!(budget.child_cap_usd(0), None);
    }

    #[test]
    fn a_budget_never_reports_a_negative_or_nonfinite_cap() {
        let budget = CostBudget::new(f64::NAN, f64::INFINITY);
        assert_eq!(budget.cap_usd, 0.0);
        assert_eq!(budget.spent_usd, 0.0);
        assert!(budget.is_exhausted());
        assert_eq!(CostBudget::new(-5.0, -1.0).cap_usd, 0.0);
    }

    #[test]
    fn a_subagent_run_adds_to_session_cost_without_counting_as_a_turn() {
        let mut ledger = CostLedger::default();
        ledger.record_subagent_run("subagent-model", 0.25);
        ledger.record_subagent_run("subagent-model", f64::NAN);

        assert_eq!(ledger.turns, 0);
        assert_eq!(ledger.subagent_runs, 2);
        assert!((ledger.total_usd - 0.25).abs() < f64::EPSILON);
        assert!((ledger.subagent_usd - 0.25).abs() < f64::EPSILON);
        assert!((ledger.by_model["subagent-model"] - 0.25).abs() < f64::EPSILON);
    }

    fn first_paid_catalog_model() -> String {
        model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.input_price_per_1m > 0.0 && model.output_price_per_1m > 0.0)
            .expect("catalog should include at least one paid model")
            .id
            .clone()
    }

    fn first_long_context_catalog_model() -> (String, u32) {
        model_catalog::catalog()
            .all()
            .iter()
            .find_map(|model| {
                model_catalog::long_context_threshold(&model.id).map(|threshold| {
                    (
                        model.id.clone(),
                        u32::try_from(threshold)
                            .expect("test catalog threshold must fit the CLI token counter"),
                    )
                })
            })
            .expect("catalog should include a long-context-priced model")
    }

    #[test]
    fn disjoint_cache_tokens_count_toward_request_pricing_thresholds() {
        assert_eq!(request_input_tokens(100, 28, true), 128);
        assert_eq!(request_input_tokens(100, 29, true), 129);
        assert_eq!(request_input_tokens(100, 29, false), 100);
        assert_eq!(request_input_tokens(u32::MAX, 1, true), u32::MAX);
    }

    #[test]
    fn synthetic_disjoint_request_switches_rates_end_to_end() {
        let rates = |request_input_tokens| {
            if request_input_tokens > 128 {
                PricingRates {
                    input_per_mtok: 2.0,
                    output_per_mtok: 20.0,
                    cache_read_per_mtok: 0.2,
                    cache_write_per_mtok: 2.5,
                }
            } else {
                PricingRates {
                    input_per_mtok: 1.0,
                    output_per_mtok: 10.0,
                    cache_read_per_mtok: 0.1,
                    cache_write_per_mtok: 1.25,
                }
            }
        };
        let at_threshold = dollars_for_with_rates(100, 0, 28, 0, true, rates);
        let above_threshold = dollars_for_with_rates(100, 0, 29, 0, true, rates);
        let expected_base = (100.0 * 1.0 + 28.0 * 0.1) / 1_000_000.0;
        let expected_tier = (100.0 * 2.0 + 29.0 * 0.2) / 1_000_000.0;
        assert!((at_threshold - expected_base).abs() < 1e-12);
        assert!((above_threshold - expected_tier).abs() < 1e-12);
    }

    #[test]
    fn rates_for_known_models_are_nonzero() {
        for model in model_catalog::catalog()
            .all()
            .iter()
            .filter(|model| model.input_price_per_1m > 0.0)
            .take(4)
        {
            let r = rates_for(&model.id);
            assert!(
                r.input_per_mtok > 0.0,
                "input rate missing for {}",
                model.id
            );
            assert!(
                r.output_per_mtok > 0.0,
                "output rate missing for {}",
                model.id
            );
        }
    }

    #[test]
    fn local_models_are_free() {
        let r = rates_for("ollama:fixture-local-model");
        assert_eq!(r.input_per_mtok, 0.0);
        assert_eq!(r.output_per_mtok, 0.0);
    }

    #[test]
    fn base_tier_input_tokens_use_the_catalog_rate() {
        let model = first_paid_catalog_model();
        let rate = rates_for(&model).input_per_mtok;
        let input_tokens = model_catalog::long_context_threshold(&model)
            .and_then(|threshold| u32::try_from(threshold).ok())
            .unwrap_or(1_000_000);
        let d = dollars_for(&model, input_tokens, 0, 0, 0);
        let expected = f64::from(input_tokens) / 1_000_000.0 * rate;
        assert!((d - expected).abs() < 1e-6);
    }

    #[test]
    fn dollars_accumulate_via_record_turn() {
        let mut ledger = CostLedger::default();
        let model = first_paid_catalog_model();
        let d1 = ledger.record_turn(&model, 100_000, 50_000, 0, 0);
        let d2 = ledger.record_turn(&model, 50_000, 25_000, 0, 0);
        assert!(d1 > 0.0 && d2 > 0.0);
        assert!((ledger.total_usd - (d1 + d2)).abs() < 1e-6);
        assert_eq!(ledger.turns, 2);
        assert!(ledger.by_model.contains_key(&model));
    }

    #[test]
    fn subscription_included_completions_do_not_enter_usd_ledger() {
        let model = first_paid_catalog_model();
        let included = CompletionUsage {
            model: model.clone(),
            input_tokens: 100_000,
            output_tokens: 50_000,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
            included_in_subscription: true,
        };
        assert_eq!(included.dollars(), 0.0);

        let mut ledger = CostLedger::default();
        let delta = ledger.record_completions(&[included]);
        assert_eq!(delta, 0.0);
        assert_eq!(ledger.total_usd, 0.0);
        assert_eq!(ledger.turns, 1);
        assert_eq!(ledger.by_model.get(&model), Some(&0.0));
    }

    #[test]
    fn mixed_subscription_and_metered_tool_loop_bills_only_metered_completion() {
        let model = first_paid_catalog_model();
        let metered = CompletionUsage {
            model: model.clone(),
            input_tokens: 50_000,
            output_tokens: 25_000,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
            included_in_subscription: false,
        };
        let included = CompletionUsage {
            included_in_subscription: true,
            ..metered.clone()
        };
        assert!(
            (dollars_for_completions(&[included, metered.clone()]) - metered.dollars()).abs()
                < 1e-12
        );
    }

    #[tokio::test]
    async fn a_tool_side_request_is_returned_with_the_turn_and_counted_while_it_runs() {
        let model = first_paid_catalog_model();
        let advisor = CompletionUsage {
            model: model.clone(),
            input_tokens: 40_000,
            output_tokens: 1_024,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
            included_in_subscription: false,
        };
        assert!(advisor.dollars() > 0.0);

        let recorded = advisor.clone();
        let (seen_during, requests) = collect_side_requests(async move {
            assert_eq!(side_request_dollars_so_far(), 0.0);
            record_side_request(recorded);
            side_request_dollars_so_far()
        })
        .await;
        assert!((seen_during - advisor.dollars()).abs() < 1e-12);
        assert_eq!(requests, vec![advisor.clone()]);

        record_side_request(advisor);
        assert_eq!(
            side_request_dollars_so_far(),
            0.0,
            "outside a turn nothing collects and nothing is counted"
        );
    }

    #[test]
    fn long_context_pricing_switches_only_above_the_catalog_threshold() {
        let (model, threshold) = first_long_context_catalog_model();
        let base = rates_for(&model);
        let at_threshold = rates_for_input(&model, threshold);
        assert_eq!(at_threshold, base);

        let above = threshold
            .checked_add(1)
            .expect("test threshold must allow a boundary token");
        let long = rates_for_input(&model, above);
        let catalog = model_catalog::token_pricing(&model, above)
            .expect("long-context model must have request pricing");
        assert_eq!(long.input_per_mtok, catalog.input_price_per_1m);
        assert_eq!(long.output_per_mtok, catalog.output_price_per_1m);
        assert_ne!(long, base);

        let output_tokens = 1_000;
        let expected = (f64::from(above) / 1_000_000.0) * long.input_per_mtok
            + (f64::from(output_tokens) / 1_000_000.0) * long.output_per_mtok;
        assert!((dollars_for(&model, above, output_tokens, 0, 0) - expected).abs() < 1e-12);
    }

    #[test]
    fn long_context_cache_buckets_are_not_double_counted() {
        let model = model_catalog::catalog()
            .all()
            .iter()
            .find(|model| {
                model.provider == "openai"
                    && model_catalog::long_context_threshold(&model.id).is_some()
            })
            .expect("catalog should include a long-context OpenAI model");
        let threshold = model_catalog::long_context_threshold(&model.id)
            .and_then(|threshold| u32::try_from(threshold).ok())
            .expect("test catalog threshold must fit the CLI token counter");
        let input_tokens = threshold
            .checked_add(1)
            .expect("test threshold must allow a boundary token");
        let output_tokens = 1_000;
        let cache_read_tokens = 10_000;
        let cache_write_tokens = 5_000;
        let rates = rates_for_input(&model.id, input_tokens);
        let billable_input = input_tokens - cache_read_tokens - cache_write_tokens;
        let expected = (f64::from(billable_input) / 1_000_000.0) * rates.input_per_mtok
            + (f64::from(cache_read_tokens) / 1_000_000.0) * rates.cache_read_per_mtok
            + (f64::from(cache_write_tokens) / 1_000_000.0) * rates.cache_write_per_mtok
            + (f64::from(output_tokens) / 1_000_000.0) * rates.output_per_mtok;

        let cost = dollars_for(
            &model.id,
            input_tokens,
            output_tokens,
            cache_read_tokens,
            cache_write_tokens,
        );
        assert!((cost - expected).abs() < 1e-12);
    }

    #[test]
    fn one_tool_loop_does_not_reprice_subthreshold_completions_as_one_request() {
        let (model, threshold) = first_long_context_catalog_model();
        let first_input = threshold / 2 + 1;
        let second_input = threshold / 2 + 1;
        assert!(first_input <= threshold && second_input <= threshold);
        let completions = vec![
            CompletionUsage {
                model: model.clone(),
                input_tokens: first_input,
                output_tokens: 0,
                cache_read_tokens: 0,
                cache_write_tokens: 0,
                included_in_subscription: false,
            },
            CompletionUsage {
                model: model.clone(),
                input_tokens: second_input,
                output_tokens: 0,
                cache_read_tokens: 0,
                cache_write_tokens: 0,
                included_in_subscription: false,
            },
        ];
        let mut ledger = CostLedger::default();
        let cumulative = first_input
            .checked_add(second_input)
            .expect("test cumulative token count must fit");
        let base = rates_for(&model);
        let expected = (f64::from(cumulative) / 1_000_000.0) * base.input_per_mtok;
        let delta = ledger.record_completions(&completions);
        assert!((delta - expected).abs() < 1e-12);
        assert!((ledger.total_usd - expected).abs() < 1e-12);
        assert_eq!(ledger.turns, 1);

        let retroactively_repriced = dollars_for(&model, cumulative, 0, 0, 0);
        assert_ne!(ledger.total_usd, retroactively_repriced);
    }

    #[test]
    fn cache_read_is_not_more_expensive_than_input_when_present() {
        let model = model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.cache_read_price_per_1m > 0.0)
            .expect("catalog should include at least one cache-read price")
            .id
            .clone();
        let r = rates_for(&model);
        assert!(r.cache_read_per_mtok < r.input_per_mtok);
    }

    #[test]
    fn unknown_model_uses_default_rate() {
        let r = rates_for("some-weird-model-name");
        assert_eq!(r.input_per_mtok, 0.0);
        assert_eq!(r.output_per_mtok, 0.0);
    }

    #[test]
    fn lmstudio_is_free() {
        let r = rates_for("lmstudio:fixture-local-model");
        assert_eq!(r.input_per_mtok, 0.0);
        assert_eq!(r.output_per_mtok, 0.0);
    }

    #[test]
    fn by_model_breakdown_is_tracked() {
        let mut ledger = CostLedger::default();
        let models: Vec<String> = model_catalog::catalog()
            .all()
            .iter()
            .filter(|model| model.input_price_per_1m > 0.0)
            .take(2)
            .map(|model| model.id.clone())
            .collect();
        assert_eq!(models.len(), 2);

        for model in &models {
            ledger.record_turn(model, 100_000, 0, 0, 0);
        }

        assert_eq!(ledger.by_model.len(), 2);
        for model in &models {
            assert!(ledger.by_model[model] > 0.0);
        }
    }
}
