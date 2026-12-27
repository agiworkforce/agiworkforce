import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationTitleMenu } from '@/features/chat/components/ConversationTitleMenu';

const LONG_TITLE =
  'Quarterly planning for the platform migration, the billing rewrite, the mobile release train and the support backlog review';

function classesOf(element: Element | null): string[] {
  return element?.getAttribute('class')?.split(/\s+/) ?? [];
}

function drawTitle(title: string) {
  render(
    <ConversationTitleMenu title={title} projects={[]} onRename={vi.fn()} onDelete={vi.fn()} />,
  );
  return screen.getByText(title, { selector: 'span' });
}

describe('the chat header title', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fades out inside the space it is given rather than pushing the controls off the row', () => {
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300);
    const text = drawTitle(LONG_TITLE);
    const trigger = text.closest('button');

    expect(text.textContent).toBe(LONG_TITLE);
    expect(classesOf(text)).toContain('fade-end');
    expect(classesOf(trigger)).toContain('min-w-0');
    expect(classesOf(trigger?.parentElement ?? null)).toContain('min-w-0');
  });

  it('draws a name that fits in full, with its dots 8 px after it', () => {
    const text = drawTitle('Invoices');

    expect(classesOf(text)).not.toContain('fade-end');
    expect(classesOf(text.closest('button'))).toContain('gap-2');
    expect(text.nextElementSibling?.tagName).toBe('svg');
    expect(classesOf(text.nextElementSibling)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^-m/)]),
    );
  });
});
