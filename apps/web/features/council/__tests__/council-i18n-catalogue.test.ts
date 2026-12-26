import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { publicCouncilRoles } from '@/lib/council/roles';
import { COUNCIL_STARTERS } from '@agiworkforce/cloud-contracts';

import { roleName, starterName } from '../lib/council-copy';

const WEB = path.resolve(__dirname, '../../..');
const FEATURE = path.join(WEB, 'features/council');
/** The phone reads the same catalogue, and only it asks for these. */
const PHONE_KEYS = new Set([
  'council.setup.editOnWeb',
  'council.outgrown.title',
  'council.outgrown.description',
  'council.outgrown.confirm',
]);
const english = JSON.parse(
  readFileSync(path.join(WEB, '../../packages/ui/i18n/locales/en/chat.json'), 'utf8'),
) as { council: unknown };
const SOURCES = [
  ...readdirSync(FEATURE, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !file.includes('__tests__'))
    .map((file) => path.join(FEATURE, file)),
  path.join(WEB, 'features/chat/components/Composer/ComposerPlusMenu.tsx'),
  path.join(WEB, 'features/chat/components/Composer/ChatComposerNew.tsx'),
  path.join(WEB, 'features/chat/pages/WebChatPage.tsx'),
];

function flatten(value: unknown, prefix: string): string[] {
  return typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, child]) => flatten(child, `${prefix}.${key}`))
    : [prefix];
}

const catalogue = new Set(flatten(english.council, 'council'));
const usedKeys = new Set(
  SOURCES.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/'(?:chat:)?(council\.[\w.]+)'/g)].map(
      (match) => match[1]!,
    ),
  ),
);

describe('the council catalogue', () => {
  it('has every key the interface asks for', () => {
    expect(usedKeys.size).toBeGreaterThan(200);
    const missing = [...usedKeys].filter(
      (key) => !catalogue.has(key) && !catalogue.has(`${key}_other`),
    );
    expect(missing).toEqual([]);
  });

  it('keeps no key nobody asks for', () => {
    const unused = [...catalogue].filter(
      (key) =>
        !usedKeys.has(key) &&
        !usedKeys.has(key.replace(/_(one|other)$/, '')) &&
        !PHONE_KEYS.has(key),
    );
    expect(unused).toEqual([]);
  });

  it('knows every role and ready-made council the server offers', () => {
    const asked: string[] = [];
    const t = (key: string, english: string) => {
      asked.push(key);
      return english;
    };
    const roles = publicCouncilRoles();
    for (const role of roles) roleName(t, role.id, role.label);
    for (const starter of COUNCIL_STARTERS) starterName(t, starter.id, starter.name);
    expect(asked).toHaveLength(roles.length + COUNCIL_STARTERS.length);
    expect(asked.filter((key) => !catalogue.has(key))).toEqual([]);
  });
});
