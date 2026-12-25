import { beforeEach, describe, expect, it, vi } from 'vitest';

const navMocks = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND');
  }),
}));

const authMocks = vi.hoisted(() => ({ auth: vi.fn(async () => ({ userId: 'user_1' })) }));

vi.mock('next/navigation', () => navMocks);
vi.mock('@clerk/nextjs/server', () => ({ auth: () => authMocks.auth() }));
vi.mock('./UpgradeOrderScreen', () => ({
  UpgradeOrderScreen: ({ plan }: Record<string, string>) => (
    <div data-testid="order-screen" data-plan={plan} />
  ),
}));

import UpgradePlanPage from './page';

function open(plan: string) {
  return UpgradePlanPage({ params: Promise.resolve({ plan }) });
}

describe('/upgrade/[plan] guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.auth.mockResolvedValue({ userId: 'user_1' });
  });

  it('sends Team to the pricing Team card, which opens on yearly billing with a seat picker', async () => {
    // Team is priced per seat, and the seat count and interval are chosen on
    // /pricing. This screen has no picker for either, so rendering it would
    // silently sell a single monthly seat.
    await expect(open('team')).rejects.toThrow('REDIRECT:/pricing#pricing-team-title');
  });

  it('moves a link made before the plan keys were renamed to the current one', async () => {
    await expect(open('max_15x')).rejects.toThrow('REDIRECT:/upgrade/ultra');
    await expect(open('pro')).rejects.toThrow('REDIRECT:/upgrade/premium');
  });

  it('opens the choice of plans for a link to the removed Basic plan', async () => {
    await expect(open('basic')).rejects.toThrow(/^REDIRECT:\/upgrade$/);
  });

  it('404s a plan that is not on the individual upgrade ladder', async () => {
    await expect(open('bogus')).rejects.toThrow('NOT_FOUND');
  });

  it('sends a signed-out visitor to log in and back to the plan they picked', async () => {
    authMocks.auth.mockResolvedValue({ userId: null } as never);

    await expect(open('ultra')).rejects.toThrow(
      'REDIRECT:/session-expired?redirectTo=%2Fupgrade%2Fultra',
    );
  });

  it('orders an individual plan with nothing but the plan, since it is sold monthly only', async () => {
    const page = await open('premium');
    expect(page.props.children.props).toEqual({ plan: 'premium' });
  });
});
