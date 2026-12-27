import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { SessionItem } from '@agiworkforce/ui';
import { describe, expect, it, vi } from 'vitest';
import { ConversationTitleMenu } from '../ConversationTitleMenu';

const REPO = resolve(import.meta.dirname, '../../../../../..');
const read = (path: string) => readFileSync(resolve(REPO, path), 'utf8');
const chat = (path: string) => read(`apps/web/features/chat/${path}`);

describe('one line across the list, the chat and the panel beside it', () => {
  it.each([
    'components/artifacts/ArtifactsPanel.tsx',
    'components/research/ResearchPanel.tsx',
    'components/work-session/WorkSessionPanel.tsx',
  ])('%s has a head of the same height and line as the chat', (path) => {
    expect(chat(path)).toMatch(
      /h-12 shrink-0 items-center[^"]*border-\[var\(--chat-border-subtle\)\]/,
    );
  });

  it('draws the message box with the soft line of everything else', () => {
    const card = chat('components/Composer/ChatComposerNew.tsx').match(
      /'chat-composer-focus [^']*'/,
    );
    expect(card?.[0]).toContain('border-[var(--chat-border)]');
  });

  it('gives the list one grey without a tint in light', () => {
    const chatCss = read('packages/ui/design-tokens/src/chat.css');
    const [, value] = chatCss.match(/--chat-sidebar-bg: #([0-9a-f]{6});/)!;
    const [red, green, blue] = [0, 2, 4].map((at) => parseInt(value!.slice(at, at + 2), 16));
    expect(Math.max(red!, green!, blue!) - Math.min(red!, green!, blue!)).toBeLessThanOrEqual(1);
  });
});

describe('the menu of a chat in the list and beside its title', () => {
  const projects = [{ id: 'shop', name: 'Shop' }];

  function drawn(item: HTMLElement) {
    const red = item.className
      .split(/\s+/)
      .filter((name) => /^text-(danger|destructive)/.test(name));
    return { icon: item.querySelector('svg')!.innerHTML, red };
  }

  it('draws Share, Move to project and Delete the same way', () => {
    const list = render(
      <SessionItem
        session={{ id: 'c1', title: 'Invoices', updatedAt: new Date() }}
        isActive={false}
        projects={projects}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onTogglePin={vi.fn()}
        onShare={vi.fn()}
        onMoveToProject={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More options for Invoices' }));
    const names = [/^Share/, /^Move to project/, /^Delete/];
    const inList = names.map((name) => drawn(screen.getByRole('menuitem', { name })));
    list.unmount();

    render(
      <ConversationTitleMenu
        title="Invoices"
        projects={projects}
        projectId={null}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onShare={vi.fn()}
        onMoveToProject={vi.fn()}
      />,
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'Conversation options' }), {
      key: 'Enter',
    });
    const atTitle = names.map((name) => drawn(screen.getByRole('menuitem', { name })));
    expect(atTitle.map(({ icon }) => icon)).toEqual(inList.map(({ icon }) => icon));
    expect(atTitle[2]!.red).toEqual(inList[2]!.red);
    expect(inList[2]!.red).toEqual(['text-danger-text']);
  });
});
