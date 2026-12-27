import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  resolveShellLayout,
  SHELL_LIST_MIN_WIDTH,
  SHELL_REGULAR_MIN_WIDTH,
  SHELL_SHORT_MAX_HEIGHT,
  SHELL_TABLET_MIN_WIDTH,
} from '../app-shell-layout';

describe('resolveShellLayout', () => {
  it('gives a phone the header trigger and the modal drawer', () => {
    expect(resolveShellLayout({ width: 390, height: 844 })).toEqual({
      tier: 'compact',
      orientation: 'portrait',
      sidebarMode: 'drawer',
    });
  });

  it('gives a phone in landscape the drawer, not the tablet sidebar', () => {
    expect(resolveShellLayout({ width: 844, height: 390 })).toEqual({
      tier: 'compact',
      orientation: 'landscape',
      sidebarMode: 'drawer',
    });
    expect(resolveShellLayout({ width: 932, height: SHELL_SHORT_MAX_HEIGHT + 1 }).sidebarMode).toBe(
      'persistent',
    );
    expect(resolveShellLayout({ width: 1280, height: 480 }).sidebarMode).toBe('persistent');
  });

  it('gives a tablet in portrait its own tier, with the list over the page', () => {
    expect(resolveShellLayout({ width: 834, height: 1112 })).toEqual({
      tier: 'tablet',
      orientation: 'portrait',
      sidebarMode: 'drawer',
    });
  });

  it('splits the same tablet on rotation', () => {
    const portrait = resolveShellLayout({ width: 820, height: 1180 });
    const landscape = resolveShellLayout({ width: 1180, height: 820 });

    expect(portrait.orientation).toBe('portrait');
    expect(portrait.sidebarMode).toBe('drawer');
    expect(landscape.orientation).toBe('landscape');
    expect(landscape.sidebarMode).toBe('persistent');
  });

  it('keeps a tablet landscape below the regular width on the tablet tier', () => {
    expect(resolveShellLayout({ width: 1000, height: 640 })).toEqual({
      tier: 'tablet',
      orientation: 'landscape',
      sidebarMode: 'persistent',
    });
  });

  it('treats an iPad split view as the compact shell it is sized like', () => {
    expect(resolveShellLayout({ width: 507, height: 1180 })).toMatchObject({
      tier: 'compact',
      sidebarMode: 'drawer',
    });
    expect(resolveShellLayout({ width: 981, height: 1180 })).toMatchObject({
      tier: 'tablet',
      sidebarMode: 'persistent',
    });
  });

  it('opens the list over the page under 900 wide and beside it from there on', () => {
    const at = (width: number) => resolveShellLayout({ width, height: 700 }).sidebarMode;
    expect([at(SHELL_LIST_MIN_WIDTH - 1), at(SHELL_LIST_MIN_WIDTH)]).toEqual([
      'drawer',
      'persistent',
    ]);
    expect(SHELL_LIST_MIN_WIDTH).toBe(900);
  });

  it('holds the boundaries the breakpoints name', () => {
    expect(resolveShellLayout({ width: SHELL_TABLET_MIN_WIDTH - 1, height: 1024 }).tier).toBe(
      'compact',
    );
    expect(resolveShellLayout({ width: SHELL_TABLET_MIN_WIDTH, height: 1024 }).tier).toBe('tablet');
    expect(resolveShellLayout({ width: SHELL_REGULAR_MIN_WIDTH - 1, height: 768 }).tier).toBe(
      'tablet',
    );
    expect(resolveShellLayout({ width: SHELL_REGULAR_MIN_WIDTH, height: 768 }).tier).toBe(
      'regular',
    );
  });
});

describe('the short-screen rule in CSS', () => {
  const css = readFileSync(
    resolve(import.meta.dirname, '../../../../../../packages/ui/design-tokens/src/tailwind.css'),
    'utf8',
  );
  const media = (variant: string) =>
    new RegExp(String.raw`@custom-variant ${variant} \{\s*@media ([^{]+)\{`).exec(css)?.[1]?.trim();
  const rem = (px: number) => `${px / 16}rem`;
  const short = `(width < ${rem(SHELL_REGULAR_MIN_WIDTH)}) and (height <= ${rem(SHELL_SHORT_MAX_HEIGHT)})`;

  it('uses the width and height the shell uses, so a short desktop window keeps desktop overlays', () => {
    expect(media('short')).toBe(short);
    expect(media('cramped')).toBe(`(width < ${rem(SHELL_TABLET_MIN_WIDTH)}), ${short}`);
    expect(media('roomy')).toBe(
      `(width >= ${rem(SHELL_REGULAR_MIN_WIDTH)}), (width >= ${rem(SHELL_TABLET_MIN_WIDTH)}) and (height > ${rem(SHELL_SHORT_MAX_HEIGHT)})`,
    );
  });
});
