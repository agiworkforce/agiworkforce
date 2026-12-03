import {
  ConditionalFormatReader,
  conditionalOverrides,
  type CellOverride,
  type ConditionalValues,
} from './workbook-conditional';

const MAX_STYLE_ENTRIES = 65_490;
const MAX_LOOK_CELLS = 60_000;
const MAX_LOOK_ROW_HEIGHTS = 20_000;
const MAX_LOOK_MERGES = 5_000;
const MAX_LOOK_COLUMN_SPANS = 2_000;
const MAX_LOOK_LISTS = 1_000;
const MAX_LOOK_COLUMNS = 1_000;
const MAX_COLUMN_PX = 1_000;
const MAX_ROW_PX = 600;
const MAX_FONT_PT = 72;
const MAX_INDENT = 15;
const COLUMN_STRIDE = 16_384;
const PX_PER_POINT = 4 / 3;
const DEFAULT_FONT_PT = 11;
const DEFAULT_ROW_POINTS = 15;
const DEFAULT_BASE_COLUMN_CHARS = 8;
const COLUMN_PADDING_PX = 5;
const HEX_COLOUR = /^[0-9a-fA-F]{6}$/;
const ARGB_COLOUR = /^[0-9a-fA-F]{8}$/;
const SAFE_FONT_NAME = /^[A-Za-z0-9][A-Za-z0-9 .&_-]{0,39}$/;
const MERGE_REF = /^([A-Z]{1,3})(\d{1,7}):([A-Z]{1,3})(\d{1,7})$/;
const AREA_REF = /^\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?$/;

/** Row and column of a cell in a sheet's grid, packed into one map key. */
export function lookKey(row: number, column: number): number {
  return row * COLUMN_STRIDE + column;
}

export interface CellBorderEdge {
  /** Line width in pixels. */
  width: number;
  line: 'solid' | 'dashed' | 'dotted' | 'double';
  /** Six hex digits, no "#". */
  color: string;
}

export interface CellStyle {
  /** Six hex digits, no "#"; null for no fill. */
  fill: string | null;
  /** Six hex digits, no "#"; null for the automatic colour. */
  color: string | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** Font size in points when the cell's font sets one. */
  size: number | null;
  family: string | null;
  align: 'left' | 'center' | 'right' | 'justify' | null;
  vertical: 'top' | 'middle' | 'bottom' | null;
  wrap: boolean;
  indent: number;
  top: CellBorderEdge | null;
  right: CellBorderEdge | null;
  bottom: CellBorderEdge | null;
  left: CellBorderEdge | null;
}

export interface LookRange {
  row: number;
  column: number;
  rows: number;
  columns: number;
}

export type LookMerge = LookRange;

/**
 * How a worksheet looks in the file: cell fills, fonts, alignment and borders, column
 * widths, row heights, merged ranges, frozen panes, gridlines and the cells that offer a
 * list of choices. Rows and columns are the sheet's grid coordinates, the same as its CSV:
 * row 0 is the CSV's first line.
 */
export interface SheetLook {
  /**
   * Rows and columns the sheet draws. At least the CSV's, and further down and to the right
   * while empty cells carry a visible format inside the sheet's declared dimension.
   */
  rows: number;
  columns: number;
  font: { family: string | null; size: number };
  styles: readonly CellStyle[];
  /** Index into `styles` by {@link lookKey}; a cell with no entry has the plain style. */
  cells: ReadonlyMap<number, number>;
  /** Pixels, one per grid column up to the column limit. */
  columnWidths: readonly number[];
  /** Pixels, for rows whose height the file sets. */
  rowHeights: ReadonlyMap<number, number>;
  /** Pixels. */
  defaultRowHeight: number;
  merges: readonly LookMerge[];
  frozenRows: number;
  frozenColumns: number;
  gridlines: boolean;
  /** Ranges whose cells offer a list of choices with an in-cell dropdown. */
  lists: readonly LookRange[];
}

interface RawColour {
  rgb?: string;
  theme?: number;
  indexed?: number;
  tint: number;
}

interface RawFont {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  size: number | null;
  name: string | null;
  color: RawColour | null;
}

/** A differential style: what a conditional formatting rule changes about a cell. */
interface RawDifferential {
  bold: boolean | undefined;
  italic: boolean | undefined;
  underline: boolean | undefined;
  strike: boolean | undefined;
  color: RawColour | null;
  foreground: RawColour | null;
  background: RawColour | null;
  solid: boolean;
}

interface RawEdge {
  style: string;
  color: RawColour | null;
}

type EdgeName = 'left' | 'right' | 'top' | 'bottom';

interface RawBorder {
  left: RawEdge | null;
  right: RawEdge | null;
  top: RawEdge | null;
  bottom: RawEdge | null;
}

interface RawXf {
  fontId: number;
  fillId: number;
  borderId: number;
  horizontal: string | undefined;
  vertical: string | undefined;
  wrap: boolean;
  indent: number;
}

const INDEXED_COLOURS = [
  '000000',
  'FFFFFF',
  'FF0000',
  '00FF00',
  '0000FF',
  'FFFF00',
  'FF00FF',
  '00FFFF',
  '000000',
  'FFFFFF',
  'FF0000',
  '00FF00',
  '0000FF',
  'FFFF00',
  'FF00FF',
  '00FFFF',
  '800000',
  '008000',
  '000080',
  '808000',
  '800080',
  '008080',
  'C0C0C0',
  '808080',
  '9999FF',
  '993366',
  'FFFFCC',
  'CCFFFF',
  '660066',
  'FF8080',
  '0066CC',
  'CCCCFF',
  '000080',
  'FF00FF',
  'FFFF00',
  '00FFFF',
  '800080',
  '800000',
  '008080',
  '0000FF',
  '00CCFF',
  'CCFFFF',
  'CCFFCC',
  'FFFF99',
  '99CCFF',
  'FF99CC',
  'CC99FF',
  'FFCC99',
  '3366FF',
  '33CCCC',
  '99CC00',
  'FFCC00',
  'FF9900',
  'FF6600',
  '666699',
  '969696',
  '003366',
  '339966',
  '003300',
  '333300',
  '993300',
  '993366',
  '333399',
  '333333',
];

const THEME_SLOTS = [
  'lt1',
  'dk1',
  'lt2',
  'dk2',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
  'hlink',
  'folHlink',
] as const;

const DEFAULT_THEME: Readonly<Record<(typeof THEME_SLOTS)[number], string>> = {
  lt1: 'FFFFFF',
  dk1: '000000',
  lt2: 'E7E6E6',
  dk2: '44546A',
  accent1: '4472C4',
  accent2: 'ED7D31',
  accent3: 'A5A5A5',
  accent4: 'FFC000',
  accent5: '5B9BD5',
  accent6: '70AD47',
  hlink: '0563C1',
  folHlink: '954F72',
};

function whole(raw: string | undefined, max: number): number | null {
  if (raw === undefined || !/^\d{1,9}$/.test(raw.trim())) return null;
  const value = Number(raw);
  return value <= max ? value : null;
}

function decimal(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const value = Number(raw.trim());
  return raw.trim() !== '' && Number.isFinite(value) ? value : null;
}

function flag(attributes: Readonly<Record<string, string>>): boolean {
  const value = attributes['val']?.trim().toLowerCase();
  return value !== '0' && value !== 'false';
}

function rawColour(attributes: Readonly<Record<string, string>>): RawColour | null {
  const tint = Math.max(-1, Math.min(1, decimal(attributes['tint']) ?? 0));
  const rgb = attributes['rgb']?.trim();
  if (rgb && (HEX_COLOUR.test(rgb) || ARGB_COLOUR.test(rgb))) {
    return { rgb: rgb.slice(-6).toUpperCase(), tint };
  }
  const theme = whole(attributes['theme'], THEME_SLOTS.length - 1);
  if (theme !== null) return { theme, tint };
  const indexed = whole(attributes['indexed'], INDEXED_COLOURS.length + 1);
  if (indexed !== null) return { indexed, tint };
  return null;
}

function channels(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

function hexOf(red: number, green: number, blue: number): string {
  return [red, green, blue]
    .map((channel) =>
      Math.max(0, Math.min(255, Math.round(channel)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
}

function tinted(hex: string, tint: number): string {
  if (tint === 0) return hex;
  const [red, green, blue] = channels(hex).map((channel) => channel / 255) as [
    number,
    number,
    number,
  ];
  const high = Math.max(red, green, blue);
  const low = Math.min(red, green, blue);
  const lightness = (high + low) / 2;
  const spread = high - low;
  let hue = 0;
  let saturation = 0;
  if (spread !== 0) {
    saturation = lightness > 0.5 ? spread / (2 - high - low) : spread / (high + low);
    if (high === red) hue = (green - blue) / spread + (green < blue ? 6 : 0);
    else if (high === green) hue = (blue - red) / spread + 2;
    else hue = (red - green) / spread + 4;
    hue /= 6;
  }
  const shifted = tint < 0 ? lightness * (1 + tint) : lightness * (1 - tint) + tint;
  if (saturation === 0) return hexOf(shifted * 255, shifted * 255, shifted * 255);
  const upper =
    shifted < 0.5 ? shifted * (1 + saturation) : shifted + saturation - shifted * saturation;
  const lower = 2 * shifted - upper;
  const channel = (offset: number) => {
    let at = hue + offset;
    if (at < 0) at += 1;
    if (at > 1) at -= 1;
    if (at < 1 / 6) return lower + (upper - lower) * 6 * at;
    if (at < 1 / 2) return upper;
    if (at < 2 / 3) return lower + (upper - lower) * (2 / 3 - at) * 6;
    return lower;
  };
  return hexOf(channel(1 / 3) * 255, channel(0) * 255, channel(-1 / 3) * 255);
}

/** The colours of a workbook theme part, fed its colour scheme entries in document order. */
export class ThemePalette {
  private readonly colours = new Map<string, string>();
  private slot: string | null = null;

  open(name: string, attributes: Readonly<Record<string, string>>): void {
    if ((THEME_SLOTS as readonly string[]).includes(name)) {
      this.slot = name;
      return;
    }
    if (!this.slot) return;
    const value =
      name === 'srgbClr'
        ? attributes['val']
        : name === 'sysClr'
          ? attributes['lastClr']
          : undefined;
    if (value !== undefined && HEX_COLOUR.test(value.trim())) {
      this.colours.set(this.slot, value.trim().toUpperCase());
    }
  }

  close(name: string): void {
    if (name === this.slot) this.slot = null;
  }

  colour(index: number): string {
    const slot = THEME_SLOTS[index] ?? 'dk1';
    return this.colours.get(slot) ?? DEFAULT_THEME[slot];
  }
}

function resolveColour(colour: RawColour | null, theme: ThemePalette): string | null {
  if (!colour) return null;
  let base: string | null = null;
  if (colour.rgb) base = colour.rgb;
  else if (colour.theme !== undefined) base = theme.colour(colour.theme);
  else if (colour.indexed !== undefined) {
    base = colour.indexed === 65 ? 'FFFFFF' : (INDEXED_COLOURS[colour.indexed] ?? null);
    if (colour.indexed === 64) return null;
  }
  return base ? tinted(base, colour.tint) : null;
}

const BORDER_SHAPES: Readonly<Record<string, Pick<CellBorderEdge, 'width' | 'line'>>> = {
  thin: { width: 1, line: 'solid' },
  hair: { width: 1, line: 'dotted' },
  dotted: { width: 1, line: 'dotted' },
  dashed: { width: 1, line: 'dashed' },
  dashDot: { width: 1, line: 'dashed' },
  dashDotDot: { width: 1, line: 'dashed' },
  medium: { width: 2, line: 'solid' },
  mediumDashed: { width: 2, line: 'dashed' },
  mediumDashDot: { width: 2, line: 'dashed' },
  mediumDashDotDot: { width: 2, line: 'dashed' },
  slantDashDot: { width: 2, line: 'dashed' },
  thick: { width: 3, line: 'solid' },
  double: { width: 3, line: 'double' },
};

const HORIZONTAL_ALIGNMENTS: Readonly<Record<string, CellStyle['align']>> = {
  left: 'left',
  center: 'center',
  centerContinuous: 'center',
  right: 'right',
  justify: 'justify',
};

const VERTICAL_ALIGNMENTS: Readonly<Record<string, CellStyle['vertical']>> = {
  top: 'top',
  center: 'middle',
  bottom: 'bottom',
};

const PLAIN_STYLE: CellStyle = {
  fill: null,
  color: null,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  size: null,
  family: null,
  align: null,
  vertical: null,
  wrap: false,
  indent: 0,
  top: null,
  right: null,
  bottom: null,
  left: null,
};

function isPlainStyle(style: CellStyle): boolean {
  return (Object.keys(PLAIN_STYLE) as (keyof CellStyle)[]).every(
    (key) => style[key] === PLAIN_STYLE[key],
  );
}

function withOverride(style: CellStyle, override: CellOverride | undefined): CellStyle {
  if (!override) return style;
  return {
    ...style,
    fill: override.fill ?? style.fill,
    color: override.color ?? style.color,
    bold: override.bold ?? style.bold,
    italic: override.italic ?? style.italic,
    underline: override.underline ?? style.underline,
    strike: override.strike ?? style.strike,
  };
}

function safeFontName(name: string | null): string | null {
  const trimmed = name?.trim() ?? '';
  return SAFE_FONT_NAME.test(trimmed) ? trimmed : null;
}

const PRESET_BORDER_COLOUR = '000000';

/**
 * The look of each cell style in a workbook's styles part, fed its `fonts`, `fills`, `borders`
 * and `cellXfs` entries in document order. Entries past the bounds are not recorded, and the
 * cells that use them keep the plain style.
 */
export class CellLookTable {
  private readonly fonts: RawFont[] = [];
  private readonly fills: (RawColour | null)[] = [];
  private readonly borders: RawBorder[] = [];
  private readonly xfs: RawXf[] = [];
  private readonly differentials: RawDifferential[] = [];
  private differential: RawDifferential | null = null;
  private differentialPart: 'font' | 'fill' | null = null;
  private section: 'fonts' | 'fills' | 'borders' | 'cellXfs' | 'dxfs' | null = null;
  private font: RawFont | null = null;
  private fill: { solid: boolean; colour: RawColour | null } | null = null;
  private border: RawBorder | null = null;
  private edge: EdgeName | null = null;
  private xf: RawXf | null = null;

  open(name: string, attributes: Readonly<Record<string, string>>): void {
    if (
      name === 'fonts' ||
      name === 'fills' ||
      name === 'borders' ||
      name === 'cellXfs' ||
      name === 'dxfs'
    ) {
      this.section = name;
    } else if (this.section === 'dxfs') {
      this.openDifferential(name, attributes);
    } else if (this.section === 'fonts') {
      this.openFont(name, attributes);
    } else if (this.section === 'fills') {
      this.openFill(name, attributes);
    } else if (this.section === 'borders') {
      this.openBorder(name, attributes);
    } else if (this.section === 'cellXfs') {
      this.openXf(name, attributes);
    }
  }

  close(name: string): void {
    if (this.section === 'dxfs') {
      this.closeDifferential(name);
    } else if (name === 'fonts' || name === 'fills' || name === 'borders' || name === 'cellXfs') {
      this.section = null;
    } else if (name === 'font' && this.font) {
      if (this.fonts.length < MAX_STYLE_ENTRIES) this.fonts.push(this.font);
      this.font = null;
    } else if (name === 'fill' && this.fill) {
      if (this.fills.length < MAX_STYLE_ENTRIES) {
        this.fills.push(this.fill.solid ? this.fill.colour : null);
      }
      this.fill = null;
    } else if (name === 'border' && this.border) {
      if (this.borders.length < MAX_STYLE_ENTRIES) this.borders.push(this.border);
      this.border = null;
      this.edge = null;
    } else if (this.edge && name === this.edge) {
      this.edge = null;
    } else if (name === 'xf' && this.xf) {
      if (this.xfs.length < MAX_STYLE_ENTRIES) this.xfs.push(this.xf);
      this.xf = null;
    }
  }

  private openDifferential(name: string, attributes: Readonly<Record<string, string>>): void {
    if (name === 'dxf') {
      this.differential = {
        bold: undefined,
        italic: undefined,
        underline: undefined,
        strike: undefined,
        color: null,
        foreground: null,
        background: null,
        solid: true,
      };
      return;
    }
    const dxf = this.differential;
    if (!dxf) return;
    if (name === 'font' || name === 'fill') this.differentialPart = name;
    else if (this.differentialPart === 'font') {
      if (name === 'b') dxf.bold = flag(attributes);
      else if (name === 'i') dxf.italic = flag(attributes);
      else if (name === 'strike') dxf.strike = flag(attributes);
      else if (name === 'u') dxf.underline = (attributes['val'] ?? 'single') !== 'none';
      else if (name === 'color') dxf.color = rawColour(attributes);
    } else if (this.differentialPart === 'fill') {
      if (name === 'patternFill') dxf.solid = (attributes['patternType'] ?? 'solid') === 'solid';
      else if (name === 'fgColor') dxf.foreground = rawColour(attributes);
      else if (name === 'bgColor') dxf.background = rawColour(attributes);
    }
  }

  private closeDifferential(name: string): void {
    if (name === 'dxfs') {
      this.section = null;
      this.differential = null;
      this.differentialPart = null;
    } else if (name === 'font' || name === 'fill') {
      this.differentialPart = null;
    } else if (name === 'dxf' && this.differential) {
      if (this.differentials.length < MAX_STYLE_ENTRIES) this.differentials.push(this.differential);
      this.differential = null;
      this.differentialPart = null;
    }
  }

  /**
   * What a differential style changes, or null when it changes nothing visible. A solid fill in
   * a differential style is its background colour, with the foreground colour as a fallback.
   */
  differentialLook(index: number, theme: ThemePalette): CellOverride | null {
    const dxf = this.differentials[index];
    if (!dxf) return null;
    const look: CellOverride = {};
    const fill = dxf.solid
      ? (resolveColour(dxf.background, theme) ?? resolveColour(dxf.foreground, theme))
      : null;
    if (fill) look.fill = fill;
    const color = resolveColour(dxf.color, theme);
    if (color) look.color = color;
    if (dxf.bold !== undefined) look.bold = dxf.bold;
    if (dxf.italic !== undefined) look.italic = dxf.italic;
    if (dxf.underline !== undefined) look.underline = dxf.underline;
    if (dxf.strike !== undefined) look.strike = dxf.strike;
    return Object.keys(look).length > 0 ? look : null;
  }

  private openFont(name: string, attributes: Readonly<Record<string, string>>): void {
    if (name === 'font') {
      this.font = {
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        size: null,
        name: null,
        color: null,
      };
      return;
    }
    const font = this.font;
    if (!font) return;
    if (name === 'b') font.bold = flag(attributes);
    else if (name === 'i') font.italic = flag(attributes);
    else if (name === 'strike') font.strike = flag(attributes);
    else if (name === 'u') font.underline = (attributes['val'] ?? 'single') !== 'none';
    else if (name === 'sz') {
      const size = decimal(attributes['val']);
      font.size = size !== null && size > 0 ? Math.min(size, MAX_FONT_PT) : null;
    } else if (name === 'name') font.name = attributes['val'] ?? null;
    else if (name === 'color') font.color = rawColour(attributes);
  }

  private openFill(name: string, attributes: Readonly<Record<string, string>>): void {
    if (name === 'fill') this.fill = { solid: false, colour: null };
    else if (!this.fill) return;
    else if (name === 'patternFill') this.fill.solid = attributes['patternType'] === 'solid';
    else if (name === 'fgColor') this.fill.colour = rawColour(attributes);
  }

  private openBorder(name: string, attributes: Readonly<Record<string, string>>): void {
    if (name === 'border') {
      this.border = { left: null, right: null, top: null, bottom: null };
      return;
    }
    const border = this.border;
    if (!border) return;
    const edge =
      name === 'left' || name === 'start'
        ? 'left'
        : name === 'right' || name === 'end'
          ? 'right'
          : name === 'top' || name === 'bottom'
            ? name
            : null;
    if (edge) {
      this.edge = edge;
      const style = attributes['style'];
      border[edge] = style && style !== 'none' ? { style, color: null } : null;
    } else if (name === 'color' && this.edge) {
      const current = border[this.edge];
      if (current) current.color = rawColour(attributes);
    } else if (name !== 'color') {
      this.edge = null;
    }
  }

  private openXf(name: string, attributes: Readonly<Record<string, string>>): void {
    if (name === 'xf') {
      this.xf = {
        fontId: whole(attributes['fontId'], MAX_STYLE_ENTRIES) ?? 0,
        fillId: whole(attributes['fillId'], MAX_STYLE_ENTRIES) ?? 0,
        borderId: whole(attributes['borderId'], MAX_STYLE_ENTRIES) ?? 0,
        horizontal: undefined,
        vertical: undefined,
        wrap: false,
        indent: 0,
      };
    } else if (name === 'alignment' && this.xf) {
      this.xf.horizontal = attributes['horizontal'];
      this.xf.vertical = attributes['vertical'];
      const wrap = attributes['wrapText']?.trim().toLowerCase();
      this.xf.wrap = wrap === '1' || wrap === 'true';
      this.xf.indent = whole(attributes['indent'], MAX_INDENT) ?? 0;
    }
  }

  get defaultFont(): { name: string | null; size: number } {
    const font = this.fonts[0];
    return { name: safeFontName(font?.name ?? null), size: font?.size ?? DEFAULT_FONT_PT };
  }

  style(xfIndex: number, theme: ThemePalette): CellStyle {
    const xf = this.xfs[xfIndex];
    if (!xf) return PLAIN_STYLE;
    const font = this.fonts[xf.fontId];
    const border = this.borders[xf.borderId];
    const base = this.fonts[0];
    const fill = resolveColour(this.fills[xf.fillId] ?? null, theme);
    let color = resolveColour(font?.color ?? null, theme);
    if (fill === null && color !== null && color === resolveColour(base?.color ?? null, theme)) {
      color = null;
    }
    const size = font?.size ?? null;
    const family = safeFontName(font?.name ?? null);
    const edge = (value: RawEdge | null | undefined): CellBorderEdge | null => {
      if (!value) return null;
      const shape = BORDER_SHAPES[value.style];
      if (!shape) return null;
      return {
        ...shape,
        color: resolveColour(value.color, theme) ?? PRESET_BORDER_COLOUR,
      };
    };
    return {
      fill,
      color,
      bold: font?.bold ?? false,
      italic: font?.italic ?? false,
      underline: font?.underline ?? false,
      strike: font?.strike ?? false,
      size: size === (base?.size ?? null) ? null : size,
      family: family === safeFontName(base?.name ?? null) ? null : family,
      align: xf.horizontal ? (HORIZONTAL_ALIGNMENTS[xf.horizontal] ?? null) : null,
      vertical: xf.vertical ? (VERTICAL_ALIGNMENTS[xf.vertical] ?? null) : null,
      wrap: xf.wrap,
      indent: xf.indent,
      top: edge(border?.top),
      right: edge(border?.right),
      bottom: edge(border?.bottom),
      left: edge(border?.left),
    };
  }
}

function columnNumber(letters: string): number {
  let column = 0;
  for (const letter of letters) column = column * 26 + letter.charCodeAt(0) - 64;
  return column - 1;
}

/**
 * What a worksheet part says about its look, fed its elements as they are read. Every
 * collection is bounded, so a hostile sheet cannot grow it without limit.
 */
export class SheetLookReader {
  private readonly cells = new Map<number, number>();
  private readonly spans: { min: number; max: number; width: number }[] = [];
  private readonly heights = new Map<number, number>();
  private readonly mergeRanges: Area[] = [];
  private readonly listRanges: Area[] = [];
  private dimension: Area | null = null;
  private defaultColumnChars: number | null = null;
  private baseColumnChars: number | null = null;
  private defaultRowPoints: number | null = null;
  private frozenSplitRows = 0;
  private frozenSplitColumns = 0;
  private gridlines = true;
  private readonly conditional = new ConditionalFormatReader();

  cell(row: number, column: number, xfIndex: number): void {
    if (xfIndex <= 0 || column >= COLUMN_STRIDE) return;
    if (this.cells.size >= MAX_LOOK_CELLS && !this.cells.has(lookKey(row, column))) return;
    this.cells.set(lookKey(row, column), xfIndex);
  }

  /** Text inside an element the look reads, such as a conditional formatting formula. */
  text(value: string): void {
    this.conditional.text(value);
  }

  close(name: string): void {
    this.conditional.close(name);
  }

  open(name: string, attributes: Readonly<Record<string, string>>, row: number): void {
    this.conditional.open(name, attributes);
    if (name === 'col') this.column(attributes);
    else if (name === 'row') this.rowHeight(row, attributes);
    else if (name === 'mergeCell') this.merge(attributes['ref']);
    else if (name === 'dimension') this.dimension = area(attributes['ref']);
    else if (name === 'dataValidation') this.list(attributes);
    else if (name === 'sheetFormatPr') {
      this.defaultColumnChars = decimal(attributes['defaultColWidth']);
      this.baseColumnChars = decimal(attributes['baseColWidth']);
      this.defaultRowPoints = decimal(attributes['defaultRowHeight']);
    } else if (name === 'sheetView') {
      const shown = attributes['showGridLines']?.trim().toLowerCase();
      this.gridlines = shown !== '0' && shown !== 'false';
    } else if (name === 'pane') {
      const state = attributes['state'];
      if (state === 'frozen' || state === 'frozenSplit') {
        this.frozenSplitRows = whole(attributes['ySplit'], MAX_LOOK_ROW_HEIGHTS) ?? 0;
        this.frozenSplitColumns = whole(attributes['xSplit'], MAX_LOOK_COLUMNS) ?? 0;
      }
    }
  }

  private column(attributes: Readonly<Record<string, string>>): void {
    if (this.spans.length >= MAX_LOOK_COLUMN_SPANS) return;
    const min = whole(attributes['min'], COLUMN_STRIDE);
    const max = whole(attributes['max'], COLUMN_STRIDE);
    const width = decimal(attributes['width']);
    if (min === null || max === null || width === null || min < 1 || max < min || width < 0) return;
    this.spans.push({ min: min - 1, max: max - 1, width });
  }

  private rowHeight(row: number, attributes: Readonly<Record<string, string>>): void {
    const points = decimal(attributes['ht']);
    if (points === null || points < 0 || row < 0) return;
    if (this.heights.size >= MAX_LOOK_ROW_HEIGHTS && !this.heights.has(row)) return;
    this.heights.set(row, points);
  }

  private list(attributes: Readonly<Record<string, string>>): void {
    if (attributes['type'] !== 'list') return;
    const hidden = attributes['showDropDown']?.trim().toLowerCase();
    if (hidden === '1' || hidden === 'true') return;
    for (const reference of (attributes['sqref'] ?? '').split(/\s+/)) {
      if (this.listRanges.length >= MAX_LOOK_LISTS) return;
      const range = area(reference);
      if (range) this.listRanges.push(range);
    }
  }

  private merge(reference: string | undefined): void {
    if (this.mergeRanges.length >= MAX_LOOK_MERGES) return;
    const match = MERGE_REF.exec(reference?.trim() ?? '');
    if (!match) return;
    const left = columnNumber(match[1]!);
    const right = columnNumber(match[3]!);
    const top = Number(match[2]) - 1;
    const bottom = Number(match[4]) - 1;
    if (top < 0 || bottom < top || right < left) return;
    if (top === bottom && left === right) return;
    this.mergeRanges.push({ top, left, bottom, right });
  }

  /** The sheet's look in grid coordinates, or undefined when the file sets nothing visible. */
  build(
    grid: { firstRow: number; rowCount: number; width: number },
    table: CellLookTable,
    theme: ThemePalette,
    values?: ConditionalValues,
  ): SheetLook | undefined {
    if (grid.rowCount <= 0 || grid.width <= 0) return undefined;
    const { firstRow } = grid;
    const resolved = new Map<number, CellStyle>();
    const styleOf = (xfIndex: number) => {
      let style = resolved.get(xfIndex);
      if (!style) {
        style = table.style(xfIndex, theme);
        resolved.set(xfIndex, style);
      }
      return style;
    };
    let rowCount = grid.rowCount;
    let width = grid.width;
    for (const [key, xfIndex] of this.cells) {
      const row = Math.floor(key / COLUMN_STRIDE);
      const column = key % COLUMN_STRIDE;
      if (row < firstRow || isPlainStyle(styleOf(xfIndex))) continue;
      if (this.dimension && (row > this.dimension.bottom || column > this.dimension.right)) {
        continue;
      }
      rowCount = Math.max(rowCount, row - firstRow + 1);
      width = Math.max(width, column + 1);
    }
    const defaults = table.defaultFont;
    const digitPx = Math.max(
      1,
      Math.round(defaults.size * PX_PER_POINT * (isWideFont(defaults.name) ? 0.556 : 0.48)),
    );
    const defaultColumnPx = this.defaultColumnChars
      ? this.defaultColumnChars * digitPx
      : (this.baseColumnChars ?? DEFAULT_BASE_COLUMN_CHARS) * digitPx + COLUMN_PADDING_PX;
    const columnCount = Math.min(width, MAX_LOOK_COLUMNS);
    const columnWidths = Array.from({ length: columnCount }, () => Math.round(defaultColumnPx));
    let customWidths = false;
    for (const span of this.spans) {
      const px = Math.max(0, Math.min(MAX_COLUMN_PX, Math.round(span.width * digitPx)));
      for (let column = span.min; column <= Math.min(span.max, columnCount - 1); column += 1) {
        columnWidths[column] = px;
        customWidths = true;
      }
    }
    const rowHeights = new Map<number, number>();
    for (const [row, points] of this.heights) {
      const at = row - firstRow;
      if (at >= 0 && at < rowCount) {
        rowHeights.set(at, Math.min(MAX_ROW_PX, Math.round(points * PX_PER_POINT)));
      }
    }
    const styles: CellStyle[] = [];
    const known = new Map<string, number>();
    const cells = new Map<number, number>();
    const conditional = values
      ? conditionalOverrides({
          blocks: this.conditional.formats,
          grid: { top: firstRow, bottom: firstRow + rowCount - 1, columns: width },
          values,
          differential: (index) => table.differentialLook(index, theme),
          colour: (attributes) => resolveColour(rawColour(attributes), theme),
          key: lookKey,
        })
      : new Map<number, CellOverride>();
    const place = (key: number, style: CellStyle) => {
      const row = Math.floor(key / COLUMN_STRIDE) - firstRow;
      const column = key % COLUMN_STRIDE;
      if (row < 0 || row >= rowCount || column >= width || isPlainStyle(style)) return;
      if (cells.size >= MAX_LOOK_CELLS && !cells.has(lookKey(row, column))) return;
      const signature = JSON.stringify(style);
      let index = known.get(signature);
      if (index === undefined) {
        index = styles.length;
        styles.push(style);
        known.set(signature, index);
      }
      cells.set(lookKey(row, column), index);
    };
    for (const [key, xfIndex] of this.cells) {
      place(key, withOverride(styleOf(xfIndex), conditional.get(key)));
    }
    for (const [key, override] of conditional) {
      if (!this.cells.has(key)) place(key, withOverride(PLAIN_STYLE, override));
    }
    const merges: LookMerge[] = [];
    for (const range of this.mergeRanges) {
      const merge = gridRange(range, firstRow, rowCount, width);
      if (merge && merge.row + firstRow === range.top && (merge.rows > 1 || merge.columns > 1)) {
        merges.push(merge);
      }
    }
    const lists: LookRange[] = [];
    for (const range of this.listRanges) {
      const list = gridRange(range, firstRow, rowCount, width);
      if (list) lists.push(list);
    }
    const frozenRows = Math.max(0, Math.min(this.frozenSplitRows - firstRow, rowCount));
    const frozenColumns = Math.min(this.frozenSplitColumns, columnCount);
    const defaultRowHeight = Math.round(
      (this.defaultRowPoints ?? DEFAULT_ROW_POINTS) * PX_PER_POINT,
    );
    const sets =
      styles.length > 0 ||
      customWidths ||
      rowHeights.size > 0 ||
      merges.length > 0 ||
      frozenRows > 0 ||
      frozenColumns > 0 ||
      !this.gridlines ||
      lists.length > 0;
    if (!sets) return undefined;
    return {
      rows: rowCount,
      columns: width,
      font: { family: defaults.name, size: defaults.size },
      styles,
      cells,
      columnWidths,
      rowHeights,
      defaultRowHeight,
      merges,
      frozenRows,
      frozenColumns,
      gridlines: this.gridlines,
      lists,
    };
  }
}

interface Area {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

function area(reference: string | undefined): Area | null {
  const match = AREA_REF.exec(reference?.trim() ?? '');
  if (!match) return null;
  const left = columnNumber(match[1]!);
  const top = Number(match[2]) - 1;
  const right = match[3] ? columnNumber(match[3]) : left;
  const bottom = match[4] ? Number(match[4]) - 1 : top;
  if (top < 0 || bottom < top || right < left) return null;
  return { top, left, bottom, right };
}

function gridRange(
  range: Area,
  firstRow: number,
  rowCount: number,
  width: number,
): LookRange | null {
  const row = Math.max(range.top - firstRow, 0);
  const bottom = Math.min(range.bottom - firstRow, rowCount - 1);
  const right = Math.min(range.right, width - 1);
  if (bottom < row || range.left > right) return null;
  return { row, column: range.left, rows: bottom - row + 1, columns: right - range.left + 1 };
}

function isWideFont(name: string | null): boolean {
  return name !== null && /^(arial|helvetica|liberation sans|verdana|segoe ui)/i.test(name);
}
