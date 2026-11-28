import { describe, expect, it, vi } from 'vitest';

import {
  createDocumentTurnState,
  createRenderPageBudget,
  markDocumentRendered,
  noteSavedDocuments,
  recordDocumentBaseline,
  unrenderedDocumentsReminder,
  dropStaleRenderedPages,
  RENDER_PAGES_LIMITS,
  RENDER_PAGES_TOOL,
  RENDERED_PAGES_MESSAGE_PREFIX,
  renderedPagesMessage,
  renderWorkspacePages,
} from '../page-render';
import { e2bExecutionToolDefs, routeExecutionTool } from '../execution-tools';
import type { E2BExecutor } from '../types';

const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const WORK = '/home/user/.agi-render-abc';

function fakeExecutor(
  report: Record<string, unknown>,
  bytes: (path: string) => Uint8Array | null = () => PNG,
) {
  const commands: string[] = [];
  const executor = {
    runCode: vi.fn(),
    writeFile: vi.fn(),
    createFolder: vi.fn(),
    dispose: vi.fn(),
    runCommand: vi.fn(async ({ command }: { command: string }) => {
      commands.push(command);
      return command.startsWith('python3')
        ? { stdout: `${JSON.stringify(report)}\n`, stderr: '', exitCode: 0 }
        : { stdout: '', stderr: '', exitCode: 0 };
    }),
    readFileBytes: vi.fn(async (path: string) => bytes(path)),
  } as unknown as E2BExecutor;
  return { executor, commands };
}

function pageReport(first: number, last: number, pages: number) {
  return {
    pages,
    first,
    last,
    dir: WORK,
    images: Array.from(
      { length: last - first + 1 },
      (_, index) => `${WORK}/page-${first + index}.png`,
    ),
  };
}

describe('render_pages', () => {
  it('is offered only beside office rendering and only when the chat asks for it', () => {
    const names = (options: Parameters<typeof e2bExecutionToolDefs>[0]) =>
      e2bExecutionToolDefs(options).map((tool) => tool.function.name);
    expect(names({ officeRendering: true, pageRendering: true }).at(-1)).toBe(RENDER_PAGES_TOOL);
    expect(names({ officeRendering: true })).not.toContain(RENDER_PAGES_TOOL);
    expect(names({ pageRendering: true })).not.toContain(RENDER_PAGES_TOOL);
  });

  it('returns PNG page images for the model and removes its working folder', async () => {
    const { executor, commands } = fakeExecutor(pageReport(1, 3, 7));
    const budget = createRenderPageBudget();
    const result = await renderWorkspacePages(executor, { path: 'out/report.docx' }, budget);

    expect(result.ok).toBe(true);
    expect(result.pageImages?.map((image) => image.page)).toEqual([1, 2, 3]);
    expect(result.pageImages?.[0]?.mimeType).toBe('image/png');
    expect(Buffer.from(result.pageImages![0]!.base64, 'base64')).toEqual(Buffer.from(PNG));
    expect(result.output).toContain('pages 1–3 of 7');
    expect(result.output).toContain('first_page=4');
    expect(result.pngResults).toBeUndefined();
    expect(budget.remaining).toBe(RENDER_PAGES_LIMITS.pagesPerTurn - 3);
    const script = commands[0]!.replaceAll(`'\\''`, `'`);
    expect(script).toContain('--convert-to');
    expect(script).toContain(`'-scale-to', '${RENDER_PAGES_LIMITS.longestSidePx}'`);
    expect(script).toContain('src = (root / "out/report.docx").resolve()');
    expect(commands.at(-1)).toBe(`rm -rf '${WORK}'`);
  });

  it(`asks for at most ${RENDER_PAGES_LIMITS.pagesPerCall} pages in one call`, async () => {
    const { executor, commands } = fakeExecutor(pageReport(2, 7, 40));
    await renderWorkspacePages(
      executor,
      { path: 'deck.pptx', first_page: 2, last_page: 40 },
      createRenderPageBudget(),
    );
    expect(commands[0]).toContain('first = min(2, pages); last = min(7, pages)');
  });

  it('stops at the per-turn page budget', async () => {
    const { executor } = fakeExecutor(pageReport(1, 1, 1));
    const budget = { remaining: 0 };
    const result = await renderWorkspacePages(executor, { path: 'a.pdf' }, budget);
    expect(result.ok).toBe(false);
    expect(result.error).toContain(`${RENDER_PAGES_LIMITS.pagesPerTurn} pages`);
    expect(executor.runCommand).not.toHaveBeenCalled();
  });

  it('drops a page image that is too large or is not a PNG', async () => {
    const big = new Uint8Array(RENDER_PAGES_LIMITS.maxImageBytes + 1);
    big.set(PNG);
    const { executor } = fakeExecutor(pageReport(1, 3, 3), (path) =>
      path.endsWith('page-2.png')
        ? big
        : path.endsWith('page-3.png')
          ? Uint8Array.from([1, 2])
          : PNG,
    );
    const result = await renderWorkspacePages(
      executor,
      { path: 'a.xlsx' },
      createRenderPageBudget(),
    );
    expect(result.pageImages?.map((image) => image.page)).toEqual([1]);
    expect(result.output).toContain('Pages 2, 3 were too large');
  });

  it('refuses a file type it cannot render and a path outside the workspace', async () => {
    const { executor } = fakeExecutor(pageReport(1, 1, 1));
    const wrongType = await renderWorkspacePages(
      executor,
      { path: 'a.exe' },
      createRenderPageBudget(),
    );
    expect(wrongType.ok).toBe(false);
    const escape = await routeExecutionTool(executor, RENDER_PAGES_TOOL, { path: '../etc/a.pdf' });
    expect(escape.ok).toBe(false);
    expect(escape.error).toContain('may not traverse upward');
    expect(executor.runCommand).not.toHaveBeenCalled();
  });

  it('reports a file the sandbox does not have', async () => {
    const { executor } = fakeExecutor({ error: 'missing' });
    const result = await renderWorkspacePages(
      executor,
      { path: 'gone.docx' },
      createRenderPageBudget(),
    );
    expect(result.ok).toBe(false);
    expect(result.error).toBe(
      'No such file in the workspace: gone.docx. No document is saved in the working directory yet: save it with execute_code first, then call render_pages.',
    );
  });

  it('names the documents that are saved when the requested one is missing', async () => {
    const { executor } = fakeExecutor({ error: 'missing' });
    const listed = Object.assign(executor, {
      listFiles: vi.fn(async () => [
        { path: '/home/user/notes.txt', name: 'notes.txt', isDir: false, byteSize: 3 },
        {
          path: '/home/user/Composting.pptx',
          name: 'Composting.pptx',
          isDir: false,
          byteSize: 900,
        },
        { path: '/home/user/.work', name: '.work', isDir: true, byteSize: 0 },
      ]),
    });
    const result = await renderWorkspacePages(
      listed,
      { path: 'Neighborhood_Composting_Program.pptx' },
      createRenderPageBudget(),
    );
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Files saved in the working directory: Composting.pptx.');
    expect(result.error).not.toContain('notes.txt');
  });

  it('builds one image message and strips the images from earlier rounds', () => {
    const message = renderedPagesMessage([
      { page: 1, mimeType: 'image/png', base64: 'AAA' },
      { page: 2, mimeType: 'image/png', base64: 'BBB' },
    ]);
    expect(message.content.startsWith(RENDERED_PAGES_MESSAGE_PREFIX)).toBe(true);
    expect(message.multimodal_content).toHaveLength(3);
    expect(message.multimodal_content[1]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/png;base64,AAA' },
    });

    const history: Array<{ role: string; content: string; multimodal_content?: unknown[] }> = [
      { ...message },
      { role: 'user', content: 'My own photo', multimodal_content: [{ type: 'image_url' }] },
    ];
    dropStaleRenderedPages(history);
    expect(history[0]?.multimodal_content).toBeUndefined();
    expect(history[0]?.content).toBe(message.content);
    expect(history[1]?.multimodal_content).toHaveLength(1);
  });
});

describe('document turn state', () => {
  function listing(files: Array<[string, number, string]>) {
    return {
      listFiles: vi.fn(async () =>
        files.map(([name, byteSize, modifiedAt]) => ({
          path: `/home/user/${name}`,
          name,
          isDir: false,
          byteSize,
          modifiedAt,
        })),
      ),
    } as unknown as E2BExecutor;
  }

  it('asks for a look at a deliverable saved this turn until it is rendered', async () => {
    const state = createDocumentTurnState();
    await recordDocumentBaseline(listing([['old.docx', 10, 't0']]), state);
    await noteSavedDocuments(
      listing([
        ['old.docx', 10, 't0'],
        ['Composting.pptx', 900, 't1'],
        ['notes.txt', 5, 't1'],
      ]),
      state,
    );
    expect(unrenderedDocumentsReminder(state)).toContain('Composting.pptx was saved');
    expect(unrenderedDocumentsReminder(state)).not.toContain('old.docx');

    markDocumentRendered(state, 'Composting.pptx');
    expect(unrenderedDocumentsReminder(state)).toBeNull();

    await noteSavedDocuments(
      listing([
        ['old.docx', 10, 't0'],
        ['Composting.pptx', 950, 't2'],
      ]),
      state,
    );
    expect(unrenderedDocumentsReminder(state)).toContain('Composting.pptx');
  });

  it('matches an absolute render path to the saved file', async () => {
    const state = createDocumentTurnState();
    await recordDocumentBaseline(listing([]), state);
    await noteSavedDocuments(listing([['Report.docx', 1, 't1']]), state);
    markDocumentRendered(state, '/home/user/Report.docx');
    expect(unrenderedDocumentsReminder(state)).toBeNull();
  });
});
