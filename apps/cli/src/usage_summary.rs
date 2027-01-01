//! Server-authoritative account usage read.
//!
//! Mirrors `ManagedUsageSummaryResponse` in
//! `packages/contracts/types/src/managed-usage-balance.ts`, so the CLI reports
//! the same remaining allowance the web app reports from the same ledger.

use chrono::{DateTime, Utc};
use serde::Deserialize;
use std::time::Duration;

use crate::cost_ledger::{format_credits, format_usd_as_credits};
use crate::tier_cache::{self, UserTier};

const USAGE_FETCH_TIMEOUT: Duration = Duration::from_secs(5);
const USAGE_PATH: &str = "/api/usage";
const USAGE_HISTORY_PATH: &str = "/api/usage/history";
const USAGE_TURNS_PATH: &str = "/api/usage/turns/";
const TURN_SETTLEMENT_POLL_DELAYS_MS: [u64; 4] = [0, 500, 1_000, 2_000];
pub(crate) const BILLING_PATH: &str = "/settings/billing";
pub(crate) const PRICING_PATH: &str = "/pricing";
const USAGE_SETTINGS_PATH: &str = "/settings/usage";
const FLAGSHIP_LIMIT_CODE: &str = "flagship_weekly_limit_reached";
const ENTITLED_SUBSCRIPTION_STATUSES: [&str; 2] = ["active", "trialing"];
const PAYMENT_FAILED_SUBSCRIPTION_STATUSES: [&str; 3] = ["past_due", "unpaid", "incomplete"];
const HISTORY_MODEL_LIMIT: usize = 8;
const USAGE_WORKLOAD_LABELS: [(&str, &str); 7] = [
    ("chat", "Chat"),
    ("work", "Tasks"),
    ("research", "Deep Research"),
    ("code", "AGI Code"),
    ("browser", "Browser"),
    ("council", "Council"),
    ("unknown", "Other"),
];
const HISTORY_PERIOD_LIMIT: usize = 7;
const SECONDS_PER_DAY: i64 = 86_400;

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct PurchasedCredits {
    #[serde(default)]
    pub remaining: Option<f64>,
    #[serde(default)]
    pub overage_enabled: bool,
    /// The account holder buys credits and turns them on in Settings > Billing.
    #[serde(default)]
    pub self_serve: bool,
    /// On Free: bought credits pay now for what Free does not include.
    #[serde(default)]
    pub pays_on_free: bool,
    /// A purchase is under review, so the balance pays for nothing meanwhile.
    #[serde(default)]
    pub on_hold: bool,
}

/// Bought and given credits, the only credits a client is shown (owner
/// decision 2026-12-02). Bonus and expiry details are not printed here.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct PrepaidCredits {
    pub purchased: PurchasedCredits,
}

/// An older server's `credits` block. A plan's allowance is never shown in
/// credits, so only which windows it names and its purchased balance are
/// read; the window amounts are skipped unread.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct LegacyCredits {
    #[serde(default = "window_assumed", deserialize_with = "window_present")]
    pub five_hour: bool,
    #[serde(default, deserialize_with = "window_present")]
    pub flagship_weekly: bool,
    pub purchased: PurchasedCredits,
}

fn window_assumed() -> bool {
    true
}

fn window_present<'de, D>(deserializer: D) -> Result<bool, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let window: Option<serde::de::IgnoredAny> = serde::Deserialize::deserialize(deserializer)?;
    Ok(window.is_some())
}

/// Free is paused for everyone, such as the daily limit all Free accounts
/// share. The account's own windows still have room.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ProgramStop {
    /// The sentence a turn refused now would show, the time it lifts included.
    pub message: String,
    #[serde(default)]
    pub resets_at: Option<String>,
}

/// A stop this build cannot read is dropped, so it never hides the plan.
fn readable_program_stop<'de, D>(deserializer: D) -> Result<Option<ProgramStop>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let raw: Option<serde_json::Value> = serde::Deserialize::deserialize(deserializer)?;
    Ok(raw
        .and_then(|raw| serde_json::from_value::<ProgramStop>(raw).ok())
        .filter(|stop| !stop.message.trim().is_empty()))
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct AccountUsage {
    pub plan_tier: String,
    #[serde(default)]
    pub effective_plan_tier: Option<String>,
    pub usage_percentage: f64,
    pub has_usage_remaining: bool,
    #[serde(default)]
    pub usage_reset_at: Option<String>,
    #[serde(default)]
    pub session_usage_percentage: f64,
    #[serde(default)]
    pub session_reset_at: Option<String>,
    #[serde(default)]
    pub weekly_usage_percentage: f64,
    #[serde(default)]
    pub weekly_reset_at: Option<String>,
    #[serde(default)]
    pub flagship_weekly_usage_percentage: f64,
    #[serde(default)]
    pub flagship_weekly_reset_at: Option<String>,
    #[serde(default)]
    pub subscription_status: Option<String>,
    #[serde(default)]
    pub usage_allocation: Option<String>,
    #[serde(default)]
    pub credits: Option<LegacyCredits>,
    #[serde(default)]
    pub prepaid_credits: Option<PrepaidCredits>,
    #[serde(default)]
    pub usage_windows: Option<Vec<String>>,
    #[serde(default, deserialize_with = "readable_program_stop")]
    pub program_stop: Option<ProgramStop>,
}

impl AccountUsage {
    pub fn entitled_plan_tier(&self) -> &str {
        self.effective_plan_tier
            .as_deref()
            .unwrap_or(self.plan_tier.as_str())
    }

    /// Whether the plan this account is entitled to is Free. Read from the
    /// account response's tier, never from a hardcoded plan name. An older
    /// server states no entitled tier, so a subscription that is not in force
    /// (the same states `subscription_lines` says run on Free) reads as Free
    /// there instead of metering a plan the account no longer has.
    pub fn is_free(&self) -> bool {
        if tier_cache::parse_tier(self.entitled_plan_tier()) == Some(UserTier::Free) {
            return true;
        }
        self.effective_plan_tier.is_none()
            && tier_cache::parse_tier(&self.plan_tier).is_some()
            && self.subscription_is_not_in_force()
    }

    /// Whether the plan is a recognised paid one. Only those are metered, as
    /// the web usage ring does; an unrecognised key is never given meters.
    fn is_metered(&self) -> bool {
        !self.is_free() && tier_cache::parse_tier(self.entitled_plan_tier()).is_some()
    }

    fn subscription_is_not_in_force(&self) -> bool {
        let Some(status) = self
            .subscription_status
            .as_deref()
            .map(|status| status.trim().to_ascii_lowercase())
            .filter(|status| !status.is_empty() && status != "none")
        else {
            return false;
        };
        !ENTITLED_SUBSCRIPTION_STATUSES.contains(&status.as_str())
    }

    /// The purchased balance, from `prepaid_credits` or an older server's `credits`.
    pub fn purchased(&self) -> Option<&PurchasedCredits> {
        self.prepaid_credits
            .as_ref()
            .map(|prepaid| &prepaid.purchased)
            .or_else(|| self.credits.as_ref().map(|credits| &credits.purchased))
    }

    /// Whether the plan has this window: the server's list, else an older
    /// server's credits block, else every window but an unused proprietary share.
    fn has_window(&self, bucket: &str) -> bool {
        if let Some(windows) = &self.usage_windows {
            return windows.iter().any(|window| window == bucket);
        }
        match (bucket, &self.credits) {
            ("session", Some(credits)) => credits.five_hour,
            ("weeklyFlagship", Some(credits)) => credits.flagship_weekly,
            ("weeklyFlagship", None) => self.flagship_weekly_usage_percentage > 0.0,
            _ => true,
        }
    }
}

pub fn parse_account_usage(body: &str) -> Result<AccountUsage, serde_json::Error> {
    serde_json::from_str(body)
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageHistoryTotals {
    pub requests: u64,
    pub credits: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageHistoryPeriod {
    pub start: String,
    pub requests: u64,
    pub credits: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageHistoryBreakdown {
    pub key: String,
    #[serde(default)]
    pub label: Option<String>,
    pub requests: u64,
    pub credits: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageHistoryFreshness {
    pub unsettled_requests: u64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageHistory {
    pub from: String,
    pub to: String,
    pub granularity: String,
    pub totals: UsageHistoryTotals,
    pub periods: Vec<UsageHistoryPeriod>,
    pub by_workload: Vec<UsageHistoryBreakdown>,
    pub by_model: Vec<UsageHistoryBreakdown>,
    pub freshness: UsageHistoryFreshness,
}

fn usage_workload_label(key: &str) -> &str {
    USAGE_WORKLOAD_LABELS
        .iter()
        .find(|(id, _)| *id == key)
        .map(|(_, label)| *label)
        .unwrap_or(key)
}

pub fn parse_usage_history(body: &str) -> Result<UsageHistory, serde_json::Error> {
    serde_json::from_str(body)
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TurnSettlement {
    pub request_id: String,
    pub status: String,
    #[serde(default)]
    pub credits: Option<f64>,
}

enum TurnSettlementOutcome {
    Settled,
    Pending,
    Unavailable,
}

/// A page on the deployment this CLI talks to: a local or staging
/// `AGIWORKFORCE_API_BASE` gets its own pricing and billing pages, never
/// production's.
pub(crate) fn web_link(path: &str) -> String {
    let base = crate::app_server::account::managed_api_base()
        .unwrap_or_else(|| tier_cache::default_api_base().to_string());
    format!("{}{path}", base.trim_end_matches('/'))
}

pub fn recovery_link(href: &str) -> String {
    if href.starts_with("https://") {
        href.to_string()
    } else {
        web_link(href)
    }
}

pub fn recovery_sentence(href: &str) -> String {
    let url = web_link(href);
    match href {
        BILLING_PATH => format!("Add credits or fix billing at {url}."),
        PRICING_PATH => format!("Compare plans at {url}."),
        USAGE_SETTINGS_PATH => format!("See every usage window at {url}."),
        _ => format!("More options at {url}."),
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct UsageLimitContext {
    pub resets_in: Option<String>,
    pub resets_at: Option<String>,
    pub alternative_model: Option<String>,
}

fn limit_window_reset<'a>(usage: &'a AccountUsage, code: &str) -> Option<&'a str> {
    match code {
        "rolling_five_hour_limit_reached" => usage.session_reset_at.as_deref(),
        "rolling_weekly_limit_reached" => usage.weekly_reset_at.as_deref(),
        FLAGSHIP_LIMIT_CODE => usage.flagship_weekly_reset_at.as_deref(),
        "insufficient_credits"
        | "monthly_limit_exceeded"
        | "monthly_credit_limit_reached"
        | "model_exceeds_remaining_usage" => usage.usage_reset_at.as_deref(),
        "free_trial_token_budget_reached" => match &usage.program_stop {
            Some(stop) => stop.resets_at.as_deref(),
            None => usage.usage_reset_at.as_deref(),
        },
        _ => None,
    }
}

fn time_until(reset_at: &str, now: DateTime<Utc>) -> Option<String> {
    let seconds = DateTime::parse_from_rfc3339(reset_at)
        .ok()?
        .with_timezone(&Utc)
        .signed_duration_since(now)
        .num_seconds();
    (seconds > 0).then(|| fmt_duration(seconds))
}

pub fn usage_limit_context_from(
    usage: &AccountUsage,
    code: &str,
    now: DateTime<Utc>,
) -> UsageLimitContext {
    let alternative_model = if code == FLAGSHIP_LIMIT_CODE {
        tier_cache::parse_tier(usage.entitled_plan_tier())
            .and_then(|tier| crate::model_catalog::open_model_for_tier(&tier))
    } else {
        None
    };
    let reset_at = limit_window_reset(usage, code);
    let resets_in = reset_at.and_then(|reset_at| time_until(reset_at, now));
    UsageLimitContext {
        resets_at: resets_in.as_ref().and(reset_at).map(str::to_string),
        resets_in,
        alternative_model,
    }
}

pub async fn usage_limit_context(jwt: &str, code: &str) -> UsageLimitContext {
    match fetch_account_usage(jwt).await {
        Ok(usage) => usage_limit_context_from(&usage, code, Utc::now()),
        Err(_) => UsageLimitContext::default(),
    }
}

#[derive(Debug)]
pub enum UsageFetchError {
    /// 401, 402 and 403 all mean the cached tier no longer describes the
    /// account; 403 is shared, so `detail` carries the server's own sentence.
    EntitlementChanged {
        status: u16,
        detail: Option<String>,
    },
    Other(anyhow::Error),
}

impl UsageFetchError {
    pub fn entitlement(status: u16) -> UsageFetchError {
        UsageFetchError::EntitlementChanged {
            status,
            detail: None,
        }
    }
}

/// The `{ error: { code, message } }` body every API error carries. An empty or
/// unparseable body just means there is no detail to add.
fn entitlement_detail(body: &str) -> Option<String> {
    // A refused account reads with its heading and the page that resolves it,
    // not as the bare sentence a missing scope would also send.
    if let Some(refusal) = crate::account_refusal::AccountRefusal::from_api_body(body) {
        return Some(refusal.render());
    }
    let parsed: serde_json::Value = serde_json::from_str(body).ok()?;
    let message = parsed.get("error")?.get("message")?.as_str()?.trim();
    (!message.is_empty()).then(|| message.to_string())
}

impl std::fmt::Display for UsageFetchError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            UsageFetchError::EntitlementChanged {
                status: 401,
                detail,
            } => match detail {
                Some(detail) => write!(f, "{detail} Run `agi login`."),
                None => f.write_str("session expired, run `agi login`"),
            },
            UsageFetchError::EntitlementChanged {
                status: 402,
                detail,
            } => {
                let billing = web_link(BILLING_PATH);
                match detail {
                    Some(detail) => write!(f, "{detail} Settings > Billing: {billing}"),
                    None => write!(
                        f,
                        "your last payment did not go through. Update your payment method in Settings > Billing: {billing}"
                    ),
                }
            }
            UsageFetchError::EntitlementChanged {
                status: 403,
                detail,
            } => match detail {
                Some(detail) => f.write_str(detail),
                None => f.write_str("this account cannot read AGI Cloud usage"),
            },
            UsageFetchError::EntitlementChanged { status, .. } => write!(f, "HTTP {status}"),
            UsageFetchError::Other(error) => write!(f, "{error}"),
        }
    }
}

pub enum UsageMode {
    Managed(String),
    LocalOnly(std::borrow::Cow<'static, str>),
}

pub fn usage_mode() -> UsageMode {
    let cached_tier = tier_cache::read_tier_cache().map(|cached| cached.tier);
    match cached_tier {
        Some(UserTier::Byok) => {
            return UsageMode::LocalOnly(
                "this account runs on your own keys, so your provider bills what you use".into(),
            )
        }
        Some(UserTier::LocalOnly) => {
            return UsageMode::LocalOnly(
                "this account runs in Local Mode, so it has no AGI Cloud usage".into(),
            )
        }
        _ => {}
    }
    match tier_cache::load_jwt() {
        Some(jwt) if !jwt.is_empty() => UsageMode::Managed(jwt),
        _ => match tier_cache::grant_deployment_mismatch() {
            Some((signed_in, using)) => UsageMode::LocalOnly(
                crate::auth::other_deployment_message(&signed_in, &using).into(),
            ),
            None => UsageMode::LocalOnly(crate::cloud::CloudError::SignedOut.to_string().into()),
        },
    }
}

pub async fn fetch_account_usage(jwt: &str) -> Result<AccountUsage, UsageFetchError> {
    let context =
        tier_cache::ManagedRequestContext::for_token(jwt).map_err(UsageFetchError::Other)?;
    fetch_account_usage_for(&context).await
}

pub(crate) async fn fetch_account_usage_for(
    context: &tier_cache::ManagedRequestContext,
) -> Result<AccountUsage, UsageFetchError> {
    let body = fetch_account_body_for(context, USAGE_PATH).await?;
    let usage =
        parse_account_usage(&body).map_err(|e| UsageFetchError::Other(anyhow::anyhow!(e)))?;
    tier_cache::adopt_server_plan(context, usage.entitled_plan_tier());
    context.with_current(|| usage).ok_or_else(|| {
        UsageFetchError::Other(anyhow::anyhow!("Your AGI account changed; retry usage"))
    })
}

pub async fn fetch_turn_settlement(
    jwt: &str,
    request_id: &str,
) -> Result<TurnSettlement, UsageFetchError> {
    let path = format!("{USAGE_TURNS_PATH}{}", urlencoding::encode(request_id));
    let body = fetch_account_body(jwt, &path).await?;
    serde_json::from_str(&body).map_err(|e| UsageFetchError::Other(anyhow::anyhow!(e)))
}

async fn settle_turn_request(jwt: &str, request_id: &str) -> TurnSettlementOutcome {
    for delay_ms in TURN_SETTLEMENT_POLL_DELAYS_MS {
        if delay_ms > 0 {
            tokio::time::sleep(Duration::from_millis(delay_ms)).await;
        }
        match fetch_turn_settlement(jwt, request_id).await {
            Ok(settlement) if settlement.status == "settled" => {
                return TurnSettlementOutcome::Settled;
            }
            Ok(_) => continue,
            Err(_) => return TurnSettlementOutcome::Unavailable,
        }
    }
    TurnSettlementOutcome::Pending
}

/// The plan usage a Managed turn leaves behind, in percent of each window and
/// its reset (decision E52): a Managed session shows no credit or token
/// receipt. Waits for the turn's requests to settle so the share includes
/// this turn, then reads the account's usage once. `None` for a turn with no
/// Managed request, a Free account (which sees no meters), or a server that
/// could not be read.
pub async fn plan_usage_after_turn(request_ids: &[String]) -> Option<String> {
    if request_ids.is_empty() {
        return None;
    }
    let UsageMode::Managed(jwt) = usage_mode() else {
        return None;
    };
    let outcomes = futures_util::future::join_all(
        request_ids
            .iter()
            .map(|request_id| settle_turn_request(&jwt, request_id)),
    )
    .await;
    let unsettled = outcomes
        .iter()
        .any(|outcome| !matches!(outcome, TurnSettlementOutcome::Settled));
    let usage = fetch_account_usage(&jwt).await.ok()?;
    let brief = render_plan_usage_brief(&usage, Utc::now())?;
    Some(if unsettled {
        format!("{brief} (this turn may not be counted yet)")
    } else {
        brief
    })
}

/// One line of plan usage for a turn footer: the shortest window the plan has
/// with its reset, then the weekly share. `None` for a Free or unrecognised
/// plan, which shows no meter.
pub fn render_plan_usage_brief(usage: &AccountUsage, now: DateTime<Utc>) -> Option<String> {
    if !usage.is_metered() {
        return None;
    }
    let mut parts = Vec::new();
    if usage.has_window("session") {
        parts.push(format!(
            "current session {:.0}% used{}",
            usage.session_usage_percentage,
            reset_suffix(usage.session_reset_at.as_deref(), now)
        ));
        parts.push(format!("this week {:.0}%", usage.weekly_usage_percentage));
    } else {
        parts.push(format!(
            "this week {:.0}% used{}",
            usage.weekly_usage_percentage,
            reset_suffix(usage.weekly_reset_at.as_deref(), now)
        ));
    }
    Some(format!("Plan usage: {}", parts.join("; ")))
}

pub async fn fetch_usage_history(jwt: &str) -> Result<UsageHistory, UsageFetchError> {
    let body = fetch_account_body(jwt, USAGE_HISTORY_PATH).await?;
    parse_usage_history(&body).map_err(|e| UsageFetchError::Other(anyhow::anyhow!(e)))
}

async fn fetch_account_body(jwt: &str, path: &str) -> Result<String, UsageFetchError> {
    let context =
        tier_cache::ManagedRequestContext::for_token(jwt).map_err(UsageFetchError::Other)?;
    fetch_account_body_for(&context, path).await
}

async fn fetch_account_body_for(
    context: &tier_cache::ManagedRequestContext,
    path: &str,
) -> Result<String, UsageFetchError> {
    let jwt = context
        .jwt
        .as_deref()
        .ok_or_else(|| UsageFetchError::Other(anyhow::anyhow!("Your AGI account is signed out")))?;
    let base = &context.base;
    let client = reqwest::Client::builder()
        .timeout(USAGE_FETCH_TIMEOUT)
        .build()
        .map_err(|e| UsageFetchError::Other(anyhow::anyhow!("{e}")))?;

    let response = crate::cloud::handshake::apply(
        client
            .get(format!("{base}{path}"))
            .header("Authorization", format!("Bearer {jwt}"))
            .header("Accept", "application/json"),
    )
    .send()
    .await
    .map_err(|e| UsageFetchError::Other(anyhow::anyhow!("{e}")))?;

    let status = response.status().as_u16();
    if tier_cache::status_invalidates_tier(status) {
        context.invalidate_if_current_token();
        let detail = response
            .text()
            .await
            .ok()
            .as_deref()
            .and_then(entitlement_detail);
        return Err(UsageFetchError::EntitlementChanged { status, detail });
    }
    if !response.status().is_success() {
        return Err(UsageFetchError::Other(anyhow::anyhow!(
            "usage API returned HTTP {status}"
        )));
    }

    let body = response
        .text()
        .await
        .map_err(|e| UsageFetchError::Other(anyhow::anyhow!("{e}")))?;
    context.with_current(|| body).ok_or_else(|| {
        UsageFetchError::Other(anyhow::anyhow!("Your AGI account changed; retry usage"))
    })
}

/// The account section of a usage screen. A Free account's screen is the plan
/// and Upgrade only (D-2026-12-02-06), so the caller must not add meters or
/// credit figures of its own beside it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct AccountReport {
    /// The plan and its windows: what a usage screen leads with and keeps on
    /// screen.
    pub lines: Vec<String>,
    /// Requests by model and by day, for a screen with room for them. Kept
    /// apart so a small terminal never scrolls the plan windows off screen
    /// behind a month of request counts.
    pub history: Vec<String>,
    pub upgrade_only: bool,
}

impl AccountReport {
    /// Everything the plain `agi usage` command prints: the plan, then the
    /// history.
    pub fn full_lines(&self) -> Vec<String> {
        let mut lines = self.lines.clone();
        if !self.history.is_empty() {
            lines.push(String::new());
            lines.extend(self.history.iter().cloned());
        }
        lines
    }
}

impl AccountReport {
    /// A live account screen for a plan that is not Free.
    fn full(lines: Vec<String>) -> Self {
        Self {
            lines,
            history: Vec::new(),
            upgrade_only: false,
        }
    }

    /// The whole screen for a Free account: the plan and Upgrade, whatever
    /// else was asked or refused. A Free account never reads "Unavailable:
    /// Your key" or a session estimate on its usage screen.
    fn free_plan() -> Self {
        Self {
            lines: vec![
                "Account usage".to_string(),
                format!("  Plan: {}", plan_label("free")),
                format!("  Upgrade: {}", web_link(PRICING_PATH)),
            ],
            history: Vec::new(),
            upgrade_only: true,
        }
    }

    /// A screen for a lookup that did not happen or failed. A Free account
    /// still sees only its plan and Upgrade, so the last known tier decides.
    fn unavailable(lines: Vec<String>) -> Self {
        let known = tier_cache::last_known_tier();
        Self::unavailable_for(lines, known.as_ref())
    }

    fn unavailable_for(lines: Vec<String>, cached: Option<&UserTier>) -> Self {
        if cached == Some(&UserTier::Free) {
            return Self::free_plan();
        }
        Self::full(lines)
    }
}

/// Whether this machine last read the account as Free. A Free account sees no
/// credit figure anywhere (D-2026-12-02-06). The answer is the last plan read
/// however old, so it holds in a session that makes no managed call; an
/// account never read at all is not Free, since no figure is hidden on a
/// guess. Reads local state only.
pub fn cached_account_is_free() -> bool {
    tier_cache::last_known_tier() == Some(UserTier::Free)
}

pub async fn account_lines(
    privacy: crate::platform::runtime::session::PrivacyMode,
) -> Result<Vec<String>, crate::cloud::CloudError> {
    crate::cloud::CloudClient::admit(privacy)?;
    Ok(managed_account_report().await.full_lines())
}

async fn account_report_or_notice(
    privacy: crate::platform::runtime::session::PrivacyMode,
) -> AccountReport {
    match crate::cloud::CloudClient::admit(privacy) {
        Ok(()) => managed_account_report().await,
        // A Free account's screen is decided before the mode's refusal, from
        // the plan already on this machine; nothing is sent in a Your key or
        // Local session to learn it (see `report_for_refusal`).
        Err(refused) => report_for_refusal(&refused, cached_account_is_free()),
    }
}

/// The account section when the session's mode refuses the account lookup.
fn report_for_refusal(refused: &crate::cloud::CloudError, account_is_free: bool) -> AccountReport {
    if account_is_free {
        return AccountReport::free_plan();
    }
    AccountReport::unavailable(unavailable_lines(&refused.to_string()))
}

async fn managed_account_report() -> AccountReport {
    let jwt = match usage_mode() {
        UsageMode::Managed(jwt) => jwt,
        UsageMode::LocalOnly(reason) => {
            return AccountReport::unavailable(unavailable_lines(&reason))
        }
    };
    let (usage, history) = tokio::join!(fetch_account_usage(&jwt), fetch_usage_history(&jwt));
    let cached = tier_cache::read_tier_cache().map(|cached| cached.tier);
    report_from_fetches(usage, history, Utc::now(), cached.as_ref())
}

/// The report for the two lookups. A failed account lookup falls back to the
/// cached tier, so a Free account never sees more than its plan and Upgrade.
fn report_from_fetches(
    usage: Result<AccountUsage, UsageFetchError>,
    history: Result<UsageHistory, UsageFetchError>,
    now: DateTime<Utc>,
    cached: Option<&UserTier>,
) -> AccountReport {
    let usage = match usage {
        Ok(usage) => usage,
        Err(error) => {
            return AccountReport::unavailable_for(unavailable_lines(&error.to_string()), cached)
        }
    };
    let lines = render_account_usage(&usage, now);
    if usage.is_free() {
        return AccountReport {
            lines,
            history: Vec::new(),
            upgrade_only: true,
        };
    }
    if !usage.is_metered() {
        return AccountReport::full(lines);
    }
    let history = match history {
        Ok(history) => render_usage_history(&history),
        Err(error) => vec![format!("Usage history unavailable: {error}")],
    };
    AccountReport {
        history,
        ..AccountReport::full(lines)
    }
}

/// The TUI slash dispatcher is synchronous; an owned current-thread runtime
/// keeps this off whatever reactor the caller is already on.
pub fn account_report_blocking(
    privacy: crate::platform::runtime::session::PrivacyMode,
) -> AccountReport {
    std::thread::spawn(move || {
        let runtime = match tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        {
            Ok(runtime) => runtime,
            Err(error) => return AccountReport::unavailable(unavailable_lines(&error.to_string())),
        };
        runtime.block_on(account_report_or_notice(privacy))
    })
    .join()
    .unwrap_or_else(|_| {
        AccountReport::unavailable(unavailable_lines("the usage lookup thread stopped"))
    })
}

fn unavailable_lines(reason: &str) -> Vec<String> {
    vec![
        "Account usage".to_string(),
        format!("  Unavailable: {reason}"),
    ]
}

// The names every AGI app gives the plan's windows, from
// packages/contracts/types/src/usage-vocabulary.ts. A test below compares them.
const SESSION_LABEL: &str = "Current session";
const WEEKLY_LABEL: &str = "This week";
const WEEKLY_FLAGSHIP_LABEL: &str = "Proprietary models";
const PERIOD_LABEL: &str = "This billing period";

pub fn render_account_usage(usage: &AccountUsage, now: DateTime<Utc>) -> Vec<String> {
    let mut lines = vec![
        "Account usage".to_string(),
        format!("  Plan: {}", plan_label(usage.entitled_plan_tier())),
    ];

    lines.extend(subscription_lines(usage.subscription_status.as_deref()));

    // Free shows the plan and Upgrade only: no meters, no allowance, no history
    // (D-2026-12-02-06), like the web and VS Code Free usage screens. Credits
    // the person bought without a plan are theirs to see (D-2026-12-24-06).
    // A limit notice still names when usage resets (D-2026-12-01-06).
    if usage.is_free() {
        if let Some(stop) = &usage.program_stop {
            lines.push(format!("  {}", stop.message.trim()));
        }
        let pricing = web_link(PRICING_PATH);
        if !lines.iter().any(|line| line.contains(&pricing)) {
            lines.push(format!("  Upgrade: {pricing}"));
        }
        if let Some(purchased) = usage.purchased() {
            lines.extend(credits_on_free_lines(purchased));
        }
        return lines;
    }

    // An unrecognised plan key states the plan and no meter: it is never
    // guessed to be a paid plan.
    if !usage.is_metered() {
        return lines;
    }

    if usage.usage_allocation.as_deref() == Some("pending") {
        lines.push("  Allowance: not provisioned yet".to_string());
    }

    // A plan is stated as a share used and its reset, never in credits (owner
    // decision 2026-12-02); only the purchased balance is in credits.
    if usage.has_window("session") {
        lines.push(percent_line(
            SESSION_LABEL,
            usage.session_usage_percentage,
            usage.session_reset_at.as_deref(),
            now,
        ));
    }
    lines.push(percent_line(
        WEEKLY_LABEL,
        usage.weekly_usage_percentage,
        usage.weekly_reset_at.as_deref(),
        now,
    ));
    lines.push(percent_line(
        PERIOD_LABEL,
        usage.usage_percentage,
        usage.usage_reset_at.as_deref(),
        now,
    ));
    if usage.has_window("weeklyFlagship") {
        lines.push(percent_line(
            WEEKLY_FLAGSHIP_LABEL,
            usage.flagship_weekly_usage_percentage,
            usage.flagship_weekly_reset_at.as_deref(),
            now,
        ));
    }
    // Purchased credits are a balance the account holds, so they show only when
    // there is one; a Managed plan otherwise states usage in percent alone, with
    // no "0 credits" line and no line about what the server did not report
    // (decision E52).
    if let Some(purchased) = usage
        .purchased()
        .filter(|purchased| purchased.remaining.is_some_and(|remaining| remaining > 0.0))
    {
        lines.push(purchased_line(purchased));
    }

    if !usage.has_usage_remaining {
        lines.push("  No allowance remaining on this plan".to_string());
    }
    lines
}

fn plan_label(plan_tier: &str) -> String {
    tier_cache::parse_tier(plan_tier)
        .map(|tier| tier.label().to_string())
        .unwrap_or_else(|| plan_tier.to_string())
}

fn subscription_status_label(status: &str) -> String {
    match status {
        "trialing" => "trial".to_string(),
        other => other.replace('_', " "),
    }
}

fn subscription_lines(status: Option<&str>) -> Vec<String> {
    let Some(status) = status.map(str::trim).filter(|status| !status.is_empty()) else {
        return Vec::new();
    };
    let status = status.to_ascii_lowercase();
    if status == "none" {
        return Vec::new();
    }
    let mut lines = vec![format!(
        "  Subscription: {}",
        subscription_status_label(&status)
    )];
    if ENTITLED_SUBSCRIPTION_STATUSES.contains(&status.as_str()) {
        return lines;
    }
    if PAYMENT_FAILED_SUBSCRIPTION_STATUSES.contains(&status.as_str()) {
        lines.push(format!(
            "  Your last payment did not go through, so this subscription is {}. Until it is settled this account is on Free, and plan features and purchased credits are paused.",
            subscription_status_label(&status)
        ));
        lines.push(format!(
            "  Update your payment method in Settings > Billing: {}",
            web_link(BILLING_PATH)
        ));
    } else if status == "paused" {
        lines.push("  While the subscription is paused this account runs on Free.".to_string());
        lines.push(format!("  Resume it at {}", web_link(BILLING_PATH)));
    } else {
        lines.push("  This subscription has ended, so this account runs on Free.".to_string());
        lines.push(format!("  Choose a plan at {}", web_link(PRICING_PATH)));
    }
    lines
}

fn percent_line(
    label: &str,
    percentage: f64,
    reset_at: Option<&str>,
    now: DateTime<Utc>,
) -> String {
    format!(
        "  {label}: {percentage:.0}% used{}",
        reset_suffix(reset_at, now)
    )
}

/// What credits bought without a plan are worth here: the balance, what it does
/// now, and that it does not open Cloud in the CLI.
fn credits_on_free_lines(purchased: &PurchasedCredits) -> Vec<String> {
    let Some(remaining) = purchased.remaining.filter(|remaining| *remaining > 0.0) else {
        return Vec::new();
    };
    let state = if purchased.on_hold {
        "On hold while a purchase is checked, so they pay for nothing now."
    } else if purchased.pays_on_free {
        "They pay for what Free does not include. Cloud in the CLI and VS Code needs Premium or higher."
    } else if purchased.self_serve && !purchased.overage_enabled {
        "Turned off, so they pay for nothing now. Turn them on in Billing."
    } else {
        return Vec::new();
    };
    vec![
        format!("  Purchased credits: {}", format_credits(remaining)),
        format!("  {state}"),
        format!(
            "  Buy or manage credits in your browser: {}",
            web_link(BILLING_PATH)
        ),
    ]
}

fn purchased_line(purchased: &PurchasedCredits) -> String {
    let balance = match purchased.remaining {
        Some(remaining) => format_credits(remaining),
        None => "unknown".to_string(),
    };
    let overage = if purchased.overage_enabled {
        "overage on"
    } else {
        "overage off"
    };
    format!("  Purchased credits: {balance}, {overage}")
}

fn reset_suffix(reset_at: Option<&str>, now: DateTime<Utc>) -> String {
    let Some(reset_at) = reset_at else {
        return String::new();
    };
    match DateTime::parse_from_rfc3339(reset_at) {
        Ok(parsed) => {
            let seconds = parsed
                .with_timezone(&Utc)
                .signed_duration_since(now)
                .num_seconds();
            if seconds <= 0 {
                ", resetting now".to_string()
            } else {
                format!(", resets in {}", fmt_duration(seconds))
            }
        }
        Err(_) => format!(", resets {reset_at}"),
    }
}

fn fmt_duration(total_seconds: i64) -> String {
    let days = total_seconds / 86_400;
    let hours = (total_seconds % 86_400) / 3_600;
    let minutes = (total_seconds % 3_600) / 60;
    if days > 0 {
        format!("{days}d {hours}h")
    } else if hours > 0 {
        format!("{hours}h {minutes}m")
    } else {
        format!("{}m", minutes.max(1))
    }
}

fn request_count(requests: u64) -> String {
    if requests == 1 {
        "1 request".to_string()
    } else {
        format!("{requests} requests")
    }
}

fn history_window_days(history: &UsageHistory) -> Option<i64> {
    let from = DateTime::parse_from_rfc3339(&history.from).ok()?;
    let to = DateTime::parse_from_rfc3339(&history.to).ok()?;
    let seconds = to.signed_duration_since(from).num_seconds();
    Some(((seconds + SECONDS_PER_DAY / 2) / SECONDS_PER_DAY).max(1))
}

fn history_period_heading(granularity: &str) -> &'static str {
    match granularity {
        "week" => "  By week (UTC):",
        "month" => "  By month (UTC):",
        _ => "  By day (UTC):",
    }
}

fn history_period_label(start: &str, granularity: &str) -> String {
    let Ok(parsed) = DateTime::parse_from_rfc3339(start) else {
        return start.to_string();
    };
    let start = parsed.with_timezone(&Utc);
    match granularity {
        "week" => format!("Week of {}", start.format("%Y-%m-%d")),
        "month" => start.format("%Y-%m").to_string(),
        _ => start.format("%Y-%m-%d").to_string(),
    }
}

/// Requests, with credits only where bought or given credits paid: a plan's
/// usage is never stated in credits (owner decision 2026-12-02), so a row the
/// plan covered says its requests alone.
fn requests_with_credits(credits: f64, requests: u64) -> String {
    if credits > 0.0 {
        format!("{}, {}", format_credits(credits), request_count(requests))
    } else {
        request_count(requests)
    }
}

pub fn render_usage_history(history: &UsageHistory) -> Vec<String> {
    let window = history_window_days(history)
        .map(|days| format!("last {days} {}", if days == 1 { "day" } else { "days" }))
        .unwrap_or_else(|| format!("{} to {}", history.from, history.to));
    let mut lines = vec![format!(
        "Usage history, {window}: {}",
        requests_with_credits(history.totals.credits, history.totals.requests)
    )];
    if history.by_model.is_empty() && history.by_workload.is_empty() && history.periods.is_empty() {
        lines.push("  No settled usage in this window".to_string());
    }
    if !history.by_workload.is_empty() {
        lines.push("  By product area:".to_string());
        lines.extend(history.by_workload.iter().map(|row| {
            format!(
                "    {}: {}",
                row.label
                    .as_deref()
                    .unwrap_or_else(|| usage_workload_label(&row.key)),
                requests_with_credits(row.credits, row.requests)
            )
        }));
    }
    if !history.by_model.is_empty() {
        lines.push("  By model:".to_string());
        lines.extend(
            history
                .by_model
                .iter()
                .take(HISTORY_MODEL_LIMIT)
                .map(|row| {
                    format!(
                        "    {}: {}",
                        row.label
                            .clone()
                            .unwrap_or_else(|| crate::model_catalog::display_name(&row.key)),
                        requests_with_credits(row.credits, row.requests)
                    )
                }),
        );
    }
    if !history.periods.is_empty() {
        lines.push(history_period_heading(&history.granularity).to_string());
        lines.extend(
            history
                .periods
                .iter()
                .rev()
                .take(HISTORY_PERIOD_LIMIT)
                .map(|period| {
                    format!(
                        "    {}: {}",
                        history_period_label(&period.start, &history.granularity),
                        requests_with_credits(period.credits, period.requests)
                    )
                }),
        );
    }
    if history.freshness.unsettled_requests > 0 {
        lines.push(format!(
            "  {} still settling, not counted yet",
            request_count(history.freshness.unsettled_requests)
        ));
    }
    lines
}

pub fn session_model_lines(breakdown: &[(String, f64)]) -> Vec<String> {
    if breakdown.is_empty() {
        return Vec::new();
    }
    let mut lines = vec!["By model:".to_string()];
    lines.extend(breakdown.iter().map(|(model, usd)| {
        format!(
            "  {}: {}",
            crate::model_catalog::display_name(model),
            format_usd_as_credits(*usd)
        )
    }));
    lines
}

#[derive(Debug, Clone, Default)]
pub struct SessionEstimate {
    pub turns: u32,
    pub input_tokens: u32,
    pub output_tokens: u32,
    pub cache_read_tokens: u32,
    pub cache_write_tokens: u32,
    pub estimated_cost_usd: f64,
    pub by_model: Vec<(String, f64)>,
    pub model: String,
}

pub fn render_session_estimate(estimate: &SessionEstimate) -> Vec<String> {
    let mut lines = vec![
        "Session estimate (this CLI session, priced locally, not the billed figure)".to_string(),
        format!("  turns: {}", estimate.turns),
        format!(
            "  tokens: {} in, {} out, {} cache read, {} cache write",
            estimate.input_tokens,
            estimate.output_tokens,
            estimate.cache_read_tokens,
            estimate.cache_write_tokens
        ),
        format!(
            "  estimated: {}",
            format_usd_as_credits(estimate.estimated_cost_usd)
        ),
    ];
    lines.extend(
        session_model_lines(&estimate.by_model)
            .into_iter()
            .map(|line| format!("  {line}")),
    );
    lines.push(format!("  model: {}", estimate.model));
    lines
}

pub async fn render_usage_report(
    privacy: crate::platform::runtime::session::PrivacyMode,
    estimate: &SessionEstimate,
) -> String {
    let account = account_report_or_notice(privacy).await;
    let upgrade_only = account.upgrade_only;
    let mut lines = account.full_lines();
    if upgrade_only {
        return lines.join("\n");
    }
    lines.push(String::new());
    lines.extend(render_session_estimate(estimate));
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_local_or_byok_session_never_reads_account_usage() {
        use crate::platform::runtime::session::PrivacyMode;
        for mode in [PrivacyMode::Local, PrivacyMode::Byok] {
            let refusal = crate::cloud::CloudError::NotManaged(mode).to_string();
            let refused = account_lines(mode)
                .await
                .expect_err("`agi usage` must be refused before any request");
            assert_eq!(refused.to_string(), refusal);

            let report = render_usage_report(mode, &SessionEstimate::default()).await;
            assert!(report.contains(&refusal), "{report}");

            let screen = account_report_blocking(mode);
            assert!(
                screen.lines.iter().any(|line| line.contains(&refusal)),
                "the usage screen must carry the refusal"
            );
            // `upgrade_only` follows the machine's cached tier here, so it is
            // pinned through `unavailable_for` instead of by this lookup.
        }
    }

    fn contract_fixture() -> &'static str {
        r#"{
            "plan_tier": "ultra",
            "usage_percentage": 42,
            "usage_reset_at": "2026-09-30T00:00:00.000Z",
            "has_usage_remaining": true,
            "period_start": "2026-09-01T00:00:00.000Z",
            "period_end": "2026-09-30T00:00:00.000Z",
            "subscription_status": "active",
            "session_usage_percentage": 5,
            "session_reset_at": "2026-09-13T15:00:00.000Z",
            "weekly_usage_percentage": 18,
            "weekly_reset_at": "2026-09-15T00:00:00.000Z",
            "flagship_weekly_usage_percentage": 3,
            "flagship_weekly_reset_at": "2026-09-15T00:00:00.000Z",
            "credit_balance_cents": 1250,
            "overage_enabled": true,
            "usage_allocation": "provisioned",
            "usage_windows": ["session", "weekly", "weeklyFlagship", "period"],
            "prepaid_credits": {
                "purchased": { "remaining": 120.5, "overage_enabled": true },
                "bonus": null,
                "purchase_expiry": null
            }
        }"#
    }

    fn fixture_now() -> DateTime<Utc> {
        DateTime::parse_from_rfc3339("2026-09-13T12:00:00Z")
            .expect("fixture clock must parse")
            .with_timezone(&Utc)
    }

    #[test]
    fn parses_every_contract_field_the_cli_prints() {
        let usage = parse_account_usage(contract_fixture()).expect("contract fixture must parse");
        assert_eq!(usage.plan_tier, "ultra");
        assert!(usage.has_usage_remaining);
        assert_eq!(usage.usage_allocation.as_deref(), Some("provisioned"));
        assert!(usage.credits.is_none());
        let purchased = usage
            .purchased()
            .expect("fixture states a purchased balance");
        assert_eq!(purchased.remaining, Some(120.5));
        assert!(purchased.overage_enabled);
    }

    #[test]
    fn renders_each_meter_as_a_share_used_never_in_credits() {
        let usage = parse_account_usage(contract_fixture()).expect("contract fixture must parse");
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert!(rendered.contains("Plan: Ultra"), "{rendered}");
        assert!(
            rendered.contains("Current session: 5% used, resets in 3h 0m"),
            "{rendered}"
        );
        assert!(
            rendered.contains("This week: 18% used, resets in 1d 12h"),
            "{rendered}"
        );
        assert!(
            rendered.contains("This billing period: 42% used"),
            "{rendered}"
        );
        assert!(
            rendered.contains("Proprietary models: 3% used"),
            "{rendered}"
        );
        assert!(
            rendered.contains("Purchased credits: 120.5 credits, overage on"),
            "{rendered}"
        );
        assert!(!rendered.contains("credits used"), "{rendered}");
    }

    #[test]
    fn an_older_server_is_read_for_its_windows_and_purchased_balance_only() {
        let body = r#"{
            "plan_tier": "premium",
            "usage_percentage": 20,
            "has_usage_remaining": true,
            "session_usage_percentage": 0,
            "weekly_usage_percentage": 10,
            "flagship_weekly_usage_percentage": 0,
            "credits": {
                "monthly": { "allowance": 2000, "used": 400, "remaining": 1600, "reset_at": null },
                "weekly": { "allowance": 500, "used": 50, "remaining": 450, "reset_at": null },
                "five_hour": null,
                "flagship_weekly": { "allowance": 250, "used": 0, "remaining": 250, "reset_at": null },
                "purchased": { "remaining": 80, "overage_enabled": false }
            }
        }"#;
        let usage = parse_account_usage(body).expect("an older summary must still parse");
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert!(!rendered.contains(SESSION_LABEL), "{rendered}");
        assert!(
            rendered.contains("Proprietary models: 0% used"),
            "{rendered}"
        );
        assert!(
            rendered.contains("Purchased credits: 80 credits"),
            "{rendered}"
        );
        assert!(
            !rendered.contains("2,000") && !rendered.contains("1,600"),
            "{rendered}"
        );
    }

    #[test]
    fn a_server_without_credits_falls_back_to_percentages() {
        let body = r#"{
            "plan_tier": "premium",
            "usage_percentage": 61,
            "usage_reset_at": null,
            "has_usage_remaining": true,
            "session_usage_percentage": 12,
            "session_reset_at": null,
            "weekly_usage_percentage": 30,
            "weekly_reset_at": null,
            "flagship_weekly_usage_percentage": 0,
            "flagship_weekly_reset_at": null
        }"#;
        let usage = parse_account_usage(body).expect("older summary must still parse");
        assert!(usage.credits.is_none());
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert!(
            rendered.contains("This billing period: 61% used"),
            "{rendered}"
        );
        assert!(!rendered.contains("not reported"), "{rendered}");
        assert!(!rendered.contains("credits"), "{rendered}");
    }

    #[test]
    fn a_paid_plan_with_no_purchased_balance_shows_no_credit_line() {
        let body = r#"{
            "plan_tier": "enterprise",
            "usage_percentage": 7,
            "has_usage_remaining": true,
            "session_usage_percentage": 20,
            "weekly_usage_percentage": 0,
            "credits": {
                "monthly": { "allowance": 10000, "used": 700, "remaining": 9300, "reset_at": null },
                "weekly": { "allowance": 2500, "used": 0, "remaining": 2500, "reset_at": null },
                "five_hour": { "allowance": 1250, "used": 250, "remaining": 1000, "reset_at": null },
                "flagship_weekly": null,
                "purchased": { "remaining": 0, "overage_enabled": false }
            }
        }"#;
        let usage = parse_account_usage(body).expect("summary parses");
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert!(
            rendered.contains("This billing period: 7% used"),
            "{rendered}"
        );
        assert!(!rendered.contains("credit"), "{rendered}");
    }

    fn free_usage(body_patch: impl FnOnce(&mut serde_json::Value)) -> AccountUsage {
        let mut body: serde_json::Value = serde_json::json!({
            "plan_tier": "free",
            "usage_percentage": 40,
            "usage_reset_at": "2026-09-30T00:00:00.000Z",
            "has_usage_remaining": true,
            "session_usage_percentage": 55,
            "session_reset_at": "2026-09-14T12:00:00.000Z",
            "weekly_usage_percentage": 20,
            "weekly_reset_at": "2026-09-15T00:00:00.000Z",
            "flagship_weekly_usage_percentage": 0,
            "usage_windows": ["session", "weekly", "period"],
            "prepaid_credits": {
                "purchased": { "remaining": 12.5, "overage_enabled": false },
                "bonus": null,
                "purchase_expiry": null
            }
        });
        body_patch(&mut body);
        parse_account_usage(&body.to_string()).expect("free fixture must parse")
    }

    #[test]
    fn a_free_account_sees_its_plan_and_upgrade_only() {
        let usage = free_usage(|_| {});
        assert!(usage.is_free());
        let lines = render_account_usage(&usage, fixture_now());
        assert_eq!(
            lines,
            vec![
                "Account usage".to_string(),
                "  Plan: Free".to_string(),
                format!("  Upgrade: {}", web_link(PRICING_PATH)),
            ]
        );
    }

    #[test]
    fn a_free_account_that_bought_credits_sees_the_balance_and_what_it_does_now() {
        let screen = |purchased: serde_json::Value| {
            let usage = free_usage(|body| {
                body["prepaid_credits"]["purchased"] = purchased;
            });
            render_account_usage(&usage, fixture_now()).join("\n")
        };
        let mut credits = serde_json::json!({
            "remaining": 1000, "overage_enabled": true, "self_serve": true, "pays_on_free": true,
        });
        let paying = screen(credits.clone());
        assert!(paying.contains("Plan: Free"), "{paying}");
        assert!(
            paying.contains("Purchased credits: 1,000 credits"),
            "{paying}"
        );
        assert!(
            paying.contains("pay for what Free does not include"),
            "{paying}"
        );
        assert!(paying.contains("needs Premium or higher"), "{paying}");
        assert!(paying.contains(&web_link(BILLING_PATH)), "{paying}");
        assert!(
            !paying.contains("% used") && !paying.contains("resets"),
            "{paying}"
        );

        credits["on_hold"] = serde_json::json!(true);
        assert!(screen(credits).contains("On hold"));
        let off =
            serde_json::json!({ "remaining": 5, "overage_enabled": false, "self_serve": true });
        assert!(screen(off).contains("Turned off"));
        let none = serde_json::json!({ "remaining": 0, "overage_enabled": true, "self_serve": true, "pays_on_free": true });
        assert!(!screen(none).contains("credits"));
    }

    #[test]
    fn a_free_account_sees_no_meter_credit_or_allowance_figure() {
        let usage = free_usage(|body| {
            body["has_usage_remaining"] = serde_json::json!(false);
            body["usage_allocation"] = serde_json::json!("pending");
        });
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        for forbidden in [
            SESSION_LABEL,
            WEEKLY_LABEL,
            WEEKLY_FLAGSHIP_LABEL,
            PERIOD_LABEL,
            "% used",
            "resets in",
            "credit",
            "Credits",
            "Add credits",
            "Allowance",
            "allowance",
        ] {
            assert!(!rendered.contains(forbidden), "{forbidden}: {rendered}");
        }
    }

    #[test]
    fn an_account_entitled_to_free_by_a_failed_payment_sees_upgrade_only_with_its_billing_fix() {
        let usage = free_usage(|body| {
            body["plan_tier"] = serde_json::json!("premium");
            body["effective_plan_tier"] = serde_json::json!("free");
            body["subscription_status"] = serde_json::json!("past_due");
        });
        assert!(usage.is_free());
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert!(rendered.contains("Plan: Free"), "{rendered}");
        assert!(
            rendered.contains(&format!(
                "Update your payment method in Settings > Billing: {}",
                web_link(BILLING_PATH)
            )),
            "{rendered}"
        );
        assert!(
            rendered.contains(&format!("Upgrade: {}", web_link(PRICING_PATH))),
            "{rendered}"
        );
        assert!(!rendered.contains("% used"), "{rendered}");
    }

    #[test]
    fn an_ended_subscription_names_the_pricing_page_once() {
        let usage = free_usage(|body| {
            body["subscription_status"] = serde_json::json!("canceled");
        });
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert_eq!(
            rendered.matches(&web_link(PRICING_PATH)).count(),
            1,
            "{rendered}"
        );
    }

    #[test]
    fn a_paid_plan_is_metered_and_never_read_as_free() {
        for tier in ["premium", "max", "ultra"] {
            let usage = free_usage(|body| body["plan_tier"] = serde_json::json!(tier));
            assert!(!usage.is_free(), "{tier}");
            let rendered = render_account_usage(&usage, fixture_now()).join("\n");
            assert!(
                rendered.contains("This week: 20% used"),
                "{tier}: {rendered}"
            );
            assert!(!rendered.contains("Upgrade:"), "{tier}: {rendered}");
        }
    }

    #[test]
    fn an_unrecognised_plan_is_neither_free_nor_metered() {
        let usage = free_usage(|body| body["plan_tier"] = serde_json::json!("not-a-plan"));
        assert!(!usage.is_free());
        let lines = render_account_usage(&usage, fixture_now());
        assert_eq!(
            lines,
            vec![
                "Account usage".to_string(),
                "  Plan: not-a-plan".to_string()
            ]
        );
    }

    #[test]
    fn an_older_server_ended_subscription_reads_as_free_not_metered() {
        let usage = free_usage(|body| {
            body["plan_tier"] = serde_json::json!("premium");
            body["subscription_status"] = serde_json::json!("canceled");
        });
        assert!(usage.effective_plan_tier.is_none());
        assert!(usage.is_free());
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert!(!rendered.contains("% used"), "{rendered}");
        assert_eq!(
            rendered.matches(&web_link(PRICING_PATH)).count(),
            1,
            "{rendered}"
        );
    }

    #[test]
    fn an_entitled_subscription_on_an_older_server_stays_metered() {
        for status in ["active", "trialing", "none"] {
            let usage = free_usage(|body| {
                body["plan_tier"] = serde_json::json!("premium");
                body["subscription_status"] = serde_json::json!(status);
            });
            assert!(!usage.is_free(), "{status}");
            assert!(usage.is_metered(), "{status}");
        }
    }

    fn unavailable() -> Result<AccountUsage, UsageFetchError> {
        Err(UsageFetchError::Other(anyhow::anyhow!("offline")))
    }

    fn no_history() -> Result<UsageHistory, UsageFetchError> {
        Err(UsageFetchError::Other(anyhow::anyhow!("offline")))
    }

    #[test]
    fn a_live_free_report_is_upgrade_only_and_skips_history() {
        let report = report_from_fetches(Ok(free_usage(|_| {})), no_history(), fixture_now(), None);
        assert!(report.upgrade_only);
        assert_eq!(report.lines.len(), 3, "{report:?}");
        assert!(!report.lines.join("\n").contains("history"), "{report:?}");
    }

    #[test]
    fn a_live_paid_report_is_not_upgrade_only_and_keeps_history() {
        let usage = free_usage(|body| body["plan_tier"] = serde_json::json!("premium"));
        let report = report_from_fetches(Ok(usage), no_history(), fixture_now(), None);
        assert!(!report.upgrade_only);
        let rendered = report.full_lines().join("\n");
        assert!(rendered.contains("This week: 20% used"), "{rendered}");
        assert!(rendered.contains("Usage history unavailable"), "{rendered}");
    }

    #[test]
    fn a_paid_reports_plan_windows_lead_and_the_history_stays_apart() {
        let usage = free_usage(|body| body["plan_tier"] = serde_json::json!("premium"));
        let report = report_from_fetches(Ok(usage), no_history(), fixture_now(), None);
        let plan = report.lines.join("\n");
        assert!(plan.contains("This week: 20% used"), "{plan}");
        assert!(!plan.contains("history"), "{plan}");
        assert_eq!(report.history, vec!["Usage history unavailable: offline"]);
        let all = report.full_lines();
        assert_eq!(all.len(), report.lines.len() + 1 + report.history.len());
        assert_eq!(all[report.lines.len()], "");
    }

    #[test]
    fn a_failed_lookup_for_a_cached_free_account_is_upgrade_only() {
        let report = report_from_fetches(
            unavailable(),
            no_history(),
            fixture_now(),
            Some(&UserTier::Free),
        );
        assert!(report.upgrade_only);
        assert!(
            report
                .lines
                .contains(&format!("  Upgrade: {}", web_link(PRICING_PATH))),
            "{report:?}"
        );
    }

    #[test]
    fn a_free_account_in_a_your_key_or_local_session_sees_its_plan_and_upgrade_only() {
        use crate::platform::runtime::session::PrivacyMode;
        for mode in [PrivacyMode::Byok, PrivacyMode::Local] {
            let refused = crate::cloud::CloudError::NotManaged(mode);
            let report = report_for_refusal(&refused, true);
            assert!(report.upgrade_only, "{mode:?}");
            assert_eq!(
                report.lines,
                vec![
                    "Account usage".to_string(),
                    "  Plan: Free".to_string(),
                    format!("  Upgrade: {}", web_link(PRICING_PATH)),
                ],
                "{mode:?}"
            );
            let screen = report.lines.join("\n");
            assert!(!screen.contains("Unavailable"), "{screen}");
            assert!(!screen.contains("Your key"), "{screen}");
            assert!(!screen.to_lowercase().contains("credit"), "{screen}");
        }
    }

    #[test]
    fn a_non_free_account_in_a_your_key_session_still_reads_the_refusal() {
        use crate::platform::runtime::session::PrivacyMode;
        let refused = crate::cloud::CloudError::NotManaged(PrivacyMode::Byok);
        let report = report_for_refusal(&refused, false);
        assert!(!report.upgrade_only);
        assert!(
            report.lines.join("\n").contains(&refused.to_string()),
            "{report:?}"
        );
    }

    #[test]
    fn a_cached_free_plan_replaces_any_refusal_lines() {
        let report = AccountReport::unavailable_for(
            unavailable_lines("Your key: nothing is sent to your AGI Cloud account"),
            Some(&UserTier::Free),
        );
        assert_eq!(report, AccountReport::free_plan());
    }

    #[test]
    fn a_refusal_for_a_non_free_account_is_not_an_upgrade_only_screen() {
        let refusal = unavailable_lines("Local mode never reads the account");
        for cached in [None, Some(&UserTier::Max)] {
            let report = AccountReport::unavailable_for(refusal.clone(), cached);
            assert!(!report.upgrade_only, "{cached:?}");
            assert_eq!(report.lines, refusal);
        }
    }

    #[test]
    fn a_failed_lookup_for_a_paid_or_unknown_account_is_not_upgrade_only() {
        for cached in [None, Some(&UserTier::Premium)] {
            let report = report_from_fetches(unavailable(), no_history(), fixture_now(), cached);
            assert!(!report.upgrade_only, "{cached:?}");
            assert!(!report.lines.join("\n").contains("Upgrade:"), "{report:?}");
        }
    }

    #[test]
    fn a_free_limit_notice_still_names_when_usage_resets() {
        let usage = free_usage(|_| {});
        let context =
            usage_limit_context_from(&usage, "rolling_weekly_limit_reached", fixture_now());
        assert_eq!(context.resets_in.as_deref(), Some("1d 12h"));
    }

    fn free_paused_for_everyone() -> AccountUsage {
        free_usage(|body| {
            body["has_usage_remaining"] = serde_json::json!(false);
            body["program_stop"] = serde_json::json!({
                "reason": "public_budget_exhausted",
                "message": "Free cloud usage has reached today's shared limit and is paused until Sep 14, 2026, 00:00 UTC. Upgrade to keep going.",
                "resets_at": "2026-09-14T00:00:00.000Z",
            });
        })
    }

    #[test]
    fn a_free_account_reads_that_free_is_paused_for_everyone() {
        let lines = render_account_usage(&free_paused_for_everyone(), fixture_now());
        assert_eq!(
            lines,
            vec![
                "Account usage".to_string(),
                "  Plan: Free".to_string(),
                "  Free cloud usage has reached today's shared limit and is paused until Sep 14, 2026, 00:00 UTC. Upgrade to keep going.".to_string(),
                format!("  Upgrade: {}", web_link(PRICING_PATH)),
            ]
        );
    }

    #[test]
    fn a_refusal_for_a_shared_stop_names_when_the_stop_lifts() {
        let code = "free_trial_token_budget_reached";
        let context = usage_limit_context_from(&free_paused_for_everyone(), code, fixture_now());
        assert_eq!(context.resets_in.as_deref(), Some("12h 0m"));

        let mut without_end = free_paused_for_everyone();
        without_end.program_stop.as_mut().expect("stop").resets_at = None;
        let context = usage_limit_context_from(&without_end, code, fixture_now());
        assert_eq!(context.resets_in, None);
    }

    #[test]
    fn a_program_stop_that_cannot_be_read_never_hides_the_plan() {
        for stop in [
            serde_json::json!(null),
            serde_json::json!("paused"),
            serde_json::json!({ "message": " " }),
        ] {
            let usage = free_usage(|body| body["program_stop"] = stop);
            assert_eq!(usage.program_stop, None);
        }
    }

    #[test]
    fn an_exhausted_plan_says_so() {
        let usage = AccountUsage {
            plan_tier: "premium".to_string(),
            effective_plan_tier: None,
            usage_percentage: 100.0,
            has_usage_remaining: false,
            usage_reset_at: None,
            session_usage_percentage: 100.0,
            session_reset_at: None,
            weekly_usage_percentage: 100.0,
            weekly_reset_at: None,
            flagship_weekly_usage_percentage: 0.0,
            flagship_weekly_reset_at: None,
            subscription_status: None,
            usage_allocation: None,
            credits: None,
            prepaid_credits: None,
            usage_windows: None,
            program_stop: None,
        };
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert!(rendered.contains("No allowance remaining"), "{rendered}");
    }

    #[test]
    fn a_pending_allocation_is_not_reported_as_spent() {
        let mut usage =
            parse_account_usage(contract_fixture()).expect("contract fixture must parse");
        usage.usage_allocation = Some("pending".to_string());
        let rendered = render_account_usage(&usage, fixture_now()).join("\n");
        assert!(
            rendered.contains("Allowance: not provisioned yet"),
            "{rendered}"
        );
    }

    #[test]
    fn a_malformed_summary_is_an_error_not_a_zero_allowance() {
        assert!(parse_account_usage(r#"{"plan_tier":"premium"}"#).is_err());
        assert!(parse_account_usage("not json").is_err());
    }

    #[test]
    fn session_estimate_is_labelled_as_an_estimate() {
        let rendered = render_session_estimate(&SessionEstimate {
            turns: 3,
            input_tokens: 1_200,
            output_tokens: 340,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
            estimated_cost_usd: 0.0125,
            by_model: Vec::new(),
            model: "fixture-model".to_string(),
        })
        .join("\n");
        assert!(rendered.contains("estimate"), "{rendered}");
        assert!(rendered.contains("not the billed figure"), "{rendered}");
    }

    #[test]
    fn a_usage_read_adopts_the_server_plan_over_a_stale_cached_tier() {
        let usage = parse_account_usage(contract_fixture()).expect("contract fixture must parse");
        assert_eq!(
            tier_cache::tier_to_adopt(&usage.plan_tier, Some(&UserTier::Premium)),
            Some(UserTier::Ultra)
        );
        assert_eq!(
            tier_cache::tier_to_adopt(&usage.plan_tier, Some(&UserTier::Ultra)),
            None
        );
    }

    #[test]
    fn a_plan_without_a_session_window_shows_none() {
        let mut body: serde_json::Value =
            serde_json::from_str(contract_fixture()).expect("contract fixture must parse");
        body["usage_windows"] = serde_json::json!(["weekly", "weeklyFlagship", "period"]);
        let usage = parse_account_usage(&body.to_string()).expect("window list is valid");
        let lines = render_account_usage(&usage, fixture_now());
        assert!(!lines.iter().any(|line| line.contains(SESSION_LABEL)));
        assert!(lines.iter().any(|line| line.contains(WEEKLY_LABEL)));
        assert!(lines.iter().any(|line| line.contains(PERIOD_LABEL)));
    }

    #[test]
    fn entitlement_answers_invalidate_the_tier_and_explain_themselves() {
        for status in [401, 402, 403] {
            assert!(tier_cache::status_invalidates_tier(status));
            let message = UsageFetchError::entitlement(status).to_string();
            assert!(!message.is_empty(), "HTTP {status} must explain itself");
            assert_eq!(unavailable_lines(&message).len(), 2);
        }
        assert!(!tier_cache::status_invalidates_tier(500));
    }

    #[test]
    fn a_suspended_account_reads_its_heading_and_page_not_a_bare_sentence() {
        let body = r#"{"error":{"code":"ACCOUNT_UNAVAILABLE","message":"Your account has been suspended.","details":{"reason":"suspended","recoveryPath":"/appeal"}}}"#;
        let shown = UsageFetchError::EntitlementChanged {
            status: 403,
            detail: entitlement_detail(body),
        }
        .to_string();
        assert!(shown.starts_with("This account is suspended\nYour account has been suspended.\nAppeal this suspension: "), "{shown}");
        assert!(!shown.contains("agi login"), "{shown}");
    }

    /// A revoked account and a missing scope both answer 403, so the server's
    /// sentence has to reach the user instead of one fixed guess.
    #[test]
    fn a_revoked_account_keeps_its_own_explanation() {
        let revoked = entitlement_detail(
            r#"{"error":{"code":"FORBIDDEN","message":"Your account has been suspended. Please contact support."},"requestId":"r1"}"#,
        );
        let message = UsageFetchError::EntitlementChanged {
            status: 403,
            detail: revoked,
        }
        .to_string();
        assert_eq!(
            message,
            "Your account has been suspended. Please contact support."
        );

        let deleted = entitlement_detail(
            r#"{"error":{"code":"FORBIDDEN","message":"This account has been deleted."}}"#,
        );
        assert_eq!(
            UsageFetchError::EntitlementChanged {
                status: 403,
                detail: deleted,
            }
            .to_string(),
            "This account has been deleted."
        );

        assert_ne!(
            UsageFetchError::entitlement(403).to_string(),
            "Your account has been suspended. Please contact support."
        );
    }

    #[test]
    fn a_body_with_no_error_message_adds_no_detail() {
        assert_eq!(entitlement_detail(""), None);
        assert_eq!(entitlement_detail("<html>502</html>"), None);
        assert_eq!(
            entitlement_detail(r#"{"error":{"code":"FORBIDDEN"}}"#),
            None
        );
        assert_eq!(entitlement_detail(r#"{"error":{"message":"  "}}"#), None);
    }

    #[test]
    fn a_refusing_window_states_its_own_reset() {
        let usage = parse_account_usage(contract_fixture()).expect("contract fixture must parse");
        for (code, resets_in) in [
            ("rolling_five_hour_limit_reached", "3h 0m"),
            ("rolling_weekly_limit_reached", "1d 12h"),
            ("flagship_weekly_limit_reached", "1d 12h"),
            ("monthly_credit_limit_reached", "16d 12h"),
            ("insufficient_credits", "16d 12h"),
            ("free_trial_token_budget_reached", "16d 12h"),
        ] {
            assert_eq!(
                usage_limit_context_from(&usage, code, fixture_now())
                    .resets_in
                    .as_deref(),
                Some(resets_in),
                "{code}"
            );
        }
        assert_eq!(
            usage_limit_context_from(&usage, "plan_upgrade_required", fixture_now()),
            UsageLimitContext::default(),
            "a capability the plan lacks has no window to reset"
        );
    }

    #[test]
    fn a_reset_is_read_from_the_percentage_fields() {
        let mut usage =
            parse_account_usage(contract_fixture()).expect("contract fixture must parse");
        usage.session_reset_at = Some("2026-09-13T12:45:00Z".to_string());
        assert_eq!(
            usage_limit_context_from(&usage, "rolling_five_hour_limit_reached", fixture_now())
                .resets_in
                .as_deref(),
            Some("45m")
        );
        usage.session_reset_at = Some("2026-09-13T11:00:00Z".to_string());
        assert_eq!(
            usage_limit_context_from(&usage, "rolling_five_hour_limit_reached", fixture_now())
                .resets_in,
            None,
            "a window that already reset promises no wait"
        );
    }

    #[test]
    fn only_the_proprietary_share_limit_names_an_open_model_the_plan_includes() {
        let usage = parse_account_usage(contract_fixture()).expect("contract fixture must parse");
        let flagship =
            usage_limit_context_from(&usage, "flagship_weekly_limit_reached", fixture_now());
        let model = flagship
            .alternative_model
            .expect("an Ultra plan includes an open model");
        assert_eq!(
            Some(model.as_str()),
            crate::model_catalog::open_model_for_tier(&UserTier::Ultra).as_deref()
        );
        assert!(crate::model_catalog::can_access_model_for_tier(
            &model,
            &UserTier::Ultra
        ));
        assert!(
            crate::model_catalog::is_open_weight(&model),
            "{model} is not an open model"
        );

        for code in [
            "rolling_five_hour_limit_reached",
            "rolling_weekly_limit_reached",
            "monthly_credit_limit_reached",
        ] {
            assert_eq!(
                usage_limit_context_from(&usage, code, fixture_now()).alternative_model,
                None,
                "{code}: a standard model spends the same window"
            );
        }
    }

    #[tokio::test]
    async fn a_turn_with_no_managed_request_reports_no_plan_usage() {
        assert_eq!(plan_usage_after_turn(&[]).await, None);
    }

    fn paid_usage(session_window: bool) -> AccountUsage {
        let windows = if session_window {
            r#"["session", "weekly", "monthly"]"#
        } else {
            r#"["weekly", "monthly"]"#
        };
        parse_account_usage(&format!(
            r#"{{
                "plan_tier": "pro",
                "usage_percentage": 7,
                "usage_reset_at": null,
                "has_usage_remaining": true,
                "session_usage_percentage": 21,
                "session_reset_at": "2026-12-12T03:00:00Z",
                "weekly_usage_percentage": 3,
                "weekly_reset_at": "2026-12-15T00:00:00Z",
                "usage_windows": {windows}
            }}"#
        ))
        .expect("usage parses")
    }

    #[test]
    fn a_plan_window_has_the_same_name_here_as_in_every_other_app() {
        let vocabulary = include_str!("../../../packages/contracts/types/src/usage-vocabulary.ts");
        for label in [
            SESSION_LABEL,
            WEEKLY_LABEL,
            WEEKLY_FLAGSHIP_LABEL,
            PERIOD_LABEL,
        ] {
            assert!(
                vocabulary.contains(&format!("label: '{label}'")),
                "{label} is not a name in usage-vocabulary.ts"
            );
        }
    }

    #[test]
    fn a_managed_turn_footer_states_plan_usage_in_percent_and_no_credits() {
        let now = DateTime::parse_from_rfc3339("2026-12-12T01:00:00Z")
            .expect("time")
            .with_timezone(&Utc);
        let brief =
            render_plan_usage_brief(&paid_usage(true), now).expect("a paid plan has a meter");
        assert_eq!(
            brief,
            "Plan usage: current session 21% used, resets in 2h 0m; this week 3%"
        );
        assert!(!brief.contains("credit"), "{brief}");
        let weekly_only = render_plan_usage_brief(&paid_usage(false), now).expect("meter");
        assert!(
            weekly_only.starts_with("Plan usage: this week 3% used, resets in "),
            "{weekly_only}"
        );
    }

    fn history_fixture() -> &'static str {
        r#"{
            "userId": "user_fixture",
            "from": "2026-08-28T00:00:00.000Z",
            "to": "2026-09-27T00:00:00.000Z",
            "granularity": "day",
            "totals": { "requests": 42, "inputTokens": 910000, "outputTokens": 120000, "credits": 1234.5 },
            "periods": [
                { "start": "2026-09-17T00:00:00.000Z", "requests": 1, "credits": 0.5 },
                { "start": "2026-09-18T00:00:00.000Z", "requests": 2, "credits": 1 },
                { "start": "2026-09-19T00:00:00.000Z", "requests": 3, "credits": 2 },
                { "start": "2026-09-20T00:00:00.000Z", "requests": 4, "credits": 3 },
                { "start": "2026-09-21T00:00:00.000Z", "requests": 5, "credits": 4 },
                { "start": "2026-09-22T00:00:00.000Z", "requests": 6, "credits": 5 },
                { "start": "2026-09-23T00:00:00.000Z", "requests": 7, "credits": 6 },
                { "start": "2026-09-24T00:00:00.000Z", "requests": 8, "credits": 7 }
            ],
            "byWorkload": [
                { "key": "chat", "label": null, "requests": 30, "inputTokens": 1, "outputTokens": 1, "credits": 1000 },
                { "key": "work", "label": null, "requests": 10, "inputTokens": 1, "outputTokens": 1, "credits": 200.5 },
                { "key": "unknown", "label": null, "requests": 1, "inputTokens": 1, "outputTokens": 1, "credits": 30 },
                { "key": "sheets", "label": "Spreadsheets", "requests": 1, "inputTokens": 1, "outputTokens": 1, "credits": 4 }
            ],
            "byModel": [
                { "key": "fixture-unlisted-model", "label": null, "requests": 40, "inputTokens": 1, "outputTokens": 1, "credits": 1200 },
                { "key": "fixture-labelled-model", "label": "Fixture Model", "requests": 2, "inputTokens": 1, "outputTokens": 1, "credits": 34.5 }
            ],
            "byProject": [
                { "key": "proj_fixture", "label": "Launch", "requests": 12, "inputTokens": 1, "outputTokens": 1, "credits": 500 }
            ],
            "freshness": { "asOf": "2026-09-27T00:00:00.000Z", "latestActivityAt": null, "unsettledRequests": 3 }
        }"#
    }

    #[test]
    fn parses_the_usage_history_body_the_server_sends() {
        let history = parse_usage_history(history_fixture()).expect("server history must parse");
        assert_eq!(history.totals.credits, 1_234.5);
        assert_eq!(history.periods.len(), 8);
        assert_eq!(history.by_workload.len(), 4);
        assert_eq!(history.by_model[1].label.as_deref(), Some("Fixture Model"));
        assert_eq!(history.freshness.unsettled_requests, 3);
        assert!(parse_usage_history(r#"{"from":"x","to":"y"}"#).is_err());
    }

    #[test]
    fn usage_history_is_broken_down_by_product_area_and_model_in_credits() {
        let history = parse_usage_history(history_fixture()).expect("server history must parse");
        let lines = render_usage_history(&history);
        assert_eq!(
            lines[..10],
            [
                "Usage history, last 30 days: 1,234.5 credits, 42 requests",
                "  By product area:",
                "    Chat: 1,000 credits, 30 requests",
                "    Tasks: 200.5 credits, 10 requests",
                "    Other: 30 credits, 1 request",
                "    Spreadsheets: 4 credits, 1 request",
                "  By model:",
                "    fixture-unlisted-model: 1,200 credits, 40 requests",
                "    Fixture Model: 34.5 credits, 2 requests",
                "  By day (UTC):",
            ]
        );
        assert_eq!(lines[10], "    2026-09-24: 7 credits, 8 requests");
        assert_eq!(
            lines[10..17].last().map(String::as_str),
            Some("    2026-09-18: 1 credit, 2 requests"),
            "newest seven days first"
        );
        assert_eq!(
            lines.last().map(String::as_str),
            Some("  3 requests still settling, not counted yet")
        );
        assert_eq!(lines.len(), 18);
        assert!(lines.iter().all(|line| !line.contains('$')), "{lines:?}");
    }

    #[test]
    fn a_weekly_or_monthly_history_labels_its_periods_by_that_window() {
        let mut history =
            parse_usage_history(history_fixture()).expect("server history must parse");
        history.periods.truncate(1);
        history.granularity = "week".to_string();
        let weekly = render_usage_history(&history);
        assert!(
            weekly.contains(&"  By week (UTC):".to_string()),
            "{weekly:?}"
        );
        assert!(
            weekly.contains(&"    Week of 2026-09-17: 0.5 credits, 1 request".to_string()),
            "{weekly:?}"
        );
        history.granularity = "month".to_string();
        let monthly = render_usage_history(&history);
        assert!(
            monthly.contains(&"  By month (UTC):".to_string()),
            "{monthly:?}"
        );
        assert!(
            monthly.contains(&"    2026-09: 0.5 credits, 1 request".to_string()),
            "{monthly:?}"
        );
    }

    #[test]
    fn usage_the_plan_covered_states_requests_alone_and_never_credits() {
        let mut history =
            parse_usage_history(history_fixture()).expect("server history must parse");
        history.totals.credits = 0.0;
        for row in history
            .by_workload
            .iter_mut()
            .chain(history.by_model.iter_mut())
        {
            row.credits = 0.0;
        }
        for period in &mut history.periods {
            period.credits = 0.0;
        }
        let lines = render_usage_history(&history);
        assert_eq!(lines[0], "Usage history, last 30 days: 42 requests");
        assert_eq!(lines[2], "    Chat: 30 requests");
        assert!(
            lines.iter().all(|line| !line.contains("credit")),
            "{lines:?}"
        );
    }

    #[test]
    fn an_empty_history_says_nothing_has_settled() {
        let mut history =
            parse_usage_history(history_fixture()).expect("server history must parse");
        history.totals.credits = 0.0;
        history.totals.requests = 0;
        history.periods.clear();
        history.by_workload.clear();
        history.by_model.clear();
        history.freshness.unsettled_requests = 0;
        assert_eq!(
            render_usage_history(&history),
            [
                "Usage history, last 30 days: 0 requests",
                "  No settled usage in this window",
            ]
        );
    }

    #[test]
    fn the_session_estimate_is_stated_in_credits() {
        let rendered = render_session_estimate(&SessionEstimate {
            turns: 2,
            input_tokens: 1_000,
            output_tokens: 200,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
            estimated_cost_usd: 0.0125,
            by_model: vec![("fixture-unlisted-model".to_string(), 0.0125)],
            model: "fixture-unlisted-model".to_string(),
        });
        assert!(
            rendered.contains(&"  estimated: 2.5 credits".to_string()),
            "{rendered:?}"
        );
        assert!(
            rendered.contains(&"    fixture-unlisted-model: 2.5 credits".to_string()),
            "{rendered:?}"
        );
        assert!(
            rendered.iter().all(|line| !line.contains('$')),
            "{rendered:?}"
        );
    }

    #[test]
    fn a_failed_payment_is_worded_like_billing_and_points_at_settings() {
        let mut usage =
            parse_account_usage(contract_fixture()).expect("contract fixture must parse");
        usage.subscription_status = Some("past_due".to_string());
        let rendered = render_account_usage(&usage, fixture_now());
        let billing = web_link(BILLING_PATH);
        assert_eq!(rendered[2], "  Subscription: past due");
        assert_eq!(
            rendered[3],
            "  Your last payment did not go through, so this subscription is past due. Until it is settled this account is on Free, and plan features and purchased credits are paused."
        );
        assert_eq!(
            rendered[4],
            format!("  Update your payment method in Settings > Billing: {billing}")
        );
        assert_eq!(
            UsageFetchError::entitlement(402).to_string(),
            format!(
                "your last payment did not go through. Update your payment method in Settings > Billing: {billing}"
            )
        );
    }

    #[test]
    fn reset_suffix_handles_a_past_and_unparseable_timestamp() {
        assert_eq!(
            reset_suffix(Some("2026-09-13T11:00:00Z"), fixture_now()),
            ", resetting now"
        );
        assert_eq!(
            reset_suffix(Some("tomorrow"), fixture_now()),
            ", resets tomorrow"
        );
        assert_eq!(reset_suffix(None, fixture_now()), "");
    }
}
