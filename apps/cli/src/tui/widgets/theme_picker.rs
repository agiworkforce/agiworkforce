//! Standalone `/theme` picker overlay for the AGI Workforce TUI.
//!
//! Triggered by `/theme` (no arg). Layout:
//!
//! ```text
//! ┌─ Theme ───────────────────────────────────────────────────────────────┐
//! │                                                                      │
//! │   Auto                 Match the terminal background                 │
//! │●  Dark                 Neutral dark background                       │
//! │   Light                Light background for bright terminals         │
//! │   Ansi                 Pure 16-color ANSI compatible                 │
//! │   High Contrast Dark   Maximum contrast for dark terminals           │
//! │   High Contrast Light  Maximum contrast for light terminals          │
//! │   Colorblind           Deuteranopia-friendly status colours          │
//! │                                                                      │
//! │  Preview: High Contrast Dark                                         │
//! │  fn hello() -> &'static str {                                        │
//! │      "world"  // returns a greeting                                  │
//! │  }                                                                   │
//! └──────────────────────────────────────────────────────────────────────┘
//! ```

use ratatui::layout::{Constraint, Direction, Layout, Rect};
use ratatui::style::{Color, Modifier, Style};
use ratatui::text::{Line, Span};
use ratatui::widgets::{Block, Borders, Clear, List, ListItem, Paragraph};

use crate::tui::terminal_palette::{
    terminal_is_light, ui_accent, ui_brand, ui_cloud, ui_muted, ui_on_light, ui_success,
    ui_surface_style, ui_warning,
};

// ---------------------------------------------------------------------------
// Theme definitions
// ---------------------------------------------------------------------------

/// The themes exposed by the picker. `Auto` resolves to Dark or Light from the
/// terminal background; the others map one to one onto a palette index.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ThemeChoice {
    Dark,
    Light,
    Ansi,
    HighContrastDark,
    HighContrastLight,
    Colorblind,
    Auto,
}

impl ThemeChoice {
    pub const ALL: &'static [ThemeChoice] = &[
        ThemeChoice::Auto,
        ThemeChoice::Dark,
        ThemeChoice::Light,
        ThemeChoice::Ansi,
        ThemeChoice::HighContrastDark,
        ThemeChoice::HighContrastLight,
        ThemeChoice::Colorblind,
    ];

    /// Short display name.
    pub fn label(self) -> &'static str {
        match self {
            ThemeChoice::Dark => "Dark",
            ThemeChoice::Light => "Light",
            ThemeChoice::Ansi => "Ansi",
            ThemeChoice::HighContrastDark => "High Contrast Dark",
            ThemeChoice::HighContrastLight => "High Contrast Light",
            ThemeChoice::Colorblind => "Colorblind",
            ThemeChoice::Auto => "Auto",
        }
    }

    /// One-line description shown in the picker.
    pub fn description(self) -> &'static str {
        match self {
            ThemeChoice::Dark => "Neutral dark background",
            ThemeChoice::Light => "Light background for bright terminals",
            ThemeChoice::Ansi => "Pure 16-color ANSI compatible",
            ThemeChoice::HighContrastDark => "Maximum contrast for dark terminals",
            ThemeChoice::HighContrastLight => "Maximum contrast for light terminals",
            ThemeChoice::Colorblind => "Deuteranopia-friendly status colours",
            ThemeChoice::Auto => "Match the terminal background",
        }
    }

    /// The theme a session starts with: the saved choice, else `Auto`, so a
    /// light terminal that never ran `/theme` is not painted with the dark
    /// palette.
    pub fn initial(saved: Option<&str>) -> ThemeChoice {
        saved
            .and_then(ThemeChoice::from_arg)
            .unwrap_or(ThemeChoice::Auto)
    }

    /// Parse from a case-insensitive string (used by `/theme <name>` direct-set).
    pub fn from_arg(s: &str) -> Option<ThemeChoice> {
        match s.to_lowercase().as_str() {
            "dark" => Some(ThemeChoice::Dark),
            "light" => Some(ThemeChoice::Light),
            "ansi" => Some(ThemeChoice::Ansi),
            "high-contrast-dark" | "high_contrast_dark" | "highcontrastdark" => {
                Some(ThemeChoice::HighContrastDark)
            }
            "high-contrast-light" | "high_contrast_light" | "highcontrastlight" => {
                Some(ThemeChoice::HighContrastLight)
            }
            "solarized-dark" | "solarized_dark" | "solarizeddark" => Some(ThemeChoice::Dark),
            "solarized-light" | "solarized_light" | "solarizedlight" => Some(ThemeChoice::Light),
            "colorblind" | "colour-blind" | "color-blind" => Some(ThemeChoice::Colorblind),
            "auto" => Some(ThemeChoice::Auto),
            _ => None,
        }
    }

    /// Stable slug for `/theme <name>` and the `[ui] theme` config key. Inverse
    /// of `from_arg`, so a persisted value always round-trips.
    pub fn slug(self) -> &'static str {
        match self {
            ThemeChoice::Dark => "dark",
            ThemeChoice::Light => "light",
            ThemeChoice::Ansi => "ansi",
            ThemeChoice::HighContrastDark => "high-contrast-dark",
            ThemeChoice::HighContrastLight => "high-contrast-light",
            ThemeChoice::Colorblind => "colorblind",
            ThemeChoice::Auto => "auto",
        }
    }

    /// The concrete theme to paint with: `Auto` becomes Light on a light
    /// terminal background and Dark otherwise.
    pub fn applied(self) -> ThemeChoice {
        match self {
            ThemeChoice::Auto if terminal_is_light() => ThemeChoice::Light,
            ThemeChoice::Auto => ThemeChoice::Dark,
            choice => choice,
        }
    }

    pub fn available() -> String {
        Self::ALL
            .iter()
            .map(|choice| choice.slug())
            .collect::<Vec<_>>()
            .join(" | ")
    }

    /// Accent color used by the picker row highlight for this theme.
    fn accent(self) -> Color {
        match self {
            ThemeChoice::Dark => ui_brand(),
            ThemeChoice::Light => ui_warning(),
            ThemeChoice::Ansi => ui_muted(),
            ThemeChoice::HighContrastDark => ui_accent(),
            ThemeChoice::HighContrastLight => ui_success(),
            ThemeChoice::Colorblind => ui_cloud(),
            ThemeChoice::Auto => ui_accent(),
        }
    }
}

// ---------------------------------------------------------------------------
// Public state
// ---------------------------------------------------------------------------

/// All mutable state owned by the host `TuiApp`.
pub struct ThemePickerState {
    /// True while the overlay is visible.
    pub visible: bool,
    /// Cursor into `ThemeChoice::ALL`.
    pub cursor: usize,
    /// Currently applied theme (shown with bullet).
    pub current: ThemeChoice,
}

impl Default for ThemePickerState {
    fn default() -> Self {
        Self {
            visible: false,
            cursor: 0,
            current: ThemeChoice::Dark,
        }
    }
}

impl ThemePickerState {
    /// Open the picker, pre-selecting `current`.
    pub fn open(&mut self, current: ThemeChoice) {
        self.visible = true;
        self.current = current;
        self.cursor = ThemeChoice::ALL
            .iter()
            .position(|&t| t == current)
            .unwrap_or(0);
    }

    pub fn close(&mut self) {
        self.visible = false;
    }

    pub fn cursor_up(&mut self) {
        if self.cursor == 0 {
            self.cursor = ThemeChoice::ALL.len() - 1;
        } else {
            self.cursor -= 1;
        }
    }

    pub fn cursor_down(&mut self) {
        self.cursor = (self.cursor + 1) % ThemeChoice::ALL.len();
    }

    pub fn selected(&self) -> ThemeChoice {
        ThemeChoice::ALL
            .get(self.cursor)
            .copied()
            .unwrap_or(ThemeChoice::Dark)
    }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PickerAction {
    Nothing,
    Close,
    /// User confirmed a theme selection.
    Select(ThemeChoice),
}

/// Handle a key event while the theme picker is open.
pub fn handle_key(state: &mut ThemePickerState, key: crossterm::event::KeyEvent) -> PickerAction {
    use crossterm::event::KeyCode;
    match key.code {
        KeyCode::Esc => {
            state.close();
            PickerAction::Close
        }
        KeyCode::Up | KeyCode::Char('k') => {
            state.cursor_up();
            PickerAction::Nothing
        }
        KeyCode::Down | KeyCode::Char('j') => {
            state.cursor_down();
            PickerAction::Nothing
        }
        KeyCode::Enter => {
            let choice = state.selected();
            state.close();
            PickerAction::Select(choice)
        }
        _ => PickerAction::Nothing,
    }
}

// ---------------------------------------------------------------------------
// Code preview lines (static, language-agnostic Rust snippet)
// ---------------------------------------------------------------------------

static PREVIEW_LINES: &[&str] = &[
    "  fn hello() -> &'static str {",
    r#"      "world"  // returns a greeting"#,
    "  }",
];

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/// Render the theme picker overlay into `frame`.
///
/// `area` is the parent chat area; the picker is a centred floating overlay.
pub fn render(frame: &mut ratatui::Frame, area: Rect, state: &ThemePickerState) {
    if !state.visible {
        return;
    }

    // border(2) + blank(1) + rows + blank(1) + "Preview:" label(1) + code(3) + blank(1)
    let popup_height: u16 = 6 + ThemeChoice::ALL.len() as u16 + PREVIEW_LINES.len() as u16;
    let popup_width: u16 = 72.min(area.width.saturating_sub(4));

    let popup_area = Rect {
        x: area.x + (area.width.saturating_sub(popup_width)) / 2,
        y: area.y + area.height.saturating_sub(popup_height).saturating_sub(1),
        width: popup_width,
        height: popup_height,
    };

    frame.render_widget(Clear, popup_area);

    let block = Block::default()
        .borders(Borders::ALL)
        .border_style(Style::default().fg(ui_muted()))
        .style(ui_surface_style())
        .title(" Theme ");
    frame.render_widget(block, popup_area);

    let inner = Rect {
        x: popup_area.x + 1,
        y: popup_area.y + 1,
        width: popup_area.width.saturating_sub(2),
        height: popup_area.height.saturating_sub(2),
    };

    // Layout: blank | rows | blank | preview-label | code-lines | blank
    let constraints = [
        Constraint::Length(1),                             // top blank
        Constraint::Length(ThemeChoice::ALL.len() as u16), // theme rows
        Constraint::Length(1),                             // blank
        Constraint::Length(1),                             // "Preview:" label
        Constraint::Length(PREVIEW_LINES.len() as u16),    // 3 code lines
        Constraint::Min(0),                                // remainder
    ];
    let chunks = Layout::default()
        .direction(Direction::Vertical)
        .constraints(constraints)
        .split(inner);

    // ── theme list ───────────────────────────────────────────────────────────
    let items: Vec<ListItem> = ThemeChoice::ALL
        .iter()
        .enumerate()
        .map(|(i, &choice)| {
            let is_cursor = i == state.cursor;
            let is_active = choice == state.current;

            let bullet = if is_active { "●" } else { " " };
            let label = format!(
                "{}  {:<19}  {}",
                bullet,
                choice.label(),
                choice.description(),
            );

            let style = if is_cursor {
                Style::default()
                    .fg(ui_on_light())
                    .bg(choice.accent())
                    .add_modifier(Modifier::BOLD)
            } else if is_active {
                Style::default()
                    .fg(choice.accent())
                    .add_modifier(Modifier::BOLD)
            } else {
                Style::default()
            };

            ListItem::new(Line::from(Span::styled(label, style)))
        })
        .collect();

    frame.render_widget(List::new(items), chunks[1]);

    // ── preview label ─────────────────────────────────────────────────────────
    let current_choice = state.selected();
    let preview_header = Line::from(vec![
        Span::styled("  Preview: ", Style::default().fg(ui_muted())),
        Span::styled(
            current_choice.label(),
            Style::default()
                .fg(current_choice.accent())
                .add_modifier(Modifier::BOLD),
        ),
    ]);
    frame.render_widget(Paragraph::new(preview_header), chunks[3]);

    // ── code preview block ────────────────────────────────────────────────────
    // Color the lines using the accent of the currently-highlighted theme.
    let accent = current_choice.accent();
    let code_lines: Vec<Line> = PREVIEW_LINES
        .iter()
        .map(|&l| Line::from(Span::styled(l, Style::default().fg(accent))))
        .collect();

    frame.render_widget(Paragraph::new(code_lines), chunks[4]);
}

#[cfg(test)]
mod tests {
    use super::*;
    use ratatui::backend::TestBackend;
    use ratatui::layout::Rect;
    use ratatui::Terminal;

    fn draw_picker(state: &ThemePickerState, width: u16, height: u16) -> Terminal<TestBackend> {
        let mut terminal = Terminal::new(TestBackend::new(width, height)).expect("terminal");
        let area = Rect::new(0, 0, width, height);
        terminal.draw(|f| render(f, area, state)).expect("draw");
        terminal
    }

    /// `slug()` is what gets written to `[ui] theme` and read back at startup.
    /// If it ever stops round-tripping through `from_arg`, a persisted theme
    /// silently reverts to Dark on the next launch, which is exactly the bug
    /// this pair was added to fix.
    #[test]
    fn every_theme_slug_round_trips_through_from_arg() {
        for choice in ThemeChoice::ALL {
            let slug = choice.slug();
            assert_eq!(
                ThemeChoice::from_arg(slug),
                Some(*choice),
                "slug {slug:?} did not round-trip"
            );
        }
    }

    /// The config key is user-facing and appears in `/theme <name>` help text,
    /// so the accepted spellings must stay stable.
    #[test]
    fn slugs_are_the_documented_spellings() {
        let slugs: Vec<&str> = ThemeChoice::ALL.iter().map(|c| c.slug()).collect();
        assert_eq!(
            slugs,
            vec![
                "auto",
                "dark",
                "light",
                "ansi",
                "high-contrast-dark",
                "high-contrast-light",
                "colorblind"
            ]
        );
    }

    #[test]
    fn initial_theme_is_auto_when_nothing_is_saved() {
        assert_eq!(ThemeChoice::initial(None), ThemeChoice::Auto);
    }

    #[test]
    fn initial_theme_is_auto_when_the_saved_value_is_unknown() {
        assert_eq!(ThemeChoice::initial(Some("solar")), ThemeChoice::Auto);
    }

    #[test]
    fn initial_theme_keeps_a_saved_choice() {
        assert_eq!(ThemeChoice::initial(Some("dark")), ThemeChoice::Dark);
        assert_eq!(ThemeChoice::initial(Some("Light")), ThemeChoice::Light);
    }

    #[test]
    fn render_theme_picker_snapshot() {
        let mut state = ThemePickerState::default();
        state.open(ThemeChoice::Dark);
        state.cursor_down();
        state.cursor_down();
        state.cursor_down();

        let terminal = draw_picker(&state, 84, 22);
        insta::assert_snapshot!("theme_picker_overlay_baseline", terminal.backend());
    }
}
