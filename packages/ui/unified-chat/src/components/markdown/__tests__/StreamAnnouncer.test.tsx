import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  StreamAnnouncer,
  STREAM_ANNOUNCE_CLEAR_MS,
  STREAM_ANNOUNCE_INTERVAL_MS,
  announcementPlainText,
} from '../StreamAnnouncer';

function announcer(): HTMLElement {
  return screen.getByTestId('stream-announcer');
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe('StreamAnnouncer announcements', () => {
  it('announces nothing until a tick has passed, however many tokens arrive', () => {
    const { rerender } = render(
      <StreamAnnouncer text="" isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );

    for (const text of ['The ', 'The runway ', 'The runway is ', 'The runway is eleven ']) {
      rerender(
        <StreamAnnouncer text={text} isStreaming>
          <p>body</p>
        </StreamAnnouncer>,
      );
    }

    expect(announcer().textContent).toBe('');
  });

  it('announces once per interval rather than once per token', () => {
    const { rerender } = render(
      <StreamAnnouncer text="The " isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );

    rerender(
      <StreamAnnouncer text="The runway is " isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );
    advance(STREAM_ANNOUNCE_INTERVAL_MS);
    expect(announcer().textContent).toBe('The runway is');

    rerender(
      <StreamAnnouncer text="The runway is eleven months long " isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );
    advance(STREAM_ANNOUNCE_INTERVAL_MS);
    expect(announcer().textContent).toBe('eleven months long');
  });

  it('never reads half a word out', () => {
    const { rerender } = render(
      <StreamAnnouncer text="" isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );

    rerender(
      <StreamAnnouncer text="antidisestablish" isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );
    advance(STREAM_ANNOUNCE_INTERVAL_MS);
    expect(announcer().textContent).toBe('');

    rerender(
      <StreamAnnouncer text="antidisestablishmentarianism is long" isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );
    advance(STREAM_ANNOUNCE_INTERVAL_MS);
    expect(announcer().textContent).toBe('antidisestablishmentarianism is');
  });

  it('reads the remainder once when the stream ends', () => {
    const { rerender } = render(
      <StreamAnnouncer text="The runway is " isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );
    advance(STREAM_ANNOUNCE_INTERVAL_MS);

    rerender(
      <StreamAnnouncer text="The runway is eleven months." isStreaming={false}>
        <p>body</p>
      </StreamAnnouncer>,
    );

    expect(announcer().textContent).toBe('eleven months.');
  });

  it('reads what is written after the text was taken away, from its first word', () => {
    const at = (text: string, isStreaming: boolean) => (
      <StreamAnnouncer text={text} isStreaming={isStreaming}>
        <p>body</p>
      </StreamAnnouncer>
    );
    const { rerender } = render(at('The runway is eleven months.', false));
    rerender(at('', true));
    advance(STREAM_ANNOUNCE_INTERVAL_MS);
    expect(announcer().textContent).toBe('');

    rerender(at('Cut two contracts and it is longer.', false));
    expect(announcer().textContent).toBe('Cut two contracts and it is longer.');
  });

  it('reads every word of a growing reply once, never from the start again', () => {
    const words = 'The runway is eleven months long unless the second contract closes early.';
    const at = (length: number, isStreaming = true) => (
      <StreamAnnouncer text={words.slice(0, length)} isStreaming={isStreaming}>
        <p>body</p>
      </StreamAnnouncer>
    );
    const { rerender } = render(at(0));
    const heard: string[] = [];
    for (let length = 7; length < words.length; length += 11) {
      rerender(at(length));
      advance(STREAM_ANNOUNCE_INTERVAL_MS);
      heard.push(announcer().textContent ?? '');
    }
    rerender(at(words.length, false));
    heard.push(announcer().textContent ?? '');
    expect(heard.filter((part, index) => part !== heard[index - 1]).join(' ')).toBe(words);
  });

  it('empties the region once the closing words have been read', () => {
    const { rerender } = render(
      <StreamAnnouncer text="The runway is " isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );
    advance(STREAM_ANNOUNCE_INTERVAL_MS);
    rerender(
      <StreamAnnouncer text="The runway is eleven months." isStreaming={false}>
        <p>body</p>
      </StreamAnnouncer>,
    );
    expect(announcer().textContent).toBe('eleven months.');

    advance(STREAM_ANNOUNCE_CLEAR_MS);

    expect(announcer().textContent).toBe('');
  });

  it('says nothing at all for a message that was already finished when it mounted', () => {
    render(
      <StreamAnnouncer text="The runway is eleven months." isStreaming={false}>
        <p>body</p>
      </StreamAnnouncer>,
    );
    advance(STREAM_ANNOUNCE_INTERVAL_MS * 3);

    expect(screen.queryByTestId('stream-announcer')).toBeNull();
  });

  it('stops ticking once the stream ends', () => {
    const { rerender } = render(
      <StreamAnnouncer text="one two " isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );
    rerender(
      <StreamAnnouncer text="one two " isStreaming={false}>
        <p>body</p>
      </StreamAnnouncer>,
    );
    advance(STREAM_ANNOUNCE_INTERVAL_MS * 4);

    expect(announcer().textContent).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('carries the polite live region beside the rendered body, not around it', () => {
    render(
      <StreamAnnouncer text="" isStreaming>
        <p data-testid="body">body</p>
      </StreamAnnouncer>,
    );

    const region = announcer();
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.getAttribute('aria-atomic')).toBe('true');
    expect(region.className).toContain('sr-only');
    expect(region.contains(screen.getByTestId('body'))).toBe(false);
  });
});

describe('StreamAnnouncer plain text', () => {
  it('announces the words of a message, not its markdown', () => {
    render(
      <StreamAnnouncer text="**Step 1 check:** Does a *vector* stay put? `yes` " isStreaming>
        <p>body</p>
      </StreamAnnouncer>,
    );

    advance(STREAM_ANNOUNCE_INTERVAL_MS);

    expect(announcer().textContent).toBe('Step 1 check: Does a vector stay put? yes');
  });

  it('drops heading, list and link syntax', () => {
    expect(announcementPlainText('## Plan\n- see [the notes](https://x.test/a) now ')).toBe(
      'Plan see the notes now',
    );
  });
});

describe('StreamAnnouncer when the answer stops mid-sentence', () => {
  function stopAfterUnreadWords(flushTail?: boolean) {
    const flush = flushTail === undefined ? {} : { flushTail };
    const { rerender } = render(
      <StreamAnnouncer text="" isStreaming {...flush}>
        <p>body</p>
      </StreamAnnouncer>,
    );
    rerender(
      <StreamAnnouncer text="Shorter wavelengths scatter more " isStreaming {...flush}>
        <p>body</p>
      </StreamAnnouncer>,
    );
    rerender(
      <StreamAnnouncer text="Shorter wavelengths scatter more " isStreaming={false} {...flush}>
        <p>body</p>
      </StreamAnnouncer>,
    );
  }

  it('reads the unread tail by default', () => {
    stopAfterUnreadWords();

    expect(announcer().textContent).toBe('Shorter wavelengths scatter more');
  });

  it('reads the unread tail when flushTail is true', () => {
    stopAfterUnreadWords(true);

    expect(announcer().textContent).toBe('Shorter wavelengths scatter more');
  });

  it('reads nothing when flushTail is false', () => {
    stopAfterUnreadWords(false);

    expect(announcer().textContent).toBe('');
  });
});
