import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import * as desktopRuntime from '../desktop-index';

// The desktop build aliases @agiworkforce/client-runtime to desktop-index.ts
// (apps/desktop/vite.config.ts), so a value the shared chat package imports
// from the runtime but only index.ts exports breaks the desktop web build.
const UNIFIED_CHAT_SRC = join(__dirname, '../../../../ui/unified-chat/src');
const RUNTIME_IMPORT = /import\s+(type\s+)?\{([^}]*)\}\s+from\s+'@agiworkforce\/client-runtime'/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function runtimeValuesImportedByUnifiedChat(): string[] {
  const names = new Set<string>();
  for (const file of sourceFiles(UNIFIED_CHAT_SRC)) {
    for (const match of readFileSync(file, 'utf8').matchAll(RUNTIME_IMPORT)) {
      if (match[1]) continue;
      for (const part of (match[2] ?? '').split(',')) {
        const spec = part.trim();
        if (!spec || spec.startsWith('type ')) continue;
        names.add(spec.split(/\s+as\s+/)[0]!.trim());
      }
    }
  }
  return [...names].sort();
}

describe('desktop entry parity', () => {
  it('exports every runtime value the shared chat package imports', () => {
    const imported = runtimeValuesImportedByUnifiedChat();
    expect(imported.length).toBeGreaterThan(0);
    const missing = imported.filter((name) => !(name in desktopRuntime));
    expect(missing).toEqual([]);
  });
});
