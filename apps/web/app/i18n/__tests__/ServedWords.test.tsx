import { act } from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { SkipLinks } from '@shared/components/accessibility/SkipLinks';
import i18n, { startupLanguageSettled } from '../index';

const WEB = join(import.meta.dirname, '../../..');

beforeAll(async () => {
  await startupLanguageSettled;
  await i18n.changeLanguage('en');
});

describe('a page the server drew in English, opened by a person who reads Spanish', () => {
  it('is taken over as it is and then shown in Spanish, in the root of every page', async () => {
    const page = document.createElement('div');
    page.innerHTML = renderToString(<SkipLinks />);
    const link = page.querySelector('a');
    expect(link!.textContent).toBe('Skip to main content');
    await i18n.changeLanguage('es');
    const errors: unknown[] = [];

    await act(async () => {
      hydrateRoot(page, <SkipLinks />, { onRecoverableError: (error) => errors.push(error) });
    });

    expect(errors).toEqual([]);
    expect(page.querySelector('a')).toBe(link);
    expect(link!.textContent).not.toBe('Skip to main content');
  });

  it('reads its words everywhere through the hook that waits for that', () => {
    const files = ['app', 'features', 'shared'].flatMap((part) =>
      readdirSync(join(WEB, part), { recursive: true, encoding: 'utf8' })
        .filter((file) => /(?<!\.test)\.tsx?$/u.test(file))
        .map((file) => join(part, file)),
    );
    const direct = files.filter((file) =>
      /import \{[^}]*\buseTranslation\b[^}]*\} from 'react-i18next'/u.test(
        readFileSync(join(WEB, file), 'utf8'),
      ),
    );
    expect(direct).toEqual([]);
  });
});
