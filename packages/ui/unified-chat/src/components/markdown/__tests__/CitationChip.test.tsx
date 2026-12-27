import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Tooltip from '@radix-ui/react-tooltip';

import { CitationChip } from '../CitationChip';
import type { CitationItem } from '../CitationChip';

beforeEach(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

function renderChip(items: CitationItem[]) {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <CitationChip items={items} />
    </Tooltip.Provider>,
  );
}

const anthropic: CitationItem = {
  index: 1,
  citation: { url: 'https://www.anthropic.com/news/one', title: 'Anthropic ships a model' },
};

const googleBlog: CitationItem = {
  index: 2,
  citation: { url: 'https://blog.google/technology/two', title: 'Google announces a feature' },
};

const xai: CitationItem = {
  index: 3,
  citation: { url: 'https://x.ai/news/three', title: 'x.ai releases an update' },
};

describe('CitationChip: single source', () => {
  it('shows the favicon and the short site name, and names the source for screen readers', () => {
    renderChip([anthropic]);
    const link = screen.getByRole('link', { name: 'Source 1: Anthropic ships a model' });
    expect(link.getAttribute('href')).toBe('https://www.anthropic.com/news/one');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.textContent).toBe('anthropic');
    const icon = link.querySelector('img');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('src')).toBe('/api/favicon?domain=anthropic.com');
    expect(screen.queryByText('+1')).toBeNull();
  });

  it('never loads the icon address a source names for itself', () => {
    const citation = { ...anthropic.citation, favicon: 'https://cdn.example.net/icon.png' };
    renderChip([{ ...anthropic, citation }]);
    expect(screen.getByRole('link').querySelector('img')?.getAttribute('src')).toBe(
      '/api/favicon?domain=anthropic.com',
    );
  });

  it('honours a curated site name over the registrable host', () => {
    renderChip([
      { index: 1, citation: { url: 'https://www.anthropic.com/news/one', siteName: 'Anthropic' } },
    ]);
    const link = screen.getByRole('link');
    expect(link.textContent).toContain('Anthropic');
    expect(link.textContent).not.toContain('anthropic.com');
  });

  it('falls back to a host icon when the favicon image fails to load', () => {
    renderChip([anthropic]);
    const img = screen.getByRole('link').querySelector('img');
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(screen.getByRole('link').querySelector('img')).toBeNull();
    expect(screen.getByRole('link').querySelector('svg')).not.toBeNull();
  });

  it('draws a 16px pill inside the text line and extends its hit area to 24px', () => {
    renderChip([anthropic]);
    const classes = screen.getByRole('link').className.split(/\s+/);
    expect(classes).toContain('h-4');
    expect(classes).toContain('leading-none');
    expect(classes).toContain('align-middle');
    expect(classes).toContain('before:-inset-y-1');
    expect(classes.some((name) => name === 'border' || name.startsWith('border-'))).toBe(false);
    expect(classes.some((name) => /^(my|py|h-[6-9])/.test(name))).toBe(false);
  });

  it('shows the title and host in a popover on focus, without moving focus', async () => {
    renderChip([anthropic]);
    const link = screen.getByRole('link');
    fireEvent.focus(link);
    const card = within(await screen.findByRole('dialog'));
    expect(card.getByText('Anthropic ships a model')).not.toBeNull();
    expect(card.getByText('anthropic.com')).not.toBeNull();
    expect(document.activeElement).not.toBe(card.getByRole('link'));
  });

  it('opens the same popover on mouse hover, with the source row as a real link', async () => {
    renderChip([anthropic]);
    await userEvent.hover(screen.getByRole('link', { name: /^Source 1:/ }));
    const row = within(await screen.findByRole('dialog')).getByRole('link');
    expect(row.getAttribute('href')).toBe(anthropic.citation.url);
    expect(row.getAttribute('target')).toBe('_blank');
    expect(row.getAttribute('rel')).toBe('noopener noreferrer');
  });
});

describe('CitationChip: grouped sources', () => {
  const sourceName = 'Sources 1, 2, 3: anthropic.com, blog.google, x.ai';

  it('shows the first short name plus a count, and names every source for screen readers', () => {
    renderChip([anthropic, googleBlog, xai]);
    const chip = screen.getByRole('button', { name: sourceName });
    expect(chip.textContent).toBe('anthropic+2');
    expect(chip.getAttribute('aria-haspopup')).toBe('dialog');
    expect(chip.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens on tap with every source as a real new-tab link, and closes on an outside tap', async () => {
    const user = userEvent.setup();
    renderChip([anthropic, googleBlog, xai]);
    const chip = screen.getByRole('button', { name: sourceName });
    fireEvent.pointerEnter(chip, { pointerType: 'touch' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(chip);
    const rows = within(await screen.findByRole('dialog')).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      anthropic.citation.url,
      googleBlog.citation.url,
      xai.citation.url,
    ]);
    for (const row of rows) {
      expect(row.getAttribute('target')).toBe('_blank');
      expect(row.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    await user.click(document.body);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('lets a keyboard user reach every row and returns focus on Escape', async () => {
    const user = userEvent.setup();
    renderChip([anthropic, googleBlog, xai]);
    const chip = screen.getByRole('button', { name: sourceName });
    await user.tab();
    expect(document.activeElement).toBe(chip);
    await user.keyboard('{Enter}');
    const dialog = within(await screen.findByRole('dialog'));
    const rows = dialog.getAllByRole('link');
    await waitFor(() => expect(document.activeElement).toBe(rows[0]));
    await user.tab();
    expect(document.activeElement).toBe(rows[1]);
    await user.tab();
    expect(document.activeElement).toBe(rows[2]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(chip);
  });

  it('opens on mouse hover and lists every grouped source', async () => {
    renderChip([anthropic, googleBlog]);
    await userEvent.hover(screen.getByRole('button'));
    const card = within(await screen.findByRole('dialog'));
    expect(card.getByText('Anthropic ships a model')).not.toBeNull();
    expect(card.getByText('Google announces a feature')).not.toBeNull();
    expect(card.getByText('anthropic.com')).not.toBeNull();
    expect(card.getByText('blog.google')).not.toBeNull();
  });
});

// WEB-GROUPED-CITATION-LINKS-01: source addresses come from turn metadata, not the
// markdown, so the chip itself must apply the answer-link safety rule.
describe('CitationChip: source address safety', () => {
  const tracked: CitationItem = {
    index: 1,
    citation: {
      url: 'https://www.anthropic.com/news/one?id=7&utm_source=feed&fbclid=abc',
      title: 'Anthropic ships a model',
    },
  };
  const scripted: CitationItem = {
    index: 2,
    citation: { url: 'javascript:alert(1)', title: 'A scripted source' },
  };
  const protocolRelative: CitationItem = {
    index: 3,
    citation: { url: '//evil.example/path', title: 'A protocol-relative source' },
  };

  it('strips tracking parameters from a single-source chip and its row', async () => {
    renderChip([tracked]);
    const chip = screen.getByRole('link', { name: /^Source 1:/ });
    expect(chip.getAttribute('href')).toBe('https://www.anthropic.com/news/one?id=7');
    await userEvent.hover(chip);
    const row = within(await screen.findByRole('dialog')).getByRole('link');
    expect(row.getAttribute('href')).toBe('https://www.anthropic.com/news/one?id=7');
  });

  it('never renders a non-web single source as a link', async () => {
    const user = userEvent.setup();
    renderChip([scripted]);
    expect(screen.queryByRole('link')).toBeNull();
    const chip = screen.getByRole('button', { name: 'Source 2: A scripted source' });
    await user.click(chip);
    const card = within(await screen.findByRole('dialog'));
    expect(card.getByText('A scripted source')).not.toBeNull();
    expect(card.queryByRole('link')).toBeNull();
  });

  it('links only the safe sources of a group, each cleaned and opening in a new tab', async () => {
    const user = userEvent.setup();
    renderChip([tracked, scripted, protocolRelative]);
    await user.click(screen.getByRole('button'));
    const card = within(await screen.findByRole('dialog'));
    const rows = card.getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      'https://www.anthropic.com/news/one?id=7',
    ]);
    expect(rows[0]?.getAttribute('target')).toBe('_blank');
    expect(rows[0]?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(card.getByText('A scripted source')).not.toBeNull();
    expect(card.getByText('A protocol-relative source')).not.toBeNull();
  });
});

describe('CitationChip: a source with no usable host', () => {
  it('never leaves the chip or its accessible name empty', () => {
    renderChip([{ index: 4, citation: { url: 'javascript:alert(1)' } }]);
    const chip = screen.getByRole('button', { name: 'Source 4: javascript:alert(1)' });
    expect(chip.textContent).toBe('javascript:alert(1)');
  });

  it('falls back to the citation number when there is nothing else to show', () => {
    renderChip([{ index: 5, citation: { url: '' } }]);
    expect(screen.getByRole('button').textContent).toBe('5');
  });

  it('requests no favicon for a scripted address that borrows a real host', () => {
    const { container } = renderChip([
      { index: 6, citation: { url: 'javascript://example.com/%0aalert(1)' } },
    ]);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[data-favicon-fallback]')).not.toBeNull();
    expect(screen.getByRole('button').textContent).not.toBe('example');
  });

  it('requests no favicon for a host the favicon route refuses', () => {
    const { container } = renderChip([
      { index: 7, citation: { url: 'http://localhost/x', title: 'Local page' } },
    ]);
    expect(screen.getByRole('link', { name: 'Source 7: Local page' })).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });
});
