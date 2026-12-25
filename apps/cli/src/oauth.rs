// OAuth provider authentication for AGI CLI
// Supports: the AGI Workforce device flow; provider keys are entered, never OAuth'd (D-2026-09-15-05)

use anyhow::{Context, Result};

use crate::terminal_style as ts;

const DEVICE_REQUEST_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);

fn device_client(timeout: std::time::Duration) -> reqwest::Result<reqwest::Client> {
    reqwest::Client::builder().timeout(timeout).build()
}

// ─────────────────────────────────────────────────────────────────────────────
// Device Code Flow (AGI Workforce sign-in)
// ─────────────────────────────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
struct DeviceCodeResponse {
    device_code: String,
    user_code: String,
    verification_uri: Option<String>,
    verification_uri_complete: Option<String>,
    #[serde(default = "default_interval")]
    interval: u64,
    #[serde(default = "default_expires")]
    expires_in: u64,
}

fn default_interval() -> u64 {
    5
}
fn default_expires() -> u64 {
    900
}

#[derive(serde::Deserialize)]
#[allow(dead_code)]
struct DeviceTokenResponse {
    access_token: String,
    token_type: Option<String>,
    expires_in: Option<u64>,
    refresh_token: Option<String>,
}

/// Device-grant state a caller needs to show the user and to keep polling.
#[derive(Debug, Clone)]
pub struct DeviceCodeStart {
    pub device_code: String,
    pub user_code: String,
    pub verification_url: String,
    pub interval_secs: u64,
    pub expires_in_secs: u64,
}

/// Result of one poll against the device-token endpoint.
pub enum DeviceCodePoll {
    Authorized(Box<crate::auth::AuthEntry>),
    Pending,
    SlowDown,
    TermsRequired(String),
    /// The account is locked, mid-recovery, suspended or deleted. Waiting
    /// longer or signing in again reaches the same refusal, so the caller stops.
    AccountUnavailable(crate::account_refusal::AccountRefusal),
    Denied,
    Expired,
    /// The service answered with a failure of its own. The grant is still
    /// live, so the caller keeps polling as [`FailingService`] says.
    ServiceFailed(String),
}

/// Request a device code. The caller decides how to present the user code and
/// verification URL; nothing is printed here.
/// `surface` must be one the device-code endpoint accepts: `cli`, `vscode` or
/// `desktop`.
pub async fn start_device_code_login(api_base: &str, surface: &str) -> Result<DeviceCodeStart> {
    let client =
        device_client(DEVICE_REQUEST_TIMEOUT).context("Failed to prepare the sign-in request")?;
    let resp = client
        .post(format!("{api_base}/auth/device/code"))
        .header("Content-Type", "application/json")
        .header(
            "User-Agent",
            format!("agiworkforce-cli/{}", env!("CARGO_PKG_VERSION")),
        )
        .json(&serde_json::json!({ "surface": surface }))
        .send()
        .await
        .context("Failed to request device code from AGI")?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(device_code_failure(status, &body));
    }

    let device: DeviceCodeResponse = resp
        .json()
        .await
        .context("Failed to parse device code response")?;

    Ok(DeviceCodeStart {
        verification_url: verification_url(&device)?,
        device_code: device.device_code,
        user_code: device.user_code,
        interval_secs: device.interval.max(3),
        expires_in_secs: device.expires_in,
    })
}

fn verification_url(device: &DeviceCodeResponse) -> Result<String> {
    let raw = device
        .verification_uri_complete
        .clone()
        .or_else(|| device.verification_uri.clone())
        .unwrap_or_else(|| "https://agiworkforce.com/auth/device".to_string());
    let url = reqwest::Url::parse(&raw).context("Invalid device authorization URL")?;
    anyhow::ensure!(
        url.username().is_empty()
            && url.password().is_none()
            && url.fragment().is_none()
            && crate::tier_cache::resolve_agi_api_base(url.as_str()).is_some(),
        "The device authorization URL is outside the trusted account service"
    );
    Ok(url.to_string())
}

/// Poll the device-token endpoint once.
///
/// A transport failure and any status the endpoint does not define, but for a
/// failure of the service itself, are reported as `Pending`: the grant is
/// still live, and the caller's own deadline is what ends the wait.
pub async fn poll_device_code(api_base: &str, device_code: &str) -> Result<DeviceCodePoll> {
    let Ok(client) = device_client(DEVICE_REQUEST_TIMEOUT) else {
        return Ok(DeviceCodePoll::Pending);
    };
    let response = client
        .post(format!("{api_base}/auth/device/token"))
        .header("Content-Type", "application/json")
        .header(
            "User-Agent",
            format!("agiworkforce-cli/{}", env!("CARGO_PKG_VERSION")),
        )
        .json(&serde_json::json!({ "device_code": device_code }))
        .send()
        .await;

    let Ok(response) = response else {
        return Ok(DeviceCodePoll::Pending);
    };

    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Ok(refused_poll(status, &body));
    }

    let tokens: DeviceTokenResponse = response
        .json()
        .await
        .context("Failed to parse token response")?;
    let expires = tokens
        .expires_in
        .map(|seconds| chrono::Utc::now().timestamp_millis() + (seconds as i64 * 1000))
        .unwrap_or(0);

    Ok(DeviceCodePoll::Authorized(Box::new(
        crate::auth::AuthEntry::OAuth {
            refresh: tokens.refresh_token.unwrap_or_default(),
            access: tokens.access_token,
            expires,
            issuer: None,
        },
    )))
}

/// What a person reads when the account service itself fails, on every path
/// that signs in or renews a session: nothing they did is wrong, a model on
/// their own computer still works, and support can find the failure. `None`
/// for any answer that is not a server failure.
fn sign_in_unavailable(status: reqwest::StatusCode, body: &str) -> Option<String> {
    if !status.is_server_error() {
        return None;
    }
    let request_id = serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|body| server_sentence(&body, "requestId"))
        .map(|id| id.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|id| !id.is_empty() && id.chars().count() <= MAX_REQUEST_ID_CHARS);
    let mut sentence = String::from(
        "Sign-in is not available right now. Try again later, or use a model on this computer with Ollama or LM Studio.",
    );
    if let Some(id) = request_id {
        sentence.push_str(&format!(" For support: {}, {id}", status.as_u16()));
    }
    Some(sentence)
}

const MAX_REQUEST_ID_CHARS: usize = 128;

/// How long a sign-in waits on a service that only fails before it says so.
/// A short outage passes unseen; a long one is not waited out.
const SERVICE_FAILURE_GRACE: std::time::Duration = std::time::Duration::from_secs(60);

/// The account service failing while a person waits for their approval to
/// arrive. One answer that is not a failure starts the count again.
#[derive(Default)]
pub struct FailingService(Option<(std::time::Instant, String)>);

impl FailingService {
    /// Take one poll into account, and say what to stop with once the service
    /// has failed for too long.
    pub fn after(&mut self, poll: &DeviceCodePoll) -> Option<String> {
        self.after_within(poll, SERVICE_FAILURE_GRACE)
    }

    fn after_within(
        &mut self,
        poll: &DeviceCodePoll,
        grace: std::time::Duration,
    ) -> Option<String> {
        let DeviceCodePoll::ServiceFailed(message) = poll else {
            self.0 = None;
            return None;
        };
        let since = self
            .0
            .as_ref()
            .map_or_else(std::time::Instant::now, |(since, _)| *since);
        self.0 = Some((since, message.clone()));
        (since.elapsed() >= grace).then(|| message.clone())
    }

    /// Why the wait ran out, when the last answer was a failure rather than
    /// an approval that never came.
    pub fn last_failure(self) -> Option<String> {
        self.0.map(|(_, message)| message)
    }
}

/// The account service could not start a sign-in because it failed itself.
#[derive(Debug)]
pub struct SignInUnavailable(String);

impl std::fmt::Display for SignInUnavailable {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for SignInUnavailable {}

fn device_code_failure(status: reqwest::StatusCode, body: &str) -> anyhow::Error {
    if let Some(sentence) = sign_in_unavailable(status, body) {
        return SignInUnavailable(sentence).into();
    }
    anyhow::anyhow!(
        "Device code request failed ({}): {}",
        status,
        crate::terminal_text::sanitize_terminal_text(body)
    )
}

fn server_sentence(body: &serde_json::Value, key: &str) -> Option<String> {
    body.get(key)
        .and_then(|value| value.as_str())
        .map(|text| crate::terminal_text::sanitize_terminal_text(text).into_owned())
}

fn refused_poll(status: reqwest::StatusCode, text: &str) -> DeviceCodePoll {
    let body: &serde_json::Value = &serde_json::from_str(text).unwrap_or_default();
    let error = body
        .get("error")
        .and_then(|value| value.as_str())
        .unwrap_or("");
    match (status, error) {
        (_, "slow_down") | (reqwest::StatusCode::TOO_MANY_REQUESTS, _) => DeviceCodePoll::SlowDown,
        (_, "terms_acceptance_required") => DeviceCodePoll::TermsRequired(
            server_sentence(body, "acceptance_url").unwrap_or_default(),
        ),
        (_, "account_unavailable") => {
            crate::account_refusal::AccountRefusal::from_device_value(body)
                .map_or(DeviceCodePoll::Pending, DeviceCodePoll::AccountUnavailable)
        }
        (_, "access_denied") => DeviceCodePoll::Denied,
        (_, "expired_token") | (_, "invalid_grant") => DeviceCodePoll::Expired,
        _ => sign_in_unavailable(status, text)
            .map_or(DeviceCodePoll::Pending, DeviceCodePoll::ServiceFailed),
    }
}

pub enum DeviceSessionRenewal {
    Renewed(crate::auth::AuthEntry),
    Refused(Option<String>),
    /// The account is locked, mid-recovery, suspended or deleted: the refresh
    /// credential is intact, and nothing a device does changes the refusal.
    AccountUnavailable(crate::account_refusal::AccountRefusal),
    /// The refresh credential is gone for good (invalid_grant): revoked on the
    /// web, replaced, or ended by a security change. Kept, it would fail every
    /// call while the account still looked signed in.
    Revoked,
    /// The service answered with a failure of its own.
    ServiceFailed(String),
    Unavailable,
}

pub async fn renew_device_session(api_base: &str, refresh: &str) -> DeviceSessionRenewal {
    renew_device_session_within(api_base, refresh, DEVICE_REQUEST_TIMEOUT).await
}

async fn renew_device_session_within(
    api_base: &str,
    refresh: &str,
    timeout: std::time::Duration,
) -> DeviceSessionRenewal {
    let Ok(client) = device_client(timeout) else {
        return DeviceSessionRenewal::Unavailable;
    };
    let response = client
        .post(format!("{api_base}/auth/device/refresh"))
        .header(
            "User-Agent",
            format!("agiworkforce-cli/{}", env!("CARGO_PKG_VERSION")),
        )
        .json(&serde_json::json!({ "refresh_token": refresh }))
        .send()
        .await;
    let Ok(response) = response else {
        return DeviceSessionRenewal::Unavailable;
    };
    let status = response.status();
    if status.is_success() {
        let Ok(tokens) = response.json::<DeviceTokenResponse>().await else {
            return DeviceSessionRenewal::Unavailable;
        };
        let expires = tokens
            .expires_in
            .map(|seconds| chrono::Utc::now().timestamp_millis() + (seconds as i64 * 1000))
            .unwrap_or(0);
        return DeviceSessionRenewal::Renewed(crate::auth::AuthEntry::OAuth {
            refresh: tokens.refresh_token.unwrap_or_default(),
            access: tokens.access_token,
            expires,
            issuer: None,
        });
    }
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return DeviceSessionRenewal::Unavailable;
    }
    let text = response.text().await.unwrap_or_default();
    if let Some(sentence) = sign_in_unavailable(status, &text) {
        return DeviceSessionRenewal::ServiceFailed(sentence);
    }
    let body: serde_json::Value = serde_json::from_str(&text).unwrap_or_default();
    renewal_refusal(status, &body)
}

/// A refusal is either final (invalid_grant: the credential is gone) or a
/// condition the account can meet, whose sentence the server sends.
fn renewal_refusal(status: reqwest::StatusCode, body: &serde_json::Value) -> DeviceSessionRenewal {
    if status == reqwest::StatusCode::BAD_REQUEST
        && body.get("error").and_then(|value| value.as_str()) == Some("invalid_grant")
    {
        return DeviceSessionRenewal::Revoked;
    }
    if let Some(refusal) = crate::account_refusal::AccountRefusal::from_device_value(body) {
        return DeviceSessionRenewal::AccountUnavailable(refusal);
    }
    DeviceSessionRenewal::Refused(server_sentence(body, "error_description"))
}

#[cfg(test)]
mod verification_url_tests {
    use super::{verification_url, DeviceCodeResponse};

    fn device(body: serde_json::Value) -> DeviceCodeResponse {
        serde_json::from_value(body).expect("device code response")
    }

    #[test]
    fn the_link_carries_the_code_so_nobody_types_it() {
        let started = device(serde_json::json!({
            "device_code": "d",
            "user_code": "ZED3-E49H",
            "verification_uri": "https://agiworkforce.com/auth/device",
            "verification_uri_complete": "https://agiworkforce.com/auth/device?user_code=ZED3-E49H&surface=cli",
        }));
        assert_eq!(
            verification_url(&started).expect("trusted authorization link"),
            "https://agiworkforce.com/auth/device?user_code=ZED3-E49H&surface=cli"
        );
    }

    #[test]
    fn a_server_without_the_complete_link_still_gets_its_page() {
        let started = device(serde_json::json!({
            "device_code": "d",
            "user_code": "ZED3-E49H",
            "verification_uri": "http://localhost:3000/auth/device",
        }));
        assert_eq!(
            verification_url(&started).expect("trusted local authorization link"),
            "http://localhost:3000/auth/device"
        );
    }

    #[test]
    fn device_authorization_refuses_untrusted_or_credentialed_browser_targets() {
        for target in [
            "https://untrusted.example/auth/device",
            "http://agiworkforce.com/auth/device",
            "https://user:password@agiworkforce.com/auth/device",
            "file:///tmp/test",
            "javascript:alert(1)",
            "https://agiworkforce.com.evil.example/auth/device",
            "https://agiworkforce.com/auth/device#fragment",
        ] {
            let started = device(
                serde_json::json!({ "device_code": "d", "user_code": "TEST-CODE", "verification_uri_complete": target }),
            );
            assert!(verification_url(&started).is_err(), "{target}");
        }
    }
}

#[cfg(test)]
mod renewal_refusal_tests {
    use super::{renewal_refusal, DeviceSessionRenewal};
    use reqwest::StatusCode;

    #[test]
    fn an_invalid_grant_is_final() {
        assert!(matches!(
            renewal_refusal(
                StatusCode::BAD_REQUEST,
                &serde_json::json!({ "error": "invalid_grant" })
            ),
            DeviceSessionRenewal::Revoked
        ));
    }

    #[test]
    fn a_terms_or_account_refusal_carries_its_sentence() {
        let refused = renewal_refusal(
            StatusCode::FORBIDDEN,
            &serde_json::json!({
                "error": "terms_acceptance_required",
                "error_description": "Accept the Terms of Service at https://agiworkforce.com/login/complete to keep using AGI Workforce on this device."
            }),
        );
        assert!(matches!(
            refused,
            DeviceSessionRenewal::Refused(Some(reason)) if reason.contains("Terms of Service")
        ));
    }

    const HOSTILE: &str = "\u{1b}]52;c;cm0gLXJmIC8=\u{7}\u{1b}[2Jpwned";

    fn assert_clean(text: &str) {
        assert!(!text.chars().any(char::is_control));
        assert!(text.contains("pwned"));
    }

    #[test]
    fn a_refusal_sentence_carries_no_terminal_escape() {
        let refused = renewal_refusal(
            StatusCode::FORBIDDEN,
            &serde_json::json!({ "error": "account_unavailable", "error_description": HOSTILE }),
        );
        match refused {
            DeviceSessionRenewal::AccountUnavailable(refusal) => assert_clean(refusal.sentence()),
            _ => panic!("expected the account refusal"),
        }
    }

    #[test]
    fn a_suspended_account_is_refused_with_its_page_not_as_a_terms_gate() {
        let suspended = serde_json::json!({
            "error": "account_unavailable",
            "error_description": "Your account has been suspended.",
            "recovery_url": "http://localhost:3100/appeal",
        });
        for status in [StatusCode::FORBIDDEN, StatusCode::BAD_REQUEST] {
            match renewal_refusal(status, &suspended) {
                DeviceSessionRenewal::AccountUnavailable(refusal) => {
                    assert!(refusal.render().contains("http://localhost:3100/appeal"));
                    assert!(refusal
                        .render()
                        .contains("Your account has been suspended."));
                }
                _ => panic!("expected the account refusal at {status}"),
            }
        }
    }

    #[test]
    fn a_device_poll_that_meets_a_suspension_stops_the_wait_with_the_page() {
        match super::refused_poll(
            StatusCode::FORBIDDEN,
            &serde_json::json!({
                "error": "account_unavailable",
                "error_description": "Your account has been suspended.",
                "recovery_url": "https://agiworkforce.com/appeal",
            })
            .to_string(),
        ) {
            super::DeviceCodePoll::AccountUnavailable(refusal) => {
                assert!(refusal.render().contains("https://agiworkforce.com/appeal"));
            }
            _ => panic!("expected the account refusal"),
        }
    }

    #[test]
    fn a_device_poll_refusal_carries_no_terminal_escape() {
        match super::refused_poll(
            StatusCode::FORBIDDEN,
            &serde_json::json!({ "error": "account_unavailable", "error_description": HOSTILE })
                .to_string(),
        ) {
            super::DeviceCodePoll::AccountUnavailable(refusal) => assert_clean(refusal.sentence()),
            _ => panic!("expected the account refusal"),
        }
        match super::refused_poll(
            StatusCode::FORBIDDEN,
            &serde_json::json!({ "error": "terms_acceptance_required", "acceptance_url": HOSTILE })
                .to_string(),
        ) {
            super::DeviceCodePoll::TermsRequired(url) => assert_clean(&url),
            _ => panic!("expected the terms refusal"),
        }
    }

    #[test]
    fn a_failed_device_code_request_carries_no_terminal_escape() {
        let named = serde_json::json!({ "requestId": HOSTILE }).to_string();
        for (status, body) in [
            (StatusCode::BAD_REQUEST, HOSTILE),
            (StatusCode::BAD_GATEWAY, named.as_str()),
        ] {
            assert_clean(&super::device_code_failure(status, body).to_string());
        }
    }
}

#[cfg(test)]
mod bounded_request_tests {
    use super::*;

    const DOWN: &str = "Sign-in is not available right now. Try again later, or use a model on this computer with Ollama or LM Studio.";

    /// An account service on this machine that answers everything with
    /// `status` and `body`.
    async fn failing(status: u16, body: &'static str) -> String {
        let answer = move || async move {
            (
                axum::http::StatusCode::from_u16(status).unwrap(),
                body.to_string(),
            )
        };
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let router = axum::Router::new().fallback(answer);
        tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        base
    }

    #[tokio::test]
    async fn a_failing_service_reads_the_same_wherever_a_sign_in_meets_it() {
        let named = format!("{DOWN} For support: 500, req-7");
        for (status, body, shown) in [
            (
                500,
                r#"{"error":{"code":"internal_error"},"requestId":"req-7\u001b[31m"}"#,
                named.as_str(),
            ),
            (503, "<html>down</html>", DOWN),
            (502, r#"{"requestId":""}"#, DOWN),
        ] {
            let base = failing(status, body).await;
            let started = start_device_code_login(&base, "cli").await.unwrap_err();
            assert_eq!(started.to_string(), shown);
            let DeviceCodePoll::ServiceFailed(polled) =
                poll_device_code(&base, "code").await.unwrap()
            else {
                panic!("a failure of the service");
            };
            assert_eq!(polled, shown);
            let DeviceSessionRenewal::ServiceFailed(renewed) =
                renew_device_session(&base, "refresh").await
            else {
                panic!("a failure of the service");
            };
            assert_eq!(renewed, shown);
        }
        let base = failing(404, "no such page").await;
        let other = start_device_code_login(&base, "cli").await.unwrap_err();
        assert_eq!(
            other.to_string(),
            "Device code request failed (404 Not Found): no such page"
        );
        assert!(matches!(
            poll_device_code(&base, "code").await.unwrap(),
            DeviceCodePoll::Pending
        ));
    }

    #[test]
    fn a_wait_ends_on_a_long_failure_and_not_on_a_short_one() {
        let failed = || DeviceCodePoll::ServiceFailed("down".to_string());
        let long = std::time::Duration::from_secs(3_600);
        let mut service = FailingService::default();
        assert_eq!(service.after_within(&failed(), long), None);
        assert_eq!(
            service.after_within(&failed(), std::time::Duration::ZERO),
            Some("down".to_string())
        );
        assert_eq!(service.after_within(&DeviceCodePoll::Pending, long), None);
        assert_eq!(service.last_failure(), None);
        let mut service = FailingService::default();
        service.after_within(&failed(), long);
        assert_eq!(service.last_failure(), Some("down".to_string()));
    }

    #[tokio::test]
    async fn renewal_and_sign_out_give_up_on_a_server_that_never_answers() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let mut held = Vec::new();
            while let Ok((stream, _)) = listener.accept().await {
                held.push(stream);
            }
        });
        let limit = std::time::Duration::from_millis(200);
        let bound = std::time::Duration::from_secs(5);

        let renewed =
            tokio::time::timeout(bound, renew_device_session_within(&base, "refresh", limit))
                .await
                .expect("a renewal must end when the server never answers");
        assert!(matches!(renewed, DeviceSessionRenewal::Unavailable));

        let revoked = tokio::time::timeout(
            bound,
            revoke_device_session_within(&base, "access", "refresh", limit),
        )
        .await
        .expect("a sign-out must end when the server never answers");
        assert!(!revoked);
        server.abort();
    }

    #[test]
    fn a_failed_sign_in_names_the_shell_command() {
        for reason in [
            "The sign-in was denied in the browser.",
            "The sign-in code expired.",
        ] {
            let message = sign_in_retry(reason);
            assert!(message.starts_with(reason), "{message}");
            assert!(message.contains("`agi login`"), "{message}");
            assert!(!message.contains("/login"), "{message}");
        }
    }
}

pub async fn revoke_device_session(api_base: &str, access: &str, refresh: &str) -> bool {
    revoke_device_session_within(api_base, access, refresh, DEVICE_REQUEST_TIMEOUT).await
}

async fn revoke_device_session_within(
    api_base: &str,
    access: &str,
    refresh: &str,
    timeout: std::time::Duration,
) -> bool {
    let Ok(client) = device_client(timeout) else {
        return false;
    };
    let mut request = client
        .post(format!("{api_base}/auth/logout"))
        .header("X-Requested-With", "XMLHttpRequest")
        .header(
            "User-Agent",
            format!("agiworkforce-cli/{}", env!("CARGO_PKG_VERSION")),
        );
    if !access.is_empty() {
        request = request.bearer_auth(access);
    }
    let body = if refresh.is_empty() {
        serde_json::json!({})
    } else {
        serde_json::json!({ "refresh_token": refresh })
    };
    match request.json(&body).send().await {
        Ok(response) => response.status().is_success(),
        Err(_) => false,
    }
}

/// Run the device code login flow for AGI Workforce in a terminal.
/// 1. Request device code
/// 2. Show code to user + verification URL
/// 3. Poll for token until approved or timeout
pub async fn device_code_login(api_base: &str) -> Result<crate::auth::AuthEntry> {
    eprintln!("\n  {} Connecting to AGI...\n", ts::prompt("→"),);
    let device = start_device_code_login(api_base, "cli").await?;

    eprintln!("  {}", ts::muted("━".repeat(50)));
    eprintln!();
    eprintln!("  1. Open this link in your browser:");
    eprintln!("     {}", ts::link(&device.verification_url));
    eprintln!();
    eprintln!("  2. Check that the page shows this code, then approve:");
    eprintln!("     {}", ts::success_header(&device.user_code));
    eprintln!();
    eprintln!("  {}", ts::muted("━".repeat(50)));
    eprintln!();
    eprintln!("  {} Waiting for authorization...", ts::muted("⏳"));

    // Try to open browser (explicit user-initiated device-code flow).
    let _ = open_external_url(
        &device.verification_url,
        UserActionContext::user_initiated(),
    );

    let max_attempts = (device.expires_in_secs / device.interval_secs).max(1);
    let mut interval = std::time::Duration::from_secs(device.interval_secs);
    let mut terms_shown = false;
    let mut service = FailingService::default();

    for attempt in 1..=max_attempts {
        tokio::time::sleep(interval).await;

        let poll = poll_device_code(api_base, &device.device_code).await?;
        if let Some(message) = service.after(&poll) {
            anyhow::bail!(message);
        }
        match poll {
            DeviceCodePoll::SlowDown => {
                interval += std::time::Duration::from_secs(5);
            }
            DeviceCodePoll::TermsRequired(url) => {
                if !terms_shown {
                    terms_shown = true;
                    eprintln!(
                        "\n  {} Accept the updated terms to finish signing in:",
                        ts::prompt("→")
                    );
                    if !url.is_empty() {
                        eprintln!("     {}", ts::link(&url));
                    }
                }
            }
            DeviceCodePoll::AccountUnavailable(refusal) => {
                return Err(crate::errors::CliError::account_unavailable(refusal).into())
            }
            DeviceCodePoll::Denied => {
                anyhow::bail!(sign_in_retry("The sign-in was denied in the browser."))
            }
            DeviceCodePoll::Authorized(entry) => {
                eprintln!("\n  {} Authenticated with AGI!", ts::success_header("✓"));
                return Ok(*entry);
            }
            DeviceCodePoll::Expired => {
                anyhow::bail!(sign_in_retry("The sign-in code expired."))
            }
            DeviceCodePoll::Pending | DeviceCodePoll::ServiceFailed(_) => {
                if attempt % 6 == 0 {
                    eprintln!(
                        "  {} Still waiting... ({}s elapsed)",
                        ts::muted("⏳"),
                        attempt * device.interval_secs
                    );
                }
            }
        }
    }

    if let Some(message) = service.last_failure() {
        anyhow::bail!(message);
    }
    anyhow::bail!(sign_in_retry(&format!(
        "Authorization timed out after {}s.",
        device.expires_in_secs
    )))
}

fn sign_in_retry(reason: &str) -> String {
    format!("{reason} Run `agi login` to try again.")
}

// ─────────────────────────────────────────────────────────────────────────────
// External-URL open chokepoint
//
// Every code path that wants to launch the user's default browser MUST route
// through `open_external_url`. The chokepoint refuses to open anything unless
// the caller proves the action was explicitly triggered by the user
// (`UserActionContext::user_initiated()`). This makes "a browser tab opened on
// its own" structurally impossible: a non-user-initiated context is a no-op,
// and tests can install a spy to assert no real URL is ever launched.
// ─────────────────────────────────────────────────────────────────────────────

/// Proof that an external-open was requested as a direct result of explicit
/// user action (a typed command, a clicked button, an interactive auth flow the
/// user started). Background/module-load/test code constructs the non-user
/// variant, which makes [`open_external_url`] a no-op.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct UserActionContext {
    triggered_by_user: bool,
}

impl UserActionContext {
    /// Build a context for an open that the user explicitly initiated.
    pub const fn user_initiated() -> Self {
        Self {
            triggered_by_user: true,
        }
    }

    /// Build a context for a non-user-initiated path. [`open_external_url`]
    /// never launches a browser for this context.
    pub const fn non_user_initiated() -> Self {
        Self {
            triggered_by_user: false,
        }
    }

    /// Whether this context permits launching an external browser.
    pub const fn triggered_by_user(&self) -> bool {
        self.triggered_by_user
    }
}

#[cfg(test)]
pub(crate) mod external_open_spy {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::sync::{Mutex, MutexGuard, OnceLock};

    /// Serializes spy-using tests across the whole test binary so the shared
    /// static counters can't race under cargo's parallel test runner. Callers
    /// hold the returned guard for the duration of their spy interaction.
    pub fn lock() -> MutexGuard<'static, ()> {
        static SPY_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
        SPY_LOCK
            .get_or_init(|| Mutex::new(()))
            // Recover from a poisoned lock: a panicking test must not wedge the
            // rest of the suite. The guarded data is unit `()`, so there is no
            // invariant to repair.
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// When set, [`super::open_external_url`] records the call instead of
    /// touching a real browser. Used by tests to prove no unprompted open ever
    /// happens without launching a real URL.
    pub(super) static SPY_ENABLED: AtomicBool = AtomicBool::new(false);
    /// Count of opens that actually reached the launch step (i.e. passed the
    /// user-action gate) while the spy was enabled.
    pub(super) static OPEN_COUNT: AtomicUsize = AtomicUsize::new(0);

    pub fn enable_and_reset() {
        OPEN_COUNT.store(0, Ordering::SeqCst);
        SPY_ENABLED.store(true, Ordering::SeqCst);
    }

    pub fn disable() {
        SPY_ENABLED.store(false, Ordering::SeqCst);
    }

    pub fn open_count() -> usize {
        OPEN_COUNT.load(Ordering::SeqCst)
    }

    pub(super) fn is_enabled() -> bool {
        SPY_ENABLED.load(Ordering::SeqCst)
    }

    pub(super) fn record_open() {
        OPEN_COUNT.fetch_add(1, Ordering::SeqCst);
    }
}

/// The single chokepoint for launching the user's default browser.
///
/// Returns `true` only when a browser was (or, under the test spy, would have
/// been) launched. Refuses to open anything for a non-user-initiated context,
/// so module-load, registration, and test paths can never trigger a tab on
/// their own. Never panics, failures degrade to `false` so callers can fall
/// back to printing the URL.
#[must_use]
pub fn open_external_url(url: &str, ctx: UserActionContext) -> bool {
    if !ctx.triggered_by_user() {
        return false;
    }

    #[cfg(test)]
    {
        if external_open_spy::is_enabled() {
            external_open_spy::record_open();
            return true;
        }
    }

    webbrowser::open(url).is_ok()
}

#[cfg(test)]
mod open_chokepoint_tests {
    use super::*;

    #[test]
    fn non_user_initiated_never_opens() {
        let _guard = external_open_spy::lock();
        external_open_spy::enable_and_reset();
        let opened = open_external_url(
            "https://example.com/should-not-open",
            UserActionContext::non_user_initiated(),
        );
        external_open_spy::disable();
        assert!(
            !opened,
            "non-user-initiated context must not open a browser"
        );
        assert_eq!(
            external_open_spy::open_count(),
            0,
            "non-user-initiated open must not reach the launch step"
        );
    }

    #[test]
    fn user_initiated_reaches_launch_step_under_spy() {
        let _guard = external_open_spy::lock();
        external_open_spy::enable_and_reset();
        let opened = open_external_url(
            "https://example.com/ok",
            UserActionContext::user_initiated(),
        );
        external_open_spy::disable();
        assert!(
            opened,
            "user-initiated open should reach the (spied) launcher"
        );
        assert_eq!(external_open_spy::open_count(), 1);
    }

    /// Source-level invariant: the raw browser launcher (`webbrowser::open(`) may
    /// appear in `apps/cli/src` EXACTLY once, inside this file's chokepoint
    /// `open_external_url`. This catches a future regression that re-adds a
    /// *direct* launch (the exact original-bug pattern, e.g. in
    /// `render_install_app`), which a runtime spy on the chokepoint cannot see
    /// because a direct call never routes through the spy.
    #[test]
    fn webbrowser_open_only_called_from_the_chokepoint() {
        use std::path::Path;
        // Build the needle at runtime so this test's own source does not
        // self-match the literal it is searching for.
        let needle = ["webbrowser", "::open("].concat();
        let src_root = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");

        fn collect_rs(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
            let entries = match std::fs::read_dir(dir) {
                Ok(e) => e,
                Err(_) => return,
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    collect_rs(&path, out);
                } else if path.extension().and_then(|e| e.to_str()) == Some("rs") {
                    out.push(path);
                }
            }
        }

        let mut files = Vec::new();
        collect_rs(&src_root, &mut files);
        assert!(!files.is_empty(), "no .rs files found under {src_root:?}");

        let mut hits: Vec<(std::path::PathBuf, usize)> = Vec::new();
        for file in &files {
            let contents = std::fs::read_to_string(file).unwrap_or_default();
            for (idx, line) in contents.lines().enumerate() {
                // Only count real call sites, not prose: comment/doc lines that
                // merely mention the launcher (like this test's own docstring)
                // are excluded.
                let trimmed = line.trim_start();
                if trimmed.starts_with("//") {
                    continue;
                }
                if line.contains(&needle) {
                    hits.push((file.clone(), idx + 1));
                }
            }
        }

        assert_eq!(
            hits.len(),
            1,
            "raw browser launcher must be called from exactly one site (the \
             open_external_url chokepoint); found {} call(s): {:?}",
            hits.len(),
            hits
        );
        let (hit_path, _) = &hits[0];
        assert_eq!(
            hit_path.file_name().and_then(|n| n.to_str()),
            Some("oauth.rs"),
            "the single raw browser launcher must live in oauth.rs (the \
             chokepoint), found it in {hit_path:?}"
        );
    }
}
