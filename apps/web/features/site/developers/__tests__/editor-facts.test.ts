import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { SLASH_SCENES } from '../vscode/slash-scenes';

const WEB = path.resolve(__dirname, '../../../..');
const EXTENSION = path.resolve(WEB, '../extension-vscode');
const manifest = JSON.parse(readFileSync(path.join(EXTENSION, 'package.json'), 'utf8')) as {
  contributes: {
    commands: { title: string }[];
    chatParticipants: { commands: { name: string }[] }[];
  };
};
const titles = manifest.contributes.commands.map((command) => command.title);

describe('what the editor pages show of the extension', () => {
  it('has a scene for every command the chat participant declares, and no other', () => {
    const declared = manifest.contributes.chatParticipants[0]!.commands.map(
      (command) => `/${command.name}`,
    );
    expect(Object.keys(SLASH_SCENES)).toEqual(declared);
  });

  it('lists command palette entries by their real titles', () => {
    const page = readFileSync(path.join(WEB, 'app/vscode-extension/page.tsx'), 'utf8');
    const listed = [...page.matchAll(/<li>\{PRODUCT_NAMES\.code\}(: [^<]+)<\/li>/gu)].map(
      (entry) => `${PRODUCT_NAMES.code}${entry[1]}`,
    );
    expect(listed.length).toBeGreaterThan(0);
    for (const title of listed) expect(titles).toContain(title);
  });

  it('labels the diff actions as the extension does', () => {
    const provider = readFileSync(
      path.join(EXTENSION, 'src/providers/diffDecorationProvider.ts'),
      'utf8',
    );
    const review = readFileSync(path.join(__dirname, '../vscode/DiffReview.tsx'), 'utf8');
    for (const label of ['Accept', 'Reject', 'Accept All in File', 'Reject All in File']) {
      expect(provider).toContain(`) ${label}'`);
      expect(review).toContain(label);
    }
    expect(titles).toContain(`${PRODUCT_NAMES.code}: Restore Discarded Changes`);
  });
});
