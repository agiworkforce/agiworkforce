//! Council replies shaped by `packages/contracts/cloud-contracts/src/council.ts`.

use std::sync::{Arc, Mutex};

use serde_json::{json, Value};

use super::wire::{EstimateReply, Overview, Run};
use super::CloudClient;

pub const RUN_ID: &str = "00000000-0000-4000-8000-000000000001";

fn all() -> Value {
    serde_json::from_str(include_str!("fixtures.json")).expect("the council fixtures")
}

pub fn overview_value() -> Value {
    all()["overview"].take()
}

pub fn overview() -> Overview {
    serde_json::from_value(overview_value()).expect("overview")
}

pub fn estimate_value() -> Value {
    all()["estimate"].take()
}

pub fn estimate() -> EstimateReply {
    serde_json::from_value(estimate_value()).expect("estimate")
}

pub fn with(mut value: Value, change: Value) -> Value {
    for (key, item) in change.as_object().expect("a change") {
        value[key.as_str()] = item.clone();
    }
    value
}

pub fn ended_value() -> Value {
    all()["run"].take()
}

pub fn ended() -> Run {
    Run::read(ended_value()).expect("run")
}

/// A council at work in `stage`, with the first agents' statuses; the others wait.
pub fn working_value(revision: u64, stage: &str, statuses: &[&str]) -> Value {
    let mut run = with(
        ended_value(),
        json!({
            "revision": revision, "state": "running", "outcome": null, "stage": stage,
            "completedAt": null, "answer": null, "canContinue": false, "checks": [],
            "disagreements": [], "limitations": [],
        }),
    );
    for at in 0..5 {
        run["agents"][at]["status"] = json!(statuses.get(at).unwrap_or(&"waiting"));
    }
    run
}

pub fn held_value(reason: &str, message: &str) -> Value {
    with(
        working_value(4, "work", &["done"]),
        json!({ "state": "paused", "hold": { "reason": reason, "message": message } }),
    )
}

pub fn held(reason: &str, message: &str) -> Run {
    Run::read(held_value(reason, message)).expect("run")
}

fn client(base: String) -> CloudClient {
    use base64::Engine;
    let claims = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(br#"{"sub":"person"}"#);
    CloudClient::from_managed_context(&crate::tier_cache::ManagedRequestContext {
        jwt: Some(format!("e30.{claims}.fixture")),
        base,
        owner: Some("person".to_string()),
    })
    .expect("a fixture account client")
}

/// One request the mock account received.
#[derive(Debug, Clone)]
pub struct Asked {
    pub path: String,
    pub query: String,
    pub body: Value,
}

/// An account server that gives each request to `reply` and notes it.
pub async fn account(
    reply: impl Fn(&Asked, usize) -> (u16, Value) + Send + Sync + 'static,
) -> (CloudClient, Arc<Mutex<Vec<Asked>>>) {
    let asked = Arc::new(Mutex::new(Vec::new()));
    let noted = Arc::clone(&asked);
    let reply = Arc::new(reply);
    let router = axum::Router::new().fallback(move |uri: axum::http::Uri, body: String| {
        let request = Asked {
            path: uri.path().to_string(),
            query: uri.query().unwrap_or_default().to_string(),
            body: serde_json::from_str(&body).unwrap_or(Value::Null),
        };
        let turn = {
            let mut noted = noted.lock().expect("notes");
            noted.push(request.clone());
            noted.len()
        };
        let (status, value) = reply(&request, turn);
        async move {
            (
                axum::http::StatusCode::from_u16(status).expect("a status"),
                axum::Json(value),
            )
        }
    });
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind the account");
    let client = client(format!(
        "http://{}",
        listener.local_addr().expect("address")
    ));
    tokio::spawn(async move { axum::serve(listener, router).await });
    (client, asked)
}

pub fn changed(run: Value) -> (u16, Value) {
    (200, json!({ "changed": true, "run": run }))
}

pub fn refused(status: u16, message: &str) -> (u16, Value) {
    (status, json!({ "error": { "message": message } }))
}
