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
  TableOfContents,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { estimatePageNumbers } from 'docx/layout';
import { jsPDF } from 'jspdf';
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

import { buildWorkbook, type WorkbookSheet } from './managed-workbook-builder';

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

export const TEXT_FILE_FORMATS = ['txt', 'md', 'csv'] as const;
export const OFFICE_FILE_FORMATS_NEED_PAID_PLAN_MESSAGE =
  'Word, Excel, PowerPoint and PDF files need a paid plan. Upgrade to create one, or I can make a .txt, .md or .csv file.';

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

const SlideSchema = z.object({
  title: z.string().trim().min(1).max(200),
  bullets: z.array(z.string().trim().min(1).max(500)).min(1).max(12),
  speaker_notes: z.string().trim().max(5_000).optional(),
});

const CellSchema = z.union([z.string().max(2_000), z.number().finite()]);

const ChartSchema = z.object({
  type: z.enum(['bar', 'line', 'pie']),
  title: z.string().trim().min(1).max(200),
  category_column: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{1,3}$/),
  value_column: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{1,3}$/),
  first_row: z.number().int().min(1).max(100_000),
  last_row: z.number().int().min(1).max(100_000),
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
        column: z
          .string()
          .trim()
          .regex(/^[A-Za-z]{1,3}$/),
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

const ManagedOfficeFileInputSchema = z.discriminatedUnion('format', [
  z
    .object({
      format: z.literal('docx'),
      verify_render: z.boolean().optional(),
      filename: FileNameSchema,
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
      title: z.string().trim().min(1).max(200),
      slides: z.array(SlideSchema).min(1).max(40),
    })
    .strict(),
  z
    .object({
      format: z.literal('xlsx'),
      verify_render: z.boolean().optional(),
      filename: FileNameSchema,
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
      title: z.string().trim().min(1).max(200),
      content: z.string().min(1).max(100_000),
    })
    .strict(),
  z
    .object({
      format: z.literal('csv'),
      filename: FileNameSchema,
      title: z.string().trim().min(1).max(200),
      rows: z.array(z.array(CellSchema).max(200)).min(1).max(20_000),
    })
    .strict(),
  z
    .object({
      format: z.literal('txt'),
      filename: FileNameSchema,
      title: z.string().trim().min(1).max(200).optional(),
      content: z.string().min(1).max(100_000),
    })
    .strict(),
  z
    .object({
      format: z.literal('md'),
      filename: FileNameSchema,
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
  code:
    | 'invalid_office_file_request'
    | 'office_file_generation_failed'
    | 'office_format_needs_paid_plan';
  message: string;
};

export type ManagedOfficeFileGenerationResult =
  GeneratedManagedOfficeFile | ManagedOfficeFileGenerationFailure;

export function createTextFileToolDefinition() {
  return {
    type: 'function' as const,
    function: {
      name: MANAGED_OFFICE_FILE_TOOL_NAME,
      description:
        'Create and attach a downloadable text file: plain text (.txt), Markdown (.md) or CSV (.csv). Use this whenever the user asks for a file of one of those kinds, instead of printing the content in the reply. txt and md take content, the complete text of the file; csv takes rows and never content. Word, Excel, PowerPoint and PDF files are not available on this plan.',
      parameters: {
        type: 'object',
        properties: {
          format: {
            type: 'string',
            enum: [...TEXT_FILE_FORMATS],
            description: 'The file format to create.',
          },
          filename: {
            type: 'string',
            maxLength: 120,
            description: 'Download name only, such as summary.txt, notes.md or data.csv.',
          },
          title: { type: 'string', maxLength: 200, description: 'Optional title of the file.' },
          content: {
            type: 'string',
            maxLength: 100_000,
            description: 'txt and md only. The complete text of the file.',
          },
          rows: {
            type: 'array',
            maxItems: 20_000,
            description: 'csv only: rows of cells, the first row usually the headers.',
            items: { type: 'array', maxItems: 200, items: { type: ['string', 'number'] } },
          },
        },
        required: ['format', 'filename'],
        additionalProperties: false,
      },
    },
  };
}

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
        `Create and attach a real document file: Word (.docx), PowerPoint (.pptx), Excel (.xlsx), PDF (.pdf) or CSV (.csv). Use this whenever the user asks for a file of one of those kinds, instead of printing the content in the reply. Send only the fields of the chosen format and leave every other field out, with no empty or placeholder values: docx takes content, or source to edit an attached document${earlierSources.length > 0 ? ' or one made earlier in this chat' : ''}; pdf takes content; pptx takes slides; xlsx takes sheets, or source to edit an attached workbook${earlierSources.length > 0 ? ' or one made earlier in this chat' : ''}; csv takes rows and never content. DOCX and PDF content is markdown-like, including pipe tables; PPTX slides are an ordered outline; XLSX sheets are named sheets of rows where a cell beginning with = is a real formula, and a sheet may carry a chart.` +
        earlierNote,
      parameters: {
        type: 'object',
        properties: {
          format: {
            type: 'string',
            enum: format ? [format] : ['docx', 'pptx', 'xlsx', 'pdf', 'csv'],
            description: 'The file format to create.',
          },
          filename: {
            type: 'string',
            maxLength: 120,
            description: 'Download name only, such as report.docx or quarterly.xlsx.',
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
              'DOCX and PDF only. Leave it out for every other format. Document content with optional # headings, - bullet lines, and | pipe | tables |. In DOCX, a line [TOC] writes a real Word contents field over the headings.',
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
            description: 'PPTX only: ordered editable slides.',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', maxLength: 200 },
                bullets: {
                  type: 'array',
                  minItems: 1,
                  maxItems: 12,
                  items: { type: 'string', maxLength: 500 },
                },
                speaker_notes: { type: 'string', maxLength: 5_000 },
              },
              required: ['title', 'bullets'],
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
                    'Rows of cells from row 1, the first row being the header, such as [["Category", "Amount"], ["Rent", "1200.00"], ["Food", "400.50"], ["Total", "=SUM(B2:B3)"]]. A string starting with = is written as a real formula. Write a value as a string in the form it should show: "400.50" keeps two decimals, "$1,200.50" is currency, "15%" a percentage and "2026-11-26" a date; a JSON number drops trailing zeros. A formula shows in the format of the cells it reads.',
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
                  description: 'Optional chart drawn on this worksheet from its own cells.',
                  properties: {
                    type: { type: 'string', enum: ['bar', 'line', 'pie'] },
                    title: { type: 'string', maxLength: 200 },
                    category_column: {
                      type: 'string',
                      description: 'Column letter of the labels.',
                    },
                    value_column: { type: 'string', description: 'Column letter of the values.' },
                    first_row: { type: 'integer', description: 'First data row number.' },
                    last_row: { type: 'integer', description: 'Last data row number.' },
                  },
                  required: [
                    'type',
                    'title',
                    'category_column',
                    'value_column',
                    'first_row',
                    'last_row',
                  ],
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
    .replace(/\[([^\]]+)]\([^\s)]+\)/g, '$1')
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

function documentTable(rows: string[][]): Table {
  const columnCount = Math.max(...rows.map((row) => row.length));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: TABLE_BORDER,
      bottom: TABLE_BORDER,
      left: TABLE_BORDER,
      right: TABLE_BORDER,
      insideHorizontal: TABLE_BORDER,
      insideVertical: TABLE_BORDER,
    },
    rows: rows.map(
      (cells, rowIndex) =>
        new TableRow({
          tableHeader: rowIndex === 0,
          children: Array.from({ length: columnCount }, (_, columnIndex) => {
            const text = cells[columnIndex] ?? '';
            return new TableCell({
              margins: { top: 60, bottom: 60, left: 120, right: 120 },
              ...(rowIndex === 0 ? { shading: { fill: 'EDF2F9' } } : {}),
              children: [
                new Paragraph({
                  spacing: { after: 0 },
                  children: [new TextRun({ text, bold: rowIndex === 0 })],
                }),
              ],
            });
          }),
        }),
    ),
  });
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

    const bullet = /^(?:[-*+]\s+|\d+[.)]\s+)(.+)$/.exec(line);
    if (bullet) {
      paragraphs.push(
        new Paragraph({
          text: stripInlineMarkdown(bullet[1] ?? ''),
          numbering: { reference: 'standard-business-bullets', level: 0 },
        }),
      );
      continue;
    }

    paragraphs.push(
      new Paragraph({
        children: [new TextRun({ text: stripInlineMarkdown(line) })],
      }),
    );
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
      w: 11.15,
      h: 4.4,
      fontFace: DECK_THEME.bodyFont,
      fontSize: 21,
      color: DECK_THEME.body,
      margin: 0.08,
      breakLine: false,
      fit: 'shrink',
      valign: 'top',
    },
  );
  if (source.speaker_notes) slide.addNotes(source.speaker_notes);
}

async function generatePptx(input: Extract<ManagedOfficeFileInput, { format: 'pptx' }>) {
  const presentation = new PptxGenJS();
  presentation.layout = 'LAYOUT_WIDE';
  presentation.subject = input.title;
  presentation.title = input.title;
  presentation.theme = { headFontFace: DECK_THEME.headFont, bodyFontFace: DECK_THEME.bodyFont };

  for (const [index, source] of input.slides.entries()) {
    if (index === 0) addTitleSlide(presentation, source);
    else addContentSlide(presentation, source);
  }

  const output = await presentation.write({ outputType: 'uint8array', compression: true });
  if (!(output instanceof Uint8Array)) throw new Error('Unexpected presentation output type');
  return Buffer.from(output);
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
    ...(sheet.chart
      ? {
          chart: {
            type: sheet.chart.type,
            title: sheet.chart.title,
            categoryColumn: sheet.chart.category_column.toUpperCase(),
            valueColumn: sheet.chart.value_column.toUpperCase(),
            firstRow: Math.min(sheet.chart.first_row, sheet.chart.last_row),
            lastRow: Math.max(sheet.chart.first_row, sheet.chart.last_row),
          },
        }
      : {}),
  }));
  return buildWorkbook(sheets);
}

const PDF_MARGIN_MM = 20;
const PDF_LINE_MM = 6;
const PDF_PAGE_HEIGHT_MM = 297;

function generatePdf(input: Extract<ManagedOfficeFileInput, { format: 'pdf' }>): Buffer {
  const document = new jsPDF({ unit: 'mm', format: 'a4' });
  const width = document.internal.pageSize.getWidth() - PDF_MARGIN_MM * 2;
  let cursor = PDF_MARGIN_MM + 4;

  const write = (text: string, size: number, bold: boolean): void => {
    document.setFont('helvetica', bold ? 'bold' : 'normal');
    document.setFontSize(size);
    for (const line of document.splitTextToSize(text, width) as string[]) {
      if (cursor > PDF_PAGE_HEIGHT_MM - PDF_MARGIN_MM) {
        document.addPage();
        cursor = PDF_MARGIN_MM;
      }
      document.text(line, PDF_MARGIN_MM, cursor);
      cursor += size >= 18 ? PDF_LINE_MM + 4 : PDF_LINE_MM;
    }
  };

  write(input.title, 20, true);
  cursor += 2;

  for (const rawLine of (input.content ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      cursor += PDF_LINE_MM / 2;
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      cursor += 2;
      write(stripInlineMarkdown(heading[2] ?? ''), 15 - (heading[1]?.length ?? 1), true);
      continue;
    }
    const bullet = /^(?:[-*+]\s+|\d+[.)]\s+)(.+)$/.exec(line);
    if (bullet) {
      write(`\u2022 ${stripInlineMarkdown(bullet[1] ?? '')}`, 11, false);
      continue;
    }
    if (isTableRow(line)) {
      if (isTableDivider(line)) continue;
      write(tableCells(line).join('   |   '), 11, false);
      continue;
    }
    write(stripInlineMarkdown(line), 11, false);
  }

  return Buffer.from(document.output('arraybuffer'));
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
        : `${reportedKeys(issue.keys)} ${verb} not apply to a ${format} file: leave ${pronoun} out. A ${format} file takes ${spokenList(fields)}.`;
    }
    if (
      issue.path.length === 1 &&
      !Object.prototype.hasOwnProperty.call(value as Record<string, unknown>, field)
    ) {
      return `${field} is required for a ${format} file. A ${format} file takes ${spokenList(fields)}.`;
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
    textFilesOnly?: boolean;
  },
): Promise<ManagedOfficeFileGenerationResult> {
  const request = withoutOtherFormatFields(value);
  if (options.textFilesOnly) {
    const requested = (request as Record<string, unknown> | null)?.['format'];
    if (!(TEXT_FILE_FORMATS as readonly unknown[]).includes(requested)) {
      return {
        ok: false,
        code: 'office_format_needs_paid_plan',
        message: OFFICE_FILE_FORMATS_NEED_PAID_PLAN_MESSAGE,
      };
    }
  }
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
