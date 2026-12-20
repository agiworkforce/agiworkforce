import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { PRODUCT_NAMES, type BillingPlanTier } from '@agiworkforce/types';
import { resolvePlanLockLabel } from '@agiworkforce/unified-chat/model-picker';
import { CommandPalette } from './CommandPalette';
import { AVAILABLE_MODELS, useModelStore } from '@/shared/stores/model-store';
import { modelLock, planLockRowLabel } from '@/features/chat/lib/model-plan-admission';
import { agiWorkLowestPlan, agiWorkUpgradeReason } from '@/features/chat/lib/agiwork-access';
import { PENDING_CONVERSATION_KEY, useChatStore } from '@shared/stores/web-chat-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { onAppCommand, upgradeCommandDetailFrom } from '@shared/lib/app-commands';

type ScanModule0 = typeof import('@agiworkforce/ui');

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/chat',
}));

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'dark', setTheme: vi.fn() }),
}));

vi.mock('@/lib/identity/client', () => ({
  useSession: () => ({ isLoaded: true, isSignedIn: true, userId: 'user-command-palette' }),
  useCurrentUser: () => ({
    isLoaded: true,
    isSignedIn: true,
    user: { id: 'user-command-palette', publicMetadata: {} },
  }),
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
      open ? <div data-testid="dialog">{children}</div> : null,
    DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
    DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  };
});

const NEW_WORK = `New ${PRODUCT_NAMES.work}`;

function named(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
}

function signInOn(tier: BillingPlanTier) {
  useBillingStore.setState({
    subscription: {
      tier,
      display_name: tier,
      status: 'active',
      current_period_end: null,
      plan_name: tier,
    },
  });
}

function openModelMenu() {
  render(<CommandPalette open onOpenChange={vi.fn()} />);
  fireEvent.click(screen.getByText('Switch AI Model'));
}

const planLocked = AVAILABLE_MODELS.find((model) => {
  const lock = modelLock(model, 'free');
  return lock.locked && lock.kind === 'tier' && resolvePlanLockLabel(model.id) !== null;
});
const freeAdmitted = AVAILABLE_MODELS.find((model) => !modelLock(model, 'free').locked);

beforeEach(() => {
  push.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 404 })),
  );
  useChatStore.getState().reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  useBillingStore.setState({ subscription: null, initialized: false });
});

describe('the command palette applies the composer picker plan locks (WEB-COMMAND-PALETTE-PLAN-ADMISSION-01)', () => {
  it('shows a model the plan does not include as locked, and asks for an upgrade instead of switching', () => {
    expect(planLocked).toBeDefined();
    signInOn('free');
    const before = useModelStore.getState().selectedModelId;
    const openDialog = vi.fn();
    const stop = onAppCommand('open-upgrade', openDialog);
    try {
      openModelMenu();
      const row = screen.getByRole('option', { name: named(planLocked!.name) });
      expect(row).toHaveTextContent(planLockRowLabel(resolvePlanLockLabel(planLocked!.id)!));
      fireEvent.click(row);
    } finally {
      stop();
    }
    expect(openDialog).toHaveBeenCalledTimes(1);
    expect(useModelStore.getState().selectedModelId).toBe(before);
  });

  it('still switches to a model the plan includes', () => {
    expect(freeAdmitted).toBeDefined();
    signInOn('free');
    openModelMenu();
    fireEvent.click(screen.getAllByRole('option', { name: named(freeAdmitted!.name) })[0]!);
    expect(useModelStore.getState().selectedModelId).toBe(freeAdmitted!.id);
  });

  it('offers no model until the plan is known, as the composer picker waits', () => {
    useBillingStore.setState({ subscription: null, initialized: false, isLoading: true });
    render(<CommandPalette open onOpenChange={vi.fn()} />);
    expect(screen.queryByText('Switch AI Model')).toBeNull();
    for (const model of AVAILABLE_MODELS) {
      expect(screen.queryByRole('option', { name: named(model.name) })).toBeNull();
    }
  });
});

describe(`the command palette gates ${NEW_WORK} as the composer does`, () => {
  it(`asks a plan without ${PRODUCT_NAMES.work} to upgrade instead of turning it on`, () => {
    signInOn('free');
    const openDialog = vi.fn();
    const stop = onAppCommand('open-upgrade', openDialog);
    try {
      render(<CommandPalette open onOpenChange={vi.fn()} />);
      const row = screen.getByRole('option', { name: named(NEW_WORK) });
      expect(row).toHaveTextContent(agiWorkUpgradeReason());
      fireEvent.click(row);
    } finally {
      stop();
    }
    expect(upgradeCommandDetailFrom(openDialog.mock.calls[0]?.[0])).toEqual({
      targetTier: agiWorkLowestPlan(),
      reason: agiWorkUpgradeReason(),
    });
    expect(useChatStore.getState().getComposerToggles(PENDING_CONVERSATION_KEY).workMode).not.toBe(
      'agiwork',
    );
    expect(push).not.toHaveBeenCalledWith('/chat');
  });

  it(`starts ${PRODUCT_NAMES.work} on the lowest plan that includes it`, () => {
    signInOn(agiWorkLowestPlan()!);
    render(<CommandPalette open onOpenChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('option', { name: named(NEW_WORK) }));
    expect(useChatStore.getState().getComposerToggles(PENDING_CONVERSATION_KEY).workMode).toBe(
      'agiwork',
    );
    expect(push).toHaveBeenCalledWith('/chat');
  });

  it(`hides ${NEW_WORK} while the plan is unknown`, () => {
    useBillingStore.setState({ subscription: null, initialized: false, isLoading: true });
    render(<CommandPalette open onOpenChange={vi.fn()} />);
    expect(screen.queryByRole('option', { name: named(NEW_WORK) })).toBeNull();
  });
});
