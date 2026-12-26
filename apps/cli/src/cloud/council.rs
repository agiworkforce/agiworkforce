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
const MAX_QUESTION_CHARS: usize = 100_000;
/// `COUNCIL_LIMITS.maxAttachedChars`, in the same units.
const MAX_ATTACHED_CHARS: usize = 100_000;
/// The scripts whose text takes about one token for each character, as
/// `packages/contracts/types/src/dense-script.ts` has them.
const DENSE_SCRIPTS: [std::ops::RangeInclusive<u16>; 6] = [
    0x1100..=0x11ff,
    0x2e80..=0x9fff,
    0xa960..=0xa97f,
    0xac00..=0xd7ff,
    0xf900..=0xfaff,
    0xff00..=0xffef,
];

/// What the person asks, and beside it the text they piped in, which is never their words.
struct Question {
    text: String,
    attached: Option<String>,
}

/// Why there is no council. `may_run_in` names the chat of one that may have started all the same.
struct StartFailure {
    error: CloudError,
    may_run_in: Option<String>,
}

fn run_path(run_id: &str) -> String {
    format!("{RUNS_PATH}/{}", urlencoding::encode(run_id))
}

fn length(text: &str) -> usize {
    text.encode_utf16().count()
}

fn dense_characters(text: &str) -> usize {
    text.encode_utf16()
        .filter(|unit| DENSE_SCRIPTS.iter().any(|script| script.contains(unit)))
        .count()
}

async fn overview(client: &CloudClient) -> Result<Overview, CloudError> {
    client.get_bounded(COUNCIL_PATH, &[], REPLY_LIMIT).await
}

async fn estimate(
    client: &CloudClient,
    question: &Question,
    config: Option<&Value>,
) -> Result<EstimateReply, CloudError> {
    let read = format!(
        "{}{}",
        question.text,
        question.attached.as_deref().unwrap_or_default()
    );
    let mut body = json!({
        "objectiveChars": length(&read).min(MAX_QUESTION_CHARS),
        "denseChars": dense_characters(&read).min(MAX_QUESTION_CHARS),
    });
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
/// the question and the answer in that chat. `limit` is the one the person was shown.
async fn start(
    client: &CloudClient,
    question: &Question,
    config: Option<&Value>,
    limit: Option<&Value>,
) -> Result<Run, StartFailure> {
    let refused = |error| StartFailure {
        error,
        may_run_in: None,
    };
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
    .await
    .map_err(refused)?;
    let mut request = json!({
        "requestId": uuid::Uuid::new_v4().to_string(),
        "conversationId": conversation.id,
        "userMessageId": uuid::Uuid::new_v4().to_string(),
        "assistantMessageId": uuid::Uuid::new_v4().to_string(),
        "objective": question.text,
        "surface": super::handshake::SOURCE_SURFACE,
    });
    if let Some(config) = config {
        request["config"] = config.clone();
    }
    if let Some(limit) = limit {
        request["limit"] = limit.clone();
    }
    if let Some(attached) = &question.attached {
        request["attached"] = json!([{ "title": "Standard input", "text": attached }]);
    }
    // An answer lost on the way does not say whether the council started. The
    // same request id returns the same council, so asking again starts no other.
    match send_start(client, &request).await {
        Err(
            CloudError::Transport(_)
            | CloudError::Decode(_)
            | CloudError::Api { status: 500.., .. },
        ) => send_start(client, &request)
            .await
            .map_err(|error| StartFailure {
                error,
                may_run_in: Some(conversation.id),
            }),
        outcome => outcome.map_err(refused),
    }
}

async fn send_start(client: &CloudClient, request: &Value) -> Result<Run, CloudError> {
    let body: Value = client
        .post_bounded_timeout(RUNS_PATH, request, REPLY_LIMIT, WRITE_TIMEOUT)
        .await?;
    Run::from_reply(body)
}
