import { describe, expect, it, vi } from 'vitest';

import {
  UPGRADE_REASON_MAX_LENGTH,
  emitAppCommand,
  onAppCommand,
  openUpgrade,
  upgradeCommandDetailFrom,
  upgradeDialogArgsFrom,
} from './app-commands';

describe('openUpgrade', () => {
  it('opens the in-app plan dialog where a surface hosts one and does not navigate', () => {
    const openDialog = vi.fn();
    const navigate = vi.fn();
    const stop = onAppCommand('open-upgrade', openDialog);

    openUpgrade(navigate);
    stop();

    expect(openDialog).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('goes to the plans page where nothing hosts the dialog', () => {
    const navigate = vi.fn();

    openUpgrade(navigate);

    expect(navigate).toHaveBeenCalledWith('/pricing');
  });
});

describe('the open-upgrade detail', () => {
  it('carries the reason from openUpgrade to the listener, and still opens without navigating', () => {
    const received = vi.fn();
    const navigate = vi.fn();
    const stop = onAppCommand('open-upgrade', received);

    openUpgrade(navigate, { reason: 'Work handles long tasks.' });
    stop();

    expect(received).toHaveBeenCalledOnce();
    expect(upgradeCommandDetailFrom(received.mock.calls[0]?.[0])).toEqual({
      reason: 'Work handles long tasks.',
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('calls a listener with no argument for a bare command, as before', () => {
    const received = vi.fn();
    const stop = onAppCommand('open-upgrade', received);

    openUpgrade(vi.fn());
    emitAppCommand('open-upgrade');
    stop();

    expect(received).toHaveBeenCalledTimes(2);
    expect(received.mock.calls).toEqual([[], []]);
  });

  it('still goes to the plans page with a reason when nothing hosts the dialog', () => {
    const navigate = vi.fn();

    openUpgrade(navigate, { reason: 'Work handles long tasks.' });

    expect(navigate).toHaveBeenCalledWith('/pricing');
  });

  it.each([
    undefined,
    null,
    'a string',
    42,
    [],
    {},
    { reason: 7 },
    { reason: { text: 'nested' } },
    { reason: '' },
    { reason: '   ' },
    { reason: 'x'.repeat(UPGRADE_REASON_MAX_LENGTH + 1) },
  ])('ignores a detail that is not a bounded string reason (%j)', (detail) => {
    expect(upgradeCommandDetailFrom(detail)).toBeUndefined();
  });

  it('keeps a reason at the length limit and drops extra fields', () => {
    const reason = 'x'.repeat(UPGRADE_REASON_MAX_LENGTH);

    expect(upgradeCommandDetailFrom({ reason, other: 'ignored' })).toEqual({ reason });
  });

  it('carries a plan tier with the reason from openUpgrade to the listener', () => {
    const received = vi.fn();
    const stop = onAppCommand('open-upgrade', received);

    openUpgrade(vi.fn(), { reason: 'Work handles long tasks.', targetTier: 'premium' });
    stop();

    expect(upgradeCommandDetailFrom(received.mock.calls[0]?.[0])).toEqual({
      reason: 'Work handles long tasks.',
      targetTier: 'premium',
    });
    expect(upgradeDialogArgsFrom(received.mock.calls[0]?.[0])).toEqual([
      'premium',
      { reason: 'Work handles long tasks.' },
    ]);
  });

  it('treats an empty detail as a bare command', () => {
    const received = vi.fn();
    const stop = onAppCommand('open-upgrade', received);

    openUpgrade(vi.fn(), {});
    stop();

    expect(received.mock.calls).toEqual([[]]);
  });

  it.each([
    'free',
    'enterprise',
    'Premium',
    'not-a-plan',
    '',
    7,
    null,
    { tier: 'premium' },
    ['premium'],
  ])('ignores a target tier that is not a known paid plan (%j)', (targetTier) => {
    expect(upgradeCommandDetailFrom({ targetTier })).toBeUndefined();
    expect(upgradeDialogArgsFrom({ targetTier })).toEqual([null, undefined]);
  });

  it('keeps a valid tier when the reason is invalid, and the reason when the tier is invalid', () => {
    expect(upgradeCommandDetailFrom({ reason: 7, targetTier: 'max' })).toEqual({
      targetTier: 'max',
    });
    expect(upgradeCommandDetailFrom({ reason: 'Fine.', targetTier: 'bogus' })).toEqual({
      reason: 'Fine.',
    });
  });

  it('gives a bare open the dialog defaults', () => {
    expect(upgradeDialogArgsFrom(undefined)).toEqual([null, undefined]);
  });

  it('ignores a detail a page script put on the window event', () => {
    const received = vi.fn();
    const stop = onAppCommand('open-upgrade', (detail) =>
      received(upgradeCommandDetailFrom(detail)),
    );

    window.dispatchEvent(
      new CustomEvent('agi:open-upgrade', { cancelable: true, detail: { reason: { x: 1 } } }),
    );
    stop();

    expect(received).toHaveBeenCalledWith(undefined);
  });
});
