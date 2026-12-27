use agiworkforce_protocol::developer_session::ApprovalAskReason;
use anyhow::Result;

use crate::mcp;
use crate::teams;
use crate::tools;

/// Team tool names handled by the team manager.
pub(super) const TEAM_TOOL_NAMES: &[&str] = &[
    "spawn_teammate",
    "send_message",
    "team_task",
    "read_messages",
    "list_teammates",
];

/// Check if a tool name is a team tool.
pub(super) fn is_team_tool(name: &str) -> bool {
    TEAM_TOOL_NAMES.contains(&name)
}

/// Execute a team tool, routing to the appropriate handler in teams.rs.
pub(super) async fn execute_team_tool(
    team_manager: &Option<teams::TeamManager>,
    name: &str,
    args: &std::collections::HashMap<String, String>,
    // The authenticated identity of the executing team member. Forces the
    // message sender and the inbox a read drains, so a turn cannot forge a
    // message "from" another teammate or take its messages.
    acting_sender: Option<&str>,
) -> Result<tools::ToolResult> {
    let tm = match team_manager {
        Some(tm) => tm,
        None => {
            return Ok(tools::ToolResult {
                tool_name: name.to_string(),
                success: false,
                output: "Team mode is not enabled. Use --team flag or AGI_TEAM=1.".to_string(),
            });
        }
    };

    match name {
        "send_message" => teams::execute_send_message(tm, args, acting_sender).await,
        "team_task" => teams::execute_team_task(tm, args).await,
        "read_messages" => teams::execute_read_messages(tm, args, acting_sender).await,
        "list_teammates" => teams::execute_list_teammates(tm).await,
        _ => Ok(tools::ToolResult {
            tool_name: name.to_string(),
            success: false,
            output: format!("Unknown team tool: {}", name),
        }),
    }
}

/// Execute an MCP tool via the manager, returning a ToolResult.
pub(super) async fn execute_mcp_tool(
    mcp_manager: &mut Option<mcp::McpManager>,
    name: &str,
    arguments: serde_json::Value,
    privacy_mode: super::PrivacyMode,
    require_confirmation: bool,
    approval_callback: Option<tools::ApprovalCallback>,
    workspace_root: Option<&std::path::Path>,
) -> Result<tools::ToolResult> {
    match mcp_manager {
        Some(ref mut mgr) => {
            let (server_name, tool_name) = match mgr.tool_identity(name, privacy_mode) {
                Ok(identity) => identity,
                Err(error) => {
                    return Ok(tools::ToolResult {
                        tool_name: name.to_string(),
                        success: false,
                        output: format!("MCP tool error: {error:#}"),
                    });
                }
            };
            // A rule that matched is the person's or the organization's word
            // that this tool asks first, so it prompts in every mode, the way
            // a rule on a built-in tool does. Only a tool no rule names
            // follows the session's own approval setting.
            let (decision, ruled) = match workspace_root {
                Some(root) => {
                    let policy = crate::platform::policy::PolicyEngine::load_layered(root)?;
                    let resolution = policy.resolve_mcp(&server_name, &tool_name);
                    let ruled = resolution.layer.is_some();
                    (
                        crate::features::exec::tools::effective_workspace_policy_decision(
                            resolution,
                            crate::features::exec::tools::workspace_policy_is_trusted(root),
                        ),
                        ruled,
                    )
                }
                None => (crate::platform::policy::PolicyDecision::Ask, false),
            };
            let explicit_ask = ruled && decision == crate::platform::policy::PolicyDecision::Ask;
            let require_confirmation = match decision {
                crate::platform::policy::PolicyDecision::Deny => {
                    return Ok(tools::ToolResult {
                        tool_name: name.to_string(),
                        success: false,
                        output: format!(
                            "MCP tool '{tool_name}' from server '{server_name}' is blocked by your permission rules and was not run."
                        ),
                    });
                }
                crate::platform::policy::PolicyDecision::Allow => false,
                crate::platform::policy::PolicyDecision::Ask => {
                    require_confirmation || explicit_ask
                }
            };
            if require_confirmation
                && !request_mcp_tool_approval(
                    approval_callback.as_ref(),
                    &server_name,
                    &tool_name,
                    &arguments,
                    explicit_ask,
                )
                .await
            {
                return Ok(tools::ToolResult {
                    tool_name: name.to_string(),
                    success: false,
                    output: format!(
                        "MCP tool '{tool_name}' from server '{server_name}' was not approved."
                    ),
                });
            }

            tools::note_untraced_writer();
            match mgr.execute_tool(name, arguments, privacy_mode).await {
                Ok(output) => Ok(tools::ToolResult {
                    tool_name: name.to_string(),
                    success: !output.is_error,
                    output: output.text,
                }),
                Err(e) => Ok(tools::ToolResult {
                    tool_name: name.to_string(),
                    success: false,
                    output: format!("MCP tool error: {e:#}"),
                }),
            }
        }
        None => Ok(tools::ToolResult {
            tool_name: name.to_string(),
            success: false,
            output: "No MCP connection available for this tool".to_string(),
        }),
    }
}

async fn request_mcp_tool_approval(
    approval_callback: Option<&tools::ApprovalCallback>,
    server_name: &str,
    tool_name: &str,
    arguments: &serde_json::Value,
    explicit_decision: bool,
) -> bool {
    let request = crate::tui::approval_broker::ApprovalRequest::new(
        crate::tui::approval_broker::ApprovalRequestKind::McpTool {
            server_name: server_name.to_string(),
            tool_name: tool_name.to_string(),
        },
        format!("Allow MCP tool '{tool_name}' from server '{server_name}'?"),
        crate::approval_details::approval_detail(arguments),
    )
    .with_full_step(arguments.to_string());
    // A turn-wide grant never covers a tool a rule asks about.
    let request = if explicit_decision {
        request
            .because(ApprovalAskReason::PolicyRule)
            .requiring_explicit_decision()
    } else {
        request.because(ApprovalAskReason::PermissionMode)
    };

    if let Some(decision) = tools::request_approval(approval_callback, request).await {
        return tools::approval_allows(decision);
    }

    if !crate::interactive::can_prompt() {
        return false;
    }

    crate::output::confirm(
        format!("Allow MCP tool '{tool_name}' from server '{server_name}'?"),
        false,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[tokio::test]
    async fn mcp_tool_approval_denial_is_fail_closed() {
        let callback: crate::tools::ApprovalCallback = std::sync::Arc::new(|request| {
            Box::pin(async move {
                assert!(matches!(
                    request.kind,
                    crate::tui::approval_broker::ApprovalRequestKind::McpTool {
                        ref server_name,
                        ref tool_name,
                    } if server_name == "docs" && tool_name == "search"
                ));
                assert_eq!(
                    request.full_step.as_deref(),
                    Some(r#"{"query":"private source"}"#)
                );
                crate::tui::approval_broker::ApprovalDecision::Deny
            })
        });

        let allowed = request_mcp_tool_approval(
            Some(&callback),
            "docs",
            "search",
            &serde_json::json!({"query": "private source"}),
            false,
        )
        .await;

        assert!(!allowed);
    }

    #[tokio::test]
    async fn an_mcp_tool_counts_as_a_writer_once_it_is_allowed_to_run() {
        use crate::tui::approval_broker::ApprovalDecision;

        for (decision, started) in [
            (ApprovalDecision::Deny, false),
            (ApprovalDecision::AllowOnce, true),
        ] {
            let writer = tools::UntracedWriter::default();
            let asked = writer.clone();
            let callback: crate::tools::ApprovalCallback = std::sync::Arc::new(move |_| {
                assert!(!asked.has_started(), "the question is still open");
                Box::pin(async move { decision })
            });
            let mut manager = Some(mcp::McpManager::with_discovered_stdio_tool_for_test(
                "docs", "search",
            ));

            let _ = writer
                .clone()
                .watch(execute_mcp_tool(
                    &mut manager,
                    &mcp::mcp_tool_name("docs", "search"),
                    serde_json::json!({}),
                    crate::agent::PrivacyMode::Local,
                    true,
                    Some(callback),
                    None,
                ))
                .await;

            assert_eq!(writer.has_started(), started, "{decision:?}");
        }
    }

    #[tokio::test]
    async fn mcp_dispatch_does_not_reach_the_server_after_denial() {
        let callback: crate::tools::ApprovalCallback = std::sync::Arc::new(|_| {
            Box::pin(async { crate::tui::approval_broker::ApprovalDecision::Deny })
        });
        let mut manager = Some(mcp::McpManager::with_discovered_stdio_tool_for_test(
            "docs", "search",
        ));

        let result = execute_mcp_tool(
            &mut manager,
            &mcp::mcp_tool_name("docs", "search"),
            serde_json::json!({"query": "private source"}),
            crate::agent::PrivacyMode::Local,
            true,
            Some(callback),
            None,
        )
        .await
        .expect("denial is a structured tool result");

        assert!(!result.success);
        assert!(result.output.contains("was not approved"));
        assert!(!result.output.contains("server not connected"));
    }

    fn counting_denier(
        asked: &std::sync::Arc<std::sync::atomic::AtomicUsize>,
    ) -> crate::tools::ApprovalCallback {
        let asked = std::sync::Arc::clone(asked);
        std::sync::Arc::new(move |_| {
            asked.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            Box::pin(async { crate::tui::approval_broker::ApprovalDecision::Deny })
        })
    }

    fn workspace_with_mcp_rule(decision: &str) -> tempfile::TempDir {
        let workspace = tempfile::tempdir().expect("workspace");
        std::fs::create_dir_all(workspace.path().join(".agiworkforce")).expect("policy dir");
        std::fs::write(
            workspace.path().join(".agiworkforce/policy.toml"),
            format!(
                "[[rules]]\ntool = \"{}\"\ndecision = \"{decision}\"\n",
                crate::platform::policy::mcp_rule_target("docs", Some("search"))
            ),
        )
        .expect("policy");
        workspace
    }

    #[tokio::test]
    async fn an_ask_rule_on_an_mcp_tool_prompts_when_the_session_skips_approvals() {
        let workspace = workspace_with_mcp_rule("ask");
        let asked = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let mut manager = Some(mcp::McpManager::with_discovered_stdio_tool_for_test(
            "docs", "search",
        ));

        let result = execute_mcp_tool(
            &mut manager,
            &mcp::mcp_tool_name("docs", "search"),
            serde_json::json!({"query": "private source"}),
            crate::agent::PrivacyMode::Local,
            false,
            Some(counting_denier(&asked)),
            Some(workspace.path()),
        )
        .await
        .expect("denial is a structured tool result");

        assert_eq!(asked.load(std::sync::atomic::Ordering::SeqCst), 1);
        assert!(!result.success);
        assert!(result.output.contains("was not approved"));
    }

    #[tokio::test]
    async fn an_mcp_tool_no_rule_names_still_skips_the_prompt_when_the_session_skips_approvals() {
        let workspace = tempfile::tempdir().expect("workspace");
        let asked = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let mut manager = Some(mcp::McpManager::with_discovered_stdio_tool_for_test(
            "docs", "search",
        ));

        let result = execute_mcp_tool(
            &mut manager,
            &mcp::mcp_tool_name("docs", "search"),
            serde_json::json!({"query": "private source"}),
            crate::agent::PrivacyMode::Local,
            false,
            Some(counting_denier(&asked)),
            Some(workspace.path()),
        )
        .await
        .expect("the call reaches the manager");

        assert_eq!(asked.load(std::sync::atomic::Ordering::SeqCst), 0);
        assert!(!result.output.contains("was not approved"));
    }

    #[test]
    fn team_tool_catalog_matches_team_dispatchers() {
        let catalog_names: BTreeSet<String> = crate::runtime::tool_catalog::team_tool_definitions()
            .into_iter()
            .map(|tool| tool.name)
            .collect();
        let dispatcher_names: BTreeSet<String> = TEAM_TOOL_NAMES
            .iter()
            .map(|name| name.to_string())
            .collect();

        assert_eq!(catalog_names, dispatcher_names);
    }
}
