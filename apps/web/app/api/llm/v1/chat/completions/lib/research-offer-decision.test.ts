import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

const mocks = vi.hoisted(() => ({ readGate: vi.fn() }));
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  readKillSwitchGate: mocks.readGate,
}));

import { offersDeepResearch, type ResearchOfferTurn } from './research-offer-decision';

const turn = (over: Partial<ResearchOfferTurn> = {}): ResearchOfferTurn => ({
  taskType: 'research',
  researchAsked: false,
  continuesAnswer: false,
  plan: 'premium',
  pickedModel: null,
  readLockdown: async () => false,
  killSwitchSubject: {} as ResearchOfferTurn['killSwitchSubject'],
  ...over,
});
const gateWithout = (...closed: string[]) => ({
  capabilityAllowed: (capability: string) => !closed.includes(capability),
});

describe('the offer to run Deep Research', () => {
  beforeEach(() => {
    mocks.readGate.mockResolvedValue(gateWithout());
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is made under an answer the router reads as research', async () => {
    expect(await offersDeepResearch(turn())).toBe(true);
    expect(
      await offersDeepResearch(
        turn({ pickedModel: { capabilities: { research: true }, contextWindow: 0 } }),
      ),
    ).toBe(true);
  });

  it.each<[string, Partial<ResearchOfferTurn>]>([
    ['another kind of question', { taskType: 'general' }],
    ['a research turn itself', { researchAsked: true }],
    ['Continue on an answer', { continuesAnswer: true }],
    ['a plan without Deep Research', { plan: 'free' }],
    ['Lockdown mode', { readLockdown: async () => true }],
    ['a Lockdown setting that could not be read', { readLockdown: async () => null }],
    [
      'a picked model that cannot do it',
      { pickedModel: { capabilities: { research: false, tools: false }, contextWindow: 8_000 } },
    ],
  ])('is not made for %s', async (_name, over) => {
    expect(await offersDeepResearch(turn(over))).toBe(false);
  });

  it.each(['canUseDeepResearch', 'canUseWebSearch'])(
    'is not made while %s is switched off',
    async (capability) => {
      mocks.readGate.mockResolvedValue(gateWithout(capability));
      expect(await offersDeepResearch(turn())).toBe(false);
    },
  );

  it('is not made when the switches cannot be read', async () => {
    mocks.readGate.mockRejectedValue(new Error('the flag store is away'));
    expect(await offersDeepResearch(turn())).toBe(false);
  });

  it('can be switched off', async () => {
    vi.stubEnv('AGI_RESEARCH_OFFER', '0');
    expect(await offersDeepResearch(turn())).toBe(false);
  });
});
