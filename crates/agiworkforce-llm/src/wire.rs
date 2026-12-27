//! Chat wire types shared by every AGI Workforce Rust surface.
//!
//! The serde shapes here are persisted in CLI session files, do not change field names,
//! tags, or defaults without a migration plan.

use serde::{Deserialize, Serialize};

/// A content block within a message (supports text, images, and tool interactions).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum ContentBlock {
    #[serde(rename = "text")]
    Text { text: String },
    /// Base64-encoded image with MIME type (e.g. "image/png"). Created by
    /// image attachment paths (the CLI's `--file / -f` flag). Provider
    /// serializers translate this into the correct provider-specific format.
    #[serde(rename = "image")]
    Image {
        /// MIME type, e.g. "image/png", "image/jpeg", "image/webp", "image/gif".
        mime: String,
        /// Raw base64-encoded bytes (no `data:` prefix, that is added by the
        /// serializer so each provider receives the format it expects).
        data_b64: String,
    },
    #[serde(rename = "document")]
    Document {
        name: String,
        mime: String,
        #[serde(default)]
        data_b64: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        asset_id: Option<String>,
        /// A local estimate retained with the session, outside provider payloads.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        context_tokens: Option<usize>,
    },
    #[serde(rename = "tool_use")]
    ToolUse {
        id: String,
        name: String,
        input: serde_json::Value,
    },
    #[serde(rename = "tool_result")]
    ToolResult {
        tool_use_id: String,
        content: String,
        #[serde(default)]
        is_error: bool,
    },
    #[serde(other, rename = "unknown")]
    Unknown,
}

/// A tool definition to send to the API.
///
/// Note: only `name`, `description`, and `input_schema` are forwarded to the
/// model. The remaining fields are LOCAL metadata for the executor:
/// concurrency hints and per-tool size caps. Each provider serializer
/// explicitly picks the API-bound fields by name, so these extra fields stay
/// client-side.
#[derive(Debug, Clone, Serialize)]
pub struct ToolDefinition {
    pub name: String,
    pub description: String,
    pub input_schema: serde_json::Value,
    /// Tool only reads filesystem / network state; never mutates. Read-only
    /// tools are safe to batch concurrently.
    #[serde(skip)]
    #[serde(default)]
    pub is_read_only: bool,
    /// Tool can run concurrently with other concurrency-safe tools without
    /// races. Defaults to false; only set true after auditing the tool for
    /// shared mutable state.
    #[serde(skip)]
    #[serde(default)]
    pub is_concurrency_safe: bool,
    /// Per-tool override for output truncation in chars. None falls back to
    /// the executor's global cap. Larger for `web_fetch`, smaller for
    /// status-only tools.
    #[serde(skip)]
    #[serde(default)]
    pub max_result_size_chars: Option<usize>,
    /// When `true`, this tool's schema is NOT included in the model's initial
    /// system-prompt tool list. Instead the model must call `tool_search` to
    /// load the schema on demand. Defaults to `false` (always-loaded). Set
    /// `true` for niche tools: Memory, Notebook, Computer, MCP extensions,
    /// skills, keeping the initial payload small. The tool remains fully
    /// executable once its schema is loaded.
    #[serde(skip)]
    #[serde(default)]
    pub should_defer: bool,
    /// Compatibility aliases accepted by executor/schema lookup. Kept local so
    /// reference-compatible names (`Read`, `Bash`, etc.) do not leak into provider
    /// schemas.
    #[serde(skip)]
    #[serde(default)]
    pub aliases: Vec<String>,
    /// Owning runtime lane/module for diagnostics and future delegated work.
    #[serde(skip)]
    #[serde(default)]
    pub owner: String,
    /// Permission intent used by diagnostics and guardrail tests.
    #[serde(skip)]
    #[serde(default)]
    pub permission_class: String,
    /// Stable tags for doctor output, metrics, and future tool-management UI.
    #[serde(skip)]
    #[serde(default)]
    pub diagnostic_tags: Vec<String>,
    /// Registry identity that survives a rename of the provider-facing `name`.
    #[serde(skip)]
    #[serde(default)]
    pub stable_id: String,
    /// Version of this tool's input, result and error contract; bumped on any
    /// incompatible change to them.
    #[serde(skip)]
    #[serde(default)]
    pub contract_version: u32,
    /// Capability family in the cross-surface tool vocabulary
    /// (`AgentEventToolCategory`, kebab-case).
    #[serde(skip)]
    #[serde(default)]
    pub capability: String,
    /// Declared ceiling for one call; the host cancels a call that exceeds it.
    #[serde(skip)]
    #[serde(default)]
    pub timeout_ms: Option<u64>,
    #[serde(skip)]
    #[serde(default)]
    pub result_schema: Option<serde_json::Value>,
    #[serde(skip)]
    #[serde(default)]
    pub error_schema: Option<serde_json::Value>,
}

/// A fully-assembled tool call parsed from a provider response.
///
/// (The CLI re-exports this as `ToolCallResponse`.)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    pub arguments: serde_json::Value,
}

/// Message content, either a simple string or structured content blocks.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum MessageContent {
    Text(String),
    Blocks(Vec<ContentBlock>),
}

/// A single message in a conversation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Message {
    pub role: String,
    pub content: MessageContent,
    /// A message the program wrote in the user's place. It is kept with a
    /// saved chat; no request body carries it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub host_note: bool,
}

impl Message {
    /// Create a simple text message.
    pub fn text(role: &str, text: impl Into<String>) -> Self {
        Self {
            role: role.to_string(),
            content: MessageContent::Text(text.into()),
            host_note: false,
        }
    }

    /// Create a message with content blocks.
    pub fn blocks(role: &str, blocks: Vec<ContentBlock>) -> Self {
        Self {
            role: role.to_string(),
            content: MessageContent::Blocks(blocks),
            host_note: false,
        }
    }

    /// Extract text content from this message (concatenates all text blocks).
    pub fn text_content(&self) -> String {
        match &self.content {
            MessageContent::Text(t) => t.clone(),
            MessageContent::Blocks(blocks) => blocks
                .iter()
                .filter_map(|b| match b {
                    ContentBlock::Text { text } => Some(text.as_str()),
                    ContentBlock::Image { .. }
                    | ContentBlock::Document { .. }
                    | ContentBlock::Unknown
                    | ContentBlock::ToolUse { .. }
                    | ContentBlock::ToolResult { .. } => None,
                })
                .collect::<Vec<_>>()
                .join(""),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_saved_message_with_a_block_this_version_does_not_know_still_loads() {
        let saved = r#"{"role":"user","content":[{"type":"hologram","frames":3},{"type":"text","text":"hi"}]}"#;
        let message: Message = serde_json::from_str(saved).expect("loads");
        let MessageContent::Blocks(blocks) = &message.content else {
            panic!("blocks");
        };
        assert!(matches!(blocks[0], ContentBlock::Unknown));
        assert_eq!(message.text_content(), "hi");
    }

    #[test]
    fn only_a_message_the_program_wrote_is_saved_as_one() {
        let typed = Message::text("user", "hi");
        let note = Message {
            host_note: true,
            ..typed.clone()
        };
        assert_eq!(
            serde_json::to_string(&typed).expect("serialize"),
            r#"{"role":"user","content":"hi"}"#
        );
        for message in [typed, note] {
            let saved = serde_json::to_string(&message).expect("serialize");
            let loaded: Message = serde_json::from_str(&saved).expect("loads");
            assert_eq!(loaded.host_note, message.host_note);
        }
    }

    #[test]
    fn a_document_block_round_trips() {
        let block = ContentBlock::Document {
            name: "brief.pdf".to_string(),
            mime: "application/pdf".to_string(),
            data_b64: String::new(),
            asset_id: Some("asset".to_string()),
            context_tokens: Some(4000),
        };
        let json = serde_json::to_string(&block).expect("serialize");
        assert!(matches!(
            serde_json::from_str::<ContentBlock>(&json).expect("load"),
            ContentBlock::Document {
                asset_id: Some(_),
                context_tokens: Some(4000),
                ..
            }
        ));
    }
}
