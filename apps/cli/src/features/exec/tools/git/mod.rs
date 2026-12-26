use std::collections::HashMap;

use agiworkforce_protocol::developer_session::ApprovalAskReason;
use anyhow::Result;

use super::common::describe_command;
use super::{approval_allows, request_approval, ApprovalCallback, ToolResult};
use crate::tui::approval_broker::{ApprovalDecision, ApprovalRequest, ApprovalRequestKind};

mod operations;

pub(super) use operations::{execute_git_tool, hook_gate, GatedGit};

pub(super) fn worktree_permission_command(
    tool_name: &str,
    args: &HashMap<String, String>,
) -> Option<String> {
    match tool_name {
        "enter_worktree" => args
            .get("branch")
            .filter(|branch| !branch.is_empty())
            .map(|branch| {
                format!(
                    "git worktree add {} {branch}",
                    args.get("target_dir")
                        .map(String::as_str)
                        .unwrap_or("<auto-dir>")
                )
            }),
        "exit_worktree" => args
            .get("path")
            .filter(|path| !path.is_empty())
            .map(|path| format!("git worktree remove {path}")),
        _ => None,
    }
}

async fn worktree_approval_denial(
    tool_name: &str,
    prompt: &str,
    permission_command: &str,
    require_confirmation: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Option<ToolResult> {
    if !require_confirmation {
        return None;
    }

    let perms = crate::permissions::PermissionStore::load_or_ask();
    match perms.check_command(permission_command) {
        Some(true) => None,
        Some(false) => Some(ToolResult {
            tool_name: tool_name.to_string(),
            success: false,
            output: format!(
                "Worktree action is denied by saved permissions. Use /permissions reset to clear.\n{}",
                describe_command(permission_command)
            ),
        }),
        None => {
            if let Some(decision) = request_approval(
                approval_callback,
                ApprovalRequest::new(
                    ApprovalRequestKind::Exec {
                        command: permission_command.to_string(),
                    },
                    prompt,
                    vec![describe_command(permission_command)],
                )
                .because(ApprovalAskReason::PermissionMode)
                .person_must_allow_if(super::bash::reaches_outside_the_workspace(
                    permission_command,
                ))
                .saving_session_allow()
                .saving_always_allow(true),
            )
            .await
            {
                if !approval_allows(decision) {
                    return Some(ToolResult {
                        tool_name: tool_name.to_string(),
                        success: false,
                        output: super::refusal("User denied worktree action"),
                    });
                }

                let mut perms = crate::permissions::PermissionStore::load_or_ask();
                match decision {
                    ApprovalDecision::AllowSession => {
                        perms.allow_session_for_process(permission_command);
                    }
                    ApprovalDecision::AlwaysAllow => {
                        perms.allow_always(permission_command);
                        if let Err(error) = perms.save() {
                            crate::output::print_warn(&format!(
                                "The Always Allow rule was not saved: {error:#}"
                            ));
                        }
                    }
                    _ => {}
                }
                None
            } else {
                let confirmed = crate::output::confirm(prompt, false);

                if !confirmed {
                    return Some(ToolResult {
                        tool_name: tool_name.to_string(),
                        success: false,
                        output: "User denied worktree action".to_string(),
                    });
                }

                let mut perms = crate::permissions::PermissionStore::load_or_ask();
                perms.allow_session_for_process(permission_command);
                None
            }
        }
    }
}

fn refused_repository(tool_name: &str, repo: &std::path::Path) -> Option<ToolResult> {
    crate::trust::repository_refusal(repo).map(|output| ToolResult {
        tool_name: tool_name.to_string(),
        success: false,
        output,
    })
}

pub(super) async fn execute_enter_worktree(
    args: &HashMap<String, String>,
    require_confirmation: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let branch = match args.get("branch").filter(|s| !s.is_empty()) {
        Some(b) => b.clone(),
        None => {
            return Ok(ToolResult {
                tool_name: "enter_worktree".into(),
                success: false,
                output: "Missing required argument: branch".into(),
            });
        }
    };
    let base = args.get("base").cloned();
    let target_dir = args.get("target_dir").map(std::path::PathBuf::from);
    let permission_command =
        worktree_permission_command("enter_worktree", args).expect("validated branch");
    if let Some(denial) = worktree_approval_denial(
        "enter_worktree",
        "Create this git worktree?",
        &permission_command,
        require_confirmation,
        approval_callback,
    )
    .await
    {
        return Ok(denial);
    }

    let repo = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
    if let Some(refused) = refused_repository("enter_worktree", &repo) {
        return Ok(refused);
    }
    let opts = crate::runtime::worktree::WorktreeOptions {
        branch: branch.clone(),
        base,
        target_dir,
    };
    match crate::runtime::worktree::enter_worktree(&repo, opts).await {
        Ok(wt) => {
            let hcfg = crate::hooks::load_hooks_or_default();
            crate::hooks::run_hooks(
                &hcfg,
                crate::hooks::HookEvent::WorktreeCreate,
                &crate::hooks::HookInput {
                    event: "WorktreeCreate".to_string(),
                    session_id: None,
                    model: None,
                    tool_name: Some("enter_worktree".to_string()),
                    tool_args: None,
                    tool_output: None,
                    message: Some(format!("branch={} path={}", wt.branch, wt.path.display())),
                    tool_execution: None,
                },
            )
            .await;
            Ok(ToolResult {
                tool_name: "enter_worktree".into(),
                success: true,
                output:
                    serde_json::json!({"branch": wt.branch, "path": wt.path.display().to_string()})
                        .to_string(),
            })
        }
        Err(e) => Ok(ToolResult {
            tool_name: "enter_worktree".into(),
            success: false,
            output: format!("enter_worktree failed: {e}"),
        }),
    }
}

pub(super) async fn execute_exit_worktree(
    args: &HashMap<String, String>,
    require_confirmation: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let path = match args.get("path").filter(|s| !s.is_empty()) {
        Some(p) => std::path::PathBuf::from(p),
        None => {
            return Ok(ToolResult {
                tool_name: "exit_worktree".into(),
                success: false,
                output: "Missing required argument: path".into(),
            });
        }
    };
    let permission_command =
        worktree_permission_command("exit_worktree", args).expect("validated path");
    if let Some(denial) = worktree_approval_denial(
        "exit_worktree",
        "Remove this git worktree?",
        &permission_command,
        require_confirmation,
        approval_callback,
    )
    .await
    {
        return Ok(denial);
    }

    let repo = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
    if let Some(refused) = refused_repository("exit_worktree", &repo) {
        return Ok(refused);
    }
    match crate::runtime::worktree::exit_worktree(&repo, &path).await {
        Ok(()) => {
            let hcfg = crate::hooks::load_hooks_or_default();
            crate::hooks::run_hooks(
                &hcfg,
                crate::hooks::HookEvent::WorktreeRemove,
                &crate::hooks::HookInput {
                    event: "WorktreeRemove".to_string(),
                    session_id: None,
                    model: None,
                    tool_name: Some("exit_worktree".to_string()),
                    tool_args: None,
                    tool_output: None,
                    message: Some(format!("path={}", path.display())),
                    tool_execution: None,
                },
            )
            .await;
            Ok(ToolResult {
                tool_name: "exit_worktree".into(),
                success: true,
                output: format!("Removed worktree at {}", path.display()),
            })
        }
        Err(e) => Ok(ToolResult {
            tool_name: "exit_worktree".into(),
            success: false,
            output: format!("exit_worktree failed: {e}"),
        }),
    }
}

pub(super) async fn execute_list_worktrees(_args: &HashMap<String, String>) -> Result<ToolResult> {
    let repo = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
    if let Some(refused) = refused_repository("list_worktrees", &repo) {
        return Ok(refused);
    }
    match crate::runtime::worktree::list_worktrees(&repo).await {
        Ok(list) => {
            let entries: Vec<serde_json::Value> = list.iter().map(|w| {
                serde_json::json!({"branch": w.branch, "path": w.path.display().to_string()})
            }).collect();
            Ok(ToolResult {
                tool_name: "list_worktrees".into(),
                success: true,
                output: serde_json::json!({"worktrees": entries}).to_string(),
            })
        }
        Err(e) => Ok(ToolResult {
            tool_name: "list_worktrees".into(),
            success: false,
            output: format!("list_worktrees failed: {e}"),
        }),
    }
}
