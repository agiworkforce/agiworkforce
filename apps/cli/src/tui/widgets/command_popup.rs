//! `CommandPopup`: fuzzy slash-command picker overlay.
//!
//! Char keys append to an inline filter; Backspace removes the last char;
//! ↑↓ navigate the filtered set and Tab fills the composer with the choice, for
//! a command still owed arguments. Enter runs what was typed when it is a
//! command's name or alias, else the row the person moved to, else the one
//! command the typed text begins. A row is marked only when Enter would run it.
//! A space separates the command name from its arguments, fuzzy matching runs
//! on the name token only (text before the first space), and Enter carries any
//! typed arguments through so `/privacy-mode local` fills as typed rather than
//! silently matching nothing.
//! The render shows `/name, description` rows with `❯ ` bolding the cursor row.

use super::interactive::{InteractiveView, KeyAction, SelectionState, ViewAction};
use crate::tui::{display_width, pad_to_cols, truncate_cols};

const POPUP_TITLE: &str = "Commands";
const POPUP_EMPTY: &str = "(no matching commands)";
const POPUP_HINT: &str = "Type to filter   ↑↓ navigate   Enter select   Esc cancel";
const POPUP_HINT_UNDECIDED: &str = "Keep typing, or pick one with ↑↓ or Tab   Esc cancel";

#[derive(Debug, Clone)]
pub struct RegistryCommand {
    /// Canonical slash name, e.g. `"plan"` (rendered as `/plan`).
    pub name: String,
    pub description: String,
    pub aliases: Vec<String>,
    /// Why the command does nothing in this chat, worded to follow its name. It
    /// is left out of the list and still answers to its own name, so nothing
    /// else runs in its place.
    pub unavailable: Option<String>,
}

impl RegistryCommand {
    pub fn new(name: impl Into<String>, description: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            description: description.into(),
            aliases: Vec::new(),
            unavailable: None,
        }
    }

    pub fn with_aliases(mut self, aliases: &[impl AsRef<str>]) -> Self {
        self.aliases = aliases.iter().map(|a| a.as_ref().to_string()).collect();
        self
    }

    fn words(&self) -> impl Iterator<Item = &str> {
        std::iter::once(self.name.as_str()).chain(self.aliases.iter().map(String::as_str))
    }

    fn is_called(&self, typed: &str) -> bool {
        self.words().any(|word| word.eq_ignore_ascii_case(typed))
    }

    fn begins_with(&self, typed: &str) -> bool {
        self.words().any(|word| {
            word.get(..typed.len())
                .is_some_and(|start| start.eq_ignore_ascii_case(typed))
        })
    }
}

/// Inner content width of the popup box (chars between the `│ ` and `│` borders).
pub(super) const POPUP_INNER_WIDTH: usize = 59;

/// Columns between the `┌`/`└` and `┐`/`┘` corners: the content width plus the
/// single space that separates content from the left border.
const POPUP_BORDER_WIDTH: usize = POPUP_INNER_WIDTH + 1;

/// Top border with the title inlaid, `┌─ Title ──…──┐`. The dash run is
/// measured rather than typed so a translated title keeps the box rectangular;
/// the previous fixed literal only lined up for the word "Commands".
pub(super) fn popup_header(title: &str) -> String {
    let inlay = format!("─ {} ", truncate_cols(title, POPUP_BORDER_WIDTH - 3));
    let fill = POPUP_BORDER_WIDTH.saturating_sub(display_width(&inlay));
    format!("┌{inlay}{}┐\n", "─".repeat(fill))
}

/// One content row: `│ `, exactly `POPUP_INNER_WIDTH` columns, `│`.
pub(super) fn popup_row(content: &str) -> String {
    format!("│ {}│\n", pad_to_cols(content, POPUP_INNER_WIDTH))
}

pub struct CommandPopup {
    pub all: Vec<RegistryCommand>,
    pub filter: String,
    state: SelectionState,
    /// Whether the person moved to a row since the typed name last changed.
    chosen: bool,
    done: bool,
    /// The canonical slash name chosen by the user.
    pub selected_command: Option<String>,
}

impl CommandPopup {
    pub fn new(commands: Vec<RegistryCommand>) -> Self {
        let len = commands.len();
        Self {
            all: commands,
            filter: String::new(),
            state: SelectionState::new(len),
            chosen: false,
            done: false,
            selected_command: None,
        }
    }

    /// The command-name portion of the filter, text before the first space.
    /// Everything after the first space is treated as command arguments and
    /// must not influence which command the fuzzy matcher selects.
    fn name_query(&self) -> &str {
        match self.filter.split_once(' ') {
            Some((head, _)) => head,
            None => &self.filter,
        }
    }

    /// The command Enter runs without a row being picked: the one called what
    /// was typed, or the only one what was typed begins.
    fn typed_command(&self) -> Option<&RegistryCommand> {
        let typed = self.name_query();
        if typed.is_empty() {
            return None;
        }
        self.all
            .iter()
            .find(|command| command.is_called(typed))
            .or_else(|| {
                let mut beginning = self.all.iter().filter(|c| c.begins_with(typed));
                let only = beginning.next()?;
                beginning.next().is_none().then_some(only)
            })
    }

    fn filtered(&self) -> Vec<&RegistryCommand> {
        let q = self.name_query();
        let listed = self.all.iter().filter(|c| c.unavailable.is_none());
        if q.is_empty() {
            return listed.collect();
        }
        // Fuzzy match + rank (best-first). Name matches outrank description-only
        // matches; ties break by shorter, then alphabetical name.
        let mut scored: Vec<(i32, &RegistryCommand)> = listed
            .filter_map(|c| {
                let name = c
                    .words()
                    .filter_map(|word| crate::tui::fuzzy::fuzzy_score(q, word))
                    .max();
                let desc = crate::tui::fuzzy::fuzzy_score(q, &c.description).map(|s| s - 50);
                name.max(desc).map(|score| (score, c))
            })
            .collect();
        scored.sort_by(|a, b| {
            b.0.cmp(&a.0)
                .then_with(|| a.1.name.len().cmp(&b.1.name.len()))
                .then_with(|| a.1.name.cmp(&b.1.name))
        });
        let mut commands: Vec<&RegistryCommand> = scored.into_iter().map(|(_, c)| c).collect();
        if let Some(typed) = self.typed_command() {
            commands.retain(|command| command.name != typed.name);
            commands.insert(0, typed);
        }
        commands
    }

    fn marked(&self) -> Option<usize> {
        if self.chosen {
            return Some(self.state.cursor());
        }
        self.typed_command().map(|_| 0)
    }

    fn name_changed(&mut self) {
        let len = self.filtered().len();
        self.state = SelectionState::new(len);
        self.chosen = false;
    }

    /// Hand `name` to the host under `prefix`, carrying any typed arguments
    /// (the text after the first space) through with it.
    fn commit(&mut self, prefix: &str, name: String) -> ViewAction {
        let args = self
            .filter
            .split_once(' ')
            .map(|(_, rest)| rest.trim())
            .filter(|a| !a.is_empty());
        let action = ViewAction::SideAction(match args {
            Some(a) => format!("{prefix}:{name} {a}"),
            None => format!("{prefix}:{name}"),
        });
        self.selected_command = Some(name);
        self.done = true;
        action
    }

    fn row_name(&self, row: usize) -> Option<String> {
        self.filtered().get(row).map(|command| command.name.clone())
    }

    fn enter(&mut self) -> ViewAction {
        let typed = self.name_query().to_string();
        let name = if self.chosen {
            self.row_name(self.state.cursor())
        } else if self.all.iter().any(|command| command.is_called(&typed)) {
            Some(typed)
        } else {
            self.typed_command().map(|command| command.name.clone())
        };
        match name {
            Some(name) => self.commit("slash", name),
            None => ViewAction::Continue,
        }
    }

    fn navigate(&mut self, key: KeyAction) -> ViewAction {
        if self.state.is_empty() {
            return ViewAction::Continue;
        }
        let first_move = self.marked().is_none();
        self.chosen = true;
        if first_move && matches!(key, KeyAction::Down | KeyAction::PageDown) {
            return ViewAction::Continue;
        }
        self.state
            .handle_list_key(key)
            .unwrap_or(ViewAction::Continue)
    }
}

impl InteractiveView for CommandPopup {
    fn render(&self) -> String {
        let mut out = popup_header(POPUP_TITLE);
        out.push_str(&popup_row(&format!("  /{}", self.filter)));
        out.push_str(&popup_row(&"─".repeat(POPUP_INNER_WIDTH - 1)));

        let items = self.filtered();
        if items.is_empty() {
            out.push_str(&popup_row(&format!(" {POPUP_EMPTY}")));
        } else {
            let marked = self.marked();
            for (i, cmd) in items.iter().enumerate() {
                let cursor = if marked == Some(i) { "❯ " } else { "  " };
                let typed = self.name_query();
                let called = cmd
                    .aliases
                    .iter()
                    .find(|alias| alias.eq_ignore_ascii_case(typed))
                    .map(|alias| format!(" (/{alias})"))
                    .unwrap_or_default();
                let about = match &cmd.unavailable {
                    Some(reason) => format!(" {reason}"),
                    None => format!(", {}", cmd.description),
                };
                out.push_str(&popup_row(&format!("{cursor}/{}{called}{about}", cmd.name)));
            }
        }

        out.push_str(&popup_row(""));
        let hint = if self.marked().is_some() || self.filter.is_empty() {
            POPUP_HINT
        } else {
            POPUP_HINT_UNDECIDED
        };
        out.push_str(&popup_row(&format!(" {hint}")));
        out.push_str(&format!("└{}┘\n", "─".repeat(POPUP_BORDER_WIDTH)));
        out
    }

    fn handle_key(&mut self, key: KeyAction) -> ViewAction {
        match key {
            KeyAction::Char(c) => {
                // A space separates the command name from its arguments. Ignore a
                // leading space (no command name typed yet); otherwise accept it so
                // `/privacy-mode local` keeps the args while matching on the name.
                if c == ' ' && self.filter.is_empty() {
                    return ViewAction::Continue;
                }
                let in_arguments = c == ' ' || self.filter.contains(' ');
                self.filter.push(c);
                if !in_arguments {
                    self.name_changed();
                }
                ViewAction::Continue
            }
            KeyAction::Backspace => {
                let in_arguments = self.filter.contains(' ');
                self.filter.pop();
                if !in_arguments {
                    self.name_changed();
                }
                ViewAction::Continue
            }
            KeyAction::Enter => self.enter(),
            KeyAction::Tab => match self.row_name(self.state.cursor()) {
                Some(name) => self.commit("complete", name),
                None => ViewAction::Continue,
            },
            KeyAction::Esc => {
                self.done = true;
                ViewAction::Close
            }
            other => {
                // Only forward navigation keys; ignore others
                match other {
                    KeyAction::Up
                    | KeyAction::Down
                    | KeyAction::PageUp
                    | KeyAction::PageDown
                    | KeyAction::Home
                    | KeyAction::End => self.navigate(other),
                    _ => ViewAction::Continue,
                }
            }
        }
    }

    fn is_done(&self) -> bool {
        self.done
    }

    fn title(&self) -> Option<&str> {
        Some(POPUP_TITLE)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_popup() -> CommandPopup {
        CommandPopup::new(vec![
            RegistryCommand::new("plan", "Enter plan mode"),
            RegistryCommand::new("exec", "Execute a command"),
            RegistryCommand::new("memory", "Manage memories"),
            RegistryCommand::new("help", "Show help"),
        ])
    }

    #[test]
    fn empty_filter_shows_all_commands() {
        let popup = make_popup();
        assert_eq!(popup.filtered().len(), 4);
        let text = popup.render();
        assert!(text.contains("/plan"));
        assert!(text.contains("/exec"));
    }

    #[test]
    fn typing_narrows_filter() {
        let mut popup = make_popup();
        // "pla" uniquely matches "plan"
        popup.handle_key(KeyAction::Char('p'));
        popup.handle_key(KeyAction::Char('l'));
        popup.handle_key(KeyAction::Char('a'));
        let filtered = popup.filtered();
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].name, "plan");
    }

    #[test]
    fn backspace_removes_last_char() {
        let mut popup = make_popup();
        // "pla" → 1 result; backspace gives "pl" → still 1 result ("plan")
        popup.handle_key(KeyAction::Char('p'));
        popup.handle_key(KeyAction::Char('l'));
        popup.handle_key(KeyAction::Char('a'));
        popup.handle_key(KeyAction::Backspace);
        assert_eq!(popup.filter, "pl");
        // "pl" only matches "plan"
        assert_eq!(popup.filtered().len(), 1);
    }

    #[test]
    fn enter_submits_selected_command() {
        let mut popup = make_popup();
        popup.handle_key(KeyAction::Down); // marks "plan"
        popup.handle_key(KeyAction::Down); // move to "exec"
        let action = popup.handle_key(KeyAction::Enter);
        assert_eq!(action, ViewAction::SideAction("slash:exec".to_string()));
        assert_eq!(popup.selected_command.as_deref(), Some("exec"));
        assert!(popup.is_done());
    }

    /// Tab is the completion key: it hands the name back under a different tag
    /// so the host fills the composer rather than running the command.
    #[test]
    fn tab_completes_without_running() {
        let mut popup = make_popup();
        for c in "mem".chars() {
            popup.handle_key(KeyAction::Char(c));
        }
        let action = popup.handle_key(KeyAction::Tab);
        assert_eq!(
            action,
            ViewAction::SideAction("complete:memory".to_string())
        );
    }

    #[test]
    fn space_separates_name_from_args_and_still_matches() {
        // Regression: typing `/privacy-mode local` used to drop the space, making
        // the filter `privacy-modelocal` match nothing. Now the args after the
        // first space don't affect which command matches.
        let mut popup = make_popup();
        for c in "exec ls".chars() {
            popup.handle_key(KeyAction::Char(c));
        }
        assert_eq!(popup.filter, "exec ls");
        let filtered = popup.filtered();
        assert_eq!(filtered.len(), 1, "args must not break name matching");
        assert_eq!(filtered[0].name, "exec");
    }

    #[test]
    fn enter_carries_typed_arguments_through() {
        let mut popup = make_popup();
        for c in "exec git status".chars() {
            popup.handle_key(KeyAction::Char(c));
        }
        let action = popup.handle_key(KeyAction::Enter);
        // The caller fills the input from this payload: `/exec git status`.
        assert_eq!(
            action,
            ViewAction::SideAction("slash:exec git status".to_string())
        );
    }

    #[test]
    fn leading_space_is_ignored() {
        let mut popup = make_popup();
        popup.handle_key(KeyAction::Char(' '));
        assert_eq!(
            popup.filter, "",
            "a leading space (no command yet) is dropped"
        );
    }

    #[test]
    fn enter_without_args_is_unchanged() {
        let mut popup = make_popup();
        for c in "plan".chars() {
            popup.handle_key(KeyAction::Char(c));
        }
        let action = popup.handle_key(KeyAction::Enter);
        assert_eq!(action, ViewAction::SideAction("slash:plan".to_string()));
    }

    #[test]
    fn esc_closes_without_selection() {
        let mut popup = make_popup();
        let action = popup.handle_key(KeyAction::Esc);
        assert_eq!(action, ViewAction::Close);
        assert!(popup.is_done());
        assert!(popup.selected_command.is_none());
    }

    #[test]
    fn enter_on_empty_filter_result_is_noop() {
        let mut popup = make_popup();
        popup.handle_key(KeyAction::Char('z')); // no match
        let action = popup.handle_key(KeyAction::Enter);
        assert_eq!(action, ViewAction::Continue);
        assert!(!popup.is_done());
        assert_eq!(popup.handle_key(KeyAction::Tab), ViewAction::Continue);
    }

    #[test]
    fn cursor_resets_when_filter_shrinks_result_set() {
        let mut popup = make_popup();
        for _ in 0..4 {
            popup.handle_key(KeyAction::Down);
        }
        assert_eq!(popup.state.cursor(), 3);
        // narrow filter so only 1 result, cursor should clamp
        popup.handle_key(KeyAction::Char('h')); // "help"
        assert!(popup.state.cursor() < popup.filtered().len());
    }

    #[test]
    fn render_shows_cursor_marker_on_selected_row() {
        let mut popup = make_popup();
        assert!(!popup.render().contains('❯'), "nothing is chosen yet");
        popup.handle_key(KeyAction::Down);
        assert!(popup.render().contains("❯ /plan"));
    }

    fn typed(popup: &mut CommandPopup, text: &str) {
        for c in text.chars() {
            popup.handle_key(KeyAction::Char(c));
        }
    }

    fn popup_with_a_hidden_command() -> CommandPopup {
        let mut image = RegistryCommand::new("image", "Generate an image");
        image.unavailable = Some("works in a Cloud chat".to_string());
        CommandPopup::new(vec![
            RegistryCommand::new("exit", "Quit").with_aliases(&["quit", "q"]),
            RegistryCommand::new("powerup", "Quick interactive lessons"),
            RegistryCommand::new("plan", "Toggle plan mode"),
            image,
            RegistryCommand::new("attach", "Attach an image"),
        ])
    }

    fn enter_after(text: &str) -> ViewAction {
        let mut popup = popup_with_a_hidden_command();
        typed(&mut popup, text);
        popup.handle_key(KeyAction::Enter)
    }

    #[test]
    fn enter_runs_a_typed_name_or_alias_as_typed_and_never_a_lookalike() {
        for text in ["quit", "q", "plan", "Plan", "image", "image a cat"] {
            assert_eq!(
                enter_after(text),
                ViewAction::SideAction(format!("slash:{text}"))
            );
        }
    }

    #[test]
    fn enter_runs_a_suggestion_only_when_the_text_begins_one_command() {
        assert_eq!(
            enter_after("pow"),
            ViewAction::SideAction("slash:powerup".into())
        );
        assert_eq!(
            enter_after("qui"),
            ViewAction::SideAction("slash:exit".into())
        );
        for undecided in ["", "p", "interactive", "teractv", "zzz"] {
            assert_eq!(enter_after(undecided), ViewAction::Continue, "{undecided}");
        }
    }

    #[test]
    fn a_row_picked_with_the_arrows_runs_until_the_name_changes() {
        let mut popup = popup_with_a_hidden_command();
        typed(&mut popup, "p");
        assert!(popup.render().contains(POPUP_HINT_UNDECIDED));
        popup.handle_key(KeyAction::Down);
        let picked = popup.row_name(0).expect("a first row");
        typed(&mut popup, " on");
        assert!(popup.render().contains(&format!("❯ /{picked}")));
        assert_eq!(
            popup.handle_key(KeyAction::Enter),
            ViewAction::SideAction(format!("slash:{picked} on"))
        );

        let mut popup = popup_with_a_hidden_command();
        popup.handle_key(KeyAction::Down);
        typed(&mut popup, "p");
        assert_eq!(popup.handle_key(KeyAction::Enter), ViewAction::Continue);
    }

    #[test]
    fn a_hidden_command_is_listed_only_under_its_own_name_with_its_reason() {
        let mut popup = popup_with_a_hidden_command();
        assert!(!popup.render().contains("/image"));
        typed(&mut popup, "image");
        assert!(popup.render().contains("❯ /image works in a Cloud chat"));
        let mut popup = popup_with_a_hidden_command();
        typed(&mut popup, "quit");
        assert!(popup.render().contains("❯ /exit (/quit), Quit"));
    }

    #[test]
    fn long_description_is_truncated_so_the_box_border_stays_intact() {
        let popup = CommandPopup::new(vec![RegistryCommand::new(
            "sandbox",
            "Show or toggle sandbox mode (read-only / contained / unrestricted)",
        )]);
        let text = popup.render();
        // The command row (│ {row:<59}│) is 62 cols. No line may exceed the box
        // width, or it pushes past the right border like the original bug did.
        for line in text.lines() {
            assert!(
                crate::tui::display_width(line) <= 62,
                "row overflows the popup box ({} cols): {line:?}",
                crate::tui::display_width(line)
            );
        }
        let sandbox_row = text
            .lines()
            .find(|l| l.contains("/sandbox"))
            .expect("sandbox row present");
        assert!(
            sandbox_row.ends_with("…│"),
            "long row should be ellipsized: {sandbox_row:?}"
        );
    }

    #[test]
    fn cjk_command_rows_preserve_the_popup_border() {
        let popup = CommandPopup::new(vec![RegistryCommand::new(
            "模型管理",
            "检查中文命令说明是否按照终端显示列安全截断而不破坏右侧边框".repeat(3),
        )]);
        let text = popup.render();
        for line in text.lines() {
            assert_eq!(
                crate::tui::display_width(line),
                POPUP_OUTER_WIDTH,
                "CJK row breaks the popup box: {line:?}"
            );
        }
        // A double-width alphabet cannot always land on the last content column,
        // so the ellipsis is the last thing before the pad, not before the border.
        let cjk_row = text
            .lines()
            .find(|line| line.contains('…'))
            .expect("the overlong cjk description must be ellipsized");
        assert!(
            cjk_row.trim_end_matches('│').trim_end().ends_with('…'),
            "the ellipsis must be the last content column: {cjk_row:?}"
        );
    }

    /// Total columns of a rendered row: the two corner/border glyphs plus the
    /// span between them.
    const POPUP_OUTER_WIDTH: usize = POPUP_BORDER_WIDTH + 2;

    #[test]
    fn chrome_keeps_the_box_rectangular() {
        let popup = make_popup();
        let text = popup.render();
        assert!(text.contains("┌─ Commands ─"));
        assert!(text.contains("Type to filter"));
        for line in text.lines() {
            assert_eq!(
                display_width(line),
                POPUP_OUTER_WIDTH,
                "row breaks the border: {line:?}"
            );
        }
    }

    #[test]
    fn empty_state_is_visible() {
        let mut popup = make_popup();
        popup.handle_key(KeyAction::Char('z')); // matches nothing
        let text = popup.render();
        assert!(
            text.contains(POPUP_EMPTY),
            "expected the empty state:\n{text}"
        );
    }
}
