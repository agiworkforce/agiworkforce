import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type MermaidDiagramModule = typeof import('../MermaidDiagram');
type HighlightedCodeModule = typeof import('../HighlightedCode');

vi.mock('../MermaidDiagram', async (importOriginal) => ({
  ...(await importOriginal<MermaidDiagramModule>()),
  MermaidDiagram: ({ source }: { source: string }) => <pre>{source}</pre>,
}));

vi.mock('../HighlightedCode', async (importOriginal) => ({
  ...(await importOriginal<HighlightedCodeModule>()),
  HighlightedCode: ({ code }: { code: string }) => <code>{code}</code>,
}));

const { MarkdownContent } = await import('../MarkdownContent');
const { promoteProseEmailDraft } = await import('../richBlocks');
const { WritingLineageContext, buildWritingLineage } = await import('../writingLineage');

const EMAIL_FENCE = [
  'Here is a draft:',
  '',
  '```email',
  'To: jane@example.com',
  'Subject: Thursday review',
  '',
  'Hi Jane,',
  '',
  'Can we move the review to Thursday?',
  '',
  'Thanks,',
  'Sam',
  '```',
].join('\n');

const WRITING_FENCE = [
  '```writing',
  '## Launch note',
  '',
  'We are **live** today.',
  '',
  '- Faster replies',
  '- Any model',
  '```',
].join('\n');

const writeText = vi.fn();

beforeEach(() => {
  writeText.mockReset();
  writeText.mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

function answerLabels(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('strong'))
    .filter((node) => !node.closest('[data-rich-block]'))
    .map((node) => node.textContent ?? '');
}

function bodyText(card: HTMLElement): string {
  const body = card.querySelector<HTMLElement>('[data-email-body]');
  if (!body) throw new Error('email body is not in its read view');
  return Array.from(body.querySelectorAll('p'))
    .map((paragraph) => paragraph.textContent ?? '')
    .join('\n\n');
}

function emailCard(container: HTMLElement): HTMLElement {
  const card = container.querySelector<HTMLElement>('[data-rich-block="email"]');
  if (!card) throw new Error('email card not rendered');
  return card;
}

describe('email blocks', () => {
  it('reads as an email: subject as the title, a To row, and three named actions', () => {
    const { container } = render(
      <MarkdownContent content={'```email\nSubject: Notes\n\nBody.\n```'} />,
    );
    const card = emailCard(container);
    expect(card.className).toContain('bg-[var(--chat-surface-elevated)]');
    expect(card.className).toContain('rounded-[var(--chat-radius-2xl)]');
    const header = card.querySelector<HTMLElement>('[data-rich-block-header]')!;
    expect(within(header).getByRole('heading', { level: 3 }).textContent).toBe('Notes');
    expect(within(header).queryByText('Email')).toBeNull();
    expect(within(card).getByLabelText('To')).toHaveProperty('value', '');
    expect(within(header).getByRole('button', { name: 'Copy email' }).getAttribute('title')).toBe(
      'Copy email',
    );
    expect(within(header).getByRole('button', { name: 'Edit email' })).toBeTruthy();
    expect(within(header).getByRole('link', { name: 'Open in mail app' }).className).toContain(
      'rounded-full',
    );
    expect(within(card).queryByRole('button', { name: /send/i })).toBeNull();
  });

  it('can collapse empty optional recipients without creating an edit', () => {
    const { container } = render(
      <MarkdownContent content={'```email\nCc:\nSubject: Notes\n\nBody.\n```'} />,
    );
    const card = emailCard(container);
    const edit = within(card).getByRole('button', { name: 'Edit email' });
    fireEvent.click(edit);
    expect(within(card).getByLabelText('Cc')).toBeTruthy();
    fireEvent.click(edit);
    expect(within(card).queryByLabelText('Cc')).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('keeps empty optional recipients quiet and reveals editable fields on demand', async () => {
    const { container } = render(
      <MarkdownContent content={'```email\nTo:\nCc:\nBcc:\nSubject: Notes\n\nDraft body.\n```'} />,
    );
    const card = emailCard(container);
    expect(within(card).getByLabelText('To')).toHaveProperty('value', '');
    expect(within(card).queryByLabelText('Cc')).toBeNull();
    expect(within(card).queryByLabelText('Bcc')).toBeNull();
    expect(within(card).getByLabelText('Subject').tagName).toBe('TEXTAREA');

    fireEvent.click(within(card).getByRole('button', { name: 'Edit email' }));
    expect(document.activeElement).toBe(within(card).getByLabelText('Subject'));
    expect(within(card).getByLabelText('Cc')).toHaveProperty('value', '');
    expect(within(card).getByLabelText('Bcc')).toHaveProperty('value', '');
    fireEvent.change(within(card).getByLabelText('To'), {
      target: { value: 'reviewer@example.com' },
    });
    await act(async () =>
      fireEvent.click(within(card).getByRole('button', { name: 'Copy email' })),
    );
    expect(writeText).toHaveBeenCalledWith(
      'To: reviewer@example.com\nSubject: Notes\n\nDraft body.',
    );
  });

  it('keeps a focused recipient available when its value is cleared', () => {
    const { container } = render(<MarkdownContent content={EMAIL_FENCE} />);
    const card = emailCard(container);
    const recipient = within(card).getByLabelText('To');
    act(() => recipient.focus());
    fireEvent.change(recipient, { target: { value: '' } });
    expect(document.activeElement).toBe(recipient);
    expect(within(card).getByLabelText('To')).toBe(recipient);
  });

  it('retains the existing single-line header contract with a textarea subject', async () => {
    const { container } = render(<MarkdownContent content={EMAIL_FENCE} />);
    const card = emailCard(container);
    const subject = within(card).getByLabelText('Subject');
    fireEvent.change(subject, { target: { value: 'Quarterly\nreview' } });
    expect(subject).toHaveProperty('value', 'Quarterlyreview');
    await act(async () =>
      fireEvent.click(within(card).getByRole('button', { name: 'Copy email' })),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('Subject: Quarterlyreview\n\nHi Jane,'),
    );
  });

  it('renders the fence as an email card with editable fields, not as code', () => {
    const { container } = render(<MarkdownContent content={EMAIL_FENCE} />);
    const card = emailCard(container);

    expect(container.querySelector('pre')).toBeNull();
    expect(container.querySelector('.code-block-container')).toBeNull();
    expect(within(card).getByLabelText('To')).toHaveProperty('value', 'jane@example.com');
    expect(within(card).getByLabelText('Subject')).toHaveProperty('value', 'Thursday review');
    expect(bodyText(card)).toBe('Hi Jane,\n\nCan we move the review to Thursday?\n\nThanks,\nSam');
    expect(card.querySelectorAll('[data-email-body] p')).toHaveLength(3);
    expect(screen.getByText('Here is a draft:')).toBeTruthy();

    fireEvent.click(within(card).getByRole('button', { name: 'Edit email' }));
    expect(within(card).getByLabelText('Message')).toHaveProperty(
      'value',
      'Hi Jane,\n\nCan we move the review to Thursday?\n\nThanks,\nSam',
    );
  });

  it('copies the edited email as clean plain text', async () => {
    const { container } = render(<MarkdownContent content={EMAIL_FENCE} />);
    const card = emailCard(container);

    fireEvent.change(within(card).getByLabelText('To'), {
      target: { value: 'jane@example.org' },
    });
    fireEvent.change(within(card).getByLabelText('Subject'), {
      target: { value: 'Friday review' },
    });
    await act(async () => {
      fireEvent.click(within(card).getByRole('button', { name: 'Copy email' }));
    });

    expect(writeText).toHaveBeenCalledWith(
      'To: jane@example.org\nSubject: Friday review\n\nHi Jane,\n\nCan we move the review to Thursday?\n\nThanks,\nSam',
    );
    expect(within(card).getByRole('button', { name: 'Email copied' })).toBeTruthy();
  });

  it('opens the mail app with every field encoded and follows edits', () => {
    const { container } = render(<MarkdownContent content={EMAIL_FENCE} />);
    const card = emailCard(container);
    const link = within(card).getByRole('link', { name: 'Open in mail app' });

    expect(link.getAttribute('href')).toBe(
      'mailto:jane%40example.com?subject=Thursday%20review&body=Hi%20Jane%2C%0D%0A%0D%0ACan%20we%20move%20the%20review%20to%20Thursday%3F%0D%0A%0D%0AThanks%2C%0D%0ASam',
    );

    fireEvent.click(within(card).getByRole('button', { name: 'Edit email' }));
    fireEvent.change(within(card).getByLabelText('Message'), { target: { value: 'Short.' } });
    expect(link.getAttribute('href')).toBe(
      'mailto:jane%40example.com?subject=Thursday%20review&body=Short.',
    );
  });

  it('copies a body too long for a mail link and says so before opening the app', async () => {
    const longBody = 'paragraph '.repeat(400).trim();
    const { container } = render(
      <MarkdownContent
        content={`\`\`\`email\nTo: jane@example.com\nSubject: Notes\n\n${longBody}\n\`\`\``}
      />,
    );
    const card = emailCard(container);
    const link = within(card).getByRole('link', { name: 'Open in mail app' });
    expect(link.getAttribute('href')).toBe('mailto:jane%40example.com?subject=Notes');

    await act(async () => {
      fireEvent.click(link);
    });

    expect(writeText).toHaveBeenCalledWith(longBody);
    expect(within(card).getByRole('status').textContent).toContain(
      'Too long for a mail link, so it was copied. Paste it into your email.',
    );
  });

  it('does not open the mail app when copying a long body fails, and says to try again', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    const longBody = 'paragraph '.repeat(400).trim();
    const { container } = render(
      <MarkdownContent
        content={`\`\`\`email\nTo: jane@example.com\nSubject: Notes\n\n${longBody}\n\`\`\``}
      />,
    );
    const card = emailCard(container);
    const before = window.location.href;

    await act(async () => {
      fireEvent.click(within(card).getByRole('link', { name: 'Open in mail app' }));
    });

    expect(window.location.href).toBe(before);
    const status = within(card).getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('Try again');
  });

  it('offers no Send action, because no surface can send email from a card yet', () => {
    const { container } = render(<MarkdownContent content={EMAIL_FENCE} />);
    const card = emailCard(container);
    expect(within(card).queryByRole('button', { name: /send/i })).toBeNull();
    expect(within(card).getByRole('button', { name: 'Copy email' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Edit email' })).toBeTruthy();
  });

  it('renders several fences as separate cards', () => {
    const second = EMAIL_FENCE.replace('jane@example.com', 'bob@example.com');
    const { container } = render(<MarkdownContent content={`${EMAIL_FENCE}\n\n${second}`} />);
    const cards = container.querySelectorAll('[data-rich-block="email"]');
    expect(cards).toHaveLength(2);
    expect(within(cards[1] as HTMLElement).getByLabelText('To')).toHaveProperty(
      'value',
      'bob@example.com',
    );
  });

  it('holds the fields read-only and hides the actions while the fence streams', () => {
    const { container } = render(
      <MarkdownContent content={'```email\nTo: jane@example.com\nSubject: Thu'} isStreaming />,
    );
    const card = emailCard(container);
    expect(within(card).getByLabelText('Subject')).toHaveProperty('readOnly', true);
    expect(within(card).queryAllByRole('button')).toHaveLength(0);
    expect(within(card).queryByRole('link')).toBeNull();
  });

  it('falls back to ordinary markdown when the fence is not an email', () => {
    const { container } = render(
      <MarkdownContent content={'```email\nHi Jane,\n\n**See** you Thursday.\n```'} />,
    );
    expect(container.querySelector('[data-rich-block]')).toBeNull();
    expect(container.querySelector('pre')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('See');
  });
});

describe('two prose drafts in one answer', () => {
  const answer = [
    '**Formal**',
    '**Subject: Request for a 12-Month Lease Renewal**',
    '',
    "Dear [Landlord's Name],",
    '',
    'I would like to renew my lease for another 12 months.',
    '',
    'Thank you,',
    '[Your Name]',
    '',
    '**Friendly**',
    '**Subject: Can I renew my lease for another year?**',
    '',
    "Hi [Landlord's Name],",
    '',
    "I've enjoyed living here and would love to stay.",
    '',
    'Thanks!',
    '[Your Name]',
  ].join('\n');

  it('renders a labelled card for each draft with its actions first and no empty row', () => {
    const { container } = render(<MarkdownContent content={promoteProseEmailDraft(answer)} />);
    const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-rich-block="email"]'));
    expect(cards).toHaveLength(2);

    expect(answerLabels(container)).toEqual(['Formal', 'Friendly']);
    expect(
      Array.from(container.querySelectorAll('h1, h2, h3, h4')).filter(
        (node) => !node.closest('[data-rich-block]'),
      ),
    ).toHaveLength(0);

    for (const card of cards) {
      const header = card.firstElementChild as HTMLElement;
      expect(header.hasAttribute('data-rich-block-header')).toBe(true);
      expect(header.className).not.toContain('sticky');
      const fields = Array.from(card.querySelectorAll<HTMLTextAreaElement>('textarea'));
      expect(fields.every((field) => field.value.trim() !== '')).toBe(true);
      expect(within(card).getByRole('button', { name: 'Edit email' })).toBeTruthy();
      expect(within(card).getByRole('button', { name: 'Copy email' })).toBeTruthy();
      expect(within(card).getByRole('link', { name: 'Open in mail app' })).toBeTruthy();
    }
    expect(bodyText(cards[1]!)).toBe(
      "Hi [Landlord's Name],\n\nI've enjoyed living here and would love to stay.\n\nThanks!\n[Your Name]",
    );
  });
});

describe('a stored two-draft answer with a three-line signature', () => {
  const stored = readFileSync(resolve(__dirname, '../__fixtures__/two-email-drafts.txt'), 'utf8');

  it('renders both drafts as cards under their labels and leaves no draft text outside', () => {
    const { container } = render(<MarkdownContent content={promoteProseEmailDraft(stored)} />);
    const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-rich-block="email"]'));
    expect(cards).toHaveLength(2);

    expect(within(cards[0]!).getByLabelText('Subject')).toHaveProperty(
      'value',
      'Request to Renew Lease at [Property Address]',
    );
    expect(within(cards[1]!).getByLabelText('Subject')).toHaveProperty(
      'value',
      'Renewing my lease for another year',
    );
    const formal = bodyText(cards[0]!);
    expect(formal.startsWith("Dear [Landlord's Name],")).toBe(true);
    expect(
      formal.endsWith(
        'Yours sincerely,\n[Your Name]\n[Unit Number, if applicable]\n[Phone Number]',
      ),
    ).toBe(true);
    const friendly = bodyText(cards[1]!);
    expect(friendly.startsWith("Hi [Landlord's Name],")).toBe(true);
    expect(friendly.endsWith('Best,\n[Your Name]\n[Phone Number]')).toBe(true);

    expect(answerLabels(container)).toEqual(['Formal version', 'Friendly version']);
    const headings = Array.from(container.querySelectorAll('strong')).filter(
      (node) => !node.closest('[data-rich-block]'),
    );
    headings.forEach((heading, index) => {
      expect(
        heading.compareDocumentPosition(cards[index]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    const outside = Array.from(container.querySelectorAll('p'))
      .filter((node) => !node.closest('[data-rich-block]'))
      .map((node) => node.textContent ?? '');
    expect(outside).toEqual([
      'Here are two versions you can adapt. Replace the bracketed parts with your details.',
      'Formal version',
      'Friendly version',
    ]);
  });
});

describe('writing block editing', () => {
  const editInline = () => {
    const persist = vi.fn();
    const { container } = render(<MarkdownContent content={WRITING_FENCE} onFenceEdit={persist} />);
    const card = container.querySelector<HTMLElement>('[data-rich-block="writing"]')!;
    fireEvent.click(within(card).getByRole('button', { name: 'Edit text' }));
    return { card, persist, editor: within(card).getByRole('textbox') };
  };

  it('leaves edit mode on Escape from the text without a prompt when nothing changed', () => {
    const { card, persist, editor } = editInline();
    fireEvent.keyDown(editor, { key: 'Escape' });
    expect(within(card).queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(persist).not.toHaveBeenCalled();
  });

  it('asks before Escape discards changes, then leaves edit mode on confirm', async () => {
    const { card, editor } = editInline();
    fireEvent.change(editor, { target: { value: 'Changed text.' } });
    fireEvent.keyDown(editor, { key: 'Escape' });
    const prompt = await screen.findByRole('alertdialog');
    expect(card.querySelector('textarea')).toBeTruthy();
    fireEvent.click(within(prompt).getByRole('button', { name: 'Discard changes' }));
    expect(card.querySelector('textarea')).toBeNull();
    expect(card.querySelector('h2')?.textContent).toBe('Launch note');
  });

  it('leaves edit mode on Escape from the Save and Cancel row', () => {
    const { card } = editInline();
    fireEvent.keyDown(within(card).getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
    expect(within(card).queryByRole('textbox')).toBeNull();
  });

  it('keeps Save changes and Cancel out of the pinned header so it cannot cover them', () => {
    const { card } = editInline();
    const header = card.querySelector<HTMLElement>('[data-rich-block-header]')!;
    for (const name of ['Save changes', 'Cancel']) {
      const button = within(card).getByRole('button', { name });
      expect(header.contains(button)).toBe(false);
      expect(
        header.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('sizes the editor to its text instead of a fixed number of rows', () => {
    const { editor } = editInline();
    expect(editor.className).toContain('resize-none');
    expect(editor.className).not.toContain('min-h-48');
    expect((editor as HTMLTextAreaElement).style.height).not.toBe('');
  });
});

describe('writing block versions', () => {
  const FIRST = [
    '```post',
    'Remote teams write things down. Written decisions travel further than hallway chats.',
    '',
    'Start a living handbook. Log every decision with its reasoning.',
    '',
    'Open a blank doc and begin today.',
    '```',
  ].join('\n');
  const SECOND = [
    '```post',
    'Remote teams write things down. Written decisions travel further than hallway chats.',
    '',
    'Start a handbook today and log every decision.',
    '```',
  ].join('\n');

  const renderPair = () => {
    const lineage = buildWritingLineage([FIRST, SECOND]);
    const first = render(
      <WritingLineageContext.Provider value={lineage}>
        <MarkdownContent content={FIRST} />
      </WritingLineageContext.Provider>,
    );
    const second = render(
      <WritingLineageContext.Provider value={lineage}>
        <MarkdownContent content={SECOND} />
      </WritingLineageContext.Provider>,
    );
    return { first, second };
  };

  it('folds the earlier card and turns the revision into version 2 of 2 with a one-line summary', () => {
    const { first, second } = renderPair();
    const earlier = first.container.querySelector<HTMLElement>('[data-rich-block="post"]')!;
    expect(earlier.getAttribute('aria-label')).toBe('Post, earlier version');
    expect(within(earlier).getByRole('button', { name: 'Show' })).toBeTruthy();
    expect(earlier.textContent).not.toContain('living handbook');

    const latest = second.container.querySelector<HTMLElement>('[data-rich-block="post"]')!;
    expect(latest.textContent).toContain('Version 2 of 2');
    expect(latest.querySelector('[data-writing-change]')?.textContent).toBe(
      'Updated: 1 of 2 paragraphs changed, 29 to 20 words',
    );
  });

  it('steps back to version 1 read-only and forward again', () => {
    const { second } = renderPair();
    const latest = second.container.querySelector<HTMLElement>('[data-rich-block="post"]')!;
    fireEvent.click(within(latest).getByRole('button', { name: 'Previous version' }));
    expect(latest.textContent).toContain('Version 1 of 2');
    expect(latest.textContent).toContain('living handbook');
    expect(within(latest).queryByRole('button', { name: 'Edit text' })).toBeNull();
    fireEvent.click(within(latest).getByRole('button', { name: 'Next version' }));
    expect(latest.textContent).toContain('Version 2 of 2');
    expect(within(latest).getByRole('button', { name: 'Edit text' })).toBeTruthy();
  });

  it('shows a card with no earlier version exactly as before', () => {
    const { container } = render(<MarkdownContent content={SECOND} />);
    const card = container.querySelector<HTMLElement>('[data-rich-block="post"]')!;
    expect(card.textContent).not.toContain('Version');
    expect(card.querySelector('[data-writing-change]')).toBeNull();
  });
});

describe('writing blocks', () => {
  it('leaves a clean inline editor without a discard prompt or persistence write', () => {
    const persist = vi.fn();
    const { container } = render(<MarkdownContent content={WRITING_FENCE} onFenceEdit={persist} />);
    const card = container.querySelector<HTMLElement>('[data-rich-block="writing"]')!;
    fireEvent.click(within(card).getByRole('button', { name: 'Edit text' }));
    expect(within(card).getByRole('button', { name: 'Save changes' })).toHaveProperty(
      'disabled',
      true,
    );
    fireEvent.click(within(card).getByRole('button', { name: 'Cancel' }));
    expect(within(card).queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(card.querySelector('h2')?.textContent).toBe('Launch note');
    expect(persist).not.toHaveBeenCalled();
  });

  it('renders the text as formatted prose inside a labelled card', () => {
    const { container } = render(<MarkdownContent content={WRITING_FENCE} />);
    const card = container.querySelector<HTMLElement>('[data-rich-block="writing"]');
    expect(card?.getAttribute('aria-label')).toBe('Writing');
    expect(card?.querySelector('h2')?.textContent).toBe('Launch note');
    expect(card?.querySelector('strong')?.textContent).toBe('live');
    expect(card?.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('pre')).toBeNull();
  });

  it('keeps its header sticky so Copy and Expand stay reachable in a long block', () => {
    const { container } = render(<MarkdownContent content={WRITING_FENCE} />);
    const card = container.querySelector<HTMLElement>('[data-rich-block="writing"]');
    const header = card?.querySelector<HTMLElement>('[data-rich-block-header]');
    expect(header?.className).toContain('sticky');
    expect(header?.className).toContain('top-0');
    expect(card?.className).toContain('overflow-clip');
    expect(card?.className).not.toContain('overflow-hidden');
    expect(
      within(header as HTMLElement).getByRole('button', { name: 'Copy this text' }),
    ).toBeTruthy();
    expect(
      within(header as HTMLElement).getByRole('button', { name: 'Open larger to read and edit' }),
    ).toBeTruthy();
  });

  it('copies only the block text, not the rest of the message', async () => {
    const { container } = render(
      <MarkdownContent content={`Intro line.\n\n${WRITING_FENCE}\n\nOutro line.`} />,
    );
    const card = container.querySelector<HTMLElement>('[data-rich-block="writing"]');
    await act(async () => {
      fireEvent.click(within(card as HTMLElement).getByRole('button', { name: 'Copy this text' }));
    });
    expect(writeText).toHaveBeenCalledWith(
      '## Launch note\n\nWe are **live** today.\n\n- Faster replies\n- Any model',
    );
  });

  it('opens a larger editor whose edits the card and Copy then use', async () => {
    const { container } = render(<MarkdownContent content={WRITING_FENCE} />);
    const card = container.querySelector<HTMLElement>('[data-rich-block="writing"]');
    fireEvent.click(
      within(card as HTMLElement).getByRole('button', { name: 'Open larger to read and edit' }),
    );

    const dialog = await screen.findByRole('dialog');
    const editor = within(dialog).getByLabelText('Edit text');
    fireEvent.change(editor, { target: { value: 'Rewritten paragraph.' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Copy this text' }));
    });
    expect(writeText).toHaveBeenCalledWith('Rewritten paragraph.');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close expanded text' }));
    expect(card?.textContent).toContain('Rewritten paragraph.');
  });

  it('shows the card without actions while it streams', () => {
    const { container } = render(
      <MarkdownContent content={'```writing\nFirst line of the dr'} isStreaming />,
    );
    const card = container.querySelector<HTMLElement>('[data-rich-block="writing"]');
    expect(card?.textContent).toContain('First line of the dr');
    expect(within(card as HTMLElement).queryAllByRole('button')).toHaveLength(0);
  });

  it('renders nothing for an empty finished block', () => {
    const { container } = render(<MarkdownContent content={'```writing\n\n```'} />);
    expect(container.querySelector('[data-rich-block]')).toBeNull();
  });
});

describe('ordinary code fences', () => {
  it.each([
    ['labelled', '```python\nprint(1)\n```'],
    ['unlabelled', '```\nprint(1)\n```'],
    ['readonly table source', '| a |\n| --- |\n| 1 | 2 |'],
  ])('render a %s fence as one code block that is not wrapped in a pre', (_name, content) => {
    const { container } = render(<MarkdownContent content={content} />);
    const block = container.querySelector('.code-block-container');
    expect(block).not.toBeNull();
    expect(block?.closest('pre')).toBeNull();
    expect(container.querySelectorAll('pre')).toHaveLength(1);
    expect(container.querySelector('pre pre')).toBeNull();
    expect(container.querySelector('[data-rich-block]')).toBeNull();
  });

  it('keeps a pre around an empty unlabelled fence', () => {
    const { container } = render(<MarkdownContent content={'```\n```'} />);
    expect(container.querySelector('.code-block-container')).toBeNull();
    expect(container.querySelector('pre > code')).not.toBeNull();
  });
});
