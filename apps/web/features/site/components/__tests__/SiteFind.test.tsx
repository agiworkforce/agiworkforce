import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PUBLIC_PAGES } from '@/lib/seo/public-pages';
import { findPages } from '../find-pages';
import { SiteFind } from '../SiteFind';

const followed: string[] = [];
const follow = (event: MouseEvent) => {
  const link = (event.target as Element).closest('a');
  if (!link) return;
  event.preventDefault();
  followed.push(link.getAttribute('href') ?? '');
};

beforeEach(() => {
  followed.length = 0;
  document.addEventListener('click', follow, true);
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  document.removeEventListener('click', follow, true);
  cleanup();
});

describe('findPages', () => {
  it('puts the page with that name first', () => {
    expect(findPages('pricing')[0]?.path).toBe('/pricing');
    expect(findPages('CLI')[0]?.path).toBe('/cli');
  });

  it('narrows with every further word and finds nothing for nonsense', () => {
    expect(findPages('cost calculator').map((page) => page.path)).toContain(
      '/ai-models/cost-calculator',
    );
    expect(findPages('pricing zzzz')).toEqual([]);
  });

  it('starts with a few pages that exist', () => {
    const known = new Set(PUBLIC_PAGES.map((page) => page.path));
    const first = findPages('');
    expect(first.length).toBeGreaterThan(3);
    expect(first.every((page) => known.has(page.path))).toBe(true);
  });
});

describe('SiteFind', () => {
  it('opens on the shortcut, moves with the arrows and goes to the chosen page', async () => {
    render(<SiteFind />);
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const box = screen.getByRole('combobox', { name: 'Find a page or ask a question' });
    fireEvent.change(box, { target: { value: 'pricing' } });
    await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(1));
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(followed).toEqual(['/pricing']);
  });

  it('sends a question it has no page for to a chat', async () => {
    render(<SiteFind />);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const box = screen.getByRole('combobox', { name: 'Find a page or ask a question' });
    fireEvent.change(box, { target: { value: 'zzzz & what now?' } });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(followed).toEqual(['/chat?starterPrompt=zzzz%20%26%20what%20now%3F']);
  });
});
