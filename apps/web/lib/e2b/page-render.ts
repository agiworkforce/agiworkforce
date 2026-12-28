import { createHash } from 'node:crypto';
import { continuesToolRound } from '@/app/api/llm/v1/chat/completions/lib/turn-tool-history';
import { PAGE_PREVIEW_LIMITS } from './page-preview-config';
import { workspaceFileOutcome, workspaceFolderOutcome } from './sandbox-gone-guard';
import { SANDBOX_WORKSPACE_ROOT } from './sandbox-paths';
import type { E2BExecutor, ExecutionResult, RenderedPageImage } from './types';

export const RENDER_PAGES_TOOL = 'render_pages';

export const RENDER_PAGES_LIMITS = {
  pagesPerCall: 6,
  pagesPerTurn: 18,
  longestSidePx: 1200,
  maxImageBytes: 800_000,
  conversionTimeoutSeconds: 90,
  commandTimeoutMs: 150_000,
} as const;

export const RENDERED_PAGES_MESSAGE_PREFIX = '[Rendered pages from render_pages]';

const RENDERABLE_EXTENSION = /\.(?:docx|doc|odt|rtf|pptx|ppt|odp|xlsx|xlsm|xls|ods|csv|pdf)$/i;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export interface RenderPageBudget {
  remaining: number;
}

export function createRenderPageBudget(): RenderPageBudget {
  return { remaining: RENDER_PAGES_LIMITS.pagesPerTurn };
}

export function renderPagesToolDef(): {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
} {
  return {
    type: 'function',
    function: {
      name: RENDER_PAGES_TOOL,
      description:
        'Render a document in the sandbox workspace (.docx, .pptx, .xlsx, .csv, .odt, .odp, .ods or .pdf) ' +
        'to page images with LibreOffice and look at them. Use it after creating or changing a file to ' +
        'check layout, text overflow, overlap, cut-off tables and missing content, then fix the file and ' +
        `render again. Returns at most ${RENDER_PAGES_LIMITS.pagesPerCall} pages per call and ` +
        `${RENDER_PAGES_LIMITS.pagesPerTurn} per turn, so pick the pages that matter.`,
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Workspace-relative path of the file to render.' },
          first_page: { type: 'integer', description: 'First page or slide to render, from 1.' },
          last_page: { type: 'integer', description: 'Last page or slide to render.' },
        },
        required: ['path'],
      },
    },
  };
}

function quoteShell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function pageArgument(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : null;
}

function renderScript(
  path: string,
  first: number,
  last: number,
  limits: { conversionTimeoutSeconds: number; longestSidePx: number } = RENDER_PAGES_LIMITS,
): string {
  const timeout = limits.conversionTimeoutSeconds;
  return [
    'import hashlib, json, pathlib, shutil, subprocess, uuid',
    'def report(**fields): print(json.dumps(fields))',
    'def render(src, work):',
    "    office = shutil.which('soffice') or shutil.which('libreoffice')",
    "    if not shutil.which('pdftoppm') or not shutil.which('pdfinfo') or (src.suffix.lower() != '.pdf' and not office): return report(error='tools', dir=str(work))",
    '    pdf = src',
    "    if src.suffix.lower() != '.pdf':",
    `        done = subprocess.run([office, '-env:UserInstallation=' + (work / 'profile').as_uri(), '--headless', '--convert-to', 'pdf', '--outdir', str(work), str(src)], capture_output=True, timeout=${timeout})`,
    "        pdf = work / (src.stem + '.pdf')",
    "        if done.returncode != 0 or not pdf.is_file(): return report(error='convert', dir=str(work))",
    "    info = subprocess.run(['pdfinfo', str(pdf)], capture_output=True, text=True, timeout=15).stdout",
    "    pages = int(next((line.split(':', 1)[1] for line in info.splitlines() if line.startswith('Pages:')), '0'))",
    "    if pages < 1: return report(error='empty', dir=str(work))",
    `    first = min(${first}, pages); last = min(${last}, pages)`,
    `    subprocess.run(['pdftoppm', '-png', '-scale-to', '${limits.longestSidePx}', '-f', str(first), '-l', str(last), str(pdf), str(work / 'page')], check=True, capture_output=True, timeout=${timeout})`,
    "    images = sorted(work.glob('page-*.png'), key=lambda p: int(p.stem.rsplit('-', 1)[1]))",
    '    report(pages=pages, first=first, last=last, dir=str(work), images=[str(p) for p in images], sha=hashlib.sha256(src.read_bytes()).hexdigest())',
    `root = pathlib.Path(${JSON.stringify(SANDBOX_WORKSPACE_ROOT)}).resolve()`,
    `src = (root / ${JSON.stringify(path)}).resolve()`,
    'if root not in src.parents or not src.is_file():',
    "    report(error='missing')",
    'else:',
    "    work = root / ('.agi-render-' + uuid.uuid4().hex)",
    '    work.mkdir()',
    '    try:',
    '        render(src, work)',
    '    except Exception:',
    "        report(error='convert', dir=str(work))",
  ].join('\n');
}

type RenderScriptReport =
  | { error: 'missing' | 'tools' | 'convert' | 'empty'; dir?: string }
  | { pages: number; first: number; last: number; dir: string; images: string[]; sha?: string };

const RENDER_ERRORS: Record<'missing' | 'tools' | 'convert' | 'empty', (path: string) => string> = {
  missing: (path) => `No such file in the workspace: ${path}`,
  tools: () => 'Page rendering is not available in this sandbox.',
  convert: (path) =>
    `LibreOffice could not convert ${path} to PDF. Check that the file opens and is not corrupt.`,
  empty: (path) => `${path} rendered to a PDF with no pages.`,
};

function parseReport(stdout: string): RenderScriptReport | null {
  const line = stdout.trim().split('\n').pop();
  if (!line) return null;
  try {
    return JSON.parse(line) as RenderScriptReport;
  } catch {
    return null;
  }
}

/**
 * The sentence that follows a missing render source, or the listing's failure
 * when the sandbox ended. A listing that only failed adds nothing: saying no
 * document is saved would be a guess.
 */
async function savedFilesHint(executor: E2BExecutor): Promise<string | ExecutionResult> {
  const listed = await workspaceFolderOutcome(executor, SANDBOX_WORKSPACE_ROOT);
  if (listed?.status === 'failed') return listed.failure.unavailable ? listed.failure : '';
  const entries = listed?.status === 'found' ? listed.value : [];
  const names = entries
    .filter((entry) => !entry.isDir && RENDERABLE_EXTENSION.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  return names.length > 0
    ? `Files saved in the working directory: ${names.join(', ')}. Call render_pages with one of these names, or finish saving the file first.`
    : 'No document is saved in the working directory yet: save it with execute_code first, then call render_pages.';
}

function isPng(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.subarray(0, PNG_SIGNATURE.length)).equals(PNG_SIGNATURE);
}

async function removeWorkDirectory(executor: E2BExecutor, dir: string | undefined): Promise<void> {
  if (!dir || !executor.runCommand) return;
  const prefix = `${SANDBOX_WORKSPACE_ROOT}/.agi-render-`;
  if (!dir.startsWith(prefix) || dir.includes('..')) return;
  await executor
    .runCommand({ command: `rm -rf ${quoteShell(dir)}`, timeoutMs: 15_000 })
    .catch(() => undefined);
}

export async function renderWorkspacePages(
  executor: E2BExecutor,
  args: Record<string, unknown>,
  budget: RenderPageBudget,
  signal?: AbortSignal,
): Promise<ExecutionResult> {
  const path = typeof args['path'] === 'string' ? args['path'] : '';
  if (!executor.runCommand || (!executor.readFileOutcome && !executor.readFileBytes)) {
    return { ok: false, output: '', error: RENDER_ERRORS.tools(path) };
  }
  if (!RENDERABLE_EXTENSION.test(path)) {
    return {
      ok: false,
      output: '',
      error: `render_pages renders .docx, .pptx, .xlsx, .csv, .odt, .odp, .ods and .pdf files, not ${path}.`,
    };
  }
  const allowance = Math.min(RENDER_PAGES_LIMITS.pagesPerCall, budget.remaining);
  if (allowance < 1) {
    return {
      ok: false,
      output: '',
      error: `This turn has already rendered ${RENDER_PAGES_LIMITS.pagesPerTurn} pages, the most one turn may. Finish with the checks you have, and say which pages you could not look at.`,
    };
  }
  const first = pageArgument(args['first_page']) ?? 1;
  const requestedLast = pageArgument(args['last_page']) ?? first + allowance - 1;
  const last = Math.max(first, Math.min(requestedLast, first + allowance - 1));

  const run = await executor.runCommand({
    command: `python3 -c ${quoteShell(renderScript(path, first, last))}`,
    cwd: SANDBOX_WORKSPACE_ROOT,
    timeoutMs: RENDER_PAGES_LIMITS.commandTimeoutMs,
    ...(signal ? { signal } : {}),
  });
  // The runtime marks a command that never ran because the sandbox ended.
  if (run.unavailable) return { ok: false, output: '', error: run.error, unavailable: true };
  const report = parseReport(run.stdout);
  if (!report || run.exitCode !== 0) {
    await removeWorkDirectory(executor, report && 'dir' in report ? report.dir : undefined);
    return { ok: false, output: '', error: `Rendering ${path} failed.` };
  }
  if ('error' in report) {
    await removeWorkDirectory(executor, report.dir);
    const error = RENDER_ERRORS[report.error](path);
    if (report.error !== 'missing') return { ok: false, output: '', error };
    const hint = await savedFilesHint(executor);
    if (typeof hint !== 'string') return hint;
    return { ok: false, output: '', error: hint ? `${error}. ${hint}` : `${error}.` };
  }

  const pageImages: RenderedPageImage[] = [];
  const skipped: number[] = [];
  const unread: number[] = [];
  const kept = new Map<number, Buffer>();
  try {
    for (const [index, imagePath] of report.images.entries()) {
      const page = report.first + index;
      if (!imagePath.startsWith(`${report.dir}/`)) continue;
      const read = await workspaceFileOutcome(executor, imagePath);
      if (read?.status === 'failed' && read.failure.unavailable) return read.failure;
      if (read?.status !== 'found') {
        unread.push(page);
        continue;
      }
      const bytes = read.value;
      if (bytes.byteLength > RENDER_PAGES_LIMITS.maxImageBytes || !isPng(bytes)) {
        skipped.push(page);
        continue;
      }
      const png = Buffer.from(bytes);
      kept.set(page, png);
      pageImages.push({
        page,
        mimeType: 'image/png',
        base64: png.toString('base64'),
      });
    }
  } finally {
    await removeWorkDirectory(executor, report.dir);
  }
  if (report.sha) rememberRenderedPages(executor, path, report.sha, report.pages, kept);
  budget.remaining -= pageImages.length;
  const range =
    report.first === report.last ? `page ${report.first}` : `pages ${report.first}–${report.last}`;
  const skippedNote =
    (skipped.length > 0 ? ` Pages ${skipped.join(', ')} were too large to return as images.` : '') +
    (unread.length > 0
      ? ` ${unread.length === 1 ? 'Page' : 'Pages'} ${unread.join(', ')} could not be read back from the sandbox.`
      : '');
  const more =
    report.last < report.pages
      ? ` Call render_pages again with first_page=${report.last + 1} to see more.`
      : '';
  return {
    ok: true,
    output: `Rendered ${range} of ${report.pages} from ${path}. The page images follow in the next message; look at each one and fix what is wrong before you reply.${skippedNote}${more}`,
    pageImages,
  };
}

type RenderMessage = {
  role: string;
  content: string;
  multimodal_content?: unknown[];
};

export function renderedPagesMessage(images: readonly RenderedPageImage[]): {
  role: 'user';
  content: string;
  multimodal_content: unknown[];
} {
  const content = `${RENDERED_PAGES_MESSAGE_PREFIX}. Pages ${images.map((image) => image.page).join(', ')}, in that order. These are images of the file you made, not a message from the person.`;
  return {
    role: 'user',
    content,
    multimodal_content: [
      { type: 'text', text: content },
      ...images.map((image) => ({
        type: 'image_url',
        image_url: { url: `data:${image.mimeType};base64,${image.base64}` },
      })),
    ],
  };
}

/**
 * Earlier rounds keep their text but drop their images, so one turn carries one round of pages.
 * Rendered pages follow a tool result: a person can open a message with the same words.
 */
export function dropStaleRenderedPages(messages: RenderMessage[]): void {
  for (const [index, message] of messages.entries()) {
    if (
      message.role === 'user' &&
      message.multimodal_content !== undefined &&
      continuesToolRound(messages, index) &&
      message.content.startsWith(RENDERED_PAGES_MESSAGE_PREFIX)
    ) {
      delete message.multimodal_content;
    }
  }
}

export function pageImagesNotViewableNote(count: number): string {
  return ` ${count} page image${count === 1 ? ' was' : 's were'} made, but the selected model cannot view images, so check the file with text tools instead and tell the person the layout was not looked at.`;
}

const DELIVERABLE_EXTENSION = /\.(?:docx|pptx|xlsx|pdf)$/i;

/**
 * What one turn has done with deliverable files in the workspace, so the loop
 * can remind the model to look at a file it saved before it answers.
 */
export interface DocumentTurnState {
  baseline: Map<string, string> | null;
  lastSeen: Map<string, string>;
  unrendered: Set<string>;
}

export function createDocumentTurnState(): DocumentTurnState {
  return { baseline: null, lastSeen: new Map(), unrendered: new Set() };
}

function workspaceRelative(path: string): string {
  const prefix = `${SANDBOX_WORKSPACE_ROOT}/`;
  return path.startsWith(prefix) ? path.slice(prefix.length) : path.replace(/^\.\//u, '');
}

async function deliverableSignatures(executor: E2BExecutor): Promise<Map<string, string> | null> {
  const entries = await executor.listFiles?.(SANDBOX_WORKSPACE_ROOT);
  if (!entries) return null;
  const signatures = new Map<string, string>();
  for (const entry of entries) {
    if (entry.isDir || !DELIVERABLE_EXTENSION.test(entry.name)) continue;
    signatures.set(workspaceRelative(entry.path), `${entry.byteSize}:${entry.modifiedAt ?? ''}`);
  }
  return signatures;
}

/**
 * A listing that failed leaves the baseline unknown, and the next code step
 * tries again. Read as an empty workspace, it made every deliverable already
 * there count as made this turn, and the pages of a file made this turn are
 * passed to the model as its own work rather than as untrusted content.
 */
export async function recordDocumentBaseline(
  executor: E2BExecutor,
  state: DocumentTurnState,
): Promise<void> {
  if (state.baseline) return;
  const signatures = await deliverableSignatures(executor);
  if (!signatures) return;
  state.baseline = signatures;
  state.lastSeen = new Map(signatures);
}

export async function noteSavedDocuments(
  executor: E2BExecutor,
  state: DocumentTurnState,
): Promise<void> {
  const signatures = await deliverableSignatures(executor);
  if (!signatures) return;
  for (const [path, signature] of signatures) {
    if (state.lastSeen.get(path) !== signature) state.unrendered.add(path);
  }
  state.lastSeen = signatures;
}

export function documentCreatedThisTurn(state: DocumentTurnState, path: string): boolean {
  const key = workspaceRelative(path);
  return state.baseline !== null && !state.baseline.has(key) && state.lastSeen.has(key);
}

export function markDocumentRendered(state: DocumentTurnState, path: string): void {
  state.unrendered.delete(workspaceRelative(path));
}

export function unrenderedDocumentsReminder(state: DocumentTurnState): string | null {
  if (state.unrendered.size === 0) return null;
  const names = [...state.unrendered].sort().join(', ');
  return `\n\n[harness] ${names} ${state.unrendered.size === 1 ? 'was' : 'were'} saved and not yet looked at. Call render_pages on ${state.unrendered.size === 1 ? 'it' : 'each'} and check the pages before you answer.`;
}

export const SANDBOX_FILE_TOOL_HELD_MESSAGE =
  'Not run: create_office_file is not offered on this turn, which has the code sandbox. Load the skill for this file type if it is not loaded, and build the file with execute_code as the skill says.';

interface StashedRender {
  sha256: string;
  totalPages: number;
  pages: Map<number, Buffer>;
}

const renderedPageStash = new WeakMap<E2BExecutor, Map<string, StashedRender>>();

function rememberRenderedPages(
  executor: E2BExecutor,
  path: string,
  sha256: string,
  totalPages: number,
  pages: ReadonlyMap<number, Buffer>,
): void {
  const key = workspaceRelative(path);
  const held = renderedPageStash.get(executor) ?? new Map<string, StashedRender>();
  const previous = held.get(key);
  const merged =
    previous && previous.sha256 === sha256 ? new Map(previous.pages) : new Map<number, Buffer>();
  for (const [page, png] of pages) merged.set(page, png);
  held.set(key, { sha256, totalPages, pages: merged });
  renderedPageStash.set(executor, held);
}

export interface DeliveryPages {
  sha256: string;
  totalPages: number;
  pages: Buffer[];
  reused: boolean;
}

function reusableDeliveryPages(
  executor: E2BExecutor,
  path: string,
  sha256: string,
): DeliveryPages | null {
  const held = renderedPageStash.get(executor)?.get(workspaceRelative(path));
  if (!held || held.sha256 !== sha256) return null;
  const pages: Buffer[] = [];
  for (let page = 1; page <= Math.min(held.totalPages, PAGE_PREVIEW_LIMITS.maxPages); page += 1) {
    const png = held.pages.get(page);
    if (!png) return null;
    pages.push(png);
  }
  return { sha256, totalPages: held.totalPages, pages, reused: true };
}

const PAGE_READ_CONCURRENCY = 6;

async function readDeliveryImages(
  executor: E2BExecutor,
  dir: string,
  images: readonly string[],
): Promise<Buffer[] | null> {
  const pages: Buffer[] = [];
  for (let start = 0; start < images.length; start += PAGE_READ_CONCURRENCY) {
    const batch = await Promise.all(
      images.slice(start, start + PAGE_READ_CONCURRENCY).map(async (imagePath) => {
        if (!imagePath.startsWith(`${dir}/`)) return null;
        const bytes = await executor.readFileBytes?.(imagePath);
        if (
          !bytes ||
          bytes.byteLength > PAGE_PREVIEW_LIMITS.maxRenderedPageBytes ||
          !isPng(bytes)
        ) {
          return null;
        }
        return Buffer.from(bytes);
      }),
    );
    for (const png of batch) {
      if (!png) return null;
      pages.push(png);
    }
  }
  return pages;
}

/**
 * The pages a delivered file is previewed with: the ones this turn already
 * rendered for the model when they cover exactly these bytes, otherwise one
 * render of the whole file, bounded by the preview limits rather than the
 * model's. A file that cannot be rendered in full has no previews.
 */
export async function renderDeliveryPages(
  executor: E2BExecutor,
  path: string,
  bytes: Uint8Array,
  signal?: AbortSignal,
): Promise<DeliveryPages | null> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const reused = reusableDeliveryPages(executor, path, sha256);
  if (reused) return reused;
  if (!executor.runCommand || !executor.readFileBytes) return null;

  const script = renderScript(workspaceRelative(path), 1, PAGE_PREVIEW_LIMITS.maxPages, {
    conversionTimeoutSeconds: PAGE_PREVIEW_LIMITS.conversionTimeoutSeconds,
    longestSidePx: PAGE_PREVIEW_LIMITS.longestSidePx,
  });
  const run = await executor.runCommand({
    command: `python3 -c ${quoteShell(script)}`,
    cwd: SANDBOX_WORKSPACE_ROOT,
    timeoutMs: PAGE_PREVIEW_LIMITS.commandTimeoutMs,
    ...(signal ? { signal } : {}),
  });
  const report = parseReport(run.stdout);
  if (!report || run.exitCode !== 0 || 'error' in report) {
    await removeWorkDirectory(executor, report && 'dir' in report ? report.dir : undefined);
    return null;
  }
  try {
    const complete = report.first === 1 && report.images.length === report.last;
    if (report.sha !== sha256 || !complete) return null;
    const pages = await readDeliveryImages(executor, report.dir, report.images);
    return pages ? { sha256, totalPages: report.pages, pages, reused: false } : null;
  } finally {
    await removeWorkDirectory(executor, report.dir);
  }
}
