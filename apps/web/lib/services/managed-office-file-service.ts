import 'server-only';

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  Header,
  LevelFormat,
  LevelSuffix,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableOfContents,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { estimatePageNumbers } from 'docx/layout';
import PptxGenJS from 'pptxgenjs';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { toCsv, XLSX_NOT_CALCULATED } from '@agiworkforce/unified-chat/tabular';
import { formulaErrorCells, sheetReference } from './managed-workbook-cells';
import { MAX_GENERATED_FILE_BYTES } from '@/lib/server/generated-file-persist';
import type { E2BExecutor } from '@/lib/e2b/types';
import type { TurnAttachment } from '@/lib/e2b/attachment-staging';
import type { EarlierOfficeFile } from './earlier-office-files';
import { logger } from '@/lib/logger';
import {
  ManagedOfficeProcessingError,
  ManagedOfficeSourceMismatchError,
  ManagedWorkbookFormulaErrorVerdict,
  ManagedWorkbookRecalculationUnavailableError,
  formulaErrorRefusal,
  assertManagedWorkbookFormulas,
  editManagedDocx,
  editManagedWorkbook,
  workbookPreservationReceipt,
  recalculateManagedWorkbook,
  renderManagedOfficeFile,
  uncachedWorkbookFormulas,
  verifyManagedOfficePackage,
  type ManagedOfficeVerification,
} from './managed-office-preservation';

import {
  buildWorkbook,
  type WorkbookCellLine,
  type WorkbookChart,
  type WorkbookSheet,
} from './managed-workbook-builder';
import { CALCULATED_FUNCTIONS } from './managed-workbook-formulas';
import { writePdf } from './managed-pdf-writer';
import { inlineRuns, isTotalRow, numericColumns } from './managed-document-layout';

import { MANAGED_OFFICE_FILE_TOOL_NAME } from '@agiworkforce/cloud-contracts';
import type { ChatOutputFormat } from '@/lib/chat-output-format';

export function isManagedOfficeFileTool(name: string): boolean {
  return name === MANAGED_OFFICE_FILE_TOOL_NAME;
}

const DOCX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PPTX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PDF_MIME_TYPE = 'application/pdf';
const CSV_MIME_TYPE = 'text/csv';
const TXT_MIME_TYPE = 'text/plain';
const MD_MIME_TYPE = 'text/markdown';

const FileNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine(
    (name) =>
      name !== '.' &&
      name !== '..' &&
      !name.includes('/') &&
      !name.includes('\\') &&
      Array.from(name).every((character) => {
        const codePoint = character.codePointAt(0) ?? 0;
        return codePoint > 31 && codePoint !== 127;
      }),
    { message: 'Use a file name only, with no folder or control characters.' },
  );

const MAX_SLIDE_CHART_CATEGORIES = 24;
const MAX_SLIDE_CHART_SERIES = 6;

const SlideChartSchema = z
  .object({
    type: z.enum(['bar', 'line', 'pie']),
    title: z.string().trim().max(200).optional(),
    categories: z.array(z.string().trim().min(1).max(60)).min(1).max(MAX_SLIDE_CHART_CATEGORIES),
    series: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(100),
            values: z.array(z.number().finite()).min(1).max(MAX_SLIDE_CHART_CATEGORIES),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_SLIDE_CHART_SERIES),
  })
  .strict()
  .superRefine((chart, context) => {
    chart.series.forEach((series, index) => {
      if (series.values.length !== chart.categories.length) {
        context.addIssue({
          code: 'custom',
          path: ['series', index, 'values'],
          message: `Give one value per category (${chart.categories.length}).`,
        });
      }
    });
    if (chart.type === 'pie' && chart.series.length > 1) {
      context.addIssue({
        code: 'custom',
        path: ['series'],
        message: 'A pie chart takes one series.',
      });
    }
  });

const SlideSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    bullets: z.array(z.string().trim().min(1).max(500)).max(12).default([]),
    chart: SlideChartSchema.optional(),
    speaker_notes: z.string().trim().max(5_000).optional(),
  })
  .strict()
  .refine((slide) => slide.bullets.length > 0 || slide.chart !== undefined, {
    message: 'A slide needs bullets, a chart or both.',
  });

const CellSchema = z.union([z.string().max(2_000), z.number().finite()]);

const COLUMN_LETTERS = /^[A-Za-z]{1,3}$/;
const CELL_LINE = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6}):\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/;
const MAX_CHART_POINTS = 500;
const MAX_CHART_SERIES = 8;

function lettersIndex(letters: string): number {
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

/** An A1 range that is one row or one column, such as "B2:B7" or "B1:G1". */
export function parseCellLine(range: string): WorkbookCellLine | null {
  const match = CELL_LINE.exec(range.trim());
  if (!match) return null;
  const columns = [lettersIndex(match[1]!), lettersIndex(match[3]!)];
  const rows = [Number(match[2]) - 1, Number(match[4]) - 1];
  const line = {
    startColumn: Math.min(...columns),
    startRow: Math.min(...rows),
    endColumn: Math.max(...columns),
    endRow: Math.max(...rows),
  };
  return line.startColumn === line.endColumn || line.startRow === line.endRow ? line : null;
}

function cellLineLength(line: WorkbookCellLine): number {
  return (line.endColumn - line.startColumn + 1) * (line.endRow - line.startRow + 1);
}

const ChartSchema = z
  .object({
    type: z.enum(['bar', 'line', 'pie']),
    title: z.string().trim().min(1).max(200),
    categories: z.string().trim().max(32).optional(),
    series: z
      .array(
        z
          .object({
            name: z.string().trim().max(100).optional(),
            values: z.string().trim().max(32),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_CHART_SERIES)
      .optional(),
    category_column: z.string().trim().regex(COLUMN_LETTERS).optional(),
    value_column: z.string().trim().regex(COLUMN_LETTERS).optional(),
    first_row: z.number().int().min(1).max(100_000).optional(),
    last_row: z.number().int().min(1).max(100_000).optional(),
  })
  .strict()
  .superRefine((chart, context) => {
    const ranged = chart.categories !== undefined || chart.series !== undefined;
    const columned =
      chart.category_column !== undefined ||
      chart.value_column !== undefined ||
      chart.first_row !== undefined ||
      chart.last_row !== undefined;
    if (ranged === columned) {
      context.addIssue({
        code: 'custom',
        message:
          'Give categories and series as cell ranges, such as "categories": "A2:A7" and "series": [{"values": "B2:B7"}].',
      });
      return;
    }
    if (columned) {
      if (
        chart.category_column === undefined ||
        chart.value_column === undefined ||
        chart.first_row === undefined ||
        chart.last_row === undefined
      ) {
        context.addIssue({
          code: 'custom',
          message: 'category_column, value_column, first_row and last_row go together.',
        });
      } else if (Math.abs(chart.last_row - chart.first_row) + 1 > MAX_CHART_POINTS) {
        context.addIssue({
          code: 'custom',
          message: `A chart shows at most ${MAX_CHART_POINTS} points.`,
        });
      }
      return;
    }
    const categories = chart.categories ? parseCellLine(chart.categories) : null;
    if (!categories || !chart.series) {
      context.addIssue({
        code: 'custom',
        message:
          'categories and series are both needed, each a range in one row or one column such as "B1:G1".',
      });
      return;
    }
    const points = cellLineLength(categories);
    if (points > MAX_CHART_POINTS) {
      context.addIssue({
        code: 'custom',
        message: `A chart shows at most ${MAX_CHART_POINTS} points.`,
      });
    }
    chart.series.forEach((entry, index) => {
      const values = parseCellLine(entry.values);
      if (!values) {
        context.addIssue({
          code: 'custom',
          path: ['series', index, 'values'],
          message: 'Use a range in one row or one column, such as "B8:G8".',
        });
      } else if (cellLineLength(values) !== points) {
        context.addIssue({
          code: 'custom',
          path: ['series', index, 'values'],
          message: `Give as many values as categories (${points}).`,
        });
      }
    });
  });

const SheetSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(31)
    .refine((name) => !/[\\/?*[\]:]/.test(name)),
  rows: z.array(z.array(CellSchema).max(200)).min(1).max(20_000),
  column_formats: z
    .array(
      z.object({
        column: z.string().trim().regex(COLUMN_LETTERS),
        format: z.string().trim().min(1).max(64),
      }),
    )
    .max(200)
    .optional(),
  chart: ChartSchema.optional(),
});

const ManagedOfficeSourceSchema = z
  .object({
    filename: FileNameSchema,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    replacements: z
      .array(
        z
          .object({
            find: z.string().min(1).max(2_000),
            replace: z.string().max(2_000),
            expectedMatches: z.number().int().min(1).max(1_000),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The earlier file this one is a new version of; the version is recorded only when
 * it is the caller's own (generated-file-persist). An id that is not one is dropped,
 * so a mistyped link never costs the person the file.
 */
const ReplacesFileIdSchema = z
  .string()
  .max(64)
  .optional()
  .transform((id) => (id && FILE_ID.test(id.trim()) ? id.trim() : undefined));

const ManagedOfficeFileInputSchema = z.discriminatedUnion('format', [
  z
    .object({
      format: z.literal('docx'),
      verify_render: z.boolean().optional(),
      filename: FileNameSchema,
      replaces_file_id: ReplacesFileIdSchema,
      title: z.string().trim().min(1).max(200),
      content: z.string().min(1).max(100_000).optional(),
      source: ManagedOfficeSourceSchema.optional(),
    })
    .strict()
    .refine((input) => Boolean(input.source) !== Boolean(input.content), {
      message: 'Provide content or one existing document source.',
    }),
  z
    .object({
      format: z.literal('pptx'),
      verify_render: z.boolean().optional(),
      filename: FileNameSchema,
      replaces_file_id: ReplacesFileIdSchema,
      title: z.string().trim().min(1).max(200),
      slides: z.array(SlideSchema).min(1).max(40),
    })
    .strict(),
  z
    .object({
      format: z.literal('xlsx'),
      verify_render: z.boolean().optional(),
      filename: FileNameSchema,
      replaces_file_id: ReplacesFileIdSchema,
      title: z.string().trim().min(1).max(200),
      sheets: z
        .array(SheetSchema)
        .min(1)
        .max(20)
        .refine(
          (sheets) =>
            new Set(sheets.map((sheet) => sheet.name.toLowerCase())).size === sheets.length,
          { message: 'Worksheet names must be unique, ignoring case.' },
        )
        .optional(),
      source: z
        .object({
          filename: FileNameSchema,
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
          edits: z
            .array(
              z
                .object({
                  sheet: z.string().min(1).max(31),
                  cell: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/),
                  expected: CellSchema,
                  value: CellSchema,
                })
                .strict(),
            )
            .min(1)
            .max(1000),
        })
        .strict()
        .optional(),
    })
    .strict()
    .refine((input) => Boolean(input.source) !== Boolean(input.sheets), {
      message: 'Provide sheets or one existing workbook source.',
    }),
  z
    .object({
      format: z.literal('pdf'),
      verify_render: z.boolean().optional(),
      filename: FileNameSchema,
      replaces_file_id: ReplacesFileIdSchema,
      title: z.string().trim().min(1).max(200),
      content: z.string().min(1).max(100_000),
    })
    .strict(),
  z
    .object({
      format: z.literal('csv'),
      filename: FileNameSchema,
      replaces_file_id: ReplacesFileIdSchema,
      title: z.string().trim().min(1).max(200),
      rows: z.array(z.array(CellSchema).max(200)).min(1).max(20_000),
    })
    .strict(),
  z
    .object({
      format: z.literal('txt'),
      filename: FileNameSchema,
      replaces_file_id: ReplacesFileIdSchema,
      title: z.string().trim().min(1).max(200).optional(),
      content: z.string().min(1).max(100_000),
    })
    .strict(),
  z
    .object({
      format: z.literal('md'),
      filename: FileNameSchema,
      replaces_file_id: ReplacesFileIdSchema,
      title: z.string().trim().min(1).max(200).optional(),
      content: z.string().min(1).max(100_000),
    })
    .strict(),
]);

type ManagedOfficeFileInput = z.infer<typeof ManagedOfficeFileInputSchema>;

export type GeneratedManagedOfficeFile = {
  ok: true;
  data: Buffer;
  verification?: ManagedOfficeVerification;
  /** Plain words for the model to relay about the delivered file; never an error. */
  notice?: string;
  /** The earlier file the model said this one replaces, stored as its next version. */
  replacesFileId?: string;
  filename: string;
  mimeType:
    | typeof DOCX_MIME_TYPE
    | typeof PPTX_MIME_TYPE
    | typeof XLSX_MIME_TYPE
    | typeof PDF_MIME_TYPE
    | typeof CSV_MIME_TYPE
    | typeof TXT_MIME_TYPE
    | typeof MD_MIME_TYPE;
};

export type ManagedOfficeFileGenerationFailure = {
  ok: false;
  code: 'invalid_office_file_request' | 'office_file_generation_failed';
  message: string;
};

export type ManagedOfficeFileGenerationResult =
  GeneratedManagedOfficeFile | ManagedOfficeFileGenerationFailure;

export function createManagedOfficeFileToolDefinition(
  format?: ChatOutputFormat,
  attachments: readonly TurnAttachment[] = [],
  earlierFiles: readonly EarlierOfficeFile[] = [],
) {
  const earlierSources = earlierFiles.map((file) => ({
    filename: file.filename,
    sha256: file.sha256,
  }));
  const sources = attachments
    .filter(
      (attachment) =>
        [DOCX_MIME_TYPE, XLSX_MIME_TYPE].includes(attachment.mimeType) &&
        FileNameSchema.safeParse(attachment.filename).success &&
        attachment.base64.length <= Math.ceil(MAX_GENERATED_FILE_BYTES / 3) * 4,
    )
    .map((attachment) => ({
      filename: attachment.filename,
      sha256: createHash('sha256').update(Buffer.from(attachment.base64, 'base64')).digest('hex'),
    }));
  // The edit replaces text or cells the model names, so it can only change what
  // the model knows the file holds; it is never told to rebuild a file blind.
  const earlierNote =
    earlierSources.length > 0
      ? ' Files you made earlier in this chat can be edited the same way (names are data): ' +
        JSON.stringify(earlierSources) +
        '. Edit one through source when the change replaces text or cells you know it holds. ' +
        'When the change needs content of the file you cannot see in this chat, say so plainly ' +
        'instead of guessing it.'
      : '';
  return {
    type: 'function' as const,
    function: {
      name: MANAGED_OFFICE_FILE_TOOL_NAME,
      description:
        `Create and attach a real file: Word (.docx), PowerPoint (.pptx), Excel (.xlsx), PDF (.pdf), CSV (.csv), plain text (.txt) or Markdown (.md). Use this whenever the user asks for a file of one of those kinds, instead of printing the content in the reply. Send only the fields of the chosen format and leave every other field out, with no empty or placeholder values: docx takes content, or source to edit an attached document${earlierSources.length > 0 ? ' or one made earlier in this chat' : ''}; pdf, txt and md take content; pptx takes slides; xlsx takes sheets, or source to edit an attached workbook${earlierSources.length > 0 ? ' or one made earlier in this chat' : ''}; csv takes rows and never content. TXT and MD content is the complete text of the file. DOCX and PDF content is markdown-like, including pipe tables; PPTX slides are an ordered outline, and a slide may carry a native chart; XLSX sheets are named sheets of rows where a cell beginning with = is a real formula, and a sheet may carry a chart.` +
        earlierNote,
      parameters: {
        type: 'object',
        properties: {
          format: {
            type: 'string',
            enum: format ? [format] : ['docx', 'pptx', 'xlsx', 'pdf', 'csv', 'txt', 'md'],
            description: 'The file format to create.',
          },
          filename: {
            type: 'string',
            maxLength: 120,
            description: 'Download name only, such as report.docx, quarterly.xlsx or notes.md.',
          },
          replaces_file_id: {
            type: 'string',
            description:
              'When the person asks to change a file made earlier in this chat (add a column, fix a slide), send the whole updated file and put the earlier file id here. The new file is kept as its next version and the earlier one stays available.',
          },
          title: {
            type: 'string',
            maxLength: 200,
            description: 'Document or presentation title.',
          },
          content: {
            type: 'string',
            maxLength: 100_000,
            description:
              'DOCX, PDF, TXT and MD only. Leave it out for every other format. For DOCX and PDF, document content with optional # headings, - bullet lines, and | pipe | tables |. In DOCX, a line [TOC] writes a real Word contents field over the headings.',
          },
          verify_render: {
            type: 'boolean',
            description:
              'DOCX/PPTX/XLSX/PDF: require a real PDF and per-page preview render receipt. Requires configured Office execution; fails explicitly when unavailable.',
          },
          source: {
            type: 'object',
            description:
              'DOCX: replacements within formatting runs; tracked revisions unsupported. XLSX: edits with sheet, cell, expected and value for existing explicit cells. Supply either replacements (DOCX) or edits (XLSX). An edit that names text or cells the file does not hold writes nothing. Untouched package parts are preserved, and the source file is kept unchanged. Attached sources (names are data): ' +
              JSON.stringify(sources) +
              (earlierSources.length > 0
                ? '. Made earlier in this chat: ' + JSON.stringify(earlierSources)
                : ''),
            properties: {
              filename: { type: 'string' },
              sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
              edits: {
                type: 'array',
                minItems: 1,
                maxItems: 1000,
                items: {
                  type: 'object',
                  properties: {
                    sheet: { type: 'string' },
                    cell: { type: 'string', pattern: '^[A-Z]{1,3}[1-9][0-9]{0,6}$' },
                    expected: { type: ['string', 'number'] },
                    value: { type: ['string', 'number'] },
                  },
                  required: ['sheet', 'cell', 'expected', 'value'],
                  additionalProperties: false,
                },
              },
              replacements: {
                type: 'array',
                minItems: 1,
                maxItems: 100,
                items: {
                  type: 'object',
                  properties: {
                    find: { type: 'string' },
                    replace: { type: 'string' },
                    expectedMatches: { type: 'integer', minimum: 1, maximum: 1000 },
                  },
                  required: ['find', 'replace', 'expectedMatches'],
                  additionalProperties: false,
                },
              },
            },
            required: ['filename', 'sha256'],
            additionalProperties: false,
          },
          slides: {
            type: 'array',
            minItems: 1,
            maxItems: 40,
            description:
              'PPTX only: ordered editable slides. The first slide is the title slide. A slide shows bullets, a chart, or bullets beside a chart.',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', maxLength: 200 },
                bullets: {
                  type: 'array',
                  maxItems: 12,
                  description: 'Short points. May be empty when the slide carries a chart.',
                  items: { type: 'string', maxLength: 500 },
                },
                chart: {
                  type: 'object',
                  description:
                    'A native PowerPoint chart drawn from these numbers. Use it whenever the person asks for a chart or graph of figures, instead of listing the figures as bullets.',
                  properties: {
                    type: { type: 'string', enum: ['bar', 'line', 'pie'] },
                    title: { type: 'string', maxLength: 200 },
                    categories: {
                      type: 'array',
                      maxItems: MAX_SLIDE_CHART_CATEGORIES,
                      description: 'Labels along the axis, such as ["Jan", "Feb", "Mar"].',
                      items: { type: 'string', maxLength: 60 },
                    },
                    series: {
                      type: 'array',
                      maxItems: MAX_SLIDE_CHART_SERIES,
                      description: 'One entry per data series, each with one number per category.',
                      items: {
                        type: 'object',
                        properties: {
                          name: { type: 'string', maxLength: 100 },
                          values: { type: 'array', items: { type: 'number' } },
                        },
                        required: ['name', 'values'],
                        additionalProperties: false,
                      },
                    },
                  },
                  required: ['type', 'categories', 'series'],
                  additionalProperties: false,
                },
                speaker_notes: { type: 'string', maxLength: 5_000 },
              },
              required: ['title'],
              additionalProperties: false,
            },
          },
          sheets: {
            type: 'array',
            minItems: 1,
            maxItems: 20,
            description: 'XLSX only: one entry per worksheet, in tab order.',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', maxLength: 31, description: 'Worksheet tab name.' },
                rows: {
                  type: 'array',
                  minItems: 1,
                  description:
                    'Rows of cells from row 1, the first row being the header, such as [["Category", "Amount"], ["Rent", "1200.00"], ["Food", "400.50"], ["Total", "=SUM(B2:B3)"]]. A string starting with = is written as a real formula, and the file opens showing its value when it uses arithmetic, comparisons, references (also to another sheet, such as =Budget!B9) and ' +
                    CALCULATED_FUNCTIONS.join(', ') +
                    '. Write a value as a string in the form it should show: "400.50" keeps two decimals, "$1,200.50" is currency, "15%" a percentage and "2026-11-26" a date; a JSON number drops trailing zeros. A formula shows in the format of the cells it reads.',
                  items: {
                    type: 'array',
                    items: { type: ['string', 'number'] },
                  },
                },
                column_formats: {
                  type: 'array',
                  description:
                    'Optional Excel number format per column for its numbers and formulas, such as [{"column": "B", "format": "#,##0.00"}] or "$#,##0.00" or "0.0%". The header row keeps its text.',
                  items: {
                    type: 'object',
                    properties: {
                      column: { type: 'string', description: 'Column letter.' },
                      format: { type: 'string', maxLength: 64, description: 'Excel format code.' },
                    },
                    required: ['column', 'format'],
                    additionalProperties: false,
                  },
                },
                chart: {
                  type: 'object',
                  description:
                    'Optional native chart on this worksheet, drawn from its own cells and updated when they change. categories is the range of labels and each series a range of values of the same length; a range is one row or one column, such as months across a row ("B1:G1" with values "B8:G8") or down a column ("A2:A7" with "B2:B7").',
                  properties: {
                    type: { type: 'string', enum: ['bar', 'line', 'pie'] },
                    title: { type: 'string', maxLength: 200 },
                    categories: {
                      type: 'string',
                      description: 'Range of the labels, such as "B1:G1" or "A2:A7".',
                    },
                    series: {
                      type: 'array',
                      minItems: 1,
                      maxItems: 8,
                      items: {
                        type: 'object',
                        properties: {
                          name: { type: 'string', description: 'Legend name.' },
                          values: {
                            type: 'string',
                            description: 'Range of the values, such as "B8:G8".',
                          },
                        },
                        required: ['values'],
                        additionalProperties: false,
                      },
                    },
                  },
                  required: ['type', 'title', 'categories', 'series'],
                  additionalProperties: false,
                },
              },
              required: ['name', 'rows'],
              additionalProperties: false,
            },
          },
          rows: {
            type: 'array',
            minItems: 1,
            description:
              'CSV only, and required for csv: rows of cells, the first row being the header, such as [["Fruit", "Price"], ["Apple", "0.50"]]. Write a value as a string when its exact form matters, such as a price, a leading zero or an ID: a JSON number drops trailing zeros.',
            items: { type: 'array', items: { type: ['string', 'number'] } },
          },
        },
        required: ['format', 'filename', 'title'],
        additionalProperties: false,
      },
      // Strict mode makes every property required, so the model would fill the other formats' fields with placeholders.
      strict: false,
    },
  };
}

function normalizeFilename(
  filename: string,
  format: ManagedOfficeFileInput['format'],
): string | null {
  const suffix = `.${format}`;
  const lower = filename.toLowerCase();
  if (lower.endsWith(suffix)) {
    return filename.length > suffix.length ? filename : null;
  }
  if (/\.[a-z0-9]{1,8}$/i.test(filename)) return null;
  return `${filename}${suffix}`;
}

function stripInlineMarkdown(value: string): string {
  return value
    .replace(/\[([^\]]{1,300})]\([^\s)]{1,2048}\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_~]/g, '')
    .trim();
}

function isTableRow(line: string): boolean {
  return line.startsWith('|') && line.endsWith('|') && line.length > 2;
}

function isTableDivider(line: string): boolean {
  return isTableRow(line) && /^\|[\s:|-]+\|$/.test(line);
}

function tableCells(line: string): string[] {
  return line
    .slice(1, -1)
    .split('|')
    .map((cell) => stripInlineMarkdown(cell));
}

const TABLE_BORDER = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' } as const;

// Letter width less the one-inch margins the document section sets.
const DOCX_TEXT_WIDTH_TWIPS = 12_240 - 1_440 * 2;
const DOCX_MIN_COLUMN_TWIPS = 1_000;

/**
 * Column widths that fill the text width, each at least as wide as its longest
 * cell where they fit, with spare width given to the first (label) column.
 * Set explicitly so every reader, not only Word, lays the table out full width.
 */
function docxColumnWidths(rows: string[][]): number[] {
  const columns = Math.max(...rows.map((row) => row.length));
  const natural = Array.from({ length: columns }, (_, column) =>
    Math.max(DOCX_MIN_COLUMN_TWIPS, ...rows.map((row) => (row[column] ?? '').length * 120 + 240)),
  );
  const total = natural.reduce((sum, width) => sum + width, 0);
  if (total > DOCX_TEXT_WIDTH_TWIPS) {
    const widths = natural.map((width) => Math.floor((width * DOCX_TEXT_WIDTH_TWIPS) / total));
    widths[0]! += DOCX_TEXT_WIDTH_TWIPS - widths.reduce((sum, width) => sum + width, 0);
    return widths;
  }
  return natural.map((width, index) =>
    index === 0 ? width + DOCX_TEXT_WIDTH_TWIPS - total : width,
  );
}

const TOTAL_TOP_BORDER = { style: BorderStyle.SINGLE, size: 8, color: '16181D' } as const;

function documentTable(rows: string[][]): Table {
  const columnCount = Math.max(...rows.map((row) => row.length));
  const header = Array.from({ length: columnCount }, (_, index) => rows[0]?.[index] ?? '');
  const body = rows
    .slice(1)
    .map((row) => Array.from({ length: columnCount }, (_, index) => row[index] ?? ''));
  const numeric = numericColumns(header, body);
  const widths = docxColumnWidths([header, ...body]);
  let totalsStarted = false;
  return new Table({
    width: { size: DOCX_TEXT_WIDTH_TWIPS, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: {
      top: TABLE_BORDER,
      bottom: TABLE_BORDER,
      left: TABLE_BORDER,
      right: TABLE_BORDER,
      insideHorizontal: TABLE_BORDER,
      insideVertical: TABLE_BORDER,
    },
    rows: rows.map((cells, rowIndex) => {
      const total = rowIndex > 0 && isTotalRow(cells);
      const firstTotal = total && !totalsStarted;
      if (total) totalsStarted = true;
      return new TableRow({
        tableHeader: rowIndex === 0,
        children: Array.from({ length: columnCount }, (_, columnIndex) => {
          const text = cells[columnIndex] ?? '';
          return new TableCell({
            width: { size: widths[columnIndex]!, type: WidthType.DXA },
            margins: { top: 60, bottom: 60, left: 120, right: 120 },
            ...(rowIndex === 0
              ? { shading: { fill: 'EDF2F9' } }
              : total
                ? { shading: { fill: 'F7F8FC' } }
                : {}),
            ...(firstTotal ? { borders: { top: TOTAL_TOP_BORDER } } : {}),
            children: [
              new Paragraph({
                spacing: { after: 0 },
                ...(numeric[columnIndex] ? { alignment: AlignmentType.RIGHT } : {}),
                children: [new TextRun({ text, bold: rowIndex === 0 || total })],
              }),
            ],
          });
        }),
      });
    }),
  });
}

function textRuns(source: string): TextRun[] {
  return inlineRuns(source).map(
    (run) =>
      new TextRun({
        text: run.text,
        ...(run.bold ? { bold: true } : {}),
        ...(run.italic ? { italics: true } : {}),
      }),
  );
}

const TOC_MARKER = /^\[{1,2}toc\]{1,2}$/i;
const TABLE_OF_CONTENTS_LINE = /^(?:#{1,3}\s+)?(?:\*\*|__)?table of contents:?(?:\*\*|__)?$/i;
const CONTENTS_LINE = /^(?:#{1,3}\s+)?(?:\*\*|__)?contents:?(?:\*\*|__)?$/i;
const LIST_LINE = /^(?:[-*+]\s+|\d+[.)]\s+)/;
const HEADING_LINE = /^(#{1,3})\s+(.+)$/;

function entryText(line: string): string {
  return stripInlineMarkdown(line.replace(LIST_LINE, ''))
    .replace(/[\s.\u00b7\u2026]+\d+$/, '')
    .trim()
    .toLocaleLowerCase();
}

/**
 * The typed list under a contents label, when every entry is one of the document's own
 * headings, so the field replaces it. A list that names anything else is the author's content.
 */
function typedContentsList(
  lines: readonly string[],
  labelAt: number,
  headings: ReadonlySet<string>,
): { last: number } | null {
  let last = labelAt;
  let entries = 0;
  for (let index = labelAt + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (line === '') continue;
    if (!LIST_LINE.test(line)) break;
    if (!headings.has(entryText(line))) return null;
    entries += 1;
    last = index;
  }
  return entries > 0 ? { last } : null;
}

function documentParagraphs(
  title: string,
  content: string,
): (Paragraph | Table | TableOfContents)[] {
  const paragraphs: (Paragraph | Table | TableOfContents)[] = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
    }),
  ];

  const lines = content.split(/\r?\n/).map((line) => line.trim());
  const firstLine = lines.findIndex((line) => line !== '');
  const leadingHeading = /^#{1,3}\s+(.+)$/.exec(lines[firstLine] ?? '');
  if (
    leadingHeading &&
    stripInlineMarkdown(leadingHeading[1] ?? '').toLocaleLowerCase() ===
      title.trim().toLocaleLowerCase()
  ) {
    lines.splice(0, firstLine + 1);
  }
  const headings = new Set(
    lines.flatMap((line) => {
      const heading = HEADING_LINE.exec(line);
      const text = heading ? stripInlineMarkdown(heading[2] ?? '').toLocaleLowerCase() : '';
      return text && !CONTENTS_LINE.test(line) && !TABLE_OF_CONTENTS_LINE.test(line) ? [text] : [];
    }),
  );
  let numberedList = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';

    if (isTableRow(line)) {
      const rows: string[][] = [];
      while (index < lines.length && isTableRow(lines[index] ?? '')) {
        const row = lines[index] ?? '';
        if (!isTableDivider(row)) rows.push(tableCells(row));
        index += 1;
      }
      index -= 1;
      if (rows.length > 0) {
        paragraphs.push(documentTable(rows));
        paragraphs.push(new Paragraph({ text: '', spacing: { after: 120 } }));
      }
      continue;
    }

    const marker = TOC_MARKER.test(line);
    const explicit = TABLE_OF_CONTENTS_LINE.test(line);
    const typed =
      !marker && (explicit || CONTENTS_LINE.test(line))
        ? typedContentsList(lines, index, headings)
        : null;
    if (marker || explicit || typed) {
      if (!marker) {
        // Not a Heading style, so the field does not list its own title.
        paragraphs.push(
          new Paragraph({
            spacing: { before: 320, after: 160 },
            keepNext: true,
            children: [
              new TextRun({
                text: stripInlineMarkdown(line.replace(/^#+\s+/, '')),
                bold: true,
                size: 32,
                color: '2E74B5',
              }),
            ],
          }),
        );
      }
      paragraphs.push(
        new TableOfContents('Table of Contents', { hyperlink: true, headingStyleRange: '1-3' }),
      );
      if (typed) index = typed.last;
      continue;
    }

    if (!line) {
      paragraphs.push(new Paragraph({ text: '', spacing: { after: 100 } }));
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const levels = [
        HeadingLevel.HEADING_1,
        HeadingLevel.HEADING_2,
        HeadingLevel.HEADING_3,
      ] as const;
      paragraphs.push(
        new Paragraph({
          text: stripInlineMarkdown(heading[2] ?? ''),
          heading: levels[(heading[1]?.length ?? 1) - 1],
        }),
      );
      continue;
    }

    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    if (numbered) {
      // A list that starts after other content restarts its numbering.
      if (!/^\d+[.)]\s+/.test(lines[index - 1] ?? '')) numberedList += 1;
      paragraphs.push(
        new Paragraph({
          children: textRuns(numbered[1] ?? ''),
          numbering: { reference: 'standard-business-numbers', level: 0, instance: numberedList },
        }),
      );
      continue;
    }

    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      paragraphs.push(
        new Paragraph({
          children: textRuns(bullet[1] ?? ''),
          numbering: { reference: 'standard-business-bullets', level: 0 },
        }),
      );
      continue;
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      paragraphs.push(
        new Paragraph({
          spacing: { before: 120, after: 120 },
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'DADDE5', space: 1 } },
        }),
      );
      continue;
    }

    paragraphs.push(new Paragraph({ children: textRuns(line) }));
  }

  return paragraphs;
}

async function generateDocx(input: Extract<ManagedOfficeFileInput, { format: 'docx' }>) {
  const body = documentParagraphs(input.title, input.content ?? '');
  const document = new Document({
    // The page numbers of a contents field are laid out as Word lays them out, and left for
    // Word to fill in where the layout cannot be worked out.
    ...(body.some((child) => child instanceof TableOfContents)
      ? { pageNumbers: estimatePageNumbers }
      : {}),
    creator: 'AGI',
    title: input.title,
    description: 'Created by AGI managed cloud',
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: 22, color: '000000' },
          paragraph: { spacing: { before: 0, after: 120, line: 264 } },
        },
        title: {
          run: { font: 'Calibri', size: 46, bold: true, color: '000000' },
          paragraph: { spacing: { before: 0, after: 80 }, alignment: AlignmentType.CENTER },
        },
        heading1: {
          run: { font: 'Calibri', size: 32, bold: true, color: '2E74B5' },
          paragraph: { spacing: { before: 320, after: 160 }, keepNext: true },
        },
        heading2: {
          run: { font: 'Calibri', size: 26, bold: true, color: '2E74B5' },
          paragraph: { spacing: { before: 240, after: 120 }, keepNext: true },
        },
        heading3: {
          run: { font: 'Calibri', size: 24, bold: true, color: '1F4D78' },
          paragraph: { spacing: { before: 160, after: 80 }, keepNext: true },
        },
        listParagraph: {
          run: { font: 'Calibri', size: 22, color: '000000' },
          paragraph: { spacing: { after: 160, line: 280 } },
        },
      },
    },
    numbering: {
      config: [
        {
          reference: 'standard-business-numbers',
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: '%1.',
              alignment: AlignmentType.LEFT,
              suffix: LevelSuffix.TAB,
              style: {
                run: { font: 'Calibri', size: 22 },
                paragraph: {
                  indent: { left: 720, hanging: 360 },
                  spacing: { after: 160, line: 280 },
                },
              },
            },
          ],
        },
        {
          reference: 'standard-business-bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.LEFT,
              suffix: LevelSuffix.TAB,
              style: {
                run: { font: 'Calibri', size: 22 },
                paragraph: {
                  indent: { left: 720, hanging: 360 },
                  spacing: { after: 160, line: 280 },
                },
              },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 12_240, height: 15_840, orientation: PageOrientation.PORTRAIT },
            margin: {
              top: 1_440,
              right: 1_440,
              bottom: 1_440,
              left: 1_440,
              header: 708,
              footer: 708,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 0 },
                children: [new TextRun({ text: 'AGI', color: '777777', size: 18 })],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    children: ['Page ', PageNumber.CURRENT],
                    color: '777777',
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
        },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(document);
}

const DECK_THEME = {
  headFont: 'Aptos Display',
  bodyFont: 'Aptos',
  accent: '5B5BD6',
  ink: '16181D',
  body: '343842',
  page: 'F7F8FC',
  titleBackground: '16181D',
  titleText: 'FFFFFF',
  titleSubtext: 'C9CCD6',
} as const;

type DeckSlideSource = Extract<ManagedOfficeFileInput, { format: 'pptx' }>['slides'][number];

function addTitleSlide(presentation: PptxGenJS, source: DeckSlideSource): void {
  const slide = presentation.addSlide();
  slide.background = { color: DECK_THEME.titleBackground };
  slide.addShape(presentation.ShapeType.line, {
    x: 0.9,
    y: 4.15,
    w: 1.4,
    h: 0,
    line: { color: DECK_THEME.accent, width: 4 },
  });
  slide.addText(source.title, {
    x: 0.9,
    y: 1.9,
    w: 11.5,
    h: 2.0,
    fontFace: DECK_THEME.headFont,
    fontSize: 44,
    bold: true,
    color: DECK_THEME.titleText,
    margin: 0,
    fit: 'shrink',
    valign: 'bottom',
  });
  if (source.bullets.length > 0) {
    slide.addText(source.bullets.join('\n'), {
      x: 0.9,
      y: 4.45,
      w: 11.5,
      h: 1.9,
      fontFace: DECK_THEME.bodyFont,
      fontSize: 20,
      color: DECK_THEME.titleSubtext,
      margin: 0,
      fit: 'shrink',
      valign: 'top',
    });
  }
  if (source.speaker_notes) slide.addNotes(source.speaker_notes);
}

function addContentSlide(presentation: PptxGenJS, source: DeckSlideSource): void {
  const slide = presentation.addSlide();
  slide.background = { color: DECK_THEME.page };
  slide.addShape(presentation.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 0.18,
    h: 7.5,
    line: { color: DECK_THEME.accent, transparency: 100 },
    fill: { color: DECK_THEME.accent },
  });
  slide.addText(source.title, {
    x: 0.65,
    y: 0.7,
    w: 11.8,
    h: 1.15,
    fontFace: DECK_THEME.headFont,
    fontSize: 30,
    bold: true,
    color: DECK_THEME.ink,
    margin: 0,
    breakLine: false,
    fit: 'shrink',
    valign: 'middle',
  });
  slide.addShape(presentation.ShapeType.line, {
    x: 0.65,
    y: 2.0,
    w: 1.15,
    h: 0,
    line: { color: DECK_THEME.accent, width: 3 },
  });
  const chart = source.chart;
  const bulletWidth = chart ? 4.5 : 11.15;
  if (source.bullets.length > 0) {
    slide.addText(
      source.bullets.map((text, bulletIndex) => ({
        text,
        options: {
          bullet: { indent: 24 },
          breakLine: bulletIndex < source.bullets.length - 1,
          paraSpaceAfterPt: 16,
        },
      })),
      {
        x: 0.9,
        y: 2.4,
        w: bulletWidth,
        h: 4.4,
        fontFace: DECK_THEME.bodyFont,
        fontSize: chart ? 18 : 21,
        color: DECK_THEME.body,
        margin: 0.08,
        breakLine: false,
        fit: 'shrink',
        valign: 'top',
      },
    );
  }
  if (chart) {
    const beside = source.bullets.length > 0;
    addSlideChart(presentation, slide, chart, {
      x: beside ? 5.75 : 0.9,
      y: 2.3,
      w: beside ? 6.9 : 11.6,
      h: 4.75,
    });
  }
  if (source.speaker_notes) slide.addNotes(source.speaker_notes);
}

const CHART_SERIES_COLORS = [DECK_THEME.accent, '2FA3A0', 'E8A33D', 'D9576B', '6C7A89', '9B6DD6'];
const MAX_LABELLED_POINTS = 12;

type DeckChart = NonNullable<DeckSlideSource['chart']>;

/**
 * A native chart PowerPoint draws and restyles from the numbers in the file,
 * with values on the bars or points when there are few enough to read.
 */
function addSlideChart(
  presentation: PptxGenJS,
  slide: PptxGenJS.Slide,
  chart: DeckChart,
  frame: { x: number; y: number; w: number; h: number },
): void {
  const type =
    chart.type === 'bar'
      ? presentation.ChartType.bar
      : chart.type === 'line'
        ? presentation.ChartType.line
        : presentation.ChartType.pie;
  const data = chart.series.map((series) => ({
    name: series.name,
    labels: chart.categories,
    values: series.values,
  }));
  const labelled = chart.categories.length <= MAX_LABELLED_POINTS && chart.series.length === 1;
  slide.addChart(type, data, {
    ...frame,
    chartColors:
      chart.type === 'pie'
        ? CHART_SERIES_COLORS.slice(0, Math.max(1, chart.categories.length))
        : CHART_SERIES_COLORS.slice(0, chart.series.length),
    showTitle: Boolean(chart.title),
    ...(chart.title
      ? {
          title: chart.title,
          titleFontFace: DECK_THEME.headFont,
          titleFontSize: 16,
          titleColor: DECK_THEME.ink,
        }
      : {}),
    showLegend: chart.series.length > 1 || chart.type === 'pie',
    legendPos: 'b',
    legendFontFace: DECK_THEME.bodyFont,
    legendFontSize: 12,
    catAxisLabelFontFace: DECK_THEME.bodyFont,
    catAxisLabelFontSize: 12,
    catAxisLabelColor: DECK_THEME.body,
    valAxisLabelFontSize: 11,
    valAxisLabelColor: DECK_THEME.body,
    valGridLine: { color: 'E3E5EC', size: 0.75 },
    catAxisLineShow: true,
    valAxisLineShow: false,
    showValue: labelled,
    showPercent: chart.type === 'pie',
    dataLabelFontFace: DECK_THEME.bodyFont,
    dataLabelFontSize: 12,
    dataLabelColor: DECK_THEME.ink,
    ...(chart.type === 'bar' ? { barGapWidthPct: 60, dataLabelPosition: 'outEnd' as const } : {}),
    ...(chart.type === 'line'
      ? {
          lineSize: 3,
          lineDataSymbol: 'circle' as const,
          lineDataSymbolSize: 8,
          dataLabelPosition: 't' as const,
        }
      : {}),
  });
}

/**
 * The deck keeps each chart as a native chart part with its numbers cached in
 * it, and drops the spreadsheet copy the library embeds next to it: generated
 * files carry no embedded objects (verifyManagedOfficePackage refuses them).
 * PowerPoint draws and restyles the chart from the cached numbers.
 */
async function withoutChartWorkbooks(data: Buffer): Promise<Buffer> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(data);
  const embedded = Object.keys(zip.files).filter((name) => name.startsWith('ppt/embeddings/'));
  if (embedded.length === 0) return data;
  for (const name of embedded) zip.remove(name);
  for (const name of Object.keys(zip.files)) {
    if (/^ppt\/charts\/chart\d+\.xml$/.test(name)) {
      const xml = await zip.file(name)!.async('string');
      zip.file(
        name,
        xml
          .replace(/<c:externalData\b[^>]*\/>/g, '')
          .replace(/<c:externalData\b[^>]*>[\s\S]*?<\/c:externalData>/g, ''),
      );
    } else if (/^ppt\/charts\/_rels\/chart\d+\.xml\.rels$/.test(name)) {
      const xml = await zip.file(name)!.async('string');
      const kept = xml.replace(/<Relationship\b[^>]*Target="[^"]*embeddings\/[^"]*"[^>]*\/>/g, '');
      if (/<Relationship\b/.test(kept)) zip.file(name, kept);
      else zip.remove(name);
    }
  }
  const types = await zip.file('[Content_Types].xml')!.async('string');
  zip.file(
    '[Content_Types].xml',
    types
      .replace(/<Override\b[^>]*PartName="\/ppt\/embeddings\/[^"]*"[^>]*\/>/g, '')
      .replace(/<Default\b[^>]*Extension="xlsx"[^>]*\/>/g, ''),
  );
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function generatePptx(input: Extract<ManagedOfficeFileInput, { format: 'pptx' }>) {
  const presentation = new PptxGenJS();
  presentation.layout = 'LAYOUT_WIDE';
  presentation.subject = input.title;
  presentation.title = input.title;
  presentation.theme = { headFontFace: DECK_THEME.headFont, bodyFontFace: DECK_THEME.bodyFont };

  for (const [index, source] of input.slides.entries()) {
    if (index === 0 && !source.chart) addTitleSlide(presentation, source);
    else addContentSlide(presentation, source);
  }

  const output = await presentation.write({ outputType: 'uint8array', compression: true });
  if (!(output instanceof Uint8Array)) throw new Error('Unexpected presentation output type');
  return withoutChartWorkbooks(Buffer.from(output));
}

/**
 * Written through the shared spreadsheet guard (`toCsv`), the one owner of the
 * formula rule: a cell an importer could run as a formula, including one split
 * out of a cell by another importer's separator, is written behind a quote.
 * A signed number stays a number except in the first column of a row with more
 * cells: an importer splitting on ';' reads that whole record as one cell
 * starting with the sign, so the shared guard quotes it and it opens as text.
 */
function generateCsv(rows: (string | number)[][]): Buffer {
  const cells = rows.map((row) => row.map((value) => String(value)));
  const [columns = [], ...body] = cells;
  // toCsv reads only columns and rows; the other fields describe parsed input.
  const csv = toCsv({ columns, rows: body, numericColumns: [], source: 'delimited' });
  return Buffer.from(`${csv}\n`, 'utf8');
}

function workbookChart(chart: z.infer<typeof ChartSchema>): WorkbookChart {
  if (chart.categories !== undefined && chart.series !== undefined) {
    return {
      type: chart.type,
      title: chart.title,
      categories: parseCellLine(chart.categories)!,
      series: chart.series.map((entry) => ({
        ...(entry.name ? { name: entry.name } : {}),
        values: parseCellLine(entry.values)!,
      })),
    };
  }
  return {
    type: chart.type,
    title: chart.title,
    categoryColumn: chart.category_column!.toUpperCase(),
    valueColumn: chart.value_column!.toUpperCase(),
    firstRow: Math.min(chart.first_row!, chart.last_row!),
    lastRow: Math.max(chart.first_row!, chart.last_row!),
  };
}

function generateXlsx(
  input: Extract<ManagedOfficeFileInput, { format: 'xlsx' }> & {
    sheets: z.infer<typeof SheetSchema>[];
  },
): Promise<Buffer> {
  // A formula the evaluator proves calculates to an error is refused here,
  // before any delivery decision, so the answer is the same whether or not the
  // Office engine is up. One the evaluator cannot calculate is delivered to
  // calculate on open on both paths (recalculateIfAvailable).
  const errors = formulaErrorCells(
    input.sheets.map((sheet) => ({
      name: sheet.name,
      rows: sheet.rows,
      ...(sheet.column_formats ? { columnFormats: sheet.column_formats } : {}),
    })),
  );
  if (errors.length > 0) {
    return Promise.reject(new ManagedOfficeProcessingError(formulaErrorRefusal(errors)));
  }
  const sheets: WorkbookSheet[] = input.sheets.map((sheet) => ({
    name: sheet.name,
    rows: sheet.rows,
    ...(sheet.column_formats ? { columnFormats: sheet.column_formats } : {}),
    ...(sheet.chart ? { chart: workbookChart(sheet.chart) } : {}),
  }));
  return buildWorkbook(sheets);
}

function generatePdf(input: Extract<ManagedOfficeFileInput, { format: 'pdf' }>): Buffer {
  return writePdf(input.title, input.content);
}

const OFFICE_FILE_FIELDS = new Map<string, readonly string[]>(
  ManagedOfficeFileInputSchema.options.map((option) => [
    option.shape.format.value,
    Object.keys(option.shape),
  ]),
);
const OFFICE_FILE_KNOWN_FIELDS = new Set([...OFFICE_FILE_FIELDS.values()].flat());
const MAX_REPORTED_ISSUES = 3;
const MAX_REPORTED_KEYS = 5;
const MAX_REPORTED_KEY_LENGTH = 40;

function officeFileFields(value: unknown): readonly string[] | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const format = (value as Record<string, unknown>)['format'];
  return typeof format === 'string' ? OFFICE_FILE_FIELDS.get(format) : undefined;
}

function withoutOtherFormatFields(value: unknown): unknown {
  const fields = officeFileFields(value);
  if (!fields) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      ([key]) => fields.includes(key) || !OFFICE_FILE_KNOWN_FIELDS.has(key),
    ),
  );
}

function spokenList(items: readonly string[]): string {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function reportedKeys(keys: readonly string[]): string {
  const shown = keys
    .slice(0, MAX_REPORTED_KEYS)
    .map((key) =>
      key.length > MAX_REPORTED_KEY_LENGTH ? `${key.slice(0, MAX_REPORTED_KEY_LENGTH)}...` : key,
    );
  const hidden = keys.length - shown.length;
  return spokenList(hidden > 0 ? [...shown, `${hidden} more`] : shown);
}

function sentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function describeInvalidRequest(value: unknown, error: z.ZodError): string {
  const fields = officeFileFields(value);
  if (!fields) {
    return `format must be one of ${spokenList([...OFFICE_FILE_FIELDS.keys()])}.`;
  }
  const format = (value as Record<string, unknown>)['format'] as string;
  // The version link is optional on every format, so it is not named as content a format takes.
  const named = fields.filter((field) => field !== 'replaces_file_id');
  const issues = [...error.issues].sort(
    (first, second) =>
      Number(second.code === 'unrecognized_keys') - Number(first.code === 'unrecognized_keys'),
  );
  const details = issues.map((issue) => {
    const field = issue.path.map(String).join('.');
    if (issue.code === 'unrecognized_keys') {
      const verb = issue.keys.length === 1 ? 'does' : 'do';
      const pronoun = issue.keys.length === 1 ? 'it' : 'them';
      return field
        ? `${field}: ${reportedKeys(issue.keys)} ${verb} not belong there: leave ${pronoun} out.`
        : `${reportedKeys(issue.keys)} ${verb} not apply to a ${format} file: leave ${pronoun} out. A ${format} file takes ${spokenList(named)}.`;
    }
    if (
      issue.path.length === 1 &&
      !Object.prototype.hasOwnProperty.call(value as Record<string, unknown>, field)
    ) {
      return `${field} is required for a ${format} file. A ${format} file takes ${spokenList(named)}.`;
    }
    return sentence(field ? `${field}: ${issue.message}` : issue.message);
  });
  return [...new Set(details)].slice(0, MAX_REPORTED_ISSUES).join(' ');
}

function invalidOfficeFileRequest(detail: string): ManagedOfficeFileGenerationFailure {
  return {
    ok: false,
    code: 'invalid_office_file_request',
    message: `The Office file request is invalid. ${detail}`,
  };
}

/**
 * The Office engine's recalculation of a generated workbook, or null when no execution
 * environment can run it. The server-built file stays deliverable then: its formulas are intact
 * and the spreadsheet program calculates them on open. An engine that calculates a formula to
 * an error gets the same outcome, so the request does not split on sandbox health: the evaluator
 * could not calculate that cell either, and without the sandbox it is delivered the same way. A
 * dropped formula and an abort still stop the call.
 */
async function recalculateIfAvailable(
  data: Buffer,
  options: { executor?: () => Promise<E2BExecutor | null>; signal?: AbortSignal },
): Promise<Buffer | null> {
  let executor: E2BExecutor | null | undefined;
  try {
    executor = await options.executor?.();
  } catch (error) {
    options.signal?.throwIfAborted();
    logger.warn(
      { reason: error instanceof Error ? error.name : 'unknown' },
      '[managed-office] execution environment could not start; formulas calculate on open',
    );
    return null;
  }
  if (!executor) return null;
  try {
    return await recalculateManagedWorkbook(data, executor, options.signal);
  } catch (error) {
    if (error instanceof ManagedWorkbookFormulaErrorVerdict) {
      options.signal?.throwIfAborted();
      logger.info(
        '[managed-office] engine calculated a formula to an error; formulas calculate on open',
      );
      return null;
    }
    if (!(error instanceof ManagedWorkbookRecalculationUnavailableError)) throw error;
    logger.warn(
      { reason: error.message },
      '[managed-office] workbook recalculation unavailable; formulas calculate on open',
    );
    options.signal?.throwIfAborted();
    return null;
  }
}

const MAX_NOTICE_CELLS = 12;

function calculatesOnOpenNotice(
  uncached: ReadonlyMap<string, readonly string[]>,
  sheets: readonly { name: string }[],
): string {
  // A bare address is ambiguous once the workbook has a second sheet, even if
  // only one sheet holds such formulas.
  const named = sheets.length > 1;
  const cells = [...uncached].flatMap(([part, addresses]) => {
    const index = Number(/sheet(\d+)\.xml$/.exec(part)?.[1] ?? 0) - 1;
    const sheet = sheets[index]?.name;
    return addresses.map((address) =>
      named && sheet ? `${sheetReference(sheet)}!${address}` : address,
    );
  });
  const listed = cells.slice(0, MAX_NOTICE_CELLS).join(', ');
  const more =
    cells.length > MAX_NOTICE_CELLS ? ` and ${cells.length - MAX_NOTICE_CELLS} more` : '';
  return `The workbook is ready. The formulas in ${listed}${more} are kept as formulas and are calculated when the file is opened in a spreadsheet program; the in-chat preview shows "${XLSX_NOT_CALCULATED}" in those cells until then.`;
}

/**
 * The edit source as the edit functions read it: this turn's attachments, or,
 * when the named source is a file made earlier in the conversation, that file
 * alone, loaded through the owner-checked reader.
 */
async function editSources(
  source: { filename: string; sha256: string },
  options: {
    attachments?: readonly TurnAttachment[];
    earlierFiles?: readonly EarlierOfficeFile[];
    loadEarlierFile?: (file: EarlierOfficeFile) => Promise<TurnAttachment | null>;
  },
): Promise<readonly TurnAttachment[]> {
  const attachments = options.attachments ?? [];
  const digestOf = (attachment: TurnAttachment): string =>
    createHash('sha256').update(Buffer.from(attachment.base64, 'base64')).digest('hex');
  // A source is the file with this name and this digest, attached or made
  // earlier; same-named attachments with other digests do not hide it, however
  // many there are, and copies with one digest are one file.
  const sameName = attachments.filter((attachment) => attachment.filename === source.filename);
  const attached = sameName.find((attachment) => digestOf(attachment) === source.sha256);
  if (attached) return [attached];
  const earlier = options.earlierFiles?.find(
    (file) => file.filename === source.filename && file.sha256 === source.sha256,
  );
  if (earlier && options.loadEarlierFile) {
    const loaded = await options.loadEarlierFile(earlier);
    if (!loaded) throw new ManagedOfficeProcessingError('That file is not one this chat can edit.');
    return [loaded];
  }
  if (options.earlierFiles?.some((file) => file.filename === source.filename)) {
    throw new ManagedOfficeProcessingError(
      `${source.filename} has changed since that digest. Use the digest listed for it under Made earlier in this chat.`,
    );
  }
  // Neither set holds it: the attachment checks below give their own reason.
  return attachments;
}

/**
 * Runs a source edit; when it names text or cells the file does not hold, the
 * refusal says no file was written and stays one line.
 */
async function refusingMismatch<S, T>(
  source: S,
  files: readonly TurnAttachment[],
  edit: (source: S, files: readonly TurnAttachment[]) => Promise<T>,
): Promise<T> {
  try {
    return await edit(source, files);
  } catch (error) {
    if (!(error instanceof ManagedOfficeSourceMismatchError)) throw error;
    throw new ManagedOfficeProcessingError(`${error.message} No file was written.`);
  }
}

export async function generateManagedOfficeFile(
  value: unknown,
  options: {
    attachments?: readonly TurnAttachment[];
    /** Office files made earlier in this conversation, offered as edit sources. */
    earlierFiles?: readonly EarlierOfficeFile[];
    loadEarlierFile?: (file: EarlierOfficeFile) => Promise<TurnAttachment | null>;
    executor?: () => Promise<E2BExecutor | null>;
    signal?: AbortSignal;
  } = {},
): Promise<ManagedOfficeFileGenerationResult> {
  const request = withoutOtherFormatFields(value);
  const parsed = ManagedOfficeFileInputSchema.safeParse(request);
  if (!parsed.success) {
    return invalidOfficeFileRequest(describeInvalidRequest(request, parsed.error));
  }

  const filename = normalizeFilename(parsed.data.filename, parsed.data.format);
  if (!filename) {
    return invalidOfficeFileRequest(
      `filename must be a file name ending in .${parsed.data.format}, or one with no extension.`,
    );
  }

  const replacesFileId = parsed.data.replaces_file_id;
  const generated = await generateParsedOfficeFile(parsed.data, filename, options);
  return generated.ok && replacesFileId ? { ...generated, replacesFileId } : generated;
}

async function generateParsedOfficeFile(
  data: ManagedOfficeFileInput,
  filename: string,
  options: {
    attachments?: readonly TurnAttachment[];
    earlierFiles?: readonly EarlierOfficeFile[];
    loadEarlierFile?: (file: EarlierOfficeFile) => Promise<TurnAttachment | null>;
    executor?: () => Promise<E2BExecutor | null>;
    signal?: AbortSignal;
  },
): Promise<ManagedOfficeFileGenerationResult> {
  const parsed = { data };
  try {
    switch (parsed.data.format) {
      case 'docx': {
        const edited = parsed.data.source
          ? await refusingMismatch(
              parsed.data.source,
              await editSources(parsed.data.source, options),
              editManagedDocx,
            )
          : null;
        const data = edited?.data ?? (await generateDocx(parsed.data));
        const verification =
          edited?.verification ?? (await verifyManagedOfficePackage(data, 'docx'));
        if (parsed.data.verify_render) {
          const executor = await options.executor?.();
          if (!executor)
            throw new ManagedOfficeProcessingError(
              'Rendering verification requires an available Office execution environment.',
            );
          verification.render = await renderManagedOfficeFile(
            data,
            'docx',
            executor,
            options.signal,
          );
        }
        options.signal?.throwIfAborted();
        return { ok: true, data, verification, filename, mimeType: DOCX_MIME_TYPE };
      }
      case 'pptx': {
        const data = await generatePptx(parsed.data);
        const verification = await verifyManagedOfficePackage(data, 'pptx');
        if (parsed.data.verify_render) {
          const executor = await options.executor?.();
          if (!executor)
            throw new ManagedOfficeProcessingError(
              'Rendering verification requires an available Office execution environment.',
            );
          verification.render = await renderManagedOfficeFile(
            data,
            'pptx',
            executor,
            options.signal,
          );
        }
        return { ok: true, data, verification, filename, mimeType: PPTX_MIME_TYPE };
      }
      case 'xlsx': {
        const edited = parsed.data.source
          ? await refusingMismatch(
              parsed.data.source,
              await editSources(parsed.data.source, options),
              editManagedWorkbook,
            )
          : null;
        let data =
          edited?.data ?? (await generateXlsx({ ...parsed.data, sheets: parsed.data.sheets! }));
        const archive = await import('jszip').then(({ default: JSZip }) => JSZip.loadAsync(data));
        const worksheets = Object.values(archive.files).filter((entry) =>
          /^xl\/worksheets\/[^/]+\.xml$/.test(entry.name),
        );
        const formulas = (await Promise.all(worksheets.map((entry) => entry.async('string')))).some(
          (xml) => /<f\b/.test(xml),
        );
        let recalculation: ManagedOfficeVerification['recalculation'] | undefined;
        let notice: string | undefined;
        if (formulas && edited) {
          // An edited workbook keeps the cached values of the person's file, which the edit may
          // have made stale, so it is written only after the Office engine recalculates it.
          const executor = await options.executor?.();
          if (!executor)
            throw new ManagedOfficeProcessingError(
              'Formulas in the edited workbook could not be recalculated here, so no file was written.',
            );
          data = await recalculateManagedWorkbook(data, executor, options.signal);
        } else if (formulas) {
          await assertManagedWorkbookFormulas(data);
          const uncached = await uncachedWorkbookFormulas(data);
          if (uncached.size === 0) recalculation = 'calculated';
          else {
            const recalculated = await recalculateIfAvailable(data, options);
            if (recalculated) data = recalculated;
            else {
              recalculation = 'on_open';
              notice = calculatesOnOpenNotice(uncached, parsed.data.sheets ?? []);
            }
          }
        }
        const verification = await verifyManagedOfficePackage(data, 'xlsx', {
          formulasCalculateOnOpen: recalculation === 'on_open',
        });
        if (recalculation) verification.recalculation = recalculation;
        if (edited)
          Object.assign(verification, await workbookPreservationReceipt(edited.original, data));
        if (parsed.data.verify_render) {
          const executor = await options.executor?.();
          if (!executor)
            throw new ManagedOfficeProcessingError(
              'Rendering verification requires an available Office execution environment.',
            );
          verification.render = await renderManagedOfficeFile(
            data,
            'xlsx',
            executor,
            options.signal,
          );
        }
        options.signal?.throwIfAborted();
        return {
          ok: true,
          data,
          verification,
          ...(notice ? { notice } : {}),
          filename,
          mimeType: XLSX_MIME_TYPE,
        };
      }
      case 'pdf': {
        const data = generatePdf(parsed.data);
        let verification: ManagedOfficeVerification | undefined;
        if (parsed.data.verify_render) {
          const executor = await options.executor?.();
          if (!executor)
            throw new ManagedOfficeProcessingError(
              'Rendering verification requires an available Office execution environment.',
            );
          verification = {
            outputSha256: createHash('sha256').update(data).digest('hex'),
            structural: 'pdf_parsed',
            recalculation: 'not_required',
            render: await renderManagedOfficeFile(data, 'pdf', executor, options.signal),
          };
        }
        return {
          ok: true,
          data,
          ...(verification ? { verification } : {}),
          filename,
          mimeType: PDF_MIME_TYPE,
        };
      }
      case 'csv':
        return {
          ok: true,
          data: generateCsv(parsed.data.rows),
          filename,
          mimeType: CSV_MIME_TYPE,
        };
      case 'txt':
      case 'md':
        return {
          ok: true,
          data: Buffer.from(parsed.data.content, 'utf8'),
          filename,
          mimeType: parsed.data.format === 'md' ? MD_MIME_TYPE : TXT_MIME_TYPE,
        };
    }
  } catch (error) {
    return {
      ok: false,
      code: 'office_file_generation_failed',
      message:
        error instanceof ManagedOfficeProcessingError
          ? error.message
          : 'The file could not be created.',
    };
  }
}
