use std::ops::Range;

use colored::{ColoredString, Colorize};
use pulldown_cmark::{Event, LinkType, Options, Parser, Tag, TagEnd};

use crate::terminal_style as ts;
use crate::terminal_text::sanitize_terminal_text;

// ---------------------------------------------------------------------------
// Streaming Markdown Renderer
// ---------------------------------------------------------------------------

/// A streaming-capable markdown renderer that processes text chunk by chunk.
///
/// Designed for SSE streaming where text arrives in arbitrary fragments.
/// Buffers incomplete lines and renders complete lines with terminal formatting.
#[derive(Debug)]
pub struct MarkdownRenderer {
    /// Buffered text waiting for a complete line
    buffer: String,
    /// The open code fence, when inside one
    fence: Option<Fence>,
    /// Language tag for the current code block
    code_lang: String,
    /// Accumulated code content for the current block
    code_content: String,
    /// Lines shaped like table rows, held until the block ends
    table_lines: Vec<String>,
    in_list: bool,
    in_indented_code: bool,
    after_blank_line: bool,
    as_written: bool,
    /// Terminal width for horizontal rules (default 80)
    terminal_width: usize,
}

impl Default for MarkdownRenderer {
    fn default() -> Self {
        Self::new()
    }
}

impl MarkdownRenderer {
    pub fn new() -> Self {
        let width = terminal_width();
        Self {
            buffer: String::new(),
            fence: None,
            code_lang: String::new(),
            code_content: String::new(),
            table_lines: Vec::new(),
            in_list: false,
            in_indented_code: false,
            after_blank_line: true,
            as_written: false,
            terminal_width: width,
        }
    }

    /// A renderer that hands every chunk back unformatted, for output a
    /// program reads instead of a person.
    pub fn as_written() -> Self {
        Self {
            as_written: true,
            ..Self::new()
        }
    }

    /// Process a streaming chunk. Returns formatted text to print immediately.
    /// Buffers incomplete lines until a newline arrives.
    pub fn process_chunk(&mut self, chunk: &str) -> String {
        if self.as_written {
            return sanitize_terminal_text(chunk).into_owned();
        }
        self.buffer.push_str(sanitize_terminal_text(chunk).as_ref());

        let mut output = String::new();

        // Process all complete lines (ending with \n)
        while let Some(newline_pos) = self.buffer.find('\n') {
            let line = self.buffer[..newline_pos].to_string();
            self.buffer = self.buffer[newline_pos + 1..].to_string();

            let rendered = self.process_line(&line);
            output.push_str(&rendered);
        }

        output
    }

    /// Flush any remaining buffered content (call at end of response).
    pub fn flush(&mut self) -> String {
        let mut output = String::new();
        if !self.buffer.is_empty() {
            let line = std::mem::take(&mut self.buffer);
            output.push_str(&self.process_line(&line));
        }
        output.push_str(&self.take_table());
        if self.fence.is_some() {
            output.push_str(&self.take_code_block());
        }
        output
    }

    fn take_code_block(&mut self) -> String {
        let rendered = self.render_code_block();
        self.fence = None;
        self.code_lang.clear();
        self.code_content.clear();
        rendered
    }

    /// Process a single complete line.
    fn process_line(&mut self, line: &str) -> String {
        if let Some(fence) = &self.fence {
            if fence.is_closed_by(line) {
                return self.take_code_block();
            }
            self.code_content.push_str(fence.without_indent(line));
            self.code_content.push('\n');
            return String::new();
        }

        if let Some((fence, info)) = Fence::opened_by(line) {
            let output = self.take_table();
            self.fence = Some(fence);
            self.code_lang = info.to_string();
            self.after_blank_line = false;
            return output;
        }

        let trimmed = line.trim_end();
        if is_table_row(trimmed) {
            self.table_lines.push(trimmed.to_string());
            return String::new();
        }

        let mut output = self.take_table();
        output.push_str(&self.render_line(trimmed));
        output
    }

    /// The held rows as a table when the second is a separator, and as the
    /// lines they are otherwise: `|x| + |y|` is not a table.
    fn take_table(&mut self) -> String {
        let lines = std::mem::take(&mut self.table_lines);
        if lines.len() < 2 || !is_table_separator(&lines[1]) {
            return lines.iter().map(|line| self.render_line(line)).collect();
        }
        self.after_blank_line = false;
        let rows: Vec<Vec<String>> = std::iter::once(&lines[0])
            .chain(&lines[2..])
            .map(|line| parse_table_row(line))
            .collect();
        render_table(&rows)
    }

    /// Render a non-code-block line with markdown formatting.
    fn render_line(&mut self, line: &str) -> String {
        // Empty line
        if line.is_empty() {
            self.after_blank_line = true;
            return "\n".to_string();
        }
        let after_blank_line = std::mem::take(&mut self.after_blank_line);
        let indented = line.starts_with("    ") || line.starts_with('\t');
        self.in_indented_code =
            indented && !self.in_list && (after_blank_line || self.in_indented_code);
        if self.in_indented_code {
            return format!("{}\n", ts::success(line));
        }
        if is_list_item(line) {
            self.in_list = true;
        } else if !line.starts_with([' ', '\t']) {
            self.in_list = false;
        }

        // Horizontal rule: --- or *** or ___ (3+ chars)
        if is_horizontal_rule(line) {
            let width = self.terminal_width.min(80);
            let rule = "\u{2500}".repeat(width);
            return format!("{}\n", ts::muted(rule));
        }

        // Headers: # ## ### etc.
        if let Some(header) = parse_header(line) {
            return format!(
                "{} {}\n",
                ts::muted(header.prefix),
                ts::accent_header(header.text)
            );
        }

        // Blockquote: > text
        if let Some(text) = line.strip_prefix("> ") {
            let rendered_text = self.render_inline(text);
            return format!("{} {}\n", ts::muted("\u{2502}"), rendered_text);
        }
        if line == ">" {
            return format!("{}\n", ts::muted("\u{2502}"));
        }

        // Nested list handling -- check before top-level lists
        if let Some((depth, marker, text)) = parse_nested_list(line) {
            let rendered = self.render_inline(text);
            let indent = "  ".repeat(depth + 1);
            let bullet = nested_bullet_marker(depth);
            return match marker {
                ListMarker::Unordered => {
                    format!("{}{} {}\n", indent, ts::accent(bullet), rendered)
                }
                ListMarker::Ordered(num) => {
                    // Right-align numbers within 3 chars
                    format!(
                        "{}{} {}\n",
                        indent,
                        ts::accent(format!("{:>3}.", num)),
                        rendered
                    )
                }
            };
        }

        // Top-level unordered list: - item or * item (but not ** which is bold)
        if let Some(text) = line.strip_prefix("- ") {
            let rendered = self.render_inline(text);
            return format!("  {} {}\n", ts::accent("\u{2022}"), rendered);
        }
        if line.starts_with("* ") && !line.starts_with("**") {
            let text = &line[2..];
            let rendered = self.render_inline(text);
            return format!("  {} {}\n", ts::accent("\u{2022}"), rendered);
        }

        // Top-level numbered list: 1. item, 2. item, etc.
        if let Some((num, text)) = parse_numbered_list(line) {
            let rendered = self.render_inline(text);
            return format!("  {} {}\n", ts::accent(format!("{:>3}.", num)), rendered);
        }

        // Regular text with inline formatting
        let rendered = self.render_inline(line);
        format!("{}\n", rendered)
    }

    /// Render a code block with box-drawing borders and language label.
    fn render_code_block(&self) -> String {
        let mut output = String::new();

        let lang_display = if self.code_lang.is_empty() {
            String::new()
        } else {
            let canonical = canonicalize_language(&self.code_lang);
            format!(" {} ", canonical)
        };

        let border_width = 50;
        let tag_len = lang_display.len();
        let dash_count = if border_width > tag_len + 2 {
            border_width - tag_len - 2
        } else {
            4
        };

        if lang_display.is_empty() {
            output.push_str(&format!(
                "{}{}\n",
                ts::muted("\u{250c}\u{2500}"),
                ts::muted("\u{2500}".repeat(border_width - 2))
            ));
        } else {
            // Language label line: ---- rust ----
            let label_line = format!(
                "{} {} {}",
                ts::muted("\u{2500}".repeat(4)),
                ts::accent_header(lang_display.trim()),
                ts::muted("\u{2500}".repeat(dash_count.saturating_sub(4)))
            );
            output.push_str(&format!("{}\n", label_line));
            // Top border
            output.push_str(&format!(
                "{}{}\n",
                ts::muted("\u{250c}\u{2500}"),
                ts::muted("\u{2500}".repeat(border_width - 2))
            ));
        }

        // Code content in green
        let content = self
            .code_content
            .strip_suffix('\n')
            .unwrap_or(&self.code_content);
        for code_line in content.split('\n') {
            output.push_str(&format!(
                "{} {}\n",
                ts::muted("\u{2502}"),
                ts::success(code_line)
            ));
        }

        // Bottom border
        output.push_str(&format!(
            "{}{}\n",
            ts::muted("\u{2514}"),
            ts::muted("\u{2500}".repeat(border_width - 1))
        ));

        output
    }

    /// Apply inline formatting to a line of text.
    /// Handles: **bold**, *italic*/_italic_, ~~strikethrough~~, `code`, [text](url), bare URLs
    fn render_inline(&self, text: &str) -> String {
        inline_spans(&sanitize_terminal_text(text))
            .iter()
            .map(InlineSpan::render)
            .collect()
    }
}

// ---------------------------------------------------------------------------
// Code fences
// ---------------------------------------------------------------------------

#[derive(Debug)]
struct Fence {
    marker: char,
    length: usize,
    indent: usize,
}

impl Fence {
    /// The fence `line` opens, with its info string. Any indent counts: a
    /// fence inside a list item is indented by the item, not by choice.
    fn opened_by(line: &str) -> Option<(Self, &str)> {
        let text = line.trim_start_matches([' ', '\t']);
        let marker = text.chars().next().filter(|c| matches!(c, '`' | '~'))?;
        let info = text.trim_start_matches(marker);
        let length = text.len() - info.len();
        if length < 3 || (marker == '`' && info.contains('`')) {
            return None;
        }
        let fence = Self {
            marker,
            length,
            indent: line.len() - text.len(),
        };
        Some((fence, info.trim()))
    }

    fn is_closed_by(&self, line: &str) -> bool {
        let text = line.trim();
        text.len() >= self.length && text.chars().all(|c| c == self.marker)
    }

    fn without_indent<'a>(&self, line: &'a str) -> &'a str {
        let own = line.len() - line.trim_start_matches([' ', '\t']).len();
        &line[own.min(self.indent)..]
    }
}

// ---------------------------------------------------------------------------
// Inline markup
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
struct InlineStyle {
    bold: bool,
    italic: bool,
    strike: bool,
    link: bool,
}

#[derive(Debug)]
enum InlineSpan {
    Text(InlineStyle, String),
    Code(String),
    LinkTarget(String),
}

impl InlineSpan {
    fn render(&self) -> String {
        match self {
            Self::Code(code) => format!("{}{}{}", ts::muted("`"), ts::code(code), ts::muted("`")),
            Self::LinkTarget(url) => format!(" {}", ts::muted(format!("({url})"))),
            Self::Text(style, text) if style.link => ts::link(text).to_string(),
            Self::Text(style, text) if *style == InlineStyle::default() => link_bare_urls(text),
            Self::Text(style, text) => {
                let mut styled = if style.italic {
                    ts::muted(text)
                } else {
                    ColoredString::from(text.as_str())
                };
                if style.bold {
                    styled = styled.bold();
                }
                if style.strike {
                    styled = styled.strikethrough();
                }
                styled.to_string()
            }
        }
    }
}

fn link_bare_urls(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut result = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == 'h' {
            if let Some((url, end)) = extract_bare_url(&chars, i) {
                result.push_str(&ts::link(url).to_string());
                i = end;
                continue;
            }
        }
        result.push(chars[i]);
        i += 1;
    }
    result
}

fn inline_spans(text: &str) -> Vec<InlineSpan> {
    // The leading dot keeps the line from reading as a block (`1. x`, `# x`, a
    // link definition) and still lets emphasis open right after it.
    let source = format!(".{text}");
    let mut spans: Vec<InlineSpan> = Vec::new();
    let mut style = InlineStyle::default();
    let mut target: Option<String> = None;
    for event in shown_events(&source, Options::ENABLE_STRIKETHROUGH) {
        match event {
            Event::Start(Tag::Emphasis) => style.italic = true,
            Event::End(TagEnd::Emphasis) => style.italic = false,
            Event::Start(Tag::Strong) => style.bold = true,
            Event::End(TagEnd::Strong) => style.bold = false,
            Event::Start(Tag::Strikethrough) => style.strike = true,
            Event::End(TagEnd::Strikethrough) => style.strike = false,
            Event::Start(Tag::Link {
                link_type,
                dest_url,
                ..
            }) => {
                style.link = true;
                target = (!matches!(link_type, LinkType::Autolink | LinkType::Email))
                    .then(|| dest_url.to_string());
            }
            Event::End(TagEnd::Link) => {
                style.link = false;
                spans.extend(target.take().map(InlineSpan::LinkTarget));
            }
            Event::Code(code) => spans.push(InlineSpan::Code(code.to_string())),
            Event::Text(part) => match spans.last_mut() {
                Some(InlineSpan::Text(last, open)) if *last == style => open.push_str(&part),
                _ => spans.push(InlineSpan::Text(style, part.to_string())),
            },
            _ => {}
        }
    }
    if let Some(InlineSpan::Text(_, first)) = spans.first_mut() {
        first.remove(0);
    }
    spans
}

/// Markdown events in which everything the author wrote is either markup or
/// text. The parser on its own reports HTML, images, link definitions and
/// surplus table cells in ways a terminal renderer would drop, and reads as
/// emphasis some shapes that are text in answers about code.
pub(crate) fn shown_events(source: &str, options: Options) -> Vec<Event<'_>> {
    let parser = Parser::new_ext(source, options);
    let mut definitions: Vec<Range<usize>> = parser
        .reference_definitions()
        .iter()
        .map(|(_, definition)| definition.span.clone())
        .collect();
    definitions.sort_by_key(|span| std::cmp::Reverse(span.start));

    let mut events: Vec<Event<'_>> = Vec::new();
    let mut open_tags = 0usize;
    let mut kept_delimiters: Vec<Option<&str>> = Vec::new();
    let mut image_urls: Vec<String> = Vec::new();
    let mut last_cell_end = 0usize;
    for (event, range) in parser.into_offset_iter() {
        if open_tags == 0 {
            while let Some(span) = definitions.pop_if(|span| span.end <= range.start) {
                push_definition(&mut events, &source[span]);
            }
        }
        match &event {
            Event::Start(_) => open_tags += 1,
            Event::End(_) => open_tags = open_tags.saturating_sub(1),
            _ => {}
        }
        match event {
            Event::Start(tag @ (Tag::Emphasis | Tag::Strong | Tag::Strikethrough)) => {
                let kept = literal_delimiter(source, &range, &tag);
                events.push(kept.map_or(Event::Start(tag), |mark| Event::Text(mark.into())));
                kept_delimiters.push(kept);
            }
            Event::End(tag @ (TagEnd::Emphasis | TagEnd::Strong | TagEnd::Strikethrough)) => {
                let kept = kept_delimiters.pop().flatten();
                events.push(kept.map_or(Event::End(tag), |mark| Event::Text(mark.into())));
            }
            Event::Start(Tag::Image { dest_url, .. }) => image_urls.push(dest_url.to_string()),
            Event::End(TagEnd::Image) => {
                if let Some(url) = image_urls.pop().filter(|url| !url.is_empty()) {
                    events.push(Event::Text(format!(" ({url})").into()));
                }
            }
            Event::Text(part) => {
                if keeps_backslash(source, range.start) {
                    events.push(Event::Text("\\".into()));
                }
                events.push(Event::Text(part));
            }
            Event::HardBreak if source[range.clone()].starts_with('\\') => {
                events.extend([Event::Text("\\".into()), Event::SoftBreak]);
            }
            Event::InlineHtml(html) => events.push(Event::Text(html)),
            Event::Start(Tag::HtmlBlock) => events.push(Event::Start(Tag::Paragraph)),
            Event::End(TagEnd::HtmlBlock) => events.push(Event::End(TagEnd::Paragraph)),
            Event::Html(html) => {
                for line in html.split_inclusive('\n') {
                    events.push(Event::Text(line.trim_end_matches('\n').to_string().into()));
                    if line.ends_with('\n') {
                        events.push(Event::SoftBreak);
                    }
                }
            }
            Event::End(TagEnd::TableCell) => {
                last_cell_end = range.end;
                events.push(Event::End(TagEnd::TableCell));
            }
            Event::End(TagEnd::TableRow) => {
                let surplus = source[last_cell_end.min(range.end)..range.end]
                    .trim_matches(|c: char| c == '|' || c.is_whitespace());
                if !surplus.is_empty() {
                    if let Some(cell_end) = events.pop() {
                        events.extend([Event::Text(format!(" | {surplus}").into()), cell_end]);
                    }
                }
                events.push(Event::End(TagEnd::TableRow));
            }
            other => events.push(other),
        }
    }
    while let Some(span) = definitions.pop() {
        push_definition(&mut events, &source[span]);
    }
    events
}

fn push_definition<'a>(events: &mut Vec<Event<'a>>, definition: &'a str) {
    events.extend([
        Event::Start(Tag::Paragraph),
        Event::Text(definition.trim_end().into()),
        Event::End(TagEnd::Paragraph),
    ]);
}

/// The delimiter that has to stay on screen because the run it opens is text,
/// or `None` for real emphasis. CommonMark leaves `a_b_c` alone by itself; these
/// are the shapes it reads as emphasis and people write in answers about code:
/// `2*3*4`, `x**2`, `__init__`, `src/*.ts and lib/*.ts`, `~5`, `/a/_b_/c`.
pub(crate) fn literal_delimiter<'a>(
    source: &'a str,
    run: &Range<usize>,
    tag: &Tag<'_>,
) -> Option<&'a str> {
    let length = match tag {
        Tag::Strong => 2,
        Tag::Strikethrough if source[run.start..].starts_with("~~") => 2,
        _ => 1,
    };
    let delimiter = source.get(run.start..run.start + length)?;
    let content = source.get(run.start + length..run.end.checked_sub(length)?)?;
    let before = source[..run.start].chars().next_back();
    let mut after = source[run.end..].chars();

    let glued_to_a_word = before.is_some_and(|c| {
        c.is_ascii_alphanumeric()
            || matches!(
                c,
                '/' | '.' | '\\' | '=' | ')' | ']' | '$' | '%' | '@' | '&'
            )
    });
    let glued_to_a_path = matches!(after.next(), Some('.' | '/'))
        && after.next().is_some_and(|c| c.is_ascii_alphanumeric());
    let identifier = delimiter == "__"
        && content
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_');
    let empty = !content.chars().any(char::is_alphanumeric);
    // The dot `inline_spans` puts before a line is not part of the text.
    let at_line_start = run.start == 1 && before == Some('.');
    let literal = delimiter == "~"
        || (glued_to_a_word && !at_line_start)
        || glued_to_a_path
        || identifier
        || empty;
    literal.then_some(delimiter)
}

/// Whether the text at `start` follows a backslash that escapes nothing a
/// reader would call markup, as in `C:\(old)`, `\(x^2\)` or `\\server`.
fn keeps_backslash(source: &str, start: usize) -> bool {
    let escapes = source[..start]
        .bytes()
        .rev()
        .take_while(|byte| *byte == b'\\')
        .count();
    if escapes % 2 == 0 {
        return false;
    }
    match source[start..].chars().next() {
        Some('.') => !source[..start - 1].ends_with(|c: char| c.is_ascii_digit()),
        Some(c) => !matches!(
            c,
            '`' | '*' | '_' | '~' | '[' | ']' | '<' | '>' | '#' | '|' | '+' | '-' | '!'
        ),
        None => false,
    }
}

/// Render a markdown table with box-drawing borders.
fn render_table(rows: &[Vec<String>]) -> String {
    if rows.is_empty() {
        return String::new();
    }

    // Determine column count and max widths
    let col_count = rows.iter().map(|r| r.len()).max().unwrap_or(0);
    if col_count == 0 {
        eprintln!("[markdown] Warning: table has rows but all are empty");
        return String::new();
    }

    let mut col_widths = vec![0usize; col_count];
    for row in rows {
        for (i, cell) in row.iter().enumerate() {
            if i < col_count {
                col_widths[i] = col_widths[i].max(cell.len());
            }
        }
    }

    // Enforce minimum width of 3 per column
    for w in &mut col_widths {
        *w = (*w).max(3);
    }

    let mut output = String::new();

    // Top border: ┌─────┬─────┐
    output.push_str(&build_table_border(
        &col_widths,
        "\u{250c}",
        "\u{252c}",
        "\u{2510}",
    ));

    for (row_idx, row) in rows.iter().enumerate() {
        // Data row: │ cell │ cell │
        let mut line = String::new();
        line.push_str(&ts::muted("\u{2502}").to_string());
        for (i, width) in col_widths.iter().enumerate() {
            let cell = row.get(i).map(|s| s.as_str()).unwrap_or("");
            line.push_str(&format!(
                " {:<width$} {}",
                cell,
                ts::muted("\u{2502}"),
                width = width
            ));
        }
        line.push('\n');
        output.push_str(&line);

        // After header row (first row), draw separator: ├─────┼─────┤
        if row_idx == 0 && rows.len() > 1 {
            output.push_str(&build_table_border(
                &col_widths,
                "\u{251c}",
                "\u{253c}",
                "\u{2524}",
            ));
        }
    }

    // Bottom border: └─────┴─────┘
    output.push_str(&build_table_border(
        &col_widths,
        "\u{2514}",
        "\u{2534}",
        "\u{2518}",
    ));

    output
}

// ---------------------------------------------------------------------------
// Table helpers
// ---------------------------------------------------------------------------

pub struct MarkdownTable {
    pub header: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

pub fn tables_in(text: &str) -> Vec<MarkdownTable> {
    let lines: Vec<&str> = text.lines().collect();
    let mut tables = Vec::new();
    let mut i = 0;
    while i + 1 < lines.len() {
        if !is_table_row(lines[i]) || !is_table_separator(lines[i + 1]) {
            i += 1;
            continue;
        }
        let header = parse_table_row(lines[i]);
        let mut rows = Vec::new();
        let mut next = i + 2;
        while next < lines.len() && is_table_row(lines[next]) {
            let mut row = parse_table_row(lines[next]);
            row.resize(header.len(), String::new());
            rows.push(row);
            next += 1;
        }
        tables.push(MarkdownTable { header, rows });
        i = next;
    }
    tables
}

/// Check if a line looks like a table row (starts and ends with |, or starts with |).
fn is_table_row(line: &str) -> bool {
    let trimmed = line.trim();
    trimmed.starts_with('|') && trimmed.ends_with('|') && trimmed.len() >= 3
}

/// Check if a line is a table separator row (e.g., |---|---|).
fn is_table_separator(line: &str) -> bool {
    let trimmed = line.trim();
    if !trimmed.starts_with('|') {
        return false;
    }
    // Separator rows contain only |, -, :, and spaces
    trimmed
        .chars()
        .all(|c| c == '|' || c == '-' || c == ':' || c == ' ')
}

/// Parse a table row into cells (strips leading/trailing |).
fn parse_table_row(line: &str) -> Vec<String> {
    let trimmed = line.trim();
    let inner = trimmed.strip_prefix('|').unwrap_or(trimmed);
    let inner = inner
        .strip_suffix('|')
        .filter(|rest| !rest.ends_with('\\'))
        .unwrap_or(inner);
    let mut cells = Vec::new();
    let mut cell = String::new();
    for c in inner.chars() {
        if c != '|' {
            cell.push(c);
        } else if cell.ends_with('\\') {
            cell.pop();
            cell.push('|');
        } else {
            cells.push(cell.trim().to_string());
            cell.clear();
        }
    }
    cells.push(cell.trim().to_string());
    cells
}

/// Build a table border line using box-drawing characters.
fn build_table_border(col_widths: &[usize], left: &str, mid: &str, right: &str) -> String {
    let mut line = String::new();
    line.push_str(&ts::muted(left).to_string());
    for (i, width) in col_widths.iter().enumerate() {
        // +2 for the spaces around cell content
        line.push_str(&ts::muted("\u{2500}".repeat(width + 2)).to_string());
        if i < col_widths.len() - 1 {
            line.push_str(&ts::muted(mid).to_string());
        }
    }
    line.push_str(&ts::muted(right).to_string());
    line.push('\n');
    line
}

// ---------------------------------------------------------------------------
// Nested list helpers
// ---------------------------------------------------------------------------

#[derive(Debug, PartialEq)]
enum ListMarker {
    Unordered,
    Ordered(usize),
}

/// Parse a nested list item. Returns (depth, marker_type, text) if it's a nested item.
/// Depth 0 = 2-space indent, depth 1 = 4-space indent, etc.
fn parse_nested_list(line: &str) -> Option<(usize, ListMarker, &str)> {
    // Must have leading whitespace
    if !line.starts_with(' ') && !line.starts_with('\t') {
        return None;
    }

    // Count leading spaces
    let leading_spaces = line.len() - line.trim_start().len();
    if leading_spaces == 0 {
        return None;
    }

    let trimmed = line.trim_start();

    // Unordered: - item or * item
    if let Some(text) = trimmed.strip_prefix("- ") {
        let depth = (leading_spaces / 2).saturating_sub(1);
        return Some((depth, ListMarker::Unordered, text));
    }
    if trimmed.starts_with("* ") && !trimmed.starts_with("**") {
        let text = &trimmed[2..];
        let depth = (leading_spaces / 2).saturating_sub(1);
        return Some((depth, ListMarker::Unordered, text));
    }

    // Ordered: 1. item, 12. item, etc.
    if let Some((num_str, text)) = parse_numbered_list(trimmed) {
        let depth = (leading_spaces / 2).saturating_sub(1);
        let num: usize = num_str.parse().unwrap_or(1);
        return Some((depth, ListMarker::Ordered(num), text));
    }

    None
}

fn is_list_item(line: &str) -> bool {
    let text = line.trim_start();
    text.starts_with("- ") || text.starts_with("* ") || parse_numbered_list(text).is_some()
}

/// Return the bullet marker for a given nesting depth.
fn nested_bullet_marker(depth: usize) -> &'static str {
    match depth % 4 {
        0 => "\u{2022}", // bullet
        1 => "\u{25e6}", // open bullet
        2 => "\u{25aa}", // small filled square
        _ => "\u{25ab}", // small open square
    }
}

// ---------------------------------------------------------------------------
// Language alias canonicalization
// ---------------------------------------------------------------------------

/// Canonicalize short language aliases to full names.
fn canonicalize_language(lang: &str) -> &str {
    match lang.to_lowercase().as_str() {
        "js" => "javascript",
        "ts" => "typescript",
        "py" => "python",
        "rb" => "ruby",
        "sh" => "bash",
        "yml" => "yaml",
        "md" => "markdown",
        "rs" => "rust",
        "kt" => "kotlin",
        "cs" => "csharp",
        "ex" => "elixir",
        "hs" => "haskell",
        _ => lang,
    }
}

// ---------------------------------------------------------------------------
// Bare URL extraction
// ---------------------------------------------------------------------------

pub fn web_links(text: &str) -> Vec<(Option<String>, String)> {
    let chars: Vec<char> = text.chars().collect();
    let mut links: Vec<(Option<String>, String)> = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let found = match chars[i] {
            '[' => extract_link(&chars, i).map(|(label, url, end)| (Some(label), url, end)),
            'h' => extract_bare_url(&chars, i).map(|(url, end)| (None, url, end)),
            _ => None,
        };
        let Some((label, url, end)) = found else {
            i += 1;
            continue;
        };
        let url = url.trim().to_string();
        let is_web = url.starts_with("https://") || url.starts_with("http://");
        if is_web && !links.iter().any(|(_, seen)| *seen == url) {
            links.push((label.filter(|label| !label.trim().is_empty()), url));
        }
        i = end;
    }
    links
}

/// Extract a bare URL starting with http:// or https:// at position i.
/// Returns (url_string, index_after_url).
fn extract_bare_url(chars: &[char], start: usize) -> Option<(String, usize)> {
    let remaining: String = chars[start..].iter().collect();

    // Must start with http:// or https://
    if !remaining.starts_with("http://") && !remaining.starts_with("https://") {
        return None;
    }

    // URL ends at whitespace, ), ], >, or end of string
    let mut end = start;
    while end < chars.len() {
        let c = chars[end];
        if c.is_whitespace() || c == ')' || c == ']' || c == '>' {
            break;
        }
        end += 1;
    }

    if end == start {
        return None;
    }

    // Trim trailing punctuation that's unlikely part of the URL
    while end > start {
        let c = chars[end - 1];
        if c == '.' || c == ',' || c == ';' || c == ':' || c == '!' || c == '?' {
            end -= 1;
        } else {
            break;
        }
    }

    let url: String = chars[start..end].iter().collect();
    if url.len() < 8 {
        return None; // Too short to be a real URL
    }

    Some((url, end))
}

// ---------------------------------------------------------------------------
// Terminal width
// ---------------------------------------------------------------------------

/// Get terminal width, defaulting to 80 if unavailable.
fn terminal_width() -> usize {
    // Try the COLUMNS env var first
    if let Ok(cols) = std::env::var("COLUMNS") {
        if let Ok(w) = cols.parse::<usize>() {
            if w > 10 {
                return w;
            }
        }
    }
    80
}

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

struct HeaderMatch {
    prefix: String,
    text: String,
}

fn parse_header(line: &str) -> Option<HeaderMatch> {
    let trimmed = line.trim_start();
    if !trimmed.starts_with('#') {
        return None;
    }

    let mut level = 0;
    for ch in trimmed.chars() {
        if ch == '#' {
            level += 1;
        } else {
            break;
        }
    }

    if level > 6 {
        return None;
    }

    let rest = &trimmed[level..];
    if !rest.starts_with(' ') && !rest.is_empty() {
        return None; // Must have space after # marks (or be just #)
    }

    let text = rest.trim().to_string();
    let prefix = "#".repeat(level);

    Some(HeaderMatch { prefix, text })
}

fn is_horizontal_rule(line: &str) -> bool {
    let trimmed = line.trim();
    if trimmed.len() < 3 {
        return false;
    }
    let first = trimmed.chars().next().unwrap_or(' ');
    if first != '-' && first != '*' && first != '_' {
        return false;
    }
    // All chars must be the same (or spaces)
    trimmed.chars().all(|c| c == first || c == ' ')
}

fn parse_numbered_list(line: &str) -> Option<(&str, &str)> {
    let trimmed = line.trim_start();
    let dot_pos = trimmed.find(". ")?;
    let number_part = &trimmed[..dot_pos];

    // Verify all chars before the dot are digits
    if number_part.is_empty() || !number_part.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }

    let text = &trimmed[dot_pos + 2..];
    Some((number_part, text))
}

/// Extract a markdown link: [text](url)
/// Returns (text, url, index_after_closing_paren)
fn extract_link(chars: &[char], start: usize) -> Option<(String, String, usize)> {
    if chars[start] != '[' {
        return None;
    }
    // Find closing ]
    let mut i = start + 1;
    while i < chars.len() && chars[i] != ']' && chars[i] != '\n' {
        i += 1;
    }
    if i >= chars.len() || chars[i] != ']' {
        return None;
    }
    let link_text: String = chars[start + 1..i].iter().collect();
    i += 1;

    // Must be followed by (
    if i >= chars.len() || chars[i] != '(' {
        return None;
    }
    i += 1;

    // Find closing )
    let url_start = i;
    while i < chars.len() && chars[i] != ')' && chars[i] != '\n' {
        i += 1;
    }
    if i >= chars.len() || chars[i] != ')' {
        return None;
    }
    let url: String = chars[url_start..i].iter().collect();
    Some((link_text, url, i + 1))
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_header_rendering() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("# Hello World\n");
        assert!(out.contains("Hello World"));
    }

    #[test]
    fn test_code_block_accumulation() {
        let mut r = MarkdownRenderer::new();
        // Send code block in multiple chunks
        let out1 = r.process_chunk("```rust\n");
        assert!(out1.is_empty()); // Opening fence, no output yet
        let out2 = r.process_chunk("fn main() {\n");
        assert!(out2.is_empty()); // Accumulating
        let out3 = r.process_chunk("}\n```\n");
        assert!(out3.contains("fn main()")); // Now rendered
        assert!(out3.contains("rust")); // Language tag
    }

    #[test]
    fn test_inline_code() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("Use `println!` here\n");
        assert!(out.contains("println!"));
    }

    #[test]
    fn test_bullet_list() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("- first item\n- second item\n");
        // Should contain bullet markers
        assert!(out.contains("first item"));
        assert!(out.contains("second item"));
    }

    #[test]
    fn test_numbered_list() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("1. first\n2. second\n");
        assert!(out.contains("first"));
        assert!(out.contains("second"));
    }

    #[test]
    fn test_bold_text() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("This is **bold** text\n");
        assert!(out.contains("bold"));
    }

    #[test]
    fn test_link() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("[click here](https://example.com)\n");
        assert!(out.contains("click here"));
        assert!(out.contains("https://example.com"));
    }

    #[test]
    fn test_horizontal_rule() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("---\n");
        assert!(out.contains("\u{2500}"));
    }

    #[test]
    fn test_blockquote() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("> quoted text\n");
        assert!(out.contains("quoted text"));
        assert!(out.contains("\u{2502}"));
    }

    #[test]
    fn test_flush_remaining() {
        let mut r = MarkdownRenderer::new();
        // No newline at end -- stays in buffer
        let out = r.process_chunk("partial text");
        assert!(out.is_empty());
        // Flush should emit it
        let flushed = r.flush();
        assert!(flushed.contains("partial text"));
    }

    #[test]
    fn test_streaming_mid_word_chunks() {
        let mut r = MarkdownRenderer::new();
        let out1 = r.process_chunk("Hel");
        assert!(out1.is_empty()); // No newline yet
        let out2 = r.process_chunk("lo ");
        assert!(out2.is_empty()); // Still no newline
        let out3 = r.process_chunk("World\n");
        assert!(out3.contains("Hello World"));
    }

    #[test]
    fn test_unclosed_code_block_flush() {
        let mut r = MarkdownRenderer::new();
        let _ = r.process_chunk("```python\nprint('hi')\n");
        // Code block never closed -- flush should render it anyway
        let flushed = r.flush();
        assert!(flushed.contains("print('hi')"));
    }

    #[test]
    fn test_parse_header_levels() {
        assert!(parse_header("# H1").is_some());
        assert!(parse_header("## H2").is_some());
        assert!(parse_header("### H3").is_some());
        assert!(parse_header("Not a header").is_none());
        assert!(parse_header("#NoSpace").is_none());
    }

    #[test]
    fn test_horizontal_rule_variants() {
        assert!(is_horizontal_rule("---"));
        assert!(is_horizontal_rule("***"));
        assert!(is_horizontal_rule("___"));
        assert!(is_horizontal_rule("- - -"));
        assert!(!is_horizontal_rule("--"));
        assert!(!is_horizontal_rule("hello"));
    }

    #[test]
    fn test_numbered_list_parse() {
        assert!(parse_numbered_list("1. Item").is_some());
        assert!(parse_numbered_list("12. Item").is_some());
        assert!(parse_numbered_list("abc. Item").is_none());
        assert!(parse_numbered_list("No number here").is_none());
    }

    #[test]
    fn test_nested_bullet() {
        // parse_nested_list is the new system; old strip_nested_bullet is removed
        assert!(parse_nested_list("  - nested").is_some());
        assert!(parse_nested_list("    - deep nested").is_some());
        assert!(parse_nested_list("- top level").is_none());
    }

    // ----- New tests for the improvements -----

    #[test]
    fn test_table_rendering_basic() {
        let mut r = MarkdownRenderer::new();
        let out =
            r.process_chunk("| Name | Age |\n| --- | --- |\n| Alice | 30 |\n| Bob | 25 |\n\n");
        // Should contain box-drawing borders
        assert!(out.contains("\u{250c}")); // top-left corner
        assert!(out.contains("\u{2502}")); // vertical bar
        assert!(out.contains("\u{2514}")); // bottom-left corner
        assert!(out.contains("Alice"));
        assert!(out.contains("Bob"));
        assert!(out.contains("30"));
    }

    #[test]
    fn test_table_rendering_column_alignment() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("| Short | LongerColumn |\n|---|---|\n| a | b |\n\n");
        // Column widths should be padded to the widest cell
        assert!(out.contains("Short"));
        assert!(out.contains("LongerColumn"));
        // Separator between header and body
        assert!(out.contains("\u{253c}")); // cross
    }

    #[test]
    fn test_table_separator_detection() {
        assert!(is_table_separator("|---|---|"));
        assert!(is_table_separator("| --- | --- |"));
        assert!(is_table_separator("|:---:|:---:|"));
        assert!(!is_table_separator("| Name | Age |"));
        assert!(!is_table_separator("not a table"));
    }

    #[test]
    fn test_table_row_parsing() {
        let cells = parse_table_row("| Name | Age | City |");
        assert_eq!(cells, vec!["Name", "Age", "City"]);
    }

    #[test]
    fn test_table_flush_at_end() {
        let mut r = MarkdownRenderer::new();
        // Table with no trailing blank line
        let out = r.process_chunk("| A | B |\n|---|---|\n| 1 | 2 |\n");
        // Table is still being accumulated (no non-table line to trigger flush)
        // Need to flush explicitly
        let flushed = r.flush();
        let combined = format!("{}{}", out, flushed);
        assert!(combined.contains("1"));
        assert!(combined.contains("2"));
    }

    #[test]
    fn test_horizontal_rule_colored() {
        let mut r = MarkdownRenderer::new();
        let out1 = r.process_chunk("---\n");
        assert!(out1.contains("\u{2500}"));

        let mut r2 = MarkdownRenderer::new();
        let out2 = r2.process_chunk("***\n");
        assert!(out2.contains("\u{2500}"));

        let mut r3 = MarkdownRenderer::new();
        let out3 = r3.process_chunk("___\n");
        assert!(out3.contains("\u{2500}"));
    }

    #[test]
    fn test_horizontal_rule_width() {
        let mut r = MarkdownRenderer::new();
        r.terminal_width = 40;
        let out = r.process_chunk("---\n");
        // Count the horizontal line chars (each is 3 bytes for the unicode char)
        let dash_count = out.matches('\u{2500}').count();
        assert_eq!(dash_count, 40);
    }

    #[test]
    fn test_link_rendering_styled() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("[docs](https://docs.rs)\n");
        // Link text and URL should both appear
        assert!(out.contains("docs"));
        assert!(out.contains("https://docs.rs"));
    }

    #[test]
    fn test_bare_url_detection() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("Visit https://example.com for details\n");
        assert!(out.contains("https://example.com"));
    }

    #[test]
    fn test_bare_url_extraction() {
        let chars: Vec<char> = "https://example.com rest".chars().collect();
        let result = extract_bare_url(&chars, 0);
        assert!(result.is_some());
        let (url, end) = result.unwrap();
        assert_eq!(url, "https://example.com");
        assert_eq!(end, 19);
    }

    #[test]
    fn test_bare_url_trims_trailing_punctuation() {
        let chars: Vec<char> = "https://example.com.".chars().collect();
        let result = extract_bare_url(&chars, 0);
        assert!(result.is_some());
        let (url, _end) = result.unwrap();
        assert_eq!(url, "https://example.com");
    }

    #[test]
    fn test_bare_url_not_matched_for_plain_text() {
        let chars: Vec<char> = "hello world".chars().collect();
        let result = extract_bare_url(&chars, 0);
        assert!(result.is_none());
    }

    #[test]
    fn test_nested_list_depth_markers() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk(
            "- top\n  - level 1\n    - level 2\n      - level 3\n        - level 4\n",
        );
        assert!(out.contains("\u{2022}")); // bullet (top + depth 0)
        assert!(out.contains("\u{25e6}")); // open bullet (depth 1)
        assert!(out.contains("\u{25aa}")); // small filled square (depth 2)
        assert!(out.contains("\u{25ab}")); // small open square (depth 3)
    }

    #[test]
    fn test_nested_list_parsing() {
        // 2-space indent, depth 0
        let r = parse_nested_list("  - item");
        assert!(r.is_some());
        let (depth, marker, text) = r.unwrap();
        assert_eq!(depth, 0);
        assert_eq!(marker, ListMarker::Unordered);
        assert_eq!(text, "item");

        // 4-space indent, depth 1
        let r2 = parse_nested_list("    - deeper");
        assert!(r2.is_some());
        let (depth2, _, _) = r2.unwrap();
        assert_eq!(depth2, 1);

        // No indent = not nested
        assert!(parse_nested_list("- top").is_none());
    }

    #[test]
    fn test_nested_ordered_list() {
        let r = parse_nested_list("    1. first nested");
        assert!(r.is_some());
        let (depth, marker, text) = r.unwrap();
        assert_eq!(depth, 1);
        assert_eq!(marker, ListMarker::Ordered(1));
        assert_eq!(text, "first nested");
    }

    #[test]
    fn test_nested_list_right_aligned_numbers() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("  1. first\n  10. tenth\n");
        // Both should contain the numbers
        assert!(out.contains("1."));
        assert!(out.contains("10."));
    }

    #[test]
    fn test_strikethrough() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("This is ~~deleted~~ text\n");
        assert!(out.contains("deleted"));
    }

    fn plain(text: &str) -> String {
        inline_spans(text)
            .iter()
            .map(|span| match span {
                InlineSpan::Text(_, text) | InlineSpan::Code(text) => text.clone(),
                InlineSpan::LinkTarget(url) => format!(" ({url})"),
            })
            .collect()
    }

    #[test]
    fn text_that_only_looks_like_emphasis_stays_as_written() {
        for text in [
            "",
            "a_b_c",
            "the snake_case_name and MAX_OLD_SPACE",
            "2*3*4 = 24",
            "x**2 + y**2",
            "__init__ and __main__.py",
            "src/*.ts and lib/*.ts",
            "*.rs,*.ts",
            "~5 to ~10, or ~5~6",
            "/a/_b_/c and https://example.com/_next_/x?q=_a_",
            "Vec<String>, <T>, <b>bold</b>, a<br>b and <!-- note -->",
            "C:\\(old)\\.agi and \\\\server\\share",
            "$a_1 + b_2$",
            "1. not a list here",
            "# not a heading here",
            "[1]: https://example.com",
            "    indented",
            "a * b * c",
            "2 < 3 > 1 & 4",
        ] {
            assert_eq!(plain(text), text);
        }
    }

    #[test]
    fn real_markup_is_taken_out_and_nothing_else() {
        for (text, shown) in [
            (
                "**bold** and *it* and _it_ and ~~gone~~",
                "bold and it and it and gone",
            ),
            ("(**bold**), \"*it*\"", "(bold), \"it\""),
            ("***both***", "both"),
            ("**Note**s", "Notes"),
            ("这是*重点*内容", "这是重点内容"),
            ("a\\_b and \\*c\\*", "a_b and *c*"),
            ("`a_b_c` and ``x`y``", "a_b_c and x`y"),
            ("[docs](https://docs.rs)", "docs (https://docs.rs)"),
            (
                "![chart](https://e.com/a_b.png)",
                "chart (https://e.com/a_b.png)",
            ),
            ("<https://e.com/a_b>", "https://e.com/a_b"),
        ] {
            assert_eq!(plain(text), shown, "{text}");
        }
    }

    fn rendered(text: &str) -> String {
        let mut renderer = MarkdownRenderer::new();
        let mut out = renderer.process_chunk(text);
        out.push_str(&renderer.flush());
        sanitize_terminal_text(&out).into_owned()
    }

    #[test]
    fn code_keeps_every_character_wherever_its_fence_stands() {
        let code = "def __init__(self, *args, **kw):\n    # one\n\n    return a_b_c * 2 * 3\n\n";
        let body = |indent: &str| -> String {
            code.lines()
                .map(|line| format!("{indent}{line}\n"))
                .collect()
        };
        for source in [
            format!("```python\n{}```\n", body("")),
            format!("~~~\n{}~~~\n", body("")),
            format!("1. Step\n\n   ```python\n{}   ```\n", body("   ")),
            format!("````md\n{}```js\n```\n````", body("")),
            format!("```python\n{}", body("")),
        ] {
            let shown = rendered(&source);
            for line in code.lines() {
                assert!(
                    shown.contains(&format!("\u{2502} {line}\n")),
                    "{line:?} of {source:?} is missing:\n{shown}"
                );
            }
        }
        let indented = "Run:\n\n    make *.o __all__\n    # done\n\nThen stop.\n";
        assert_eq!(rendered(indented), indented);
    }

    #[test]
    fn lines_with_bars_are_a_table_only_with_a_separator() {
        assert_eq!(rendered("|x| + |y|\n|a_b|\n"), "|x| + |y|\n|a_b|\n");
        let table = rendered("| Name | Use |\n|---|---|\n| `a\\|b` | c_d_e | extra |\n");
        for cell in ["Name", "Use", "`a|b`", "c_d_e", "extra"] {
            assert!(table.contains(cell), "{cell} is missing:\n{table}");
        }
    }

    #[test]
    fn output_for_a_program_is_the_answer_as_it_came() {
        let answer =
            "# Title\n\n**a** `b` c_d_e <T>\n\n| x | y |\n|---|---|\n```rs\nfn a() {}\n```";
        let mut renderer = MarkdownRenderer::as_written();
        let mut out = String::new();
        for chunk in answer.split_inclusive(' ') {
            out.push_str(&renderer.process_chunk(chunk));
        }
        out.push_str(&renderer.flush());
        assert_eq!(out, answer);
    }

    #[test]
    fn test_language_aliases() {
        assert_eq!(canonicalize_language("js"), "javascript");
        assert_eq!(canonicalize_language("ts"), "typescript");
        assert_eq!(canonicalize_language("py"), "python");
        assert_eq!(canonicalize_language("rb"), "ruby");
        assert_eq!(canonicalize_language("sh"), "bash");
        assert_eq!(canonicalize_language("yml"), "yaml");
        assert_eq!(canonicalize_language("md"), "markdown");
        assert_eq!(canonicalize_language("rs"), "rust");
        assert_eq!(canonicalize_language("kt"), "kotlin");
        assert_eq!(canonicalize_language("cs"), "csharp");
    }

    #[test]
    fn test_language_alias_case_insensitive() {
        assert_eq!(canonicalize_language("JS"), "javascript");
        assert_eq!(canonicalize_language("Ts"), "typescript");
        assert_eq!(canonicalize_language("PY"), "python");
    }

    #[test]
    fn test_language_alias_passthrough() {
        // Full names should pass through unchanged
        assert_eq!(canonicalize_language("rust"), "rust");
        assert_eq!(canonicalize_language("python"), "python");
        assert_eq!(canonicalize_language("javascript"), "javascript");
    }

    #[test]
    fn test_code_block_language_label() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("```js\nconsole.log('hi');\n```\n");
        // Should show canonicalized language name
        assert!(out.contains("javascript"));
        assert!(out.contains("console.log"));
    }

    #[test]
    fn test_code_block_no_language() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk("```\nsome code\n```\n");
        assert!(out.contains("some code"));
        // Should not contain language label line
        assert!(!out.contains("javascript"));
    }

    #[test]
    fn test_is_table_row() {
        assert!(is_table_row("| A | B |"));
        assert!(is_table_row("|A|B|"));
        assert!(!is_table_row("| only start"));
        assert!(!is_table_row("no pipes"));
        assert!(!is_table_row("||")); // too short
    }

    #[test]
    fn streamed_ansi_escapes_never_reach_the_terminal() {
        let mut r = MarkdownRenderer::new();
        let out = r.process_chunk(
            "see \u{1b}]52;c;cm0gLXJmIC8=\u{7}this \u{1b}[2J\u{1b}[31mfake\u{1b}[0m\n",
        );
        assert!(!out.contains("]52;c;"), "OSC 52 survived: {out:?}");
        assert!(
            !out.contains("cm0gLXJmIC8="),
            "OSC 52 payload survived: {out:?}"
        );
        assert!(!out.contains("[2J"), "screen-clear CSI survived: {out:?}");
        assert!(out.contains("see this fake"), "text was mangled: {out:?}");
    }

    #[test]
    fn escape_split_across_stream_chunks_cannot_reassemble() {
        let mut r = MarkdownRenderer::new();
        let mut seen = String::new();
        for chunk in ["ok \u{1b}", "]52;c;cm0gLXJmIC8=", "\u{7}done\n"] {
            seen.push_str(&r.process_chunk(chunk));
        }
        seen.push_str(&r.flush());

        assert!(
            !seen.contains('\u{1b}'),
            "a split escape reassembled: {seen:?}"
        );
        assert!(seen.contains("done"), "text was dropped: {seen:?}");
    }

    #[test]
    fn flushed_partial_line_strips_escapes() {
        let mut r = MarkdownRenderer::new();
        let _ = r.process_chunk("tail \u{1b}[8mhidden");
        let out = r.flush();
        assert!(!out.contains("[8m"), "conceal CSI survived flush: {out:?}");
        assert!(out.contains("tail hidden"), "text was mangled: {out:?}");
    }

    #[test]
    fn code_block_content_strips_escapes() {
        let mut r = MarkdownRenderer::new();
        let _ = r.process_chunk("```sh\n");
        let _ = r.process_chunk("echo \u{1b}]0;pwned\u{7}ok\n");
        let out = r.process_chunk("```\n");
        assert!(
            !out.contains("pwned"),
            "OSC title survived code block: {out:?}"
        );
        assert!(out.contains("echo ok"), "code was mangled: {out:?}");
    }

    #[test]
    fn render_inline_strips_escapes_at_the_sink() {
        let r = MarkdownRenderer::new();
        let out = r.render_inline("run \u{1b}]52;c;cm0gLXJmIC8=\u{7}now\u{1b}[2J\u{1b}[31m!");

        assert!(!out.contains("]52;c;"), "OSC 52 survived: {out:?}");
        assert!(
            !out.contains("cm0gLXJmIC8="),
            "OSC 52 payload survived: {out:?}"
        );
        assert!(!out.contains("[2J"), "screen-clear CSI survived: {out:?}");
        assert!(out.contains("run now!"), "text was mangled: {out:?}");
    }

    #[test]
    fn test_nested_bullet_marker_cycle() {
        assert_eq!(nested_bullet_marker(0), "\u{2022}");
        assert_eq!(nested_bullet_marker(1), "\u{25e6}");
        assert_eq!(nested_bullet_marker(2), "\u{25aa}");
        assert_eq!(nested_bullet_marker(3), "\u{25ab}");
        // Cycles back
        assert_eq!(nested_bullet_marker(4), "\u{2022}");
        assert_eq!(nested_bullet_marker(5), "\u{25e6}");
    }
}
