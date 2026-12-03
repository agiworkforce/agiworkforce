use std::io::{Cursor, Read, Write};
use std::ops::RangeInclusive;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use agiworkforce_agent_core::context::estimate_pdf_context_tokens;
use anyhow::{anyhow, bail, Context, Result};
use calamine::Reader;
use roxmltree::Document as XmlDocument;
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use zip::read::ZipArchive;

const WORD_NS: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const DRAWING_NS: &str = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PRESENTATION_NS: &str = "http://schemas.openxmlformats.org/presentationml/2006/main";
const RELATIONSHIPS_NS: &str =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_RELATIONSHIPS_NS: &str =
    "http://schemas.openxmlformats.org/package/2006/relationships";
pub const EXTRACT_COMMAND: &str = "__extract-document";
pub const DEFAULT_PDF_PAGES: usize = 10;
pub const MAX_PDF_PAGES_PER_READ: usize = 20;
pub const MAX_ATTACHED_PDF_PAGES: usize = 100;
const MAX_UNPACKED_BYTES: u64 = 128 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES: usize = 10_000;
const MAX_COMPRESSION_RATIO: u64 = 100;
const MAX_TEXT_CHARS: usize = 400_000;
const MAX_OUTPUT_BYTES: u64 = (MAX_TEXT_CHARS as u64) * 6 + 64 * 1024;
const CHILD_ENVIRONMENT: [&str; 5] = ["PATH", "HOME", "TMPDIR", "LANG", "SYSTEMROOT"];
const EXTRACT_TIMEOUT: Duration = Duration::from_secs(20);
#[cfg(target_os = "linux")]
const EXTRACT_MEMORY_BYTES: u64 = 1024 * 1024 * 1024;
const UNREADABLE: &str = "couldn't read this document";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DocumentKind {
    Pdf,
    Word,
    Slides,
    Spreadsheet,
}

impl DocumentKind {
    pub fn for_path(path: &Path) -> Option<Self> {
        let extension = path.extension()?.to_str()?.to_ascii_lowercase();
        match extension.as_str() {
            "pdf" => Some(Self::Pdf),
            "docx" => Some(Self::Word),
            "pptx" => Some(Self::Slides),
            "xlsx" | "xlsm" | "xls" | "ods" => Some(Self::Spreadsheet),
            _ => None,
        }
    }

    pub fn mime(self, path: &Path) -> String {
        match self {
            Self::Pdf => "application/pdf".to_string(),
            _ => mime_guess::from_path(path)
                .first_or_octet_stream()
                .essence_str()
                .to_string(),
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Pdf => "pdf",
            Self::Word => "word",
            Self::Slides => "slides",
            Self::Spreadsheet => "spreadsheet",
        }
    }

    fn from_label(label: &str) -> Option<Self> {
        [Self::Pdf, Self::Word, Self::Slides, Self::Spreadsheet]
            .into_iter()
            .find(|kind| kind.label() == label)
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ExtractedDocument {
    pub text: String,
    pub note: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pdf_context_tokens: Option<usize>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ExtractReply {
    Document(ExtractedDocument),
    Error(String),
}

pub fn max_document_bytes() -> u64 {
    crate::cloud::attachments::max_attachment_bytes()
}

pub fn untrusted(name: &str, text: &str) -> String {
    let name = name.replace(['"', '<', '>', '\n'], "_");
    format!("<document_result untrusted=\"true\" path=\"{name}\">\n{text}\n</document_result>")
}

fn too_large(size: u64) -> anyhow::Error {
    anyhow!(
        "the file is {:.1} MB; documents up to {} MB can be read",
        size as f64 / (1024.0 * 1024.0),
        max_document_bytes() / (1024 * 1024)
    )
}

pub async fn extract(
    path: &Path,
    kind: DocumentKind,
    pages: Option<&str>,
) -> Result<ExtractedDocument> {
    let size = tokio::fs::metadata(path)
        .await
        .with_context(|| format!("could not read {}", path.display()))?
        .len();
    if size > max_document_bytes() {
        return Err(too_large(size));
    }
    let pages = pages.map(parse_page_range).transpose()?;
    let bytes = tokio::fs::read(path)
        .await
        .with_context(|| format!("could not read {}", path.display()))?;
    extract_isolated(bytes, kind, pages).await
}

pub async fn extract_isolated(
    bytes: Vec<u8>,
    kind: DocumentKind,
    pages: Option<RangeInclusive<usize>>,
) -> Result<ExtractedDocument> {
    if bytes.len() as u64 > max_document_bytes() {
        return Err(too_large(bytes.len() as u64));
    }
    let program = std::env::current_exe().context(UNREADABLE)?;
    let mut command = tokio::process::Command::new(program);
    command.arg(EXTRACT_COMMAND).arg(kind.label());
    if let Some(pages) = pages {
        command.arg(format!("{}-{}", pages.start(), pages.end()));
    }
    run_extractor(command, bytes, EXTRACT_TIMEOUT).await
}

async fn run_extractor(
    mut command: tokio::process::Command,
    input: Vec<u8>,
    timeout: Duration,
) -> Result<ExtractedDocument> {
    command.env_clear();
    for name in CHILD_ENVIRONMENT {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    let mut child = command.spawn().context(UNREADABLE)?;
    let mut stdin = child.stdin.take().context(UNREADABLE)?;
    let mut stdout = child.stdout.take().context(UNREADABLE)?;
    let feed = async move {
        let _ = stdin.write_all(&input).await;
    };
    let read = async move {
        let mut reply = Vec::new();
        (&mut stdout)
            .take(MAX_OUTPUT_BYTES + 1)
            .read_to_end(&mut reply)
            .await
            .map(|_| reply)
    };
    let (_, reply) = match tokio::time::timeout(timeout, async { tokio::join!(feed, read) }).await {
        Ok(done) => done,
        Err(_) => bail!(
            "{UNREADABLE}: reading it took longer than {} seconds",
            timeout.as_secs()
        ),
    };
    let reply = reply.context(UNREADABLE)?;
    if reply.len() as u64 > MAX_OUTPUT_BYTES {
        let _ = child.kill().await;
        bail!("{UNREADABLE}: the reader returned more text than can be used");
    }
    let status = match tokio::time::timeout(timeout, child.wait()).await {
        Ok(status) => status.context(UNREADABLE)?,
        Err(_) => bail!(
            "{UNREADABLE}: reading it took longer than {} seconds",
            timeout.as_secs()
        ),
    };
    if !status.success() {
        bail!("{UNREADABLE}: the reader stopped on this file");
    }
    match serde_json::from_slice::<ExtractReply>(&reply) {
        Ok(ExtractReply::Document(document)) => Ok(document),
        Ok(ExtractReply::Error(message)) => bail!("{UNREADABLE}: {message}"),
        Err(_) => bail!("{UNREADABLE}: the reader returned nothing usable"),
    }
}

pub fn run_extract_command(args: &[String]) -> std::process::ExitCode {
    #[cfg(target_os = "linux")]
    if let Err(error) = nix::sys::resource::setrlimit(
        nix::sys::resource::Resource::RLIMIT_AS,
        EXTRACT_MEMORY_BYTES,
        EXTRACT_MEMORY_BYTES,
    ) {
        tracing::warn!("[documents] the reader's memory limit could not be set: {error}");
    }
    let reply = extract_from_stdin(args)
        .map(ExtractReply::Document)
        .unwrap_or_else(|error| ExtractReply::Error(format!("{error:#}")));
    let mut stdout = std::io::stdout().lock();
    match serde_json::to_writer(&mut stdout, &reply) {
        Ok(()) if stdout.flush().is_ok() => std::process::ExitCode::SUCCESS,
        _ => std::process::ExitCode::FAILURE,
    }
}

fn extract_from_stdin(args: &[String]) -> Result<ExtractedDocument> {
    let kind = args
        .first()
        .and_then(|label| DocumentKind::from_label(label))
        .context("unknown document type")?;
    let pages = args
        .get(1)
        .map(|raw| parse_range(raw, MAX_ATTACHED_PDF_PAGES))
        .transpose()?;
    let limit = max_document_bytes();
    let mut bytes = Vec::new();
    std::io::stdin()
        .lock()
        .take(limit + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > limit {
        return Err(too_large(bytes.len() as u64));
    }
    extract_bytes(&bytes, kind, pages)
}

fn extract_bytes(
    bytes: &[u8],
    kind: DocumentKind,
    pages: Option<RangeInclusive<usize>>,
) -> Result<ExtractedDocument> {
    if bytes.starts_with(b"PK") {
        check_archive(bytes)?;
    }
    let budget = Budget(std::cell::Cell::new(MAX_UNPACKED_BYTES));
    let mut document = match kind {
        DocumentKind::Pdf => pdf_text(bytes, pages)?,
        DocumentKind::Word => whole(docx_text(bytes, &budget)?),
        DocumentKind::Slides => whole(pptx_text(bytes, &budget)?),
        DocumentKind::Spreadsheet => whole(spreadsheet_text(bytes, &budget)?),
    };
    if let Some((cut, _)) = document.text.char_indices().nth(MAX_TEXT_CHARS) {
        document.text.truncate(cut);
        document.note = Some(format!(
            "[text cut at {MAX_TEXT_CHARS} characters]{}",
            document
                .note
                .map(|note| format!(" {note}"))
                .unwrap_or_default()
        ));
    }
    Ok(document)
}

struct Budget(std::cell::Cell<u64>);

struct Bounded<'a, R> {
    inner: R,
    budget: &'a Budget,
}

impl<R: Read> Read for Bounded<'_, R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let read = self.inner.read(buf)?;
        let left = self.budget.0.get();
        if read as u64 > left {
            return Err(std::io::Error::other(format!(
                "the document unpacks to more than {} MB",
                MAX_UNPACKED_BYTES / (1024 * 1024)
            )));
        }
        self.budget.0.set(left - read as u64);
        Ok(read)
    }
}

fn bounded<'a, R: Read>(inner: R, budget: &'a Budget) -> Bounded<'a, R> {
    Bounded { inner, budget }
}

fn whole(text: String) -> ExtractedDocument {
    ExtractedDocument {
        text,
        note: None,
        pdf_context_tokens: None,
    }
}

fn check_archive(bytes: &[u8]) -> Result<()> {
    let mut archive =
        ZipArchive::new(Cursor::new(bytes)).context("the file is not a valid Office document")?;
    if archive.len() > MAX_ARCHIVE_ENTRIES {
        bail!("the document holds too many parts to read");
    }
    let mut unpacked: u64 = 0;
    for index in 0..archive.len() {
        let entry = archive.by_index_raw(index)?;
        if entry.size()
            > entry
                .compressed_size()
                .max(1)
                .saturating_mul(MAX_COMPRESSION_RATIO)
        {
            bail!("the document is compressed too far to read safely");
        }
        unpacked = unpacked.saturating_add(entry.size());
        if unpacked > MAX_UNPACKED_BYTES {
            bail!(
                "the document unpacks to more than {} MB",
                MAX_UNPACKED_BYTES / (1024 * 1024)
            );
        }
    }
    Ok(())
}

fn parse_page_range(raw: &str) -> Result<RangeInclusive<usize>> {
    parse_range(raw, MAX_PDF_PAGES_PER_READ)
}

fn parse_range(raw: &str, most: usize) -> Result<RangeInclusive<usize>> {
    let raw = raw.trim();
    let (start, end) = raw.split_once('-').unwrap_or((raw, raw));
    let start: usize = start
        .trim()
        .parse()
        .context("pages must look like 3 or 1-5")?;
    let end: usize = end
        .trim()
        .parse()
        .context("pages must look like 3 or 1-5")?;
    if start == 0 || end < start {
        bail!("pages must look like 3 or 1-5, counting from 1");
    }
    if end - start + 1 > most {
        bail!("read at most {most} pages at a time");
    }
    Ok(start..=end)
}

fn pdf_text(bytes: &[u8], pages: Option<RangeInclusive<usize>>) -> Result<ExtractedDocument> {
    let unreadable = |error: &dyn std::fmt::Display| anyhow!("the PDF could not be read: {error}");
    let mut doc = pdf_extract::Document::load_mem(bytes).map_err(|error| unreadable(&error))?;
    if doc.is_encrypted() {
        doc.decrypt("")
            .map_err(|_| anyhow!("the PDF is password protected"))?;
    }
    let total = doc.get_pages().len();
    let requested = pages.clone();
    let range = pages.unwrap_or(1..=DEFAULT_PDF_PAGES.min(total.max(1)));
    if *range.start() > total {
        bail!("the PDF has {total} pages");
    }
    let end = (*range.end()).min(total);
    let mut selected = Vec::with_capacity(end + 1 - range.start());
    for number in *range.start()..=end {
        let mut page = String::new();
        pdf_extract::output_doc_page(
            &doc,
            &mut pdf_extract::PlainTextOutput::new(&mut page),
            number as u32,
        )
        .map_err(|error| unreadable(&error))?;
        selected.push(page);
    }
    let mut text = String::new();
    for (offset, page) in selected.iter().enumerate() {
        text.push_str(&format!(
            "Page {}\n{}\n\n",
            range.start() + offset,
            page.trim()
        ));
    }
    let note = if requested.is_none() && total > end {
        Some(format!(
            "[pages 1-{end} of {total}; pass pages (for example {}-{}) to read more, at most {MAX_PDF_PAGES_PER_READ} at a time]",
            end + 1,
            (end + DEFAULT_PDF_PAGES).min(total)
        ))
    } else if total > end || *range.start() > 1 {
        Some(format!("[pages {}-{end} of {total}]", range.start()))
    } else {
        None
    };
    let pdf_context_tokens = Some(estimate_pdf_context_tokens(total, &selected));
    if selected.iter().all(|page| page.trim().is_empty()) {
        return Ok(ExtractedDocument {
            text: format!(
                "[no extractable text on pages {}-{end}; the PDF may be scanned images]",
                range.start()
            ),
            note,
            pdf_context_tokens,
        });
    }
    Ok(ExtractedDocument {
        text: text.trim_end().to_string(),
        note,
        pdf_context_tokens,
    })
}

fn docx_text(bytes: &[u8], budget: &Budget) -> Result<String> {
    let xml = archive_entry(bytes, "word/document.xml", budget)?;
    let document = XmlDocument::parse(&xml).context("the Word document is not valid")?;
    let mut output = String::new();
    for paragraph in document
        .descendants()
        .filter(|node| node.has_tag_name((WORD_NS, "p")))
    {
        for child in paragraph.descendants() {
            if child.has_tag_name((WORD_NS, "t")) {
                output.push_str(child.text().unwrap_or_default());
            } else if child.has_tag_name((WORD_NS, "br")) {
                output.push('\n');
            } else if child.has_tag_name((WORD_NS, "tab")) {
                output.push('\t');
            }
        }
        output.push('\n');
    }
    Ok(output.trim_end().to_string())
}

fn optional_entry<R: Read + std::io::Seek>(
    archive: &mut ZipArchive<R>,
    entry: &str,
    budget: &Budget,
) -> Result<Option<String>> {
    if archive.index_for_name(entry).is_none() {
        return Ok(None);
    }
    let mut contents = String::new();
    bounded(archive.by_name(entry)?, budget).read_to_string(&mut contents)?;
    Ok(Some(contents))
}

fn deck_slide_order<R: Read + std::io::Seek>(
    archive: &mut ZipArchive<R>,
    budget: &Budget,
) -> Result<Vec<String>> {
    let (Some(presentation), Some(relationships)) = (
        optional_entry(archive, "ppt/presentation.xml", budget)?,
        optional_entry(archive, "ppt/_rels/presentation.xml.rels", budget)?,
    ) else {
        return Ok(Vec::new());
    };
    let presentation =
        XmlDocument::parse(&presentation).context("the presentation is not valid")?;
    let relationships =
        XmlDocument::parse(&relationships).context("the presentation is not valid")?;
    let targets: std::collections::HashMap<&str, &str> = relationships
        .descendants()
        .filter(|node| node.has_tag_name((PACKAGE_RELATIONSHIPS_NS, "Relationship")))
        .filter_map(|node| Some((node.attribute("Id")?, node.attribute("Target")?)))
        .collect();
    let order: Vec<String> = presentation
        .descendants()
        .filter(|node| node.has_tag_name((PRESENTATION_NS, "sldId")))
        .filter_map(|node| node.attribute((RELATIONSHIPS_NS, "id")))
        .filter_map(|id| targets.get(id))
        .map(|target| match target.strip_prefix('/') {
            Some(rooted) => rooted.to_string(),
            None => format!("ppt/{target}"),
        })
        .filter(|name| archive.index_for_name(name).is_some())
        .collect();
    Ok(order)
}

fn pptx_text(bytes: &[u8], budget: &Budget) -> Result<String> {
    let mut archive =
        ZipArchive::new(Cursor::new(bytes)).context("the presentation is not valid")?;
    let deck: Vec<(usize, String)> = deck_slide_order(&mut archive, budget)?
        .into_iter()
        .enumerate()
        .map(|(index, name)| (index + 1, name))
        .collect();
    let slides: Vec<(usize, String)> = if deck.is_empty() {
        let mut numbered: Vec<(usize, String)> = archive
            .file_names()
            .collect::<zip::result::ZipResult<Vec<_>>>()
            .context("the presentation contains invalid entry names")?
            .into_iter()
            .filter(|name| name.starts_with("ppt/slides/slide") && name.ends_with(".xml"))
            .map(|name| {
                let number = name
                    .trim_start_matches("ppt/slides/slide")
                    .trim_end_matches(".xml")
                    .parse()
                    .unwrap_or(usize::MAX);
                (number, name.to_string())
            })
            .collect();
        numbered.sort();
        numbered
    } else {
        deck
    };
    let mut output = String::new();
    for (number, name) in slides {
        let mut xml = String::new();
        bounded(archive.by_name(&name)?, budget).read_to_string(&mut xml)?;
        let document = XmlDocument::parse(&xml).context("the presentation is not valid")?;
        let lines: Vec<String> = document
            .descendants()
            .filter(|node| node.has_tag_name((DRAWING_NS, "p")))
            .map(|paragraph| {
                paragraph
                    .descendants()
                    .filter(|node| node.has_tag_name((DRAWING_NS, "t")))
                    .filter_map(|node| node.text())
                    .collect::<String>()
                    .trim()
                    .to_string()
            })
            .filter(|line| !line.is_empty())
            .collect();
        if !lines.is_empty() {
            output.push_str(&format!("Slide {number}\n{}\n\n", lines.join("\n")));
        }
    }
    Ok(output.trim_end().to_string())
}

fn unpacked_copy(bytes: &[u8], budget: &Budget) -> Result<Vec<u8>> {
    let mut archive =
        ZipArchive::new(Cursor::new(bytes)).context("the spreadsheet is not valid")?;
    let mut copy = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let stored =
        zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index)?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name()?.into_owned();
        let mut contents = Vec::new();
        bounded(&mut entry, budget).read_to_end(&mut contents)?;
        copy.start_file(name, stored)?;
        copy.write_all(&contents)?;
    }
    Ok(copy.finish()?.into_inner())
}

fn spreadsheet_text(bytes: &[u8], budget: &Budget) -> Result<String> {
    let unpacked;
    let bytes = if bytes.starts_with(b"PK") {
        unpacked = unpacked_copy(bytes, budget)?;
        unpacked.as_slice()
    } else {
        bytes
    };
    let mut workbook = calamine::open_workbook_auto_from_rs(Cursor::new(bytes))
        .map_err(|error| anyhow!("the spreadsheet could not be opened: {error}"))?;
    let mut output = String::new();
    for sheet in workbook.sheet_names().to_owned() {
        let range = workbook
            .worksheet_range(&sheet)
            .map_err(|error| anyhow!("the spreadsheet sheet {sheet} could not be read: {error}"))?;
        output.push_str(&format!("Sheet: {sheet}\n"));
        for row in range.rows() {
            let line = row
                .iter()
                .map(|cell| cell.to_string())
                .collect::<Vec<_>>()
                .join("\t");
            if !line.trim().is_empty() {
                output.push_str(line.trim_end());
                output.push('\n');
            }
        }
        output.push('\n');
    }
    Ok(output.trim_end().to_string())
}

fn archive_entry(bytes: &[u8], entry: &str, budget: &Budget) -> Result<String> {
    let mut archive =
        ZipArchive::new(Cursor::new(bytes)).context("the file is not a valid Office document")?;
    let mut contents = String::new();
    let reader = archive
        .by_name(entry)
        .with_context(|| format!("the file is missing {entry}"))?;
    bounded(reader, budget).read_to_string(&mut contents)?;
    Ok(contents)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pdf_context_budget_counts_text_and_visuals_on_sampled_and_unsampled_pages() {
        let page = "a".repeat(400);
        assert_eq!(estimate_pdf_context_tokens(1, &[page.clone()]), 1_668);
        assert_eq!(estimate_pdf_context_tokens(2, &[page]), 6_236);
    }

    #[cfg(unix)]
    fn shell(script: &str) -> tokio::process::Command {
        let mut command = tokio::process::Command::new("/bin/sh");
        command.arg("-c").arg(script);
        command
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_reader_that_crashes_becomes_a_curated_error() {
        let error = run_extractor(
            shell("cat >/dev/null; kill -ABRT $$"),
            b"%PDF".to_vec(),
            EXTRACT_TIMEOUT,
        )
        .await
        .expect_err("a crashed reader is an error");
        assert!(format!("{error:#}").starts_with(UNREADABLE));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_reader_that_hangs_is_stopped_at_the_timeout() {
        let started = std::time::Instant::now();
        let error = run_extractor(shell("sleep 30"), Vec::new(), Duration::from_millis(500))
            .await
            .expect_err("a hung reader is an error");
        assert!(format!("{error:#}").contains("took longer"));
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_reader_reply_carries_the_text() {
        let reply = serde_json::to_string(&ExtractReply::Document(ExtractedDocument {
            text: "hello".to_string(),
            note: None,
            pdf_context_tokens: None,
        }))
        .expect("reply");
        let document = run_extractor(
            shell(&format!("cat >/dev/null; printf '%s' '{reply}'")),
            b"bytes".to_vec(),
            EXTRACT_TIMEOUT,
        )
        .await
        .expect("document");
        assert_eq!(document.text, "hello");
    }

    #[test]
    fn a_zip_bomb_is_refused_before_it_is_unpacked() {
        use std::io::Write as _;
        let mut packed = Vec::new();
        {
            let mut writer = zip::ZipWriter::new(Cursor::new(&mut packed));
            writer
                .start_file(
                    "word/document.xml",
                    zip::write::SimpleFileOptions::default()
                        .compression_method(zip::CompressionMethod::Deflated),
                )
                .expect("entry");
            writer
                .write_all(&vec![b'a'; 8 * 1024 * 1024])
                .expect("write");
            writer.finish().expect("finish");
        }
        let error = extract_bytes(&packed, DocumentKind::Word, None).expect_err("refused");
        assert!(error.to_string().contains("compressed too far"));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_reader_that_floods_its_output_is_stopped() {
        let error = run_extractor(
            shell("cat >/dev/null; head -c 5000000 /dev/zero"),
            Vec::new(),
            EXTRACT_TIMEOUT,
        )
        .await
        .expect_err("an oversized reply is an error");
        assert!(format!("{error:#}").contains("more text than can be used"));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn the_reader_does_not_inherit_secrets() {
        let mut command = shell(
            "cat >/dev/null; printf '{\"document\":{\"text\":\"%s\",\"note\":null}}' \"$AGI_TEST_SECRET\"",
        );
        command.env("AGI_TEST_SECRET", "token-value");
        let document = run_extractor(command, Vec::new(), EXTRACT_TIMEOUT)
            .await
            .expect("document");
        assert_eq!(document.text, "");
    }

    #[test]
    fn decompressed_bytes_are_counted_whatever_the_archive_claims() {
        let budget = Budget(std::cell::Cell::new(10));
        let mut text = String::new();
        let error = bounded(Cursor::new(vec![b'a'; 11]), &budget)
            .read_to_string(&mut text)
            .expect_err("over budget");
        assert!(error.to_string().contains("unpacks to more than"));
    }

    #[test]
    fn page_ranges_are_bounded() {
        assert!(parse_page_range("1-20").is_ok());
        assert!(parse_page_range("1-21").is_err());
        assert!(parse_page_range("0").is_err());
    }
    fn office_package(entries: &[(&str, &str)]) -> Vec<u8> {
        let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        for (name, contents) in entries {
            writer.start_file(*name, options).expect("fixture entry");
            writer
                .write_all(contents.as_bytes())
                .expect("fixture bytes");
        }
        writer.finish().expect("fixture archive").into_inner()
    }

    #[test]
    fn word_text_survives_the_archive_reader_upgrade() {
        let bytes = office_package(&[(
            "word/document.xml",
            r#"<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Document text</w:t></w:r></w:p></w:body></w:document>"#,
        )]);
        let result = extract_bytes(&bytes, DocumentKind::Word, None).expect("read word");
        assert_eq!(result.text, "Document text");
    }

    #[test]
    fn slides_are_read_once_in_numeric_order() {
        let first = r#"<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>First slide</a:t></a:r></a:p></p:sld>"#;
        let second = first.replace("First slide", "Second slide");
        let bytes = office_package(&[
            ("ppt/slides/slide2.xml", &second),
            ("ppt/slides/slide1.xml", first),
        ]);
        let result = extract_bytes(&bytes, DocumentKind::Slides, None).expect("read slides");
        assert!(
            result.text.find("First slide").expect("first")
                < result.text.find("Second slide").expect("second")
        );
        assert_eq!(result.text.matches("First slide").count(), 1);
        assert_eq!(result.text.matches("Second slide").count(), 1);
    }

    fn deck_package(listed: &[&str]) -> Vec<u8> {
        let slide = |text: &str| {
            format!(
                r#"<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>{text}</a:t></a:r></a:p></p:sld>"#
            )
        };
        let ids: String = listed
            .iter()
            .enumerate()
            .map(|(index, rid)| format!(r#"<p:sldId id="{}" r:id="{rid}"/>"#, 256 + index))
            .collect();
        let presentation = format!(
            r#"<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst>{ids}</p:sldIdLst></p:presentation>"#
        );
        let relationships = r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="/ppt/slides/slide3.xml"/></Relationships>"#;
        office_package(&[
            ("ppt/presentation.xml", &presentation),
            ("ppt/_rels/presentation.xml.rels", relationships),
            ("ppt/slides/slide1.xml", &slide("Alpha")),
            ("ppt/slides/slide2.xml", &slide("Beta")),
            ("ppt/slides/slide3.xml", &slide("Gamma")),
        ])
    }

    #[test]
    fn slides_follow_the_deck_order_not_the_part_names() {
        let bytes = deck_package(&["rId3", "rId1", "rId2"]);
        let result = extract_bytes(&bytes, DocumentKind::Slides, None).expect("read slides");
        assert_eq!(
            result.text,
            "Slide 1\nGamma\n\nSlide 2\nAlpha\n\nSlide 3\nBeta"
        );
    }

    #[test]
    fn a_slide_missing_from_the_deck_list_is_not_part_of_the_deck() {
        let bytes = deck_package(&["rId2", "rId1"]);
        let result = extract_bytes(&bytes, DocumentKind::Slides, None).expect("read slides");
        assert_eq!(result.text, "Slide 1\nBeta\n\nSlide 2\nAlpha");
    }

    fn spreadsheet_package(worksheet: &str) -> Vec<u8> {
        office_package(&[
            (
                "[Content_Types].xml",
                r#"<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>"#,
            ),
            (
                "_rels/.rels",
                r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#,
            ),
            (
                "xl/workbook.xml",
                r#"<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>"#,
            ),
            (
                "xl/_rels/workbook.xml.rels",
                r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>"#,
            ),
            ("xl/worksheets/sheet1.xml", worksheet),
        ])
    }

    #[test]
    fn spreadsheet_values_and_formula_caches_survive_the_archive_upgrade() {
        let bytes = spreadsheet_package(
            r#"<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:C1"/><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Item</t></is></c><c r="B1"><v>3</v></c><c r="C1"><f>B1*2</f><v>6</v></c></row></sheetData></worksheet>"#,
        );
        let result = extract_bytes(&bytes, DocumentKind::Spreadsheet, None).expect("read workbook");
        assert!(result.text.contains("Item\t3\t6"), "{}", result.text);
    }

    #[test]
    fn legacy_archive_names_do_not_hide_or_duplicate_slide_text() {
        let slide = r#"<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Legacy archive slide</a:t></a:r></a:p></p:sld>"#;
        let mut bytes = office_package(&[
            ("legacy-!.xml", "metadata"),
            ("ppt/slides/slide1.xml", slide),
        ]);
        for byte in &mut bytes {
            if *byte == b'!' {
                *byte = 0x82;
            }
        }
        let result = extract_bytes(&bytes, DocumentKind::Slides, None).expect("read CP437 archive");
        assert_eq!(result.text.matches("Legacy archive slide").count(), 1);
    }

    #[test]
    fn a_corrupt_sheet_returns_an_error_instead_of_empty_success() {
        let bytes = spreadsheet_package("<worksheet><broken");
        assert!(extract_bytes(&bytes, DocumentKind::Spreadsheet, None).is_err());
    }

    fn ole_header() -> Vec<u8> {
        let mut header = vec![0; 512];
        header[..8].copy_from_slice(b"\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1");
        header[26..28].copy_from_slice(&3_u16.to_le_bytes());
        header[28..30].copy_from_slice(&0xFFFE_u16.to_le_bytes());
        header[30..32].copy_from_slice(&9_u16.to_le_bytes());
        header[32..34].copy_from_slice(&6_u16.to_le_bytes());
        header[56..60].copy_from_slice(&4096_u32.to_le_bytes());
        header[68..72].copy_from_slice(&0xFFFF_FFFE_u32.to_le_bytes());
        header[76..].fill(0xFF);
        header
    }

    #[test]
    fn a_short_ole_directory_is_rejected_without_panicking() {
        let mut bytes = ole_header();
        bytes[44..48].copy_from_slice(&1_u32.to_le_bytes());
        bytes[48..52].copy_from_slice(&1_u32.to_le_bytes());
        bytes[76..80].copy_from_slice(&0_u32.to_le_bytes());
        let mut fat = vec![0xFF; 512];
        fat[4..8].copy_from_slice(&0xFFFF_FFFE_u32.to_le_bytes());
        bytes.extend(fat);
        bytes.push(0);
        let error = match calamine::Xls::new(Cursor::new(&bytes)) {
            Ok(_) => panic!("short directory accepted"),
            Err(error) => error,
        };
        assert!(
            error.to_string().contains("failed to fill whole buffer"),
            "{error}"
        );
        assert!(extract_bytes(&bytes, DocumentKind::Spreadsheet, None).is_err());
    }

    #[test]
    fn a_cyclic_ole_difat_chain_is_bounded_by_the_file() {
        let mut bytes = ole_header();
        bytes[68..72].copy_from_slice(&0_u32.to_le_bytes());
        bytes.extend(vec![0; 512]);
        let error = match calamine::Xls::new(Cursor::new(&bytes)) {
            Ok(_) => panic!("cyclic chain accepted"),
            Err(error) => error,
        };
        assert!(
            error
                .to_string()
                .contains("DIFAT chain includes duplicate sector index 0"),
            "{error}"
        );
        assert!(extract_bytes(&bytes, DocumentKind::Spreadsheet, None).is_err());
    }
}
