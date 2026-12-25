//! Whether the user trusts the folder an ACP editor opened.
//!
//! An editor starts this program itself, in folders nobody has looked at yet,
//! so an untrusted one opens with every restriction in force and the user is
//! asked at the first prompt. This program asks that question, in a form: a
//! client may answer permission requests by itself, and the model writes
//! those, so neither may stand for the user's word.

use std::path::PathBuf;
use std::sync::Arc;

use agiworkforce_app_server::DeveloperSessionHost;
use anyhow::Result;
use async_trait::async_trait;
use serde_json::{json, Value};

const ANSWER_FIELD: &str = "trust";
const TRUST: &str = "trust";
const RESTRICTED: &str = "restricted";
const QUESTION: &str = "Trust this folder?";
const CONSEQUENCE: &str =
    "If you do, AGI can load its instructions, tools and hooks, and those can run commands.";
const POLICY_FORBIDS: &str =
    "Your organization's managed policy does not allow trusting folders on this device.";

#[async_trait]
pub trait FolderTrust: Send + Sync {
    /// The folder a grant covers, as the user knows it.
    fn folder(&self) -> String;
    fn is_trusted(&self) -> bool;
    fn grants_allowed(&self) -> bool;
    /// Record the user's grant, the way `agi init` does.
    async fn grant(&self) -> Result<()>;
    /// A host that works in the folder with what it supplies.
    async fn reopen(&self) -> Result<Arc<dyn DeveloperSessionHost>>;
}

type Reopen = Box<dyn Fn() -> Result<super::CliDeveloperSessionHost> + Send + Sync>;

pub struct CliFolderTrust {
    root: PathBuf,
    reopen: Reopen,
}

impl CliFolderTrust {
    pub fn new(root: PathBuf, reopen: Reopen) -> Self {
        Self { root, reopen }
    }
}

#[async_trait]
impl FolderTrust for CliFolderTrust {
    fn folder(&self) -> String {
        let folder = crate::project_scope::resolve_project_scope(&self.root);
        crate::terminal_text::sanitize_single_line(&folder.display().to_string()).into_owned()
    }

    fn is_trusted(&self) -> bool {
        crate::trust::is_trusted(&self.root)
    }

    fn grants_allowed(&self) -> bool {
        crate::trust::grants_allowed()
    }

    async fn grant(&self) -> Result<()> {
        let root = self.root.clone();
        let status = tokio::task::spawn_blocking(move || crate::trust::grant(&root)).await??;
        anyhow::ensure!(
            status.state.is_trusted(),
            "{}",
            status
                .reason
                .unwrap_or_else(|| "the decision could not be read back".to_string())
        );
        Ok(())
    }

    async fn reopen(&self) -> Result<Arc<dyn DeveloperSessionHost>> {
        let host = Arc::new((self.reopen)()?);
        host.prepare().await;
        Ok(host)
    }
}

/// Who wrote a form. The model can write one that looks like this program's
/// own, so a client shows the difference: `host` is this program, `agent` is
/// the model. A form without the field is to be shown as the agent's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Asker {
    Host,
    Agent,
}

/// `_meta` for a form, under a reverse-DNS key as the protocol asks of an
/// extension.
pub(super) fn asked_by(asker: Asker) -> Value {
    json!({
        "com.agiworkforce/form": {
            "askedBy": match asker {
                Asker::Host => "host",
                Asker::Agent => "agent",
            },
        },
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum TrustAnswer {
    Trust,
    Restricted,
}

pub(super) fn question(session_id: &str, folder: &str, grants_allowed: bool) -> Value {
    let mut options = Vec::new();
    if grants_allowed {
        options.push(json!({ "const": TRUST, "title": "Trust this folder" }));
    }
    options.push(json!({
        "const": RESTRICTED,
        "title": "Keep it restricted",
        "description": "No commands, and nothing the folder supplies is loaded.",
    }));
    let about = if grants_allowed {
        CONSEQUENCE
    } else {
        POLICY_FORBIDS
    };
    json!({
        "sessionId": session_id,
        "mode": "form",
        "_meta": asked_by(Asker::Host),
        "message": format!("{QUESTION} {about}\n\n{folder}"),
        "requestedSchema": {
            "type": "object",
            "properties": {
                ANSWER_FIELD: {
                    "type": "string",
                    "title": QUESTION,
                    "description": about,
                    "oneOf": options,
                },
            },
            "required": [ANSWER_FIELD],
        },
    })
}

/// What the user chose. `None` ends the turn: the form was declined or
/// closed, or carries an answer that was not offered.
pub(super) fn answer(reply: &Value, grants_allowed: bool) -> Option<TrustAnswer> {
    if reply.get("action").and_then(Value::as_str) != Some("accept") {
        return None;
    }
    match reply
        .pointer(&format!("/content/{ANSWER_FIELD}"))
        .and_then(Value::as_str)?
    {
        TRUST if grants_allowed => Some(TrustAnswer::Trust),
        RESTRICTED => Some(TrustAnswer::Restricted),
        _ => None,
    }
}

/// What a client that draws no form is told instead of being asked.
pub(super) fn restricted_notice(grants_allowed: bool) -> String {
    let way_out = if grants_allowed {
        "To trust it, run `agi init` in this folder in a terminal, then start a new session."
    } else {
        POLICY_FORBIDS
    };
    format!(
        "This folder is not trusted, so commands are off here, and its instructions, hooks and MCP servers are not loaded. {way_out}"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_policy_that_forbids_grants_leaves_the_answer_out_and_says_why() {
        let offered = |grants_allowed| {
            question("s", "/repo", grants_allowed)["requestedSchema"]["properties"][ANSWER_FIELD]
                ["oneOf"]
                .as_array()
                .expect("answers")
                .iter()
                .map(|option| option["title"].as_str().expect("title").to_string())
                .collect::<Vec<_>>()
        };
        assert_eq!(offered(true), ["Trust this folder", "Keep it restricted"]);
        assert_eq!(offered(false), ["Keep it restricted"]);
        let message = question("s", "/repo", false)["message"].to_string();
        assert!(message.contains("managed policy"), "{message}");
        assert!(restricted_notice(false).contains("managed policy"));

        let trusting = json!({ "action": "accept", "content": { "trust": "trust" } });
        assert_eq!(answer(&trusting, true), Some(TrustAnswer::Trust));
        assert_eq!(answer(&trusting, false), None);
    }

    #[test]
    fn only_an_accepted_form_with_an_offered_answer_counts() {
        for reply in [
            json!({ "action": "decline" }),
            json!({ "action": "cancel", "content": { "trust": "trust" } }),
            json!({ "action": "accept" }),
            json!({ "action": "accept", "content": { "trust": "yes" } }),
            json!({ "outcome": { "outcome": "selected", "optionId": "trust" } }),
        ] {
            assert_eq!(answer(&reply, true), None, "{reply}");
        }
    }
}
