import { strToU8, zipSync, type Zippable } from 'fflate';

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DRAWING_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';

export const STYLED_FIXTURE_TITLE = 'Family budget';
export const STYLED_FIXTURE_NOTE = 'Blue figures are inputs; the total is a formula.';

const STYLES = `<styleSheet xmlns="${MAIN_NS}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>
<fonts count="7">
<font><name val="Arial"/><family val="2"/><sz val="11"/></font>
<font><name val="Arial"/><b val="1"/><color rgb="00FFFFFF"/><sz val="16"/></font>
<font><name val="Arial"/><b val="1"/><color rgb="001A1F26"/><sz val="11"/></font>
<font><name val="Arial"/><color rgb="000000FF"/><sz val="11"/></font>
<font><name val="Arial"/><i val="1"/><color rgb="005B6573"/><sz val="11"/></font>
<font><name val="Arial"/><b val="1"/><color rgb="00FFFFFF"/><sz val="11"/></font>
<font><name val="Arial;background:url(//example.test/x)"/><color rgb="red"/><sz val="11"/></font>
</fonts>
<fills count="6">
<fill><patternFill/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="00245A3C"/><bgColor rgb="00245A3C"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="00E9EEEC"/><bgColor rgb="00E9EEEC"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor theme="4" tint="0.39997558519241921"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor indexed="10"/></patternFill></fill>
</fills>
<borders count="4">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><bottom style="medium"><color rgb="00245A3C"/></bottom></border>
<border><top style="thin"/></border>
<border><left style="double"><color theme="1"/></left><right style="dashed"><color indexed="10"/></right><top style="thick"><color rgb="00112233"/></top><diagonal style="thin"><color rgb="00FF0000"/></diagonal></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="12">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyAlignment="1"><alignment vertical="center" indent="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="2" borderId="0"/>
<xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0"/>
<xf numFmtId="164" fontId="3" fillId="0" borderId="0" applyAlignment="1"><alignment horizontal="right"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0"/>
<xf numFmtId="0" fontId="5" fillId="2" borderId="2"/>
<xf numFmtId="164" fontId="5" fillId="2" borderId="2" applyAlignment="1"><alignment horizontal="right"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="3" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="6" fillId="5" borderId="0"/>
</cellXfs>
</styleSheet>`;

const THEME = `<a:theme xmlns:a="${DRAWING_NS}"><a:themeElements><a:clrScheme name="Fixture">
<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>
<a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2>
<a:accent1><a:srgbClr val="2F5597"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2>
<a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4>
<a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6>
<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink>
</a:clrScheme></a:themeElements></a:theme>`;

function text(reference: string, style: number, value: string): string {
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t>${value}</t></is></c>`;
}

const BUDGET_SHEET = `<worksheet xmlns="${MAIN_NS}">
<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr baseColWidth="8" defaultRowHeight="15"/>
<cols><col width="30" customWidth="1" min="1" max="1"/><col width="14" customWidth="1" min="2" max="2"/></cols>
<sheetData>
<row r="1" ht="32" customHeight="1">${text('A1', 1, STYLED_FIXTURE_TITLE)}<c r="B1" s="2" t="n"></c><c r="C1" s="2" t="n"></c><c r="D1" s="2" t="n"></c></row>
<row r="2">${text('A2', 7, STYLED_FIXTURE_NOTE)}</row>
<row r="3" ht="22" customHeight="1">${text('A3', 3, 'Item')}${text('B3', 4, 'Amount')}</row>
<row r="4">${text('A4', 5, 'Rent')}<c r="B4" s="6"><v>1200</v></c></row>
<row r="5">${text('A5', 5, 'Food')}<c r="B5" s="6"><v>400.5</v></c></row>
<row r="6">${text('A6', 8, 'Total')}<c r="B6" s="9"><f>SUM(B4:B5)</f><v>1600.5</v></c></row>
</sheetData>
<mergeCells count="1"><mergeCell ref="A1:D1"/></mergeCells>
</worksheet>`;

const NOTES_SHEET = `<worksheet xmlns="${MAIN_NS}"><sheetData>
<row r="1">${text('A1', 10, 'Tinted theme fill with a double left edge and a wrapped note')}${text('B1', 11, 'Odd font')}</row>
</sheetData></worksheet>`;

const PLAIN_SHEET = `<worksheet xmlns="${MAIN_NS}"><sheetData>
<row r="1">${text('A1', 0, 'Plain')}${text('B1', 0, 'Sheet')}</row>
</sheetData></worksheet>`;

/** A workbook shaped like the spreadsheet skill's output, plus a theme-coloured and a plain sheet. */
export function styledWorkbook(): Uint8Array {
  const members: Record<string, string> = {
    'xl/workbook.xml': `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets><sheet name="Budget" sheetId="1" r:id="rId1"/><sheet name="Notes" sheetId="2" r:id="rId2"/><sheet name="Plain" sheetId="3" r:id="rId3"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL_NS}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${REL_NS}/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="${REL_NS}/styles" Target="styles.xml"/><Relationship Id="rId5" Type="${REL_NS}/theme" Target="theme/theme1.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
    'xl/theme/theme1.xml': THEME,
    'xl/worksheets/sheet1.xml': BUDGET_SHEET,
    'xl/worksheets/sheet2.xml': NOTES_SHEET,
    'xl/worksheets/sheet3.xml': PLAIN_SHEET,
  };
  const files: Zippable = {};
  for (const [path, xml] of Object.entries(members)) files[path] = strToU8(xml);
  return zipSync(files);
}

export const TEMPLATE_FIXTURE_TITLE = 'Weekly tasks';
export const TEMPLATE_FIXTURE_HEADER_ROW = 2;

const TEMPLATE_STYLES = `<styleSheet xmlns="${MAIN_NS}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="mm/dd/yyyy"/></numFmts>
<fonts count="2"><font><name val="Arial"/><sz val="10"/></font><font><name val="Arial"/><b val="1"/><color rgb="00FFFFFF"/><sz val="10"/></font></fonts>
<fills count="5">
<fill><patternFill/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="00186459"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="00F2F6F5"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="00FFFFFF"/></patternFill></fill>
</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0"/>
<xf numFmtId="0" fontId="0" fillId="3" borderId="0"/>
<xf numFmtId="0" fontId="0" fillId="4" borderId="0"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0"/>
</cellXfs>
</styleSheet>`;

function emptyCells(row: number, columns: string, style: number): string {
  return [...columns].map((column) => `<c r="${column}${row}" s="${style}" t="n"></c>`).join('');
}

/**
 * One sheet shaped like a generated tracker template: a title band, a header row, then
 * `taskRows` empty task rows with banded fills, a calculated-empty formula column and a
 * status list. Past the last task row sit a row whose cells carry only a number format and,
 * outside the declared dimension, a filled row.
 */
export function templateWorkbook(taskRows: number): Uint8Array {
  const first = TEMPLATE_FIXTURE_HEADER_ROW + 1;
  const last = TEMPLATE_FIXTURE_HEADER_ROW + taskRows;
  const rows = [
    `<row r="1" ht="24" customHeight="1">${text('A1', 1, TEMPLATE_FIXTURE_TITLE)}${emptyCells(1, 'BCDE', 1)}</row>`,
    `<row r="2">${text('A2', 2, 'Owner')}${text('B2', 2, 'Task')}${text('C2', 2, 'Due date')}${text('D2', 2, 'Status')}${text('E2', 2, 'Open')}</row>`,
  ];
  for (let row = first; row <= last; row += 1) {
    const band = (row - first) % 2 === 0 ? 3 : 4;
    rows.push(
      `<row r="${row}">${emptyCells(row, 'ABCD', band)}<c r="E${row}" s="${band}" t="str"><f>IF(A${row}="","",1)</f><v></v></c></row>`,
    );
  }
  rows.push(`<row r="${last + 2}">${emptyCells(last + 2, 'ABCDE', 5)}</row>`);
  rows.push(`<row r="${last + 10}">${emptyCells(last + 10, 'ABCDE', 3)}</row>`);
  const sheet = `<worksheet xmlns="${MAIN_NS}">
<dimension ref="A1:E${last + 2}"/>
<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="${TEMPLATE_FIXTURE_HEADER_ROW}" topLeftCell="A${first}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols><col width="16" customWidth="1" min="1" max="1"/><col width="40" customWidth="1" min="2" max="2"/><col width="14" customWidth="1" min="3" max="5"/></cols>
<sheetData>${rows.join('')}</sheetData>
<dataValidations count="4">
<dataValidation type="list" allowBlank="1" showDropDown="0" sqref="D${first}:D${last}"><formula1>"Not started,In progress,Done"</formula1></dataValidation>
<dataValidation type="list" allowBlank="1" showDropDown="1" sqref="A${first}:A${last}"><formula1>"Ada,Grace"</formula1></dataValidation>
<dataValidation type="date" operator="between" sqref="C${first}:C${last}"><formula1>1</formula1><formula2>2958465</formula2></dataValidation>
<dataValidation type="list"><formula1>"Stray"</formula1></dataValidation>
</dataValidations>
</worksheet>`;
  const members: Record<string, string> = {
    'xl/workbook.xml': `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets><sheet name="Tasks" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': TEMPLATE_STYLES,
    'xl/worksheets/sheet1.xml': sheet,
  };
  const files: Zippable = {};
  for (const [path, xml] of Object.entries(members)) files[path] = strToU8(xml);
  return zipSync(files);
}
