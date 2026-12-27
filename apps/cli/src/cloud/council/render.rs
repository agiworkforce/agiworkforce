//! What a person reads of a council in the terminal, in the words the web app
//! uses (`apps/web/features/council/lib/council-copy.ts`). A word this build
//! does not know is shown as the server sent it.

use std::collections::HashMap;

use super::wire::{Agent, Amount, EstimateReply, Hold, Overview, Run};
use crate::terminal_text::{sanitize_single_line, sanitize_terminal_text};

const NOT_AVAILABLE: &str = "not available";
const HIGH_COST: &str = "Very high cost: several models work on this one request, so it uses far more than a normal message.";
const STAGES: [(&str, &str); 8] = [
    ("plan", "Planning"),
    ("challenge", "Testing the plan"),
    ("work", "Researching and preparing"),
    ("respond", "Answering independently"),
    ("review", "Reviewing the answers"),
    ("revise", "Improving the answers"),
    ("decide", "Writing the final answer"),
    ("verify", "Checking the answer"),
];
/// The new limit offered where a council stopped at its own, as the web app offers it.
const RAISE_FACTOR: f64 = 1.5;
const WHOLE_WEEK: f64 = 100.0;

fn line(text: &str) -> String {
    sanitize_single_line(text).trim().to_string()
}

fn block(text: &str, indent: &str) -> String {
    sanitize_terminal_text(text)
        .trim()
        .lines()
        .map(|row| format!("{indent}{row}"))
        .collect::<Vec<_>>()
        .join("\n")
}

/// The amount in its payer's unit, and never in money. None when it is not stated.
pub fn amount(amount: Amount) -> Option<String> {
    let week = amount.plan_percent.map(|percent| {
        if percent < 1.0 {
            "under 1% of your week".to_string()
        } else {
            format!("{}% of your week", percent.floor())
        }
    });
    let credits = amount.credits.map(crate::cost_ledger::format_credits);
    match (week, credits) {
        (Some(week), Some(credits)) => Some(format!("{week} and {credits}")),
        (week, credits) => week.or(credits),
    }
}

fn amount_or_unavailable(value: Amount) -> String {
    amount(value).unwrap_or_else(|| NOT_AVAILABLE.to_string())
}

pub fn unavailable(overview: &Overview) -> String {
    overview
        .unavailable
        .as_ref()
        .map(|reason| line(&reason.message))
        .filter(|message| !message.is_empty())
        .unwrap_or_else(|| "Council is not available for this account.".to_string())
}

/// Who takes part, what it usually uses and where it stops.
pub fn setup(name: &str, reply: &EstimateReply) -> String {
    let mut lines = vec![line(name)];
    let seats: Vec<(String, String)> = reply
        .seats
        .iter()
        .map(|seat| {
            let own = line(&seat.name);
            let name = if own.is_empty() {
                line(&seat.role_label)
            } else {
                own
            };
            let model = seat
                .model_name
                .as_deref()
                .map_or_else(|| "no model available".to_string(), line);
            let state = match &seat.issue {
                Some(issue) => {
                    let instead = issue
                        .suggested_model_name
                        .as_deref()
                        .map(|model| format!(" It could use {} instead.", line(model)))
                        .unwrap_or_default();
                    format!("{model}. {}{instead}", line(&issue.message))
                }
                None => model,
            };
            (name, state)
        })
        .collect();
    let width = seats
        .iter()
        .map(|(name, _)| name.chars().count())
        .max()
        .unwrap_or(0);
    lines.extend(
        seats
            .iter()
            .map(|(name, model)| format!("  {name:<width$}  {model}")),
    );
    lines.push(String::new());
    lines.push(HIGH_COST.to_string());
    lines.extend(estimated_use(reply));
    lines.join("\n")
}

fn estimated_use(reply: &EstimateReply) -> Vec<String> {
    let estimate = &reply.estimate;
    let (typical, ceiling) = if estimate.priced {
        (estimate.typical, estimate.ceiling)
    } else {
        (Amount::default(), Amount::default())
    };
    let mut lines = vec![
        format!("  Usually: {}", amount_or_unavailable(typical)),
        format!(
            "  At most, then it stops: {}",
            amount_or_unavailable(ceiling)
        ),
    ];
    if !estimate.priced {
        lines.push("  The estimate is unavailable because a model here has no price.".to_string());
    }
    if let Some(shortfall) = estimate.shortfall.as_deref().map(line) {
        if reply.ready && !shortfall.is_empty() {
            lines.push(format!("  {shortfall}"));
        }
    }
    lines
}

/// Why the server would refuse to start this council as it is.
pub fn not_ready(reply: &EstimateReply) -> String {
    match reply.estimate.shortfall.as_deref().map(line) {
        Some(problem) if !problem.is_empty() => format!("This council cannot start. {problem}"),
        _ => "This council cannot start as it is set up. Change it in Council on the web."
            .to_string(),
    }
}

fn agent_status(status: &str) -> String {
    match status {
        "waiting" => "waiting",
        "working" => "working",
        "paused" => "paused",
        "done" => "done",
        "failed" => "failed",
        "cancelled" => "stopped",
        other => return line(other),
    }
    .to_string()
}

fn stage(name: &str) -> String {
    match STAGES.iter().position(|(stage, _)| *stage == name) {
        Some(at) => format!("{} (step {} of {})", STAGES[at].1, at + 1, STAGES.len()),
        None => line(name),
    }
}

fn asked(what: &str) -> String {
    match what {
        "pause" => "Pauses once the running work is done.".to_string(),
        "finish" => "Finishes once the running work is done.".to_string(),
        "stop" => "Stopping.".to_string(),
        other => line(other),
    }
}

fn agent_line(agent: &Agent) -> String {
    let model = match agent.replaced_model_name.as_deref() {
        Some(replaced) => format!("{} in place of {}", line(&agent.model_name), line(replaced)),
        None => line(&agent.model_name),
    };
    format!(
        "  {} ({model}): {}",
        line(&agent.name),
        agent_status(&agent.status)
    )
}

/// Says each change of stage, of an agent and of what the person asked once.
#[derive(Default)]
pub struct Progress {
    stage: Option<String>,
    asked: Option<String>,
    agents: HashMap<String, String>,
}

impl Progress {
    pub fn changes(&mut self, run: &Run) -> Vec<String> {
        let first = self.stage.is_none();
        // Following a council that had already ended goes straight to its answer.
        if first && run.outcome.is_some() {
            return Vec::new();
        }
        let mut lines = Vec::new();
        if self.stage.as_deref() != Some(run.stage.as_str()) {
            if !run.stage.is_empty() && run.stage != "done" {
                lines.push(stage(&run.stage));
            }
            self.stage = Some(run.stage.clone());
        }
        for agent in &run.agents {
            let before = self.agents.insert(agent.id.clone(), agent.status.clone());
            // Everybody waits at the start, and the setup already named them.
            let news = match &before {
                Some(before) => *before != agent.status,
                None => !first || agent.status != "waiting",
            };
            if news {
                lines.push(agent_line(agent));
            }
        }
        if self.asked != run.asked {
            lines.extend(run.asked.as_deref().map(asked));
            self.asked = run.asked.clone();
        }
        lines
    }
}

fn outcome(name: &str) -> String {
    match name {
        "completed" => "Finished",
        "partial" => "Finished with gaps",
        "failed" => "Could not finish",
        "cancelled" => "Stopped",
        other => return line(other),
    }
    .to_string()
}

fn listed(title: &str, items: Vec<String>) -> Vec<String> {
    if items.is_empty() {
        return Vec::new();
    }
    let mut lines = vec![format!("{title}:")];
    lines.extend(items);
    lines
}

/// An answer's letter, with the model that wrote it beside it.
fn answer_name(run: &Run, label: &str) -> String {
    let author = run
        .agents
        .iter()
        .find(|agent| agent.answer_label.as_deref() == Some(label));
    match author {
        Some(agent) => format!("{} ({})", line(label), line(&agent.model_name)),
        None => line(label),
    }
}

fn open_disagreements(run: &Run) -> Vec<String> {
    run.disagreements
        .iter()
        .filter(|item| item.is_open())
        .flat_map(|item| {
            let positions = item.positions.iter().map(|held| {
                format!(
                    "    {}: {}",
                    answer_name(run, &held.label),
                    line(&held.position)
                )
            });
            std::iter::once(format!("  - {}", line(&item.topic))).chain(positions)
        })
        .collect()
}

fn failed_checks(run: &Run) -> Vec<String> {
    run.checks
        .iter()
        .filter(|check| check.result == "failed")
        .map(|check| {
            let detail = line(&check.detail);
            let claim = line(&check.claim);
            if detail.is_empty() {
                format!("  - {claim}")
            } else {
                format!("  - {claim}: {detail}")
            }
        })
        .collect()
}

fn used(run: &Run) -> String {
    let spent = amount_or_unavailable(run.spent);
    match run.limit_used_percent {
        Some(share) if share > 0.0 && share < 1.0 => format!("{spent}, under 1% of its limit"),
        Some(share) => format!("{spent}, {}% of its limit", share.round()),
        None => spent,
    }
}

/// The short report under the answer: how it ended, what it could not do, what
/// stayed open, what did not hold, and what it used.
pub fn report(run: &Run, url: Option<&str>) -> String {
    let mut lines = vec![format!(
        "Council: {}",
        outcome(run.outcome.as_deref().unwrap_or("not finished"))
    )];
    lines.extend(listed(
        "Limits of this answer",
        run.limitations
            .iter()
            .map(|limitation| format!("  - {}", line(limitation)))
            .collect(),
    ));
    lines.extend(listed("Disagreements still open", open_disagreements(run)));
    lines.extend(listed("Checks that do not hold", failed_checks(run)));
    lines.push(format!("Used: {}", used(run)));
    if run.active_seconds > 0 {
        lines.push(format!(
            "Worked for: {}",
            crate::output::format_duration_ms(run.active_seconds.saturating_mul(1_000))
        ));
    }
    if let Some(url) = url {
        lines.push(format!("Saved in your chats: {url}"));
    }
    if run.can_continue {
        lines.push(format!(
            "Go on from its finished results: agi council resume {}",
            run.id
        ));
    }
    lines.join("\n")
}

/// The answer, or that there is none. A council that was stopped or failed may
/// leave the start of one, which is not passed off as an answer.
pub fn answer_heading(run: &Run) -> Option<&'static str> {
    match (&run.answer, run.outcome.as_deref()) {
        (None, _) => Some("The council wrote no final answer."),
        (Some(_), Some("failed" | "cancelled")) => {
            Some("The final answer was not finished. This is what was written of it:")
        }
        _ => None,
    }
}

fn plan_outline(run: &Run) -> Vec<String> {
    let Some(plan) = &run.plan else {
        return Vec::new();
    };
    let mut lines = vec!["The plan:".to_string()];
    if !plan.approach.trim().is_empty() {
        lines.push(block(&plan.approach, "  "));
    }
    lines.extend(plan.workstreams.iter().map(|stream| {
        let title = line(&stream.title);
        match line(&stream.role) {
            role if role.is_empty() => format!("  - {title}"),
            role => format!("  - {title} ({role})"),
        }
    }));
    lines
}

fn raise_limit(run: &Run) -> Option<String> {
    let (now, most) = match (run.limit.credits, run.limit.plan_percent) {
        (Some(credits), _) => (credits, f64::MAX),
        (None, Some(percent)) => (percent, WHOLE_WEEK),
        (None, None) => return None,
    };
    let next = (now * RAISE_FACTOR).ceil().max(1.0).min(most);
    let unit = if run.limit.credits.is_some() {
        "credits"
    } else {
        "% of your week"
    };
    (next > now).then(|| {
        format!(
            "  Raise the limit, in {unit}: agi council resume {} --limit {next}",
            run.id
        )
    })
}

/// What a held council waits for, and the exact commands that let it go on.
pub fn hold(run: &Run, hold: &Hold) -> String {
    let id = &run.id;
    let message = line(&hold.message);
    let mut lines = vec![if message.is_empty() {
        "The council is waiting for you.".to_string()
    } else {
        message
    }];
    if hold.reason == "plan_approval" {
        lines.extend(plan_outline(run));
    }
    lines.push(format!("Used so far: {}", used(run)));
    if hold.reason == "spend_limit" {
        lines.push(format!("Its limit: {}", amount_or_unavailable(run.limit)));
    }
    lines.push("To go on:".to_string());
    match hold.reason.as_str() {
        "plan_approval" => {
            lines.push(format!(
                "  Approve the plan and start the work: agi council approve {id}"
            ));
        }
        "spend_limit" => {
            lines.extend(raise_limit(run));
            lines.push(format!(
                "  Finish with what is there: agi council finish {id}"
            ));
        }
        _ => lines.push(format!("  Go on with the work: agi council resume {id}")),
    }
    lines.push(format!("  Stop it: agi council stop {id}"));
    lines.join("\n")
}

pub fn attached(characters: usize) -> String {
    format!("Goes along with your question: {characters} characters from standard input.")
}

pub fn may_have_started(chat: &str) -> String {
    format!("The council may have started, so look in its chat before you ask again: {chat}")
}

pub fn keeps_running(run_id: &str) -> String {
    format!(
        "The council keeps running in your account.\n  Follow it: agi council follow {run_id}\n  Stop it: agi council stop {run_id}"
    )
}

#[cfg(test)]
#[path = "render_tests.rs"]
mod tests;
