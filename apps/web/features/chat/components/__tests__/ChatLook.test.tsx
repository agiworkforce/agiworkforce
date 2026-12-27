import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { SessionItem } from '@agiworkforce/ui';
import { describe, expect, it, vi } from 'vitest';
import { ChatFailureNotice } from '../ChatFailureNotice';
import { ConversationTitleMenu } from '../ConversationTitleMenu';

const REPO = resolve(import.meta.dirname, '../../../../../..');
const read = (path: string) => readFileSync(resolve(REPO, path), 'utf8');
const chat = (path: string) => read(`apps/web/features/chat/${path}`);

describe('one line across the list, the chat and the panel beside it', () => {
  it('gives the tabs of the side panel the height and line of the chat header', () => {
    const row = /flex h-11 shrink-0 items-center[^"']*/;
    expect(chat('components/side-panel/SidePanel.tsx').match(row)?.[0]).toContain(
      'border-b border-[var(--chat-border)]',
    );
    expect(chat('pages/WebChatPage.tsx')).toMatch(
      /flex h-11 shrink-0 items-center[^']*',\s*hasMessages && 'border-b border-\[var\(--chat-border\)\]'/,
    );
  });

  it('draws the message box with the soft line of everything else', () => {
    const card = chat('components/Composer/message-box.ts').match(/'chat-composer-focus [^']*'/);
    expect(card?.[0]).toContain('border-[var(--chat-border)]');
  });

  it('gives the list one grey without a tint in light', () => {
    const chatCss = read('packages/ui/design-tokens/src/chat.css');
    const [, value] = chatCss.match(/--chat-sidebar-bg: #([0-9a-f]{6});/)!;
    const [red, green, blue] = [0, 2, 4].map((at) => parseInt(value!.slice(at, at + 2), 16));
    expect(Math.max(red!, green!, blue!) - Math.min(red!, green!, blue!)).toBeLessThanOrEqual(1);
  });
});

describe('one family of icons and corners', () => {
  it('draws the icons of the other set with the line of our own, except on the public site', () => {
    expect(read('packages/ui/design-tokens/src/chat.css')).toMatch(
      /svg\.lucide\[stroke-width='2'\]:not\(\[data-site\] \*\) \{\s*stroke-width: 1\.5;/,
    );
  });

  it('draws the card of an artifact with the corner and the line of the card of a file', () => {
    const box = 'rounded-lg border border-[var(--chat-border)]';
    expect(read('packages/ui/unified-chat/src/components/DownloadCard.tsx')).toContain(box);
    for (const name of ['ArtifactCard', 'InlineArtifactCards', 'InlineInteractiveArtifact']) {
      const source = chat(`components/artifacts/${name}.tsx`);
      expect(source, name).toContain(box);
      expect(source, name).not.toMatch(/rounded-(xl|2xl)|--chat-border-strong/);
    }
  });

  it('gives a chat that cannot be shown the main button of the app, in ink', () => {
    render(<ChatFailureNotice error={new Error('bad markdown')} onRetry={vi.fn()} />);
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(retry).toHaveClass('bg-primary', 'text-primary-foreground', 'rounded-md');
    expect(retry).not.toHaveAttribute('style');
    const back = screen.getByRole('link', { name: 'Back to chat' });
    expect(back).toHaveAttribute('href', '/chat');
    expect(back).toHaveClass('border', 'rounded-md');
  });

  it('gives buttons, tabs, rows and fields one corner, and menus and cards the other', () => {
    const files = [
      'ConversationTitleMenu.tsx',
      'TemporaryChatState.tsx',
      ...['HeaderIconButton', 'Overview', 'PanelRow', 'PanelSearch', 'SidePanel'].map(
        (name) => `side-panel/${name}.tsx`,
      ),
    ];
    for (const file of files) {
      const lines = chat(`components/${file}`).split('\n');
      expect(lines.filter((line) => /rounded-(xl|2xl)/.test(line))).toEqual([]);
      for (const line of lines.filter((entry) => entry.includes('rounded-lg'))) {
        expect(line).toMatch(/\bw-(60|56|\[|max)|max-w-60/);
      }
    }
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
    fireEvent.keyDown(screen.getByRole('button', { name: /Conversation options/ }), {
      key: 'Enter',
    });
    const atTitle = names.map((name) => drawn(screen.getByRole('menuitem', { name })));
    expect(atTitle.map(({ icon }) => icon)).toEqual(inList.map(({ icon }) => icon));
    expect(atTitle[2]!.red).toEqual(inList[2]!.red);
    expect(inList[2]!.red).toEqual(['text-danger-text']);
  });
});
