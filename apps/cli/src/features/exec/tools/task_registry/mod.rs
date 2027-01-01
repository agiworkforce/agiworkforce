use std::collections::HashMap;
use std::io::IsTerminal;

use anyhow::Result;

use super::common::print_tool_status;
use super::user_questions::{self, UserInputReply};
use super::ToolResult;
use crate::tui::approval_broker::{ApprovalDecision, ApprovalRequest, ApprovalRequestKind};
use agiworkforce_protocol::developer_session::{ApprovalAskReason, UserInputQuestion};
use agiworkforce_protocol::request_user_input::RequestUserInputAnswer;

// ---------------------------------------------------------------------------
// Privacy guard for the advisor tool (M24)
//
// The advisor tool always calls a CLOUD model. When the active session is in
// Local privacy mode no context must leave the device, so the advisor must be
// blocked before it reaches `consult()`.
//
// The requesting session's trust mode is carried in `ToolExecOptions`. Never
// recover it from process-global state: the app-server hosts independent
// workspace sessions concurrently.
// ---------------------------------------------------------------------------

pub(super) async fn execute_cron_create(
    args: &HashMap<String, String>,
    privacy_mode: crate::agent::PrivacyMode,
    require_confirm: bool,
    approval_callback: Option<&super::ApprovalCallback>,
) -> Result<ToolResult> {
    let client = match hosted_schedules(privacy_mode, "cron_create") {
        Ok(client) => client,
        Err(result) => return Ok(result),
    };
    let name = match required_arg(args, "name", "cron_create") {
        Ok(value) => value,
        Err(result) => return Ok(result),
    };
    let schedule = match required_arg(args, "schedule", "cron_create") {
        Ok(value) => value,
        Err(result) => return Ok(result),
    };
    let prompt = match required_arg(args, "prompt", "cron_create") {
        Ok(value) => value,
        Err(result) => return Ok(result),
    };
    let enabled = args.get("enabled").map(|v| v != "false").unwrap_or(true);
    let timezone = args
        .get("timezone")
        .map(String::to_string)
        .filter(|zone| !zone.trim().is_empty())
        .unwrap_or_else(crate::schedules::local_timezone);

    let request = crate::schedules::cron_create_request(
        &name, &schedule, &prompt, enabled, &timezone, None, None,
    );
    if require_confirm
        && !schedule_change_approved(create_approval(&request, args), approval_callback).await
    {
        return Ok(not_approved("cron_create"));
    }
    match client.create(&request).await {
        Ok(created) => {
            print_tool_status("cron_create", &format!("id={}", created.id));
            Ok(ToolResult {
                tool_name: "cron_create".into(),
                success: true,
                output: serde_json::to_string_pretty(&created).unwrap_or(created.id),
            })
        }
        Err(error) => Ok(schedule_failure("cron_create", error)),
    }
}

pub(super) async fn execute_cron_delete(
    args: &HashMap<String, String>,
    privacy_mode: crate::agent::PrivacyMode,
    require_confirm: bool,
    approval_callback: Option<&super::ApprovalCallback>,
) -> Result<ToolResult> {
    let client = match hosted_schedules(privacy_mode, "cron_delete") {
        Ok(client) => client,
        Err(result) => return Ok(result),
    };
    let id_or_name = match required_arg(args, "id", "cron_delete") {
        Ok(value) => value,
        Err(result) => return Ok(result),
    };
    let resolved = match client.resolve_id(&id_or_name).await {
        Ok(resolved) => resolved,
        Err(error) => return Ok(schedule_failure("cron_delete", error)),
    };
    if require_confirm {
        let schedule = match client
            .list(crate::schedules::DEFAULT_SCHEDULE_LIMIT, 0)
            .await
        {
            Ok(schedules) => schedules
                .into_iter()
                .find(|schedule| schedule.id == resolved),
            Err(error) => return Ok(schedule_failure("cron_delete", error)),
        };
        let Some(schedule) = schedule else {
            return Ok(ToolResult {
                tool_name: "cron_delete".into(),
                success: false,
                output: format!("Schedule '{resolved}' is no longer in this account."),
            });
        };
        if !schedule_change_approved(delete_approval(&schedule, args), approval_callback).await {
            return Ok(not_approved("cron_delete"));
        }
    }
    match client.delete(&resolved).await {
        Ok(()) => {
            print_tool_status("cron_delete", &format!("id={resolved}"));
            Ok(ToolResult {
                tool_name: "cron_delete".into(),
                success: true,
                output: format!("Deleted schedule '{resolved}'."),
            })
        }
        Err(error) => Ok(schedule_failure("cron_delete", error)),
    }
}

pub(super) async fn execute_cron_list(
    args: &HashMap<String, String>,
    privacy_mode: crate::agent::PrivacyMode,
) -> Result<ToolResult> {
    let _ = args;
    let client = match hosted_schedules(privacy_mode, "cron_list") {
        Ok(client) => client,
        Err(result) => return Ok(result),
    };
    match client
        .list(crate::schedules::DEFAULT_SCHEDULE_LIMIT, 0)
        .await
    {
        Ok(schedules) if schedules.is_empty() => Ok(ToolResult {
            tool_name: "cron_list".into(),
            success: true,
            output: "No schedules on this account.".into(),
        }),
        Ok(schedules) => Ok(ToolResult {
            tool_name: "cron_list".into(),
            success: true,
            output: serde_json::to_string_pretty(&schedules)
                .unwrap_or_else(|_| format!("{} schedule(s)", schedules.len())),
        }),
        Err(error) => Ok(schedule_failure("cron_list", error)),
    }
}

/// A scheduled task runs in AGI Cloud on the account's own ledger, so the
/// prompt and its results leave the device. A Local or BYOK session must not
/// reach it, and a signed-out session must not be told a schedule was created.
fn hosted_schedules(
    privacy_mode: crate::agent::PrivacyMode,
    tool_name: &str,
) -> Result<crate::schedules::SchedulesClient, ToolResult> {
    crate::schedules::SchedulesClient::connect(privacy_mode)
        .map_err(|error| schedule_failure(tool_name, error))
}

fn schedule_failure(tool_name: &str, error: crate::schedules::ScheduleError) -> ToolResult {
    ToolResult {
        tool_name: tool_name.into(),
        success: false,
        output: error.to_string(),
    }
}

fn not_approved(tool_name: &str) -> ToolResult {
    ToolResult {
        tool_name: tool_name.into(),
        success: false,
        output: format!("`{tool_name}` was not approved and did not run."),
    }
}

fn create_approval(
    request: &crate::schedules::ScheduleCreateRequest,
    args: &HashMap<String, String>,
) -> ApprovalRequest {
    schedule_approval(
        "cron_create",
        &request.name,
        format!(
            "Create the scheduled task \"{}\" on your account? Its prompt runs in the cloud on this schedule, after this session ends, until the task is deleted.",
            request.name
        ),
        vec![
            format!(
                "schedule: {} ({})",
                request.cron_expression, request.timezone
            ),
            format!(
                "starts: {}",
                if request.is_active { "active" } else { "paused" }
            ),
            format!("prompt: {}", request.prompt),
        ],
        args,
    )
}

fn delete_approval(
    schedule: &crate::schedules::Schedule,
    args: &HashMap<String, String>,
) -> ApprovalRequest {
    let cadence = crate::schedules::schedule_cadence(schedule);
    schedule_approval(
        "cron_delete",
        &schedule.name,
        format!(
            "Delete the scheduled task \"{}\" from your account? The schedule and its run history are removed and cannot be recovered.",
            schedule.name
        ),
        vec![
            format!("id: {}", schedule.id),
            format!("schedule: {cadence} ({})", schedule.timezone),
            format!("prompt: {}", schedule.prompt.as_deref().unwrap_or_default()),
        ],
        args,
    )
}

fn schedule_approval(
    tool_name: &str,
    name: &str,
    summary: String,
    detail: Vec<String>,
    args: &HashMap<String, String>,
) -> ApprovalRequest {
    ApprovalRequest::new(
        ApprovalRequestKind::Network {
            tool_name: tool_name.to_string(),
            destination: format!("scheduled task \"{name}\" on your account"),
        },
        summary,
        detail,
    )
    .with_tool_subject(tool_name, serde_json::to_value(args).unwrap_or_default())
    .because(ApprovalAskReason::PermissionMode)
    .requiring_explicit_decision()
}

async fn schedule_change_approved(
    request: ApprovalRequest,
    approval_callback: Option<&super::ApprovalCallback>,
) -> bool {
    let summary = request.summary.clone();
    let detail = request.detail.join("\n");
    match super::request_approval(approval_callback, request).await {
        Some(decision) => super::approval_allows(decision),
        None if !std::io::stdin().is_terminal() => false,
        None => {
            eprintln!("{}", crate::terminal_text::sanitize_terminal_text(&detail));
            crate::output::confirm(
                crate::terminal_text::sanitize_terminal_text(&summary).into_owned(),
                false,
            )
        }
    }
}

fn required_arg(
    args: &HashMap<String, String>,
    key: &str,
    tool_name: &str,
) -> Result<String, ToolResult> {
    match args
        .get(key)
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
    {
        Some(value) => Ok(value.to_string()),
        None => Err(ToolResult {
            tool_name: tool_name.into(),
            success: false,
            output: format!("Missing required argument: {key}"),
        }),
    }
}

#[cfg(test)]
mod hosted_schedule_tests {
    use std::collections::HashMap;

    use super::{
        create_approval, delete_approval, execute_cron_create, execute_cron_delete,
        execute_cron_list, required_arg,
    };
    use crate::agent::PrivacyMode;
    use crate::tui::approval_broker::ApprovalRequestKind;

    fn cron_args() -> HashMap<String, String> {
        HashMap::from([
            ("name".to_string(), "Morning digest".to_string()),
            ("schedule".to_string(), "0 9 * * *".to_string()),
            ("prompt".to_string(), "Summarize my inbox".to_string()),
        ])
    }

    /// A scheduled task runs in AGI Cloud, so a Local or BYOK session must be
    /// refused before the prompt reaches the network, and must never be told
    /// a schedule was created.
    #[tokio::test]
    async fn every_schedule_tool_is_blocked_outside_cloud_mode() {
        for mode in [PrivacyMode::Local, PrivacyMode::Byok] {
            let refusal = crate::cloud::CloudError::NotManaged(mode).to_string();

            let create = execute_cron_create(&cron_args(), mode, true, None)
                .await
                .expect("returns Ok");
            assert!(!create.success, "{}", create.output);
            assert_eq!(create.output, refusal);

            let list = execute_cron_list(&HashMap::new(), mode)
                .await
                .expect("returns Ok");
            assert!(!list.success, "{}", list.output);
            assert_eq!(list.output, refusal);

            let delete = execute_cron_delete(
                &HashMap::from([("id".to_string(), "anything".to_string())]),
                mode,
                true,
                None,
            )
            .await
            .expect("returns Ok");
            assert!(!delete.success, "{}", delete.output);
            assert_eq!(delete.output, refusal);
        }
    }

    #[test]
    fn a_create_approval_names_the_schedule_and_the_prompt_it_will_run() {
        let request = crate::schedules::cron_create_request(
            "Morning digest",
            "0 9 * * *",
            "Summarize my inbox",
            true,
            "Europe/Paris",
            None,
            None,
        );
        let approval = create_approval(&request, &cron_args());

        assert_eq!(
            approval.kind,
            ApprovalRequestKind::Network {
                tool_name: "cron_create".to_string(),
                destination: "scheduled task \"Morning digest\" on your account".to_string(),
            }
        );
        assert!(
            approval.summary.contains("\"Morning digest\""),
            "{}",
            approval.summary
        );
        assert!(approval
            .detail
            .contains(&"schedule: 0 9 * * * (Europe/Paris)".to_string()));
        assert!(approval
            .detail
            .contains(&"prompt: Summarize my inbox".to_string()));
        assert!(approval.requires_explicit_decision);
        assert!(!approval.saves_always_allow);
        assert_eq!(
            approval
                .tool_subject
                .as_ref()
                .map(|(name, _)| name.as_str()),
            Some("cron_create")
        );
    }

    #[test]
    fn a_delete_approval_states_that_the_schedule_and_its_history_cannot_be_recovered() {
        let schedule = crate::schedules::Schedule {
            id: "sch_1".to_string(),
            name: "Morning digest".to_string(),
            schedule_type: "cron".to_string(),
            cron_expression: Some("0 9 * * *".to_string()),
            execute_at: None,
            interval_ms: None,
            timezone: "UTC".to_string(),
            is_enabled: true,
            status: "active".to_string(),
            prompt: Some("Summarize my inbox".to_string()),
            model: None,
            last_executed_at: None,
            next_execution_at: None,
            last_error: None,
            execution_count: 3,
            paused_reason: None,
        };
        let approval = delete_approval(
            &schedule,
            &HashMap::from([("id".to_string(), "Morning digest".to_string())]),
        );

        assert!(
            approval.summary.contains("\"Morning digest\"")
                && approval.summary.contains("run history")
                && approval.summary.contains("cannot be recovered"),
            "{}",
            approval.summary
        );
        assert_eq!(
            approval.detail,
            vec![
                "id: sch_1".to_string(),
                "schedule: 0 9 * * * (UTC)".to_string(),
                "prompt: Summarize my inbox".to_string(),
            ]
        );
        assert!(approval.requires_explicit_decision);
    }

    #[test]
    fn a_missing_or_blank_argument_is_reported_before_any_request() {
        let args = HashMap::from([("name".to_string(), "   ".to_string())]);
        let failure = match required_arg(&args, "name", "cron_create") {
            Ok(value) => panic!("a blank argument must not resolve, got '{value}'"),
            Err(failure) => failure,
        };
        assert!(!failure.success);
        assert_eq!(failure.output, "Missing required argument: name");
        assert_eq!(failure.tool_name, "cron_create");

        assert_eq!(
            required_arg(&cron_args(), "schedule", "cron_create")
                .unwrap_or_else(|_| { panic!("a present argument must resolve") }),
            "0 9 * * *"
        );
    }
}

// ---------------------------------------------------------------------------
// M24: Advisor tool
// ---------------------------------------------------------------------------

pub(super) async fn execute_advisor(
    args: &HashMap<String, String>,
    privacy_mode: crate::agent::PrivacyMode,
) -> Result<ToolResult> {
    // Privacy boundary: the advisor always calls a cloud model. Block the call
    // before touching the network when the session is in Local privacy mode.
    if privacy_mode == crate::agent::PrivacyMode::Local {
        return Ok(ToolResult {
            tool_name: "advisor".into(),
            success: false,
            output: "advisor is unavailable in Local privacy mode: \
                     context must not leave this device. \
                     Switch to Your key or AGI Cloud mode to use the advisor tool."
                .into(),
        });
    }

    let question = match args.get("question").filter(|q| !q.is_empty()) {
        Some(q) => q.clone(),
        None => {
            return Ok(ToolResult {
                tool_name: "advisor".into(),
                success: false,
                output: "Missing required argument: question".into(),
            });
        }
    };
    let model = args.get("model").cloned();
    print_tool_status(
        "advisor",
        &format!("model={}", model.as_deref().unwrap_or("default")),
    );

    let req = crate::runtime::advisor::AdvisorRequest { question, model };
    match crate::runtime::advisor::consult(req, privacy_mode).await {
        Ok(resp) => Ok(ToolResult {
            tool_name: "advisor".into(),
            success: true,
            output: serde_json::to_string_pretty(&serde_json::json!({
                "answer": resp.answer,
                "model_used": resp.model_used,
                "tokens": resp.tokens,
            }))
            .unwrap_or(resp.answer),
        }),
        Err(e) => Ok(ToolResult {
            tool_name: "advisor".into(),
            success: false,
            output: format!("Advisor error: {}", e),
        }),
    }
}

// ---------------------------------------------------------------------------
// Todo tools
// ---------------------------------------------------------------------------

use crate::features::plan::plan_mode::{TodoItem, TodoList};

/// The chat this call belongs to. A call from outside a chat, such as one an
/// MCP client makes, has only its workspace to keep a list for.
fn todo_owner(workspace_root: Option<&std::path::Path>) -> String {
    crate::terminals::current_owner().unwrap_or_else(|| {
        let root = workspace_root
            .map(|root| root.to_path_buf())
            .or_else(|| std::env::current_dir().ok())
            .unwrap_or_else(|| std::path::PathBuf::from("."));
        crate::plan_mode::workspace_key(&root)
    })
}

pub(super) async fn execute_todo_read(
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    let todos = TodoList::load(&todo_owner(workspace_root));
    Ok(ToolResult {
        tool_name: "todo_read".into(),
        success: true,
        output: todos.render(),
    })
}

pub(super) async fn execute_todo_write(
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    let todos_json = match args.get("todos") {
        Some(j) => j,
        None => {
            return Ok(ToolResult {
                tool_name: "todo_write".into(),
                success: false,
                output: "Missing: todos (JSON array of {content, status, priority})".into(),
            });
        }
    };
    let items: Vec<TodoItem> = serde_json::from_str(todos_json)
        .map_err(|e| anyhow::anyhow!("Invalid todos JSON: {}", e))?;
    let list = TodoList { items };
    if let Err(error) = list.save(&todo_owner(workspace_root)) {
        return Ok(ToolResult {
            tool_name: "todo_write".into(),
            success: false,
            output: format!("Could not persist the todo list: {error}"),
        });
    }
    Ok(ToolResult {
        tool_name: "todo_write".into(),
        success: true,
        output: format!(
            "Updated todo list ({} items)\n{}",
            list.items.len(),
            list.render()
        ),
    })
}

// ---------------------------------------------------------------------------
// ask_user tool
// ---------------------------------------------------------------------------

const QUESTION_NOT_ANSWERED: &str =
    "The user did not answer. Continue without the answer and say which assumption you made.";

/// Put the question to the surface driving the session, then to a human at the
/// terminal, and otherwise refuse. The terminal is never read when it is not a
/// human's: in the app-server stdin carries the client's protocol frames.
pub(super) async fn execute_ask_user(
    args: &HashMap<String, String>,
    approval_callback: Option<&super::ApprovalCallback>,
    user_input: Option<&super::UserInputCallback>,
) -> Result<ToolResult> {
    let answer = |success: bool, output: String| ToolResult {
        tool_name: "ask_user".into(),
        success,
        output,
    };

    if args.get("kind").map(String::as_str) == Some("approval") {
        let Some(question) = args
            .get("question")
            .filter(|question| !question.trim().is_empty())
        else {
            return Ok(answer(false, "Missing required argument: question".into()));
        };
        let request = ApprovalRequest::new(
            ApprovalRequestKind::AskUser {
                question: question.clone(),
            },
            question.clone(),
            Vec::new(),
        )
        .because(ApprovalAskReason::AgentRequest);
        let approved = match super::request_approval(approval_callback, request).await {
            Some(decision) => super::approval_allows(decision),
            None if super::terminal_questions_allowed() => {
                crate::output::confirm(question.as_str(), false)
            }
            None => return Ok(answer(
                false,
                "No one can answer here, so nothing was approved. Do not proceed with the action."
                    .into(),
            )),
        };
        return Ok(answer(
            true,
            if approved {
                "The user approved.".into()
            } else {
                "The user declined. Do not proceed with it.".into()
            },
        ));
    }

    let questions = match user_questions::parse_questions(args) {
        Ok(questions) => questions,
        Err(problem) => return Ok(answer(false, problem)),
    };
    if let Some(callback) = user_input {
        let reply = callback(super::UserInputRequest {
            question: user_questions::questions_as_text(&questions),
            questions: questions.clone(),
        })
        .await;
        return Ok(
            match reply.and_then(|reply| user_questions::reply_for_agent(&questions, reply)) {
                Some(reply) => answer(true, reply),
                None => answer(false, QUESTION_NOT_ANSWERED.into()),
            },
        );
    }

    let mut given = HashMap::new();
    if approval_callback.is_some() && super::interactive_questions_enabled() {
        for (index, question) in questions.iter().enumerate() {
            let request = question_request(question, index, questions.len());
            let (decision, mut notes) =
                super::collect_approval_notes(super::request_approval(approval_callback, request))
                    .await;
            match (decision, notes.from_person.pop()) {
                (Some(decision), Some(reply)) if super::approval_allows(decision) => {
                    given.insert(question.id.clone(), surface_answer(question, &reply));
                }
                (Some(ApprovalDecision::Timeout) | None, _) => break,
                _ => {}
            }
        }
    } else if approval_callback.is_some() || !super::terminal_questions_allowed() {
        return Ok(answer(
            false,
            "A typed answer cannot be collected mid-turn here. Ask the question in your reply and end the turn; the user will answer in their next message."
                .into(),
        ));
    } else {
        for (index, question) in questions.iter().enumerate() {
            if let Some(reply) = ask_at_terminal(question, index, questions.len()) {
                given.insert(question.id.clone(), reply);
            }
        }
    }
    Ok(
        match user_questions::reply_for_agent(&questions, UserInputReply::Answers(given)) {
            Some(reply) => answer(true, reply),
            None => answer(false, QUESTION_CLOSED.into()),
        },
    )
}

const QUESTION_CLOSED: &str =
    "The user closed the question without answering. Carry on with your best judgment, or ask again in your reply if you cannot.";

fn question_request(question: &UserInputQuestion, index: usize, count: usize) -> ApprovalRequest {
    let position = (count > 1).then(|| format!("{} of {count}", index + 1));
    let header = [question.header.clone(), position]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join(", ");
    ApprovalRequest::new(
        ApprovalRequestKind::Question {
            header: (!header.is_empty()).then_some(header),
            question: question.question.clone(),
            options: question.options.clone(),
            multi_select: question.multi_select,
        },
        question.question.clone(),
        question
            .options
            .iter()
            .map(|option| option.label.clone())
            .collect(),
    )
}

/// A surface answers a question with one line of text per chosen option. A
/// question that takes one answer keeps the whole reply as that answer.
fn surface_answer(question: &UserInputQuestion, reply: &str) -> RequestUserInputAnswer {
    let answers = if question.multi_select {
        let mut answers: Vec<String> = Vec::new();
        for line in reply.lines().map(str::trim).filter(|line| !line.is_empty()) {
            if !answers.iter().any(|answer| answer == line) {
                answers.push(line.to_owned());
            }
        }
        answers
    } else {
        vec![reply.trim().to_owned()]
    };
    RequestUserInputAnswer { answers }
}

/// Ask one question on the plain terminal. `None` means it was skipped.
fn ask_at_terminal(
    question: &UserInputQuestion,
    index: usize,
    count: usize,
) -> Option<RequestUserInputAnswer> {
    use crate::terminal_text::sanitize_terminal_text;

    let heading = if count > 1 {
        format!("Agent asks ({} of {count}):", index + 1)
    } else {
        "Agent asks:".to_string()
    };
    eprintln!(
        "\n{} {}",
        crate::terminal_style::accent_header(&heading),
        sanitize_terminal_text(&question.question)
    );
    eprintln!(
        "{}",
        crate::terminal_style::muted(user_questions::NEVER_A_SECRET)
    );
    let typed = |prompt: &str| {
        dialoguer::Input::<String>::new()
            .with_prompt(prompt)
            .allow_empty(true)
            .interact_text()
            .ok()
            .map(|reply| reply.trim().to_owned())
            .filter(|reply| !reply.is_empty())
    };
    let one = |reply: String| RequestUserInputAnswer {
        answers: vec![reply],
    };
    if question.options.is_empty() {
        return typed("Your answer").map(one);
    }
    let labels: Vec<String> = question
        .options
        .iter()
        .map(|option| {
            let shown = match &option.description {
                Some(description) => format!("{}: {description}", option.label),
                None => option.label.clone(),
            };
            sanitize_terminal_text(&shown).into_owned()
        })
        .collect();
    if question.multi_select {
        for (number, label) in labels.iter().enumerate() {
            eprintln!("  {}. {label}", number + 1);
        }
        let reply = typed("Numbers separated by commas, or your own answer")?;
        return Some(RequestUserInputAnswer {
            answers: user_questions::options_by_number(question, &reply)
                .unwrap_or_else(|| vec![reply]),
        });
    }
    let mut items = labels;
    items.push("Type your own answer".to_string());
    let picked = crate::output::choose_option("", &items, 0)?;
    match question.options.get(picked) {
        Some(option) => Some(one(option.label.clone())),
        None => typed("Your answer").map(one),
    }
}

// ---------------------------------------------------------------------------
// M36: LSP tools
// ---------------------------------------------------------------------------

const MAX_LSP_DOCUMENT_BYTES: u64 = 2_000_000;

fn resolve_lsp_document(
    file: &str,
    root: &std::path::Path,
) -> std::result::Result<(std::path::PathBuf, String), String> {
    let validated = crate::path_security::validate_workspace_path_with_cwd(file, root)
        .map_err(|reason| format!("Refusing to read outside project: {reason}"))?;
    if crate::sensitive_files::is_sensitive_file(file)
        || crate::sensitive_files::is_sensitive_file(&validated.to_string_lossy())
    {
        return Err(crate::sensitive_files::sensitive_refusal(file));
    }
    if !validated.is_file() {
        return Err(format!("No such file: {file}"));
    }
    let document = crate::repo::layout::comparable_path(&validated);
    let uri = crate::platform::lsp::client::path_to_file_uri(&document);
    Ok((document, uri))
}

fn lsp_position(args: &HashMap<String, String>, key: &str) -> u32 {
    args.get(key)
        .and_then(|value| value.parse::<u32>().ok())
        .unwrap_or(0)
}

async fn lsp_request_for_file(
    args: &HashMap<String, String>,
    tool_name: &str,
    method: &str,
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    let refuse = |output: String| ToolResult {
        tool_name: tool_name.into(),
        success: false,
        output,
    };
    let Some(file) = args.get("file").filter(|s| !s.is_empty()) else {
        return Ok(refuse("Missing required argument: file".into()));
    };
    let root = crate::repo::layout::comparable_path(
        &workspace_root
            .map(std::path::Path::to_path_buf)
            .or_else(|| std::env::current_dir().ok())
            .unwrap_or_else(|| std::path::PathBuf::from(".")),
    );
    let (document, uri) = match resolve_lsp_document(file, &root) {
        Ok(resolved) => resolved,
        Err(reason) => return Ok(refuse(reason)),
    };
    let ext = document.extension().and_then(|e| e.to_str()).unwrap_or("");
    let (Some((server_cmd, server_args)), Some(language_id)) = (
        crate::lsp::server_for_extension(ext),
        crate::lsp::language_id_for_extension(ext),
    ) else {
        return Ok(refuse(format!("No LSP server configured for .{ext} files")));
    };
    match tokio::fs::metadata(&document).await {
        Ok(metadata) if metadata.len() > MAX_LSP_DOCUMENT_BYTES => {
            return Ok(refuse(format!(
                "{file} is too large for the language server tools ({} bytes; limit {MAX_LSP_DOCUMENT_BYTES} bytes)",
                metadata.len()
            )));
        }
        Ok(_) => {}
        Err(e) => return Ok(refuse(format!("Failed to inspect {file}: {e}"))),
    }
    let text = match tokio::fs::read_to_string(&document).await {
        Ok(text) => text,
        Err(e) => return Ok(refuse(format!("Failed to read {file}: {e}"))),
    };
    let mut client = match crate::lsp::LspClient::spawn(server_cmd, server_args, &root).await {
        Ok(c) => c,
        Err(e) => return Ok(refuse(format!("Failed to spawn {server_cmd}: {e}"))),
    };
    let text_document = serde_json::json!({"uri": uri});
    let params = match method {
        "textDocument/definition" | "textDocument/hover" | "textDocument/completion" => {
            serde_json::json!({
                "textDocument": text_document,
                "position": {
                    "line": lsp_position(args, "line"),
                    "character": lsp_position(args, "character"),
                },
            })
        }
        "textDocument/formatting" => serde_json::json!({
            "textDocument": text_document,
            "options": {
                "tabSize": args
                    .get("tab_size")
                    .and_then(|value| value.parse::<u32>().ok())
                    .unwrap_or(4),
                "insertSpaces": true,
            },
        }),
        _ => serde_json::json!({"textDocument": text_document}),
    };
    let result = match client.open_document(&uri, language_id, &text).await {
        Ok(()) => client.request(method, params).await,
        Err(e) => Err(e),
    };
    let _ = client.shutdown().await;
    match result {
        Ok(v) => Ok(ToolResult {
            tool_name: tool_name.into(),
            success: true,
            output: serde_json::to_string_pretty(&v).unwrap_or_else(|_| v.to_string()),
        }),
        Err(e) => Ok(refuse(format!("LSP {method} failed: {e}"))),
    }
}

pub(super) async fn execute_lsp_definition(
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    lsp_request_for_file(
        args,
        "lsp_definition",
        "textDocument/definition",
        workspace_root,
    )
    .await
}
pub(super) async fn execute_lsp_hover(
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    lsp_request_for_file(args, "lsp_hover", "textDocument/hover", workspace_root).await
}
// Diagnostics are server-pushed (textDocument/publishDiagnostics) and the stdio
// client has no notification reader, so nothing is ever collected. This must
// fail loudly: a success with an empty diagnostic list reads as "file is clean"
// to the model, which is a claim nothing here checked.
pub(super) async fn execute_lsp_diagnostics(args: &HashMap<String, String>) -> Result<ToolResult> {
    let target = args
        .get("file")
        .map(String::as_str)
        .filter(|f| !f.is_empty())
        .unwrap_or("the requested file");
    Ok(ToolResult {
        tool_name: "lsp_diagnostics".into(),
        success: false,
        output: serde_json::json!({
            "error": "unsupported",
            "checked": false,
            "message": format!(
                "lsp_diagnostics is not implemented. The LSP client does not subscribe to \
                 textDocument/publishDiagnostics, so no diagnostics were collected for {target}. \
                 This is not an empty diagnostic list, nothing was checked, and no conclusion \
                 about errors or warnings in this file may be drawn from it."
            ),
            "next": "Run the project's own compiler or linter (for example a type-check or lint \
                    command) for real diagnostics; lsp_hover and lsp_definition remain available \
                    for synchronous LSP probes."
        })
        .to_string(),
    })
}

pub(super) async fn execute_lsp_completion(
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    lsp_request_for_file(
        args,
        "lsp_completion",
        "textDocument/completion",
        workspace_root,
    )
    .await
}

pub(super) async fn execute_lsp_document_symbols(
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    lsp_request_for_file(
        args,
        "lsp_document_symbols",
        "textDocument/documentSymbol",
        workspace_root,
    )
    .await
}

pub(super) async fn execute_lsp_format(
    args: &HashMap<String, String>,
    workspace_root: Option<&std::path::Path>,
) -> Result<ToolResult> {
    lsp_request_for_file(
        args,
        "lsp_format",
        "textDocument/formatting",
        workspace_root,
    )
    .await
}

#[cfg(test)]
mod lsp_document_tests {
    use super::resolve_lsp_document;

    fn workspace() -> (tempfile::TempDir, std::path::PathBuf) {
        let tmp = tempfile::tempdir().expect("workspace");
        let root = crate::repo::layout::comparable_path(tmp.path());
        (tmp, root)
    }

    #[cfg(unix)]
    #[test]
    fn a_relative_file_resolves_under_the_session_root() {
        let (_tmp, root) = workspace();
        std::fs::create_dir(root.join("src")).expect("create src");
        std::fs::write(root.join("src").join("main.rs"), "fn main() {}\n").expect("seed file");

        let (document, uri) =
            resolve_lsp_document("src/main.rs", &root).expect("a file inside the root");

        assert_eq!(document, root.join("src").join("main.rs"));
        assert_eq!(uri, format!("{}{}/src/main.rs", "file://", root.display()));
    }

    #[cfg(unix)]
    #[test]
    fn reserved_characters_are_escaped_in_the_uri() {
        let (_tmp, root) = workspace();
        std::fs::create_dir(root.join("a b")).expect("create dir");
        std::fs::write(root.join("a b").join("c#d?.py"), "x = 1\n").expect("seed file");

        let (_, uri) = resolve_lsp_document("a b/c#d?.py", &root).expect("a file inside the root");

        assert!(uri.ends_with("/a%20b/c%23d%3F.py"), "{uri}");
    }

    #[test]
    fn a_file_outside_the_root_is_refused_before_any_server_starts() {
        let (_tmp, root) = workspace();
        let outside = tempfile::tempdir().expect("outside");
        let escaped = outside.path().join("x.rs");
        std::fs::write(&escaped, "fn x() {}\n").expect("seed file");

        assert!(resolve_lsp_document("../x.rs", &root).is_err());
        assert!(resolve_lsp_document(&escaped.to_string_lossy(), &root).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn a_symlink_out_of_the_root_is_refused() {
        let (_tmp, root) = workspace();
        let outside = tempfile::tempdir().expect("outside");
        std::fs::write(outside.path().join("x.rs"), "fn x() {}\n").expect("seed file");
        std::os::unix::fs::symlink(outside.path().join("x.rs"), root.join("linked.rs"))
            .expect("create link");

        assert!(resolve_lsp_document("linked.rs", &root).is_err());
    }

    #[test]
    fn credential_files_and_missing_files_are_refused() {
        let (_tmp, root) = workspace();
        std::fs::create_dir(root.join("config")).expect("create config");
        std::fs::write(
            root.join("config").join("credentials.json"),
            "{\"token\": 1}\n",
        )
        .expect("seed file");

        let refusal = resolve_lsp_document("config/credentials.json", &root)
            .expect_err("a credential file never reaches a language server");

        assert!(refusal.contains("credential-file policy"), "{refusal}");
        assert!(resolve_lsp_document("src/missing.rs", &root).is_err());
    }

    #[test]
    fn no_document_uri_is_built_by_concatenation() {
        let needle = concat!("format!(\"file:", "//");
        assert!(!include_str!("mod.rs").contains(needle));
    }
}

#[cfg(test)]
mod lsp_diagnostics_tests {
    use std::collections::HashMap;

    use super::execute_lsp_diagnostics;

    /// The tool collects nothing, so it must not report success: a success with
    /// no diagnostics is indistinguishable from "this file is clean".
    ///
    /// FAILS against the old stub, which returned success=true.
    #[tokio::test]
    async fn diagnostics_reports_failure_instead_of_a_clean_file() {
        let mut args = HashMap::new();
        args.insert("file".to_string(), "src/main.rs".to_string());

        let result = execute_lsp_diagnostics(&args).await.expect("returns Ok");

        assert!(
            !result.success,
            "lsp_diagnostics must not report success while it checks nothing: {}",
            result.output
        );

        let payload: serde_json::Value =
            serde_json::from_str(&result.output).expect("output is JSON");
        assert_eq!(payload["checked"], serde_json::json!(false));
        assert_eq!(payload["error"], serde_json::json!("unsupported"));
        assert!(
            payload["message"]
                .as_str()
                .is_some_and(|m| m.contains("src/main.rs") && m.contains("nothing was checked")),
            "message must name the file and deny any cleanliness claim: {}",
            result.output
        );
        assert!(
            !payload
                .as_object()
                .expect("object")
                .contains_key("diagnostics"),
            "an empty diagnostics list would be read as a clean file: {}",
            result.output
        );
    }

    #[tokio::test]
    async fn diagnostics_fails_even_without_a_file_argument() {
        let result = execute_lsp_diagnostics(&HashMap::new())
            .await
            .expect("returns Ok");
        assert!(!result.success);
        assert_eq!(result.tool_name, "lsp_diagnostics");
    }
}

// ---------------------------------------------------------------------------
// Tests for the advisor privacy gate
// ---------------------------------------------------------------------------

#[cfg(test)]
mod advisor_privacy_tests {
    use std::collections::HashMap;

    use super::execute_advisor;
    use crate::agent::PrivacyMode;

    /// In Local privacy mode `execute_advisor` must return an error immediately
    /// without reaching `consult()` (no cloud call, success=false, message
    /// mentions Local privacy).
    ///
    /// FAILS without the `ADVISOR_LOCAL_PRIVACY_GUARD` check.
    /// PASSES with it.
    #[tokio::test]
    async fn advisor_blocked_in_local_privacy_mode() {
        let mut args = HashMap::new();
        args.insert("question".to_string(), "What is 2 + 2?".to_string());

        let result = execute_advisor(&args, PrivacyMode::Local)
            .await
            .expect("execute_advisor should return Ok, not Err");

        assert!(
            !result.success,
            "advisor should fail in Local privacy mode, got success=true"
        );
        assert!(
            result.output.contains("unavailable in Local privacy mode"),
            "error message should mention Local privacy mode, got: {}",
            result.output
        );
        assert!(
            result.output.contains("context must not leave this device"),
            "error message should explain the privacy constraint, got: {}",
            result.output
        );
        assert_eq!(result.tool_name, "advisor");
    }

    /// Outside Local mode the advisor proceeds past the privacy gate and fails
    /// downstream (no API key in CI/test env). The failure message must NOT
    /// contain the Local-privacy text, confirming the gate was not triggered.
    #[tokio::test]
    async fn advisor_not_blocked_outside_local_mode() {
        let orig_anthropic = std::env::var("ANTHROPIC_API_KEY").ok();
        let orig_openai = std::env::var("OPENAI_API_KEY").ok();
        std::env::remove_var("ANTHROPIC_API_KEY");
        std::env::remove_var("OPENAI_API_KEY");

        let mut args = HashMap::new();
        args.insert("question".to_string(), "test".to_string());

        let result = execute_advisor(&args, PrivacyMode::Byok)
            .await
            .expect("execute_advisor should return Ok");

        if let Some(v) = orig_anthropic {
            std::env::set_var("ANTHROPIC_API_KEY", v);
        }
        if let Some(v) = orig_openai {
            std::env::set_var("OPENAI_API_KEY", v);
        }

        // The downstream error must NOT be the Local-privacy gate message.
        assert!(
            !result.output.contains("unavailable in Local privacy mode"),
            "privacy gate should NOT fire in non-Local mode, got: {}",
            result.output
        );
    }

    /// Each invocation carries its own boundary, so interleaved sessions
    /// cannot overwrite one another's policy.
    #[tokio::test]
    async fn advisor_policy_is_scoped_to_each_invocation() {
        let mut args = HashMap::new();
        args.insert("question".to_string(), "ping".to_string());

        let blocked = execute_advisor(&args, PrivacyMode::Local).await.unwrap();
        assert!(!blocked.success);
        assert!(blocked.output.contains("unavailable in Local privacy mode"));

        let orig_a = std::env::var("ANTHROPIC_API_KEY").ok();
        let orig_o = std::env::var("OPENAI_API_KEY").ok();
        std::env::remove_var("ANTHROPIC_API_KEY");
        std::env::remove_var("OPENAI_API_KEY");

        let not_blocked = execute_advisor(&args, PrivacyMode::Byok).await.unwrap();

        if let Some(v) = orig_a {
            std::env::set_var("ANTHROPIC_API_KEY", v);
        }
        if let Some(v) = orig_o {
            std::env::set_var("OPENAI_API_KEY", v);
        }

        // After clearing the guard the privacy message must not appear.
        assert!(
            !not_blocked
                .output
                .contains("unavailable in Local privacy mode"),
            "the Local invocation must not contaminate the BYOK invocation: {}",
            not_blocked.output
        );
    }
    #[tokio::test]
    async fn a_managed_session_s_advisor_never_leaves_the_managed_boundary() {
        let args = HashMap::from([
            ("question".to_string(), "Which index fits?".to_string()),
            (
                "model".to_string(),
                "fixture-model-off-the-plan".to_string(),
            ),
        ]);

        let result = execute_advisor(&args, PrivacyMode::Managed)
            .await
            .expect("execute_advisor returns Ok");

        assert!(!result.success, "{}", result.output);
        assert!(
            result.output.contains("AGI Cloud"),
            "the refusal names the session's boundary: {}",
            result.output
        );
    }
}

#[cfg(test)]
mod ask_user_tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    fn question(text: &str) -> HashMap<String, String> {
        HashMap::from([("question".to_string(), text.to_string())])
    }

    #[tokio::test]
    async fn refuses_without_reading_stdin_once_stdin_carries_protocol_frames() {
        super::super::forbid_terminal_questions();
        assert!(!super::super::terminal_questions_allowed());

        let result = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            execute_ask_user(&question("Which branch?"), None, None),
        )
        .await
        .expect("ask_user must answer at once rather than wait on stdin")
        .expect("ask_user result");

        assert!(!result.success);
        assert!(
            result.output.contains("cannot be collected mid-turn"),
            "{}",
            result.output
        );
    }

    #[tokio::test]
    async fn hands_the_question_to_the_surface_and_returns_its_answer() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let recorded = seen.clone();
        let callback: super::super::UserInputCallback = Arc::new(move |request| {
            recorded
                .lock()
                .expect("record")
                .push(request.question.clone());
            Box::pin(async { Some(UserInputReply::Text("main".to_string())) })
        });

        let result = execute_ask_user(&question("Which branch?"), None, Some(&callback))
            .await
            .expect("ask_user result");

        assert!(result.success);
        assert_eq!(result.output, "User responded: main");
        assert_eq!(
            *seen.lock().expect("read"),
            vec![format!("Which branch?\n{}", user_questions::NEVER_A_SECRET)]
        );
    }

    #[tokio::test]
    async fn several_questions_reach_the_surface_and_each_answer_reaches_the_agent() {
        let seen = Arc::new(Mutex::new(None));
        let recorded = seen.clone();
        let callback: super::super::UserInputCallback = Arc::new(move |request| {
            *recorded.lock().expect("record") = Some(request);
            Box::pin(async {
                Some(UserInputReply::Answers(HashMap::from([(
                    "q2".to_string(),
                    RequestUserInputAnswer {
                        answers: vec!["unit".to_string(), "e2e".to_string()],
                    },
                )])))
            })
        });
        let args = HashMap::from([(
            "questions".to_string(),
            r#"[{"question":"Which branch?","options":["main","dev"]},
                {"question":"Which suites?","options":["unit","e2e"],"multi_select":true}]"#
                .to_string(),
        )]);

        let result = execute_ask_user(&args, None, Some(&callback))
            .await
            .expect("ask_user result");

        let request = seen.lock().expect("read").clone().expect("asked");
        assert_eq!(request.questions.len(), 2);
        assert!(request.question.contains("1. main"), "{}", request.question);
        assert!(result.success);
        assert!(
            result.output.contains(r#"["unit","e2e"]"#),
            "{}",
            result.output
        );
        assert!(result.output.contains("skipped"), "{}", result.output);
    }

    #[tokio::test]
    async fn a_request_past_the_limits_never_reaches_the_surface() {
        let callback: super::super::UserInputCallback =
            Arc::new(|_request| panic!("nothing is asked"));
        let many = serde_json::json!(vec![serde_json::json!({ "question": "Why?" }); 50]);
        let result = execute_ask_user(
            &HashMap::from([("questions".to_string(), many.to_string())]),
            None,
            Some(&callback),
        )
        .await
        .expect("ask_user result");
        assert!(!result.success);
        assert!(result.output.contains("at most"), "{}", result.output);
    }

    #[tokio::test]
    async fn a_cancelled_question_is_a_tool_error_not_an_empty_answer() {
        let callback: super::super::UserInputCallback =
            Arc::new(|_request| Box::pin(async { None }));

        let result = execute_ask_user(&question("Which branch?"), None, Some(&callback))
            .await
            .expect("ask_user result");

        assert!(!result.success);
        assert_eq!(result.output, QUESTION_NOT_ANSWERED);
    }
}
