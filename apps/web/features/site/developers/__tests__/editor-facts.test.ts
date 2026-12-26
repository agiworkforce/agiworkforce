import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement, type ReactNode } from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { RUN_FRAMES } from '../code/RunFrames';
import { SLASH_SCENES } from '../vscode/SlashScenes';

vi.mock('@/features/site/components/Window', () => ({
  Window: ({ children }: { children: ReactNode }) => createElement('div', null, children),
}));

const WEB = path.resolve(__dirname, '../../../..');
const EXTENSION = path.resolve(WEB, '../extension-vscode');
const manifest = JSON.parse(readFileSync(path.join(EXTENSION, 'package.json'), 'utf8')) as {
  contributes: {
    commands: { title: string }[];
    chatParticipants: { commands: { name: string }[] }[];
  };
};
const titles = manifest.contributes.commands.map((command) => command.title);

const strings = JSON.parse(
  readFileSync(path.resolve(WEB, '../../packages/ui/i18n/locales/en/vscode.json'), 'utf8'),
) as Record<string, string>;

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

  it('draws the chat panel with the words the extension shows', () => {
    const { container } = render(RUN_FRAMES.find(({ id }) => id === 'editor')!.scene);
    const words = (part: string) => container.querySelector(part)?.textContent;
    expect(words('.agi-app-approval-title')).toBe(
      strings['webview.approval.editFile']!.replace('{name}', 'greet.ts'),
    );
    expect(words('.agi-app-approval-file')).toBe('src+1');
    expect(words('.agi-app-approval-actions')).toBe(
      `${strings['webview.approval.allow']}${strings['webview.approval.deny']}`,
    );
    expect(words('.agi-app-view-placeholder')).toBe(strings['webview.approval.typeInstead']);
    expect(words('.agi-app-code-tabs')).toBe(
      strings['editorChange.proposedTitle']!.replace('{file}', 'greet.ts'),
    );
  });

  it('labels the diff actions as the extension does', () => {
    const provider = readFileSync(
      path.join(EXTENSION, 'src/providers/diffDecorationProvider.ts'),
      'utf8',
    );
    const review = readFileSync(path.join(__dirname, '../vscode/DiffReview.tsx'), 'utf8')
      .split('\n')
      .map((line) => line.trim());
    for (const key of ['accept', 'reject', 'acceptAll', 'rejectAll']) {
      expect(provider).toContain(`title: t('editorChange.${key}'`);
      const label = strings[`editorChange.${key}`]!.replace('{count}', '{open}');
      expect(review).toContain(label);
    }
    expect(review.join(' ')).toContain(
      strings['editorChange.countsShowChange']!.replace(
        '{counts}',
        '+${part.after.length} \\u2212${part.before.length}',
      ),
    );
    for (const command of ['Accept Diff', 'Reject Diff']) {
      expect(titles).toContain(command);
      expect(review).toContain(`aria-label="${command}"`);
    }
    expect(titles).toContain(`${PRODUCT_NAMES.code}: Restore Discarded Changes`);
  });
});
