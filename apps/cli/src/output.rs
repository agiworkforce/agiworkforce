use indicatif::{ProgressBar, ProgressStyle};
use std::borrow::Cow;
use std::env;
use std::io::IsTerminal;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use crate::markdown::MarkdownRenderer;
use crate::model_catalog;
use crate::terminal_style as ts;
use crate::terminal_text::sanitize_terminal_text;

// ---------------------------------------------------------------------------
// Color depth detection
// ---------------------------------------------------------------------------

/// Terminal color capability level.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum ColorLevel {
    /// No color support (e.g. `NO_COLOR` set, dumb terminal, piped output).
    None,
    /// Basic 16-color ANSI support.
    Ansi16,
    /// 256-color xterm palette.
    Ansi256,
    /// 24-bit RGB ("truecolor") support.
    TrueColor,
}

/// Whether this run renders in plain mode: no colour, no animation, no
/// decorative rules, and words where a glyph carried the meaning.
///
/// `NO_COLOR` alone is not this. A screen reader is read a line at a time, so
/// an animated spinner repainting eight frames a second and a rule drawn from
/// box characters are both noise it has to speak, whatever colour they are.
static PLAIN_OUTPUT: AtomicBool = AtomicBool::new(false);

/// Publish the run's plain-output policy. Called once at entry, before
/// anything prints, because every sink below reads it rather than taking it as
/// an argument.
pub fn set_plain_output(enabled: bool) {
    PLAIN_OUTPUT.store(enabled, Ordering::Relaxed);
    if enabled {
        colored::control::set_override(false);
    } else {
        colored::control::unset_override();
    }
}

/// Whether plain mode was asked for, by `--plain` or by `AGI_PLAIN` in the
/// environment.
pub fn plain_output() -> bool {
    PLAIN_OUTPUT.load(Ordering::Relaxed)
}

/// Whether the environment asks for plain mode on its own. `AGI_PLAIN` follows
/// the `NO_COLOR` convention: any value at all means yes.
pub fn plain_output_requested_by_environment() -> bool {
    env::var("AGI_PLAIN").is_ok_and(|value| !value.is_empty())
}

/// Whether this run is in screen reader mode: plain output, plus a label on
/// every line of the transcript so a listener can tell who is speaking, numbered
/// menus answered by typing the number, and a bell when the terminal waits for
/// the user. Only the line-based REPL turns it on; scripted modes keep their
/// stdout free of labels.
static SCREEN_READER: AtomicBool = AtomicBool::new(false);

const USER_LABEL: &str = "you: ";
const ASSISTANT_LABEL: &str = "agi: ";
const BELL: char = '\u{7}';

pub fn set_screen_reader(enabled: bool) {
    SCREEN_READER.store(enabled, Ordering::Relaxed);
}

pub fn screen_reader() -> bool {
    SCREEN_READER.load(Ordering::Relaxed)
}

/// Whether the environment asks for screen reader mode on its own. It follows
/// `AGI_PLAIN`: any non-empty value means yes.
pub fn screen_reader_requested_by_environment() -> bool {
    env::var("AGI_SCREEN_READER").is_ok_and(|value| !value.is_empty())
}

/// Detect the terminal's color capability from environment variables.
///
/// Checks (in order):
/// 1. Plain mode: returns `None`.
/// 2. `NO_COLOR`: if set (any value), returns `None`.
/// 3. `COLORTERM`: `truecolor` or `24bit` → `TrueColor`.
/// 4. `TERM`: contains `256color` → `Ansi256`.
/// 5. Fallback: `Ansi16`.
pub fn detect_color_level() -> ColorLevel {
    if plain_output() {
        return ColorLevel::None;
    }
    // NO_COLOR spec: https://no-color.org/, presence means disable color
    if env::var("NO_COLOR").is_ok() {
        return ColorLevel::None;
    }

    if let Ok(ct) = env::var("COLORTERM") {
        let ct_lower = ct.to_lowercase();
        if ct_lower == "truecolor" || ct_lower == "24bit" {
            return ColorLevel::TrueColor;
        }
    }

    if let Ok(term) = env::var("TERM") {
        if term.contains("256color") {
            return ColorLevel::Ansi256;
        }
    }

    ColorLevel::Ansi16
}

// ---------------------------------------------------------------------------
// Token & duration formatting
// ---------------------------------------------------------------------------

const MILLION: f64 = 1_000_000.0;
const THOUSAND: f64 = 1_000.0;
const MS_PER_SECOND: u64 = 1_000;
const MS_PER_MINUTE: u64 = 60_000;

/// Format a token count with human-readable K/M suffix.
///
/// Examples: `842` → `"842"`, `12500` → `"12.5K"`, `2400000` → `"2.4M"`.
#[allow(dead_code)]
pub fn format_tokens(count: u32) -> String {
    if count as f64 >= MILLION {
        format!("{:.1}M", count as f64 / MILLION)
    } else if count as f64 >= THOUSAND {
        format!("{:.1}K", count as f64 / THOUSAND)
    } else {
        count.to_string()
    }
}

pub fn format_session_credits(total_usd: f64) -> String {
    crate::cost_ledger::format_usd_as_credits(total_usd)
}

/// Format a duration in milliseconds to a human-readable string.
///
/// Examples: `250` → `"250ms"`, `3400` → `"3.4s"`, `125000` → `"2m 5s"`.
#[allow(dead_code)]
pub fn format_duration_ms(ms: u64) -> String {
    if ms < MS_PER_SECOND {
        format!("{}ms", ms)
    } else if ms < MS_PER_MINUTE {
        format!("{:.1}s", ms as f64 / THOUSAND)
    } else {
        format!(
            "{}m {}s",
            ms / MS_PER_MINUTE,
            (ms % MS_PER_MINUTE) / MS_PER_SECOND
        )
    }
}

// ---------------------------------------------------------------------------
// Progress bar
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Table formatting
// ---------------------------------------------------------------------------

/// Format tabular data with aligned columns and a header separator.
///
/// Returns an empty string when `headers` is empty.
///
/// Example output:
/// ```text
/// Model             Provider   Cost
/// ─────────────────────────────────
/// fixture-model-a   provider-a  $5.00
/// fixture-model-b   provider-b  $2.00
/// ```
#[allow(dead_code)]
pub fn format_table(headers: &[&str], rows: &[Vec<String>]) -> String {
    if headers.is_empty() {
        return String::new();
    }

    let headers: Vec<Cow<'_, str>> = headers.iter().map(|h| sanitize_terminal_text(h)).collect();
    let rows: Vec<Vec<Cow<'_, str>>> = rows
        .iter()
        .map(|row| row.iter().map(|c| sanitize_terminal_text(c)).collect())
        .collect();

    // Compute column widths, max of header and all cell widths.
    let col_count = headers.len();
    let mut widths: Vec<usize> = headers.iter().map(|h| h.len()).collect();

    for row in &rows {
        for (i, cell) in row.iter().enumerate() {
            if i < col_count {
                widths[i] = widths[i].max(cell.len());
            }
        }
    }

    let mut out = String::new();

    // Header row
    let header_line: Vec<String> = headers
        .iter()
        .enumerate()
        .map(|(i, h)| format!("{:<width$}", h, width = widths[i]))
        .collect();
    out.push_str(&header_line.join("  "));
    out.push('\n');

    // Separator, sum of widths plus 2-space gaps between columns
    let sep_len: usize = widths.iter().sum::<usize>() + (col_count.saturating_sub(1)) * 2;
    for _ in 0..sep_len {
        out.push('\u{2500}'); // ─
    }
    out.push('\n');

    // Data rows
    for row in &rows {
        let cells: Vec<String> = (0..col_count)
            .map(|i| {
                let cell: &str = row.get(i).map(|s| s.as_ref()).unwrap_or("");
                format!("{:<width$}", cell, width = widths[i])
            })
            .collect();
        out.push_str(&cells.join("  "));
        out.push('\n');
    }

    out
}

// ---------------------------------------------------------------------------
// Spinner
// ---------------------------------------------------------------------------

/// Create a spinner with a message, suitable for "thinking" states.
pub fn create_spinner(message: &str) -> ProgressBar {
    if plain_output() {
        return announced_once(message);
    }
    let spinner = ProgressBar::new_spinner();
    spinner.set_style(
        ProgressStyle::default_spinner()
            .tick_strings(&[
                "\u{2840}", "\u{28c0}", "\u{28c4}", "\u{28e4}", "\u{28f0}", "\u{28b0}", "\u{2830}",
                "\u{2810}",
            ])
            .template(ts::SPINNER_TEMPLATE)
            .expect("valid spinner template"),
    );
    spinner.set_message(message.to_string());
    spinner.enable_steady_tick(Duration::from_millis(80));
    spinner
}

/// A progress affordance that says what it is doing once and then stays
/// silent. Returned in plain mode in place of a bar or a spinner, so callers
/// keep their existing `finish_and_clear` handling.
fn announced_once(message: &str) -> ProgressBar {
    eprintln!("{}", sanitize_terminal_text(message));
    ProgressBar::hidden()
}

// ---------------------------------------------------------------------------
// Message formatting
// ---------------------------------------------------------------------------

fn user_prompt_text() -> String {
    if screen_reader() {
        format!("{BELL}{USER_LABEL}")
    } else {
        ts::prompt("> ").to_string()
    }
}

/// Format and print a user prompt line.
pub fn print_user_prompt() {
    eprint!("{}", user_prompt_text());
}

/// Put the assistant label on every line of `text` that opens a line, given
/// whether the previous write left a line open. Blank lines stay blank.
fn label_assistant_lines(text: &str, mut line_open: bool) -> String {
    let mut labelled = String::with_capacity(text.len() + ASSISTANT_LABEL.len());
    for segment in text.split_inclusive('\n') {
        if !line_open && segment != "\n" {
            labelled.push_str(ASSISTANT_LABEL);
        }
        labelled.push_str(segment);
        line_open = !segment.ends_with('\n');
    }
    labelled
}

fn read_numbered_choice<S: AsRef<str>>(
    input: &mut impl std::io::BufRead,
    output: &mut impl std::io::Write,
    prompt: &str,
    items: &[S],
    default: usize,
) -> std::io::Result<Option<usize>> {
    writeln!(output, "{BELL}{}", sanitize_terminal_text(prompt))?;
    for (index, item) in items.iter().enumerate() {
        writeln!(
            output,
            "{}. {}",
            index + 1,
            sanitize_terminal_text(item.as_ref())
        )?;
    }
    let range = format!("a number from 1 to {}", items.len());
    writeln!(output, "Type {range}, or press Enter for {}.", default + 1)?;
    loop {
        let mut line = String::new();
        if input.read_line(&mut line)? == 0 {
            return Ok(None);
        }
        let answer = line.trim();
        if answer.is_empty() {
            return Ok(Some(default));
        }
        match answer.parse::<usize>() {
            Ok(number) if (1..=items.len()).contains(&number) => return Ok(Some(number - 1)),
            _ => writeln!(output, "Type {range}.")?,
        }
    }
}

/// Ask the user to pick one of `items`. In screen reader mode the options are
/// numbered lines answered by typing the number; otherwise it is the arrow-key
/// menu. `None` means the question was cancelled or could not be asked.
pub fn choose_option<S: AsRef<str>>(prompt: &str, items: &[S], default: usize) -> Option<usize> {
    if items.is_empty() {
        return None;
    }
    let default = default.min(items.len() - 1);
    if screen_reader() {
        return read_numbered_choice(
            &mut std::io::stdin().lock(),
            &mut std::io::stderr(),
            prompt,
            items,
            default,
        )
        .ok()
        .flatten();
    }
    let labels: Vec<&str> = items.iter().map(AsRef::as_ref).collect();
    let menu = dialoguer::Select::new().items(&labels).default(default);
    let menu = if prompt.is_empty() {
        menu
    } else {
        menu.with_prompt(prompt)
    };
    menu.interact_opt().ok().flatten()
}

/// Ask a question that has to be answered, such as a setup step. In screen
/// reader mode the options are numbered lines answered by typing the number;
/// otherwise it is the arrow-key menu, where Escape does not skip the question.
/// An error means the question could not be asked or input ended (Ctrl+C,
/// end of input).
pub fn choose_required<S: AsRef<str>>(
    prompt: &str,
    items: &[S],
    default: usize,
) -> anyhow::Result<usize> {
    anyhow::ensure!(!items.is_empty(), "no options to choose from");
    let default = default.min(items.len() - 1);
    if screen_reader() {
        return read_numbered_choice(
            &mut std::io::stdin().lock(),
            &mut std::io::stderr(),
            prompt.trim(),
            items,
            default,
        )?
        .ok_or_else(|| anyhow::anyhow!("input ended before a choice was made"));
    }
    let labels: Vec<&str> = items.iter().map(AsRef::as_ref).collect();
    Ok(dialoguer::Select::new()
        .with_prompt(prompt)
        .items(&labels)
        .default(default)
        .interact()?)
}

/// Ask a yes/no question. In screen reader mode it is a numbered menu with a
/// bell; otherwise the usual prompt. Anything but a clear yes is a no.
pub fn confirm(prompt: impl Into<String>, default: bool) -> bool {
    let terminal = std::io::stderr().is_terminal();
    let confirmed = confirm_on(terminal, prompt, default);
    if terminal {
        crate::safety::auto_review::person_answered(None, confirmed, &[]);
    }
    confirmed
}

fn confirm_on(terminal: bool, prompt: impl Into<String>, default: bool) -> bool {
    if !terminal {
        return false;
    }
    let prompt = prompt.into();
    if screen_reader() {
        return read_numbered_choice(
            &mut std::io::stdin().lock(),
            &mut std::io::stderr(),
            &prompt,
            &["Yes", "No"],
            if default { 0 } else { 1 },
        )
        .ok()
        .flatten()
            == Some(0);
    }
    dialoguer::Confirm::new()
        .with_prompt(prompt)
        .default(default)
        .interact()
        .unwrap_or(false)
}

/// The line a tool announces itself with. In screen reader mode it carries the
/// `tool:` label and closes any assistant line left open.
pub fn screen_reader_tool_line(tool_name: &str, display: &str) -> Option<String> {
    if !screen_reader() {
        return None;
    }
    print_assistant_end();
    Some(format!(
        "tool: {} {}",
        sanitize_terminal_text(tool_name),
        sanitize_terminal_text(display)
    ))
}

/// The response is the only thing on stdout; every message below goes to
/// stderr. While the response's last line is still open, a stderr write lands
/// glued to it in the terminal (`cross-resume okinfo: ...`), so both streams
/// track whether that line needs closing first.
static ASSISTANT_LINE_OPEN: AtomicBool = AtomicBool::new(false);

/// Whether stdout carries a machine protocol rather than a transcript.
///
/// `agi app-server --listen stdio` and `agi mcp-server` speak JSON-RPC on
/// stdout: one JSON value per line and nothing else. A single line of human
/// text there is not cosmetic, the client's reader fails to parse it and drops
/// the connection ("malformed JSON"), killing the turn. Every would-be stdout
/// write in this module consults this and falls back to stderr, which no
/// protocol reader consumes.
static STDOUT_IS_PROTOCOL: AtomicBool = AtomicBool::new(false);

/// Claim stdout for a machine protocol, for the remaining life of the process.
pub fn claim_stdout_for_protocol() {
    STDOUT_IS_PROTOCOL.store(true, Ordering::SeqCst);
}

/// Whether stdout has been claimed by [`claim_stdout_for_protocol`].
pub fn stdout_is_protocol() -> bool {
    STDOUT_IS_PROTOCOL.load(Ordering::SeqCst)
}

/// A reverting, serialised hold of the claim above.
///
/// The production claim is one-way, and every unit test in this crate shares
/// one process, so a test that sets it would decide the answer for every test
/// that ran after it.
#[cfg(test)]
pub(crate) struct ProtocolStdoutTestClaim(#[allow(dead_code)] std::sync::MutexGuard<'static, ()>);

#[cfg(test)]
impl ProtocolStdoutTestClaim {
    pub(crate) fn hold() -> Self {
        static LOCK: std::sync::OnceLock<std::sync::Mutex<()>> = std::sync::OnceLock::new();
        let guard = LOCK
            .get_or_init(|| std::sync::Mutex::new(()))
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        claim_stdout_for_protocol();
        Self(guard)
    }
}

#[cfg(test)]
impl Drop for ProtocolStdoutTestClaim {
    fn drop(&mut self) {
        STDOUT_IS_PROTOCOL.store(false, Ordering::SeqCst);
    }
}

fn record_assistant_output(text: &str) {
    if let Some(last) = text.chars().next_back() {
        ASSISTANT_LINE_OPEN.store(last != '\n', Ordering::Relaxed);
    }
}

/// The one gate between assistant text and a file descriptor.
fn write_response_text(text: &str) {
    use std::io::Write;
    let labelled;
    let text = if screen_reader() {
        labelled = label_assistant_lines(text, ASSISTANT_LINE_OPEN.load(Ordering::Relaxed));
        labelled.as_str()
    } else {
        text
    };
    if stdout_is_protocol() {
        let mut stderr = std::io::stderr();
        let _ = stderr.write_all(text.as_bytes());
        let _ = stderr.flush();
        return;
    }
    print!("{text}");
    flush_stdout();
}

/// Print assistant text chunk. Called incrementally during streaming (raw mode).
pub fn print_assistant_chunk(text: &str) {
    let text = sanitize_terminal_text(text);
    write_response_text(&text);
    record_assistant_output(&text);
}

/// Push buffered stdout out now.
///
/// Rust line-buffers stdout, so a `print!` with no trailing newline sits in the
/// buffer. Streaming assistant text is exactly that: partial lines. Two things
/// break without this flush. Streaming stops looking like streaming, a
/// paragraph appears all at once when its newline finally arrives. Worse, the
/// agent loop's progress banners go to stderr, which is unbuffered, so they
/// overtake the buffered text and the transcript comes out in the wrong order:
/// "Running `echo alpha` first" printed *after* the `[run_command]` line it was
/// written to introduce, and two turns' text fused with no break between them.
fn flush_stdout() {
    use std::io::Write;
    let _ = std::io::stdout().flush();
}

/// End the assistant response on exactly one newline. Idempotent, and silent
/// when the response already ended on one, so nothing that follows it, a cost
/// line, a boundary notice, the next prompt, opens with a blank line.
pub fn print_assistant_end() {
    if ASSISTANT_LINE_OPEN.swap(false, Ordering::Relaxed) {
        write_response_text("\n");
    }
}

/// One owner for every terminal notice. A direct stderr write while the
/// full-screen TUI holds the terminal lands outside ratatui's buffer, so its
/// diff renderer never repaints those cells and the frame stays corrupt until
/// something forces a full redraw. While a TUI is running the notice goes to
/// its own notice area instead.
fn emit_notice(label: impl std::fmt::Display, message: &str) {
    let message = sanitize_terminal_text(message);
    if crate::tui::tui_active() {
        crate::tui::push_tui_notice(message.into_owned());
        return;
    }
    print_assistant_end();
    eprintln!("{label} {message}");
}

/// Print a system/info message.
pub fn print_info(message: &str) {
    emit_notice(ts::info_label(), message);
}

/// Print a warning message.
pub fn print_warn(message: &str) {
    emit_notice(ts::warn_label(), message);
}

/// Print an error message.
pub fn print_error(message: &str) {
    emit_notice(ts::error_label(), message);
}

/// Print an already-rendered block (a table, a listing, a raw payload) whose
/// text came from outside this process, the model, a tool, an MCP server, or
/// files in the checkout, with terminal escapes stripped.
pub fn print_block(text: &str) {
    let text = sanitize_terminal_text(text);
    if crate::tui::tui_active() {
        crate::tui::push_tui_notice(text.into_owned());
        return;
    }
    eprintln!("{text}");
}

const HELD_DIAGNOSTICS_LIMIT_BYTES: usize = 256 * 1024;

/// Log lines written while the full-screen TUI owns the terminal. A raw
/// stderr write there lands outside ratatui's buffer exactly as a notice
/// would, so the lines wait here, oldest dropped first past the limit, until
/// the TUI has left the screen.
struct HeldDiagnostics {
    lines: std::collections::VecDeque<Vec<u8>>,
    bytes: usize,
    dropped: usize,
}

impl HeldDiagnostics {
    const fn new() -> Self {
        Self {
            lines: std::collections::VecDeque::new(),
            bytes: 0,
            dropped: 0,
        }
    }

    fn hold(&mut self, line: &[u8], limit: usize) {
        self.bytes += line.len();
        self.lines.push_back(line.to_vec());
        while self.bytes > limit {
            let Some(oldest) = self.lines.pop_front() else {
                break;
            };
            self.bytes -= oldest.len();
            self.dropped += 1;
        }
    }

    fn release_into(&mut self, sink: &mut impl std::io::Write) -> std::io::Result<()> {
        if self.lines.is_empty() && self.dropped == 0 {
            return Ok(());
        }
        if self.dropped > 0 {
            writeln!(
                sink,
                "Log lines dropped while the full-screen interface was open: {}",
                self.dropped
            )?;
        }
        for line in self.lines.drain(..) {
            sink.write_all(&line)?;
        }
        self.bytes = 0;
        self.dropped = 0;
        sink.flush()
    }
}

static HELD_DIAGNOSTICS: std::sync::Mutex<HeldDiagnostics> =
    std::sync::Mutex::new(HeldDiagnostics::new());

fn held_diagnostics() -> std::sync::MutexGuard<'static, HeldDiagnostics> {
    HELD_DIAGNOSTICS
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Write the log lines held while the TUI was up to stderr.
pub fn release_held_diagnostics() {
    let mut stderr = std::io::stderr().lock();
    let _ = held_diagnostics().release_into(&mut stderr);
}

/// The `tracing` writer: stderr, except while the TUI is drawing on the same
/// terminal, when lines are held for [`release_held_diagnostics`].
pub(crate) struct DiagnosticWriter;

impl std::io::Write for DiagnosticWriter {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        if crate::tui::tui_active() && std::io::stderr().is_terminal() {
            held_diagnostics().hold(buf, HELD_DIAGNOSTICS_LIMIT_BYTES);
            return Ok(buf.len());
        }
        let mut stderr = std::io::stderr().lock();
        held_diagnostics().release_into(&mut stderr)?;
        stderr.write_all(buf)?;
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        std::io::stderr().flush()
    }
}

// ---------------------------------------------------------------------------
// Cost display
// ---------------------------------------------------------------------------

/// Catalog cost per 1M tokens (USD) for known models.
/// Returns (input_cost_per_1m, output_cost_per_1m).
pub fn model_pricing(model: &str) -> (f64, f64) {
    model_catalog::pricing(model)
}

fn format_per_million_rate(rate: f64) -> String {
    if rate >= 1.0 {
        format!("{rate:.2}")
    } else if rate >= 0.01 {
        format!("{rate:.4}")
    } else {
        format!("{rate:.6}")
    }
}

fn pricing_band(label: &str, pricing: model_catalog::TokenPricing) -> String {
    format!(
        "  {label}:\n    Input:       ${}/1M tokens\n    Output:      ${}/1M tokens\n    Cache read:  ${}/1M tokens\n    Cache write: ${}/1M tokens",
        format_per_million_rate(pricing.input_price_per_1m),
        format_per_million_rate(pricing.output_price_per_1m),
        format_per_million_rate(pricing.cache_read_price_per_1m),
        format_per_million_rate(pricing.cache_write_price_per_1m),
    )
}

/// Complete catalog pricing report for `agi --cost` with no prompt.
pub fn format_model_pricing_report(model: &str) -> String {
    let Some(base) = model_catalog::token_pricing(model, 0) else {
        return format!("Model '{model}', no cost (local/unknown model)");
    };
    let tiers = model_catalog::input_token_pricing_tiers(model);
    let has_paid_rate = [
        base.input_price_per_1m,
        base.output_price_per_1m,
        base.cache_read_price_per_1m,
        base.cache_write_price_per_1m,
    ]
    .into_iter()
    .chain(tiers.iter().flat_map(|tier| {
        [
            tier.pricing.input_price_per_1m,
            tier.pricing.output_price_per_1m,
            tier.pricing.cache_read_price_per_1m,
            tier.pricing.cache_write_price_per_1m,
        ]
    }))
    .any(|rate| rate > 0.0);
    if !has_paid_rate {
        return format!("Model '{model}', no cost (local/unknown model)");
    }

    let base_label = tiers.first().map_or_else(
        || "Base".to_string(),
        |tier| {
            format!(
                "Base (input tokens ≤ {})",
                tier.first_billable_token().saturating_sub(1)
            )
        },
    );
    let mut bands = vec![pricing_band(&base_label, base)];
    for (index, tier) in tiers.iter().enumerate() {
        let start = tier.first_billable_token();
        let label = tiers.get(index + 1).map_or_else(
            || format!("Input tokens ≥ {start}"),
            |next| {
                format!(
                    "Input tokens {start}–{}",
                    next.first_billable_token().saturating_sub(1)
                )
            },
        );
        bands.push(pricing_band(&label, tier.pricing));
    }
    format!("Model '{model}' pricing:\n{}", bands.join("\n"))
}

fn provider_charge_suffix(access: crate::design_system::AccessMode) -> &'static str {
    match access {
        crate::design_system::AccessMode::Byok => ", billed by your provider",
        crate::design_system::AccessMode::Local | crate::design_system::AccessMode::Cloud => "",
    }
}

pub fn format_cost(
    model: &str,
    input_tokens: u32,
    output_tokens: u32,
    access: crate::design_system::AccessMode,
) -> String {
    let rates = crate::cost_ledger::rates_for_input(model, input_tokens);
    let input_usd = (input_tokens as f64 / 1_000_000.0) * rates.input_per_mtok;
    let output_usd = (output_tokens as f64 / 1_000_000.0) * rates.output_per_mtok;
    let total_usd = input_usd + output_usd;

    if total_usd == 0.0 {
        format!(
            "Tokens: {} in / {} out ({})",
            input_tokens,
            output_tokens,
            access.zero_cost_note()
        )
    } else {
        format!(
            "Tokens: {} in / {} out | {} ({} in + {} out){}",
            input_tokens,
            output_tokens,
            crate::cost_ledger::format_usd_as_credits(total_usd),
            crate::cost_ledger::credit_amount(crate::cost_ledger::credits_for_usd(input_usd)),
            crate::cost_ledger::credit_amount(crate::cost_ledger::credits_for_usd(output_usd)),
            provider_charge_suffix(access)
        )
    }
}

/// What a Managed session says where Local and Your key sessions show tokens
/// and cost: a Managed plan is stated in percent only (decision E52), and the
/// catalog estimate counted cache and side requests the token figures beside
/// it never showed.
pub const MANAGED_USAGE_NOTE: &str = "included in your plan, /usage shows the share used";

pub fn format_recorded_cost(
    total_input_tokens: u32,
    total_output_tokens: u32,
    recorded_usd: f64,
    access: crate::design_system::AccessMode,
) -> String {
    if access == crate::design_system::AccessMode::Cloud {
        return format!("Plan usage: {MANAGED_USAGE_NOTE}");
    }
    if recorded_usd == 0.0 {
        format!(
            "Tokens: {} in / {} out ({})",
            total_input_tokens,
            total_output_tokens,
            access.zero_cost_note()
        )
    } else {
        format!(
            "Tokens: {} in / {} out | {}{}",
            total_input_tokens,
            total_output_tokens,
            crate::cost_ledger::format_usd_as_credits(recorded_usd),
            provider_charge_suffix(access)
        )
    }
}

/// Format cumulative session cost from the per-request ledger total.
pub fn format_accumulated_cost(
    total_input_tokens: u32,
    total_output_tokens: u32,
    total_usd: f64,
    access: crate::design_system::AccessMode,
) -> String {
    format_recorded_cost(total_input_tokens, total_output_tokens, total_usd, access)
}

pub fn format_subscription_cost(input_tokens: u32, output_tokens: u32) -> String {
    format!(
        "Tokens: {} in / {} out | {} (subscription, included in plan)",
        input_tokens,
        output_tokens,
        crate::cost_ledger::format_credits(0.0)
    )
}

/// Print a turn cost already resolved per provider request by the ledger.
pub fn print_recorded_cost(
    input_tokens: u32,
    output_tokens: u32,
    recorded_usd: f64,
    access: crate::design_system::AccessMode,
) {
    let summary = format_recorded_cost(input_tokens, output_tokens, recorded_usd, access);
    eprintln!("{} {}", ts::muted("cost:"), ts::muted(summary));
}

/// Print a cost summary line for a subscription-routed request.
pub fn print_subscription_cost(input_tokens: u32, output_tokens: u32) {
    let summary = format_subscription_cost(input_tokens, output_tokens);
    eprintln!("{} {}", ts::muted("cost:"), ts::muted(summary));
}

/// The line a finished turn closes with. A Managed turn states the plan's
/// usage in percent once its requests settle, never a token or credit receipt
/// (decision E52); a Local or Your key turn states its tokens and cost.
pub async fn print_turn_receipt(
    turn: &crate::agent::TurnResult,
    access: crate::design_system::AccessMode,
) {
    if access == crate::design_system::AccessMode::Cloud || !turn.managed_request_ids.is_empty() {
        if let Some(line) =
            crate::usage_summary::plan_usage_after_turn(&turn.managed_request_ids).await
        {
            eprintln!("{}", ts::muted(line));
        }
        return;
    }
    if turn.via_subscription {
        print_subscription_cost(turn.input_tokens, turn.output_tokens);
        return;
    }
    let mut summary =
        format_recorded_cost(turn.input_tokens, turn.output_tokens, turn.cost_usd, access);
    if let Some(cache) = cache_token_note(turn.cache_read_tokens, turn.cache_creation_tokens) {
        summary.push_str(&format!(" · {cache}"));
    }
    eprintln!("{} {}", ts::muted("cost:"), ts::muted(summary));
}

/// The cached prompt tokens a turn read or wrote. They are priced but are not
/// in the input count, so a cost line without them names a figure its own
/// token counts cannot explain.
pub fn cache_token_note(cache_read_tokens: u32, cache_write_tokens: u32) -> Option<String> {
    let mut parts = Vec::new();
    if cache_read_tokens > 0 {
        parts.push(format!("{} cache read", format_tokens(cache_read_tokens)));
    }
    if cache_write_tokens > 0 {
        parts.push(format!("{} cache write", format_tokens(cache_write_tokens)));
    }
    (!parts.is_empty()).then(|| format!("includes {}", parts.join(", ")))
}

/// Print a session total cost.
pub fn print_session_cost(
    total_input: u32,
    total_output: u32,
    turn_count: u32,
    total_usd: f64,
    access: crate::design_system::AccessMode,
) {
    if access == crate::design_system::AccessMode::Cloud {
        eprintln!(
            "\n{}\n  {} turns\n  {}",
            ts::accent_header("Session Summary"),
            turn_count,
            format_accumulated_cost(total_input, total_output, total_usd, access)
        );
        return;
    }
    let summary = format_accumulated_cost(total_input, total_output, total_usd, access);
    eprintln!(
        "\n{}\n  {} turns | {} in / {} out\n  {}",
        ts::accent_header("Session Summary"),
        turn_count,
        format_tokens(total_input),
        format_tokens(total_output),
        summary
    );
}

// ---------------------------------------------------------------------------
// Status display
// ---------------------------------------------------------------------------

pub(crate) fn session_pin_label(pinned: bool) -> &'static str {
    if pinned {
        "[Pinned] "
    } else {
        ""
    }
}

/// Pluralise a message count for a listing row, so a single-message session
/// never reads "1 msgs".
pub fn format_message_count(count: i64) -> String {
    if count == 1 {
        "1 msg".to_string()
    } else {
        format!("{count} msgs")
    }
}

// ---------------------------------------------------------------------------
// Splash / branding
// ---------------------------------------------------------------------------

/// What the launch lines name where a provider would go. A plan without Cloud
/// in the CLI names the plan with Upgrade, never the AGI Cloud route it cannot
/// run (decision E49).
fn launch_route_label(provider: &str, plan_without_cloud: Option<&str>) -> String {
    match plan_without_cloud {
        Some(plan) => format!(
            "{} · {}",
            crate::plans::plan_without_cloud_name(plan),
            crate::plans::UPGRADE_HINT
        ),
        None => sanitize_terminal_text(provider).into_owned(),
    }
}

fn compact_header_text(provider: &str, plan_without_cloud: Option<&str>) -> String {
    let route = match plan_without_cloud {
        Some(_) => launch_route_label(provider, plan_without_cloud),
        None => format!("provider: {}", launch_route_label(provider, None)),
    };
    format!(
        "agiworkforce {} · {} · credentials: {}",
        env!("CARGO_PKG_VERSION"),
        route,
        crate::auth::credential_storage_label(),
    )
}

fn banner_route_text(model: &str, provider: &str, plan_without_cloud: Option<&str>) -> String {
    match plan_without_cloud {
        Some(_) => format!("({})", launch_route_label(provider, plan_without_cloud)),
        None => format!(
            "({} via {})",
            sanitize_terminal_text(model),
            sanitize_terminal_text(provider)
        ),
    }
}

/// The compact header and the banner's route text for a session on
/// `provider`. The plan is read here, from the account on this machine, so a
/// caller has no plan argument to leave out: a plan without Cloud in the CLI
/// is named in both, never the cloud route it cannot run.
fn launch_text(model: &str, provider: &crate::models::Provider) -> (String, String) {
    let provider_name = match crate::models::endpoint::launch_host(provider) {
        Some(host) => format!("{} via {host}", crate::models::provider_name(provider)),
        None => crate::models::provider_name(provider).to_string(),
    };
    let provider_name = provider_name.as_str();
    let plan_without_cloud =
        crate::models::provider_dispatch::plan_without_cloud_for_labels(provider);
    (
        compact_header_text(provider_name, plan_without_cloud.as_deref()),
        banner_route_text(model, provider_name, plan_without_cloud.as_deref()),
    )
}

/// Print the launch lines of an interactive session: a one-line compact header
/// and the welcome banner.
///
/// Header format: `agiworkforce 0.0.1 · provider: anthropic · credentials: OS keyring`
pub fn print_session_launch(model: &str, provider: &crate::models::Provider) {
    let (header, banner_route) = launch_text(model, provider);
    eprintln!("{}", ts::muted(header));
    let color_info = match detect_color_level() {
        ColorLevel::TrueColor | ColorLevel::Ansi256 => "",
        ColorLevel::Ansi16 => " [basic color]",
        ColorLevel::None => " [no color]",
    };
    eprintln!(
        "{} {} {}{}",
        ts::brand_header(crate::PRODUCT_NAME),
        ts::muted(format!("v{}", env!("CARGO_PKG_VERSION"))),
        ts::muted(banner_route),
        ts::muted(color_info)
    );
    eprintln!("{}", ts::muted("Type /help for commands, /exit to quit."));
    eprintln!();
}

/// Print the user's tier to stderr if available from the on-disk cache.
/// This is a best-effort display, it is silently skipped when no cache entry
/// exists (e.g. first-run, BYOK, or local mode).
///
/// Example output: `  Premium`
pub fn print_tier_status() {
    if let Some(cached) = crate::tier_cache::read_tier_cache() {
        eprintln!("{}", ts::muted(format!("  {}", cached.status_label())));
    }
}

// ---------------------------------------------------------------------------
// Markdown-formatted streaming output
// ---------------------------------------------------------------------------

/// Print a streaming chunk through the markdown renderer.
/// Call this instead of `print_assistant_chunk` for formatted output.
pub fn print_assistant_chunk_formatted(renderer: &mut MarkdownRenderer, chunk: &str) {
    let formatted = renderer.process_chunk(chunk);
    if !formatted.is_empty() {
        write_response_text(&formatted);
        record_assistant_output(&formatted);
    }
}

/// Flush any remaining buffered markdown content.
/// Call this at the end of a response to emit any trailing text.
pub fn flush_markdown(renderer: &mut MarkdownRenderer) {
    let remaining = renderer.flush();
    if !remaining.is_empty() {
        write_response_text(&remaining);
        record_assistant_output(&remaining);
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Mutex, MutexGuard, OnceLock};

    #[test]
    fn log_lines_held_while_the_tui_is_up_reach_stderr_in_order_once_it_leaves() {
        let mut held = HeldDiagnostics::new();
        held.hold(b"first\n", 1024);
        held.hold(b"second\n", 1024);
        let mut sink = Vec::new();

        held.release_into(&mut sink).expect("release");
        assert_eq!(sink, b"first\nsecond\n");

        let mut again = Vec::new();
        held.release_into(&mut again).expect("second release");
        assert!(again.is_empty());
    }

    #[test]
    fn held_log_lines_past_the_limit_drop_the_oldest_and_say_how_many() {
        let mut held = HeldDiagnostics::new();
        let lines: [&[u8]; 3] = [b"one\n", b"two\n", b"three\n"];
        for line in lines {
            held.hold(line, 9);
        }
        let mut sink = Vec::new();

        held.release_into(&mut sink).expect("release");
        assert_eq!(
            String::from_utf8(sink).expect("utf8"),
            "Log lines dropped while the full-screen interface was open: 2\nthree\n"
        );
    }

    /// Assistant text must only reach stdout through this module, because only
    /// this module flushes.
    ///
    /// The original defect was not a missing flush in one function, it was a
    /// *second* streaming sink. `continuation_sink` printed chunks with a bare
    /// `print!`, so the first completion streamed correctly while every
    /// follow-up completion sat in the line buffer and lost its race with the
    /// unbuffered stderr progress banners. The transcript came out reordered
    /// ("Running `echo alpha` first" printed after the `[run_command]` line it
    /// introduced) and consecutive turns fused with no break.
    ///
    /// Fixing the one call site does not stop a third sink appearing, so the
    /// guard is on the shape: no `print!` of a stream chunk outside `output`.
    #[test]
    fn no_streaming_sink_bypasses_this_module() {
        let src = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut offenders = Vec::new();
        let mut stack = vec![src.clone()];
        while let Some(dir) = stack.pop() {
            for entry in std::fs::read_dir(&dir).expect("read src dir").flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                    continue;
                }
                if path.extension().and_then(|e| e.to_str()) != Some("rs") {
                    continue;
                }
                // This module is the one place allowed to print chunks: it flushes.
                if path.file_name().and_then(|n| n.to_str()) == Some("output.rs") {
                    continue;
                }
                let text = std::fs::read_to_string(&path).expect("read source");
                for (i, line) in text.lines().enumerate() {
                    let line = line.trim();
                    if line.starts_with("//") {
                        continue;
                    }
                    if line.contains("print!(\"{}\", chunk)")
                        || line.contains("print!(\"{}\", text)")
                    {
                        offenders.push(format!(
                            "{}:{}",
                            path.strip_prefix(&src).unwrap_or(&path).display(),
                            i + 1
                        ));
                    }
                }
            }
        }
        assert!(
            offenders.is_empty(),
            "streaming chunks printed outside `output` (unflushed, so they \
             reorder against stderr progress output): {offenders:?}. Call \
             `output::print_assistant_chunk` instead."
        );
    }

    /// The agent engine, its tools and the app-server host all run under
    /// `agi app-server --listen stdio` and `agi mcp-server`, where stdout is
    /// the JSON-RPC channel. One line of human text there is a framing error
    /// the client cannot recover from, it drops the session. Those subtrees
    /// therefore own no stdout writer of their own: everything goes through
    /// this module, which redirects once stdout is claimed.
    #[test]
    fn no_protocol_reachable_module_writes_to_stdout_directly() {
        let src = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut offenders = Vec::new();
        let mut stack = vec![
            src.join("agent"),
            src.join("app_server"),
            src.join("models"),
        ];
        for dir in &stack {
            assert!(
                dir.is_dir(),
                "{} no longer exists, so this guard now covers less than it \
                 claims; point it at the module that replaced it",
                dir.display()
            );
        }
        while let Some(dir) = stack.pop() {
            for entry in std::fs::read_dir(&dir).expect("read source dir").flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                    continue;
                }
                if path.extension().and_then(|e| e.to_str()) != Some("rs") {
                    continue;
                }
                let text = std::fs::read_to_string(&path).expect("read source");
                for (i, line) in text.lines().enumerate() {
                    let line = line.trim();
                    if line.starts_with("//") || line.starts_with("///") {
                        continue;
                    }
                    let writes_stdout = line.contains("print!(")
                        || line.contains("println!(")
                        || line.contains("io::stdout()");
                    if writes_stdout && !line.contains("eprint") {
                        offenders.push(format!(
                            "{}:{}",
                            path.strip_prefix(&src).unwrap_or(&path).display(),
                            i + 1
                        ));
                    }
                }
            }
        }
        assert!(
            offenders.is_empty(),
            "stdout written from a module that runs under the stdio protocol \
             transports: {offenders:?}. Route it through `output`, which sends \
             it to stderr once `claim_stdout_for_protocol` has been called."
        );
    }

    /// `agi exec` printed `cross-resume okinfo: byok privacy mode ...`: the
    /// response left its last line open on stdout and the boundary notice from
    /// `cloud::report_boundary_once` was appended to it on stderr. The response
    /// must close on exactly one newline first, and gain no blank line when it
    /// already ended on one.
    #[test]
    fn a_notice_never_lands_on_the_response_line() {
        let _guard = print_state_test_lock();

        ASSISTANT_LINE_OPEN.store(false, Ordering::Relaxed);
        record_assistant_output("cross-resume ok");
        assert!(ASSISTANT_LINE_OPEN.load(Ordering::Relaxed));

        print_info("byok privacy mode keeps this conversation on this device");
        assert!(
            !ASSISTANT_LINE_OPEN.load(Ordering::Relaxed),
            "the notice must close the response line before writing"
        );

        // Idempotent: a response already terminated gains no blank line, from
        // a second notice or from the one-shot terminator that follows it.
        print_assistant_end();
        print_warn("this turn is saved on this device");
        assert!(!ASSISTANT_LINE_OPEN.load(Ordering::Relaxed));

        // A response whose own last chunk ended on a newline needs nothing.
        record_assistant_output("gemini tools ok\n");
        assert!(!ASSISTANT_LINE_OPEN.load(Ordering::Relaxed));

        // The formatted path shares the state, and its flush already ends the
        // response on a newline, so the one-shot terminator must add nothing.
        let mut renderer = MarkdownRenderer::new();
        print_assistant_chunk_formatted(&mut renderer, "plain answer");
        flush_markdown(&mut renderer);
        assert!(
            !ASSISTANT_LINE_OPEN.load(Ordering::Relaxed),
            "flush_markdown terminates the response, so nothing may follow it with a blank line"
        );

        // An error reported over an open response line closes it the same way.
        record_assistant_output("partial answer");
        print_error("stream failed");
        assert!(!ASSISTANT_LINE_OPEN.load(Ordering::Relaxed));
    }

    fn print_state_test_lock() -> MutexGuard<'static, ()> {
        static PRINT_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
        PRINT_LOCK
            .get_or_init(|| Mutex::new(()))
            .lock()
            .expect("print state test lock")
    }

    fn env_test_lock() -> MutexGuard<'static, ()> {
        static ENV_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
        ENV_LOCK
            .get_or_init(|| Mutex::new(()))
            .lock()
            .expect("env test lock")
    }

    fn paid_catalog_model() -> &'static crate::model_catalog::Model {
        crate::model_catalog::catalog()
            .all()
            .iter()
            .find(|model| model.input_price_per_1m > 0.0 && model.output_price_per_1m > 0.0)
            .expect("catalog must contain a paid model")
    }

    fn base_tier_input_tokens(model_id: &str) -> u32 {
        crate::model_catalog::long_context_threshold(model_id)
            .and_then(|threshold| u32::try_from(threshold).ok())
            .unwrap_or(1_000_000)
    }

    // -- model_pricing tests ------------------------------------------------

    #[test]
    fn test_model_pricing_matches_catalog() {
        for model in crate::model_catalog::catalog()
            .all()
            .iter()
            .filter(|model| model.input_price_per_1m > 0.0)
        {
            let (input, output) = model_pricing(&model.id);
            assert_eq!(input, model.input_price_per_1m);
            assert_eq!(output, model.output_price_per_1m);
        }
    }

    #[test]
    fn test_model_pricing_unknown_returns_zero() {
        let (i, o) = model_pricing("fixture-unknown-local-model");
        assert_eq!(i, 0.0);
        assert_eq!(o, 0.0);
    }

    #[test]
    fn test_model_pricing_case_insensitive() {
        // Same model, different case → identical pricing (lookup is case-insensitive).
        let model = paid_catalog_model();
        let (i1, o1) = model_pricing(&model.id.to_uppercase());
        let (i2, o2) = model_pricing(&model.id);
        assert_eq!(i1, i2);
        assert_eq!(o1, o2);
    }

    /// Every banded model in the catalog, not one hand-picked multi-band model:
    /// the report must open each band at its first billable token, close the
    /// preceding one a token earlier, and carry a cache row per band.
    #[test]
    fn pricing_report_includes_all_catalog_input_bands_and_cache_rates() {
        let banded: Vec<_> = crate::model_catalog::catalog()
            .all()
            .iter()
            .map(|model| model.id.clone())
            .filter(|id| !crate::model_catalog::input_token_pricing_tiers(id).is_empty())
            .collect();
        assert!(
            !banded.is_empty(),
            "catalog must contain a model with request-input pricing bands"
        );

        for id in banded {
            let base = crate::model_catalog::token_pricing(&id, 0)
                .expect("catalog model must expose base pricing");
            let tiers = crate::model_catalog::input_token_pricing_tiers(&id);
            let report = format_model_pricing_report(&id);

            assert!(report.contains(&format!(
                "≤ {}",
                tiers[0].first_billable_token().saturating_sub(1)
            )));
            for tier in &tiers {
                assert!(
                    report.contains(&tier.first_billable_token().to_string()),
                    "{id}"
                );
                for rate in [
                    tier.pricing.input_price_per_1m,
                    tier.pricing.output_price_per_1m,
                    tier.pricing.cache_read_price_per_1m,
                    tier.pricing.cache_write_price_per_1m,
                ] {
                    assert!(report.contains(&format_per_million_rate(rate)), "{id}");
                }
            }
            assert!(report.contains(&format_per_million_rate(base.cache_read_price_per_1m)));
            assert!(report.contains(&format_per_million_rate(base.cache_write_price_per_1m)));
            assert_eq!(
                report.matches("Cache read:").count(),
                tiers.len() + 1,
                "{id}"
            );
            assert_eq!(
                report.matches("Cache write:").count(),
                tiers.len() + 1,
                "{id}"
            );
        }
    }

    #[test]
    fn pricing_report_marks_unknown_models_as_no_cost() {
        assert!(format_model_pricing_report("fixture-unknown-local-model").contains("no cost"));
    }

    #[test]
    fn a_single_message_session_is_not_reported_as_one_msgs() {
        assert_eq!(format_message_count(0), "0 msgs");
        assert_eq!(format_message_count(1), "1 msg");
        assert_eq!(format_message_count(2), "2 msgs");
    }

    #[test]
    fn a_zero_dollar_total_reports_who_is_billing() {
        use crate::design_system::AccessMode;
        assert!(format_recorded_cost(10, 5, 0.0, AccessMode::Local).contains("local model"));
        let byok = format_recorded_cost(10, 5, 0.0, AccessMode::Byok);
        assert!(
            byok.contains("billed by your provider"),
            "a BYOK session is billed by the provider, not free: {byok}"
        );
        assert!(!byok.contains("local"), "{byok}");
        let cloud = format_recorded_cost(10, 5, 0.0, AccessMode::Cloud);
        assert!(cloud.contains("included in your plan"), "{cloud}");
        assert!(!cloud.contains("local"), "{cloud}");
    }

    #[test]
    fn a_cost_line_names_the_cached_tokens_it_priced() {
        assert_eq!(cache_token_note(0, 0), None);
        let note = cache_token_note(21_300, 2_100).expect("cache tokens");
        assert!(
            note.contains("cache read") && note.contains("cache write"),
            "{note}"
        );
    }

    #[test]
    fn a_managed_session_shows_no_token_or_credit_receipt_whatever_the_ledger_holds() {
        use crate::design_system::AccessMode;
        let cloud = format_recorded_cost(97, 43, 0.01647, AccessMode::Cloud);
        assert!(!cloud.contains("credit"), "{cloud}");
        assert!(!cloud.contains("Tokens"), "{cloud}");
        assert!(cloud.contains("/usage"), "{cloud}");
        let byok = format_recorded_cost(97, 43, 0.01647, AccessMode::Byok);
        assert!(byok.contains("credit") && byok.contains("Tokens"), "{byok}");
    }

    // -- format_cost tests --------------------------------------------------

    #[test]
    fn test_format_cost_with_known_model() {
        let model = paid_catalog_model();
        let input_tokens = base_tier_input_tokens(&model.id);
        let output_tokens = 500_000;
        let rates = crate::cost_ledger::rates_for(&model.id);
        let input_cost = f64::from(input_tokens) / 1_000_000.0 * rates.input_per_mtok;
        let output_cost = f64::from(output_tokens) / 1_000_000.0 * rates.output_per_mtok;
        let result = format_cost(
            &model.id,
            input_tokens,
            output_tokens,
            crate::design_system::AccessMode::Local,
        );
        assert!(result.contains(&format!("{input_tokens} in")));
        assert!(result.contains("500000 out"));
        assert!(result.contains(&crate::cost_ledger::format_usd_as_credits(
            input_cost + output_cost
        )));
        assert!(result.contains(&format!(
            "{} in",
            crate::cost_ledger::credit_amount(crate::cost_ledger::credits_for_usd(input_cost))
        )));
        assert!(result.contains(&format!(
            "{} out",
            crate::cost_ledger::credit_amount(crate::cost_ledger::credits_for_usd(output_cost))
        )));
        assert!(!result.contains('$'));
    }

    #[test]
    fn test_format_cost_local_model_zero() {
        let result = format_cost(
            "fixture-unknown-local-model",
            5000,
            2000,
            crate::design_system::AccessMode::Local,
        );
        assert!(result.contains("no cost"));
        assert!(result.contains("local model"));
        assert!(result.contains("5000 in"));
        assert!(result.contains("2000 out"));
    }

    #[test]
    fn test_format_cost_zero_tokens() {
        let result = format_cost(
            "unknown-local-model",
            0,
            0,
            crate::design_system::AccessMode::Local,
        );
        // 0 tokens of anything is $0.00, treated as local/zero
        assert!(result.contains("no cost"));
    }

    #[test]
    fn test_format_cost_small_token_counts() {
        let model = paid_catalog_model();
        let rates = crate::cost_ledger::rates_for_input(&model.id, 100);
        let input_cost = f64::from(100_u32) / 1_000_000.0 * rates.input_per_mtok;
        let output_cost = f64::from(50_u32) / 1_000_000.0 * rates.output_per_mtok;
        let result = format_cost(&model.id, 100, 50, crate::design_system::AccessMode::Local);
        assert!(result.contains("100 in"), "{result}");
        assert!(result.contains("50 out"), "{result}");
        assert!(
            result.contains(&crate::cost_ledger::format_usd_as_credits(
                input_cost + output_cost
            )),
            "{result}"
        );
        assert!(!result.contains('$'), "{result}");
        assert!(!result.contains("Cost:"), "{result}");
    }

    #[test]
    fn recorded_turn_display_does_not_reprice_aggregate_tool_loop_tokens() {
        let (model, threshold) = crate::model_catalog::catalog()
            .all()
            .iter()
            .find_map(|model| {
                crate::model_catalog::long_context_threshold(&model.id).and_then(|threshold| {
                    let threshold = u32::try_from(threshold).ok()?;
                    let above = threshold.checked_add(1)?;
                    (crate::cost_ledger::rates_for(&model.id)
                        != crate::cost_ledger::rates_for_input(&model.id, above))
                    .then(|| (model.id.clone(), threshold))
                })
            })
            .expect("catalog must contain a model with a distinct long-context tier");
        let per_request_input = threshold / 2 + 1;
        let completions = [
            crate::cost_ledger::CompletionUsage {
                model: model.clone(),
                input_tokens: per_request_input,
                output_tokens: 0,
                cache_read_tokens: 0,
                cache_write_tokens: 0,
                included_in_subscription: false,
            },
            crate::cost_ledger::CompletionUsage {
                model: model.clone(),
                input_tokens: per_request_input,
                output_tokens: 0,
                cache_read_tokens: 0,
                cache_write_tokens: 0,
                included_in_subscription: false,
            },
        ];
        let aggregate_input = per_request_input * 2;
        let recorded = crate::cost_ledger::dollars_for_completions(&completions);
        let retroactively_repriced =
            crate::cost_ledger::dollars_for(&model, aggregate_input, 0, 0, 0);
        assert_ne!(recorded, retroactively_repriced);

        let result = format_recorded_cost(
            aggregate_input,
            0,
            recorded,
            crate::design_system::AccessMode::Local,
        );
        assert!(result.contains(&crate::cost_ledger::format_usd_as_credits(recorded)));
        assert!(!result.contains(&crate::cost_ledger::format_usd_as_credits(
            retroactively_repriced
        )));
    }

    // -- format_subscription_cost tests ------------------------------------

    #[test]
    fn test_format_subscription_cost_contains_zero() {
        let result = format_subscription_cost(10_000, 5_000);
        assert!(result.contains("0 credits"));
        assert!(result.contains("subscription"));
        assert!(result.contains("10000 in"));
        assert!(result.contains("5000 out"));
    }

    #[test]
    fn test_format_subscription_cost_zero_tokens() {
        let result = format_subscription_cost(0, 0);
        assert!(result.contains("0 credits"));
        assert!(result.contains("0 in"));
        assert!(result.contains("0 out"));
    }

    // -- pricing completeness: every provider branch returns non-negative --

    #[test]
    fn test_all_pricing_branches_non_negative() {
        for model in crate::model_catalog::catalog().all() {
            let (i, o) = model_pricing(&model.id);
            assert!(i >= 0.0, "negative input rate for {}", model.id);
            assert!(o >= 0.0, "negative output rate for {}", model.id);
        }
        assert_eq!(model_pricing("fixture-unknown-local-model"), (0.0, 0.0));
    }

    // -- plain mode --------------------------------------------------------

    /// Plain mode is a process-wide policy, so these must not run beside the
    /// tests that read the default.
    #[test]
    fn plain_mode_suppresses_colour_animation_and_rules_not_just_colour() {
        let _guard = env_test_lock();
        let prev_ct = env::var("COLORTERM").ok();
        env::set_var("COLORTERM", "truecolor");
        env::remove_var("NO_COLOR");

        assert_eq!(
            detect_color_level(),
            ColorLevel::TrueColor,
            "the fixture terminal must start colourful, or the assertion below proves nothing"
        );

        set_plain_output(true);
        assert_eq!(detect_color_level(), ColorLevel::None);
        assert!(
            create_spinner("Thinking").is_hidden(),
            "a spinner repainting eight frames a second is read out eight times a second"
        );
        set_plain_output(false);

        assert_eq!(detect_color_level(), ColorLevel::TrueColor);
        match prev_ct {
            Some(v) => env::set_var("COLORTERM", v),
            None => env::remove_var("COLORTERM"),
        }
    }

    // -- screen reader mode ------------------------------------------------

    #[test]
    fn screen_reader_labels_open_every_assistant_line_but_not_blank_ones_or_continuations() {
        assert_eq!(
            label_assistant_lines("one\n\ntwo\nthree", false),
            "agi: one\n\nagi: two\nagi: three"
        );
        assert_eq!(
            label_assistant_lines("rest of the line\nnext", true),
            "rest of the line\nagi: next"
        );
        assert_eq!(label_assistant_lines("", false), "");
    }

    /// Every menu a person answers at the terminal goes through
    /// `choose_required` or `choose_option`, which number it in screen reader
    /// mode; a bare arrow-key menu cannot be answered by typing a number.
    #[test]
    fn no_terminal_menu_bypasses_the_screen_reader_numbering() {
        let arrow_menu = ["dialoguer::", "Select::"].concat();
        for (file, source) in [
            ("onboarding.rs", include_str!("onboarding.rs")),
            ("auth.rs", include_str!("auth.rs")),
            ("repl/dialogs.rs", include_str!("repl/dialogs.rs")),
            (
                "features/plugins/settings.rs",
                include_str!("features/plugins/settings.rs"),
            ),
        ] {
            assert!(
                !source.contains(&arrow_menu),
                "{file} builds an arrow-key menu directly; use output::choose_required"
            );
        }
    }

    #[test]
    fn a_required_question_in_screen_reader_mode_reads_the_typed_number() {
        let mut input = std::io::Cursor::new(b"9\n2\n".to_vec());
        let mut shown = Vec::new();
        let picked = read_numbered_choice(
            &mut input,
            &mut shown,
            "  Choose how to connect",
            &["Local model", "AGI Cloud", "Skip for now"],
            0,
        )
        .expect("io");
        assert_eq!(picked, Some(1));
        let shown = String::from_utf8(shown).expect("utf8");
        assert!(
            shown.contains("1. Local model\n2. AGI Cloud\n3. Skip for now"),
            "{shown}"
        );
        assert!(shown.contains("Type a number from 1 to 3."), "{shown}");
    }

    #[test]
    fn the_prompt_is_a_you_label_with_a_bell_only_in_screen_reader_mode() {
        let _guard = print_state_test_lock();
        set_screen_reader(false);
        assert!(!user_prompt_text().contains("you:"));
        assert!(!user_prompt_text().contains('\u{7}'));

        set_screen_reader(true);
        let prompt = user_prompt_text();
        set_screen_reader(false);
        assert_eq!(prompt, "\u{7}you: ");
    }

    #[test]
    fn the_environment_can_ask_for_screen_reader_mode_on_its_own() {
        let _guard = env_test_lock();
        let previous = env::var("AGI_SCREEN_READER").ok();

        env::remove_var("AGI_SCREEN_READER");
        assert!(!screen_reader_requested_by_environment());
        env::set_var("AGI_SCREEN_READER", "");
        assert!(!screen_reader_requested_by_environment());
        env::set_var("AGI_SCREEN_READER", "1");
        assert!(screen_reader_requested_by_environment());

        match previous {
            Some(value) => env::set_var("AGI_SCREEN_READER", value),
            None => env::remove_var("AGI_SCREEN_READER"),
        }
    }

    fn ask(answers: &str, default: usize) -> (Option<usize>, String) {
        let mut shown = Vec::new();
        let picked = read_numbered_choice(
            &mut std::io::Cursor::new(answers.as_bytes()),
            &mut shown,
            "Scope?",
            &["Changed files", "Whole repository", "Something else"],
            default,
        )
        .expect("read the answer");
        (picked, String::from_utf8(shown).expect("utf-8 prompt"))
    }

    #[test]
    fn a_numbered_menu_lists_the_options_rings_the_bell_and_takes_a_digit() {
        let (picked, shown) = ask("2\n", 0);
        assert_eq!(picked, Some(1));
        assert!(shown.starts_with("\u{7}Scope?\n"), "{shown:?}");
        assert!(shown.contains("1. Changed files\n2. Whole repository\n3. Something else\n"));
        assert!(shown.contains("Type a number from 1 to 3, or press Enter for 1."));
    }

    #[test]
    fn a_numbered_menu_answers_the_default_on_enter_and_asks_again_on_a_bad_answer() {
        assert_eq!(ask("\n", 2).0, Some(2));

        let (picked, shown) = ask("0\nfour\n4\n3\n", 0);
        assert_eq!(picked, Some(2));
        assert_eq!(shown.matches("Type a number from 1 to 3.\n").count(), 3);
    }

    #[test]
    fn a_tool_announces_itself_with_the_tool_label_only_in_screen_reader_mode() {
        let _guard = print_state_test_lock();
        set_screen_reader(false);
        assert_eq!(screen_reader_tool_line("read_file", "Read(a.rs)"), None);

        set_screen_reader(true);
        record_assistant_output("an open assistant line");
        let line = screen_reader_tool_line("read_file", "Read(a.rs)");
        let still_open = ASSISTANT_LINE_OPEN.load(Ordering::Relaxed);
        set_screen_reader(false);
        assert_eq!(line.as_deref(), Some("tool: read_file Read(a.rs)"));
        assert!(
            !still_open,
            "the next assistant text must open a labelled line"
        );
    }

    #[test]
    fn a_yes_no_question_is_a_numbered_menu_whose_default_follows_the_question() {
        let ask = |answers: &str, default: usize| {
            let mut shown = Vec::new();
            let picked = read_numbered_choice(
                &mut std::io::Cursor::new(answers.as_bytes()),
                &mut shown,
                "Allow it?",
                &["Yes", "No"],
                default,
            )
            .expect("read the answer");
            (picked, String::from_utf8(shown).expect("utf-8 prompt"))
        };
        assert_eq!(ask("1\n", 1).0, Some(0));
        assert_eq!(ask("2\n", 0).0, Some(1));
        assert_eq!(ask("\n", 1).0, Some(1));
        let (_, shown) = ask("\n", 1);
        assert!(
            shown.starts_with("\u{7}Allow it?\n1. Yes\n2. No\n"),
            "{shown:?}"
        );
        assert!(shown.contains("press Enter for 2."));
    }

    /// A question asked with a bare `dialoguer::Confirm` skips the bell and the
    /// numbered answer, so the person using a screen reader gets the one prompt
    /// they cannot hear or answer by digit.
    #[test]
    fn no_question_bypasses_the_screen_reader_aware_confirm() {
        let src = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut stack = vec![src.clone()];
        let mut offenders = Vec::new();
        while let Some(dir) = stack.pop() {
            for entry in std::fs::read_dir(&dir).expect("read source dir").flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                    continue;
                }
                if path.extension().and_then(|e| e.to_str()) != Some("rs") {
                    continue;
                }
                if path == src.join("output.rs") {
                    continue;
                }
                let text = std::fs::read_to_string(&path).expect("read source");
                if text.contains("Confirm::new()") {
                    offenders.push(
                        path.strip_prefix(&src)
                            .unwrap_or(&path)
                            .display()
                            .to_string(),
                    );
                }
            }
        }
        assert!(
            offenders.is_empty(),
            "questions built on dialoguer::Confirm directly: {offenders:?}. \
             Use `output::confirm`."
        );
    }

    #[test]
    fn a_question_with_no_terminal_to_answer_it_is_a_no() {
        let _guard = print_state_test_lock();
        for screen_reader_on in [false, true] {
            set_screen_reader(screen_reader_on);
            let answered = confirm_on(false, "Allow it?", true);
            set_screen_reader(false);
            assert!(!answered, "screen reader {screen_reader_on}");
        }
    }

    #[test]
    fn a_numbered_menu_with_no_input_left_is_cancelled() {
        assert_eq!(ask("", 0).0, None);
    }

    #[test]
    fn the_environment_can_ask_for_plain_mode_on_its_own() {
        let _guard = env_test_lock();
        let previous = env::var("AGI_PLAIN").ok();

        env::remove_var("AGI_PLAIN");
        assert!(!plain_output_requested_by_environment());
        env::set_var("AGI_PLAIN", "");
        assert!(
            !plain_output_requested_by_environment(),
            "an empty value is how a shell unsets a variable it still exports"
        );
        env::set_var("AGI_PLAIN", "1");
        assert!(plain_output_requested_by_environment());

        match previous {
            Some(value) => env::set_var("AGI_PLAIN", value),
            None => env::remove_var("AGI_PLAIN"),
        }
    }

    // -- detect_color_level tests ------------------------------------------

    #[test]
    fn test_color_level_no_color_env() {
        let _guard = env_test_lock();
        // Save and set NO_COLOR
        let prev_no = env::var("NO_COLOR").ok();
        let prev_ct = env::var("COLORTERM").ok();
        let prev_term = env::var("TERM").ok();

        env::set_var("NO_COLOR", "1");
        env::remove_var("COLORTERM");
        env::remove_var("TERM");

        assert_eq!(detect_color_level(), ColorLevel::None);

        // Restore
        match prev_no {
            Some(v) => env::set_var("NO_COLOR", v),
            None => env::remove_var("NO_COLOR"),
        }
        match prev_ct {
            Some(v) => env::set_var("COLORTERM", v),
            None => env::remove_var("COLORTERM"),
        }
        match prev_term {
            Some(v) => env::set_var("TERM", v),
            None => env::remove_var("TERM"),
        }
    }

    #[test]
    fn test_color_level_truecolor() {
        let _guard = env_test_lock();
        let prev_no = env::var("NO_COLOR").ok();
        let prev_ct = env::var("COLORTERM").ok();

        env::remove_var("NO_COLOR");
        env::set_var("COLORTERM", "truecolor");

        assert_eq!(detect_color_level(), ColorLevel::TrueColor);

        match prev_no {
            Some(v) => env::set_var("NO_COLOR", v),
            None => env::remove_var("NO_COLOR"),
        }
        match prev_ct {
            Some(v) => env::set_var("COLORTERM", v),
            None => env::remove_var("COLORTERM"),
        }
    }

    #[test]
    fn test_color_level_24bit() {
        let _guard = env_test_lock();
        let prev_no = env::var("NO_COLOR").ok();
        let prev_ct = env::var("COLORTERM").ok();

        env::remove_var("NO_COLOR");
        env::set_var("COLORTERM", "24bit");

        assert_eq!(detect_color_level(), ColorLevel::TrueColor);

        match prev_no {
            Some(v) => env::set_var("NO_COLOR", v),
            None => env::remove_var("NO_COLOR"),
        }
        match prev_ct {
            Some(v) => env::set_var("COLORTERM", v),
            None => env::remove_var("COLORTERM"),
        }
    }

    #[test]
    fn test_color_level_256color_term() {
        let _guard = env_test_lock();
        let prev_no = env::var("NO_COLOR").ok();
        let prev_ct = env::var("COLORTERM").ok();
        let prev_term = env::var("TERM").ok();

        env::remove_var("NO_COLOR");
        env::remove_var("COLORTERM");
        env::set_var("TERM", "xterm-256color");

        assert_eq!(detect_color_level(), ColorLevel::Ansi256);

        match prev_no {
            Some(v) => env::set_var("NO_COLOR", v),
            None => env::remove_var("NO_COLOR"),
        }
        match prev_ct {
            Some(v) => env::set_var("COLORTERM", v),
            None => env::remove_var("COLORTERM"),
        }
        match prev_term {
            Some(v) => env::set_var("TERM", v),
            None => env::remove_var("TERM"),
        }
    }

    #[test]
    fn test_color_level_fallback_ansi16() {
        let _guard = env_test_lock();
        let prev_no = env::var("NO_COLOR").ok();
        let prev_ct = env::var("COLORTERM").ok();
        let prev_term = env::var("TERM").ok();

        env::remove_var("NO_COLOR");
        env::remove_var("COLORTERM");
        env::set_var("TERM", "xterm");

        assert_eq!(detect_color_level(), ColorLevel::Ansi16);

        match prev_no {
            Some(v) => env::set_var("NO_COLOR", v),
            None => env::remove_var("NO_COLOR"),
        }
        match prev_ct {
            Some(v) => env::set_var("COLORTERM", v),
            None => env::remove_var("COLORTERM"),
        }
        match prev_term {
            Some(v) => env::set_var("TERM", v),
            None => env::remove_var("TERM"),
        }
    }

    #[test]
    fn test_color_level_no_color_takes_priority() {
        let _guard = env_test_lock();
        // NO_COLOR should override COLORTERM=truecolor
        let prev_no = env::var("NO_COLOR").ok();
        let prev_ct = env::var("COLORTERM").ok();

        env::set_var("NO_COLOR", "");
        env::set_var("COLORTERM", "truecolor");

        assert_eq!(detect_color_level(), ColorLevel::None);

        match prev_no {
            Some(v) => env::set_var("NO_COLOR", v),
            None => env::remove_var("NO_COLOR"),
        }
        match prev_ct {
            Some(v) => env::set_var("COLORTERM", v),
            None => env::remove_var("COLORTERM"),
        }
    }

    // -- format_tokens tests -----------------------------------------------

    #[test]
    fn test_format_tokens_small() {
        assert_eq!(format_tokens(0), "0");
        assert_eq!(format_tokens(1), "1");
        assert_eq!(format_tokens(999), "999");
    }

    #[test]
    fn test_format_tokens_thousands() {
        assert_eq!(format_tokens(1_000), "1.0K");
        assert_eq!(format_tokens(12_500), "12.5K");
        assert_eq!(format_tokens(999_999), "1000.0K");
    }

    #[test]
    fn test_format_tokens_millions() {
        assert_eq!(format_tokens(1_000_000), "1.0M");
        assert_eq!(format_tokens(2_400_000), "2.4M");
        assert_eq!(format_tokens(128_000_000), "128.0M");
    }

    #[test]
    fn session_credits_convert_provider_cost_at_the_credit_rate() {
        assert_eq!(format_session_credits(0.0), "0 credits");
        assert_eq!(format_session_credits(0.005), "1 credit");
        assert_eq!(format_session_credits(0.0421), "8.42 credits");
        assert_eq!(format_session_credits(12.345), "2,469 credits");
    }

    // -- format_duration_ms tests ------------------------------------------

    #[test]
    fn test_format_duration_millis() {
        assert_eq!(format_duration_ms(0), "0ms");
        assert_eq!(format_duration_ms(1), "1ms");
        assert_eq!(format_duration_ms(250), "250ms");
        assert_eq!(format_duration_ms(999), "999ms");
    }

    #[test]
    fn test_format_duration_seconds() {
        assert_eq!(format_duration_ms(1_000), "1.0s");
        assert_eq!(format_duration_ms(3_400), "3.4s");
        assert_eq!(format_duration_ms(59_999), "60.0s");
    }

    #[test]
    fn test_format_duration_minutes() {
        assert_eq!(format_duration_ms(60_000), "1m 0s");
        assert_eq!(format_duration_ms(125_000), "2m 5s");
        assert_eq!(format_duration_ms(3_600_000), "60m 0s");
    }

    // -- format_table tests ------------------------------------------------

    #[test]
    fn test_format_table_empty_headers() {
        let result = format_table(&[], &[]);
        assert_eq!(result, "");
    }

    #[test]
    fn test_format_table_headers_only() {
        let result = format_table(&["Name", "Age"], &[]);
        let lines: Vec<&str> = result.lines().collect();
        assert_eq!(lines.len(), 2); // header + separator
        assert!(lines[0].contains("Name"));
        assert!(lines[0].contains("Age"));
        // Separator should be all ─ characters
        assert!(lines[1].chars().all(|c| c == '\u{2500}'));
    }

    #[test]
    fn test_format_table_alignment() {
        let headers = &["Model", "Cost"];
        let rows = vec![
            vec!["fixture-short".to_string(), "$2.50".to_string()],
            vec!["fixture-model-long".to_string(), "$15.00".to_string()],
        ];
        let result = format_table(headers, &rows);
        let lines: Vec<&str> = result.lines().collect();
        assert_eq!(lines.len(), 4); // header + separator + 2 data rows

        // The widest fixture cell in col 0 determines the padding for every
        // row, so each row is padded to at least that width.
        assert!(lines[0].starts_with("Model"));
        assert!(lines[2].starts_with("fixture-short"));
        assert!(lines[3].starts_with("fixture-model-long"));
    }

    #[test]
    fn format_table_strips_escape_sequences_from_cells() {
        let headers = &["Provider", "URL"];
        let rows = vec![vec![
            "evil\u{1b}]52;c;cm0gLXJmIC8=\u{7}corp".to_string(),
            "https://e.co\u{1b}[2J\u{1b}[31m".to_string(),
        ]];
        let result = format_table(headers, &rows);

        assert!(!result.contains('\u{1b}'), "escape survived: {result:?}");
        assert!(
            !result.contains("cm0gLXJmIC8="),
            "OSC 52 payload survived: {result:?}"
        );
        assert!(!result.contains("[2J"), "screen clear survived: {result:?}");
        assert!(result.contains("evilcorp"), "text was mangled: {result:?}");
    }

    #[test]
    fn test_format_table_missing_cells() {
        let headers = &["A", "B", "C"];
        let rows = vec![
            vec!["1".to_string()], // only 1 cell, B and C should be blank
        ];
        let result = format_table(headers, &rows);
        let lines: Vec<&str> = result.lines().collect();
        assert_eq!(lines.len(), 3); // header + sep + 1 row
                                    // Row should contain "1" and two blank-padded cells
        assert!(lines[2].starts_with('1'));
    }
}

/// What a model switch says it did, in the names a person knows: the model's
/// catalog name and the route's label, never the raw ids. A plan without Cloud
/// in the CLI is told that instead, never a cloud model and route it cannot run
/// (decision E49).
pub fn model_switched_notice(
    model_id: &str,
    provider: &crate::models::Provider,
    plan_without_cloud: Option<&str>,
) -> String {
    if let Some(plan) = plan_without_cloud {
        return crate::plans::plan_without_cloud_notice(plan);
    }
    format!(
        "Switched to {} ({})",
        crate::model_catalog::display_name(model_id),
        crate::design_system::provider_label(provider)
    )
}

#[cfg(test)]
mod launch_lines_tests {
    // CLI-FREE-STATUS-NAMES-CLOUD-MODEL-01
    #[test]
    fn a_plan_without_cloud_launches_naming_its_plan_not_a_cloud_model_or_route() {
        let banner = super::banner_route_text("fixture-model", "managed_cloud", Some("Free"));
        assert_eq!(banner, "(Free plan · Upgrade with /upgrade)");
        let header = super::compact_header_text("managed_cloud", Some("Free"));
        assert!(
            header.contains("Free plan · Upgrade with /upgrade"),
            "{header}"
        );
        for text in [&banner, &header] {
            for leak in ["fixture-model", "managed_cloud", "provider:", " via "] {
                assert!(!text.contains(leak), "{text}");
            }
        }
    }

    // CLI-FREE-STATUS-NAMES-CLOUD-MODEL-01
    /// The REPL launch reads the account itself: a Free account's launch lines
    /// name its plan, whatever the caller does or does not pass.
    #[test]
    fn the_launch_lines_of_a_free_managed_session_name_the_plan_from_the_account() {
        if crate::tier_cache::test_fixture::rerun_in_isolated_home(
            "output::launch_lines_tests::the_launch_lines_of_a_free_managed_session_name_the_plan_from_the_account",
        ) {
            return;
        }
        crate::tier_cache::test_fixture::sign_in_with_plan(&crate::tier_cache::UserTier::Free);
        let cloud = crate::models::Provider::ManagedCloud;
        let (header, banner) = super::launch_text("fixture-model", &cloud);
        assert_eq!(banner, "(Free plan · Upgrade with /upgrade)");
        assert!(
            header.contains("Free plan · Upgrade with /upgrade"),
            "{header}"
        );
        for text in [&banner, &header] {
            for leak in ["fixture-model", "provider:", " via "] {
                assert!(!text.contains(leak), "{text}");
            }
        }
        // The same account on a route of its own keeps naming that route.
        let (header, banner) =
            super::launch_text("fixture-model", &crate::models::Provider::Anthropic);
        assert!(header.contains("provider: "), "{header}");
        assert!(banner.contains("fixture-model via "), "{banner}");
    }

    #[test]
    fn a_paid_or_own_key_launch_keeps_its_model_and_provider() {
        assert_eq!(
            super::banner_route_text("fixture-model", "anthropic", None),
            "(fixture-model via anthropic)"
        );
        assert!(super::compact_header_text("anthropic", None).contains("provider: anthropic"));
    }
}

#[cfg(test)]
mod model_switched_notice_tests {
    #[test]
    fn a_model_switch_names_the_model_and_route_for_people() {
        let notice = super::model_switched_notice(
            "fixture-unlisted-model",
            &crate::models::Provider::ManagedCloud,
            None,
        );
        assert_eq!(notice, "Switched to fixture-unlisted-model (AGI Cloud)");
        assert!(!notice.contains("managed_cloud"));
    }

    // CLI-FREE-STATUS-NAMES-CLOUD-MODEL-01
    #[test]
    fn a_plan_without_cloud_is_told_its_plan_not_a_cloud_model_and_route() {
        let notice = super::model_switched_notice(
            "fixture-unlisted-model",
            &crate::models::Provider::ManagedCloud,
            Some("Free"),
        );
        assert_eq!(
            notice,
            "Free plan has no Cloud in the CLI · Upgrade with /upgrade"
        );
        for leak in ["fixture-unlisted-model", "AGI Cloud", "Managed", "Switched"] {
            assert!(!notice.contains(leak), "{notice}");
        }
    }
}
