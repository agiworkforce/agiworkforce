//! Interactive model picker overlay for the AGI Workforce TUI.
//!
//! Triggered by `/model` (no arg). Layout:
//!
//! ```text
//! ┌─ Models  Local · Your key · Managed ────────────────────────────────────────────┐
//! │/ type to filter by name or provider...                                    │
//! │───────────────────────────────────────────────────────────────────────────│
//! │Your key · billed by your provider                                         │
//! │  Anthropic                                                                │
//! │  ● catalog-selected-model        Balanced      200K ctx                   │
//! │    another-catalog-model         Balanced      200K ctx                   │
//! │ Thinking: on · Effort: ◀ Medium ▶   Tab/←→                                │
//! └───────────────────────────────────────────────────────────────────────────┘
//! ```

use ratatui::layout::{Constraint, Direction, Layout, Rect};
use ratatui::style::{Modifier, Style};
use ratatui::text::{Line, Span};
use ratatui::widgets::{Block, Borders, Clear, List, ListItem, Paragraph};

use crate::design_system::{
    capability_for_model, capability_label, provider_display, AccessMode, Effort, ProviderId,
};
use crate::model_catalog::Model;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui::terminal_palette::{ui_accent, ui_muted, ui_surface_style};
use crate::tui::{display_width, pad_to_cols, truncate_cols};

// ---------------------------------------------------------------------------
// Environment-gate stub (Phase A)
// ---------------------------------------------------------------------------

/// Returns true if the named environment is configured and available for use.
///
/// Phase A stub: always returns false, any model with `requires_environment`
/// set is hidden from the picker until the environment is live.
///
/// Phase B: replace this body with a real check against the E2B SDK connection
/// state (or local-runtime presence) passed through from the session context.
fn environment_available(_env: &str) -> bool {
    // Phase B: wire real env signal here.
    false
}

// ---------------------------------------------------------------------------
// Public state
// ---------------------------------------------------------------------------

/// One focusable item in the flat navigation list.
#[derive(Debug, Clone)]
pub enum PickerRow {
    /// Top-level access-mode section header (Local / BYOK / Cloud). This is the
    /// first thing a new user sees, surfacing the AGI value proposition.
    AccessModeHeader { mode: AccessMode },
    /// Provider sub-section header within an access mode.
    ProviderHeader { provider_id: ProviderId },
    /// A selectable model row.
    ModelRow {
        provider_id: ProviderId,
        model: Model,
    },
}

/// All mutable state owned by the host `TuiApp`.
pub struct ModelPickerState {
    /// True while the overlay is visible.
    pub visible: bool,
    /// Current search text (filters both name and provider label).
    pub search: String,
    /// Flat cursor into `rows` (skips provider headers).
    pub cursor: usize,
    /// Whether the search input has keyboard focus (vs. model list).
    pub search_focused: bool,
    /// Effort selection for the currently highlighted model (only shown when
    /// provider `supports_effort == true`).
    pub effort: Effort,
    /// Computed rows; rebuilt on every search change.
    pub rows: Vec<PickerRow>,
    /// Subscription tier resolved once per rebuild (CLI-PICKER-TIER-01).
    ///
    /// Held on the state rather than on each `ModelRow` for two reasons: it is
    /// one global fact, not per-row data; and `read_tier_cache()` touches the
    /// filesystem, so it must not run per render frame.
    pub tier: crate::tier_cache::UserTier,
    /// The gateway stated a plan key the catalog does not name. Every Cloud
    /// row is then locked and the title says so; the plan is not read as Free.
    pub plan_unrecognised: bool,
    /// The access mode the session runs in. A model is offered under each
    /// mode that serves it, so the current marker and the opening cursor sit
    /// on the copy in this mode: the Your key copy of a Managed model is a key
    /// the user may not have.
    pub current_mode: Option<AccessMode>,
}

impl Default for ModelPickerState {
    fn default() -> Self {
        Self {
            visible: false,
            search: String::new(),
            cursor: 0,
            // Search starts focused so the "type to filter..." placeholder is
            // true from the moment the picker opens, typing immediately
            // filters without requiring the user to discover the `/` key
            // first. Up/Down still unfocus search to navigate the list, and
            // `/` remains available to re-focus after that.
            search_focused: true,
            effort: Effort::Medium,
            rows: Vec::new(),
            tier: crate::tier_cache::UserTier::Free,
            plan_unrecognised: false,
            current_mode: None,
        }
    }
}

impl ModelPickerState {
    /// Rebuild `rows` from the catalog, filtered by `search`.
    pub fn rebuild_rows(&mut self, all_models: &[Model]) {
        let query = self.search.to_lowercase();
        self.rows.clear();

        // CLI-PICKER-TIER-01: the picker previously listed every managed-cloud
        // model regardless of sign-in state, presenting cloud access the user
        // did not have. Read the cached tier (sync, no network) and fall back to
        // Free, the fail-closed default the tier cache itself uses for an
        // unknown tier, so a signed-out user sees Cloud rows marked, not
        // silently offered.
        let gateway_tier = crate::models::gateway_models::cached_user_tier();
        self.plan_unrecognised = matches!(gateway_tier, Some(Err(_)));
        self.tier = gateway_tier
            .and_then(Result::ok)
            .or_else(|| crate::tier_cache::read_tier_cache().map(|cached| cached.tier))
            .unwrap_or(crate::tier_cache::UserTier::Free);

        // Group by access mode (Local / BYOK / Cloud) first, then provider,
        // then models. An access mode with no matching models is skipped so the
        // picker never shows an empty section.
        for &mode in AccessMode::ORDER {
            let mut mode_rows: Vec<PickerRow> = Vec::new();

            for &pid in ProviderId::ALL {
                if pid.access_mode() != mode {
                    continue;
                }
                let disp = provider_display(pid);
                let matching: Vec<Model> = all_models
                    .iter()
                    .filter(|m| {
                        let catalog_pid = ProviderId::from_catalog_name(&m.provider);
                        if catalog_pid != Some(pid) {
                            return false;
                        }
                        // Phase A env-gate: skip models whose required environment
                        // is not yet available. All current models have None here,
                        // so this has zero effect on the current picker output.
                        // Phase B replaces environment_available() with a real signal.
                        if let Some(env) = &m.requires_environment {
                            if !environment_available(env) {
                                return false;
                            }
                        }
                        if query.is_empty() {
                            return true;
                        }
                        crate::tui::fuzzy::fuzzy_score(&query, &m.id).is_some()
                            || crate::tui::fuzzy::fuzzy_score(&query, disp.label).is_some()
                            || crate::tui::fuzzy::fuzzy_score(&query, &m.display_name).is_some()
                    })
                    .cloned()
                    .collect();

                if matching.is_empty() {
                    continue;
                }
                let mut families: Vec<(String, Vec<Model>)> = Vec::new();
                for model in matching {
                    let family = agiworkforce_model_registry::model_family(&model.id)
                        .ok()
                        .flatten()
                        .unwrap_or_else(|| model.id.clone());
                    match families.iter_mut().find(|(name, _)| *name == family) {
                        Some((_, members)) => members.push(model),
                        None => families.push((family, vec![model])),
                    }
                }
                let matching: Vec<Model> = families
                    .into_iter()
                    .flat_map(|(_, members)| members)
                    .collect();

                mode_rows.push(PickerRow::ProviderHeader { provider_id: pid });
                for m in matching {
                    mode_rows.push(PickerRow::ModelRow {
                        provider_id: pid,
                        model: m,
                    });
                }
            }

            if mode_rows.is_empty() {
                continue;
            }
            self.rows.push(PickerRow::AccessModeHeader { mode });
            self.rows.append(&mut mode_rows);
        }
    }

    /// True when `row` is a managed-cloud model the active tier cannot route
    /// (CLI-PICKER-TIER-01).
    ///
    /// Locked rows are still listed and still selectable, annotated, not
    /// hidden. Hiding them would misrepresent the catalog, and with no local
    /// runtime discovered the picker could end up empty. Selecting one surfaces
    /// the real entitlement error from the request path instead of pretending
    /// the model was reachable.
    ///
    /// Local and BYOK rows are user-provided access and are never gated here.
    pub fn is_locked(&self, row: &PickerRow) -> bool {
        match row {
            PickerRow::ModelRow { provider_id, model } => {
                provider_id.access_mode() == AccessMode::Cloud
                    && (self.plan_unrecognised
                        || !crate::model_catalog::can_access_model_for_tier(&model.id, &self.tier))
            }
            _ => false,
        }
    }

    /// Return only selectable (non-header) row indices.
    fn selectable_indices(&self) -> Vec<usize> {
        self.rows
            .iter()
            .enumerate()
            .filter_map(|(i, r)| match r {
                PickerRow::ModelRow { .. } => Some(i),
                _ => None,
            })
            .collect()
    }

    /// Move cursor down (skipping headers).
    pub fn cursor_down(&mut self) {
        let sel = self.selectable_indices();
        if sel.is_empty() {
            return;
        }
        // Find next selectable index after current cursor.
        let next = sel
            .iter()
            .find(|&&idx| idx > self.cursor)
            .copied()
            .unwrap_or(sel[0]); // wrap to first
        self.cursor = next;
    }

    /// Move cursor up (skipping headers).
    pub fn cursor_up(&mut self) {
        let sel = self.selectable_indices();
        if sel.is_empty() {
            return;
        }
        let prev = sel
            .iter()
            .rev()
            .find(|&&idx| idx < self.cursor)
            .copied()
            .unwrap_or(*sel.last().unwrap()); // wrap to last
        self.cursor = prev;
    }

    /// Jump cursor to the first selectable row for a given provider.
    pub fn jump_to_provider(&mut self, pid: ProviderId) {
        if let Some(idx) = self.rows.iter().position(|r| match r {
            PickerRow::ModelRow { provider_id, .. } => *provider_id == pid,
            _ => false,
        }) {
            self.cursor = idx;
        }
    }

    /// Return the model under the cursor, if any.
    pub fn selected_model(&self) -> Option<&Model> {
        match self.rows.get(self.cursor) {
            Some(PickerRow::ModelRow { model, .. }) => Some(model),
            _ => {
                // Cursor on a header, return first model below it.
                self.rows[self.cursor..].iter().find_map(|r| match r {
                    PickerRow::ModelRow { model, .. } => Some(model),
                    _ => None,
                })
            }
        }
    }

    /// Provider of the currently highlighted model (for effort bar visibility).
    pub fn selected_provider_id(&self) -> Option<ProviderId> {
        match self.rows.get(self.cursor) {
            Some(PickerRow::ModelRow { provider_id, .. }) => Some(*provider_id),
            _ => None,
        }
    }

    /// True when the effort/thinking selector should be shown: the highlighted
    /// MODEL must actually support reasoning (catalog `supports_reasoning`, from
    /// the SSOT `capabilities.thinking`) AND its provider must expose an effort
    /// knob. Gating on the provider alone wrongly showed the control for
    /// non-reasoning models in an effort-capable provider family.
    pub fn show_effort_bar(&self) -> bool {
        let model_reasons = self.selected_model().is_some_and(|m| m.supports_reasoning);
        let provider_has_effort = self
            .selected_provider_id()
            .map(|pid| provider_display(pid).supports_effort)
            .unwrap_or(false);
        model_reasons && provider_has_effort
    }

    /// Whether `model` under `provider_id` is the session's current model. The
    /// same model listed under another access mode is not.
    fn is_current(&self, provider_id: ProviderId, model: &Model, current_model: &str) -> bool {
        model.id == current_model
            && self
                .current_mode
                .is_none_or(|mode| provider_id.access_mode() == mode)
    }

    /// Reset picker to initial state (keep search, reset cursor).
    pub fn open(&mut self, all_models: &[Model], current_model: &str) {
        self.open_in_mode(all_models, current_model, None);
    }

    /// Open on the current model in the access mode the session runs in. With
    /// no copy of it in that mode, the first copy of the model stands.
    pub fn open_in_mode(
        &mut self,
        all_models: &[Model],
        current_model: &str,
        current_mode: Option<AccessMode>,
    ) {
        self.visible = true;
        self.search.clear();
        // Focused by default so typing immediately filters (see Default impl).
        self.search_focused = true;
        self.effort = Effort::Medium;
        self.current_mode = current_mode;
        self.rebuild_rows(all_models);
        // Pre-select the currently active model, in its own access mode.
        let in_mode = self.rows.iter().position(|row| match row {
            PickerRow::ModelRow { provider_id, model } => {
                self.is_current(*provider_id, model, current_model)
            }
            _ => false,
        });
        let any_mode = || {
            self.rows.iter().position(|row| match row {
                PickerRow::ModelRow { model, .. } => model.id == current_model,
                _ => false,
            })
        };
        if let Some(idx) = in_mode.or_else(any_mode) {
            self.cursor = idx;
        } else {
            // Jump to first selectable.
            self.cursor = self.selectable_indices().into_iter().next().unwrap_or(0);
        }
    }

    /// Close and reset.
    pub fn close(&mut self) {
        self.visible = false;
        self.search.clear();
        self.search_focused = false;
        self.rows.clear();
    }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/// Render the model picker overlay into `frame`.
///
/// `area` is the parent chat area; the picker is rendered as a centred
/// floating overlay.  `current_model` is used to show a bullet on the active
/// model row.
pub fn render(
    frame: &mut ratatui::Frame,
    area: Rect,
    state: &ModelPickerState,
    current_model: &str,
) {
    if !state.visible || state.rows.is_empty() {
        return;
    }

    // ── overlay size ──────────────────────────────────────────────────────────
    let effort_rows: u16 = if state.show_effort_bar() { 2 } else { 0 };
    let max_list_rows: u16 = 18.min(state.rows.len() as u16);
    let popup_height = (4 + max_list_rows + effort_rows).min(area.height.saturating_sub(2));
    let popup_width = 78.min(area.width.saturating_sub(4));

    let popup_area = Rect {
        x: area.x + (area.width.saturating_sub(popup_width)) / 2,
        y: area.y + area.height.saturating_sub(popup_height).saturating_sub(1),
        width: popup_width,
        height: popup_height,
    };

    frame.render_widget(Clear, popup_area);

    // ── outer border ──────────────────────────────────────────────────────────
    // Keep the title short. Long control hints clipped in 80-column terminals.
    let hint_span = Span::styled(" Models ", Style::default().add_modifier(Modifier::BOLD));
    let badge = if state.plan_unrecognised {
        format!(" {} ", crate::tier_cache::PLAN_NOT_RECOGNISED)
    } else {
        format!(
            " {} ",
            [AccessMode::Local, AccessMode::Byok, AccessMode::Cloud]
                .map(AccessMode::trust_word)
                .join(" · ")
        )
    };
    let badge_span = Span::styled(
        badge,
        Style::default().fg(ui_muted()).add_modifier(Modifier::DIM),
    );
    let title_line = Line::from(vec![hint_span, badge_span]);
    let outer_block = Block::default()
        .borders(Borders::ALL)
        .border_style(Style::default().fg(ui_muted()))
        .style(ui_surface_style())
        .title(title_line);
    frame.render_widget(outer_block, popup_area);

    // ── inner layout: search bar | list | effort bar ─────────────────────────
    let inner = Rect {
        x: popup_area.x + 1,
        y: popup_area.y + 1,
        width: popup_area.width.saturating_sub(2),
        height: popup_area.height.saturating_sub(2),
    };

    let mut constraints = vec![
        Constraint::Length(1), // search bar
        Constraint::Length(1), // separator line
        Constraint::Min(3),    // model list
        Constraint::Length(1), // selected model detail
    ];
    if state.show_effort_bar() {
        constraints.push(Constraint::Length(1)); // effort bar
    }

    let chunks = Layout::default()
        .direction(Direction::Vertical)
        .constraints(constraints)
        .split(inner);

    // Search bar
    render_search(frame, chunks[0], state);
    // Divider
    render_divider(frame, chunks[1], popup_area.width.saturating_sub(2));
    // Model list
    render_list(frame, chunks[2], state, current_model);
    render_detail(frame, chunks[3], state);
    // Effort bar (conditional)
    if state.show_effort_bar() {
        render_effort_bar(frame, chunks[4], state);
    }
}

fn render_detail(frame: &mut ratatui::Frame, area: Rect, state: &ModelPickerState) {
    let Some(model) = state.selected_model() else {
        return;
    };
    let text = if facts_unknown(model) {
        format!(" {}", crate::models::named::FACTS_UNKNOWN)
    } else {
        model_detail_text(&model.id, &model.status)
    };
    frame.render_widget(
        Paragraph::new(Line::from(Span::styled(
            sanitize_terminal_text(&text).into_owned(),
            Style::default().fg(ui_muted()),
        ))),
        area,
    );
}

fn facts_unknown(model: &Model) -> bool {
    model.context_window == 0
        && crate::models::provider_from_name(&model.provider)
            .is_some_and(|provider| crate::models::named::facts_unknown(&provider, &model.id))
}

fn model_detail_text(model_id: &str, status: &str) -> String {
    let detail = crate::model_catalog::model_detail(model_id);
    let mut parts = Vec::new();
    if let Some(detail) = &detail {
        if !detail.best_for.is_empty() {
            parts.push(format!(
                "Best for {}",
                detail
                    .best_for
                    .iter()
                    .take(3)
                    .cloned()
                    .collect::<Vec<_>>()
                    .join(", ")
            ));
        }
    }
    let status = detail
        .as_ref()
        .and_then(|detail| detail.status.clone())
        .unwrap_or_else(|| status.to_string());
    if matches!(status.as_str(), "preview" | "beta" | "experimental") {
        parts.push(status.clone());
    }
    match detail.and_then(|detail| detail.deprecation_date) {
        Some(date) => parts.push(format!("deprecated, leaves {date}")),
        None if status == "deprecated" => parts.push("deprecated".to_string()),
        None => {}
    }
    format!(" {}", parts.join(" · "))
}

fn render_search(frame: &mut ratatui::Frame, area: Rect, state: &ModelPickerState) {
    let prompt = if state.search_focused {
        Span::styled(
            "/ ",
            Style::default()
                .fg(ui_accent())
                .add_modifier(Modifier::BOLD),
        )
    } else {
        Span::styled(
            "/ ",
            Style::default().fg(ui_muted()).add_modifier(Modifier::DIM),
        )
    };

    let text_span = if state.search.is_empty() {
        Span::styled(
            "type to filter by name or provider...",
            Style::default()
                .fg(ui_muted())
                .add_modifier(Modifier::ITALIC),
        )
    } else {
        Span::styled(state.search.clone(), Style::default())
    };

    let line = Line::from(vec![prompt, text_span]);
    frame.render_widget(Paragraph::new(line), area);
}

fn render_divider(frame: &mut ratatui::Frame, area: Rect, width: u16) {
    let line = "─".repeat(width as usize);
    frame.render_widget(
        Paragraph::new(Line::from(Span::styled(
            line,
            Style::default().fg(ui_muted()),
        ))),
        area,
    );
}

fn render_list(
    frame: &mut ratatui::Frame,
    area: Rect,
    state: &ModelPickerState,
    current_model: &str,
) {
    let visible_rows = area.height as usize;

    // Compute scroll so the cursor row is always visible.
    let scroll_offset = if state.cursor >= visible_rows {
        state.cursor - visible_rows + 1
    } else {
        0
    };

    let items: Vec<ListItem> = state
        .rows
        .iter()
        .enumerate()
        .skip(scroll_offset)
        .take(visible_rows)
        .map(|(i, row)| match row {
            PickerRow::AccessModeHeader { mode } => {
                // Top-level section: the AGI value proposition, front and centre.
                let text = format!("{} · {}", mode.label(), mode.tagline());
                ListItem::new(text).style(
                    Style::default()
                        .fg(ui_accent())
                        .add_modifier(Modifier::BOLD),
                )
            }
            PickerRow::ProviderHeader { provider_id } => {
                let disp = provider_display(*provider_id);
                let text = format!("  {}", disp.label);
                ListItem::new(text).style(Style::default().add_modifier(Modifier::BOLD))
            }
            PickerRow::ModelRow { provider_id, model } => {
                let locked = state.is_locked(row);
                let is_cursor = i == state.cursor;
                let is_current = state.is_current(*provider_id, model, current_model);

                let bullet = if is_current { "●" } else { " " };
                let tier = capability_for_model(&model.id);
                let unlock;
                let tier_label = if facts_unknown(model) {
                    ""
                } else if locked {
                    unlock = unlock_plan_label(&model.id);
                    unlock.as_str()
                } else {
                    capability_label(tier)
                };
                let ctx = context_window_label(model.context_window);

                let label = if model.display_name.trim().is_empty() {
                    &model.id
                } else {
                    &model.display_name
                };
                let text = format_model_row(
                    area.width,
                    bullet,
                    sanitize_terminal_text(label).as_ref(),
                    tier_label,
                    &ctx,
                );

                let style = if is_cursor {
                    Style::default()
                        .fg(ui_accent())
                        .add_modifier(Modifier::BOLD | Modifier::REVERSED)
                } else if is_current {
                    Style::default()
                        .fg(ui_accent())
                        .add_modifier(Modifier::BOLD)
                } else if locked {
                    // Dim unreachable rows, same visual language the TUI uses
                    // elsewhere for unavailable affordances.
                    Style::default().add_modifier(Modifier::DIM)
                } else {
                    Style::default()
                };

                ListItem::new(text).style(style)
            }
        })
        .collect();

    frame.render_widget(List::new(items), area);
}

fn render_effort_bar(frame: &mut ratatui::Frame, area: Rect, state: &ModelPickerState) {
    let thinking_text = " Thinking: on · ";
    let effort_label = state.effort.label();
    let effort_text = format!("Effort: ◀ {} ▶   Tab/←→", effort_label);

    let line = Line::from(vec![
        Span::styled(
            thinking_text,
            Style::default()
                .fg(ui_muted())
                .add_modifier(Modifier::BOLD | Modifier::DIM),
        ),
        Span::styled(effort_text, Style::default().fg(ui_accent())),
    ]);

    frame.render_widget(Paragraph::new(line), area);
}

const PLAN_UNLOCK_LADDER: [crate::tier_cache::UserTier; 5] = [
    crate::tier_cache::UserTier::Free,
    crate::tier_cache::UserTier::Premium,
    crate::tier_cache::UserTier::Max,
    crate::tier_cache::UserTier::Ultra,
    crate::tier_cache::UserTier::Enterprise,
];

fn unlock_plan_label(model_id: &str) -> String {
    PLAN_UNLOCK_LADDER
        .iter()
        .find(|tier| crate::model_catalog::can_access_model_for_tier(model_id, tier))
        .map(|tier| format!("needs {}", tier.label()))
        .unwrap_or_else(|| "unavailable".to_string())
}

const CTX_COL_WIDTH: usize = 9;

/// A context window the way a person says it: "200K", "1M", "1.1M". Empty when
/// the catalog does not state one. Never "1000K".
fn context_window_label(tokens: usize) -> String {
    const THOUSAND: usize = 1_000;
    const MILLION: usize = 1_000_000;
    if tokens >= MILLION {
        let millions = format!("{:.1}", tokens as f64 / MILLION as f64);
        format!("{}M", millions.trim_end_matches(".0"))
    } else if tokens >= THOUSAND {
        format!("{}K", tokens / THOUSAND)
    } else {
        String::new()
    }
}

fn format_model_row(width: u16, bullet: &str, label: &str, tier_label: &str, ctx: &str) -> String {
    let row_width = width as usize;
    let prefix = format!("  {bullet} ");
    if row_width < 38 {
        return format!(
            "{}{}",
            prefix,
            truncate_cols(label, row_width.saturating_sub(display_width(&prefix)))
        );
    }

    let ctx_col = if ctx.is_empty() {
        " ".repeat(CTX_COL_WIDTH)
    } else {
        format!("{ctx:>5} ctx")
    };
    let suffix = format!("  {} {ctx_col}", pad_to_cols(tier_label, 12));
    let id_width = row_width
        .saturating_sub(display_width(&prefix) + display_width(&suffix))
        .min(34);
    format!("{}{}{}", prefix, pad_to_cols(label, id_width), suffix)
}

// ---------------------------------------------------------------------------
// Key handling (pure state transitions, no I/O)
// ---------------------------------------------------------------------------

/// What the host `TuiApp` should do after a key is handled.
pub enum PickerAction {
    /// Nothing to do.
    Nothing,
    /// Close the picker without selecting.
    Close,
    /// User confirmed a model selection. The host must preserve the selected
    /// provider/access identity when it switches the session.
    Select {
        model_id: String,
        provider_id: ProviderId,
        effort: Option<Effort>,
        banner: String,
    },
    /// Re-focus search bar (returned when the host should handle cursor reset).
    #[allow(dead_code)]
    FocusSearch,
}

/// Handle a crossterm `KeyEvent` while the picker is open.
///
/// Returns the action the host should take.  State mutations happen here;
/// rebuilding `rows` is triggered when `search` changes.
pub fn handle_key(
    state: &mut ModelPickerState,
    key: crossterm::event::KeyEvent,
    all_models: &[Model],
) -> PickerAction {
    use crossterm::event::KeyCode;

    match key.code {
        KeyCode::Esc => {
            state.close();
            PickerAction::Close
        }

        // `/` re-focuses search.
        KeyCode::Char('/') if !state.search_focused => {
            state.search_focused = true;
            PickerAction::Nothing
        }

        // Tab cycles through provider sections.
        KeyCode::Tab => {
            let providers_in_rows: Vec<ProviderId> = state
                .rows
                .iter()
                .filter_map(|r| match r {
                    PickerRow::ProviderHeader { provider_id } => Some(*provider_id),
                    _ => None,
                })
                .collect();
            if !providers_in_rows.is_empty() {
                // Find which provider section the cursor is currently in.
                let current_pid = match state.rows.get(state.cursor) {
                    Some(PickerRow::ModelRow { provider_id, .. }) => Some(*provider_id),
                    Some(PickerRow::ProviderHeader { provider_id }) => Some(*provider_id),
                    Some(PickerRow::AccessModeHeader { .. }) | None => None,
                };
                let next_pid = if let Some(cpid) = current_pid {
                    let pos = providers_in_rows
                        .iter()
                        .position(|p| *p == cpid)
                        .unwrap_or(0);
                    providers_in_rows[(pos + 1) % providers_in_rows.len()]
                } else {
                    providers_in_rows[0]
                };
                state.jump_to_provider(next_pid);
            }
            PickerAction::Nothing
        }

        KeyCode::Up => {
            if state.search_focused {
                state.search_focused = false;
            }
            state.cursor_up();
            PickerAction::Nothing
        }

        KeyCode::Down => {
            if state.search_focused {
                state.search_focused = false;
            }
            state.cursor_down();
            PickerAction::Nothing
        }

        // Left/Right change effort level when provider supports it.
        KeyCode::Left if state.show_effort_bar() && !state.search_focused => {
            state.effort = state.effort.prev();
            PickerAction::Nothing
        }
        KeyCode::Right if state.show_effort_bar() && !state.search_focused => {
            state.effort = state.effort.next();
            PickerAction::Nothing
        }

        KeyCode::Enter => {
            if let Some(model) = state.selected_model() {
                let model_id = model.id.clone();
                let provider_id = state
                    .selected_provider_id()
                    .or_else(|| ProviderId::from_catalog_name(&model.provider))
                    .expect("selectable model rows always have a known provider");
                let effort_opt = if state.show_effort_bar() {
                    Some(state.effort)
                } else {
                    None
                };

                let tier_label = capability_label(capability_for_model(&model_id));
                let effort_str = effort_opt
                    .map(|e| format!(", effort: {}", e.label().to_lowercase()))
                    .unwrap_or_default();
                let banner = format!("Model changed to {} ({tier_label}{effort_str})", model_id);

                state.close();
                PickerAction::Select {
                    model_id,
                    provider_id,
                    effort: effort_opt,
                    banner,
                }
            } else {
                PickerAction::Nothing
            }
        }

        // Search typing.
        KeyCode::Char(c) if state.search_focused => {
            state.search.push(c);
            state.rebuild_rows(all_models);
            // Keep cursor on a valid row after filter changes.
            if state.rows.is_empty() {
                state.cursor = 0;
            } else {
                let sel = state.selectable_indices();
                if !sel.is_empty() && !sel.contains(&state.cursor) {
                    state.cursor = sel[0];
                }
            }
            PickerAction::Nothing
        }

        KeyCode::Backspace if state.search_focused => {
            state.search.pop();
            state.rebuild_rows(all_models);
            let sel = state.selectable_indices();
            if !sel.is_empty() && !sel.contains(&state.cursor) {
                state.cursor = sel[0];
            }
            PickerAction::Nothing
        }

        _ => PickerAction::Nothing,
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_row_names_the_model_and_keeps_its_id_for_the_filter() {
        let mut named: Model = model("fixture-wire-id", "anthropic");
        named.display_name = "Fixture Name".to_string();
        let mut state = ModelPickerState::default();
        state.open(&[named.clone()], "fixture-wire-id");
        let row = state
            .rows
            .iter()
            .find_map(|r| match r {
                PickerRow::ModelRow { model, .. } => Some(model),
                _ => None,
            })
            .expect("a model row");
        assert_eq!(row.display_name, "Fixture Name");
        state.search = "wire-id".to_string();
        state.rebuild_rows(&[named]);
        assert!(state
            .rows
            .iter()
            .any(|r| matches!(r, PickerRow::ModelRow { .. })));
    }

    #[test]
    fn a_million_token_window_reads_1m_never_1000k() {
        assert_eq!(context_window_label(200_000), "200K");
        assert_eq!(context_window_label(1_000_000), "1M");
        assert_eq!(context_window_label(1_500_000), "1.5M");
        assert!(context_window_label(1_050_000).ends_with('M'));
        assert_eq!(context_window_label(0), "");
        let row = format_model_row(70, " ", "fixture-model", "Balanced", "1M");
        assert!(row.ends_with("   1M ctx"), "{row:?}");
        assert!(!row.contains("1000K"), "{row:?}");
        assert_eq!(
            display_width(&row),
            display_width(&format_model_row(
                70,
                " ",
                "fixture-model",
                "Balanced",
                "200K"
            ))
        );
    }

    fn row_at(state: &ModelPickerState) -> (ProviderId, String) {
        match &state.rows[state.cursor] {
            PickerRow::ModelRow { provider_id, model } => (*provider_id, model.id.clone()),
            other => panic!(
                "the cursor is on a header: {:?}",
                std::mem::discriminant(other)
            ),
        }
    }

    /// The same model is listed under Your key and under Managed. Opening on
    /// the first match put a Premium user's cursor and current marker on the
    /// Your key copy, and Enter would have moved them to a key they do not hold.
    #[test]
    fn the_picker_opens_on_the_copy_of_the_current_model_in_the_sessions_access_mode() {
        let models = vec![
            model("fixture-shared-model", "anthropic"),
            model("fixture-shared-model", "agi-cloud"),
        ];
        let mut state = ModelPickerState::default();
        state.open_in_mode(&models, "fixture-shared-model", Some(AccessMode::Cloud));
        let (provider, id) = row_at(&state);
        assert_eq!(provider.access_mode(), AccessMode::Cloud);
        assert_eq!(id, "fixture-shared-model");

        state.open_in_mode(&models, "fixture-shared-model", Some(AccessMode::Byok));
        assert_eq!(row_at(&state).0.access_mode(), AccessMode::Byok);
    }

    #[test]
    fn only_the_copy_in_the_sessions_access_mode_is_marked_current() {
        let models = vec![
            model("fixture-shared-model", "anthropic"),
            model("fixture-shared-model", "agi-cloud"),
        ];
        let mut state = ModelPickerState::default();
        state.open_in_mode(&models, "fixture-shared-model", Some(AccessMode::Cloud));
        let current: Vec<AccessMode> = state
            .rows
            .iter()
            .filter_map(|row| match row {
                PickerRow::ModelRow { provider_id, model }
                    if state.is_current(*provider_id, model, "fixture-shared-model") =>
                {
                    Some(provider_id.access_mode())
                }
                _ => None,
            })
            .collect();
        assert_eq!(current, vec![AccessMode::Cloud]);
    }

    #[test]
    fn a_model_with_no_copy_in_the_sessions_mode_still_opens_on_its_listed_copy() {
        let models = vec![
            model("fixture-shared-model", "anthropic"),
            model("fixture-other-model", "agi-cloud"),
        ];
        let mut state = ModelPickerState::default();
        state.open_in_mode(&models, "fixture-shared-model", Some(AccessMode::Cloud));
        assert_eq!(row_at(&state).1, "fixture-shared-model");
    }

    #[test]
    fn model_rows_use_terminal_columns_for_cjk_ids() {
        let wide = format_model_row(60, "●", "供应商/中文模型版本", "balanced", "128K");
        assert_eq!(display_width(&wide), 60);

        let narrow = format_model_row(20, "●", "供应商/中文模型版本", "balanced", "128K");
        assert!(display_width(&narrow) <= 20);
        assert!(narrow.ends_with('…'));
    }

    #[test]
    fn a_local_row_without_a_context_window_shows_no_context_field() {
        let local = format_model_row(70, " ", "fixture-local-model:latest", "Balanced", "");
        let cloud = format_model_row(70, " ", "fixture-local-model:latest", "Balanced", "128K");

        assert!(!local.contains(','), "dangling separator: {local:?}");
        assert!(!local.contains("ctx"), "{local:?}");
        assert!(local.trim_end().ends_with("Balanced"), "{local:?}");
        assert_eq!(display_width(&local), display_width(&cloud));
        assert!(cloud.ends_with(" 128K ctx"), "{cloud:?}");
    }

    fn model(id: &str, provider: &str) -> Model {
        serde_json::from_str(&format!(
            "{{\"id\":\"{id}\",\"provider\":\"{provider}\",\"display_name\":\"{id}\",\"context_window\":8192,\"max_output_tokens\":4096,\"input_price_per_1m\":0.0,\"output_price_per_1m\":0.0,\"supports_tools\":true,\"supports_vision\":false,\"supports_reasoning\":false}}"
        ))
        .expect("model fixture")
    }

    fn mode_headers(state: &ModelPickerState) -> Vec<AccessMode> {
        state
            .rows
            .iter()
            .filter_map(|r| match r {
                PickerRow::AccessModeHeader { mode } => Some(*mode),
                _ => None,
            })
            .collect()
    }

    fn model_with_reasoning(id: &str, provider: &str, reasoning: bool) -> Model {
        serde_json::from_str(&format!(
            "{{\"id\":\"{id}\",\"provider\":\"{provider}\",\"display_name\":\"{id}\",\"context_window\":8192,\"max_output_tokens\":4096,\"input_price_per_1m\":0.0,\"output_price_per_1m\":0.0,\"supports_tools\":true,\"supports_vision\":false,\"supports_reasoning\":{reasoning}}}"
        ))
        .expect("model fixture")
    }

    #[test]
    fn effort_bar_depends_on_model_reasoning_not_just_provider() {
        // The Anthropic provider exposes an effort knob, but the bar must follow
        // the highlighted MODEL's reasoning capability, not its provider.
        //
        // Synthetic ids on purpose: the pair only has to differ in the
        // `supports_reasoning` flag, and naming real models tied this test to
        // whichever ones happened to have opposite capabilities, it broke when
        // Haiku 4.5 was retired and every Anthropic model reasoned.
        let models = vec![
            model_with_reasoning("fixture-no-reasoning", "anthropic", false),
            model_with_reasoning("fixture-reasoning", "anthropic", true),
        ];
        let mut picker = ModelPickerState::default();
        picker.open(&models, "fixture-no-reasoning");
        assert!(
            !picker.show_effort_bar(),
            "a non-reasoning model must not show the effort bar"
        );
        picker.open(&models, "fixture-reasoning");
        assert!(
            picker.show_effort_bar(),
            "a reasoning model must show the effort bar"
        );
    }

    #[test]
    fn provider_access_modes_classify_correctly() {
        assert_eq!(ProviderId::Ollama.access_mode(), AccessMode::Local);
        assert_eq!(ProviderId::LMStudio.access_mode(), AccessMode::Local);
        assert_eq!(
            ProviderId::CustomOpenAICompatible.access_mode(),
            AccessMode::Local
        );
        assert_eq!(ProviderId::Anthropic.access_mode(), AccessMode::Byok);
        assert_eq!(ProviderId::OpenAI.access_mode(), AccessMode::Byok);
        assert_eq!(ProviderId::DeepSeek.access_mode(), AccessMode::Byok);
        assert_eq!(ProviderId::AGICloud.access_mode(), AccessMode::Cloud);
    }

    #[test]
    fn models_a_provider_lists_for_your_key_stand_under_your_key_with_what_is_not_known() {
        for (key, label) in [("nvidia", "NVIDIA NIM"), ("ollama-cloud", "Ollama Cloud")] {
            let listed = crate::models::named::unknown_model_of(key, "vendor/model-x").expect(key);
            let mut state = ModelPickerState::default();
            state.open(&[listed], "");
            assert_eq!(mode_headers(&state), vec![AccessMode::Byok], "{key}");
            state.cursor_down();
            let backend = ratatui::backend::TestBackend::new(90, 20);
            let mut terminal = ratatui::Terminal::new(backend).expect("terminal");
            terminal
                .draw(|frame| render(frame, frame.area(), &state, ""))
                .expect("draw");
            let shown = terminal.backend().to_string();
            assert!(shown.contains(label), "{shown}");
            assert!(shown.contains("vendor/model-x"), "{shown}");
            assert!(
                shown.contains(crate::models::named::FACTS_UNKNOWN),
                "{shown}"
            );
            assert!(!shown.contains("Balanced"), "{shown}");
        }
    }

    #[test]
    fn rebuild_lists_openrouter_models_under_byok() {
        // Mirrors the live path: catalog models + OpenRouter models (as
        // openrouter_models::load_cached_models() produces, provider="openrouter").
        let models = vec![
            model("fixture-anthropic-model", "anthropic"),
            model("fixture-openrouter-model-a", "openrouter"),
            model("fixture-openrouter-model", "openrouter"),
        ];
        let mut state = ModelPickerState::default();
        state.rebuild_rows(&models);

        // OpenRouter is a BYOK provider, it must get its own provider section.
        let has_openrouter_header = state.rows.iter().any(|r| {
            matches!(r, PickerRow::ProviderHeader { provider_id } if *provider_id == ProviderId::OpenRouter)
        });
        assert!(
            has_openrouter_header,
            "picker should list an OpenRouter provider section under BYOK"
        );

        // ...with its models selectable.
        let openrouter_models: Vec<&str> = state
            .rows
            .iter()
            .filter_map(|r| match r {
                PickerRow::ModelRow {
                    provider_id: ProviderId::OpenRouter,
                    model,
                    ..
                } => Some(model.id.as_str()),
                _ => None,
            })
            .collect();
        assert!(openrouter_models.contains(&"fixture-openrouter-model-a"));
        assert!(openrouter_models.contains(&"fixture-openrouter-model"));
    }

    #[test]
    fn rebuild_groups_by_access_mode_local_first() {
        let models = vec![
            model("fixture-anthropic-model", "anthropic"), // BYOK
            model("fixture-local-model", "ollama"),        // Local
            model("fixture-cloud-model", "agi-cloud"),     // Cloud
        ];
        let mut state = ModelPickerState::default();
        state.rebuild_rows(&models);

        assert_eq!(
            mode_headers(&state),
            vec![AccessMode::Local, AccessMode::Byok, AccessMode::Cloud]
        );
        assert!(matches!(
            state.rows.first(),
            Some(PickerRow::AccessModeHeader {
                mode: AccessMode::Local
            })
        ));
    }

    #[test]
    fn cloud_selection_preserves_managed_provider_identity() {
        let models = vec![model("fixture-managed-model", "agi-cloud")];
        let mut state = ModelPickerState::default();
        state.open(&models, "");

        let action = handle_key(
            &mut state,
            crossterm::event::KeyEvent::new(
                crossterm::event::KeyCode::Enter,
                crossterm::event::KeyModifiers::NONE,
            ),
            &models,
        );
        assert!(matches!(
            action,
            PickerAction::Select {
                provider_id: ProviderId::AGICloud,
                ref model_id,
                ..
            } if model_id == "fixture-managed-model"
        ));
    }

    #[test]
    fn empty_access_mode_is_skipped() {
        let models = vec![model("fixture-anthropic-model", "anthropic")];
        let mut state = ModelPickerState::default();
        state.rebuild_rows(&models);
        assert_eq!(mode_headers(&state), vec![AccessMode::Byok]);
    }

    /// Build a model fixture with an explicit `requiresEnvironment` value.
    fn model_env_gated(id: &str, provider: &str, env: &str) -> Model {
        serde_json::from_str(&format!(
            "{{\"id\":\"{id}\",\"provider\":\"{provider}\",\"display_name\":\"{id}\",\
             \"context_window\":8192,\"max_output_tokens\":4096,\"input_price_per_1m\":0.0,\
             \"output_price_per_1m\":0.0,\"supports_tools\":true,\"supports_vision\":false,\
             \"supports_reasoning\":false,\"requiresEnvironment\":\"{env}\"}}"
        ))
        .expect("env-gated model fixture")
    }

    /// (a) Models with `requires_environment = None` are unaffected by the gate.
    ///     Existing catalog behavior: all models pass through rebuild_rows() unchanged.
    #[test]
    fn env_gate_none_models_unaffected() {
        let models = vec![
            model("fixture-anthropic-model", "anthropic"),
            model("fixture-picker-model", "openai"),
        ];
        let mut state = ModelPickerState::default();
        state.rebuild_rows(&models);

        let model_ids: Vec<&str> = state
            .rows
            .iter()
            .filter_map(|r| match r {
                PickerRow::ModelRow { model, .. } => Some(model.id.as_str()),
                _ => None,
            })
            .collect();

        assert!(
            model_ids.contains(&"fixture-anthropic-model"),
            "None-gated fixture model must appear in picker"
        );
        assert!(
            model_ids.contains(&"fixture-picker-model"),
            "None-gated model fixture-picker-model must appear in picker"
        );
    }

    /// (b) A model with `requires_environment = Some("e2b")` is filtered out
    ///     when `environment_available` returns false (Phase A stub).
    ///     A sibling model on the same provider without the gate must still appear.
    #[test]
    fn env_gate_e2b_model_filtered_when_unavailable() {
        let models = vec![
            model("fixture-ungated-model", "anthropic"), // no env gate, must appear
            model_env_gated("fixture-e2b-model", "anthropic", "e2b"), // e2b gate, must be hidden
        ];
        let mut state = ModelPickerState::default();
        state.rebuild_rows(&models);

        let model_ids: Vec<&str> = state
            .rows
            .iter()
            .filter_map(|r| match r {
                PickerRow::ModelRow { model, .. } => Some(model.id.as_str()),
                _ => None,
            })
            .collect();

        assert!(
            model_ids.contains(&"fixture-ungated-model"),
            "Ungated fixture model must appear in picker even when sibling is gated"
        );
        assert!(
            !model_ids.contains(&"fixture-e2b-model"),
            "e2b-gated fixture model must be hidden in Phase A (env unavailable)"
        );
    }

    /// CLI-PICKER-TIER-01. The picker listed every managed-cloud model
    /// regardless of sign-in state. Cloud rows the active tier cannot route are
    /// now marked `locked`, but still listed, and Local/BYOK rows are never
    /// gated, so the picker cannot end up empty.
    ///
    /// These assert the invariants that hold for ANY cached tier, since the
    /// tier is read from the user's real cache and a test cannot set it.
    #[test]
    fn local_and_byok_rows_are_never_tier_locked() {
        let models = vec![
            model("fixture-local-model", "ollama"),
            model("fixture-anthropic-model", "anthropic"),
        ];
        let mut state = ModelPickerState::default();
        state.rebuild_rows(&models);

        for row in &state.rows {
            if let PickerRow::ModelRow {
                provider_id, model, ..
            } = row
            {
                if provider_id.access_mode() != AccessMode::Cloud {
                    assert!(
                        !state.is_locked(row),
                        "{} is {:?}, not Cloud, subscription tier must never gate it",
                        model.id,
                        provider_id.access_mode()
                    );
                }
            }
        }
    }

    #[test]
    fn tier_gate_marks_rows_without_removing_them() {
        // Every model supplied must still be present as a row: the gate
        // annotates, it does not filter. Removal could empty the picker when no
        // local runtime is discovered.
        let models = vec![
            model("fixture-local-model", "ollama"),
            model("fixture-anthropic-model", "anthropic"),
        ];
        let mut state = ModelPickerState::default();
        state.rebuild_rows(&models);

        let model_ids: Vec<&str> = state
            .rows
            .iter()
            .filter_map(|r| match r {
                PickerRow::ModelRow { model, .. } => Some(model.id.as_str()),
                _ => None,
            })
            .collect();

        assert!(model_ids.contains(&"fixture-local-model"));
        assert!(model_ids.contains(&"fixture-anthropic-model"));
        assert!(
            !state.selectable_indices().is_empty(),
            "picker must never be empty, locked rows stay selectable"
        );
    }

    /// The CLI composes the model roster with the Premium-or-higher developer
    /// surface gate. Free and BYOK therefore reach no managed model.
    #[test]
    fn free_and_byok_tiers_reach_no_managed_cloud_model() {
        use crate::model_catalog::can_access_model_for_tier;
        use crate::tier_cache::UserTier;

        for economy_id in crate::model_catalog::tier_allowed_models("economy") {
            assert!(
                !can_access_model_for_tier(&economy_id, &UserTier::Free),
                "Free must not reach managed-cloud model {economy_id}"
            );
            assert!(
                !can_access_model_for_tier(&economy_id, &UserTier::Byok),
                "BYOK must not reach managed-cloud model {economy_id}"
            );
        }
    }

    /// Team inherits the Premium roster. Flagships stay Max/Ultra/Enterprise.
    #[test]
    fn team_uses_the_premium_roster_and_ultra_reaches_flagships() {
        use crate::model_catalog::can_access_model_for_tier;
        use crate::tier_cache::UserTier;

        for premium_id in crate::model_catalog::tier_allowed_models("premium_additions") {
            assert!(
                can_access_model_for_tier(&premium_id, &UserTier::Team),
                "Team must reach Premium model {premium_id}"
            );
        }

        for flagship_id in crate::model_catalog::tier_allowed_models("flagship_additions") {
            assert!(
                !can_access_model_for_tier(&flagship_id, &UserTier::Premium),
                "Premium must not reach flagship model {flagship_id}"
            );
            assert!(
                can_access_model_for_tier(&flagship_id, &UserTier::Max),
                "Max must reach flagship model {flagship_id}"
            );
            assert!(
                can_access_model_for_tier(&flagship_id, &UserTier::Ultra),
                "Ultra must reach flagship model {flagship_id}"
            );
            assert!(
                !can_access_model_for_tier(&flagship_id, &UserTier::Team),
                "Team must not silently inherit individual Max flagship access for {flagship_id}"
            );
        }
    }

    #[test]
    fn headers_are_not_selectable_and_cursor_lands_on_models() {
        let models = vec![
            model("fixture-local-model", "ollama"),
            model("fixture-anthropic-model", "anthropic"),
        ];
        let mut state = ModelPickerState::default();
        state.rebuild_rows(&models);

        for idx in state.selectable_indices() {
            assert!(matches!(state.rows[idx], PickerRow::ModelRow { .. }));
        }
        // Navigation skips both header kinds.
        state.cursor = state.selectable_indices()[0];
        state.cursor_down();
        assert!(matches!(
            state.rows[state.cursor],
            PickerRow::ModelRow { .. }
        ));
    }
}
