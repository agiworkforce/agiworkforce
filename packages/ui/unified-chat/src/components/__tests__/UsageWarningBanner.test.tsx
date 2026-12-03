import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { selectUsageWarning } from '@agiworkforce/types';
import { UsageWarningBanner } from '../UsageWarningBanner';

afterEach(cleanup);

const warning = selectUsageWarning([{ bucket: 'weekly', percentRemaining: 25 }]);
const critical = selectUsageWarning([{ bucket: 'session', percentRemaining: 5 }]);

describe('UsageWarningBanner', () => {
  it('stops prompting while the page is idle and returns on interaction', () => {
    vi.useFakeTimers();
    try {
      render(<UsageWarningBanner warning={critical} />);
      fireEvent.pointerDown(document);
      expect(screen.getByRole('status')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.queryByRole('status')).toBeNull();
      fireEvent.keyDown(document);
      expect(screen.getByRole('status')).toBeTruthy();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('renders nothing when there is nothing to warn about', () => {
    const { container } = render(<UsageWarningBanner warning={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('names the limit in prose', () => {
    render(<UsageWarningBanner warning={warning} />);
    expect(screen.getByText('75% used this week')).toBeTruthy();
  });

  it('escalates for the binding limit when it is nearly gone', () => {
    render(<UsageWarningBanner warning={critical} />);
    const banner = screen.getByTestId('usage-warning-banner');
    expect(banner.getAttribute('data-severity')).toBe('critical');
    expect(banner.getAttribute('data-bucket')).toBe('session');
  });

  it('announces as status, not alert', () => {
    render(<UsageWarningBanner warning={warning} />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders no upgrade affordance when the host passed no handler', () => {
    render(<UsageWarningBanner warning={warning} />);
    expect(screen.queryByText('Get more usage')).toBeNull();
  });

  it('renders the upgrade action when one exists', () => {
    const onUpgrade = vi.fn();
    render(<UsageWarningBanner warning={warning} onUpgrade={onUpgrade} />);
    fireEvent.click(screen.getByText('Get more usage'));
    expect(onUpgrade).toHaveBeenCalledTimes(1);
  });

  it('names the upgrade action as the host asks', () => {
    const onUpgrade = vi.fn();
    render(<UsageWarningBanner warning={warning} onUpgrade={onUpgrade} upgradeLabel="Upgrade" />);
    fireEvent.click(screen.getByText('Upgrade'));
    expect(onUpgrade).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Get more usage')).toBeNull();
  });

  it('is not dismissible when the host cannot honour a dismissal', () => {
    render(<UsageWarningBanner warning={warning} />);
    expect(screen.queryByLabelText('Dismiss usage warning')).toBeNull();
  });

  it('gives the dismiss button a 44 px target on touch screens', () => {
    render(<UsageWarningBanner warning={warning} onDismiss={() => {}} />);
    const dismiss = screen.getByRole('button', { name: 'Dismiss usage warning' });
    expect(dismiss.className).toContain('pointer-coarse:after:-inset-2.5');
    expect(dismiss.className).toContain('relative');
  });

  it('dismisses when the host can', () => {
    const onDismiss = vi.fn();
    render(<UsageWarningBanner warning={warning} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByLabelText('Dismiss usage warning'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('shows a reset line only when the server supplied an instant', () => {
    const withReset = selectUsageWarning(
      [{ bucket: 'weekly', percentRemaining: 20, resetAt: '2026-08-05T12:00:00.000Z' }],
      Date.parse('2026-08-05T09:00:00.000Z'),
    );
    render(<UsageWarningBanner warning={withReset} />);
    expect(screen.getByText('Resets in 3 hours')).toBeTruthy();
  });

  it('omits the reset line rather than inventing one', () => {
    render(<UsageWarningBanner warning={warning} />);
    expect(screen.queryByText(/Resets in/)).toBeNull();
  });

  it('shows a note on its own line, wrapping rather than cut off', () => {
    render(
      <UsageWarningBanner
        warning={{
          bucket: 'session',
          severity: 'warning',
          percentRemaining: 0,
          headline: 'You have used your 50 credits for this 5-hour window',
          note: 'Now using extra usage · 999.8 credits left',
          resetLabel: null,
        }}
      />,
    );
    const note = screen.getByText('Now using extra usage · 999.8 credits left');
    expect(note.className).toContain('line-clamp-2');
    expect(note.className).not.toContain('truncate');
  });

  it('keeps the headline to one line at the body-small size, with the full text on hover', () => {
    render(<UsageWarningBanner warning={warning} onUpgrade={() => {}} onDismiss={() => {}} />);
    const headline = screen.getByText('75% used this week');
    expect(headline.className).toContain('text-[length:var(--type-body-small-size)]');
    expect(headline.className).toContain('truncate');
    expect(headline.className).not.toContain('line-clamp');
    expect(headline.className).not.toContain('text-xs');
    expect(headline.getAttribute('title')).toBe('75% used this week');
    expect(headline.parentElement?.className).toContain('min-w-0');
  });

  it('keeps the reset label on its own line under the headline', () => {
    const withReset = selectUsageWarning(
      [{ bucket: 'weekly', percentRemaining: 20, resetAt: '2026-08-05T12:00:00.000Z' }],
      Date.parse('2026-08-05T09:00:00.000Z'),
    );
    render(<UsageWarningBanner warning={withReset} />);
    const headline = screen.getByText('80% used this week');
    const reset = screen.getByText('Resets in 3 hours');
    expect(reset.tagName).toBe('P');
    expect(reset.parentElement).toBe(headline.parentElement);
    expect(headline.nextElementSibling).toBe(reset);
  });

  it('grows the actions to a 44 px height on touch screens inside the bar', () => {
    render(<UsageWarningBanner warning={warning} onUpgrade={() => {}} onDismiss={() => {}} />);
    const upgrade = screen.getByRole('button', { name: 'Get more usage' });
    expect(upgrade.className).toContain('pointer-coarse:min-h-11');
    expect(upgrade.className).not.toContain('after:-inset-y');
    const dismiss = screen.getByRole('button', { name: 'Dismiss usage warning' });
    expect(dismiss.className).toContain('pointer-coarse:h-11');
  });

  it('shows a Free account no share, only the Upgrade action', () => {
    const free = selectUsageWarning([{ bucket: 'weekly', percentRemaining: 20 }], Date.now(), {
      planTier: 'free',
    });
    render(<UsageWarningBanner warning={free} onUpgrade={() => {}} upgradeLabel="Upgrade" />);
    const banner = screen.getByTestId('usage-warning-banner');
    expect(banner.textContent).not.toMatch(/%|credit/i);
    expect(banner.querySelector('[role="progressbar"], progress, meter')).toBeNull();
    expect(screen.getByRole('button', { name: 'Upgrade' })).toBeTruthy();
  });

  describe('attached to a composer card', () => {
    it('owns no outer border, radius or margin, only a divider and the inherited top radius', () => {
      render(<UsageWarningBanner warning={warning} attached />);
      const banner = screen.getByTestId('usage-warning-banner');
      expect(banner.dataset['attached']).toBe('true');
      expect(banner.className).toContain('rounded-t-[inherit]');
      expect(banner.className).toContain('border-b');
      expect(banner.className).not.toMatch(
        /(^|\s)(border|border-x|border-t|rounded-xl|mb-2)(\s|$)/,
      );
    });

    it('does the same for the critical tone', () => {
      render(<UsageWarningBanner warning={critical} attached />);
      const banner = screen.getByTestId('usage-warning-banner');
      expect(banner.className).toContain('rounded-t-[inherit]');
      expect(banner.className).not.toMatch(/(^|\s)(border|border-x|border-t|rounded-xl)(\s|$)/);
    });

    it('keeps the usage text first and the upgrade link and dismiss button on the right', () => {
      render(
        <UsageWarningBanner warning={warning} attached onUpgrade={() => {}} onDismiss={() => {}} />,
      );
      const children = Array.from(screen.getByTestId('usage-warning-banner').children);
      expect(children[0]?.textContent).toContain('75% used this week');
      expect(children[1]?.textContent).toBe('Get more usage');
      expect(children[2]?.getAttribute('aria-label')).toBe('Dismiss usage warning');
    });

    it('leaves nothing behind once the warning clears', () => {
      const { container, rerender } = render(<UsageWarningBanner warning={warning} attached />);
      expect(container.firstElementChild).not.toBeNull();
      rerender(<UsageWarningBanner warning={null} attached />);
      expect(container.innerHTML).toBe('');
    });
  });

  it('stands alone as one fully rounded box when no card hosts it', () => {
    const { container } = render(<UsageWarningBanner warning={warning} />);
    const banner = container.firstElementChild as HTMLElement;
    expect(banner.className).toContain('rounded-xl');
    expect(banner.className).not.toContain('rounded-t-xl');
  });
});
