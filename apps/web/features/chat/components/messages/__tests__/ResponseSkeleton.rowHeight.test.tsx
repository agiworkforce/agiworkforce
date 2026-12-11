import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ResponseSkeleton } from '../ResponseSkeleton';

afterEach(() => {
  cleanup();
});

// A --chat-type-*-height token is a unitless line-height multiplier (1.625).
// As a height it is invalid, the row falls back to auto and the three bars
// collapse into one 42px block, which jsdom cannot show. Pin the class that
// gives each row a real length, and refuse the unitless token in a height.
const ROW_HEIGHT_CLASS = 'h-[calc(var(--chat-type-body-size)*var(--chat-type-body-height))]';

const UNITLESS_AS_HEIGHT = [
  /(?<![\w-])(?:min-|max-)?(?:h|size)-\[var\(--chat-type-[\w-]*-height\)\]/,
  /(?<![\w-])(?:min-|max-)?height:\s*var\(--chat-type-[\w-]*-height\)/,
  /\[(?:min-|max-)?height:var\(--chat-type-[\w-]*-height\)\]/,
];

describe('ResponseSkeleton row height', () => {
  it('gives each of the three rows one body line as a length, not the unitless token', () => {
    render(<ResponseSkeleton />);
    const rows = Array.from(screen.getByTestId('response-skeleton').children);

    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.classList.contains(ROW_HEIGHT_CLASS)).toBe(true);
    }
  });

  it('never uses a unitless chat type height token as a height anywhere in the web app or shared UI', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const webRoot = path.resolve(here, '../../../../..');
    const roots = [
      path.join(webRoot, 'features'),
      path.join(webRoot, 'shared'),
      path.join(webRoot, 'app'),
      path.resolve(webRoot, '../../packages/ui/ui/src'),
      path.resolve(webRoot, '../../packages/ui/unified-chat/src'),
    ];
    const offenders: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
          const source = fs.readFileSync(full, 'utf8');
          if (UNITLESS_AS_HEIGHT.some((pattern) => pattern.test(source))) {
            offenders.push(path.relative(webRoot, full));
          }
        }
      }
    };
    for (const root of roots) if (fs.existsSync(root)) walk(root);

    expect(offenders).toEqual([]);
  });
});
