//! `agi council`: start, follow, approve, resume, finish and stop.

use std::future::Future;

use clap::{Args, Subcommand};
use serde_json::{json, Value};

use super::wire::{NamedConfig, Overview, Run};
use super::{
    act, estimate, follow, length, overview, poll, render, start, wire::Poll, Question,
    StartFailure,
};
use crate::cloud::{CloudClient, CloudError};
use crate::errors::ExitClass;
use crate::platform::runtime::session::PrivacyMode;
use crate::{structured_output, DestructiveDecision, OutputFormat, StructuredOutput};

const INTERRUPTED: i32 = 130;
const START_QUESTION: &str = "Start this council?";
const STOP_QUESTION: &str = "Stop this council? Answers still being written stay unfinished and no final answer is written. What it already used stays used.";
const CONTINUE_QUESTION: &str =
    "Go on from this council? It uses more, and if it reaches a new answer, that replaces the one in the chat for good.";

#[derive(Args, Debug)]
#[command(args_conflicts_with_subcommands = true)]
pub struct CouncilArgs {
    #[command(subcommand)]
    action: Option<CouncilSubcommand>,
    /// What the council should work on. Read from standard input when left out or `-`.
    question: Option<String>,
    /// Send what standard input holds along with the question, as text to work on.
    /// Without this, standard input is left alone when a question is given.
    #[arg(long)]
    stdin: bool,
    /// Use one of your saved councils, by its name.
    #[arg(long, value_name = "NAME", conflicts_with = "starter")]
    saved: Option<String>,
    /// Use a ready-made council, by its id.
    #[arg(long, value_name = "ID")]
    starter: Option<String>,
    /// Start without asking. A council is very high cost.
    #[arg(long, short = 'y')]
    yes: bool,
    /// Print the council as JSON when it ends or waits. Progress goes to standard error.
    #[arg(long)]
    json: bool,
}

#[derive(Subcommand, Debug)]
enum CouncilSubcommand {
    /// Follow a council until it ends or waits for you.
    Follow {
        /// Council id, as `agi council` prints it.
        run: String,
        /// Print the council as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Approve the plan a council waits with, and follow the work.
    Approve {
        /// Council id, as `agi council` prints it.
        run: String,
        /// Print the council as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Let a waiting council go on, or go on from one that ended early.
    Resume {
        /// Council id, as `agi council` prints it.
        run: String,
        /// Raise what the council may use first, in the unit its limit is shown in:
        /// percent of your plan's week, or credits.
        #[arg(long, value_name = "AMOUNT")]
        limit: Option<f64>,
        /// Go on from an ended council without asking. A new answer replaces its answer in the chat.
        #[arg(long, short = 'y')]
        yes: bool,
        /// Print the council as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Start no new work, and decide with what is there.
    Finish {
        /// Council id, as `agi council` prints it.
        run: String,
        /// Print the council as JSON.
        #[arg(long)]
        json: bool,
    },
    /// Stop a council. What is being written stays unfinished.
    Stop {
        /// Council id, as `agi council` prints it.
        run: String,
        /// Stop without asking.
        #[arg(long, short = 'y')]
        yes: bool,
        /// Print the council as JSON.
        #[arg(long)]
        json: bool,
    },
}

/// Runs the command and returns the process's exit code: 0 when the council
/// answered, 1 when it did not, 75 when it waits for the person, 130 when the
/// person stopped following it.
pub async fn run(
    args: &CouncilArgs,
    privacy: PrivacyMode,
    output: Option<OutputFormat>,
) -> anyhow::Result<i32> {
    let client = CloudClient::connect(privacy).map_err(CloudError::into_anyhow)?;
    match &args.action {
        None => ask(&client, args, structured_output(args.json, output)).await,
        Some(CouncilSubcommand::Follow { run, json }) => {
            let run_id = council_id(run)?;
            watch(
                &client,
                &run_id,
                structured_output(*json, output),
                pressed(),
            )
            .await
        }
        Some(CouncilSubcommand::Approve { run, json }) => {
            let run_id = council_id(run)?;
            let run = send(&client, &run_id, json!({ "action": "approve_plan" })).await?;
            watch(
                &client,
                &run.id,
                structured_output(*json, output),
                pressed(),
            )
            .await
        }
        Some(CouncilSubcommand::Finish { run, json }) => {
            let run_id = council_id(run)?;
            let run = send(&client, &run_id, json!({ "action": "finish" })).await?;
            watch(
                &client,
                &run.id,
                structured_output(*json, output),
                pressed(),
            )
            .await
        }
        Some(CouncilSubcommand::Resume {
            run,
            limit,
            yes,
            json,
        }) => {
            let Some(run_id) = resume(&client, &council_id(run)?, *limit, *yes).await? else {
                return Ok(0);
            };
            watch(
                &client,
                &run_id,
                structured_output(*json, output),
                pressed(),
            )
            .await
        }
        Some(CouncilSubcommand::Stop { run, yes, json }) => {
            stop(
                &client,
                &council_id(run)?,
                *yes,
                structured_output(*json, output),
            )
            .await
        }
    }
}

fn council_id(id: &str) -> anyhow::Result<String> {
    uuid::Uuid::parse_str(id.trim())
        .map(|id| id.to_string())
        .map_err(|_| {
            anyhow::anyhow!(
                "That is not a council id. `agi council` prints the id when it starts one."
            )
        })
}

async fn send(client: &CloudClient, run_id: &str, action: Value) -> anyhow::Result<Run> {
    act(client, run_id, &action)
        .await
        .map_err(CloudError::into_anyhow)
}

async fn read(client: &CloudClient, run_id: &str) -> anyhow::Result<Run> {
    match poll(client, run_id, None)
        .await
        .map_err(CloudError::into_anyhow)?
    {
        Poll::Changed(run) => Ok(*run),
        Poll::Unchanged => anyhow::bail!("The council could not be read. Try again."),
    }
}

/// Resolves on Ctrl-C.
async fn pressed() {
    if tokio::signal::ctrl_c().await.is_err() {
        std::future::pending::<()>().await;
    }
}

/// Standard input is read only for a question that is left out or `-`, or when
/// the person asks for it: a loop that reads its questions from it, and a
/// caller that leaves it open, must not lose it or wait on it.
fn question(given: Option<&str>, with_stdin: bool) -> anyhow::Result<Question> {
    match given.filter(|text| text.trim() != "-") {
        Some(text) => Ok(Question {
            text: checked_question(text)?,
            attached: if with_stdin {
                checked_attachment(&standard_input(true)?)?
            } else {
                None
            },
        }),
        None => Ok(Question {
            text: checked_question(&standard_input(with_stdin || given.is_some())?)?,
            attached: None,
        }),
    }
}

fn standard_input(requested: bool) -> anyhow::Result<String> {
    let not_text = |error: &anyhow::Error| {
        error
            .downcast_ref::<std::io::Error>()
            .is_some_and(|error| error.kind() == std::io::ErrorKind::InvalidData)
    };
    match crate::read_piped_stdin(requested) {
        Err(error) if not_text(&error) => anyhow::bail!(
            "Standard input does not hold text: a council reads UTF-8 text only. Nothing was started."
        ),
        read => Ok(read?.unwrap_or_default()),
    }
}

fn checked_attachment(text: &str) -> anyhow::Result<Option<String>> {
    let text = text.trim();
    if length(text) > super::MAX_ATTACHED_CHARS {
        anyhow::bail!(
            "Standard input is too long for a council. Keep it under {} characters.",
            super::MAX_ATTACHED_CHARS
        );
    }
    Ok((!text.is_empty()).then(|| text.to_string()))
}

fn checked_question(text: &str) -> anyhow::Result<String> {
    let text = text.trim();
    if text.is_empty() {
        anyhow::bail!("A council needs a question: agi council \"your question\"");
    }
    if length(text) > super::MAX_QUESTION_CHARS {
        anyhow::bail!(
            "This is too long for a council. Keep it under {} characters.",
            super::MAX_QUESTION_CHARS
        );
    }
    Ok(text.to_string())
}

/// The council the person named, or None for the default one.
fn choose<'a>(
    overview: &'a Overview,
    saved: Option<&str>,
    starter: Option<&str>,
) -> anyhow::Result<Option<&'a NamedConfig>> {
    let names = |list: &[NamedConfig], label: fn(&NamedConfig) -> &str| {
        list.iter()
            .map(|entry| crate::terminal_text::sanitize_single_line(label(entry)).into_owned())
            .collect::<Vec<_>>()
            .join(", ")
    };
    if let Some(id) = starter {
        return match overview.starters.iter().find(|entry| entry.id == id) {
            Some(entry) => Ok(Some(entry)),
            None => anyhow::bail!(
                "There is no ready-made council with this id. There is: {}",
                names(&overview.starters, |entry| &entry.id)
            ),
        };
    }
    let Some(name) = saved.map(str::trim) else {
        return Ok(None);
    };
    let exact: Vec<_> = overview
        .presets
        .iter()
        .filter(|entry| entry.name == name)
        .collect();
    let matching = if exact.is_empty() {
        overview
            .presets
            .iter()
            .filter(|entry| entry.name.to_lowercase() == name.to_lowercase())
            .collect()
    } else {
        exact
    };
    match matching.as_slice() {
        [entry] => Ok(Some(entry)),
        [] if overview.presets.is_empty() => {
            anyhow::bail!("You have no saved councils. Save one in Council on the web.")
        }
        [] => anyhow::bail!(
            "You have no saved council with this name. You have: {}",
            names(&overview.presets, |entry| &entry.name)
        ),
        _ => anyhow::bail!(
            "More than one saved council has this name. Rename one in Council on the web."
        ),
    }
}

async fn ask(
    client: &CloudClient,
    args: &CouncilArgs,
    mode: StructuredOutput,
) -> anyhow::Result<i32> {
    let question = question(args.question.as_deref(), args.stdin)?;
    let overview = overview(client).await.map_err(CloudError::into_anyhow)?;
    if !overview.available {
        anyhow::bail!(render::unavailable(&overview));
    }
    let chosen = choose(&overview, args.saved.as_deref(), args.starter.as_deref())?;
    let config = chosen.map(|entry| &entry.config);
    let estimated = estimate(client, &question, config)
        .await
        .map_err(CloudError::into_anyhow)?;
    let name = chosen.map_or("Default Council", |entry| entry.name.as_str());
    eprintln!("{}\n", render::setup(name, &estimated));
    if let Some(attached) = &question.attached {
        eprintln!("{}\n", render::attached(length(attached)));
    }
    if !estimated.ready {
        anyhow::bail!(render::not_ready(&estimated));
    }
    match crate::resolve_destructive_decision(args.yes, crate::interactive::can_prompt()) {
        DestructiveDecision::Proceed => {}
        DestructiveDecision::Refuse => anyhow::bail!(
            "Nothing was started: this run cannot ask first. Re-run with --yes to start the council."
        ),
        DestructiveDecision::Prompt => {
            if !crate::output::confirm(START_QUESTION, false) {
                eprintln!("Nothing was started.");
                return Ok(0);
            }
        }
    }

    let mut starting = std::pin::pin!(start(client, &question, config, estimated.shown_limit()));
    let started = tokio::select! {
        biased;
        started = &mut starting => started,
        () = pressed() => {
            eprintln!("The council is being started. Press Ctrl-C again to quit without waiting.");
            tokio::spawn(async {
                pressed().await;
                std::process::exit(INTERRUPTED);
            });
            let started = starting.await.map_err(|failure| not_started(client, failure))?;
            eprintln!("{}", render::keeps_running(&started.id));
            return Ok(INTERRUPTED);
        }
    };
    let started = started.map_err(|failure| not_started(client, failure))?;
    eprintln!(
        "Started council {}. Ctrl-C stops following it, not the council.",
        started.id
    );
    watch(client, &started.id, mode, pressed()).await
}

fn not_started(client: &CloudClient, failure: StartFailure) -> anyhow::Error {
    if let Some(chat) = failure
        .may_run_in
        .as_deref()
        .and_then(|id| chat_url(client, id))
    {
        eprintln!("{}", render::may_have_started(&chat));
    }
    failure.error.into_anyhow()
}

/// Follows a council and prints how it ended or what it waits for. When
/// `interrupt` resolves first, the council goes on without this terminal.
async fn watch(
    client: &CloudClient,
    run_id: &str,
    mode: StructuredOutput,
    interrupt: impl Future<Output = ()>,
) -> anyhow::Result<i32> {
    let mut progress = render::Progress::default();
    let followed = tokio::select! {
        followed = follow::follow(
            client,
            run_id,
            |run| {
                for line in progress.changes(run) {
                    eprintln!("{line}");
                }
            },
            tokio::time::sleep,
        ) => followed,
        () = interrupt => {
            eprintln!("\n{}", render::keeps_running(run_id));
            return Ok(INTERRUPTED);
        }
    };
    match followed {
        Ok(run) => {
            show(client, &run, mode)?;
            Ok(exit_code(&run))
        }
        Err(error) => {
            // Losing sight of a council does not end it. One that is not there has nothing to follow.
            if !matches!(error, CloudError::Api { status: 404, .. }) {
                eprintln!("{}", render::keeps_running(run_id));
            }
            Err(error.into_anyhow())
        }
    }
}

fn exit_code(run: &Run) -> i32 {
    match run.outcome.as_deref() {
        // It has not ended: it waits for the person.
        None => ExitClass::TemporaryFailure.code(),
        Some("completed" | "partial") => 0,
        Some("failed" | "cancelled") => ExitClass::Failure.code(),
        Some(_) if run.answer.is_some() => 0,
        Some(_) => ExitClass::Failure.code(),
    }
}

fn chat_url(client: &CloudClient, conversation_id: &str) -> Option<String> {
    let id = uuid::Uuid::parse_str(conversation_id).ok()?;
    Some(format!("{}/chat/{id}", client.base().trim_end_matches('/')))
}

fn run_url(client: &CloudClient, run: &Run) -> Option<String> {
    chat_url(client, run.conversation_id.as_deref()?)
}

fn show(client: &CloudClient, run: &Run, mode: StructuredOutput) -> anyhow::Result<()> {
    let url = run_url(client, run);
    if mode != StructuredOutput::Text {
        if let Some(hold) = &run.hold {
            eprintln!("\n{}", render::hold(run, hold));
        }
        return crate::print_structured(
            &json!({ "ok": exit_code(run) == 0, "url": url, "run": run.raw }),
            mode,
        );
    }
    eprintln!();
    if let (None, Some(hold)) = (&run.outcome, &run.hold) {
        println!("{}", render::hold(run, hold));
        return Ok(());
    }
    if let Some(heading) = render::answer_heading(run) {
        println!("{heading}\n");
    }
    if let Some(answer) = &run.answer {
        let answer = crate::terminal_text::sanitize_terminal_text(answer);
        if std::io::IsTerminal::is_terminal(&std::io::stdout()) {
            println!(
                "{}",
                crate::tui::markdown_renderer::render_markdown_ansi(&answer)
            );
        } else {
            println!("{answer}\n");
        }
    }
    println!("{}", render::report(run, url.as_deref()));
    Ok(())
}

/// Lets a council go on, whatever it waited for, and returns the id of the one
/// that does: going on from an ended council makes a new one. None when the
/// person kept the answer they have.
async fn resume(
    client: &CloudClient,
    run_id: &str,
    limit: Option<f64>,
    yes: bool,
) -> anyhow::Result<Option<String>> {
    let run = read(client, run_id).await?;
    if run.outcome.is_some() {
        if limit.is_some() {
            anyhow::bail!("This council has ended, so its limit cannot be raised. Leave out --limit to go on from its finished results.");
        }
        if !run.can_continue {
            anyhow::bail!("This council has ended and has nothing left to go on with.");
        }
        // A council that went on from another one may have left that one's answer in the chat.
        let answered = run.answer.is_some() || run.continued_from_run_id.is_some();
        if answered && !replaces_answer(yes)? {
            eprintln!("The answer stays as it is.");
            return Ok(None);
        }
        let next = send(client, run_id, json!({ "action": "continue" })).await?;
        eprintln!("Going on from its finished results as council {}.", next.id);
        return Ok(Some(next.id));
    }
    let reason = run.hold.as_ref().map(|hold| hold.reason.as_str());
    if let Some(limit) = limit {
        let spend = new_limit(&run, limit)?;
        let now = send(
            client,
            run_id,
            json!({ "action": "set_limit", "spend": spend }),
        )
        .await?;
        if now.hold.is_none() {
            return Ok(Some(now.id));
        }
    }
    match reason {
        Some("plan_approval") => anyhow::bail!(
            "{}The council waits for you to approve its plan: agi council approve {run_id}",
            if limit.is_some() {
                "The new limit is set. "
            } else {
                ""
            }
        ),
        Some("spend_limit") if limit.is_none() => {
            anyhow::bail!(run
                .hold
                .as_ref()
                .map(|hold| render::hold(&run, hold))
                .unwrap_or_default())
        }
        _ => {
            send(client, run_id, json!({ "action": "resume" })).await?;
        }
    }
    Ok(Some(run_id.to_string()))
}

/// Whether a new answer may take the place of the one in the chat.
fn replaces_answer(yes: bool) -> anyhow::Result<bool> {
    match crate::resolve_destructive_decision(yes, crate::interactive::can_prompt()) {
        DestructiveDecision::Proceed => Ok(true),
        DestructiveDecision::Refuse => anyhow::bail!(
            "The council was not continued: this run cannot ask first. It uses more, and a new answer replaces the one in the chat for good. Re-run with --yes to go on."
        ),
        DestructiveDecision::Prompt => Ok(crate::output::confirm(CONTINUE_QUESTION, false)),
    }
}

/// The new limit in the unit the council's own is stated in.
fn new_limit(run: &Run, value: f64) -> anyhow::Result<Value> {
    if !value.is_finite() || value <= 0.0 {
        anyhow::bail!("--limit takes a number above zero.");
    }
    let unit = match (run.limit.credits, run.limit.plan_percent) {
        (Some(_), _) => "credits",
        (None, Some(_)) => {
            if !(1.0..=100.0).contains(&value) {
                anyhow::bail!(
                    "This council's limit is a share of your week: --limit takes 1 to 100."
                );
            }
            "plan_percent"
        }
        (None, None) => anyhow::bail!(
            "This council's limit is not available right now, so it cannot be raised. Try again."
        ),
    };
    Ok(json!({ "unit": unit, "value": value }))
}

async fn stop(
    client: &CloudClient,
    run_id: &str,
    yes: bool,
    mode: StructuredOutput,
) -> anyhow::Result<i32> {
    match crate::resolve_destructive_decision(yes, crate::interactive::can_prompt()) {
        DestructiveDecision::Proceed => {}
        DestructiveDecision::Refuse => anyhow::bail!(
            "The council was not stopped: this run cannot ask first. Answers still being written would stay unfinished and no final answer written. Re-run with --yes to stop it."
        ),
        DestructiveDecision::Prompt => {
            if !crate::output::confirm(STOP_QUESTION, false) {
                eprintln!("The council goes on.");
                return Ok(0);
            }
        }
    }
    let run = send(client, run_id, json!({ "action": "cancel" })).await?;
    if mode != StructuredOutput::Text {
        crate::print_structured(
            &json!({ "ok": true, "url": run_url(client, &run), "run": run.raw }),
            mode,
        )?;
        return Ok(0);
    }
    println!("{}", stopped(&run));
    Ok(0)
}

fn stopped(run: &Run) -> String {
    match run.outcome.as_deref() {
        Some("cancelled") => "Stopped the council.".to_string(),
        Some(_) => format!(
            "This council had already ended. Its answer: agi council follow {}",
            run.id
        ),
        None => "The council is stopping. It starts no new work.".to_string(),
    }
}

#[cfg(test)]
#[path = "command_tests.rs"]
mod tests;
