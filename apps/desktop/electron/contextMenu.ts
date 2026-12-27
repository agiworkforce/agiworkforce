import {
  Menu,
  clipboard,
  type BrowserWindow,
  type ContextMenuParams,
  type MenuItemConstructorOptions,
  type WebContents,
} from 'electron';
import { shownValue } from './runtime/dialogText';

/** macOS checks spelling itself. Elsewhere Chromium downloads word lists from Google for it. */
export const CHECKS_SPELLING = process.platform === 'darwin';

const SUGGESTION_LIMIT = 5;
const WORD_SHOWN = { head: 24, tail: 8 };
const FILE_NAME_LIMIT = 120;

export interface ContextMenuHost {
  window: BrowserWindow;
  /** The address a link may be opened or copied as, or null when this window does not open it. */
  linkAddress: (url: string) => string | null;
  openLink: (address: string) => void;
  /** Absent where downloads are refused, which leaves out Save Image As. */
  onSaveImage?: (url: string) => void;
  /** Where the page sits in its window, for a menu opened with the keyboard. */
  origin?: () => { x: number; y: number };
}

function label(text: string): string {
  return shownValue(text, WORD_SHOWN, () => '…').replaceAll('&', '&&');
}

function spellingItems(
  contents: WebContents,
  params: ContextMenuParams,
): MenuItemConstructorOptions[] {
  if (!params.isEditable || params.misspelledWord === '') return [];
  return [
    ...params.dictionarySuggestions.slice(0, SUGGESTION_LIMIT).map((word) => ({
      label: label(word),
      click: () => contents.replaceMisspelling(word),
    })),
    {
      label: 'Add to Dictionary',
      click: () => {
        contents.session.addWordToSpellCheckerDictionary(params.misspelledWord);
      },
    },
  ];
}

function lookUpItems(
  contents: WebContents,
  params: ContextMenuParams,
  platform: NodeJS.Platform,
): MenuItemConstructorOptions[] {
  const text = params.selectionText.trim();
  if (platform !== 'darwin' || text === '' || params.formControlType === 'input-password')
    return [];
  return [
    { label: `Look Up “${label(text)}”`, click: () => contents.showDefinitionForSelection() },
  ];
}

function linkItems(params: ContextMenuParams, host: ContextMenuHost): MenuItemConstructorOptions[] {
  const address = params.linkURL === '' ? null : host.linkAddress(params.linkURL);
  if (address === null) return [];
  return [
    { label: 'Open Link in Browser', click: () => host.openLink(address) },
    { label: 'Copy Link', click: () => void clipboard.writeText(address) },
  ];
}

/**
 * The browser process cannot always resolve a page's own blob address, so the
 * frame that made it starts the download itself.
 */
function saveImage(contents: WebContents, params: ContextMenuParams, host: ContextMenuHost): void {
  host.onSaveImage?.(params.srcURL);
  if (!params.srcURL.startsWith('blob:')) {
    contents.downloadURL(params.srcURL);
    return;
  }
  const name = (params.suggestedFilename || 'image').slice(0, FILE_NAME_LIMIT);
  const script = `(() => {
    const link = document.createElement('a');
    link.href = ${JSON.stringify(params.srcURL)};
    link.download = ${JSON.stringify(name)};
    link.click();
  })()`;
  void (params.frame ?? contents.mainFrame)
    .executeJavaScript(script, true)
    .catch((error: unknown) => {
      console.warn('[context-menu] could not save the image:', error);
    });
}

function imageItems(
  contents: WebContents,
  params: ContextMenuParams,
  host: ContextMenuHost,
): MenuItemConstructorOptions[] {
  if (params.mediaType !== 'image' || !params.hasImageContents) return [];
  const items: MenuItemConstructorOptions[] = [
    { label: 'Copy Image', click: () => contents.copyImageAt(params.x, params.y) },
  ];
  if (host.onSaveImage && /^(?:https?|blob|data):/i.test(params.srcURL)) {
    items.push({ label: 'Save Image As…', click: () => saveImage(contents, params, host) });
  }
  return items;
}

function editItems(contents: WebContents, params: ContextMenuParams): MenuItemConstructorOptions[] {
  const { editFlags, isEditable } = params;
  const selected = params.selectionText !== '';
  const items: MenuItemConstructorOptions[] = [];
  if (isEditable && selected && editFlags.canCut)
    items.push({ label: 'Cut', click: () => contents.cut() });
  if (selected && editFlags.canCopy) items.push({ label: 'Copy', click: () => contents.copy() });
  if (isEditable && editFlags.canPaste)
    items.push({ label: 'Paste', click: () => contents.paste() });
  if ((isEditable || selected) && editFlags.canSelectAll)
    items.push({ label: 'Select All', click: () => contents.selectAll() });
  return items;
}

/** Only what applies to what was pressed; empty when nothing does. */
export function contextMenuItems(
  contents: WebContents,
  params: ContextMenuParams,
  host: ContextMenuHost,
  platform: NodeJS.Platform = process.platform,
): MenuItemConstructorOptions[] {
  return [
    spellingItems(contents, params),
    lookUpItems(contents, params, platform),
    linkItems(params, host),
    imageItems(contents, params, host),
    editItems(contents, params),
  ]
    .filter((group) => group.length > 0)
    .flatMap((group, index) => (index === 0 ? group : [{ type: 'separator' as const }, ...group]));
}

/** Chromium sends no `context-menu` for a page that drew its own, so that one stays. */
export function attachContextMenu(contents: WebContents, host: ContextMenuHost): void {
  contents.on('context-menu', (_event, params) => {
    if (host.window.isDestroyed()) return;
    const items = contextMenuItems(contents, params, host);
    if (items.length === 0) return;
    const origin = host.origin?.() ?? { x: 0, y: 0 };
    const atText =
      params.menuSourceType === 'keyboard'
        ? { x: Math.round(origin.x + params.x), y: Math.round(origin.y + params.y) }
        : {};
    Menu.buildFromTemplate(items).popup({
      window: host.window,
      sourceType: params.menuSourceType,
      ...atText,
    });
  });
}
