use crate::agent::AgentSession;
use crate::config::CliConfig;
use crate::output;
use crate::terminal_style as ts;

use super::dialogs;
use super::registry;

/// What `/fast` reports. A plan without Cloud in the CLI is told the mode
/// alone: the model it would use and the credit rate of that model are a cloud
/// route the account cannot run (decision E49).
fn fast_mode_on_message(model: &str, plan_without_cloud: Option<&str>) -> String {
    if plan_without_cloud.is_some() {
        return "Fast mode ON".to_string();
    }
    match crate::onboarding::fast_mode_cost_note(model) {
        Some(note) => format!("Fast mode ON, using {model} · {note}"),
        None => format!("Fast mode ON, using {model}"),
    }
}

fn fast_mode_off_message(model: &str, plan_without_cloud: Option<&str>) -> String {
    if plan_without_cloud.is_some() {
        return "Fast mode OFF".to_string();
    }
    format!("Fast mode OFF, using {model}")
}

#[derive(PartialEq, Eq)]
pub(super) enum SlashResult {
    Handled,
    Exit,
    Login(String),
    Logout,
    Btw(String),
    Advisor(String),
    /// Enter voice mode with the given language code.
    Voice(String),
    A2a(String, String),
    Batch(String, String),
    /// Turn the slash command into a first-class prompt.
    Prompt(String),
    /// Put a reviewed Local→cloud payload into the line editor. The caller
    /// must not send it until the user explicitly accepts that buffer.
    ReviewDraft {
        prompt: String,
        destination: crate::agent::PrivacyMode,
        provider: String,
    },
    /// Resolve and send an MCP prompt command.
    McpPrompt(String),
    /// Run ecosystem scan.
    Ecosystem(String),
    /// Run marketplace search.
    Marketplace(String),
    /// Run sync operation.
    Sync(String),
    /// Re-run onboarding wizard.
    Onboarding,
    AgentInvoke(String),
}

/// The model and provider rows of `/status`. A managed session on a plan
/// without Cloud in the CLI names the plan with Upgrade, never a cloud model or
/// route the account cannot run (decision E49).
fn status_route_rows(
    model: &str,
    provider: &crate::models::Provider,
    plan_without_cloud: Option<&str>,
) -> Vec<String> {
    match plan_without_cloud {
        Some(plan) => vec![format!(
            "  Model:      {} · {}",
            crate::plans::plan_without_cloud_name(plan),
            crate::plans::UPGRADE_HINT
        )],
        None => vec![
            format!(
                "  Model:      {}",
                crate::terminal_text::sanitize_terminal_text(model)
            ),
            format!("  Provider:   {provider:?}"),
        ],
    }
}

/// [`status_route_rows`] for the account on this machine. The plan is read
/// here, so `/status` has no plan argument to leave out.
fn session_route_rows(model: &str, provider: &crate::models::Provider) -> Vec<String> {
    status_route_rows(
        model,
        provider,
        crate::models::provider_dispatch::plan_without_cloud_for_labels(provider).as_deref(),
    )
}

pub(super) async fn handle_slash_command(
    input: &str,
    session: &mut AgentSession,
    config: &mut CliConfig,
) -> SlashResult {
    let parts: Vec<&str> = input.splitn(2, ' ').collect();
    let cmd = parts[0].to_lowercase();
    let arg = parts.get(1).map(|s| s.trim()).unwrap_or_default();

    if matches!(cmd.as_str(), "/keybindings" | "/keys") {
        let bindings = crate::keybindings::Keybindings::from_config(&config.ui.keybindings);
        output::print_block(
            &bindings.render_help(crate::keybindings::resolved_edit_mode(
                config.ui.edit_mode.as_deref(),
            )),
        );
        return SlashResult::Handled;
    }

    if matches!(cmd.as_str(), "/agents" | "/agent") {
        if !crate::agents::is_management_subcommand(arg) {
            return SlashResult::AgentInvoke(arg.to_string());
        }
        output::print_block(&crate::agents::render_agents_command(arg));
        return SlashResult::Handled;
    }

    // `/mcp <subcommand>` mutates the writable MCP registry (add/remove/enable/
    // disable/reconfigure/restart). Bare `/mcp` falls through to the shared
    // live-status renderer below.
    if cmd == "/mcp" && !arg.is_empty() {
        registry::handle_mcp(arg, session).await;
        return SlashResult::Handled;
    }

    if cmd == "/upgrade" {
        eprintln!("{}", crate::claude_parity::open_upgrade_page());
        return SlashResult::Handled;
    }

    if cmd == "/desktop" || cmd == "/app" {
        eprintln!("{}", crate::cloud::open_in_desktop(session));
        return SlashResult::Handled;
    }

    match crate::claude_parity::handle_shared_command(cmd.as_str(), arg, session) {
        crate::claude_parity::ParityCommandResult::SystemMessage(message) => {
            persist_shared_ui_config(cmd.as_str(), arg, session, config);
            eprintln!("{message}");
            return SlashResult::Handled;
        }
        crate::claude_parity::ParityCommandResult::Prompt(prompt) => {
            return SlashResult::Prompt(prompt);
        }
        crate::claude_parity::ParityCommandResult::DraftPrompt {
            prompt,
            destination,
            provider,
        } => {
            return SlashResult::ReviewDraft {
                prompt,
                destination,
                provider,
            };
        }
        crate::claude_parity::ParityCommandResult::Feedback { kind, message } => {
            eprintln!(
                "{}",
                crate::cloud::send_feedback(session.privacy_mode, kind, &message).await
            );
            return SlashResult::Handled;
        }
        crate::claude_parity::ParityCommandResult::NotHandled => {}
    }

    match cmd.as_str() {
        "/exit" | "/quit" | "/q" => {
            return SlashResult::Exit;
        }
        "/model" | "/m" => {
            let plan_without_cloud =
                crate::models::provider_dispatch::plan_without_cloud_for_labels(&session.provider);
            if arg.is_empty() {
                output::print_info(&match plan_without_cloud.as_deref() {
                    Some(plan) => crate::plans::plan_without_cloud_notice(plan),
                    None => format!("Current model: {}", session.model),
                });
                output::print_info(
                    "Tip: run without --no-tui and type /model to open the \
                     interactive model picker (search + provider sections + effort selector).",
                );
            } else {
                match session.switch_model_by_name_or_local(config, arg).await {
                    Ok(()) => {
                        let plan_without_cloud =
                            crate::models::provider_dispatch::plan_without_cloud_for_labels(
                                &session.provider,
                            );
                        output::print_info(&output::model_switched_notice(
                            &session.model,
                            &session.provider,
                            plan_without_cloud.as_deref(),
                        ));
                    }
                    Err(err) => output::print_warn(&err.to_string()),
                }
            }
        }
        "/clear" => {
            session.clear();
            output::print_info("Context cleared. Starting fresh.");
        }
        "/cost" => {
            let stats = crate::conversations::conversation_stats(session);
            eprintln!(
                "  Messages: {} ({} user, {} assistant, {} tool calls)",
                stats.total_messages,
                stats.user_messages,
                stats.assistant_messages,
                stats.tool_calls_count,
            );
            output::print_session_cost(
                session.total_input_tokens,
                session.total_output_tokens,
                session.cost_ledger.turns,
                session.cost_ledger.total_usd,
                crate::design_system::AccessMode::for_provider(&session.provider),
            );
            for line in
                crate::usage_summary::session_model_lines(&session.cost_ledger.model_breakdown())
            {
                eprintln!("  {line}");
            }
        }
        "/save" => {
            registry::handle_save(session);
        }
        "/load" | "/resume" => {
            registry::handle_load(arg, session);
        }
        "/history" => {
            registry::handle_history();
        }
        "/delete" => {
            registry::handle_delete(arg);
        }
        "/export" => {
            registry::handle_export(arg, session);
        }
        "/providers" => {
            registry::handle_providers(config);
        }
        "/setup" => {
            dialogs::handle_setup(config);
        }
        "/permissions" | "/perms" | "/approvals" | "/approve" => {
            registry::handle_permissions(arg, session);
        }
        "/trust" | "/untrust" => {
            let arg = if cmd == "/untrust" && arg.is_empty() {
                "revoke"
            } else {
                arg
            };
            registry::handle_trust(arg);
        }
        "/raw" => {
            output::print_block(&registry::render_raw_last_response(session, arg));
        }
        "/models" if !arg.is_empty() => match crate::provider::model_detail(arg) {
            Some(detail) => output::print_block(&detail),
            None => output::print_warn(&format!("No model named {arg} in the catalog.")),
        },
        "/models" => {
            output::print_block(&crate::provider::format_model_list());
            eprintln!("Live local discovery: run `agi models scan` or `agi models status`.");
        }
        "/skills" if arg.starts_with("import") => {
            let path = arg.trim_start_matches("import").trim();
            if path.is_empty() {
                output::print_warn("Usage: /skills import <path to SKILL.md or its folder>");
            } else {
                match crate::skills::import_skill(std::path::Path::new(
                    &crate::path_security::expand_home(path),
                )) {
                    Ok(target) => {
                        output::print_info(&format!("Imported the skill to {}.", target.display()))
                    }
                    Err(reason) => output::print_warn(&reason),
                }
            }
        }
        "/skills" if arg.starts_with("remove") => {
            let name = arg.trim_start_matches("remove").trim();
            if name.is_empty() {
                output::print_warn("Usage: /skills remove <skill name>");
            } else {
                match std::env::current_dir()
                    .map_err(anyhow::Error::from)
                    .and_then(|root| crate::installs::remove_skill(&root, name))
                {
                    Ok(removed) => {
                        output::print_info(&format!("Removed the skill {}.", removed.display()))
                    }
                    Err(error) => {
                        output::print_warn(&format!("Could not remove '{name}': {error:#}"))
                    }
                }
            }
        }
        "/skills" => {
            let all = crate::skills::discover_skills();
            output::print_block(&crate::skills::format_skill_list(&all));
        }
        "/hooks" => {
            let hcfg = crate::hooks::load_hooks_or_default();
            output::print_block(&crate::hooks::format_hooks_list(&hcfg));
        }
        "/subagents" => {
            let agents = crate::agents::discover_agents();
            output::print_block(&crate::agents::format_subagents(&agents));
        }
        "/personalize" => match crate::cloud::personalization::run(session.privacy_mode, arg).await
        {
            Ok(text) => output::print_block(&text),
            Err(reason) => output::print_warn(&reason),
        },
        "/task" | "/tasks" => {
            registry::tasks_for_display(session.subagent_manager.as_ref(), arg)
                .await
                .print();
        }
        "/team" | "/teams" => {
            output::print_block(
                &crate::teams::team_command(session.team_manager.as_ref(), arg).await,
            );
        }
        "/context" | "/ctx" => {
            output::print_block(&session.context_report(config.default.max_tokens as usize));
        }
        "/status" => {
            eprintln!("{}", ts::accent_header("Status:"));
            eprintln!("  Version:    {}", env!("CARGO_PKG_VERSION"));
            eprintln!(
                "  {}",
                crate::cloud::client::connectivity_line(session.privacy_mode).await
            );
            for row in session_route_rows(&session.model, &session.provider) {
                eprintln!("{row}");
            }
            eprintln!(
                "  Plan mode:  {}",
                if session.plan_mode { "ON" } else { "OFF" }
            );
            eprintln!(
                "  Fast mode:  {}",
                if session.fast_mode { "ON" } else { "OFF" }
            );
            eprintln!("  Turns:      {}", session.turn_count);
            eprintln!(
                "  Tokens:     {} in / {} out",
                session.total_input_tokens, session.total_output_tokens
            );
            eprintln!("  Checkpoints: {}", session.checkpoint_count());
            eprintln!("  Skip perms: {}", session.skip_permissions);
            eprintln!(
                "  Trust:      {}",
                crate::trust::current_status().state.label()
            );
            for line in session.session_status_lines() {
                eprintln!("  {}", crate::terminal_text::sanitize_terminal_text(&line));
            }
        }
        "/usage" => {
            output::print_block(
                &crate::usage_summary::render_usage_report(
                    session.privacy_mode,
                    &crate::usage_summary::SessionEstimate {
                        turns: session.cost_ledger.turns,
                        input_tokens: session.total_input_tokens,
                        output_tokens: session.total_output_tokens,
                        cache_read_tokens: session.total_cache_read_tokens,
                        cache_write_tokens: session.total_cache_creation_tokens,
                        estimated_cost_usd: session.cost_ledger.total_usd,
                        by_model: session.cost_ledger.model_breakdown(),
                        model: session.model.clone(),
                    },
                )
                .await,
            );
        }
        "/sessions" => {
            registry::handle_sessions(arg);
        }
        "/rename" => {
            registry::handle_rename(arg, session);
        }
        "/import" | "/migrate" => {
            registry::handle_migrate();
        }
        "/compact" => {
            registry::handle_compact(arg, session, config).await;
        }
        "/btw" => {
            if arg.is_empty() {
                output::print_warn("Usage: /btw <question>");
            } else {
                return SlashResult::Btw(arg.to_string());
            }
        }
        "/search" => {
            if arg.is_empty() {
                output::print_warn("Usage: /search <question>");
            } else {
                session.search_next_turn = true;
                return SlashResult::Prompt(arg.to_string());
            }
        }
        "/advisor" => {
            if arg.is_empty() {
                output::print_warn(
                    "Usage: /advisor <question>, consult a catalog-selected advisor model",
                );
            } else {
                return SlashResult::Advisor(arg.to_string());
            }
        }
        "/plan" if arg.is_empty() || arg == "on" => {
            if session.permission_mode != crate::cli_options::PermissionMode::Plan {
                session.plan_return_mode = Some(session.permission_mode);
            }
            session.permission_mode = crate::cli_options::PermissionMode::Plan;
            session.plan_mode = true;
            session.plan_approved = false;
            session.publish_team_governance();
            output::print_info(
                "Plan mode ON. Ask the model to plan; then `/plan accept` or `/plan reject <feedback>`.",
            );
        }
        "/plan" if arg == "off" => {
            session.permission_mode = session.plan_exit_mode();
            session.publish_team_governance();
            if session.permission_mode == crate::cli_options::PermissionMode::Plan {
                if !session.plan_mode {
                    session.plan_approved = false;
                }
                session.plan_mode = true;
                output::print_warn(&session.pinned_mode_notice());
            } else {
                session.plan_mode = false;
                session.reset_plan_state();
                output::print_info(&format!(
                    "Plan mode OFF. Back to {} mode.",
                    session.permission_mode.name()
                ));
            }
        }
        "/plan" if arg == "accept" || arg == "approve" => {
            if !matches!(
                session.permission_mode,
                crate::cli_options::PermissionMode::Plan
            ) {
                output::print_warn("/plan accept: not in plan mode. Use `/plan` to enter first.");
            } else if session.current_plan.is_none() {
                output::print_warn(
                    "/plan accept: no plan to approve yet. Ask the model to call `update_plan` first.",
                );
            } else {
                session.plan_approved = true;
                output::print_info("Plan approved. Mutating tools enabled for this session.");
            }
        }
        "/plan" if arg.starts_with("reject") => {
            let feedback = arg.strip_prefix("reject").unwrap_or("").trim().to_string();
            if feedback.is_empty() {
                output::print_warn("/plan reject: needs a reason. Usage: /plan reject <feedback>");
            } else {
                session.plan_rejection_feedback = Some(feedback);
                session.current_plan = None;
                session.current_plan_path = None;
                session.plan_approved = false;
                output::print_info(
                    "Plan rejected. Feedback queued for the model on the next turn.",
                );
            }
        }
        "/plan" if arg == "show" || arg == "view" => {
            match (&session.current_plan, &session.current_plan_path) {
                (Some(plan), path) => {
                    let (remaining, total) = plan.outstanding();
                    let heading = match path {
                        Some(path) => format!("# Plan ({})", path.display()),
                        None => "# Plan".to_string(),
                    };
                    output::print_block(&format!(
                        "\n{heading}\n\n{}\n{remaining} of {total} steps outstanding",
                        plan.render_markdown()
                    ));
                }
                _ => output::print_info("No plan yet. Ask the model to call `update_plan`."),
            }
        }
        "/plan" if arg == "todos" => {
            output::print_block(&format!(
                "\n{}",
                crate::plan_mode::TodoList::load(&session.runtime_session_id).render()
            ));
        }
        "/plan" => {
            output::print_warn(&format!(
                "Unknown /plan subcommand: {arg}. Use one of: on | off | accept | reject <feedback> | show | todos"
            ));
        }
        "/fast" => {
            let fast_model = config.default.fast_model.as_deref();
            match arg {
                "on" => {
                    if !session.fast_mode {
                        if let Err(err) = session.toggle_fast_mode(fast_model) {
                            output::print_warn(&err.to_string());
                            return SlashResult::Handled;
                        }
                    }
                    output::print_info(&fast_mode_on_message(
                        &session.model,
                        crate::models::provider_dispatch::plan_without_cloud_for_labels(
                            &session.provider,
                        )
                        .as_deref(),
                    ));
                }
                "off" => {
                    if session.fast_mode {
                        if let Err(err) = session.toggle_fast_mode(None) {
                            output::print_warn(&err.to_string());
                            return SlashResult::Handled;
                        }
                    }
                    output::print_info(&fast_mode_off_message(
                        &session.model,
                        crate::models::provider_dispatch::plan_without_cloud_for_labels(
                            &session.provider,
                        )
                        .as_deref(),
                    ));
                }
                _ => {
                    if let Err(err) = session.toggle_fast_mode(fast_model) {
                        output::print_warn(&err.to_string());
                        return SlashResult::Handled;
                    }
                    let plan_without_cloud =
                        crate::models::provider_dispatch::plan_without_cloud_for_labels(
                            &session.provider,
                        );
                    if session.fast_mode {
                        output::print_info(&fast_mode_on_message(
                            &session.model,
                            plan_without_cloud.as_deref(),
                        ));
                    } else {
                        output::print_info(&fast_mode_off_message(
                            &session.model,
                            plan_without_cloud.as_deref(),
                        ));
                    }
                }
            }
        }
        "/rewind" => {
            registry::handle_rewind(arg, session);
        }
        "/branch" | "/fork" => {
            registry::handle_branch(arg, session);
        }
        "/diff" => {
            registry::handle_diff(arg);
        }
        "/worktree" | "/wt" => {
            output::print_block(&registry::handle_worktree(arg).await);
        }
        "/workflow" | "/workflows" => {
            if arg.is_empty() {
                output::print_warn(crate::subagent::WORKFLOW_USAGE);
            } else if let Some(reason) = crate::subagent::workflow_blocker(session) {
                output::print_warn(reason);
            } else {
                return SlashResult::Prompt(crate::subagent::workflow_prompt(arg));
            }
        }
        "/batch" => {
            let batch_parts: Vec<&str> = arg.splitn(2, ' ').collect();
            let glob_pat = batch_parts.first().copied().unwrap_or_default();
            let prompt = batch_parts.get(1).copied().unwrap_or_default();
            if glob_pat.is_empty() || prompt.is_empty() {
                output::print_warn(
                    "Usage: /batch <glob_pattern> <prompt>\n  Example: /batch src/**/*.rs add error handling",
                );
            } else {
                return SlashResult::Batch(glob_pat.to_string(), prompt.to_string());
            }
        }
        "/memory" | "/mem" => {
            registry::handle_memory(arg, session.privacy_mode);
        }
        "/init" => {
            registry::handle_init_project();
        }
        "/config" => {
            registry::handle_config(arg, config);
        }
        "/voice" | "/v" => {
            let lang = if arg.is_empty() {
                crate::voice_languages::default_language()
            } else {
                arg
            };
            if !crate::voice_languages::is_valid_language(lang) {
                let langs = crate::voice_languages::supported_languages();
                let codes: Vec<&str> = langs.iter().map(|(c, _)| *c).collect();
                output::print_warn(&format!(
                    "Unsupported language '{}'. Supported: {}",
                    lang,
                    codes.join(", ")
                ));
            } else {
                return SlashResult::Voice(lang.to_string());
            }
        }
        "/artifacts" => {
            output::print_block(&crate::cloud::artifacts::slash(session.privacy_mode, arg).await);
        }
        "/image" | "/imagine" => match arg {
            "" => output::print_info(
                "/image <prompt> draws an image on your AGI account and saves it to \
                 the working directory. Put --aspect 16:9, --quality hd, --transparent, --model \
                 or -n before the prompt to change settings, and add --save-defaults to keep \
                 them. /image again reuses your last prompt and settings, /image retry tries a \
                 failed or stopped image again, /image last shows what the last one used.",
            ),
            argument => match std::env::current_dir() {
                Err(error) => {
                    output::print_warn(&format!("Could not resolve the working directory: {error}"))
                }
                Ok(cwd) => output::print_info(
                    &crate::cloud::image::run_slash(
                        session.privacy_mode,
                        argument,
                        &cwd,
                        std::future::pending(),
                    )
                    .await
                    .text,
                ),
            },
        },
        "/theme" => {
            if arg.is_empty() {
                output::print_info(&format!(
                    "Available themes: {}\n  \
                     Use /theme <name> to set directly.\n  \
                     In TUI mode, /theme (no arg) opens the interactive picker with live preview.",
                    crate::tui::widgets::theme_picker::ThemeChoice::available()
                ));
            } else {
                use crate::tui::widgets::theme_picker::ThemeChoice;
                match ThemeChoice::from_arg(arg) {
                    Some(choice) => {
                        // Apply it. This used to print a confirmation and change
                        // nothing, so the message was simply untrue.
                        crate::tui::terminal_palette::set_active_theme(choice.applied() as u8);
                        output::print_info(&format!("Theme set to {}", choice.label()))
                    }
                    None => output::print_warn(&format!(
                        "Unknown theme: '{arg}'. Available: {}",
                        ThemeChoice::available()
                    )),
                }
            }
        }
        "/login" => {
            return SlashResult::Login(arg.to_string());
        }
        "/logout" => {
            return SlashResult::Logout;
        }
        "/a2a" => {
            let a2a_parts: Vec<&str> = arg.splitn(2, ' ').collect();
            let subcmd = a2a_parts.first().copied().unwrap_or_default();
            let subarg = a2a_parts.get(1).copied().unwrap_or_default();
            if subcmd.is_empty() {
                output::print_warn("Usage: /a2a <discover|delegate|serve|auth|register|card> [args]");
            } else {
                return SlashResult::A2a(subcmd.to_string(), subarg.to_string());
            }
        }
        "/ecosystem" | "/eco" => {
            let subcmd = if arg.is_empty() { "scan" } else { arg };
            return SlashResult::Ecosystem(subcmd.to_string());
        }
        "/plugin" | "/plugins" if crate::installs::is_plugin_action(arg) => {
            match crate::installs::plugin_command(arg) {
                Some(message) => output::print_info(&message),
                None => output::print_warn("Usage: /plugins enable|disable|update|remove <name>, or /plugins configure <name> [KEY=VALUE ...]"),
            }
        }
        "/marketplace" | "/market" | "/plugin" | "/plugins" => {
            let subcmd = if arg.is_empty() { "list" } else { arg };
            return SlashResult::Marketplace(subcmd.to_string());
        }
        "/sync" => {
            let subcmd = if arg.is_empty() { "status" } else { arg };
            return SlashResult::Sync(subcmd.to_string());
        }
        "/onboarding" => {
            return SlashResult::Onboarding;
        }
        "/auth" => match crate::auth::auth_status() {
            Ok(statuses) => {
                if statuses.is_empty() {
                    eprintln!("No authentication configured. Use /login to authenticate.");
                } else {
                    eprintln!("{}", ts::accent_header("Auth Status:"));
                    for s in &statuses {
                        eprintln!(
                            "  {:<18} {:<10} {}{} [{}]",
                            s.provider,
                            s.auth_type,
                            s.status,
                            s.expires_in
                                .as_ref()
                                .map(|e| format!(" (expires: {})", e))
                                .unwrap_or_default(),
                            s.last_used.as_deref().unwrap_or("never used"),
                        );
                    }
                }
            }
            Err(e) => {
                output::print_error(&format!("Failed to read auth status: {}", e));
            }
        },
        "/help" | "/h" | "/?" => {
            print_help();
        }
        _ => {
            match crate::command_registry::expand_dynamic_slash_invocation(
                input,
                cmd.trim_start_matches('/'),
                arg,
            ) {
                Some(Ok(prompt)) => return SlashResult::Prompt(prompt),
                Some(Err(reason)) => {
                    output::print_warn(&reason);
                    return SlashResult::Handled;
                }
                None => {}
            }
            if input.trim_start().starts_with("/mcp:") {
                return SlashResult::McpPrompt(input.to_string());
            }
            output::print_warn(&format!(
                "Unknown command: {}. Type /help for available commands.",
                cmd
            ));
        }
    }

    SlashResult::Handled
}

#[cfg(test)]
fn repl_runtime_command_names() -> std::collections::BTreeSet<&'static str> {
    let mut names = std::collections::BTreeSet::new();
    names.extend(
        crate::claude_parity::shared_runtime_command_names()
            .iter()
            .copied(),
    );
    names.extend([
        "agents",
        "agent",
        "upgrade",
        "desktop",
        "app",
        "exit",
        "quit",
        "q",
        "model",
        "m",
        "clear",
        "cost",
        "save",
        "load",
        "resume",
        "history",
        "delete",
        "export",
        "providers",
        "setup",
        "permissions",
        "perms",
        "approvals",
        "approve",
        "trust",
        "untrust",
        "raw",
        "worktree",
        "wt",
        "subagents",
        "task",
        "tasks",
        "team",
        "teams",
        "models",
        "skills",
        "hooks",
        "context",
        "ctx",
        "status",
        "usage",
        "sessions",
        "rename",
        "import",
        "migrate",
        "compact",
        "btw",
        "search",
        "advisor",
        "plan",
        "fast",
        "rewind",
        "branch",
        "fork",
        "diff",
        "batch",
        "workflow",
        "workflows",
        "memory",
        "mem",
        "init",
        "config",
        "voice",
        "v",
        "image",
        "imagine",
        "theme",
        "login",
        "logout",
        "a2a",
        "ecosystem",
        "eco",
        "marketplace",
        "market",
        "plugin",
        "plugins",
        "sync",
        "onboarding",
        "auth",
        "personalize",
        "help",
        "h",
        "?",
    ]);
    names
}

fn persist_shared_ui_config(cmd: &str, arg: &str, session: &AgentSession, config: &mut CliConfig) {
    match cmd {
        "/output-style" if crate::claude_parity::output_style_arg_persists(arg) => {
            if let Err(err) = config.persist_output_style_project(&session.output_style) {
                output::print_warn(&format!("Failed to persist output style: {err}"));
            }
        }
        "/theme" if !arg.trim().is_empty() => {
            if let Some(choice) = crate::tui::widgets::theme_picker::ThemeChoice::from_arg(arg) {
                if let Err(err) = config.persist_theme_user(choice.slug()) {
                    output::print_warn(&format!("Failed to persist theme: {err}"));
                }
            }
        }
        "/effort" | "/e" => {
            if let Some(effort) = session.effort.filter(|effort| {
                crate::design_system::Effort::from_config_value(arg) == Some(*effort)
            }) {
                if let Err(err) =
                    config.persist_effort_project(&effort.label().to_ascii_lowercase())
                {
                    output::print_warn(&format!("Failed to persist effort: {err}"));
                }
            }
        }
        "/privacy-mode" | "/trust-boundary"
            if crate::agent::PrivacyMode::from_arg(arg)
                .is_some_and(|mode| mode == session.privacy_mode) =>
        {
            if let Err(err) = config.persist_privacy_mode_project(session.privacy_mode.label()) {
                output::print_warn(&format!("Failed to persist privacy mode: {err}"));
            }
        }
        _ => {}
    }
}

pub(super) fn print_help() {
    let skills = crate::skills::discover_skills();
    let registry = crate::command_registry::registry_from_builtins_and_skills(&skills);
    output::print_block(&crate::command_registry::format_command_help(
        &registry,
        &[],
        crate::command_registry::ShortcutHelp::Repl,
    ));
}

#[cfg(test)]
mod tests {
    use super::{
        fast_mode_off_message, fast_mode_on_message, handle_slash_command, session_route_rows,
        status_route_rows, SlashResult,
    };

    /// CLI-FREE-STATUS-NAMES-CLOUD-MODEL-01: the line REPL `/status` prints for
    /// a Free account names its plan, never the cloud model or provider.
    #[test]
    fn repl_status_names_the_plan_not_a_cloud_model_for_a_plan_without_cloud() {
        let cloud = crate::models::Provider::ManagedCloud;
        let rows = status_route_rows("fixture-cloud-model", &cloud, Some("Free"));
        let shown = rows.join("\n");
        assert_eq!(rows.len(), 1, "{shown}");
        assert!(shown.contains("Free"), "{shown}");
        assert!(shown.contains(crate::plans::UPGRADE_HINT), "{shown}");
        assert!(!shown.contains("fixture-cloud-model"), "{shown}");
        assert!(!shown.contains("ManagedCloud"), "{shown}");

        let named = status_route_rows("fixture-cloud-model", &cloud, None).join("\n");
        assert!(named.contains("fixture-cloud-model"), "{named}");
        assert!(named.contains("ManagedCloud"), "{named}");
    }

    /// CLI-FREE-STATUS-NAMES-CLOUD-MODEL-01: the rows REPL `/status` prints are
    /// read from the account, so a Free account is told its plan and a session
    /// on a route of its own keeps its model and provider.
    #[test]
    fn repl_status_reads_the_plan_from_the_account() {
        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "repl::slash_commands::tests::repl_status_reads_the_plan_from_the_account",
        ) {
            return;
        }
        crate::tier_cache::test_fixture::sign_in_with_plan(&crate::tier_cache::UserTier::Free);
        let shown = session_route_rows(
            "fixture-cloud-model",
            &crate::models::Provider::ManagedCloud,
        )
        .join("\n");
        assert!(shown.contains("Free plan"), "{shown}");
        assert!(shown.contains(crate::plans::UPGRADE_HINT), "{shown}");
        assert!(!shown.contains("fixture-cloud-model"), "{shown}");
        assert!(!shown.contains("ManagedCloud"), "{shown}");

        let own_key =
            session_route_rows("fixture-own-model", &crate::models::Provider::Anthropic).join("\n");
        assert!(own_key.contains("fixture-own-model"), "{own_key}");
        assert!(own_key.contains("Anthropic"), "{own_key}");
    }

    #[test]
    fn registered_builtin_commands_have_repl_runtime_coverage() {
        let runtime = super::repl_runtime_command_names();

        for command in crate::command_registry::builtin_slash_registry_commands() {
            assert!(
                runtime.contains(command.name.as_str()),
                "/{} is registered but has no REPL runtime coverage",
                command.name
            );
            for alias in command.aliases {
                assert!(
                    runtime.contains(alias.as_str()),
                    "/{} alias for /{} has no REPL runtime coverage",
                    alias,
                    command.name
                );
            }
        }
    }

    #[tokio::test]
    async fn agent_management_verbs_are_handled_instead_of_activating_an_agent() {
        let ctx = crate::context::gather_system_context();
        let mut session =
            crate::agent::AgentSession::new(crate::model_catalog::default_model(), &ctx, None);
        let mut config = crate::config::CliConfig::default();

        for verb in ["rename", "set", "delete", "remove", "rm"] {
            let result =
                handle_slash_command(&format!("/agents {verb}"), &mut session, &mut config).await;
            assert!(matches!(result, SlashResult::Handled), "{verb}");
        }

        let activation = handle_slash_command("/agents reviewer", &mut session, &mut config).await;
        assert!(matches!(activation, SlashResult::AgentInvoke(name) if name == "reviewer"));
    }

    #[tokio::test]
    async fn approve_and_raw_aliases_dispatch_and_are_handled() {
        let ctx = crate::context::gather_system_context();
        let mut session =
            crate::agent::AgentSession::new(crate::model_catalog::default_model(), &ctx, None);
        session.messages.push(crate::models::Message::text(
            "assistant",
            "raw dispatch payload",
        ));
        let mut config = crate::config::CliConfig::default();

        let approve = handle_slash_command("/approve help", &mut session, &mut config).await;
        assert!(matches!(approve, SlashResult::Handled));

        // `/raw` dispatches to the raw-output renderer and is Handled.
        let raw = handle_slash_command("/raw", &mut session, &mut config).await;
        assert!(matches!(raw, SlashResult::Handled));
    }

    #[tokio::test]
    async fn byok_handoff_returns_an_exact_review_buffer_with_provider_label() {
        let mut session = crate::agent::AgentSession::new(
            "fixture-local-model:latest",
            &crate::context::SystemContext {
                cwd: "/tmp".to_string(),
                git_branch: None,
                git_status_summary: None,
                git_remote_url: None,
                project_type: None,
                project_language: None,
                ci_providers: Vec::new(),
                monorepo_type: None,
                package_manager: None,
                containerization: Vec::new(),
                editor_configs: Vec::new(),
                os: "test".to_string(),
                shell: "test".to_string(),
            },
            None,
        );
        session.model = crate::model_catalog::models_for("openai")[0].id.clone();
        session.provider = crate::models::provider_from_name("openai").expect("OpenAI");
        session.set_session_persistence(true);
        session.set_privacy_mode(crate::agent::PrivacyMode::Local);
        session.managed_session = Some(crate::runtime::session::ManagedSession::new(
            "repl-source",
            chrono::Utc::now(),
        ));
        session.managed_session_path = Some("repl-source.jsonl".into());
        let mut config = crate::config::CliConfig::default();

        match handle_slash_command("/continue-with-byok full", &mut session, &mut config).await {
            SlashResult::ReviewDraft {
                prompt,
                destination,
                provider,
            } => {
                assert_eq!(destination, crate::agent::PrivacyMode::Byok);
                assert_eq!(provider, "openai");
                assert!(prompt.contains("Destination provider: openai"));
            }
            _ => panic!("expected an editable review buffer"),
        }
    }

    #[tokio::test]
    async fn workflow_turns_a_goal_into_a_staged_subagent_prompt() {
        let mut session = crate::agent::AgentSession::new(
            crate::model_catalog::default_model(),
            &crate::context::gather_system_context(),
            None,
        );
        let mut config = crate::config::CliConfig::default();

        let refused =
            handle_slash_command("/workflow tidy the docs", &mut session, &mut config).await;
        assert!(matches!(refused, SlashResult::Handled));

        session.set_session_persistence(true);
        session.managed_session = Some(crate::runtime::session::ManagedSession::new(
            "repl-workflow",
            chrono::Utc::now(),
        ));
        session.managed_session_path = Some("repl-workflow.jsonl".into());
        match handle_slash_command("/workflow tidy the docs", &mut session, &mut config).await {
            SlashResult::Prompt(prompt) => {
                assert_eq!(prompt, crate::subagent::workflow_prompt("tidy the docs"))
            }
            _ => panic!("expected a workflow prompt"),
        }
    }

    #[tokio::test]
    async fn leaving_plan_mode_restores_the_mode_it_was_entered_from() {
        use crate::cli_options::PermissionMode;
        let mut session = crate::agent::AgentSession::new(
            crate::model_catalog::default_model(),
            &crate::context::gather_system_context(),
            None,
        );
        session.permission_mode = PermissionMode::AcceptEdits;
        session.enable_team_mode();
        let team = session.team_manager.clone().expect("team mode");
        let mut config = crate::config::CliConfig::default();

        handle_slash_command("/plan", &mut session, &mut config).await;
        assert_eq!(session.permission_mode, PermissionMode::Plan);
        assert_eq!(
            team.lead_governance().map(|lead| lead.mode),
            Some(PermissionMode::Plan),
            "running teammates are held to plan mode at once"
        );
        handle_slash_command("/plan on", &mut session, &mut config).await;
        handle_slash_command("/plan off", &mut session, &mut config).await;
        assert_eq!(session.permission_mode, PermissionMode::AcceptEdits);
        assert!(!session.plan_mode);
        assert_eq!(session.plan_return_mode, None);

        session.permission_mode = PermissionMode::Default;
        handle_slash_command("/plan off", &mut session, &mut config).await;
        assert_eq!(session.permission_mode, PermissionMode::Default);
    }

    #[tokio::test]
    async fn leaving_plan_mode_under_a_plan_pin_stays_in_plan() {
        use crate::cli_options::PermissionMode;
        let mut session = crate::agent::AgentSession::new(
            crate::model_catalog::default_model(),
            &crate::context::gather_system_context(),
            None,
        );
        session.pinned_permission_mode = Some(PermissionMode::Plan);
        session.permission_mode = PermissionMode::Default;
        let mut config = crate::config::CliConfig::default();

        handle_slash_command("/plan", &mut session, &mut config).await;
        handle_slash_command("/plan off", &mut session, &mut config).await;
        assert_eq!(session.permission_mode, PermissionMode::Plan);
        assert!(session.plan_mode);
        assert_eq!(session.plan_return_mode, None);
    }

    #[test]
    fn fast_mode_on_names_the_model_and_its_credit_rate() {
        let priced = crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.input_price_per_1m > 0.0)
            .expect("the catalog prices at least one model");
        let message = fast_mode_on_message(&priced.id, None);
        assert!(message.starts_with(&format!("Fast mode ON, using {} · ", priced.id)));
        assert!(message.contains("credits per 1M tokens"), "{message}");
        assert_eq!(
            fast_mode_on_message("no-such-model-in-the-catalog", None),
            "Fast mode ON, using no-such-model-in-the-catalog"
        );
    }

    #[test]
    fn fast_mode_names_no_cloud_model_or_rate_for_a_plan_without_cloud() {
        let priced = crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.input_price_per_1m > 0.0)
            .expect("the catalog prices at least one model");
        assert_eq!(
            fast_mode_on_message(&priced.id, Some("Free")),
            "Fast mode ON"
        );
        assert_eq!(
            fast_mode_off_message(&priced.id, Some("Free")),
            "Fast mode OFF"
        );
        assert_eq!(
            fast_mode_off_message("fixture-model", None),
            "Fast mode OFF, using fixture-model"
        );
    }
}
