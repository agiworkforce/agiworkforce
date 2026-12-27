import type { BrowserWindow, ContextMenuParams, WebContents } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const popup = vi.fn();
const writeText = vi.fn();
let built: Array<{ label?: string; click?: () => void; type?: string }> = [];

vi.mock('electron', () => ({
  Menu: {
    buildFromTemplate: (items: typeof built) => {
      built = items;
      return { popup };
    },
  },
  clipboard: { writeText: (text: string) => writeText(text) },
}));

const { attachContextMenu, contextMenuItems } = await import('../contextMenu');

const NO_EDITS = {
  canUndo: false,
  canRedo: false,
  canCut: false,
  canCopy: false,
  canPaste: false,
  canDelete: false,
  canSelectAll: false,
  canEditRichly: false,
};

function params(over: Partial<ContextMenuParams> = {}): ContextMenuParams {
  return {
    x: 12,
    y: 34,
    frame: null,
    linkURL: '',
    linkText: '',
    pageURL: 'https://agiworkforce.com/chat',
    frameURL: '',
    srcURL: '',
    mediaType: 'none',
    hasImageContents: false,
    isEditable: false,
    selectionText: '',
    titleText: '',
    altText: '',
    suggestedFilename: '',
    misspelledWord: '',
    dictionarySuggestions: [],
    formControlType: 'none',
    menuSourceType: 'mouse',
    editFlags: NO_EDITS,
    ...over,
  } as ContextMenuParams;
}

const listeners = new Map<string, (event: unknown, params: ContextMenuParams) => void>();
const executeJavaScript = vi.fn(async () => undefined);
const page = {
  on: (name: string, listener: (event: unknown, params: ContextMenuParams) => void) =>
    listeners.set(name, listener),
  cut: vi.fn(),
  copy: vi.fn(),
  paste: vi.fn(),
  selectAll: vi.fn(),
  replaceMisspelling: vi.fn(),
  copyImageAt: vi.fn(),
  downloadURL: vi.fn(),
  showDefinitionForSelection: vi.fn(),
  mainFrame: { executeJavaScript },
  session: { addWordToSpellCheckerDictionary: vi.fn() },
};
const contents = page as unknown as WebContents;
const openLink = vi.fn();
const onSaveImage = vi.fn();
const host = {
  window: { isDestroyed: () => false } as BrowserWindow,
  linkAddress: (url: string) => (url.startsWith('https://') ? url : null),
  openLink,
  onSaveImage,
};

function items(over: Partial<ContextMenuParams>, platform: NodeJS.Platform = 'darwin') {
  return contextMenuItems(contents, params(over), host, platform);
}
const labels = (over: Partial<ContextMenuParams>, platform?: NodeJS.Platform) =>
  items(over, platform).map((item) => item.label ?? '-');

beforeEach(() => vi.clearAllMocks());

describe('the right-click menu', () => {
  it('offers nothing where nothing applies, and opens no empty menu', () => {
    expect(items({})).toEqual([]);
    attachContextMenu(contents, host);
    listeners.get('context-menu')?.({}, params());
    expect(popup).not.toHaveBeenCalled();
  });

  it('edits a field with what can be done there', () => {
    const editFlags = {
      ...NO_EDITS,
      canCut: true,
      canCopy: true,
      canPaste: true,
      canSelectAll: true,
    };
    expect(labels({ isEditable: true, editFlags })).toEqual(['Paste', 'Select All']);
    const selected = items({ isEditable: true, selectionText: 'hello', editFlags }, 'win32');
    expect(selected.map(({ label }) => label)).toEqual(['Cut', 'Copy', 'Paste', 'Select All']);
    for (const item of selected) (item.click as () => void)();
    for (const action of [page.cut, page.copy, page.paste, page.selectAll])
      expect(action).toHaveBeenCalledOnce();
  });

  it('copies and looks up selected text, the latter only on a Mac and never from a password', () => {
    const editFlags = { ...NO_EDITS, canCopy: true, canSelectAll: true };
    const text = { selectionText: 'profit & loss', editFlags };
    expect(labels(text)).toEqual(['Look Up “profit && loss”', '-', 'Copy', 'Select All']);
    expect(labels(text, 'win32')).toEqual(['Copy', 'Select All']);
    expect(labels({ ...text, isEditable: true, formControlType: 'input-password' })).not.toContain(
      'Look Up “profit && loss”',
    );
  });

  it('corrects a misspelled word or keeps it', () => {
    const menu = items({
      isEditable: true,
      misspelledWord: 'recieve',
      dictionarySuggestions: ['receive', 'relieve'],
    });
    expect(menu.map(({ label }) => label)).toEqual(['receive', 'relieve', 'Add to Dictionary']);
    (menu[0]?.click as () => void)();
    expect(page.replaceMisspelling).toHaveBeenCalledWith('receive');
    (menu[2]?.click as () => void)();
    expect(page.session.addWordToSpellCheckerDictionary).toHaveBeenCalledWith('recieve');
  });

  it('opens and copies a link through the address rule of its window', () => {
    const menu = items({ linkURL: 'https://example.com/a' });
    for (const item of menu) (item.click as () => void)();
    expect(openLink).toHaveBeenCalledWith('https://example.com/a');
    expect(writeText).toHaveBeenCalledWith('https://example.com/a');
    expect(labels({ linkURL: 'javascript:alert(1)' })).toEqual([]);
  });

  it('copies and saves a picture, and starts a blob from the frame that made it', () => {
    const image = { mediaType: 'image' as const, hasImageContents: true };
    const web = items({ ...image, srcURL: 'https://example.com/a.png' });
    expect(web.map(({ label }) => label)).toEqual(['Copy Image', 'Save Image As…']);
    for (const item of web) (item.click as () => void)();
    expect(page.copyImageAt).toHaveBeenCalledWith(12, 34);
    expect(page.downloadURL).toHaveBeenCalledWith('https://example.com/a.png');
    expect(onSaveImage).toHaveBeenCalledWith('https://example.com/a.png');

    const blob = items({ ...image, srcURL: 'blob:https://agiworkforce.com/1' });
    (blob[1]?.click as () => void)();
    expect(executeJavaScript).toHaveBeenCalledWith(
      expect.stringContaining('"blob:https://agiworkforce.com/1"'),
      true,
    );
    expect(page.downloadURL).toHaveBeenCalledOnce();
    expect(labels({ ...image, hasImageContents: false })).toEqual([]);
    expect(
      contextMenuItems(contents, params({ ...image, srcURL: 'https://example.com/a.png' }), {
        ...host,
        onSaveImage: undefined,
      }).map(({ label }) => label),
    ).toEqual(['Copy Image']);
  });

  it('opens where the text is when a key asked for it, offset by where the page sits', () => {
    attachContextMenu(contents, { ...host, origin: () => ({ x: 600, y: 48 }) });
    const text = { selectionText: 'hello', editFlags: { ...NO_EDITS, canCopy: true } };
    listeners.get('context-menu')?.({}, params({ ...text, menuSourceType: 'keyboard' }));
    expect(popup).toHaveBeenLastCalledWith(expect.objectContaining({ x: 612, y: 82 }));
    listeners.get('context-menu')?.({}, params(text));
    expect(popup).toHaveBeenLastCalledWith(expect.not.objectContaining({ x: expect.anything() }));
  });
});
