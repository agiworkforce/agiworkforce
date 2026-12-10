import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCT_ROUTE_PREFIXES } from '@agiworkforce/types';
import {
  APP_PAGE_TITLE_METADATA,
  NEW_CHAT_METADATA,
  appPageMetadata,
  conversationDocumentTitle,
} from './conversation-document-title';

describe('in-app tab titles', () => {
  it('titles a chat with its name and the product, and a new chat with the product alone', () => {
    expect(conversationDocumentTitle('Trip plan', true)).toBe('Trip plan · AGI');
    expect(conversationDocumentTitle(null, false)).toBe('AGI');
    expect(NEW_CHAT_METADATA.title).toEqual({ absolute: 'AGI' });
  });

  it('gives every page under the app the same format as a chat', () => {
    expect(APP_PAGE_TITLE_METADATA.title).toEqual({ template: '%s · AGI', default: 'AGI' });
  });

  it('is the metadata the signed-in layouts export, so Library, Study and the workspace console do not inherit the public site format', () => {
    for (const layout of ['app/chat/layout.tsx', 'app/workspace/layout.tsx']) {
      expect(readFileSync(path.join(process.cwd(), layout), 'utf8')).toMatch(
        /export const metadata = APP_PAGE_TITLE_METADATA;/u,
      );
    }
  });

  it('titles a signed-in page outside those layouts the same way', () => {
    expect(appPageMetadata('Upgrade').title).toEqual({ absolute: 'Upgrade · AGI' });
    expect(readFileSync(path.join(process.cwd(), 'app/upgrade/page.tsx'), 'utf8')).toMatch(
      /export const metadata = appPageMetadata\('Upgrade'\);/u,
    );
  });

  it('gives a page that shares a segment with a templated layout an absolute title, because the template never reaches it', () => {
    const appDir = path.join(process.cwd(), 'app');
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(dir, entry.name));
      }
      const layout = path.join(dir, 'layout.tsx');
      const page = path.join(dir, 'page.tsx');
      if (
        existsSync(layout) &&
        existsSync(page) &&
        /APP_PAGE_TITLE_METADATA/u.test(readFileSync(layout, 'utf8'))
      ) {
        pages.push(page);
      }
    };
    walk(appDir);

    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const source = readFileSync(page, 'utf8');
      const titled = /\btitle\s*:/u.test(source) || /\bmetadata\b/u.test(source);
      if (!titled) continue;
      expect(source, page).toMatch(/appPageMetadata\(|NEW_CHAT_METADATA|absolute:/u);
    }
  });

  it('titles every signed-in page outside the chat and workspace layouts in the in-app format', () => {
    const signedInPages = [
      'app/workspace/page.tsx',
      'app/upgrade/page.tsx',
      'app/upgrade/[plan]/page.tsx',
      'app/tasks/page.tsx',
      'app/welcome/layout.tsx',
      'app/billing/layout.tsx',
      'app/billing/invoices/page.tsx',
      'app/settings/ads/page.tsx',
      'app/quick-ask/dictate/page.tsx',
    ];
    for (const file of signedInPages) {
      expect(readFileSync(path.join(process.cwd(), file), 'utf8'), file).toMatch(
        /appPageMetadata\(/u,
      );
    }
  });

  it('titles every signed-in route in the product prefixes in the in-app format, so a page nobody listed cannot keep the public one', () => {
    const appDir = path.join(process.cwd(), 'app');
    const ownTitle =
      /appPageMetadata\(|conversationMetadata\(|NEW_CHAT_METADATA|APP_PAGE_TITLE_METADATA|\babsolute\s*:/u;
    const declaresTitle = /\btitle\s*:|\bgenerateMetadata\b|\bexport const metadata\b/u;
    const template = /APP_PAGE_TITLE_METADATA/u;

    const underTemplatedLayout = (file: string): boolean => {
      let dir = path.dirname(path.dirname(file));
      while (dir.startsWith(appDir) && dir !== path.dirname(appDir)) {
        const layout = path.join(dir, 'layout.tsx');
        if (existsSync(layout) && template.test(readFileSync(layout, 'utf8'))) return true;
        if (dir === appDir) break;
        dir = path.dirname(dir);
      }
      return false;
    };

    const checked: string[] = [];
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name === 'page.tsx' || entry.name === 'layout.tsx') {
          const source = readFileSync(full, 'utf8');
          if (!declaresTitle.test(source)) continue;
          checked.push(path.relative(appDir, full));
          if (!ownTitle.test(source) && !underTemplatedLayout(full)) {
            offenders.push(path.relative(appDir, full));
          }
        }
      }
    };
    for (const prefix of PRODUCT_ROUTE_PREFIXES) {
      const dir = path.join(appDir, prefix.slice(1));
      if (existsSync(dir)) walk(dir);
    }

    expect(checked.length).toBeGreaterThan(20);
    expect(checked).toEqual(expect.arrayContaining(['models/page.tsx', 'developers/page.tsx']));
    expect(offenders).toEqual([]);
  });
});
