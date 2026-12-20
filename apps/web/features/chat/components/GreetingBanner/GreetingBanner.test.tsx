import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ReactI18nextModule = typeof import('react-i18next');
type UnifiedChatModule = typeof import('@agiworkforce/unified-chat');
type PreferencesClientModule = typeof import('@/app/settings/_lib/preferences-client');
type AuthStoreModule = typeof import('@shared/stores/authentication-store');
type BillingStoreModule = typeof import('@shared/stores/web-auth-store');

interface AuthSnapshot {
  user: { id: string; name?: string } | null;
  initialized: boolean;
  isLoading: boolean;
}

const bannerMocks = vi.hoisted(() => ({
  auth: { user: null, initialized: false, isLoading: true } as AuthSnapshot,
  canonicalUser: null as null | {
    id: string;
    name?: string;
    profile?: { preferred_name?: string | null };
  },
  renders: [] as Array<{ headline: string | undefined; visible: boolean }>,
  resolvePreference: null as null | ((value: Record<string, unknown>) => void),
  rejectPreference: null as null | ((error: unknown) => void),
  reads: 0,
}));

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<ReactI18nextModule>()),
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<UnifiedChatModule>();
  return {
    ...actual,
    BrandedGreeting: ({ headline, className }: { headline?: string; className?: string }) => {
      const visible = !(className ?? '').split(/\s+/).includes('invisible');
      bannerMocks.renders.push({ headline, visible });
      return <h1 className={className}>{headline}</h1>;
    },
  };
});

vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<PreferencesClientModule>()),
  fetchStoredPreferenceNamespace: () => {
    bannerMocks.reads += 1;
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      bannerMocks.resolvePreference = resolve;
      bannerMocks.rejectPreference = reject;
    });
  },
}));

vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<AuthStoreModule>()),
  useAuthStore: () => bannerMocks.auth,
}));

vi.mock('@shared/stores/web-auth-store', async (importOriginal) => ({
  ...(await importOriginal<BillingStoreModule>()),
  useBillingStore: (selector: (state: { user: typeof bannerMocks.canonicalUser }) => unknown) =>
    selector({ user: bannerMocks.canonicalUser }),
}));

const { GreetingBanner } = await import('./GreetingBanner');
const { NAME_PREFERENCE_READ_DEADLINE_MS } = await import('./useNameOptedOut');
const { PREFERENCE_NAMESPACE_SAVED_EVENT } = await import('@/app/settings/_lib/preferences-client');

let accountSequence = 0;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 3, 10, 0, 0));
  bannerMocks.renders = [];
  bannerMocks.canonicalUser = null;
  bannerMocks.resolvePreference = null;
  bannerMocks.rejectPreference = null;
  bannerMocks.reads = 0;
  accountSequence += 1;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function signedInAs(name: string): AuthSnapshot {
  return { user: { id: `acct-${accountSequence}`, name }, initialized: true, isLoading: false };
}

function visibleHeadlines(): Array<string | undefined> {
  return bannerMocks.renders.filter((r) => r.visible).map((r) => r.headline);
}

describe('GreetingBanner never shows a headline it will change', () => {
  it('never shows the name to an account that switched names off', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');

    render(<GreetingBanner />);
    expect(visibleHeadlines()).toEqual([]);

    await act(async () => {
      bannerMocks.resolvePreference?.({ preferredName: '' });
    });

    expect(visibleHeadlines().length).toBeGreaterThan(0);
    expect(visibleHeadlines().every((headline) => headline === 'Good morning')).toBe(true);
  });

  it('shows the named headline first for an account with names on, never the nameless one', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');

    render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.resolvePreference?.({});
    });

    expect(visibleHeadlines().length).toBeGreaterThan(0);
    expect(visibleHeadlines().every((headline) => headline === 'Good morning, Jane')).toBe(true);
  });

  it('holds the line while the account loads, then shows the name without a nameless frame', async () => {
    bannerMocks.auth = { user: null, initialized: false, isLoading: true };

    const { rerender } = render(<GreetingBanner />);
    expect(visibleHeadlines()).toEqual([]);

    bannerMocks.auth = signedInAs('Jane Doe');
    rerender(<GreetingBanner />);
    await act(async () => {
      bannerMocks.resolvePreference?.({});
    });

    expect(visibleHeadlines().length).toBeGreaterThan(0);
    expect(visibleHeadlines().every((headline) => headline === 'Good morning, Jane')).toBe(true);
  });

  it('leaves the name out when the preference cannot be read, instead of hiding the line', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');

    render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.rejectPreference?.(new Error('offline'));
    });

    expect(visibleHeadlines().length).toBeGreaterThan(0);
    expect(visibleHeadlines().every((headline) => headline === 'Good morning')).toBe(true);
  });

  it('keeps the preferred name the account already returned when the read fails', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');
    bannerMocks.canonicalUser = {
      id: `acct-${accountSequence}`,
      name: 'Jane Doe',
      profile: { preferred_name: 'Janie' },
    };

    render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.rejectPreference?.(new Error('offline'));
    });

    expect(visibleHeadlines().length).toBeGreaterThan(0);
    expect(visibleHeadlines().every((headline) => headline === 'Good morning, Janie')).toBe(true);
  });

  it('settles without the name when the read stalls, and a late answer does not change it', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(2026, 0, 3, 10, 0, 0));
    bannerMocks.auth = signedInAs('Jane Doe');

    render(<GreetingBanner />);
    await act(async () => {
      vi.advanceTimersByTime(NAME_PREFERENCE_READ_DEADLINE_MS - 1);
    });
    expect(visibleHeadlines()).toEqual([]);

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(visibleHeadlines().at(-1)).toBe('Good morning');

    await act(async () => {
      bannerMocks.resolvePreference?.({});
    });
    expect(visibleHeadlines().every((headline) => headline === 'Good morning')).toBe(true);
  });

  it('updates the shown greeting at once when the setting is saved in this tab', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');

    render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.resolvePreference?.({});
    });
    expect(visibleHeadlines().at(-1)).toBe('Good morning, Jane');

    act(() => {
      window.dispatchEvent(
        new CustomEvent(PREFERENCE_NAMESPACE_SAVED_EVENT, {
          detail: { namespace: 'general', value: { preferredName: '' } },
        }),
      );
    });

    expect(visibleHeadlines().at(-1)).toBe('Good morning');
  });

  it('does not greet from an answer that a save made while no greeting was shown has outdated', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');

    const first = render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.resolvePreference?.({});
    });
    first.unmount();
    window.dispatchEvent(
      new CustomEvent(PREFERENCE_NAMESPACE_SAVED_EVENT, {
        detail: { namespace: 'general', value: { preferredName: '' } },
      }),
    );
    bannerMocks.renders = [];

    render(<GreetingBanner />);
    expect(visibleHeadlines()).toEqual([]);

    await act(async () => {
      bannerMocks.resolvePreference?.({ preferredName: '' });
    });
    expect(visibleHeadlines().length).toBeGreaterThan(0);
    expect(visibleHeadlines().every((headline) => headline === 'Good morning')).toBe(true);
  });

  it('never shows a preferred name that a save made while no greeting was shown switched off', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');
    bannerMocks.canonicalUser = {
      id: `acct-${accountSequence}`,
      name: 'Jane Doe',
      profile: { preferred_name: 'Janie' },
    };
    const first = render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.resolvePreference?.({ preferredName: 'Janie' });
    });
    first.unmount();
    window.dispatchEvent(
      new CustomEvent(PREFERENCE_NAMESPACE_SAVED_EVENT, {
        detail: { namespace: 'general', value: { preferredName: '' } },
      }),
    );
    bannerMocks.renders = [];

    render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.rejectPreference?.(new Error('offline'));
    });

    expect(visibleHeadlines().length).toBeGreaterThan(0);
    expect(visibleHeadlines().every((headline) => headline === 'Good morning')).toBe(true);
  });

  it('never greets a second account from the answer read for the first', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');
    const first = render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.resolvePreference?.({ preferredName: '' });
    });
    first.unmount();
    bannerMocks.renders = [];

    accountSequence += 1;
    bannerMocks.auth = signedInAs('Sam Roe');
    render(<GreetingBanner />);

    expect(visibleHeadlines()).toEqual([]);
    expect(bannerMocks.reads).toBe(2);
  });

  it('greets a returning remount at once from the answer it already read', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');

    const first = render(<GreetingBanner />);
    await act(async () => {
      bannerMocks.resolvePreference?.({ preferredName: '' });
    });
    first.unmount();
    bannerMocks.renders = [];

    render(<GreetingBanner />);

    expect(bannerMocks.renders[0]).toEqual({ headline: 'Good morning', visible: true });
  });

  it('reserves every headline the held line may settle on in one cell', async () => {
    bannerMocks.auth = signedInAs('Jane Doe');

    const { container } = render(<GreetingBanner />);

    const held = Array.from(container.querySelectorAll('h1'));
    expect(held.map((heading) => heading.textContent).sort()).toEqual([
      'Good morning',
      'Good morning, Jane',
    ]);
    for (const heading of held) {
      expect(heading.className.split(/\s+/)).toEqual(
        expect.arrayContaining(['invisible', 'col-start-1', 'row-start-1']),
      );
    }

    await act(async () => {
      bannerMocks.resolvePreference?.({ preferredName: '' });
    });

    const settled = Array.from(container.querySelectorAll('h1'));
    expect(settled).toHaveLength(2);
    expect(
      settled
        .filter((heading) => !heading.className.includes('invisible'))
        .map((h) => h.textContent),
    ).toEqual(['Good morning']);
  });
});
