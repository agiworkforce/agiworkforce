import 'server-only';

import JSZip from 'jszip';
import { barValueAxis, lineChartDomain } from '@agiworkforce/unified-chat/chart-domain';

import {
  columnIndex,
  columnLabel,
  writtenWorkbook,
  type ColumnFormat,
  type WrittenCell,
} from './managed-workbook-cells';

export { exactCellNumber, isNumericCellText } from './managed-workbook-cells';

/** A run of cells in one row or one column of the chart's own sheet, as zero-based indexes. */
export interface WorkbookCellLine {
  startColumn: number;
  startRow: number;
  endColumn: number;
  endRow: number;
}

export interface WorkbookChartSeries {
  /** Legend name; when absent, the header cell before the values, if it is text. */
  name?: string;
  values: WorkbookCellLine;
}

/**
 * A chart drawn from the cells of its own sheet. `categories` and `series` take
 * the labels and values from a row or a column; the older column form
 * (`categoryColumn`, `valueColumn`, `firstRow`, `lastRow`) is one column series.
 */
export type WorkbookChart = {
  type: 'bar' | 'line' | 'pie';
  title: string;
} & (
  | { categories: WorkbookCellLine; series: WorkbookChartSeries[] }
  | {
      categoryColumn: string;
      valueColumn: string;
      firstRow: number;
      lastRow: number;
    }
);

interface ResolvedChart {
  type: WorkbookChart['type'];
  title: string;
  categories: WorkbookCellLine;
  series: { name: string; values: WorkbookCellLine }[];
}

export interface WorkbookFormulaCell {
  sheet: string;
  reference: string;
  formula: string;
}

export interface BuildWorkbookOptions {
  /**
   * How to write a formula whose value could not be worked out here: as the
   * formula with no cached value (for a later recalculation), or as text showing
   * the formula, so the file never claims a number it does not hold.
   */
  uncalculable?: 'formula' | 'text';
}

export interface BuiltWorkbook {
  data: Buffer;
  /** Formulas left without a value, in sheet and row order. */
  unresolved: WorkbookFormulaCell[];
}

export interface WorkbookSheet {
  name: string;
  rows: (string | number)[][];
  columnFormats?: ColumnFormat[];
  chart?: WorkbookChart;
}

const CAT_AXIS_ID = 111_111_111;
const VAL_AXIS_ID = 222_222_222;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const BUILT_IN_FORMAT_IDS: Readonly<Record<string, number>> = {
  '0': 1,
  '0.00': 2,
  '#,##0': 3,
  '#,##0.00': 4,
  '0%': 9,
  '0.00%': 10,
};
const FIRST_CUSTOM_FORMAT_ID = 164;
const FORMULA_LIKE_TEXT = /^\s*[=+\-@]/;
/** Marks the quote-prefixed text style in the style list; never a real format id. */
const QUOTED_TEXT = -1;

class CellStyles {
  private readonly styleByFormat = new Map<string, number>();
  private readonly custom = new Map<string, number>();
  private readonly formatIds: number[] = [0];
  private quoted: number | null = null;

  /**
   * Text that begins with `=` kept as text: the quote prefix makes Excel and
   * LibreOffice keep it text when the cell is edited and confirmed again.
   */
  quotedText(): number {
    if (this.quoted === null) {
      this.formatIds.push(QUOTED_TEXT);
      this.quoted = this.formatIds.length - 1;
    }
    return this.quoted;
  }

  styleFor(format: string | null): number {
    if (!format) return 0;
    const known = this.styleByFormat.get(format);
    if (known !== undefined) return known;
    let id = BUILT_IN_FORMAT_IDS[format] ?? this.custom.get(format);
    if (id === undefined) {
      id = FIRST_CUSTOM_FORMAT_ID + this.custom.size;
      this.custom.set(format, id);
    }
    this.formatIds.push(id);
    const style = this.formatIds.length - 1;
    this.styleByFormat.set(format, style);
    return style;
  }

  xml(): string {
    const numFmts =
      this.custom.size > 0
        ? `<numFmts count="${this.custom.size}">${[...this.custom]
            .map(([code, id]) => `<numFmt numFmtId="${id}" formatCode="${escapeXml(code)}"/>`)
            .join('')}</numFmts>`
        : '';
    const xfs = this.formatIds
      .map((id) =>
        id === QUOTED_TEXT
          ? '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" quotePrefix="1"/>'
          : `<xf numFmtId="${id}" fontId="0" fillId="0" borderId="0" xfId="0"${id === 0 ? '' : ' applyNumberFormat="1"'}/>`,
      )
      .join('');
    return [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      numFmts,
      '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>',
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>',
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
      `<cellXfs count="${this.formatIds.length}">${xfs}</cellXfs>`,
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
      '</styleSheet>',
    ].join('');
  }
}

function styleAttribute(styles: CellStyles, format: string | null): string {
  const style = styles.styleFor(format);
  return style === 0 ? '' : ` s="${style}"`;
}

function inlineTextXml(reference: string, text: string, style = 0): string {
  return `<c r="${reference}"${style === 0 ? '' : ` s="${style}"`} t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
}

function formulaXml(
  reference: string,
  cell: Extract<WrittenCell, { kind: 'formula' }>,
  styles: CellStyles,
): string {
  const formula = `<f>${escapeXml(cell.formula)}</f>`;
  if (typeof cell.value === 'string') {
    return `<c r="${reference}" t="str">${formula}<v>${escapeXml(cell.value)}</v></c>`;
  }
  if (typeof cell.value === 'boolean') {
    return `<c r="${reference}" t="b">${formula}<v>${cell.value ? 1 : 0}</v></c>`;
  }
  return `<c r="${reference}"${styleAttribute(styles, cell.format)}>${formula}${
    cell.value === null ? '' : `<v>${cell.value}</v>`
  }</c>`;
}

function cellXml(
  reference: string,
  cell: WrittenCell,
  styles: CellStyles,
  uncalculable: 'formula' | 'text',
): string {
  switch (cell.kind) {
    case 'empty':
      return '';
    case 'number':
      return `<c r="${reference}"${styleAttribute(styles, cell.format)}><v>${cell.value}</v></c>`;
    case 'formula':
      return cell.value === null && uncalculable === 'text'
        ? inlineTextXml(reference, `=${cell.formula}`, styles.quotedText())
        : formulaXml(reference, cell, styles);
    case 'text':
      // Text a spreadsheet would read as a formula when the cell is confirmed again.
      return inlineTextXml(
        reference,
        cell.text,
        FORMULA_LIKE_TEXT.test(cell.text) ? styles.quotedText() : 0,
      );
  }
}

function sheetXml(
  written: WrittenCell[][],
  hasDrawing: boolean,
  styles: CellStyles,
  uncalculable: 'formula' | 'text',
): string {
  const rows = written
    .map((cells, rowIndex) => {
      const rowNumber = rowIndex + 1;
      const body = cells
        .map((cell, columnIndex) =>
          cellXml(`${columnLabel(columnIndex)}${rowNumber}`, cell, styles, uncalculable),
        )
        .join('');
      return body ? `<row r="${rowNumber}">${body}</row>` : '';
    })
    .join('');

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    `<sheetData>${rows}</sheetData>`,
    hasDrawing ? '<drawing r:id="rId1"/>' : '',
    '</worksheet>',
  ].join('');
}

function lineCells(line: WorkbookCellLine): { row: number; column: number }[] {
  const cells: { row: number; column: number }[] = [];
  for (let row = line.startRow; row <= line.endRow; row += 1) {
    for (let column = line.startColumn; column <= line.endColumn; column += 1) {
      cells.push({ row, column });
    }
  }
  return cells;
}

function absoluteRange(sheetName: string, line: WorkbookCellLine): string {
  const quoted = `'${sheetName.replace(/'/g, "''")}'`;
  const start = `$${columnLabel(line.startColumn)}$${line.startRow + 1}`;
  const end = `$${columnLabel(line.endColumn)}$${line.endRow + 1}`;
  return `${quoted}!${start}:${end}`;
}

function shownText(cell: WrittenCell | undefined): string {
  if (!cell || cell.kind === 'empty') return '';
  if (cell.kind === 'text') return cell.text;
  if (cell.kind === 'number') return String(cell.value);
  if (cell.value === null) return '';
  return typeof cell.value === 'boolean' ? (cell.value ? 'TRUE' : 'FALSE') : String(cell.value);
}

function numericValue(cell: WrittenCell | undefined): number | null {
  if (cell?.kind === 'number') return cell.value;
  if (cell?.kind === 'formula' && typeof cell.value === 'number') return cell.value;
  return null;
}

/** The text cell just before a line of values: above a column, left of a row. */
function headerName(written: WrittenCell[][], values: WorkbookCellLine): string | null {
  const vertical = values.startColumn === values.endColumn && values.startRow !== values.endRow;
  const row = vertical ? values.startRow - 1 : values.startRow;
  const column = vertical ? values.startColumn : values.startColumn - 1;
  if (row < 0 || column < 0) return null;
  const cell = written[row]?.[column];
  return cell?.kind === 'text' && cell.text.trim() ? cell.text.trim() : null;
}

function resolveChart(chart: WorkbookChart, written: WrittenCell[][]): ResolvedChart {
  if ('categories' in chart) {
    return {
      type: chart.type,
      title: chart.title,
      categories: chart.categories,
      series: chart.series.map((entry, index) => ({
        name: entry.name?.trim() || headerName(written, entry.values) || `Series ${index + 1}`,
        values: entry.values,
      })),
    };
  }
  const category = columnIndex(chart.categoryColumn);
  const value = columnIndex(chart.valueColumn);
  const firstRow = chart.firstRow - 1;
  const lastRow = chart.lastRow - 1;
  const values = { startColumn: value, startRow: firstRow, endColumn: value, endRow: lastRow };
  return {
    type: chart.type,
    title: chart.title,
    categories: { startColumn: category, startRow: firstRow, endColumn: category, endRow: lastRow },
    series: [{ name: headerName(written, values) ?? chart.title, values }],
  };
}

function stringCacheXml(points: string[]): string {
  return `<c:strCache><c:ptCount val="${points.length}"/>${points
    .map((text, index) => `<c:pt idx="${index}"><c:v>${escapeXml(text)}</c:v></c:pt>`)
    .join('')}</c:strCache>`;
}

function numberCacheXml(points: (number | null)[]): string {
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${points.length}"/>${points
    .map((value, index) =>
      value === null ? '' : `<c:pt idx="${index}"><c:v>${value}</c:v></c:pt>`,
    )
    .join('')}</c:numCache>`;
}

/**
 * Each series carries the values it shows as a cache, so a reader that does not
 * calculate (a preview, Quick Look) draws the chart rather than an empty frame.
 */
function seriesXml(sheetName: string, written: WrittenCell[][], chart: ResolvedChart): string {
  const categories = lineCells(chart.categories).map(({ row, column }) =>
    shownText(written[row]?.[column]),
  );
  return chart.series
    .map((series, index) => {
      const values = lineCells(series.values).map(({ row, column }) =>
        numericValue(written[row]?.[column]),
      );
      return [
        `<c:ser><c:idx val="${index}"/><c:order val="${index}"/>`,
        `<c:tx><c:v>${escapeXml(series.name)}</c:v></c:tx>`,
        chart.type === 'line' ? '<c:marker><c:symbol val="circle"/></c:marker>' : '',
        `<c:cat><c:strRef><c:f>${escapeXml(absoluteRange(sheetName, chart.categories))}</c:f>${stringCacheXml(categories)}</c:strRef></c:cat>`,
        `<c:val><c:numRef><c:f>${escapeXml(absoluteRange(sheetName, series.values))}</c:f>${numberCacheXml(values)}</c:numRef></c:val>`,
        chart.type === 'line' ? '<c:smooth val="0"/>' : '',
        '</c:ser>',
      ].join('');
    })
    .join('');
}

function plotXml(sheetName: string, written: WrittenCell[][], chart: ResolvedChart): string {
  const series = seriesXml(sheetName, written, chart);
  if (chart.type === 'pie') {
    return `<c:pieChart><c:varyColors val="1"/>${series}</c:pieChart>`;
  }
  const axes = `<c:axId val="${CAT_AXIS_ID}"/><c:axId val="${VAL_AXIS_ID}"/>`;
  if (chart.type === 'line') {
    return `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${axes}</c:lineChart>`;
  }
  return `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series}<c:gapWidth val="150"/>${axes}</c:barChart>`;
}

/**
 * The same axis rule as the chat's chart canvas (chart-domain.ts): a line fits its data, a bar
 * starts at zero. Excel would otherwise keep a zero baseline under any line that spans more than
 * a sixth of its top value and flatten the trend.
 */
function valueAxisMinimum(written: WrittenCell[][], chart: ResolvedChart): number | null {
  if (chart.type === 'pie') return null;
  const rows: Array<Record<string, number>> = [];
  const keys = chart.series.map((_, index) => `s${index}`);
  chart.series.forEach((series, index) => {
    lineCells(series.values).forEach(({ row, column }, point) => {
      const value = numericValue(written[row]?.[column]);
      if (value === null) return;
      rows[point] = { ...(rows[point] ?? {}), [`s${index}`]: value };
    });
  });
  const points = rows.filter(Boolean);
  const axis = chart.type === 'line' ? lineChartDomain(points, keys) : barValueAxis(points, keys);
  return axis ? axis.domain[0] : null;
}

function chartXml(sheetName: string, written: WrittenCell[][], chart: ResolvedChart): string {
  const minimum = valueAxisMinimum(written, chart);
  const scaling = `<c:scaling><c:orientation val="minMax"/>${
    minimum === null ? '' : `<c:min val="${minimum}"/>`
  }</c:scaling>`;
  const axes =
    chart.type === 'pie'
      ? ''
      : [
          `<c:catAx><c:axId val="${CAT_AXIS_ID}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="${VAL_AXIS_ID}"/></c:catAx>`,
          `<c:valAx><c:axId val="${VAL_AXIS_ID}"/>${scaling}<c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:crossAx val="${CAT_AXIS_ID}"/></c:valAx>`,
        ].join('');
  const legend =
    chart.series.length > 1 || chart.type === 'pie'
      ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>'
      : '';

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    '<c:chart>',
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${escapeXml(chart.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`,
    '<c:autoTitleDeleted val="0"/>',
    `<c:plotArea><c:layout/>${plotXml(sheetName, written, chart)}${axes}</c:plotArea>`,
    legend,
    '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>',
    '</c:chart></c:chartSpace>',
  ].join('');
}

const CHART_WIDTH_COLUMNS = 8;
const CHART_HEIGHT_ROWS = 17;
const MAX_CHART_START_COLUMN = 12;

/** Beside the data when it is narrow, below it when it is wide, never over it. */
function drawingXml(written: WrittenCell[][]): string {
  const usedColumns = Math.max(0, ...written.map((row) => row.length));
  const beside = usedColumns < MAX_CHART_START_COLUMN;
  const fromColumn = beside ? usedColumns + 1 : 0;
  const fromRow = beside ? 1 : written.length + 1;
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    '<xdr:twoCellAnchor>',
    `<xdr:from><xdr:col>${fromColumn}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`,
    `<xdr:to><xdr:col>${fromColumn + CHART_WIDTH_COLUMNS}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fromRow + CHART_HEIGHT_ROWS}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`,
    '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Chart 1"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>',
    '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>',
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId1"/></a:graphicData></a:graphic>',
    '</xdr:graphicFrame><xdr:clientData/>',
    '</xdr:twoCellAnchor></xdr:wsDr>',
  ].join('');
}

/**
 * A workbook the spreadsheet application opens as a workbook.
 *
 * Written as OOXML parts rather than handed to a sandbox, because the file a
 * reader asks for must not depend on a sandbox being reachable, on the model
 * writing correct library code, or on a package index being online. Formulas
 * stay formulas, every sheet keeps its name, and a requested chart is a real
 * chart part the application renders.
 */
export async function buildWorkbook(sheets: WorkbookSheet[]): Promise<Buffer> {
  return (await buildWorkbookPackage(sheets)).data;
}

export async function buildWorkbookPackage(
  sheets: WorkbookSheet[],
  options: BuildWorkbookOptions = {},
): Promise<BuiltWorkbook> {
  const uncalculable = options.uncalculable ?? 'formula';
  const written = writtenWorkbook(sheets);
  const unresolved: WorkbookFormulaCell[] = [];
  written.forEach((rows, sheet) =>
    rows.forEach((cells, row) =>
      cells.forEach((cell, column) => {
        if (cell.kind === 'formula' && cell.value === null) {
          unresolved.push({
            sheet: sheets[sheet]!.name,
            reference: `${columnLabel(column)}${row + 1}`,
            formula: `=${cell.formula}`,
          });
        }
      }),
    ),
  );
  const zip = new JSZip();
  const chartSheets = sheets.map((sheet, index) => ({ sheet, index, chart: sheet.chart }));
  const charted = chartSheets.filter((entry) => entry.chart);

  const contentTypes = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    ...sheets.map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    ),
    ...charted.map(
      (entry) =>
        `<Override PartName="/xl/drawings/drawing${entry.index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` +
        `<Override PartName="/xl/charts/chart${entry.index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
    ),
    '</Types>',
  ].join('');
  zip.file('[Content_Types].xml', contentTypes);

  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  );

  zip.file(
    'xl/workbook.xml',
    [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
      '<sheets>',
      ...sheets.map(
        (sheet, index) =>
          `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
      ),
      '</sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>',
    ].join(''),
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      ...sheets.map(
        (_, index) =>
          `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
      ),
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
      '</Relationships>',
    ].join(''),
  );

  const styles = new CellStyles();
  for (const [index, sheet] of sheets.entries()) {
    const cells = written[index]!;
    zip.file(
      `xl/worksheets/sheet${index + 1}.xml`,
      sheetXml(cells, Boolean(sheet.chart), styles, uncalculable),
    );
    if (!sheet.chart) continue;
    zip.file(
      `xl/worksheets/_rels/sheet${index + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${index + 1}.xml"/></Relationships>`,
    );
    zip.file(`xl/drawings/drawing${index + 1}.xml`, drawingXml(cells));
    zip.file(
      `xl/drawings/_rels/drawing${index + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${index + 1}.xml"/></Relationships>`,
    );
    zip.file(
      `xl/charts/chart${index + 1}.xml`,
      chartXml(sheet.name, cells, resolveChart(sheet.chart, cells)),
    );
  }

  zip.file('xl/styles.xml', styles.xml());

  return {
    data: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }),
    unresolved,
  };
}
