// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StackedSettingsPane, stackedSectionId } from './StackedSettingsPane';

const SECTIONS = [
  { key: 'general', heading: 'General', content: <h1>General title</h1> },
  { key: 'appearance', heading: 'Appearance', content: <p>Theme controls</p> },
  { key: 'keyboard', heading: 'Keyboard', content: <p>Shortcut list</p> },
] as const;

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, value: 3000 });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
});

describe('StackedSettingsPane', () => {
  it('stacks the sections in order, each under a real heading with its former name', () => {
    render(<StackedSettingsPane sections={SECTIONS} anchor={null} epoch={0} />);

    const headings = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent);
    expect(headings).toEqual(['General', 'Appearance', 'Keyboard']);
    for (const name of headings) {
      const region = screen.getByRole('region', { name: name ?? '' });
      expect(within(region).getByRole('heading', { level: 2, name: name ?? '' })).toBeTruthy();
    }
    expect(screen.getByText('Theme controls')).toBeTruthy();
  });

  it('scrolls an address to the title, past the line and the room above it', () => {
    render(<StackedSettingsPane sections={SECTIONS} anchor={null} epoch={0} />);
    const region = (name: string) => screen.getByRole('region', { name }).className.split(' ');

    expect(region('Appearance')).toEqual(expect.arrayContaining(['border-t', 'pt-8']));
    expect(region('Appearance')).toContain('-scroll-mt-4');
    expect(region('General')).toContain('scroll-mt-4');
  });

  it('drops the own title of a section from the page and from assistive technology, so the name is read once', () => {
    render(<StackedSettingsPane sections={SECTIONS} anchor={null} epoch={0} />);

    expect(screen.getByRole('region', { name: 'General' }).className).toContain('[&_h1]:hidden');
    // jsdom applies no stylesheet, so the class is the whole contract here: it
    // is display: none, which takes the title out of the accessibility tree.
    expect(screen.getAllByRole('heading', { level: 2, name: 'General' })).toHaveLength(1);
  });

  it('names each heading for settings search to reveal, and lets it take focus', () => {
    render(<StackedSettingsPane sections={SECTIONS} anchor={null} epoch={0} />);

    const heading = screen.getByRole('heading', { level: 2, name: 'Keyboard' });
    expect(heading).toHaveAttribute('aria-label', 'Keyboard');
    expect(heading).toHaveAttribute('tabindex', '-1');
  });

  it('puts focus on the heading when an address in the open pane scrolls to it, and not on first open', () => {
    const { rerender } = render(
      <StackedSettingsPane sections={SECTIONS} anchor="keyboard" epoch={0} />,
    );
    expect(document.activeElement).not.toBe(screen.getByRole('heading', { name: 'Keyboard' }));
    rerender(<StackedSettingsPane sections={SECTIONS} anchor="appearance" epoch={1} />);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Appearance' }));
  });

  it('keeps a section that does something when it opens behind a button until it is asked for', () => {
    const sections = [
      SECTIONS[0],
      {
        key: 'referrals',
        heading: 'Referrals',
        content: <p>Invite link</p>,
        deferred: 'Show Referrals',
      },
    ];
    const { rerender } = render(
      <StackedSettingsPane sections={sections} anchor={null} epoch={0} />,
    );
    expect(screen.queryByText('Invite link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show Referrals' }));
    expect(screen.getByText('Invite link')).toBeTruthy();
    rerender(<StackedSettingsPane sections={sections} anchor={null} epoch={1} />);
    expect(screen.getByText('Invite link')).toBeTruthy();
  });

  it('opens a deferred section that its own address names, with no button to press', () => {
    const sections = [
      SECTIONS[0],
      {
        key: 'referrals',
        heading: 'Referrals',
        content: <p>Invite link</p>,
        deferred: 'Show Referrals',
      },
    ];
    render(<StackedSettingsPane sections={sections} anchor="referrals" epoch={0} />);
    expect(screen.getByText('Invite link')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show Referrals' })).toBeNull();
  });

  it('scrolls only its own column to the section an address names, never the window around it', () => {
    const place = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        const top = this.id === stackedSectionId('keyboard') ? 900 : 100;
        return { top, bottom: top + 40, height: 40 } as DOMRect;
      });
    const intoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    try {
      render(
        <div data-testid="window" style={{ overflowY: 'hidden' }}>
          <div data-testid="column" style={{ overflowY: 'auto' }}>
            <StackedSettingsPane sections={SECTIONS} anchor="keyboard" epoch={0} />
          </div>
        </div>,
      );
      expect(screen.getByTestId('column').scrollTop).toBe(800);
      expect(screen.getByTestId('window').scrollTop).toBe(0);
      expect(intoView).not.toHaveBeenCalled();
    } finally {
      place.mockRestore();
      intoView.mockRestore();
    }
  });

  it('scrolls the column to the top for the entry itself, and again when it is reopened', () => {
    const { rerender } = render(
      <div data-testid="column" style={{ overflowY: 'auto' }}>
        <StackedSettingsPane sections={SECTIONS} anchor={null} epoch={0} />
      </div>,
    );
    const column = screen.getByTestId('column');
    column.scrollTop = 300;
    rerender(
      <div data-testid="column" style={{ overflowY: 'auto' }}>
        <StackedSettingsPane sections={SECTIONS} anchor={null} epoch={1} />
      </div>,
    );
    expect(column.scrollTop).toBe(0);
  });

  describe('the settle loop keeps one target', () => {
    const observers: Array<() => void> = [];
    class FakeObserver {
      constructor(callback: () => void) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    }
    const fire = () => observers.forEach((notify) => notify());

    beforeEach(() => {
      observers.length = 0;
      vi.stubGlobal('ResizeObserver', FakeObserver);
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    const mount = (anchor: string | null) =>
      render(
        <div style={{ overflowY: 'auto' }} data-testid="column">
          <StackedSettingsPane sections={SECTIONS} anchor={anchor} epoch={1} />
        </div>,
      );

    it('keeps a search result in view as the sections above it resize, and does not send the pane back to the top', () => {
      const column = (mount(null), screen.getByTestId('column'));
      column.scrollTop = 0;
      // The shell's reveal: it scrolls to and focuses the heading the search named.
      const heading = screen.getByRole('heading', { name: 'Keyboard' });
      vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue({
        top: 900,
        bottom: 930,
        height: 30,
      } as DOMRect);
      vi.spyOn(column, 'getBoundingClientRect').mockReturnValue({
        top: 0,
        bottom: 600,
        height: 600,
      } as DOMRect);
      column.scrollTop = 700;
      heading.focus();

      fire();

      expect(column.scrollTop).toBe(700 + 900 - (600 - 30) / 2);
    });

    it('leaves a search result that is already in view alone', () => {
      const column = (mount(null), screen.getByTestId('column'));
      const heading = screen.getByRole('heading', { name: 'Keyboard' });
      vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue({
        top: 100,
        bottom: 130,
      } as DOMRect);
      vi.spyOn(column, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 600 } as DOMRect);
      column.scrollTop = 200;
      heading.focus();
      fire();
      expect(column.scrollTop).toBe(200);
    });

    it('does nothing as sections resize when nothing was addressed and nothing is focused', () => {
      const column = (mount(null), screen.getByTestId('column'));
      column.scrollTop = 0;
      fire();
      expect(column.scrollTop).toBe(0);
    });

    it('keeps an addressed section placed well past the old two and a half seconds, until the person acts', () => {
      vi.useFakeTimers();
      const column = (mount('keyboard'), screen.getByTestId('column'));
      const section = document.getElementById(stackedSectionId('keyboard'))!;
      vi.spyOn(section, 'getBoundingClientRect').mockReturnValue({ top: 300 } as DOMRect);
      vi.advanceTimersByTime(10_000);
      fire();
      expect(column.scrollTop).toBe(300);
      fireEvent.pointerDown(column);
      fire();
      expect(column.scrollTop).toBe(300);
    });

    it('does not open a deferred section when its heading is clicked or selected with the mouse', async () => {
      const sections = [
        SECTIONS[0],
        {
          key: 'referrals',
          heading: 'Referrals',
          content: <p>Invite link</p>,
          deferred: 'Show Referrals',
        },
      ];
      const user = userEvent.setup();
      render(<StackedSettingsPane sections={sections} anchor={null} epoch={1} />);
      await user.click(screen.getByRole('heading', { name: 'Referrals' }));
      expect(screen.queryByText('Invite link')).toBeNull();
      expect(screen.getByRole('button', { name: 'Show Referrals' })).toBeTruthy();
    });

    it('opens a deferred section when its heading takes focus, as a search result puts it there', () => {
      const sections = [
        SECTIONS[0],
        {
          key: 'referrals',
          heading: 'Referrals',
          content: <p>Invite link</p>,
          deferred: 'Show Referrals',
        },
      ];
      render(<StackedSettingsPane sections={sections} anchor={null} epoch={1} />);
      expect(screen.queryByText('Invite link')).toBeNull();
      act(() => screen.getByRole('heading', { name: 'Referrals' }).focus());
      expect(screen.getByText('Invite link')).toBeTruthy();
    });
  });
});
