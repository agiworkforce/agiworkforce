use anyhow::{anyhow, Result};
use serde_json::{json, Value};

use crate::tools::{self, ApprovalCallback};
use crate::tui::approval_broker::{ApprovalRequest, ApprovalRequestKind};

const TOOL_APPROVAL_REQUEST_EVENT: &str = "x_tool_approval_request";
const AGENT_EVENT: &str = "x_agent_event";
const APPROVAL_REQUESTED: &str = "approval-requested";
pub(crate) const CONNECTOR_HOST: &str = "AGI";

tokio::task_local! {
    static MANAGED_TOOL_APPROVAL: ManagedToolApproval;
}

#[derive(Clone)]
pub struct ManagedToolApproval {
    pub callback: Option<ApprovalCallback>,
    pub require_confirmation: bool,
}

pub async fn with_managed_tool_approval<F: std::future::Future>(
    approval: ManagedToolApproval,
    future: F,
) -> F::Output {
    MANAGED_TOOL_APPROVAL.scope(approval, future).await
}

pub(super) struct PendingCall {
    tool_call_id: String,
    name: String,
    args: Value,
    summary: Option<String>,
    /// The server's hash of this exact call, returned with an approval.
    action_hash: Option<String>,
}

#[derive(Default)]
pub(super) struct ManagedApprovalPause {
    run_id: Option<String>,
    calls: Vec<PendingCall>,
}

impl ManagedApprovalPause {
    pub(super) fn observe(&mut self, event: &str, data: &Value) {
        match event {
            agiworkforce_llm::AGENT_RUN_ID_EVENT => {
                if let Some(run_id) = data.get("value").and_then(Value::as_str) {
                    self.run_id = Some(run_id.to_string());
                }
            }
            TOOL_APPROVAL_REQUEST_EVENT => {
                if let (Some(id), Some(name)) =
                    (text_field(data, "tool_call_id"), text_field(data, "name"))
                {
                    self.record(id, name, data.get("args").cloned(), None, action_hash(data));
                }
            }
            AGENT_EVENT => {
                let Some(event) = data.get("event") else {
                    return;
                };
                if event.get("type").and_then(Value::as_str) != Some(APPROVAL_REQUESTED) {
                    return;
                }
                if let (Some(id), Some(name)) =
                    (text_field(event, "toolCallId"), text_field(event, "name"))
                {
                    self.record(
                        id,
                        name,
                        event.get("input").cloned(),
                        text_field(event, "summary").map(str::to_string),
                        None,
                    );
                }
            }
            _ => {}
        }
    }

    pub(super) fn take_pending(&mut self) -> Result<Option<(String, Vec<PendingCall>)>> {
        if self.calls.is_empty() {
            return Ok(None);
        }
        let calls = std::mem::take(&mut self.calls);
        let run_id = self.run_id.take().ok_or_else(|| {
            anyhow!("AGI paused this turn for approval but did not say which run to resume.")
        })?;
        Ok(Some((run_id, calls)))
    }

    fn record(
        &mut self,
        id: &str,
        name: &str,
        args: Option<Value>,
        summary: Option<String>,
        action_hash: Option<String>,
    ) {
        if let Some(existing) = self.calls.iter_mut().find(|call| call.tool_call_id == id) {
            if existing.summary.is_none() {
                existing.summary = summary;
            }
            if existing.action_hash.is_none() {
                existing.action_hash = action_hash;
            }
            if existing.args.is_null() {
                existing.args = args.unwrap_or(Value::Null);
            }
            return;
        }
        self.calls.push(PendingCall {
            tool_call_id: id.to_string(),
            name: name.to_string(),
            args: args.unwrap_or(Value::Null),
            summary,
            action_hash,
        });
    }
}

pub(super) async fn decide(calls: &[PendingCall]) -> Vec<Value> {
    let approval = MANAGED_TOOL_APPROVAL.try_with(Clone::clone).ok();
    let mut decisions = Vec::with_capacity(calls.len());
    for call in calls {
        let approved = match &approval {
            Some(approval) if !approval.require_confirmation => true,
            Some(approval) => ask(approval.callback.as_ref(), call).await,
            None => ask(None, call).await,
        };
        let mut decision = json!({
            "tool_call_id": call.tool_call_id,
            "decision": if approved { "approved" } else { "rejected" },
        });
        // An approval counts only for the action it was shown; a denial authorises nothing.
        if let (true, Some(hash)) = (approved, &call.action_hash) {
            decision["action_hash"] = json!(hash);
        }
        decisions.push(decision);
    }
    decisions
}

async fn ask(callback: Option<&ApprovalCallback>, call: &PendingCall) -> bool {
    let title = match &call.summary {
        Some(summary) => format!("{summary}: allow '{}'?", call.name),
        None => format!("Allow connector action '{}'?", call.name),
    };
    let request = ApprovalRequest::new(
        ApprovalRequestKind::McpTool {
            server_name: CONNECTOR_HOST.to_string(),
            tool_name: call.name.clone(),
        },
        title.clone(),
        crate::approval_details::approval_detail(&call.args),
    );
    if let Some(decision) = tools::request_approval(callback, request).await {
        return tools::approval_allows(decision);
    }
    if !crate::interactive::can_prompt() {
        return false;
    }
    crate::output::confirm(title, false)
}

/// The hash is echoed, never computed: a value that is not a SHA-256 digest is
/// dropped so the server refuses the approval rather than binding it to nothing.
fn action_hash(data: &Value) -> Option<String> {
    text_field(data, "action_hash")
        .filter(|hash| {
            hash.len() == 64 && hash.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        })
        .map(str::to_string)
}

fn text_field<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value
        .get(key)
        .and_then(Value::as_str)
        .filter(|text| !text.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HASH: &str = "ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12ab12";

    fn approval_request(hash: Option<&str>) -> Value {
        let mut data = json!({
            "tool_call_id": "call_1",
            "name": "send_email",
            "args": { "to": "a@example.com" },
        });
        if let Some(hash) = hash {
            data["action_hash"] = json!(hash);
        }
        data
    }

    fn agent_event() -> Value {
        json!({ "event": {
            "type": APPROVAL_REQUESTED,
            "toolCallId": "call_1",
            "name": "send_email",
            "summary": "Send an email",
            "input": { "to": "a@example.com" },
        } })
    }

    fn pause_with(events: &[(&str, Value)]) -> Vec<PendingCall> {
        let mut pause = ManagedApprovalPause::default();
        pause.observe(
            agiworkforce_llm::AGENT_RUN_ID_EVENT,
            &json!({ "value": "run_1" }),
        );
        for (event, data) in events {
            pause.observe(event, data);
        }
        pause
            .take_pending()
            .expect("a run id")
            .expect("a pending call")
            .1
    }

    async fn approved(calls: &[PendingCall]) -> Vec<Value> {
        let approval = ManagedToolApproval {
            callback: None,
            require_confirmation: false,
        };
        with_managed_tool_approval(approval, decide(calls)).await
    }

    #[tokio::test]
    async fn an_approval_echoes_the_hash_the_request_carried() {
        let calls = pause_with(&[(TOOL_APPROVAL_REQUEST_EVENT, approval_request(Some(HASH)))]);

        let decisions = approved(&calls).await;

        assert_eq!(decisions[0]["decision"], "approved");
        assert_eq!(decisions[0]["action_hash"], HASH);
    }

    #[tokio::test]
    async fn the_hash_survives_whichever_event_arrives_first() {
        for events in [
            vec![
                (TOOL_APPROVAL_REQUEST_EVENT, approval_request(Some(HASH))),
                (AGENT_EVENT, agent_event()),
            ],
            vec![
                (AGENT_EVENT, agent_event()),
                (TOOL_APPROVAL_REQUEST_EVENT, approval_request(Some(HASH))),
            ],
        ] {
            let calls = pause_with(&events);
            assert_eq!(calls.len(), 1);
            assert_eq!(approved(&calls).await[0]["action_hash"], HASH);
        }
    }

    #[tokio::test]
    async fn a_denial_carries_no_hash() {
        let calls = pause_with(&[(TOOL_APPROVAL_REQUEST_EVENT, approval_request(Some(HASH)))]);
        let approval = ManagedToolApproval {
            callback: None,
            require_confirmation: true,
        };

        let decisions = with_managed_tool_approval(approval, async {
            // No callback and no terminal to prompt: the call is refused.
            decide(&calls).await
        })
        .await;

        assert_eq!(decisions[0]["decision"], "rejected");
        assert!(decisions[0].get("action_hash").is_none());
    }

    #[tokio::test]
    async fn a_request_without_a_hash_sends_none() {
        let calls = pause_with(&[(TOOL_APPROVAL_REQUEST_EVENT, approval_request(None))]);

        let decisions = approved(&calls).await;

        assert_eq!(decisions[0]["decision"], "approved");
        assert!(decisions[0].get("action_hash").is_none());
    }

    #[test]
    fn a_malformed_hash_is_not_echoed() {
        let calls = pause_with(&[(
            TOOL_APPROVAL_REQUEST_EVENT,
            approval_request(Some("not-a-hash")),
        )]);

        assert!(calls[0].action_hash.is_none());
    }
}
