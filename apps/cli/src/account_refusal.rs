//! What a locked, recovering, suspended or deleted AGI account is told.
//!
//! The server refuses such an account with a 403 on every route, and the 403
//! carries one sentence. A person needs three things: what happened, in words
//! that read the same on every surface, the sentence the server chose, and the
//! page where it is resolved. The words and the choice of page are the shared
//! contract in `packages/contracts/cloud-contracts` (`account-standing.ts`);
//! this module is the CLI's copy of them, held to the contract by a test.
//!
//! Two bodies carry the refusal. The API and chat routes send
//! `{ error: { code, message, details: { reason, recoveryPath } } }` with a
//! path on the web app. The device routes send
//! `{ error: "account_unavailable", error_description, recovery_url }` with an
//! absolute address and no reason of their own (an optional `reason` is read
//! when a deployment sends one).

use agiworkforce_llm::AccountRefusalNotice;

/// Why the server refused the account. A reason this build does not know is
/// kept as `None` and read with the unrecognised notice, never guessed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DenialReason {
    Locked,
    Recovery,
    Suspended,
    Deleted,
}

/// A heading and the control that resolves it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Notice {
    pub title: &'static str,
    pub action: &'static str,
}

impl DenialReason {
    pub const ALL: [DenialReason; 4] = [
        DenialReason::Locked,
        DenialReason::Recovery,
        DenialReason::Suspended,
        DenialReason::Deleted,
    ];

    /// The spelling the server sends.
    pub fn wire(self) -> &'static str {
        match self {
            DenialReason::Locked => "locked",
            DenialReason::Recovery => "recovery",
            DenialReason::Suspended => "suspended",
            DenialReason::Deleted => "deleted",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|reason| reason.wire() == raw)
    }

    pub fn notice(self) -> Notice {
        match self {
            DenialReason::Locked => Notice {
                title: "This account is locked",
                action: "Reset your password",
            },
            DenialReason::Recovery => Notice {
                title: "Finish recovering this account",
                action: "Continue recovery",
            },
            DenialReason::Suspended => Notice {
                title: "This account is suspended",
                action: "Appeal this suspension",
            },
            DenialReason::Deleted => Notice {
                title: "This account has been deleted",
                action: "Back to sign-in",
            },
        }
    }
}

/// A reason this build does not know yet still gets a heading and a way to help.
const UNRECOGNISED_NOTICE: Notice = Notice {
    title: "This account can\u{2019}t be used right now",
    action: "Get help",
};

/// Where a refusal with no recovery page of its own sends the person, by the
/// same rule the web notice follows: a known reason goes back to sign-in, an
/// unrecognised one to help.
const SIGN_IN_PATH: &str = "/login";
const HELP_PATH: &str = "/help";

/// Used when a device refusal arrives without its sentence.
const DEVICE_FALLBACK_SENTENCE: &str = "This AGI account cannot sign in right now.";

#[derive(Debug, Clone, PartialEq, Eq)]
enum Recovery {
    /// A path on the web app, joined to the deployment this CLI talks to.
    Path(String),
    /// An absolute address the server built from its own origin.
    Url(String),
}

/// One refusal of an account, ready to print anywhere.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountRefusal {
    reason: Option<DenialReason>,
    /// The server's sentence, already safe for a terminal.
    sentence: String,
    recovery: Option<Recovery>,
}

impl AccountRefusal {
    /// From the chat gateway's and API routes' refusal, already parsed by the
    /// shared LLM crate, which has checked the path is on our own origin.
    pub fn from_notice(notice: AccountRefusalNotice) -> Self {
        Self::new(
            notice.reason.as_deref().and_then(DenialReason::parse),
            &notice.message,
            notice.recovery_path.map(Recovery::Path),
        )
    }

    /// The refusal inside an API error body, or `None` for any other body.
    pub fn from_api_value(body: &serde_json::Value) -> Option<Self> {
        agiworkforce_llm::parse_account_refusal_value(body).map(Self::from_notice)
    }

    pub fn from_api_body(body: &str) -> Option<Self> {
        agiworkforce_llm::parse_account_refusal_body(body).map(Self::from_notice)
    }

    /// The refusal a device route sends, or `None` for any other body.
    pub fn from_device_value(body: &serde_json::Value) -> Option<Self> {
        if body.get("error").and_then(serde_json::Value::as_str) != Some("account_unavailable") {
            return None;
        }
        let text = |key: &str| body.get(key).and_then(serde_json::Value::as_str);
        let sentence = text("error_description")
            .map(str::trim)
            .filter(|sentence| !sentence.is_empty())
            .unwrap_or(DEVICE_FALLBACK_SENTENCE);
        Some(Self::new(
            text("reason").and_then(DenialReason::parse),
            sentence,
            text("recovery_url")
                .and_then(trusted_recovery_url)
                .map(Recovery::Url),
        ))
    }

    fn new(reason: Option<DenialReason>, sentence: &str, recovery: Option<Recovery>) -> Self {
        Self {
            reason,
            sentence: crate::approval_audit::sanitize_field(sentence)
                .trim()
                .to_string(),
            recovery,
        }
    }

    fn notice(&self) -> Notice {
        self.reason
            .map_or(UNRECOGNISED_NOTICE, DenialReason::notice)
    }

    pub fn reason(&self) -> Option<DenialReason> {
        self.reason
    }

    pub fn title(&self) -> &'static str {
        self.notice().title
    }

    pub fn action(&self) -> &'static str {
        self.notice().action
    }

    /// The server's sentence, without the heading.
    pub fn sentence(&self) -> &str {
        &self.sentence
    }

    /// The page that resolves this, as an absolute address.
    pub fn recovery_url(&self) -> String {
        match &self.recovery {
            Some(Recovery::Url(url)) => url.clone(),
            Some(Recovery::Path(path)) => crate::usage_summary::web_link(path),
            None if self.reason.is_some() => crate::usage_summary::web_link(SIGN_IN_PATH),
            None => crate::usage_summary::web_link(HELP_PATH),
        }
    }

    /// The control and where it is, as one line.
    pub fn action_line(&self) -> String {
        format!("{}: {}", self.action(), self.recovery_url())
    }

    /// The heading, the server's sentence, then the control: every place the
    /// CLI meets the refusal prints this and nothing less.
    pub fn render(&self) -> String {
        let mut lines = vec![self.title().to_string()];
        if !self.sentence.is_empty() && !repeats_title(&self.sentence, self.title()) {
            lines.push(self.sentence.clone());
        }
        lines.push(self.action_line());
        lines.join("\n")
    }
}

/// A server that sends the heading as its sentence would otherwise print it twice.
fn repeats_title(sentence: &str, title: &str) -> bool {
    let plain = |text: &str| {
        text.trim()
            .trim_end_matches(['.', '!'])
            .to_lowercase()
            .replace('\u{2019}', "'")
    };
    plain(sentence) == plain(title)
}

/// An address the CLI may print as the place to go: the account service's own
/// host over HTTPS (or a loopback development server), with no credentials
/// and no fragment. Anything else is dropped and the web path stands in.
fn trusted_recovery_url(raw: &str) -> Option<String> {
    let url = reqwest::Url::parse(raw).ok()?;
    (url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
        && crate::tier_cache::resolve_agi_api_base(url.as_str()).is_some())
    .then(|| url.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const CONTRACT: &str =
        include_str!("../../../packages/contracts/cloud-contracts/src/account-standing.ts");
    const SIGN_IN_ROUTE: &str = include_str!("../../web/features/auth/authRoutes.ts");

    /// The quoted strings from `marker` to the first `end` after it.
    fn quoted_after(source: &str, marker: &str, end: char) -> Vec<String> {
        let start = source
            .find(marker)
            .unwrap_or_else(|| panic!("the source has no `{marker}`"));
        let entry = &source[start..];
        let entry = &entry[..entry.find(end).expect("the entry closes")];
        entry
            .split('\'')
            .enumerate()
            .filter(|(index, _)| index % 2 == 1)
            .map(|(_, text)| text.to_string())
            .collect()
    }

    #[test]
    fn the_words_are_the_contracts_words() {
        for reason in DenialReason::ALL {
            let notice = reason.notice();
            assert_eq!(
                quoted_after(CONTRACT, &format!("{}:", reason.wire()), '}'),
                [notice.title, notice.action],
                "{}",
                reason.wire()
            );
        }
        assert_eq!(
            quoted_after(
                CONTRACT,
                "UNRECOGNISED_DENIAL_NOTICE: AccountDenialNotice = {",
                '}'
            ),
            [UNRECOGNISED_NOTICE.title, UNRECOGNISED_NOTICE.action]
        );
    }

    #[test]
    fn the_reasons_and_the_help_page_are_the_contracts() {
        let reasons = quoted_after(CONTRACT, "ACCOUNT_DENIAL_REASONS = [", ']');
        let ours: Vec<&str> = DenialReason::ALL.iter().map(|r| r.wire()).collect();
        assert_eq!(reasons, ours);
        assert_eq!(
            quoted_after(CONTRACT, "ACCOUNT_DENIAL_HELP_PATH = ", ';'),
            [HELP_PATH]
        );
    }

    #[test]
    fn the_sign_in_page_is_the_webs() {
        assert_eq!(
            quoted_after(SIGN_IN_ROUTE, "AUTH_LOGIN_PATH =", ';'),
            [SIGN_IN_PATH]
        );
    }

    fn api(reason: &str, message: &str, path: Option<&str>) -> serde_json::Value {
        serde_json::json!({ "error": {
            "code": "ACCOUNT_UNAVAILABLE",
            "message": message,
            "details": { "reason": reason, "recoveryPath": path },
        }})
    }

    #[test]
    fn a_suspension_names_what_happened_and_where_to_appeal() {
        let refusal = AccountRefusal::from_api_value(&api(
            "suspended",
            "Your account has been suspended under section 11 of our Terms of Service.",
            Some("/appeal"),
        ))
        .expect("an account refusal");
        let shown = refusal.render();
        let lines: Vec<&str> = shown.lines().collect();
        assert_eq!(lines[0], "This account is suspended");
        assert_eq!(
            lines[1],
            "Your account has been suspended under section 11 of our Terms of Service."
        );
        assert!(lines[2].starts_with("Appeal this suspension: "), "{shown}");
        assert!(lines[2].ends_with("/appeal"), "{shown}");
        assert!(lines[2].contains("://"), "an absolute address: {shown}");
        assert_eq!(lines.len(), 3);
    }

    #[test]
    fn every_reason_reads_with_its_own_heading_and_page() {
        for (reason, path, action) in [
            (
                "locked",
                Some("/auth/reset-password"),
                "Reset your password",
            ),
            (
                "recovery",
                Some("/auth/reset-password"),
                "Continue recovery",
            ),
            ("suspended", Some("/appeal"), "Appeal this suspension"),
        ] {
            let refusal = AccountRefusal::from_api_value(&api(reason, "No.", path)).unwrap();
            assert_eq!(refusal.action(), action);
            assert!(refusal.recovery_url().ends_with(path.unwrap()));
        }
    }

    #[test]
    fn a_deleted_account_goes_back_to_sign_in() {
        let body = serde_json::json!({ "error": {
            "code": "account_unavailable",
            "message": "This account has been deleted.",
            "details": { "reason": "deleted", "recoveryPath": null },
        }});
        let refusal = AccountRefusal::from_api_value(&body).expect("an account refusal");
        let shown = refusal.render();
        // The sentence repeats the heading, so it is not printed twice.
        assert_eq!(shown.lines().count(), 2, "{shown}");
        assert!(
            shown.starts_with("This account has been deleted\n"),
            "{shown}"
        );
        assert!(shown.contains("Back to sign-in: "), "{shown}");
        assert!(shown.ends_with("/login"), "{shown}");
    }

    #[test]
    fn a_reason_this_build_does_not_know_still_gets_help() {
        let refusal =
            AccountRefusal::from_api_value(&api("quarantined", "Held for review.", None)).unwrap();
        assert_eq!(refusal.reason(), None);
        let shown = refusal.render();
        assert!(shown.starts_with("This account can\u{2019}t be used right now\n"));
        assert!(shown.contains("Held for review."));
        assert!(shown.contains("Get help: "));
        assert!(shown.ends_with("/help"), "{shown}");
        let missing =
            serde_json::json!({ "error": { "code": "ACCOUNT_UNAVAILABLE", "message": "Held." } });
        assert!(AccountRefusal::from_api_value(&missing)
            .unwrap()
            .render()
            .ends_with("/help"));
    }

    #[test]
    fn a_path_off_our_origin_is_never_printed_as_the_place_to_go() {
        for hostile in [
            "//evil.example/appeal",
            "/\\evil.example",
            "https://evil.example/appeal",
        ] {
            let refusal =
                AccountRefusal::from_api_value(&api("suspended", "No.", Some(hostile))).unwrap();
            let url = refusal.recovery_url();
            assert!(!url.contains("evil.example"), "{hostile}: {url}");
        }
    }

    #[test]
    fn a_device_refusal_prints_the_address_the_server_built() {
        let body = serde_json::json!({
            "error": "account_unavailable",
            "error_description": "Your account has been suspended.",
            "recovery_url": "https://agiworkforce.com/appeal",
        });
        let refusal = AccountRefusal::from_device_value(&body).expect("a device refusal");
        let shown = refusal.render();
        // The device routes name no reason, so the heading is the unrecognised
        // one rather than a guess drawn from the address.
        assert_eq!(refusal.reason(), None);
        assert!(
            shown.starts_with("This account can\u{2019}t be used right now\n"),
            "{shown}"
        );
        assert!(shown.contains("Your account has been suspended."));
        assert!(
            shown.ends_with("Get help: https://agiworkforce.com/appeal"),
            "{shown}"
        );
    }

    #[test]
    fn a_device_refusal_that_names_its_reason_reads_with_the_headings() {
        let body = serde_json::json!({
            "error": "account_unavailable",
            "error_description": "Your account has been suspended.",
            "reason": "suspended",
            "recovery_url": "http://localhost:3100/appeal",
        });
        let shown = AccountRefusal::from_device_value(&body).unwrap().render();
        assert_eq!(
            shown,
            "This account is suspended\nYour account has been suspended.\nAppeal this suspension: http://localhost:3100/appeal"
        );
    }

    #[test]
    fn a_device_address_off_the_account_service_is_dropped() {
        for hostile in [
            "https://evil.example/appeal",
            "http://agiworkforce.com/appeal",
            "https://user:pw@agiworkforce.com/appeal",
            "https://agiworkforce.com.evil.example/appeal",
            "javascript:alert(1)",
            "https://agiworkforce.com/appeal#frag",
        ] {
            let body = serde_json::json!({
                "error": "account_unavailable",
                "error_description": "No.",
                "recovery_url": hostile,
            });
            let url = AccountRefusal::from_device_value(&body)
                .unwrap()
                .recovery_url();
            assert!(url.ends_with("/help"), "{hostile}: {url}");
        }
    }

    #[test]
    fn a_device_refusal_with_no_sentence_still_says_it() {
        let body = serde_json::json!({ "error": "account_unavailable" });
        let refusal = AccountRefusal::from_device_value(&body).unwrap();
        assert_eq!(refusal.sentence(), DEVICE_FALLBACK_SENTENCE);
        assert!(
            AccountRefusal::from_device_value(&serde_json::json!({ "error": "slow_down" }))
                .is_none()
        );
    }

    #[test]
    fn nothing_the_server_sends_reaches_the_terminal_as_a_control() {
        const HOSTILE: &str = "\u{1b}]52;c;cm0gLXJmIC8=\u{7}\u{1b}[2Jpwned";
        let from_api = AccountRefusal::from_api_value(&api("suspended", HOSTILE, None)).unwrap();
        let from_device = AccountRefusal::from_device_value(&serde_json::json!({
            "error": "account_unavailable",
            "error_description": HOSTILE,
        }))
        .unwrap();
        for refusal in [from_api, from_device] {
            assert_eq!(refusal.sentence(), "pwned");
            assert!(!refusal
                .render()
                .chars()
                .any(|ch| ch.is_control() && ch != '\n'));
        }
    }
}
