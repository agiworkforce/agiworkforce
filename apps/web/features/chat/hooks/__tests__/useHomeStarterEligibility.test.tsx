import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { useBillingStore } from '@shared/stores/web-auth-store';

interface ConnectorState {
  connectedIds: Set<string>;
  availableIds: Set<string>;
  loading: boolean;
  error: string | null;
}

const mocks = vi.hoisted(() => ({
  connectors: {
    connectedIds: new Set<string>(),
    availableIds: new Set<string>(),
    loading: false,
    error: null,
  } as ConnectorState,
  canUseImages: true,
  media: { status: 'ready', enabled: true } as {
    status: 'loading' | 'ready' | 'error';
    enabled: boolean;
  },
  connectorsDecision: null as null | { allowed: boolean; reason: string },
}));

type UseConnectorsModule = typeof import('@/features/connectors/hooks/use-connectors');
vi.mock('@/features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<UseConnectorsModule>()),
  useConnectors: () => mocks.connectors,
}));

type MediaAvailabilityModule = typeof import('../use-media-model-availability');
vi.mock('../use-media-model-availability', async (importOriginal) => ({
  ...(await importOriginal<MediaAvailabilityModule>()),
  useMediaModelAvailability: () => ({
    status: mocks.media.status,
    error: null,
    admissionFor: () => (mocks.media.enabled ? { state: 'enabled' } : { state: 'disabled' }),
    retry: () => undefined,
  }),
}));

type UnifiedChatModule = typeof import('@agiworkforce/unified-chat');
vi.mock('@agiworkforce/unified-chat', async (importOriginal) => ({
  ...(await importOriginal<UnifiedChatModule>()),
  useCapability: () => mocks.canUseImages,
  useCapabilityDecision: () => mocks.connectorsDecision,
}));

import {
  CONNECTOR_SUGGESTIONS_DISMISSED_KEY,
  useHomeStarterEligibility,
  useImageGenerationAllowed,
} from '../use-home-starter-eligibility';
import { BOUNDED_WAIT_MS } from '@shared/hooks/use-bounded-wait';

const CONNECTABLE_IDS = ['gmail', 'google-calendar', 'google-drive'];

function setConnectors(overrides: Partial<ConnectorState> = {}) {
  mocks.connectors = {
    connectedIds: new Set<string>(),
    availableIds: new Set(CONNECTABLE_IDS),
    loading: false,
    error: null,
    ...overrides,
  };
}

function setBilling(state: 'ready' | 'loading' | 'failed') {
  useBillingStore.setState({
    user: { id: 'fixture-user' },
    subscription:
      state === 'ready'
        ? {
            tier: 'premium',
            display_name: 'premium',
            status: 'active',
            current_period_end: null,
            plan_name: 'premium',
          }
        : null,
    initialized: state !== 'loading',
    isLoading: state === 'loading',
    unauthenticated: false,
    error: state === 'failed' ? 'Could not load your plan.' : null,
  });
}

function renderEligibility(
  options: { isFreeTrial?: boolean; hostCanGenerateImage?: boolean } = {},
) {
  return renderHook(() =>
    useHomeStarterEligibility({
      isFreeTrial: options.isFreeTrial ?? false,
      hostCanGenerateImage: options.hostCanGenerateImage ?? true,
    }),
  );
}

describe('useHomeStarterEligibility', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.canUseImages = true;
    mocks.media = { status: 'ready', enabled: true };
    mocks.connectorsDecision = null;
    setConnectors();
    setBilling('ready');
  });

  afterEach(() => {
    useBillingStore.setState({
      user: null,
      subscription: null,
      initialized: false,
      isLoading: true,
      error: null,
    });
  });

  it('offers image generation when the plan, the capability and the host all allow it', () => {
    const { result } = renderEligibility();
    expect(result.current.isEligible('imageGeneration')).toBe(true);
  });

  it('reads the same plan answer as the + menu: a Free account is not offered Create image', () => {
    const { result } = renderEligibility({ isFreeTrial: true });
    expect(result.current.isEligible('imageGeneration')).toBe(false);
  });

  it('does not offer image generation without the capability or a host that runs the turn', () => {
    mocks.canUseImages = false;
    expect(renderEligibility().result.current.isEligible('imageGeneration')).toBe(false);
    mocks.canUseImages = true;
    expect(
      renderEligibility({ hostCanGenerateImage: false }).result.current.isEligible(
        'imageGeneration',
      ),
    ).toBe(false);
  });

  it('does not offer image generation where no picture model can run, as the + menu says', () => {
    mocks.media = { status: 'ready', enabled: false };
    const none = renderEligibility().result.current;
    expect(none.isEligible('imageGeneration')).toBe(false);
    expect(none.settled).toBe(true);
  });

  it('waits for the list of picture models, and does without the starter when it cannot be read', () => {
    mocks.media = { status: 'loading', enabled: false };
    expect(renderEligibility().result.current.settled).toBe(false);
    expect(renderEligibility({ isFreeTrial: true }).result.current.settled).toBe(true);
    mocks.media = { status: 'error', enabled: true };
    const failed = renderEligibility().result.current;
    expect(failed.settled).toBe(true);
    expect(failed.isEligible('imageGeneration')).toBe(false);
  });

  it('gives a list of picture models that hangs three seconds, then does without for good', () => {
    vi.useFakeTimers();
    try {
      mocks.media = { status: 'loading', enabled: true };
      const { result, rerender } = renderEligibility();
      act(() => vi.advanceTimersByTime(BOUNDED_WAIT_MS - 1));
      expect(result.current.settled).toBe(false);
      act(() => vi.advanceTimersByTime(1));
      expect(result.current.settled).toBe(true);
      expect(result.current.isEligible('imageGeneration')).toBe(false);

      mocks.media = { status: 'ready', enabled: true };
      rerender();
      expect(result.current.isEligible('imageGeneration')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts Image as ineligible when the billing read failed, and still settles', () => {
    setBilling('failed');
    const { result } = renderEligibility();
    expect(result.current.isEligible('imageGeneration')).toBe(false);
    expect(result.current.settled).toBe(true);
  });

  it('is not settled while the plan is still loading', () => {
    setBilling('loading');
    expect(renderEligibility().result.current.settled).toBe(false);
  });

  it('is not settled while connectors load, and settles together once they answer', () => {
    setConnectors({ loading: true });
    const { result, rerender } = renderEligibility();
    expect(result.current.settled).toBe(false);
    expect(result.current.isEligible('connectableApps')).toBe(false);
    setConnectors();
    rerender();
    expect(result.current.settled).toBe(true);
    expect(result.current.isEligible('connectableApps')).toBe(true);
  });

  it('counts Connect as ineligible when connectors failed to load, and still settles', () => {
    setConnectors({ error: 'Could not load connectors. Try again later.' });
    const { result } = renderEligibility();
    expect(result.current.isEligible('connectableApps')).toBe(false);
    expect(result.current.settled).toBe(true);
  });

  it('hides Connect once three apps are connected, even with another left to connect', () => {
    const fourth = 'notion';
    const availableIds = new Set([...CONNECTABLE_IDS, fourth]);
    setConnectors({ connectedIds: new Set(CONNECTABLE_IDS.slice(0, 2)), availableIds });
    expect(renderEligibility().result.current.isEligible('connectableApps')).toBe(true);
    setConnectors({ connectedIds: new Set(CONNECTABLE_IDS), availableIds });
    expect(renderEligibility().result.current.isEligible('connectableApps')).toBe(false);
  });

  it('hides Connect when no app is available or every available app is connected', () => {
    setConnectors({ availableIds: new Set<string>() });
    expect(renderEligibility().result.current.isEligible('connectableApps')).toBe(false);
    const connected = CONNECTABLE_IDS.slice(0, 2);
    setConnectors({ connectedIds: new Set(connected), availableIds: new Set(connected) });
    expect(renderEligibility().result.current.isEligible('connectableApps')).toBe(false);
  });

  it('ignores device-only and high-impact apps when looking for one to connect', () => {
    const deviceOnly = CONNECTORS.find((connector) => connector.category === 'Exclusive');
    const highImpact = CONNECTORS.find((connector) => connector.riskClass === 'high-impact');
    const ids = [deviceOnly?.id, highImpact?.id].filter((id): id is string => Boolean(id));
    expect(ids.length).toBeGreaterThan(0);
    setConnectors({ availableIds: new Set(ids) });
    expect(renderEligibility().result.current.isEligible('connectableApps')).toBe(false);
  });

  it('hides Connect for a person who dismissed the old connector link in this browser', () => {
    window.localStorage.setItem(CONNECTOR_SUGGESTIONS_DISMISSED_KEY, 'true');
    expect(renderEligibility().result.current.isEligible('connectableApps')).toBe(false);
  });

  it('still offers Connect when reading the dismissal throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });
    expect(renderEligibility().result.current.isEligible('connectableApps')).toBe(true);
    vi.restoreAllMocks();
  });

  it('follows the capability decision: a plan that must upgrade for connectors is not offered Connect', () => {
    mocks.connectorsDecision = { allowed: false, reason: 'requires_upgrade' };
    const { result } = renderEligibility();
    expect(result.current.isEligible('connectableApps')).toBe(false);
    expect(result.current.settled).toBe(true);
  });

  it('does not treat another denial reason as a plan gate', () => {
    mocks.connectorsDecision = { allowed: false, reason: 'blocked_by_workspace' };
    expect(renderEligibility().result.current.isEligible('connectableApps')).toBe(true);
  });

  it('exposes the image answer on its own for the composer', () => {
    const { result } = renderHook(() => useImageGenerationAllowed(false));
    expect(result.current).toBe(true);
    act(() => setBilling('loading'));
    expect(renderHook(() => useImageGenerationAllowed(false)).result.current).toBe(false);
  });
});
