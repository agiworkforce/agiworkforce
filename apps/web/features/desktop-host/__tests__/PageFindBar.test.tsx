import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emitAppCommand } from '@shared/lib/app-commands';
import { PAGE_FIND_HIGHLIGHT } from '@/features/chat/hooks/use-text-match-highlight';
import { PageFindBar } from '../components/PageFindBar';

function Harness() {
  return (
    <>
      <p>alpha beta alpha</p>
      <PageFindBar />
    </>
  );
}

/** jsdom has no CSS Custom Highlight API; `e2e/desktop-page-find.spec.ts` covers the real one. */
const marks = new Map<string, Range[]>();
const markedText = () => marks.get(PAGE_FIND_HIGHLIGHT)?.map((range) => range.toString());

describe('the page find bar', () => {
  beforeEach(() => {
    marks.clear();
    vi.stubGlobal('CSS', { highlights: marks });
    vi.stubGlobal(
      'Highlight',
      class extends Array<Range> {
        constructor(...ranges: Range[]) {
          super();
          this.push(...ranges);
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens from Find, steps the matches, and ignores its own buttons', async () => {
    render(<Harness />);

    await act(async () => {
      emitAppCommand('find');
    });
    const field = await screen.findByRole('textbox', { name: 'Find in page' });
    fireEvent.change(field, { target: { value: 'alpha' } });

    expect(await screen.findByText('1 of 2')).toBeTruthy();
    expect(markedText()).toEqual(['alpha']);

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('2 of 2')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('1 of 2')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('2 of 2')).toBeTruthy();

    fireEvent.change(field, { target: { value: 'Next' } });
    expect(await screen.findByText('No matches')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('textbox', { name: 'Find in page' })).toBeNull();
    expect(markedText()).toBeUndefined();
  });

  it('leaves the text selection where the person has it', async () => {
    render(<Harness />);
    await act(async () => {
      emitAppCommand('find');
    });
    const text = screen.getByText('alpha beta alpha').firstChild!;
    document.getSelection()?.setBaseAndExtent(text, 6, text, 10);

    fireEvent.change(await screen.findByRole('textbox', { name: 'Find in page' }), {
      target: { value: 'alpha' },
    });

    expect(await screen.findByText('1 of 2')).toBeTruthy();
    expect(document.getSelection()?.toString()).toBe('beta');
  });

  it('steps back to the previous match when Find Previous is chosen', async () => {
    render(<Harness />);

    await act(async () => {
      emitAppCommand('find');
    });
    fireEvent.change(await screen.findByRole('textbox', { name: 'Find in page' }), {
      target: { value: 'alpha' },
    });
    expect(await screen.findByText('1 of 2')).toBeTruthy();

    await act(async () => {
      emitAppCommand('find-next');
    });
    expect(await screen.findByText('2 of 2')).toBeTruthy();

    await act(async () => {
      emitAppCommand('find-previous');
    });
    expect(await screen.findByText('1 of 2')).toBeTruthy();
  });

  it('opens on the first match from Find Next when the bar is closed', async () => {
    render(<Harness />);

    await act(async () => {
      emitAppCommand('find-next');
    });
    const field = await screen.findByRole('textbox', { name: 'Find in page' });
    fireEvent.change(field, { target: { value: 'beta' } });

    expect(await screen.findByText('1 of 1')).toBeTruthy();
  });
});
