import { act } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from '@shared/stores/layout-store';
import {
  SHELL_LIST_MIN_WIDTH,
  SHELL_REGULAR_MIN_WIDTH,
  SHELL_SHORT_MAX_HEIGHT,
  useShellLayout,
} from '../app-shell-layout';
import { LIST_STATE_SCRIPT, SERVED_OPEN_LIST_CLASS, ServedListRow } from '../ServedListRow';

/** The frame as `WebAppShell` and the Code pages build it, without their data. */
const seen: string[] = [];
function Frame() {
  const { served, sidebarMode } = useShellLayout();
  const collapsed = useUIStore((state) => state.sidebarCollapsed);
  const folded = sidebarMode === 'drawer' || collapsed;
  seen.push(`${served ? 'served' : 'measured'} ${folded ? 'folded' : 'open'}`);
  return (
    <div>
      {served && <ServedListRow />}
      <nav className={served ? SERVED_OPEN_LIST_CLASS : ''}>{folded ? 'folded' : 'open'}</nav>
    </div>
  );
}

function setWindow(width: number, height: number) {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
}

afterEach(() => {
  vi.unstubAllGlobals();
  seen.length = 0;
  useUIStore.getState().reset();
  localStorage.clear();
  document.documentElement.removeAttribute('data-list-folded');
  document.documentElement.removeAttribute('style');
  document.body.replaceChildren();
});

describe('the list in the page the server sends', () => {
  it('is there open and folded, and becomes the one that fits before the app paints', async () => {
    setWindow(390, 844);
    const page = document.createElement('div');
    page.innerHTML = renderToString(<Frame />);
    document.body.append(page);
    expect(page.querySelector('.served-folded-list [aria-label="Open list"]')).not.toBeNull();
    expect(page.querySelector(`.${SERVED_OPEN_LIST_CLASS}`)).not.toBeNull();

    seen.length = 0;
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(page, <Frame />, { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
    expect(page.innerHTML).toBe('<div><nav class="">folded</nav></div>');
    expect(seen).toEqual(['served open', 'measured folded']);
  });

  it('is never drawn twice on a page reached inside the app', () => {
    setWindow(390, 844);
    render(<Frame />);
    expect(seen).toEqual(['measured folded']);
  });

  it('is folded and as wide as this browser remembers, by a script that runs before the paint', () => {
    const root = document.documentElement;
    const run = () => runInNewContext(LIST_STATE_SCRIPT, { document, localStorage, window });
    run();
    expect(root.hasAttribute('data-list-folded')).toBe(false);

    useUIStore.getState().setSidebarWidth(310);
    run();
    expect(root.style.getPropertyValue('--agi-list-width')).toBe('310px');
    expect(root.hasAttribute('data-list-folded')).toBe(false);

    useUIStore.getState().setSidebarCollapsed(true);
    run();
    expect(root.hasAttribute('data-list-folded')).toBe(true);
  });

  // `html` makes the rule outrank the class of a list that sets its own display, as in Code.
  it('changes its form at the widths the app uses', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    const media =
      /@media ([^{]+)\{\s*\.served-folded-list \{\s*display: contents;\s*\}\s*html \.served-open-list \{\s*display: none;/u;
    expect(media.exec(css)?.[1]?.trim()).toBe(
      `(width < ${SHELL_LIST_MIN_WIDTH}px), (width < ${SHELL_REGULAR_MIN_WIDTH}px) and (height <= ${SHELL_SHORT_MAX_HEIGHT}px)`,
    );
  });

  // jsdom draws nothing, so this holds that the rules reach the elements of the served page.
  it('keeps the room for the folded buttons before the app has measured the window', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8').replace(
      /\/\*[\s\S]*?\*\//gu,
      '',
    );
    const page = document.createElement('div');
    page.innerHTML =
      '<div class="served-folded-list"></div><nav class="served-open-list"></nav>' +
      '<div><div data-shell-first-row=""></div><header data-window-edge=""></header></div>';
    document.body.append(page);
    const spacer = page.querySelector('[data-shell-first-row]')!;
    const header = page.querySelector('[data-window-edge]')!;
    const reaching = (source: string, element: Element, declaration: string) =>
      [...source.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].some(
        ([, selector, body]) =>
          body!.includes(declaration) &&
          selector!.includes('served-folded-list') &&
          element.matches(selector!.trim()),
      );
    const narrow = /@media \(width < 900px\)[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/u.exec(css)![1]!;
    const wide = css.replace(narrow, '');

    expect(reaching(narrow, spacer, 'height: 2.75rem')).toBe(true);
    expect(reaching(narrow, header, 'padding-inline-start')).toBe(true);
    expect(reaching(wide, spacer, 'height: 2.75rem')).toBe(false);

    document.documentElement.setAttribute('data-list-folded', '');
    expect(reaching(wide, spacer, 'height: 2.75rem')).toBe(true);
    expect(reaching(wide, header, 'padding-inline-start')).toBe(true);
  });

  it.each([
    'shared/components/layout/WebAppShell.tsx',
    'features/code/CloudCodePage.tsx',
    'features/code/components/CodeLoadingFrame.tsx',
  ])('is there in both forms in every frame the server draws: %s', (file) => {
    const source = readFileSync(join(process.cwd(), file), 'utf8');
    expect(source).toContain('<ServedListRow />');
    expect(source).toMatch(/served (&&|\?) SERVED_OPEN_LIST_CLASS/u);
  });
});
