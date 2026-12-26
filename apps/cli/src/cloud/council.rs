//! The hosted LLM Council, asked for and followed from the terminal. The server
//! plans, runs, prices and limits a council; this side asks, shows and follows.
//! Shapes: `packages/contracts/cloud-contracts/src/council.ts`.

pub mod command;
mod follow;
mod render;
mod wire;

#[cfg(test)]
mod fixtures;

use std::time::Duration;

use agiworkforce_protocol::account_cloud::CloudConversationCreateParams;
use serde_json::{json, Value};

use super::{CloudClient, CloudError};
use wire::{EstimateReply, Overview, Poll, Run};

const COUNCIL_PATH: &str = "/api/council";
const ESTIMATE_PATH: &str = "/api/council/estimate";
const RUNS_PATH: &str = "/api/council/runs";
/// A council's whole state: up to 32 agents with their tasks and messages.
const REPLY_LIMIT: usize = 16 * 1024 * 1024;
/// The start and the actions read and screen the request before they answer.
const WRITE_TIMEOUT: Duration = Duration::from_secs(75);
/// `COUNCIL_LIMITS.maxObjectiveChars`, in the UTF-16 units the server counts.
pub(super) const MAX_QUESTION_CHARS: usize = 100_000;

fn run_path(run_id: &str) -> String {
    format!("{RUNS_PATH}/{}", urlencoding::encode(run_id))
}

fn question_length(question: &str) -> usize {
    question.encode_utf16().count()
}

async fn overview(client: &CloudClient) -> Result<Overview, CloudError> {
    client.get_bounded(COUNCIL_PATH, &[], REPLY_LIMIT).await
}

async fn estimate(
    client: &CloudClient,
    question: &str,
    config: Option<&Value>,
) -> Result<EstimateReply, CloudError> {
    let mut body = json!({ "objectiveChars": question_length(question) });
    if let Some(config) = config {
        body["config"] = config.clone();
    }
    client.post_bounded(ESTIMATE_PATH, &body, REPLY_LIMIT).await
}

async fn poll(client: &CloudClient, run_id: &str, since: Option<u64>) -> Result<Poll, CloudError> {
    let query: Vec<(&str, String)> = since
        .map(|revision| ("since", revision.to_string()))
        .into_iter()
        .collect();
    let body: Value = client
        .get_bounded(&run_path(run_id), &query, REPLY_LIMIT)
        .await?;
    Poll::read(body)
}

async fn act(client: &CloudClient, run_id: &str, action: &Value) -> Result<Run, CloudError> {
    let body: Value = client
        .post_bounded_timeout(
            &format!("{}/actions", run_path(run_id)),
            action,
            REPLY_LIMIT,
            WRITE_TIMEOUT,
        )
        .await?;
    Run::from_reply(body)
}

/// Opens a chat for the question and starts a council in it. The server saves
/// the question and the answer in that chat.
async fn start(
    client: &CloudClient,
    question: &str,
    config: Option<&Value>,
) -> Result<Run, CloudError> {
    let conversation = super::chat::create_history_conversation(
        client,
        &CloudConversationCreateParams {
            project_id: None,
            workspace: None,
            scope: client.owner().to_string(),
            id: uuid::Uuid::new_v4().to_string(),
        },
        None,
    )
    .await?;
    let mut request = json!({
        "requestId": uuid::Uuid::new_v4().to_string(),
        "conversationId": conversation.id,
        "userMessageId": uuid::Uuid::new_v4().to_string(),
        "assistantMessageId": uuid::Uuid::new_v4().to_string(),
        "objective": question,
        "surface": super::handshake::SOURCE_SURFACE,
    });
    if let Some(config) = config {
        request["config"] = config.clone();
    }
    // An answer lost on the way does not say whether the council started. The
    // same request id returns the same council, so asking again starts no other.
    match send_start(client, &request).await {
        Err(CloudError::Transport(_) | CloudError::Api { status: 500.., .. }) => {
            send_start(client, &request).await
        }
        outcome => outcome,
    }
}

async fn send_start(client: &CloudClient, request: &Value) -> Result<Run, CloudError> {
    let body: Value = client
        .post_bounded_timeout(RUNS_PATH, request, REPLY_LIMIT, WRITE_TIMEOUT)
        .await?;
    Run::from_reply(body)
}
