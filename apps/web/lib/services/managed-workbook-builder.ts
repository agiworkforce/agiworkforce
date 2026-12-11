import 'server-only';

import JSZip from 'jszip';
import { barValueAxis, lineChartDomain } from '@agiworkforce/unified-chat/chart-domain';

import {
  columnIndex,
  columnLabel,
  workbookEvaluationBudget,
  writtenCells,
  type ColumnFormat,
  type WrittenCell,
} from './managed-workbook-cells';

export { exactCellNumber, isNumericCellText } from './managed-workbook-cells';

export interface WorkbookChart {
  type: 'bar' | 'line' | 'pie';
  title: string;
  categoryColumn: string;
  valueColumn: string;
  firstRow: number;
  lastRow: number;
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

class CellStyles {
  private readonly styleByFormat = new Map<string, number>();
  private readonly custom = new Map<string, number>();
  private readonly formatIds: number[] = [0];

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
      .map(
        (id) =>
          `<xf numFmtId="${id}" fontId="0" fillId="0" borderId="0" xfId="0"${id === 0 ? '' : ' applyNumberFormat="1"'}/>`,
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

function cellXml(reference: string, cell: WrittenCell, styles: CellStyles): string {
  switch (cell.kind) {
    case 'empty':
      return '';
    case 'number':
      return `<c r="${reference}"${styleAttribute(styles, cell.format)}><v>${cell.value}</v></c>`;
    case 'formula':
      return `<c r="${reference}"${styleAttribute(styles, cell.format)}><f>${escapeXml(cell.formula)}</f>${
        cell.value === null ? '' : `<v>${cell.value}</v>`
      }</c>`;
    case 'text':
      return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.text)}</t></is></c>`;
  }
}

function sheetXml(written: WrittenCell[][], hasDrawing: boolean, styles: CellStyles): string {
  const rows = written
    .map((cells, rowIndex) => {
      const rowNumber = rowIndex + 1;
      const body = cells
        .map((cell, columnIndex) =>
          cellXml(`${columnLabel(columnIndex)}${rowNumber}`, cell, styles),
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

function seriesXml(sheet: WorkbookSheet, chart: WorkbookChart): string {
  const quoted = `'${sheet.name.replace(/'/g, "''")}'`;
  const categories = `${quoted}!$${chart.categoryColumn}$${chart.firstRow}:$${chart.categoryColumn}$${chart.lastRow}`;
  const values = `${quoted}!$${chart.valueColumn}$${chart.firstRow}:$${chart.valueColumn}$${chart.lastRow}`;
  return [
    '<c:ser><c:idx val="0"/><c:order val="0"/>',
    `<c:tx><c:strRef><c:f>${escapeXml(`${quoted}!$${chart.valueColumn}$1`)}</c:f></c:strRef></c:tx>`,
    `<c:cat><c:strRef><c:f>${escapeXml(categories)}</c:f></c:strRef></c:cat>`,
    `<c:val><c:numRef><c:f>${escapeXml(values)}</c:f></c:numRef></c:val>`,
    '</c:ser>',
  ].join('');
}

function plotXml(sheet: WorkbookSheet, chart: WorkbookChart): string {
  const series = seriesXml(sheet, chart);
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
function valueAxisMinimum(written: WrittenCell[][], chart: WorkbookChart): number | null {
  if (chart.type === 'pie') return null;
  const column = columnIndex(chart.valueColumn);
  const rows: Array<{ value: number }> = [];
  const lastRow = Math.min(chart.lastRow, written.length);
  for (let row = chart.firstRow; row <= lastRow; row += 1) {
    const cell = written[row - 1]?.[column];
    if (cell?.kind === 'number') rows.push({ value: cell.value });
  }
  const axis =
    chart.type === 'line' ? lineChartDomain(rows, ['value']) : barValueAxis(rows, ['value']);
  return axis ? axis.domain[0] : null;
}

function chartXml(sheet: WorkbookSheet, written: WrittenCell[][], chart: WorkbookChart): string {
  const minimum = valueAxisMinimum(written, chart);
  const scaling = `<c:scaling><c:orientation val="minMax"/>${
    minimum === null ? '' : `<c:min val="${minimum}"/>`
  }</c:scaling>`;
  const axes =
    chart.type === 'pie'
      ? ''
      : [
          `<c:catAx><c:axId val="${CAT_AXIS_ID}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="${VAL_AXIS_ID}"/></c:catAx>`,
          `<c:valAx><c:axId val="${VAL_AXIS_ID}"/>${scaling}<c:delete val="0"/><c:axPos val="l"/><c:crossAx val="${CAT_AXIS_ID}"/></c:valAx>`,
        ].join('');

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    '<c:chart>',
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${escapeXml(chart.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`,
    '<c:autoTitleDeleted val="0"/>',
    `<c:plotArea><c:layout/>${plotXml(sheet, chart)}${axes}</c:plotArea>`,
    '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>',
    '</c:chart></c:chartSpace>',
  ].join('');
}

function drawingXml(chart: WorkbookChart): string {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    '<xdr:twoCellAnchor>',
    `<xdr:from><xdr:col>${Math.max(1, chart.valueColumn.length + 4)}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`,
    '<xdr:to><xdr:col>14</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>18</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>',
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
  const budget = workbookEvaluationBudget();
  for (const [index, sheet] of sheets.entries()) {
    const written = writtenCells(sheet.rows, sheet.columnFormats, budget);
    zip.file(
      `xl/worksheets/sheet${index + 1}.xml`,
      sheetXml(written, Boolean(sheet.chart), styles),
    );
    if (!sheet.chart) continue;
    zip.file(
      `xl/worksheets/_rels/sheet${index + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${index + 1}.xml"/></Relationships>`,
    );
    zip.file(`xl/drawings/drawing${index + 1}.xml`, drawingXml(sheet.chart));
    zip.file(
      `xl/drawings/_rels/drawing${index + 1}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${index + 1}.xml"/></Relationships>`,
    );
    zip.file(`xl/charts/chart${index + 1}.xml`, chartXml(sheet, written, sheet.chart));
  }

  zip.file('xl/styles.xml', styles.xml());

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
