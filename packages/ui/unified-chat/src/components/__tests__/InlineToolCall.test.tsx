import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { Box } from 'lucide-react';

import {
  InlineToolCall,
  inferKindFromLabel,
  KIND_TO_BADGE,
  type InlineToolKind,
} from '../InlineToolCall';

afterEach(() => {
  cleanup();
});

describe('InlineToolCall, collapsed/expanded toggle', () => {
  it('starts collapsed by default and reveals body on click', () => {
    render(
      <InlineToolCall
        id="t1"
        label="bash"
        status="success"
        body={<pre data-testid="body">ls -la</pre>}
      />,
    );
    const bar = screen.getByRole('button', { name: /bash/i });
    expect(bar.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('body')).toBeNull();

    fireEvent.click(bar);

    expect(bar.getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByTestId('body')).not.toBeNull();
  });

  it('honors defaultOpen=true', () => {
    render(
      <InlineToolCall
        id="t2"
        label="read"
        status="success"
        defaultOpen
        body={<pre data-testid="body">file contents</pre>}
      />,
    );
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByTestId('body')).not.toBeNull();
  });

  it('renders no chevron and no role=button when body is omitted', () => {
    render(<InlineToolCall id="t3" label="thinking" status="running" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('thinking')).not.toBeNull();
  });
});

describe('InlineToolCall, status states', () => {
  it('pending renders ellipsis suffix and muted color', () => {
    const { container } = render(
      <InlineToolCall id="s1" label="bash" status="pending" body={<span />} />,
    );
    expect(within(container).queryByText('…')).not.toBeNull();
    expect(container.querySelector('[data-status="pending"]')).not.toBeNull();
  });

  it('running renders "Running" suffix + spinning loader', () => {
    const { container } = render(
      <InlineToolCall id="s2" label="bash" status="running" body={<span />} />,
    );
    expect(within(container).queryByText('Running')).not.toBeNull();
    expect(container.querySelector('.agi-mark-spin')).not.toBeNull();
  });

  it('success renders no suffix and no trailing indicator', () => {
    const { container } = render(
      <InlineToolCall id="s3" label="bash" status="success" body={<span />} />,
    );
    expect(within(container).queryByText('Running')).toBeNull();
    expect(within(container).queryByText(/Error/)).toBeNull();
    expect(container.querySelector('.agi-mark-spin')).toBeNull();
  });

  it('error renders prefixed error message and danger color class', () => {
    const { container } = render(
      <InlineToolCall
        id="s4"
        label="web-fetch"
        status="error"
        errorMessage="timeout"
        body={<span />}
      />,
    );
    expect(within(container).queryByText('Error: timeout')).not.toBeNull();
    const suffix = container.querySelector('.inline-tool-call__suffix');
    expect(suffix?.className).toMatch(/chat-destructive-text/);
  });

  it('awaiting-approval says it is waiting on the user, never Running, and never spins', () => {
    const { container } = render(
      <InlineToolCall
        id="s6"
        label="Review Execute Code action"
        status="awaiting-approval"
        body={<span />}
      />,
    );
    expect(within(container).queryByText('Waiting for your approval')).not.toBeNull();
    expect(within(container).queryByText('Running')).toBeNull();
    expect(container.querySelector('.agi-mark-spin')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Review Execute Code action, Waiting for your approval' }),
    ).toBeTruthy();
  });

  it('partial renders "Partial, see body" suffix', () => {
    const { container } = render(
      <InlineToolCall id="s5" label="fs-list" status="partial" body={<span />} />,
    );
    expect(within(container).queryByText(/Partial, see body/)).not.toBeNull();
  });
});

describe('InlineToolCall, icon mapping', () => {
  it('inferKindFromLabel maps common tool names to canonical kinds', () => {
    expect(inferKindFromLabel('bash')).toBe('bash');
    expect(inferKindFromLabel('Terminal')).toBe('bash');
    expect(inferKindFromLabel('Read')).toBe('read');
    expect(inferKindFromLabel('write_file')).toBe('write');
    expect(inferKindFromLabel('edit_file')).toBe('edit');
    expect(inferKindFromLabel('web_search')).toBe('web-search');
    expect(inferKindFromLabel('fetch_url')).toBe('web-fetch');
    expect(inferKindFromLabel('list_directory')).toBe('fs-list');
    expect(inferKindFromLabel('image_gen')).toBe('image-gen');
    expect(inferKindFromLabel('mcp__filesystem__read')).toBe('mcp-custom');
    expect(inferKindFromLabel('thinking')).toBe('thinking');
    expect(inferKindFromLabel('totally_unknown')).toBe('unknown');
  });

  it('renders the Lucide icon resolved from kind=auto by label', () => {
    const { container } = render(
      <InlineToolCall id="i1" label="bash" status="success" body={<span />} />,
    );
    expect(container.querySelector('svg.inline-tool-call__icon')).not.toBeNull();
  });

  it('accepts an explicit kind override that beats heuristics', () => {
    const { container } = render(
      <InlineToolCall id="i2" label="bash" kind="thinking" status="success" body={<span />} />,
    );
    expect(container.querySelector('svg.inline-tool-call__icon')).not.toBeNull();
  });

  it('accepts iconOverride to bypass mapping entirely', () => {
    const { container } = render(
      <InlineToolCall id="i3" label="custom" status="success" iconOverride={Box} body={<span />} />,
    );
    expect(container.querySelector('svg.inline-tool-call__icon')).not.toBeNull();
  });
});

describe('InlineToolCall, arg summary', () => {
  it('renders arg summary text with truncation classes + title for tooltip', () => {
    const arg = '/Users/foo/bar/baz/extremely/long/path/that/should/truncate.json';
    const { container } = render(
      <InlineToolCall id="a1" label="Read" status="success" argSummary={arg} body={<span />} />,
    );
    const summary = container.querySelector('.inline-tool-call__summary');
    expect(summary).not.toBeNull();
    expect(summary?.textContent).toBe(arg);
    expect(summary?.className).toMatch(/text-ellipsis/);
    expect(summary?.className).toMatch(/whitespace-nowrap/);
    expect(summary?.className).toMatch(/overflow-hidden/);
    expect(summary?.className).toMatch(/max-w-\[360px\]/);
    expect(summary?.getAttribute('title')).toBe(arg);
  });

  it('omits the summary slot when no argSummary is provided', () => {
    const { container } = render(
      <InlineToolCall id="a2" label="bash" status="success" body={<span />} />,
    );
    expect(container.querySelector('.inline-tool-call__summary')).toBeNull();
  });
});

describe('InlineToolCall, keyboard activation', () => {
  it('toggles open state on Enter', () => {
    render(
      <InlineToolCall id="k1" label="bash" status="success" body={<pre data-testid="b">x</pre>} />,
    );
    const bar = screen.getByRole('button');
    bar.focus();
    fireEvent.keyDown(bar, { key: 'Enter' });
    expect(bar.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(bar, { key: 'Enter' });
    expect(bar.getAttribute('aria-expanded')).toBe('false');
  });

  it('toggles open state on Space', () => {
    render(
      <InlineToolCall id="k2" label="bash" status="success" body={<pre data-testid="b">x</pre>} />,
    );
    const bar = screen.getByRole('button');
    bar.focus();
    fireEvent.keyDown(bar, { key: ' ' });
    expect(bar.getAttribute('aria-expanded')).toBe('true');
  });

  it('does not toggle on other keys', () => {
    render(
      <InlineToolCall id="k3" label="bash" status="success" body={<pre data-testid="b">x</pre>} />,
    );
    const bar = screen.getByRole('button');
    fireEvent.keyDown(bar, { key: 'a' });
    fireEvent.keyDown(bar, { key: 'Tab' });
    expect(bar.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('InlineToolCall, controlled mode', () => {
  it('respects controlled `open` and fires `onOpenChange` on click', () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <InlineToolCall
        id="c1"
        label="bash"
        status="success"
        open={false}
        onOpenChange={onOpenChange}
        body={<pre data-testid="b">x</pre>}
      />,
    );
    const bar = screen.getByRole('button');
    expect(bar.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(bar);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(bar.getAttribute('aria-expanded')).toBe('false');

    rerender(
      <InlineToolCall
        id="c1"
        label="bash"
        status="success"
        open={true}
        onOpenChange={onOpenChange}
        body={<pre data-testid="b">x</pre>}
      />,
    );
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByTestId('b')).not.toBeNull();
  });
});

describe('InlineToolCall, badge icon mode', () => {
  it('renders data-icon-style="badge" on the root when iconStyle is badge', () => {
    const { container } = render(
      <InlineToolCall id="b1" label="Read" status="success" iconStyle="badge" />,
    );
    expect(container.querySelector('[data-icon-style="badge"]')).not.toBeNull();
  });

  it('renders a badge element with the correct letter for filesystem kinds', () => {
    const kinds: Array<{ kind: InlineToolKind; label: string }> = [
      { kind: 'read', label: 'Read' },
      { kind: 'write', label: 'Write' },
      { kind: 'edit', label: 'Edit' },
      { kind: 'fs-list', label: 'List' },
    ];
    for (const { kind, label } of kinds) {
      const { container } = render(
        <InlineToolCall
          id={`b-${kind}`}
          label={label}
          status="success"
          kind={kind}
          iconStyle="badge"
        />,
      );
      const badge = container.querySelector('[data-badge-kind="letter"]');
      expect(badge).not.toBeNull();
      expect(badge?.getAttribute('data-badge-letter')).toBe('F');
      cleanup();
    }
  });

  it('renders a glyph badge for web-search kind', () => {
    const { container } = render(
      <InlineToolCall
        id="b2"
        label="Search"
        status="success"
        kind="web-search"
        iconStyle="badge"
      />,
    );
    expect(container.querySelector('[data-badge-kind="glyph"]')).not.toBeNull();
  });

  it('renders a glyph badge for thinking kind', () => {
    const { container } = render(
      <InlineToolCall
        id="b3"
        label="Thinking"
        status="running"
        kind="thinking"
        iconStyle="badge"
      />,
    );
    expect(container.querySelector('[data-badge-kind="glyph"]')).not.toBeNull();
  });

  it('renders a check badge for done kind', () => {
    const { container } = render(
      <InlineToolCall id="b4" label="Done" status="success" kind="done" iconStyle="badge" />,
    );
    expect(container.querySelector('[data-badge-kind="check"]')).not.toBeNull();
  });

  it('renders "Result" sub-label below bar for badge+success with no body', () => {
    const { container } = render(
      <InlineToolCall id="b5" label="Read" status="success" kind="read" iconStyle="badge" />,
    );
    expect(container.querySelector('[data-result-label]')).not.toBeNull();
    expect(container.querySelector('[data-result-label]')?.textContent).toBe('Result');
  });

  it('does NOT render "Result" sub-label when body is provided (expandable row)', () => {
    const { container } = render(
      <InlineToolCall
        id="b6"
        label="Read"
        status="success"
        kind="read"
        iconStyle="badge"
        body={<pre>some content</pre>}
      />,
    );
    expect(container.querySelector('[data-result-label]')).toBeNull();
  });

  it('keeps the completion label and trailing action on the header row', () => {
    const { container } = render(
      <InlineToolCall
        id="b6-complete"
        label="Searching the web"
        status="success"
        kind="web-search"
        iconStyle="badge"
        completionLabel="Done"
        trailingAction={<button type="button">Copy</button>}
        body={<pre>Search request</pre>}
      />,
    );
    const bar = screen.getByRole('button', { name: 'Searching the web, Done' });
    const copy = screen.getByRole('button', { name: 'Copy' });
    expect(bar.textContent).toContain('Done');
    expect(bar.querySelector('[data-badge-kind="glyph"]')).not.toBeNull();
    expect(bar.nextElementSibling?.contains(copy)).toBe(true);
    expect(container.querySelector('[data-result-label]')).toBeNull();
    fireEvent.click(copy);
    expect(bar.getAttribute('aria-expanded')).toBe('false');
  });

  it('uses iconLetter override when provided', () => {
    const { container } = render(
      <InlineToolCall id="b7" label="Custom" status="success" iconStyle="badge" iconLetter="X" />,
    );
    const badge = container.querySelector('[data-badge-kind="letter"]');
    expect(badge?.getAttribute('data-badge-letter')).toBe('X');
  });

  it('renders 28px-height bar in badge mode (h-7 class)', () => {
    const { container } = render(
      <InlineToolCall id="b8" label="Read" status="success" iconStyle="badge" />,
    );
    const bar = container.querySelector('.inline-tool-call__bar');
    expect(bar?.className).toMatch(/h-7/);
  });

  it('renders 32px-height bar in legacy lucide mode (h-8 class)', () => {
    const { container } = render(
      <InlineToolCall id="b9" label="Read" status="success" iconStyle="lucide" />,
    );
    const bar = container.querySelector('.inline-tool-call__bar');
    expect(bar?.className).toMatch(/h-8/);
  });
});

describe('KIND_TO_BADGE map', () => {
  const kinds: Array<Exclude<InlineToolKind, 'auto'>> = [
    'bash',
    'read',
    'write',
    'edit',
    'web-search',
    'web-fetch',
    'fs-list',
    'image-gen',
    'browser',
    'mcp-custom',
    'thinking',
    'done',
    'unknown',
  ];

  it('has an entry for every concrete InlineToolKind (no gaps)', () => {
    for (const kind of kinds) {
      expect(KIND_TO_BADGE[kind]).toBeDefined();
    }
  });

  it('maps bash → letter >', () => {
    const cfg = KIND_TO_BADGE['bash'];
    expect(cfg.kind).toBe('letter');
    if (cfg.kind === 'letter') expect(cfg.letter).toBe('>');
  });

  it('maps web-search → glyph', () => {
    expect(KIND_TO_BADGE['web-search'].kind).toBe('glyph');
  });

  it('maps thinking → glyph', () => {
    expect(KIND_TO_BADGE['thinking'].kind).toBe('glyph');
  });

  it('maps done → check', () => {
    expect(KIND_TO_BADGE['done'].kind).toBe('check');
  });

  it('maps mcp-custom → letter M', () => {
    const cfg = KIND_TO_BADGE['mcp-custom'];
    expect(cfg.kind).toBe('letter');
    if (cfg.kind === 'letter') expect(cfg.letter).toBe('M');
  });
});

describe('InlineToolCall, surface mark and failure reason', () => {
  it('starts a plain row with its words and stands the mark behind them', () => {
    const { container } = render(
      <InlineToolCall
        id="mark-0"
        label="Searched Gmail"
        status="success"
        iconStyle="plain"
        mark={<svg data-testid="mark" />}
        body={<p>Result</p>}
      />,
    );
    const label = container.querySelector('.inline-tool-call__label');
    const mark = container.querySelector('[data-badge-kind="mark"]');
    const chevron = container.querySelector('.inline-tool-call__chevron');

    expect(label?.previousElementSibling).toBeNull();
    expect(label?.nextElementSibling).toBe(mark);
    expect(mark?.nextElementSibling).toBe(chevron);
  });

  it('draws the mark in place of the glyph in the default icon style', () => {
    const { container } = render(
      <InlineToolCall
        id="mark-1"
        label="Searched Gmail"
        status="success"
        kind="mcp-custom"
        mark={<svg data-testid="mark" />}
      />,
    );
    expect(within(container).getByTestId('mark')).toBeTruthy();
    expect(container.querySelector('[data-badge-kind="mark"]')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(container.querySelector('.inline-tool-call__icon')).toBeNull();
  });

  it('keeps the glyph when no mark is supplied', () => {
    const { container } = render(
      <InlineToolCall id="mark-2" label="Searched Gmail" status="success" kind="mcp-custom" />,
    );
    expect(container.querySelector('[data-badge-kind="mark"]')).toBeNull();
    expect(container.querySelector('.inline-tool-call__icon')).not.toBeNull();
  });

  it('reads the reason as part of the label and drops the Error suffix', () => {
    const { container } = render(
      <InlineToolCall
        id="reason-1"
        label="Could not search Gmail"
        status="error"
        iconStyle="badge"
        errorReason="It took too long to respond."
      />,
    );
    expect(container.querySelector('.inline-tool-call__label')?.textContent).toBe(
      'Could not search Gmail. It took too long to respond.',
    );
    expect(container.querySelector('.inline-tool-call__suffix')).toBeNull();
    expect(container.querySelector('.inline-tool-call__bar')?.getAttribute('aria-label')).toBe(
      'Could not search Gmail. It took too long to respond.',
    );
  });

  it('shows no reason on a row that is still running', () => {
    const { container } = render(
      <InlineToolCall
        id="reason-2"
        label="Searching Gmail"
        status="running"
        iconStyle="badge"
        errorReason="It took too long to respond."
      />,
    );
    expect(container.querySelector('.inline-tool-call__label')?.textContent).toBe(
      'Searching Gmail',
    );
    expect(container.querySelector('.inline-tool-call__suffix')?.textContent).toBe('Running');
  });
});

// jsdom has no layout, so these hold the classes that share the row out, not the drawn widths.
describe('InlineToolCall, a long error beside the name', () => {
  const longError = `Traceback (most recent call last): ${'File "main.py", line 3, in <module> '.repeat(8)}`;

  it.each(['badge', 'lucide', 'plain'] as const)(
    'keeps the name from being squeezed and holds the error to one line: %s',
    (iconStyle) => {
      const { container } = render(
        <InlineToolCall
          id={`long-${iconStyle}`}
          label="Run code"
          status="error"
          iconStyle={iconStyle}
          errorMessage={longError}
          body={<pre>{longError}</pre>}
        />,
      );
      const label = container.querySelector('.inline-tool-call__label')!;
      const suffix = container.querySelector('.inline-tool-call__suffix')!;

      expect(label.classList.contains('shrink-0')).toBe(true);
      expect(label.classList.contains('flex-1')).toBe(false);
      expect(label.classList.contains('max-w-[60%]')).toBe(true);
      expect(suffix.classList.contains('shrink-0')).toBe(false);
      expect(suffix.classList.contains('min-w-0')).toBe(true);
      expect(suffix.classList.contains('truncate')).toBe(true);
    },
  );

  it('wraps the error where there is nothing to open', () => {
    const { container } = render(
      <InlineToolCall id="long-flat" label="Run code" status="error" errorMessage={longError} />,
    );
    const suffix = container.querySelector('.inline-tool-call__suffix')!;

    expect(suffix.classList.contains('truncate')).toBe(false);
    expect(suffix.classList.contains('break-words')).toBe(true);
  });
});
