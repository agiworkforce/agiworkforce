use std::collections::HashMap;

use agiworkforce_protocol::developer_session::ApprovalAskReason;
use anyhow::Result;

use super::{approval_allows, request_approval, ApprovalCallback, ToolResult};
use crate::agent::PrivacyMode;
use crate::memory::{MemoryManager, MemoryTier};
use crate::tui::approval_broker::{ApprovalRequest, ApprovalRequestKind};

const MAX_MEMORY_CHARS: usize = 1_000;

fn result(success: bool, output: impl Into<String>) -> ToolResult {
    ToolResult {
        tool_name: "memory".into(),
        success,
        output: output.into(),
    }
}

fn tier_for(scope: Option<&String>) -> Result<MemoryTier, String> {
    match scope.map(String::as_str) {
        None | Some("user") => Ok(MemoryTier::Global),
        Some("project") => Ok(MemoryTier::Project),
        Some(other) => Err(format!("scope must be user or project, not {other}")),
    }
}

fn memory_path(manager: &MemoryManager, tier: &MemoryTier) -> Option<std::path::PathBuf> {
    manager
        .list()
        .into_iter()
        .find(|(listed, _, _)| listed == tier)
        .map(|(_, path, _)| path)
}

async fn confirmed(
    title: String,
    detail: String,
    path: std::path::PathBuf,
    require_confirmation: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> bool {
    if !require_confirmation {
        return true;
    }
    let request = ApprovalRequest::new(
        ApprovalRequestKind::FileEdit { path },
        title.clone(),
        vec![detail],
    )
    .because(ApprovalAskReason::PermissionMode);
    if let Some(decision) = request_approval(approval_callback, request).await {
        return approval_allows(decision);
    }
    crate::interactive::can_prompt() && crate::output::confirm(title, false)
}

pub(super) async fn execute_memory(
    args: &HashMap<String, String>,
    privacy_mode: PrivacyMode,
    require_confirmation: bool,
    approval_callback: Option<&ApprovalCallback>,
) -> Result<ToolResult> {
    let cwd = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
    let manager = MemoryManager::new(&cwd, privacy_mode);
    let content = args
        .get("content")
        .map(|content| content.trim())
        .filter(|content| !content.is_empty());
    let tier = match tier_for(args.get("scope")) {
        Ok(tier) => tier,
        Err(reason) => return Ok(result(false, reason)),
    };

    let action = args.get("action").map(String::as_str);
    if matches!(action, Some("remember" | "forget"))
        && tier == MemoryTier::Global
        && crate::trust::withholds_folder_content(&cwd)
    {
        return Ok(result(false, format!(
            "This folder is restricted, so nothing from here changes what every other folder's sessions read. Use scope project to keep it with this folder. {}",
            crate::trust::TRUST_REMEDY
        )));
    }

    match action {
        Some("recall") => {
            let prompt = manager.get_context_prompt();
            Ok(result(
                true,
                if prompt.is_empty() {
                    "Nothing is remembered yet.".to_string()
                } else {
                    prompt
                },
            ))
        }
        Some("remember") => {
            let Some(content) = content else {
                return Ok(result(false, "remember needs content"));
            };
            if content.chars().count() > MAX_MEMORY_CHARS {
                return Ok(result(
                    false,
                    format!("Keep a memory under {MAX_MEMORY_CHARS} characters."),
                ));
            }
            let Some(path) = manager
                .path_for_tier(&tier)
                .map(std::path::Path::to_path_buf)
            else {
                return Ok(result(false, "No memory file for that scope here."));
            };
            if !confirmed(
                format!("Remember this in {tier} memory?"),
                content.to_string(),
                path,
                require_confirmation,
                approval_callback,
            )
            .await
            {
                return Ok(result(
                    false,
                    "The user did not approve saving that memory.",
                ));
            }
            match manager.save(&tier, &format!("- {content}")) {
                Ok(path) => Ok(result(true, format!("Remembered in {}.", path.display()))),
                Err(reason) => Ok(result(false, reason)),
            }
        }
        Some("forget") => {
            let Some(content) = content else {
                return Ok(result(false, "forget needs the remembered text"));
            };
            let Some(path) = memory_path(&manager, &tier).filter(|path| path.is_file()) else {
                return Ok(result(false, "Nothing is remembered in that scope."));
            };
            let existing = std::fs::read_to_string(&path)?;
            let matches = |line: &str| {
                let line = line.trim();
                line == content || line.strip_prefix("- ").map(str::trim) == Some(content)
            };
            let removed = existing.lines().filter(|line| matches(line)).count();
            if removed == 0 {
                return Ok(result(
                    false,
                    format!(
                        "No remembered line in {} matches that text.",
                        path.display()
                    ),
                ));
            }
            if !confirmed(
                format!("Forget this from {tier} memory?"),
                content.to_string(),
                path.clone(),
                require_confirmation,
                approval_callback,
            )
            .await
            {
                return Ok(result(
                    false,
                    "The user did not approve removing that memory.",
                ));
            }
            let kept: Vec<&str> = existing.lines().filter(|line| !matches(line)).collect();
            std::fs::write(&path, format!("{}\n", kept.join("\n")))?;
            Ok(result(
                true,
                format!("Forgot {removed} line(s) in {}.", path.display()),
            ))
        }
        _ => Ok(result(false, "action must be remember, recall or forget")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::memory::global_instructions_file;

    const BOUNDARIES: [PrivacyMode; 3] =
        [PrivacyMode::Local, PrivacyMode::Byok, PrivacyMode::Managed];

    fn call(
        home: &std::path::Path,
        privacy_mode: PrivacyMode,
        action: &str,
        content: Option<&str>,
    ) -> ToolResult {
        let mut args = HashMap::from([("action".to_string(), action.to_string())]);
        if let Some(content) = content {
            args.insert("content".to_string(), content.to_string());
        }
        crate::compaction::with_config_home(home, || {
            tokio::runtime::Builder::new_current_thread()
                .build()
                .expect("runtime")
                .block_on(execute_memory(&args, privacy_mode, false, None))
                .expect("memory tool")
        })
    }

    #[test]
    fn remember_writes_the_file_of_the_sessions_own_boundary() {
        for boundary in BOUNDARIES {
            let home = tempfile::tempdir().unwrap();
            let remembered = call(home.path(), boundary, "remember", Some("use tabs"));
            assert!(remembered.success, "{}", remembered.output);
            for other in BOUNDARIES {
                let file = home.path().join(global_instructions_file(other));
                assert_eq!(
                    file.is_file(),
                    other == boundary,
                    "{} memory landed in the {} file",
                    boundary.label(),
                    other.label()
                );
            }
        }
    }

    #[test]
    fn a_restricted_folder_writes_no_memory_that_reaches_other_folders() {
        let home = tempfile::tempdir().unwrap();
        let saved = call(home.path(), PrivacyMode::Local, "remember", Some("kept"));
        assert!(saved.success, "{}", saved.output);
        crate::trust::with_restricted_open(|| {
            for action in ["remember", "forget"] {
                let refused = call(home.path(), PrivacyMode::Local, action, Some("kept"));
                assert!(!refused.success);
                assert!(refused.output.contains("restricted"), "{}", refused.output);
            }
            let recalled = call(home.path(), PrivacyMode::Local, "recall", None);
            assert!(recalled.output.contains("kept"), "{}", recalled.output);
        });
    }

    #[test]
    fn an_instruction_remembered_in_one_boundary_is_not_recalled_in_another() {
        let home = tempfile::tempdir().unwrap();
        for boundary in BOUNDARIES {
            let remembered = call(
                home.path(),
                boundary,
                "remember",
                Some(&format!("only for {}", boundary.label())),
            );
            assert!(remembered.success, "{}", remembered.output);
        }
        for boundary in BOUNDARIES {
            let recalled = call(home.path(), boundary, "recall", None);
            assert!(recalled.success, "{}", recalled.output);
            assert!(
                recalled
                    .output
                    .contains(&format!("only for {}", boundary.label())),
                "{}",
                recalled.output
            );
            for other in BOUNDARIES.into_iter().filter(|other| *other != boundary) {
                assert!(
                    !recalled
                        .output
                        .contains(&format!("only for {}", other.label())),
                    "{} instruction reached a {} session: {}",
                    other.label(),
                    boundary.label(),
                    recalled.output
                );
            }
        }
    }

    #[test]
    fn instructions_saved_before_the_split_are_not_recalled_outside_local() {
        let home = tempfile::tempdir().unwrap();
        std::fs::write(home.path().join("CLAUDE.md"), "- saved before the split\n").unwrap();
        for boundary in [PrivacyMode::Byok, PrivacyMode::Managed] {
            let recalled = call(home.path(), boundary, "recall", None);
            assert!(
                !recalled.output.contains("saved before the split"),
                "{}",
                recalled.output
            );
        }
        let recalled = call(home.path(), PrivacyMode::Local, "recall", None);
        assert!(
            recalled.output.contains("saved before the split"),
            "{}",
            recalled.output
        );
    }

    #[test]
    fn forget_removes_only_from_the_sessions_own_boundary() {
        let home = tempfile::tempdir().unwrap();
        for boundary in [PrivacyMode::Local, PrivacyMode::Byok] {
            call(home.path(), boundary, "remember", Some("shared wording"));
        }
        let forgotten = call(
            home.path(),
            PrivacyMode::Byok,
            "forget",
            Some("shared wording"),
        );
        assert!(forgotten.success, "{}", forgotten.output);
        let local = std::fs::read_to_string(home.path().join("CLAUDE.md")).unwrap();
        assert!(local.contains("shared wording"), "{local}");
        let refused = call(
            home.path(),
            PrivacyMode::Managed,
            "forget",
            Some("shared wording"),
        );
        assert!(!refused.success, "{}", refused.output);
    }
}
