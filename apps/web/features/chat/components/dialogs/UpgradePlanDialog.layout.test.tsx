import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@features/billing/hooks/use-upgrade-waitlist', () => ({
  resolveUpgradeWaitlistStatus: vi.fn(),
  useUpgradeWaitlistStatus: () => ({
    status: null,
    recordJoined: vi.fn(),
    recordAccessGranted: vi.fn(),
  }),
}));
vi.mock('@shared/components/ServiceNotices', () => ({
  ServiceNotices: ({ scope }: { scope: string }) => (
    <div data-testid="service-notices" data-scope={scope} />
  ),
}));

import { UpgradePlanDialog } from './UpgradePlanDialog';

const REM_PER_STEP = 0.25;

function spacing(className: string, prefixes: readonly string[]): number {
  for (const token of className.split(/\s+/)) {
    for (const prefix of prefixes) {
      const match = new RegExp(`^${prefix}-(\\d+(?:\\.\\d+)?)$`).exec(token);
      if (match) return Number(match[1]) * REM_PER_STEP;
    }
  }
  return 0;
}

function reservedRightGutterRem(from: HTMLElement, root: HTMLElement): number {
  let total = 0;
  let node: HTMLElement | null = from;
  while (node) {
    total += spacing(node.className, ['pe', 'px', 'p']);
    if (node === root) break;
    node = node.parentElement;
  }
  return total;
}

describe('UpgradePlanDialog header, close control has its own space', () => {
  it('reserves at least the close button footprint to the right of the heading', () => {
    render(
      <UpgradePlanDialog
        open
        onOpenChange={vi.fn()}
        currentTier="free"
        waitlistApplies
        onUpgrade={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog');
    const close = screen.getByRole('button', { name: 'Close upgrade plan dialog' });
    const heading = screen
      .getAllByRole('heading', { name: 'Upgrade your plan' })
      .find((candidate) => !candidate.closest('.sr-only'));

    expect(close.parentElement).toBe(dialog);
    expect(close.className).toContain('absolute');

    const closeFootprintRem = spacing(close.className, ['end']) + spacing(close.className, ['w']);
    expect(closeFootprintRem).toBeGreaterThan(0);

    const headerRow = heading?.closest('.flex.items-start.justify-between') as HTMLElement | null;
    expect(headerRow).not.toBeNull();

    const reserved = reservedRightGutterRem(headerRow!, dialog);
    expect(
      reserved,
      `header row reserves ${String(reserved)}rem but the close control covers the first ${String(
        closeFootprintRem,
      )}rem of the dialog's right edge`,
    ).toBeGreaterThanOrEqual(closeFootprintRem);
  });
});

describe('UpgradePlanDialog footer stays reachable', () => {
  it('caps the card once and scrolls only the plans, outside the footer', () => {
    render(
      <UpgradePlanDialog
        open
        onOpenChange={vi.fn()}
        currentTier="free"
        waitlistApplies
        onUpgrade={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog');
    const body = screen.getByTestId('upgrade-dialog-body');
    const footer = screen.getByTestId('upgrade-dialog-footer');
    expect(dialog).toHaveClass('flex', 'flex-col', 'overflow-hidden');
    expect(body).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto');
    expect(body.className).not.toMatch(/max-h-/);
    expect(footer).toHaveClass('shrink-0', 'text-sm');
    expect(footer).not.toHaveClass('text-caption');
    expect(body.contains(footer)).toBe(false);
    expect(footer.querySelector('a[href="/refund-policy"]')).not.toBeNull();
    expect(footer.querySelector('a[href="/pricing"]')).not.toBeNull();
  });
});

describe('UpgradePlanDialog opening focus', () => {
  it('opens on its title, so focus never scrolls the plans out of view', async () => {
    render(
      <UpgradePlanDialog
        open
        onOpenChange={vi.fn()}
        currentTier="free"
        waitlistApplies
        onUpgrade={vi.fn()}
      />,
    );

    const heading = screen
      .getAllByRole('heading', { name: 'Upgrade your plan' })
      .find((candidate) => !candidate.closest('.sr-only'));
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});
