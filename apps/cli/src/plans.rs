use chrono::{DateTime, Utc};

use crate::tier_cache::{self, UserTier};

const PLAN_ORDER: [&str; 7] = [
    "free",
    "premium",
    "max",
    "ultra",
    "team",
    "team_premium",
    "enterprise",
];

const USAGE_LIMITS_CONTRACT: &str =
    include_str!("../../../packages/contracts/types/src/managed-usage-limits.ts");

/// A plan row in the shared usage limits. The amounts are compared between
/// plans ("5x more usage than Premium"), never shown as credit figures.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct WindowCredits {
    five_hour: Option<u32>,
    weekly: u32,
    monthly: u32,
}

fn contract_credits(value: &str) -> Option<u32> {
    value.replace('_', "").parse().ok()
}

/// Plans whose price and usage are set by a signed contract. Their members still
/// draw on a finite allowance (`MANAGED_USAGE_LIMITS`), but the plan list states
/// the contract, as the web, VS Code and mobile lists do (`isContractPricedPlan`).
const CONTRACT_PRICED_PLANS: [&str; 1] = ["enterprise"];

/// Free's allowance changes on a date the contract states, so its row there is a
/// function of the time and names one of two constants.
fn free_usage_constant(at: DateTime<Utc>) -> Option<&'static str> {
    let changes_at = USAGE_LIMITS_CONTRACT
        .split_once("export const FREE_ALLOWANCE_CHANGES_AT = '")?
        .1
        .split('\'')
        .next()?;
    let changes_at = DateTime::parse_from_rfc3339(changes_at).ok()?;
    Some(if at < changes_at {
        "FREE_USAGE_WHILE_TESTING"
    } else {
        "FREE_USAGE"
    })
}

/// The object a shared constant such as `TEAM_PREMIUM_SEAT_USAGE` is declared as.
fn usage_constant(constant: &str) -> Option<&'static str> {
    let declaration = format!("const {constant}: ManagedUsageLimit = Object.freeze({{");
    Some(&USAGE_LIMITS_CONTRACT[USAGE_LIMITS_CONTRACT.find(&declaration)?..])
}

fn plan_window_credits(plan: &str) -> Option<WindowCredits> {
    plan_window_credits_at(plan, Utc::now())
}

fn plan_window_credits_at(plan: &str, at: DateTime<Utc>) -> Option<WindowCredits> {
    if plan == "free" {
        return window_credits(usage_constant(free_usage_constant(at)?)?);
    }
    let table = &USAGE_LIMITS_CONTRACT
        [USAGE_LIMITS_CONTRACT.find("export const MANAGED_USAGE_LIMITS:")?..];
    let inline = format!("{plan}: {{");
    let named = format!("{plan}: ");
    let row = table
        .lines()
        .map(str::trim)
        .find(|line| *line == inline || (line.starts_with(&named) && line.ends_with(',')))?;
    // A row either opens its own object or names a shared constant declared above
    // the table, such as `enterprise: TEAM_PREMIUM_SEAT_USAGE,`.
    let block = if row == inline {
        &table[table.find(&inline)?..]
    } else {
        usage_constant(row[named.len()..].trim_end_matches(','))?
    };
    window_credits(block)
}

fn window_credits(block: &str) -> Option<WindowCredits> {
    let mut lines = block.lines().skip_while(|line| line.trim().is_empty());
    lines.next()?;
    let (mut five_hour, mut weekly, mut monthly) = (None, None, None);
    for line in lines {
        let line = line.trim();
        if line.starts_with('}') {
            break;
        }
        let Some((key, value)) = line.trim_end_matches(',').split_once(": ") else {
            continue;
        };
        match key {
            "fiveHourCredits" if value == "null" => five_hour = Some(None),
            "fiveHourCredits" => five_hour = Some(Some(contract_credits(value)?)),
            "weeklyCredits" => weekly = Some(contract_credits(value)?),
            "monthlyCredits" => monthly = Some(contract_credits(value)?),
            _ => {}
        }
    }
    Some(WindowCredits {
        five_hour: five_hour?,
        weekly: weekly?,
        monthly: monthly?,
    })
}

/// The plan each plan's usage is compared with, from the shared contract's
/// `MANAGED_USAGE_BASELINES`, the table every other surface's plan list reads.
fn usage_baseline(plan: &str) -> Option<&'static str> {
    let table = &USAGE_LIMITS_CONTRACT
        [USAGE_LIMITS_CONTRACT.find("export const MANAGED_USAGE_BASELINES")?..];
    let prefix = format!("{plan}: '");
    table
        .lines()
        .map(str::trim)
        .take_while(|line| !line.starts_with("});"))
        .find_map(|line| line.strip_prefix(prefix.as_str()))
        .and_then(|rest| rest.split('\'').next())
        .and_then(|baseline| PLAN_ORDER.into_iter().find(|plan| *plan == baseline))
}

fn whole_multiple(subject: u32, against: u32) -> Option<u32> {
    (against > 0 && subject.is_multiple_of(against)).then(|| subject / against)
}

/// How a plan's usage compares with its baseline, worded as the shared
/// `managedUsageComparisonLines` words it for the web, desktop, mobile and
/// VS Code plan lists.
fn usage_comparison(plan: &str) -> Option<String> {
    usage_comparison_at(plan, Utc::now())
}

fn usage_comparison_at(plan: &str, at: DateTime<Utc>) -> Option<String> {
    let baseline = usage_baseline(plan)?;
    let subject = plan_window_credits_at(plan, at)?;
    let against = plan_window_credits_at(baseline, at)?;
    let against_five_hour = against.five_hour.filter(|credits| *credits > 0)?;
    if against.weekly == 0 || against.monthly == 0 {
        return None;
    }
    let seat = if PER_SEAT_PLANS.contains(&plan) {
        " for every seat"
    } else {
        ""
    };
    let label = plan_label(baseline);
    let five_hour = subject
        .five_hour
        .and_then(|credits| whole_multiple(credits, against_five_hour));
    let weekly = whole_multiple(subject.weekly, against.weekly);
    let monthly = whole_multiple(subject.monthly, against.monthly);
    if let (Some(a), Some(b), Some(c)) = (five_hour, weekly, monthly) {
        if a == b && b == c && a >= 1 {
            return Some(if a == 1 {
                format!("same usage as {label}{seat}")
            } else {
                format!("{a}x more usage than {label}{seat}")
            });
        }
    }
    let mut parts = Vec::new();
    if let Some(multiple) = five_hour.filter(|multiple| *multiple > 1) {
        parts.push(format!(
            "{multiple}x more usage per session than {label}{seat}"
        ));
    }
    if let Some(multiple) = weekly.filter(|multiple| *multiple > 1) {
        parts.push(format!("{multiple}x more weekly usage than {label}{seat}"));
    }
    (!parts.is_empty()).then(|| parts.join(", "))
}

const PER_SEAT_PLANS: [&str; 2] = ["team", "team_premium"];

const CLOUD_CHAT_TIERS: &[&str] = &[
    "free",
    "premium",
    "max",
    "ultra",
    "team",
    "team_premium",
    "enterprise",
];

const PAID_TIERS: &[&str] = &[
    "premium",
    "max",
    "ultra",
    "team",
    "team_premium",
    "enterprise",
];

const PLAN_CAPABILITY_TIERS: [(&str, &[&str]); 19] = [
    ("managed_chat", CLOUD_CHAT_TIERS),
    ("chat_tools", CLOUD_CHAT_TIERS),
    ("projects", CLOUD_CHAT_TIERS),
    ("memory_personalization", CLOUD_CHAT_TIERS),
    ("skills", CLOUD_CHAT_TIERS),
    ("connectors", CLOUD_CHAT_TIERS),
    ("remote_control", PAID_TIERS),
    ("cloud_sync", CLOUD_CHAT_TIERS),
    ("agi_work", PAID_TIERS),
    ("deep_research", PAID_TIERS),
    ("council", PAID_TIERS),
    ("image_generation", PAID_TIERS),
    ("video_generation", &["ultra", "enterprise"]),
    ("managed_api", PAID_TIERS),
    ("developer_surfaces", PAID_TIERS),
    ("slack_app", PAID_TIERS),
    ("artifact_connectors", PAID_TIERS),
    ("team_admin", &["team", "team_premium", "enterprise"]),
    ("enterprise_controls", &["enterprise"]),
];

const PLAN_CAPABILITY_LABELS: [(&str, &str); 19] = [
    (
        "managed_chat",
        "Cloud chat on web, desktop, mobile and Chrome",
    ),
    ("chat_tools", "Chat tools"),
    ("projects", "Projects"),
    ("memory_personalization", "Memory and personalization"),
    ("skills", "Skills"),
    ("connectors", "Connectors"),
    ("remote_control", "Remote Control"),
    ("cloud_sync", "Sync across devices"),
    ("agi_work", "Multi-step tasks"),
    ("deep_research", "Deep Research"),
    ("council", "Council"),
    ("image_generation", "Image generation"),
    ("video_generation", "Video generation"),
    ("managed_api", "Cloud API access"),
    ("developer_surfaces", "Cloud in the CLI and VS Code"),
    ("slack_app", "Chat in Slack"),
    ("artifact_connectors", "Connected apps in published apps"),
    ("team_admin", "Team administration"),
    ("enterprise_controls", "SSO, SCIM and admin controls"),
];

fn capability_label(capability: &str) -> &str {
    PLAN_CAPABILITY_LABELS
        .iter()
        .find(|(id, _)| *id == capability)
        .map(|(_, label)| *label)
        .unwrap_or(capability)
}

/// The billing-catalog capability that puts managed cloud in the CLI and VS Code.
pub(crate) const DEVELOPER_SURFACES: &str = "developer_surfaces";

/// The first plan, in the catalog's plan order, that includes `capability`.
pub(crate) fn lowest_plan_with(capability: &str) -> Option<&'static str> {
    PLAN_ORDER
        .into_iter()
        .find(|plan| plan_capabilities(plan).contains(&capability))
}

/// One sentence saying the plan does not include `capability`, naming the
/// plan when it is known.
pub(crate) fn plan_lacks_capability(tier: Option<&UserTier>, capability: &str) -> String {
    match tier {
        Some(tier) => format!(
            "Your {} plan does not include {}.",
            tier.label(),
            capability_label(capability)
        ),
        None => format!(
            "Your plan does not include {}.",
            capability_label(capability)
        ),
    }
}

/// The refusal for a plan without `capability`, naming the plan that first
/// includes it: what the CLI says before the server would refuse the request.
pub(crate) fn plan_refusal(tier: &UserTier, capability: &str) -> Option<(&'static str, String)> {
    if plan_allows(tier, capability) {
        return None;
    }
    let required = lowest_plan_with(capability)?;
    let lacks = plan_lacks_capability(Some(tier), capability);
    let lacks = lacks.trim_end_matches('.');
    Some((
        required,
        format!("{lacks}; {} and higher plans do.", plan_label(required)),
    ))
}

/// True when `tier`'s own plan includes `capability` in the billing catalog.
pub(crate) fn plan_allows(tier: &UserTier, capability: &str) -> bool {
    plan_capabilities(&tier_cache::tier_slug(tier)).contains(&capability)
}

pub(crate) fn cached_plan_allows(capability: &str) -> bool {
    tier_cache::read_tier_cache().is_some_and(|cached| {
        plan_capabilities(&tier_cache::tier_slug(&cached.tier)).contains(&capability)
    })
}

fn plan_capabilities(plan: &str) -> Vec<&'static str> {
    PLAN_CAPABILITY_TIERS
        .iter()
        .filter(|(_, tiers)| tiers.contains(&plan))
        .map(|(capability, _)| *capability)
        .collect()
}

/// The display name of a plan key, or the key itself when the catalog does not
/// name it.
/// The one notice an account sees where its plan has no Cloud in the CLI: the
/// plan, in one sentence, and where to upgrade on a line of its own, so no
/// terminal width splits the URL. `None` for a plan that has it, one not read
/// yet (the server decides then), or a signed-out account.
pub(crate) fn cloud_in_cli_notice(account: &crate::models::AccountRoute) -> Option<String> {
    let sentence = account.cloud_in_cli_refusal_sentence()?;
    Some(format!(
        "{sentence}\nUpgrade: {}",
        crate::usage_summary::web_link(crate::usage_summary::PRICING_PATH)
    ))
}

/// Where a plan without Cloud in the CLI is told how to upgrade.
pub(crate) const UPGRADE_HINT: &str = "Upgrade with /upgrade";

/// What a surface names where a model would go for a plan without Cloud in the
/// CLI: the plan, never a model the account cannot run (decision E49).
pub(crate) fn plan_without_cloud_name(plan: &str) -> String {
    format!("{plan} plan")
}

/// What a model change says on a plan without Cloud in the CLI, in place of
/// naming a cloud model and route the plan cannot run.
pub(crate) fn plan_without_cloud_notice(plan: &str) -> String {
    format!(
        "{} has no Cloud in the CLI · {UPGRADE_HINT}",
        plan_without_cloud_name(plan)
    )
}

pub(crate) fn plan_label(plan: &str) -> String {
    tier_cache::parse_tier(plan)
        .map(|tier| tier.label().to_string())
        .unwrap_or_else(|| plan.to_string())
}

/// What a row says beside the plan's name. A plan's allowance is never stated
/// in credits (owner decision 2026-12-02); the plan list names only what is
/// not a number: no 5-hour limit, everyday models, per seat, or a contract.
fn plan_note(plan: &str) -> Option<String> {
    if CONTRACT_PRICED_PLANS.contains(&plan) {
        return Some("usage set by your contract".to_string());
    }
    let Some(credits) = plan_window_credits(plan) else {
        return Some("usage set by your contract".to_string());
    };
    let mut notes = Vec::new();
    if credits.five_hour.is_none() {
        notes.push("no 5-hour limit");
    }
    if plan == "free" {
        notes.push("everyday models only");
    }
    if PER_SEAT_PLANS.contains(&plan) {
        notes.push("per seat");
    }
    (!notes.is_empty()).then(|| notes.join(", "))
}

fn capability_list(capabilities: &[&str]) -> String {
    capabilities
        .iter()
        .map(|capability| capability_label(capability))
        .collect::<Vec<_>>()
        .join(", ")
}

/// The plan a row is described against: the nearest plan before it in the
/// catalog order whose features it all has, named by the first plan with that
/// same feature set. Team is described against Premium: it lacks Ultra's video
/// generation, and Max adds usage rather than features.
fn feature_baseline(plan: &str) -> Option<&'static str> {
    let index = PLAN_ORDER.iter().position(|candidate| *candidate == plan)?;
    let features = plan_capabilities(plan);
    let nearest = PLAN_ORDER[..index].iter().rev().copied().find(|earlier| {
        plan_capabilities(earlier)
            .iter()
            .all(|capability| features.contains(capability))
    })?;
    let nearest_features = plan_capabilities(nearest);
    PLAN_ORDER
        .into_iter()
        .find(|candidate| plan_capabilities(candidate) == nearest_features)
}

/// What a plan includes, stated for the plan itself. Each row names the
/// earlier plan it builds on and what it adds, the way a pricing page does, so
/// no row reads relative to the account looking at it.
fn plan_detail(plan: &str) -> String {
    let capabilities = plan_capabilities(plan);
    let Some(baseline) = feature_baseline(plan) else {
        return format!("Includes: {}", capability_list(&capabilities));
    };
    let held = plan_capabilities(baseline);
    let added: Vec<&str> = capabilities
        .iter()
        .copied()
        .filter(|capability| !held.contains(capability))
        .collect();
    let mut detail = if added.is_empty() {
        format!("Everything in {}", plan_label(baseline))
    } else {
        format!(
            "Everything in {}, plus {}",
            plan_label(baseline),
            capability_list(&added)
        )
    };
    if let Some(usage) = usage_comparison(plan) {
        detail.push_str("; ");
        detail.push_str(&usage);
    }
    detail
}

pub fn render_plans(current: Option<&UserTier>) -> Vec<String> {
    let current_plan = current
        .map(tier_cache::tier_slug)
        .filter(|plan| PLAN_ORDER.contains(&plan.as_str()));
    let mut lines = vec!["Plans".to_string()];
    for plan in PLAN_ORDER {
        let is_current = current_plan.as_deref() == Some(plan);
        lines.push(format!(
            "  {}{}{}",
            plan_label(plan),
            if is_current { " (your plan)" } else { "" },
            plan_note(plan)
                .map(|note| format!(": {note}"))
                .unwrap_or_default()
        ));
        lines.push(format!("    {}", plan_detail(plan)));
    }
    lines.push(format!(
        "Prices and checkout: {}",
        crate::usage_summary::web_link(crate::usage_summary::PRICING_PATH)
    ));
    lines
}

pub fn plans_lines() -> Vec<String> {
    render_plans(
        tier_cache::read_tier_cache()
            .map(|cached| cached.tier)
            .as_ref(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn labels(capabilities: &[&str]) -> String {
        capabilities
            .iter()
            .map(|capability| capability_label(capability))
            .collect::<Vec<_>>()
            .join(", ")
    }

    fn plan_rows(lines: &[String]) -> Vec<(&str, &str)> {
        lines[1..lines.len() - 1]
            .chunks(2)
            .map(|row| (row[0].as_str(), row[1].as_str()))
            .collect()
    }

    #[test]
    fn remote_control_needs_a_paid_plan_while_connectors_skills_and_memory_stay_on_free() {
        let free = plan_capabilities("free");
        assert!(!free.contains(&"remote_control"));
        assert!(free.contains(&"connectors"));
        assert!(free.contains(&"skills"));
        assert!(free.contains(&"memory_personalization"));
        for plan in PLAN_ORDER.iter().filter(|plan| **plan != "free") {
            let included = plan_capabilities(plan);
            assert!(included.contains(&"remote_control"), "{plan}");
            assert!(included.contains(&"connectors"), "{plan}");
        }
    }

    #[test]
    fn the_200_dollar_plan_is_named_ultra_and_every_plan_by_its_catalog_label() {
        assert_eq!(plan_label("ultra"), "Ultra");
        assert_eq!(plan_label("max"), "Max");
        let lines = render_plans(None);
        let headings: Vec<&str> = plan_rows(&lines)
            .into_iter()
            .map(|(heading, _)| heading.split(':').next().unwrap_or_default().trim())
            .collect();
        assert_eq!(
            headings,
            [
                "Free",
                "Premium",
                "Max",
                "Ultra",
                "Team",
                "Team Premium",
                "Enterprise"
            ]
        );
    }

    #[test]
    fn without_a_plan_each_row_states_what_it_includes_and_no_credit_figure() {
        let lines = render_plans(None);
        assert_eq!(lines[0], "Plans");
        assert_eq!(
            lines.last().map(String::as_str),
            Some(
                format!(
                    "Prices and checkout: {}",
                    crate::usage_summary::web_link(crate::usage_summary::PRICING_PATH)
                )
                .as_str()
            )
        );
        let rows = plan_rows(&lines);
        assert_eq!(rows.len(), PLAN_ORDER.len());
        assert_eq!(
            rows[0],
            (
                "  Free: everyday models only",
                format!("    Includes: {}", labels(&plan_capabilities("free"))).as_str(),
            )
        );
        assert_eq!(rows[1].0, "  Premium");
        assert_eq!(rows[3].0, "  Ultra: no 5-hour limit");
        assert_eq!(rows[4].0, "  Team: per seat");
        assert_eq!(rows[5].0, "  Team Premium: per seat");
        assert_eq!(rows[6].0, "  Enterprise: usage set by your contract");
        for (heading, detail) in rows {
            assert!(!heading.contains("(your plan)"), "{heading}");
            assert!(
                detail.starts_with("    Includes: ") || detail.starts_with("    Everything in "),
                "{detail}"
            );
            assert!(!heading.contains('$') && !detail.contains('$'), "{heading}");
            assert!(
                !heading.contains("credit") && !detail.contains("credit"),
                "{heading}"
            );
        }
    }

    #[test]
    fn each_paid_row_names_the_plan_it_builds_on_and_what_it_adds() {
        let lines = render_plans(None);
        let rows = plan_rows(&lines);
        assert!(
            rows[1].1.starts_with("    Everything in Free, plus "),
            "{}",
            rows[1].1
        );
        for added in [
            "remote_control",
            "deep_research",
            "image_generation",
            DEVELOPER_SURFACES,
        ] {
            assert!(rows[1].1.contains(capability_label(added)), "{}", rows[1].1);
        }
        assert_eq!(
            rows[4].1,
            format!(
                "    Everything in Premium, plus {}; same usage as Premium for every seat",
                capability_label("team_admin")
            )
        );
        assert!(
            rows[6].1.starts_with("    Everything in Team, plus "),
            "{}",
            rows[6].1
        );
        assert!(rows[6].1.contains(capability_label("enterprise_controls")));
    }

    #[test]
    fn a_plan_that_adds_only_usage_says_how_much_more_from_the_shared_limits() {
        assert_eq!(usage_baseline("max"), Some("premium"));
        assert_eq!(usage_baseline("team_premium"), Some("team"));
        assert_eq!(usage_baseline("free"), None);
        assert_eq!(
            plan_detail("max"),
            "Everything in Premium; 5x more usage than Premium"
        );
        assert_eq!(
            plan_detail("team_premium"),
            "Everything in Team; 5x more usage than Team for every seat"
        );
        assert_eq!(
            usage_comparison("ultra").as_deref(),
            Some("10x more weekly usage than Premium")
        );
    }

    #[test]
    fn a_current_plan_is_marked_and_no_row_is_described_relative_to_it() {
        for tier in [UserTier::Premium, UserTier::Ultra, UserTier::Enterprise] {
            let lines = render_plans(Some(&tier));
            let rows = plan_rows(&lines);
            assert_eq!(
                rows.iter()
                    .filter(|(heading, _)| heading.contains("(your plan)"))
                    .count(),
                1,
                "{tier:?}"
            );
            let unmarked: Vec<String> = lines
                .iter()
                .map(|line| line.replace(" (your plan)", ""))
                .collect();
            assert_eq!(unmarked, render_plans(None), "{tier:?}");
            for (_, detail) in rows {
                assert!(!detail.contains("No features beyond"), "{detail}");
            }
        }
    }

    #[test]
    fn an_ultra_account_sees_itself_marked_under_its_catalog_label() {
        let lines = render_plans(Some(&UserTier::Ultra));
        let rows = plan_rows(&lines);
        assert_eq!(rows[3].0, "  Ultra (your plan): no 5-hour limit");
        assert_eq!(
            rows[3].1,
            format!(
                "    Everything in Premium, plus {}; 10x more weekly usage than Premium",
                capability_label("video_generation")
            )
        );
    }

    #[test]
    fn every_plan_reads_its_credits_from_the_shared_usage_limits() {
        for plan in PLAN_ORDER {
            assert!(plan_window_credits(plan).is_some(), "{plan}");
        }
        assert_eq!(
            plan_window_credits("enterprise"),
            plan_window_credits("team_premium"),
            "an Enterprise member draws the Team Premium seat allowance"
        );
        let ultra = plan_window_credits("ultra").expect("Ultra credits");
        assert_eq!(ultra.five_hour, None);
        assert_eq!(plan_note("ultra").as_deref(), Some("no 5-hour limit"));
        assert!(plan_window_credits("free")
            .and_then(|credits| credits.five_hour)
            .is_some());
    }

    #[test]
    fn premium_is_said_to_give_more_than_free_only_once_free_has_the_smaller_allowance() {
        let at = |time: &str| {
            DateTime::parse_from_rfc3339(time)
                .expect("time")
                .with_timezone(&Utc)
        };
        let testing = at("2026-12-31T23:59:59Z");
        let after = at("2027-01-01T00:00:00Z");
        assert_eq!(usage_baseline("premium"), Some("free"));
        assert_eq!(usage_comparison_at("premium", testing), None);
        assert_eq!(
            usage_comparison_at("premium", after).as_deref(),
            Some("5x more usage than Free")
        );
        let (before, smaller) = (
            plan_window_credits_at("free", testing).expect("testing allowance"),
            plan_window_credits_at("free", after).expect("later allowance"),
        );
        assert!(smaller.monthly < before.monthly && smaller.weekly < before.weekly);
        assert_eq!(
            plan_window_credits_at("premium", testing),
            plan_window_credits_at("premium", after)
        );
    }

    #[test]
    fn a_byok_session_has_no_managed_plan_to_mark() {
        assert_eq!(render_plans(Some(&UserTier::Byok)), render_plans(None));
    }

    #[test]
    fn a_free_account_is_told_its_plan_and_where_to_upgrade() {
        use crate::models::AccountRoute;
        let notice = cloud_in_cli_notice(&AccountRoute::with(true, Some(UserTier::Free)))
            .expect("Free has no Cloud in the CLI");
        assert!(
            notice.starts_with("Your Free plan does not include Cloud in the CLI and VS Code"),
            "{notice}"
        );
        assert!(
            notice.ends_with(&format!(
                "Upgrade: {}",
                crate::usage_summary::web_link(crate::usage_summary::PRICING_PATH)
            )),
            "{notice}"
        );
        assert!(!notice.to_lowercase().contains("credit"), "{notice}");
    }

    #[test]
    fn the_upgrade_url_has_a_line_of_its_own_after_the_plan_sentence() {
        use crate::models::AccountRoute;
        let notice = cloud_in_cli_notice(&AccountRoute::with(true, Some(UserTier::Free)))
            .expect("Free has no Cloud in the CLI");
        let lines: Vec<&str> = notice.lines().collect();
        assert_eq!(lines.len(), 2, "{notice}");
        assert!(lines[0].starts_with("Your Free plan"), "{notice}");
        assert!(!lines[0].contains("http"), "{notice}");
        assert!(lines[1].starts_with("Upgrade: "), "{notice}");
        assert!(lines[1].ends_with("/pricing"), "{notice}");
    }

    #[test]
    fn a_paid_unread_or_signed_out_account_is_not_told_it_lacks_cloud() {
        use crate::models::AccountRoute;
        assert_eq!(
            cloud_in_cli_notice(&AccountRoute::with(true, Some(UserTier::Premium))),
            None
        );
        assert_eq!(cloud_in_cli_notice(&AccountRoute::with(true, None)), None);
        assert_eq!(
            cloud_in_cli_notice(&AccountRoute::with(false, Some(UserTier::Free))),
            None
        );
    }

    #[test]
    fn cloud_in_the_cli_starts_at_premium_and_says_so_in_plan_names() {
        assert_eq!(lowest_plan_with(DEVELOPER_SURFACES), Some("premium"));
        assert_eq!(plan_label("premium"), "Premium");
        assert_eq!(
            plan_lacks_capability(Some(&UserTier::Free), DEVELOPER_SURFACES),
            "Your Free plan does not include Cloud in the CLI and VS Code."
        );
        assert_eq!(
            plan_lacks_capability(None, DEVELOPER_SURFACES),
            "Your plan does not include Cloud in the CLI and VS Code."
        );
        assert_eq!(
            plan_refusal(&UserTier::Free, DEVELOPER_SURFACES),
            Some((
                "premium",
                "Your Free plan does not include Cloud in the CLI and VS Code; Premium and \
                 higher plans do."
                    .to_string()
            ))
        );
        for tier in [UserTier::Free, UserTier::Byok, UserTier::LocalOnly] {
            assert!(
                plan_refusal(&tier, DEVELOPER_SURFACES).is_some(),
                "{tier:?}"
            );
        }
        for tier in [
            UserTier::Premium,
            UserTier::Max,
            UserTier::Team,
            UserTier::Enterprise,
        ] {
            assert_eq!(plan_refusal(&tier, DEVELOPER_SURFACES), None, "{tier:?}");
        }
    }

    #[test]
    fn every_capability_a_plan_includes_has_a_label_of_its_own() {
        for (capability, _) in PLAN_CAPABILITY_TIERS {
            assert_ne!(capability_label(capability), capability);
        }
        assert_eq!(
            capability_label("developer_surfaces"),
            "Cloud in the CLI and VS Code"
        );
    }

    #[test]
    fn the_cli_plan_order_and_capability_sets_answer_as_recorded_for_every_spelling() {
        use crate::tier_cache::plan_conformance::{conform, OwnedCopy, Probe, Scope};
        use serde_json::{json, Value};

        const COPIES: [OwnedCopy; 3] = [
            OwnedCopy {
                id: "cli.planOrderIndex",
                scope: Scope::Spelling,
                question: "planOrder",
                source: "apps/cli/src/plans.rs PLAN_ORDER",
                per_sample: false,
            },
            OwnedCopy {
                id: "cli.capabilities",
                scope: Scope::Spelling,
                question: "capabilities",
                source: "apps/cli/src/plans.rs plan_capabilities on the spelling",
                per_sample: false,
            },
            OwnedCopy {
                id: "cli.capabilitiesParsed",
                scope: Scope::Spelling,
                question: "capabilitiesNormalised",
                source: "apps/cli/src/plans.rs plan_capabilities after tier_cache::parse_tier",
                per_sample: false,
            },
        ];

        fn sorted_capabilities(plan: &str) -> Value {
            let mut capabilities = plan_capabilities(plan);
            capabilities.sort_unstable();
            json!(capabilities)
        }

        conform(&COPIES, &|probe: &Probe| {
            let spelling = probe.spelling.expect("plan answers are per spelling");
            match probe.copy {
                "cli.planOrderIndex" => PLAN_ORDER
                    .iter()
                    .position(|plan| *plan == spelling)
                    .map_or(Value::Null, |index| json!(index)),
                "cli.capabilities" => sorted_capabilities(spelling),
                "cli.capabilitiesParsed" => tier_cache::parse_tier(spelling)
                    .map_or(Value::Null, |tier| {
                        sorted_capabilities(&tier_cache::tier_slug(&tier))
                    }),
                other => panic!("plans does not own the {other} answer"),
            }
        });
    }
}
