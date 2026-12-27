use super::*;

pub(crate) fn report_written_at(written_at: DateTime<Utc>, message: &str) -> FeedbackReport {
    FeedbackReport::new(
        FeedbackKind::Bug { diagnostics: false },
        message.to_string(),
        written_at,
        installation(None),
        None,
    )
}

/// A client signed in as `account` against a server on this machine.
pub(crate) fn client_for(account: &str, base: &str) -> CloudClient {
    use base64::Engine;
    let claims = serde_json::json!({ "sub": account, "sid": "fixture-session" });
    let jwt = format!(
        "fixture.{}.signature",
        base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(claims.to_string())
    );
    CloudClient::from_managed_context(&crate::tier_cache::ManagedRequestContext {
        jwt: Some(jwt),
        base: base.to_string(),
        owner: Some(account.to_string()),
    })
    .expect("a client for the fixture account")
}

pub(crate) type Received = std::sync::Arc<std::sync::Mutex<Vec<serde_json::Value>>>;

/// A `/api/feedback` that keeps every body it was sent and answers the
/// `n`th with `answers[n]`, the last one again once they run out.
pub(crate) async fn inbox(answers: Vec<(u16, serde_json::Value)>) -> (String, Received) {
    use axum::{extract::Json, http::StatusCode, routing::post, Router};
    let received = Received::default();
    let kept = received.clone();
    let router = Router::new().route(
        FEEDBACK_PATH,
        post(move |Json(body): Json<serde_json::Value>| {
            let mut kept = kept.lock().expect("the received bodies");
            kept.push(body);
            let (status, answer) = answers[(kept.len() - 1).min(answers.len() - 1)].clone();
            async move {
                (
                    StatusCode::from_u16(status).expect("a status"),
                    Json(answer),
                )
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    (base, received)
}
