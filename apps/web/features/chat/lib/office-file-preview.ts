import { MAX_FILE_TEXT_CHARS } from '@agiworkforce/types';
import {
  WorkbookPreviewLimitError,
  XLSX_NOT_CALCULATED,
  readWorkbookSheets,
  type WorkbookSheet,
} from '@agiworkforce/unified-chat/tabular';
import {
  officeMemberText,
  openOfficeArchive,
  readOfficeMember,
  type OfficeArchive,
} from './office-archive';

const SLIDE_PATH = /^ppt\/slides\/slide(\d+)\.xml$/;
const MAX_SLIDE_IMAGE_BYTES = 450_000;
const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};
const RELATIONSHIP_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function parseXml(source: string): Document {
  return new DOMParser().parseFromString(source, 'application/xml');
}

function elementsByLocalName(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', name));
}

export const PRESENTATION_PREVIEW_TOO_LARGE =
  'Presentation preview is too large to display. Download the original PPTX file to view all slides.';

export class PresentationPreviewLimitError extends Error {
  constructor() {
    super(PRESENTATION_PREVIEW_TOO_LARGE);
    this.name = 'PresentationPreviewLimitError';
  }
}

class PresentationTextBudget {
  remaining = MAX_FILE_TEXT_CHARS;

  spend(length: number): void {
    if (length > this.remaining) throw new PresentationPreviewLimitError();
    this.remaining -= length;
  }
}

function* paragraphParts(paragraph: Element): Generator<string> {
  for (const node of paragraph.getElementsByTagNameNS('*', 't')) yield node.textContent ?? '';
}

function boundedText(
  parts: Iterable<string>,
  budget: PresentationTextBudget,
  tableCell = false,
): string {
  const chunks: string[] = [];
  let length = 0;
  let whitespace: string[] = [];
  let whitespaceLength = 0;
  for (const part of parts) {
    for (const character of part) {
      if (/\s/.test(character)) {
        if (length === 0) continue;
        if (tableCell) {
          whitespaceLength = 1;
          whitespace = [' '];
        } else {
          whitespaceLength += character.length;
          if (whitespaceLength <= budget.remaining - length) whitespace.push(character);
        }
        continue;
      }
      const escaped =
        tableCell && (character === '\\' || character === '|') ? `\\${character}` : character;
      if (whitespaceLength + escaped.length > budget.remaining - length) {
        throw new PresentationPreviewLimitError();
      }
      for (const space of whitespace) chunks.push(space);
      chunks.push(escaped);
      length += whitespaceLength + escaped.length;
      whitespace = [];
      whitespaceLength = 0;
    }
  }
  budget.spend(length);
  return chunks.join('');
}

function* cellParts(cell: Element): Generator<string> {
  for (const paragraph of cell.getElementsByTagNameNS('*', 'p')) {
    yield* paragraphParts(paragraph);
    yield ' ';
  }
}

function tableMarkdown(table: Element, budget: PresentationTextBudget): string {
  const rows = elementsByLocalName(table, 'tr');
  let width = 0;
  for (const row of rows) width = Math.max(width, row.getElementsByTagNameNS('*', 'tc').length);
  if (rows.length === 0 || width === 0) return '';
  const separatorLength = 6 * width + 1;
  budget.spend(separatorLength + 2);
  const rowFraming = 3 * width + 2;
  if (rowFraming > Math.floor(budget.remaining / rows.length)) {
    throw new PresentationPreviewLimitError();
  }
  budget.spend(rowFraming * rows.length);
  const cells = rows.map((row) =>
    elementsByLocalName(row, 'tc').map((cell) => boundedText(cellParts(cell), budget, true)),
  );
  const line = (row: string[]) =>
    `| ${Array.from({ length: width }, (_, index) => row[index] ?? '').join(' | ')} |`;
  return [
    line(cells[0]!),
    `| ${Array(width).fill('---').join(' | ')} |`,
    ...cells.slice(1).map(line),
  ].join('\n');
}

function resolveTarget(slidePath: string, target: string): string {
  const parts = slidePath.split('/').slice(0, -1);
  for (const segment of target.split('/')) {
    if (segment === '..') parts.pop();
    else if (segment && segment !== '.') parts.push(segment);
  }
  return parts.join('/');
}

async function slideImages(
  archive: OfficeArchive,
  slidePath: string,
  slide: Document,
  budget: PresentationTextBudget,
): Promise<string[]> {
  const relsPath = slidePath.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels');
  const relsXml = await officeMemberText(archive, relsPath);
  if (!relsXml) return [];
  const targets = new Map(
    elementsByLocalName(parseXml(relsXml), 'Relationship').map((relation) => [
      relation.getAttribute('Id') ?? '',
      relation.getAttribute('Target') ?? '',
    ]),
  );
  const out: string[] = [];
  for (const picture of elementsByLocalName(slide, 'pic')) {
    const blip = elementsByLocalName(picture, 'blip')[0];
    const id =
      blip?.getAttributeNS(RELATIONSHIP_NS, 'embed') ?? blip?.getAttribute('r:embed') ?? '';
    const target = targets.get(id);
    if (!target) continue;
    const path = resolveTarget(slidePath, target);
    const type = IMAGE_TYPES[path.split('.').pop()?.toLowerCase() ?? ''];
    const file = archive.zip.file(path);
    if (!type || !file) continue;
    const bytes = await readOfficeMember(file, archive.budget, MAX_SLIDE_IMAGE_BYTES);
    if (bytes === null) continue;
    const name = elementsByLocalName(picture, 'cNvPr')[0]?.getAttribute('descr')?.trim() || 'Image';
    const label = name.replace(/[[\]]/g, '');
    budget.spend(label.length + `![](data:${type};base64,)`.length + 2);
    const prefix = `![${label}](data:${type};base64,`;
    const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
    out.push(`${prefix}${base64})`);
  }
  return out;
}

const CHART_TYPES: Record<string, string> = {
  barChart: 'bar',
  bar3DChart: 'bar',
  lineChart: 'line',
  line3DChart: 'line',
  areaChart: 'line',
  pieChart: 'pie',
  pie3DChart: 'pie',
  doughnutChart: 'donut',
};
const MAX_PREVIEW_CHART_POINTS = 200;

function chartPoints(container: Element | undefined): Map<number, string> {
  const points = new Map<number, string>();
  if (!container) return points;
  for (const point of elementsByLocalName(container, 'pt')) {
    const index = Number(point.getAttribute('idx'));
    const value = elementsByLocalName(point, 'v')[0]?.textContent ?? '';
    if (Number.isInteger(index) && index >= 0 && index < MAX_PREVIEW_CHART_POINTS) {
      points.set(index, value);
    }
  }
  return points;
}

/**
 * A native chart part as the deck's chart block, from the numbers the chart
 * caches, so the preview draws the chart the slide shows rather than nothing.
 */
function chartBlock(chartXml: string): string | null {
  const chart = parseXml(chartXml);
  const plot = elementsByLocalName(chart, 'plotArea')[0];
  if (!plot) return null;
  const typed = Array.from(plot.children).find((child) => CHART_TYPES[child.localName]);
  if (!typed) return null;
  const series = elementsByLocalName(typed, 'ser').map((entry, index) => {
    const name = elementsByLocalName(elementsByLocalName(entry, 'tx')[0] ?? entry, 'v')[0]
      ?.textContent;
    return {
      key: `s${index + 1}`,
      name: name?.trim() || `Series ${index + 1}`,
      categories: chartPoints(elementsByLocalName(entry, 'cat')[0]),
      values: chartPoints(elementsByLocalName(entry, 'val')[0]),
    };
  });
  const labels = series[0]?.categories ?? new Map<number, string>();
  const count = Math.max(0, ...series.map((entry) => Math.max(-1, ...entry.values.keys()) + 1));
  if (series.length === 0 || count === 0) return null;
  const data = Array.from({ length: count }, (_, index) => ({
    label: labels.get(index) ?? String(index + 1),
    ...Object.fromEntries(
      series.flatMap((entry) => {
        const value = Number(entry.values.get(index));
        return entry.values.has(index) && Number.isFinite(value) ? [[entry.key, value]] : [];
      }),
    ),
  }));
  const heading = elementsByLocalName(chart, 'title').find(
    (element) => element.parentElement?.localName === 'chart',
  );
  const title = heading
    ? elementsByLocalName(heading, 't')
        .map((node) => node.textContent ?? '')
        .join('')
        .trim()
    : '';
  return JSON.stringify({
    type: CHART_TYPES[typed.localName],
    ...(title ? { title } : {}),
    xKey: 'label',
    series: series.map((entry) => ({ dataKey: entry.key, name: entry.name })),
    data,
  });
}

async function slideCharts(
  archive: OfficeArchive,
  slidePath: string,
  slide: Document,
  budget: PresentationTextBudget,
): Promise<string[]> {
  const references = elementsByLocalName(slide, 'chart');
  if (references.length === 0) return [];
  const relsPath = slidePath.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels');
  const relsXml = await officeMemberText(archive, relsPath);
  if (!relsXml) return [];
  const targets = new Map(
    elementsByLocalName(parseXml(relsXml), 'Relationship').map((relation) => [
      relation.getAttribute('Id') ?? '',
      relation.getAttribute('Target') ?? '',
    ]),
  );
  const out: string[] = [];
  for (const reference of references) {
    const id = reference.getAttributeNS(RELATIONSHIP_NS, 'id') ?? reference.getAttribute('r:id');
    const target = id ? targets.get(id) : undefined;
    if (!target) continue;
    const path = target.startsWith('/') ? target.slice(1) : resolveTarget(slidePath, target);
    const xml = await officeMemberText(archive, path);
    const block = xml ? chartBlock(xml) : null;
    if (!block) continue;
    const fenced = `\`\`\`chart\n${block}\n\`\`\``;
    budget.spend(fenced.length + 2);
    out.push(fenced);
  }
  return out;
}

const FOOTER_BAND_START = 0.88;
const MAX_FOOTER_CHARS = 80;
const FOOTER_PLACEHOLDERS = new Set(['dt', 'sldNum', 'ftr']);
const CONTENT_PLACEHOLDERS = new Set(['body', 'obj']);
const PAGE_NUMBER_ANYWHERE = /^(?:slide|page)\s+\d{1,3}(?:\s*(?:\/|of)\s*\d{1,3})?$/i;

function slideHeight(presentationXml: string | null | undefined): number | null {
  if (!presentationXml) return null;
  const size = elementsByLocalName(parseXml(presentationXml), 'sldSz')[0];
  const height = Number(size?.getAttribute('cy'));
  return Number.isFinite(height) && height > 0 ? height : null;
}

function shapeCenterRatio(shape: Element, height: number | null): number | null {
  if (height === null) return null;
  const transform = elementsByLocalName(shape, 'xfrm')[0];
  const offset = transform ? elementsByLocalName(transform, 'off')[0] : undefined;
  const extent = transform ? elementsByLocalName(transform, 'ext')[0] : undefined;
  const top = Number(offset?.getAttribute('y'));
  const size = Number(extent?.getAttribute('cy'));
  if (!Number.isFinite(top) || !Number.isFinite(size)) return null;
  return (top + size / 2) / height;
}

function probeShapeText(shape: Element): { text: string; paragraphs: number } | null {
  const lines: string[] = [];
  let length = 0;
  for (const paragraph of shape.getElementsByTagNameNS('*', 'p')) {
    const parts: string[] = [];
    for (const part of paragraphParts(paragraph)) {
      length += part.length;
      if (length > MAX_FOOTER_CHARS * 2) return null;
      parts.push(part);
    }
    const line = parts.join('').replace(/\s+/g, ' ').trim();
    if (line) lines.push(line);
  }
  return { text: lines.join(' '), paragraphs: lines.length };
}

function isFooterShape(shape: Element, placeholder: string | null, height: number | null): boolean {
  if (placeholder !== null && FOOTER_PLACEHOLDERS.has(placeholder)) return true;
  if (placeholder !== null && placeholder !== 'body') return false;
  const probe = probeShapeText(shape);
  if (!probe || !probe.text) return false;
  if (PAGE_NUMBER_ANYWHERE.test(probe.text)) return true;
  const ratio = shapeCenterRatio(shape, height);
  if (ratio === null || ratio < FOOTER_BAND_START) return false;
  return probe.text.length <= MAX_FOOTER_CHARS && probe.paragraphs <= 2;
}

export async function pptxToSlidesMarkdown(data: ArrayBuffer): Promise<string> {
  const archive = await openOfficeArchive(data);
  const { zip } = archive;
  const slides = Object.keys(zip.files)
    .map((path) => ({ path, match: SLIDE_PATH.exec(path) }))
    .filter((entry): entry is { path: string; match: RegExpExecArray } => entry.match !== null)
    .sort((a, b) => Number(a.match[1]) - Number(b.match[1]));
  const height = slideHeight(await officeMemberText(archive, 'ppt/presentation.xml'));

  const rendered: string[] = [];
  const budget = new PresentationTextBudget();
  for (const slide of slides) {
    const xml = await officeMemberText(archive, slide.path);
    if (!xml) continue;
    budget.spend(rendered.length > 0 ? 7 : 0);
    const titles: string[] = [];
    const body: string[] = [];
    const placeholders = new Set<string>();
    const document = parseXml(xml);
    for (const shape of elementsByLocalName(document, 'sp')) {
      const placeholder = elementsByLocalName(shape, 'ph')[0]?.getAttribute('type') ?? null;
      if (placeholder !== null) placeholders.add(placeholder);
      if (isFooterShape(shape, placeholder, height)) continue;
      const target = placeholder === 'title' || placeholder === 'ctrTitle' ? titles : body;
      for (const paragraph of shape.getElementsByTagNameNS('*', 'p')) {
        const text = boundedText(paragraphParts(paragraph), budget);
        if (text) target.push(text);
      }
    }
    const titleSlide =
      placeholders.has('ctrTitle') ||
      (rendered.length === 0 && ![...placeholders].some((type) => CONTENT_PLACEHOLDERS.has(type)));
    budget.spend(titleSlide ? 2 : 3);
    const [firstBody, ...restBody] = body;
    budget.spend(Math.max(0, titles.length - 1));
    const title = (titles.length > 0 ? titles.join(' ') : firstBody) ?? `Slide ${slide.match[1]}`;
    if (titles.length === 0 && firstBody === undefined) budget.spend(title.length);
    const lines = titles.length > 0 ? body : restBody;
    budget.spend(3 * lines.length);
    const tables = elementsByLocalName(document, 'tbl')
      .map((table) => tableMarkdown(table, budget))
      .filter(Boolean);
    const images = await slideImages(archive, slide.path, document, budget);
    const charts = await slideCharts(archive, slide.path, document, budget);
    rendered.push(
      [
        `${titleSlide ? '#' : '##'} ${title}`,
        ...(titleSlide ? lines.flatMap((line) => ['', line]) : lines.map((line) => `- ${line}`)),
        ...tables.map((table) => `\n${table}`),
        ...charts.map((chart) => `\n${chart}`),
        ...images.map((image) => `\n${image}`),
      ].join('\n'),
    );
  }
  return rendered.join('\n\n---\n\n');
}

export const WORKBOOK_PREVIEW_TOO_LARGE =
  'Workbook preview is too large to display. Download the original XLSX file to view all sheets.';

export { WorkbookPreviewLimitError, XLSX_NOT_CALCULATED, type WorkbookSheet };

export function loadWorkbookSheets(uri: string): Promise<WorkbookSheet[]> {
  return fetch(uri, { credentials: 'same-origin', cache: 'no-store' })
    .then((response) =>
      response.ok ? response.arrayBuffer() : Promise.reject(new Error(`HTTP ${response.status}`)),
    )
    .then((data) => readWorkbookSheets(new Uint8Array(data)));
}
