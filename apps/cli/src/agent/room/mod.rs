//! How much the session's model holds, and making room in it.
//!
//! The catalog states the window of the models it lists. A model on this
//! machine holds what its server loaded it with, which only the server knows.

use agiworkforce_agent_core::context::{
    compact_context, compact_running_turn, context_budget, estimate_context_tokens,
    estimate_text_tokens, starts_a_turn, ContextBudget, ContextCompactionConfig,
    ContextCompactionResult, ContextUsageAnchor, RunningTurn, RunningTurnCompaction,
};
use agiworkforce_protocol::agent_events::LocalContextState;
use colored::Colorize;

use super::chat::CliContextSummarizer;
use super::{provider_privacy_mode, AgentSession, PrivacyMode};
use crate::config::CliConfig;
use crate::cost_ledger::CompletionUsage;
use crate::errors::{grouped, CliError, LocalContext, LocalOverflow};
use crate::hooks;
use crate::local_models::LoadedContext;
use crate::models::{self, ContentBlock, Message, MessageContent, ToolDefinition};
use crate::tui::app_event::{NoticeLevel, TuiAppEvent};

/// Below this the system prompt and the tools leave a coding chat too little
/// to work with, so the person is told once.
const SMALL_WINDOW_TOKENS: usize = 16_384;
const MAX_CARRIED_TODO_CHARS: usize = 4_000;
/// Messages kept word for word after a server refused the request for length.
const RECENT_AFTER_REFUSAL: usize = 2;
const LEAST_TOOL_OUTPUT_TOKENS: usize = 250;

/// What a local server last said it holds for the session's model.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct LocalWindow {
    provider: &'static str,
    model: String,
    held: Held,
    /// The most the model could be loaded with, when the server said so.
    most: Option<usize>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Held {
    Loaded(usize),
    /// The server has since unloaded the model. The next request loads it
    /// again, most often with as much as before.
    BeforeUnloading(usize),
    /// The server was asked and did not say.
    Unstated,
}

/// What one request may hold and when to make room for it.
#[derive(Debug, Clone)]
pub(super) struct RequestPlan {
    compaction: ContextCompactionConfig,
    anchor: Option<ContextUsageAnchor>,
}

impl RequestPlan {
    pub(super) fn budget(&self, messages: &[Message]) -> ContextBudget {
        context_budget(
            messages,
            self.compaction.context_window_tokens,
            self.compaction.reserved_output_tokens,
            self.anchor,
        )
    }

    /// Hold the request to `tokens` of input, for a server that showed it
    /// takes less than was thought.
    pub(super) fn limited_to(mut self, tokens: usize) -> Self {
        self.compaction.context_window_tokens = self
            .compaction
            .context_window_tokens
            .min(tokens.saturating_add(self.compaction.reserved_output_tokens));
        self
    }

    /// Summarize now, down to half, whatever the budget says.
    pub(super) fn after_refusal(mut self) -> Self {
        self.compaction.compaction_fraction = 0.0;
        self.compaction.target_fraction = 0.5;
        self.compaction.preserve_recent_messages = RECENT_AFTER_REFUSAL;
        self
    }
}

/// When room is made.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum RoomFor {
    /// A turn about to start.
    NextTurn,
    /// The next request of the turn whose opening message stands here.
    NextRequest { opening: usize, refused: bool },
}

pub(super) struct RoomMade {
    pub(super) after: ContextBudget,
    pub(super) made: bool,
    pub(super) opening: usize,
    /// Whether steps were summarized, not only their output shortened.
    summarized: bool,
    spent: Option<CompletionUsage>,
}

/// The window the catalog states for `model`.
fn stated_context_window(model: &str) -> Option<usize> {
    crate::model_catalog::find(model)
        .map(|entry| entry.context_window)
        .filter(|window| *window > 0)
}

pub(super) fn tool_definition_tokens(tools: &[ToolDefinition]) -> usize {
    tools
        .iter()
        .map(|tool| {
            estimate_text_tokens(&tool.name)
                + estimate_text_tokens(&tool.description)
                + estimate_text_tokens(&tool.input_schema.to_string())
        })
        .sum()
}

/// The space kept for the reply. A model with a small window would have none
/// left to read with if it kept what a large one does.
fn reserved_for_reply(max_tokens: usize, window: usize, stated_by_catalog: bool) -> usize {
    max_tokens.min(window / if stated_by_catalog { 2 } else { 4 })
}

impl AgentSession {
    fn local_server(&self) -> Option<&'static str> {
        (provider_privacy_mode(&self.provider) == PrivacyMode::Local)
            .then(|| models::provider_name(&self.provider))
            .filter(|name| matches!(*name, "lmstudio" | "ollama"))
    }

    fn local_window_of(&self, server: &str) -> Option<&LocalWindow> {
        self.local_window
            .as_ref()
            .filter(|window| window.provider == server && window.model == self.model)
    }

    /// What the model is loaded with now, not what it was loaded with before.
    fn loaded_local_window(&self) -> Option<usize> {
        match self.local_window_of(self.local_server()?)?.held {
            Held::Loaded(tokens) => Some(tokens),
            Held::BeforeUnloading(_) | Held::Unstated => None,
        }
    }

    /// Why the window shown for a local model may not be the one it has.
    pub(super) fn local_window_doubt(&self) -> Option<&'static str> {
        let server = self.local_server()?;
        match self.local_window_of(server).map(|window| window.held) {
            Some(Held::Loaded(_)) => None,
            Some(Held::BeforeUnloading(_)) => Some(
                "The server has unloaded this model; the limit above is what it was last loaded with.",
            ),
            Some(Held::Unstated) => Some(
                "The server did not say how much this model holds; the limit above is an assumption.",
            ),
            None => Some(
                "How much this model holds is known once its server has loaded it; the limit above is an assumption.",
            ),
        }
    }

    /// The model's window when it is known: what the server loaded a local
    /// model with, or what the catalog states for any other.
    pub(crate) fn known_context_window(&self) -> Option<usize> {
        match self.local_server() {
            Some(server) => match self.local_window_of(server)?.held {
                Held::Loaded(tokens) | Held::BeforeUnloading(tokens) => Some(tokens),
                Held::Unstated => None,
            },
            None => stated_context_window(&self.model),
        }
    }

    /// [`Self::known_context_window`], or the assumption made without it.
    pub(crate) fn context_window(&self) -> usize {
        self.known_context_window().unwrap_or_else(|| {
            if self.local_server().is_some() {
                crate::compaction::DEFAULT_CONTEXT_LIMIT
            } else {
                crate::compaction::context_limit(&self.model)
            }
        })
    }

    pub(crate) fn reserved_for_reply(&self, max_tokens: usize) -> usize {
        reserved_for_reply(
            max_tokens,
            self.context_window(),
            self.local_server().is_none() && stated_context_window(&self.model).is_some(),
        )
    }

    /// Whether the server has yet to say what the model was loaded with.
    pub(super) fn awaits_local_window(&self) -> bool {
        self.local_server().is_some() && self.loaded_local_window().is_none()
    }

    /// Ask the local server what the model is loaded with now. A server that
    /// does not say, or has unloaded the model, leaves what it last said.
    pub(super) async fn refresh_local_window(&mut self, config: &CliConfig) {
        let Some(server) = self.local_server() else {
            self.local_window = None;
            return;
        };
        let answer = crate::local_models::loaded_context(config, server, &self.model).await;
        let last = self.local_window_of(server).cloned();
        let (held, most) = match (answer, last) {
            (LoadedContext::Tokens { loaded, most }, _) => (Held::Loaded(loaded), most),
            (LoadedContext::NotLoaded, Some(last)) => match last.held {
                Held::Loaded(tokens) | Held::BeforeUnloading(tokens) => {
                    (Held::BeforeUnloading(tokens), last.most)
                }
                Held::Unstated => (Held::Unstated, None),
            },
            (LoadedContext::NotLoaded, None) => {
                self.local_window = None;
                return;
            }
            (LoadedContext::Unknown, Some(last)) => (last.held, last.most),
            (LoadedContext::Unknown, None) => (Held::Unstated, None),
        };
        self.local_window = Some(LocalWindow {
            provider: server,
            model: self.model.clone(),
            held,
            most,
        });
        if let Held::Loaded(tokens) = held {
            self.tell_of_a_small_window(tokens);
        }
    }

    /// What is known of the model's context on this machine. `None` for a
    /// model that is not on it.
    fn local_context(&self) -> Option<LocalContext> {
        let server = self.local_server()?;
        Some(LocalContext {
            provider: server.to_string(),
            model: self.model.clone(),
            loaded: self.known_context_window(),
            most: self.local_window_of(server).and_then(|window| window.most),
        })
    }

    fn tell_of_a_small_window(&mut self, tokens: usize) {
        if tokens >= SMALL_WINDOW_TOKENS || self.small_window_told || self.subagent_depth > 0 {
            return;
        }
        let Some(context) = self.local_context() else {
            return;
        };
        self.small_window_told = true;
        let label = crate::design_system::provider_label(&self.provider);
        self.warn_of_local_context(
            format!(
                "{label} loaded {} with {} tokens of context, which is little for this chat.",
                self.model,
                grouped(tokens)
            ),
            &context,
            LocalContextState::Small,
        );
    }

    /// Say that an answer was cut because the local model's context was full.
    pub(super) fn warn_of_a_full_window(&self) {
        let Some(context) = self.local_context() else {
            return;
        };
        let label = crate::design_system::provider_label(&self.provider);
        self.warn_of_local_context(
            match context.loaded {
                Some(tokens) => format!(
                    "The {} tokens of context {label} loaded {} with are full.",
                    grouped(tokens),
                    self.model
                ),
                None => format!("The context {label} loaded {} with is full.", self.model),
            },
            &context,
            LocalContextState::Full,
        );
    }

    /// Warn the person about the running turn, on the terminal and on a
    /// client.
    fn warn_of_local_context(
        &self,
        message: String,
        context: &LocalContext,
        state: LocalContextState,
    ) {
        let detail = context.remedy_text();
        crate::output::print_warn(&format!("{message} {detail}"));
        self.tell_client(TuiAppEvent::Notification {
            level: NoticeLevel::Warn,
            message,
            detail: Some(detail),
            local_context: Some(context.status(state, None)),
        });
    }

    fn tell_client(&self, event: TuiAppEvent) {
        if let Some(sink) = self.on_tool_event.as_ref() {
            (sink.0)(event);
        }
    }

    /// A request that is longer than a local model was loaded for, in words
    /// that name the remedy. `None` for a model that is not on this machine.
    pub(super) fn local_overflow(&self, needed: usize, summarized: bool) -> Option<CliError> {
        Some(CliError::LocalContextOverflow(LocalOverflow {
            context: self.local_context()?,
            needed,
            summarized,
        }))
    }

    /// The refusal for a prompt that alone is more than the model can read.
    pub(super) fn prompt_refusal(&self, config: &CliConfig, prompt: &str) -> Option<anyhow::Error> {
        if self.local_server().is_none() {
            return super::chat::prompt_size_refusal(
                &self.model,
                prompt,
                self.reserved_for_reply(config.default.max_tokens as usize),
            );
        }
        let tokens = estimate_text_tokens(prompt);
        self.loaded_local_window()
            .filter(|window| tokens > *window)
            .and_then(|_| self.local_overflow(tokens, false))
            .map(anyhow::Error::new)
    }

    /// What the next request may hold. The tools go with every request, so
    /// they come off the window instead of scaling with the conversation.
    pub(super) fn request_plan(&self, config: &CliConfig, tool_tokens: usize) -> RequestPlan {
        let window = self.context_window();
        let overhead = tool_tokens.min(window / 2);
        let left = window - overhead;
        let reserved = self
            .reserved_for_reply(config.default.max_tokens as usize)
            .min(left / 2);
        let defaults = ContextCompactionConfig::default();
        RequestPlan {
            compaction: ContextCompactionConfig {
                context_window_tokens: left,
                reserved_output_tokens: reserved,
                max_tool_result_tokens: defaults
                    .max_tool_result_tokens
                    .min(left / 8)
                    .max(LEAST_TOOL_OUTPUT_TOKENS),
                ..defaults
            },
            anchor: self.context_usage_anchor.map(|anchor| ContextUsageAnchor {
                observed_input_tokens: anchor.observed_input_tokens.saturating_sub(overhead).max(1),
                ..anchor
            }),
        }
    }

    /// A summary asked for by the person, which runs whatever the budget says.
    pub(super) fn requested_compaction(&self, config: &CliConfig) -> ContextCompactionConfig {
        ContextCompactionConfig {
            context_window_tokens: self.context_window(),
            reserved_output_tokens: self.reserved_for_reply(config.default.max_tokens as usize),
            compaction_fraction: 0.0,
            target_fraction: 0.50,
            carried_note: self.carried_todos(),
            ..ContextCompactionConfig::default()
        }
    }

    fn carried_todos(&self) -> Option<String> {
        let todos = crate::plan_mode::TodoList::load(&self.runtime_session_id);
        (!todos.is_empty()).then(|| {
            let listed: String = todos
                .render()
                .chars()
                .take(MAX_CARRIED_TODO_CHARS)
                .collect();
            format!("To-do list when this was summarized:\n{listed}")
        })
    }

    /// Record what the provider counted for the request just answered.
    pub(super) fn observe_request(&mut self, input_tokens: usize) {
        if input_tokens > 0 {
            self.context_usage_anchor = Some(ContextUsageAnchor {
                observed_input_tokens: input_tokens,
                estimated_tokens_at_observation: estimate_context_tokens(&self.messages).max(1),
            });
        }
    }

    /// Summarize what `room` allows, with the hooks, the receipts and the
    /// saved transcript every summary gets.
    pub(super) async fn make_room(
        &mut self,
        config: &CliConfig,
        plan: &RequestPlan,
        room: RoomFor,
    ) -> RoomMade {
        let mut plan = plan.clone();
        plan.compaction.carried_note = self.carried_todos();
        let before = plan.budget(&self.messages);
        self.fire_compaction_hook(hooks::HookEvent::PreCompact, "before", &before)
            .await;

        let (compaction, usage) = {
            let summarizer = CliContextSummarizer::new(
                config,
                &self.provider,
                self.managed_origin,
                self.model.as_str(),
            );
            crate::cloud::outside_the_project(async {
                let compaction = self.compaction_for(&plan, room, &summarizer).await;
                (compaction, summarizer.take_usage())
            })
            .await
        };
        let RunningTurnCompaction { result, opening } = compaction;
        let spent = self.record_summary_usage(usage);
        match room {
            RoomFor::NextTurn => self.adopt_compaction(&result, 0),
            RoomFor::NextRequest { opening: from, .. } => {
                self.adopt_running_compaction(&result, from, opening);
            }
        }

        self.announce(&result, room);
        self.fire_compaction_hook(hooks::HookEvent::PostCompact, "after", &result.after)
            .await;
        RoomMade {
            made: result.compacted && result.after.used_tokens < before.used_tokens,
            summarized: result.messages_compacted > 0,
            after: result.after,
            opening,
            spent,
        }
    }

    async fn compaction_for(
        &self,
        plan: &RequestPlan,
        room: RoomFor,
        summarizer: &CliContextSummarizer<'_>,
    ) -> RunningTurnCompaction {
        let summarizer = self.boundary_summarizer(summarizer);
        let RoomFor::NextRequest { opening, refused } = room else {
            let result =
                compact_context(&self.messages, &plan.compaction, plan.anchor, summarizer).await;
            return RunningTurnCompaction { result, opening: 0 };
        };
        let unread_from = self
            .messages
            .iter()
            .rposition(|message| message.role == "assistant")
            .map_or(opening, |answered| answered + 1)
            .max(opening);
        let first = compact_running_turn(
            &self.messages,
            RunningTurn {
                opening,
                unread_from,
            },
            &plan.compaction,
            plan.anchor,
            summarizer,
        )
        .await;
        let enough = if refused {
            first.result.before.target_tokens
        } else {
            first.result.before.usable_input_tokens
        };
        if first.result.after.used_tokens <= enough {
            return first;
        }

        // What the model has not read yet is by itself more than it can take.
        let messages = &first.result.messages;
        let unread = messages
            .iter()
            .skip(first.opening)
            .rev()
            .take_while(|message| message.role != "assistant")
            .map(tool_results_in)
            .sum::<usize>();
        let compaction = ContextCompactionConfig {
            compaction_fraction: 0.0,
            max_tool_result_tokens: (enough / 2 / unread.max(1)).max(LEAST_TOOL_OUTPUT_TOKENS),
            ..plan.compaction.clone()
        };
        let second = compact_running_turn(
            messages,
            RunningTurn {
                opening: first.opening,
                unread_from: messages.len(),
            },
            &compaction,
            plan.anchor,
            summarizer,
        )
        .await;
        RunningTurnCompaction {
            opening: second.opening,
            result: ContextCompactionResult {
                compacted: first.result.compacted || second.result.compacted,
                messages_compacted: first.result.messages_compacted
                    + second.result.messages_compacted,
                before: first.result.before,
                ..second.result
            },
        }
    }

    async fn fire_compaction_hook(
        &self,
        event: hooks::HookEvent,
        moment: &str,
        budget: &ContextBudget,
    ) {
        self.fire_turn_hook(
            event,
            Some(format!(
                "context_usage_{moment}_compact: {}/{} tokens ({}%)",
                budget.used_tokens,
                budget.usable_input_tokens,
                (budget.used_fraction * 100.0) as u32
            )),
        )
        .await;
    }

    fn announce(&self, result: &ContextCompactionResult, room: RoomFor) {
        let outcome = match (result.compacted, result.messages_compacted, room) {
            (false, _, RoomFor::NextTurn) => {
                "Context unchanged, nothing earlier could be summarized"
            }
            (false, _, RoomFor::NextRequest { .. }) => return,
            (true, 0, _) => "Shortened earlier tool output to make room",
            (true, _, _) => "Summarized earlier steps to make room",
        };
        let line = format!(
            "{outcome}: {}/{} tokens ({}%)",
            result.after.used_tokens,
            result.after.usable_input_tokens,
            (result.after.used_fraction * 100.0) as u32
        );
        if !crate::tui::tui_active() {
            eprintln!("  {}", line.dimmed());
        } else if result.compacted && self.subagent_depth == 0 {
            crate::tui::push_tui_notice(line);
        }
        if result.messages_compacted > 0 {
            self.tell_client(TuiAppEvent::ContextCompacted {
                before_tokens: result.before.used_tokens,
                after_tokens: result.after.used_tokens,
            });
        }
    }
}

/// How the running turn stands for making room between its requests.
#[derive(Debug, Default)]
pub(super) struct TurnRoom {
    /// How many messages like the opening one come before it. Its place moves
    /// when rules are added ahead of it; this count does not.
    openings_before: usize,
    /// Usage below which another attempt would find no more than the last.
    retry_at: usize,
    /// The input a server refused in this turn. It takes less than that.
    refused_at: Option<usize>,
    /// Whether this request was already sent again with less in it.
    pub(super) sent_again: bool,
    /// Whether any earlier step was summarized for this turn.
    summarized: bool,
    /// What the summaries of this turn cost. The session's counters have it.
    pub(super) summaries: Vec<CompletionUsage>,
    /// Whether any words of the current answer reached the person.
    pub(super) shown: std::sync::Arc<std::sync::atomic::AtomicBool>,
}

impl TurnRoom {
    /// `made` is the room made before the turn opened.
    pub(super) fn of_turn_opened_by_last(messages: &[Message], made: Option<RoomMade>) -> Self {
        let opening = messages.len().saturating_sub(1);
        Self {
            summarized: made.as_ref().is_some_and(|made| made.summarized),
            summaries: made.and_then(|made| made.spent).into_iter().collect(),
            openings_before: messages[..opening]
                .iter()
                .filter(|message| starts_a_turn(message))
                .count(),
            ..Self::default()
        }
    }

    fn opening(&self, messages: &[Message]) -> Option<usize> {
        messages
            .iter()
            .enumerate()
            .filter(|(_, message)| starts_a_turn(message))
            .nth(self.openings_before)
            .map(|(index, _)| index)
    }

    fn settle(&mut self, messages: &[Message], made: RoomMade) {
        self.summarized |= made.summarized;
        self.summaries.extend(made.spent);
        self.openings_before = messages[..made.opening.min(messages.len())]
            .iter()
            .filter(|message| starts_a_turn(message))
            .count();
        self.retry_at = if made.after.needs_compaction() {
            made.after.used_tokens + made.after.usable_input_tokens / 8
        } else {
            0
        };
    }

    fn plan(
        &self,
        session: &AgentSession,
        config: &CliConfig,
        tools: &[ToolDefinition],
    ) -> RequestPlan {
        let plan = session.request_plan(config, tool_definition_tokens(tools));
        match self.refused_at {
            Some(tokens) => plan.limited_to(tokens),
            None => plan,
        }
    }

    /// Make room for the next request when its budget asks for it.
    pub(super) async fn make_if_needed(
        &mut self,
        session: &mut AgentSession,
        config: &CliConfig,
        tools: &[ToolDefinition],
    ) {
        let plan = self.plan(session, config, tools);
        let used = plan.budget(&session.messages);
        if !used.needs_compaction() || used.used_tokens < self.retry_at {
            return;
        }
        let Some(opening) = self.opening(&session.messages) else {
            return;
        };
        let room = RoomFor::NextRequest {
            opening,
            refused: false,
        };
        let made = session.make_room(config, &plan, room).await;
        self.settle(&session.messages, made);
    }

    /// Make room after the provider refused the request for its length.
    /// Whether there is now less to send.
    pub(super) async fn make_after_refusal(
        &mut self,
        session: &mut AgentSession,
        config: &CliConfig,
        tools: &[ToolDefinition],
    ) -> bool {
        session.refresh_local_window(config).await;
        let plan = self.plan(session, config, tools);
        let refused = plan.budget(&session.messages);
        let limit = refused.used_tokens.min(refused.usable_input_tokens);
        self.refused_at = Some(limit);
        let Some(opening) = self.opening(&session.messages) else {
            return false;
        };
        let room = RoomFor::NextRequest {
            opening,
            refused: true,
        };
        let made = session
            .make_room(config, &plan.limited_to(limit).after_refusal(), room)
            .await;
        let smaller = made.made;
        self.settle(&session.messages, made);
        smaller
    }

    /// What to say of a request that is still too long.
    pub(super) fn still_too_long(
        &self,
        session: &AgentSession,
        config: &CliConfig,
        tools: &[ToolDefinition],
        refusal: anyhow::Error,
    ) -> anyhow::Error {
        let tools = tool_definition_tokens(tools);
        let needed = tools
            + session
                .request_plan(config, tools)
                .budget(&session.messages)
                .used_tokens;
        if let Some(local) = session.local_overflow(needed, self.summarized) {
            return anyhow::Error::new(local);
        }
        // A client learns it from the failure, which it has its own words for.
        crate::output::print_warn(&format!(
            "This request is longer than the model can read at once. {}",
            if self.summarized {
                "Earlier steps were summarized, and it is still too long."
            } else {
                "There was nothing earlier in the chat left to summarize."
            }
        ));
        refusal
    }
}

fn tool_results_in(message: &Message) -> usize {
    match &message.content {
        MessageContent::Text(_) => 0,
        MessageContent::Blocks(blocks) => blocks
            .iter()
            .filter(|block| matches!(block, ContentBlock::ToolResult { .. }))
            .count(),
    }
}

#[cfg(test)]
mod tests;
