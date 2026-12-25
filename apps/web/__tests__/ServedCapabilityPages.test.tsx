import type { ComponentType, ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

type ReactModule = typeof import('react');
type TypesModule = typeof import('@agiworkforce/types');
type Service = 'automatic' | 'pick' | 'none';

vi.mock('@shared/components/layout/Header', () => ({ Header: () => <div /> }));
vi.mock('@/features/site/components/SiteFooter', () => ({ SiteFooter: () => <div /> }));
vi.mock('react', async (load) => ({
  ...(await load<ReactModule>()),
  ViewTransition: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

/** Each case loads a page and its catalog afresh, which is slow on a busy machine. */
vi.setConfig({ testTimeout: 60_000 });

const PAGES = {
  video: () => import('@/app/features/video/page'),
  voice: () => import('@/app/features/voice/page'),
  hub: () => import('@/app/features/page'),
  faq: () => import('@/app/faq/page'),
} satisfies Record<string, () => Promise<{ default: ComponentType; metadata: unknown }>>;

async function show(page: keyof typeof PAGES, service: Service) {
  vi.resetModules();
  vi.doMock('@agiworkforce/types', async () => {
    const actual = await vi.importActual<TypesModule>('@agiworkforce/types');
    const routed = actual
      .getModels({ modelTypes: ['video'] })
      .find((model) => actual.isExecutableVideoModel(model));
    const speech = actual.getModels({ modelTypes: ['tts'] })[0];
    const filled: Record<string, string | null> =
      service === 'automatic'
        ? { video_generation: routed?.id ?? null, voice_speech: speech?.id ?? null }
        : { video_generation: null, voice_speech: null };
    return {
      ...actual,
      findRoutingSlotModel: (slot: Parameters<TypesModule['findRoutingSlotModel']>[0]) =>
        slot in filled ? filled[slot] : actual.findRoutingSlotModel(slot),
      isExecutableVideoModel: (model: Parameters<TypesModule['isExecutableVideoModel']>[0]) =>
        service !== 'none' && actual.isExecutableVideoModel(model),
    };
  });
  const loaded = await PAGES[page]();
  const { container } = render(<loaded.default />);
  return {
    text: (container.textContent ?? '').replaceAll('\u00a0', ' '),
    description: String((loaded.metadata as { description?: string }).description),
    container,
  };
}

const PICK = 'You choose the video model yourself. Automatic does not choose one.';
const NONE = 'Not available at the moment: no video model is offered.';

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(cleanup);

describe('/features/video follows the catalog', () => {
  it('adds nothing while the catalog names the model', async () => {
    const { text } = await show('video', 'automatic');
    expect(text).not.toContain(PICK);
    expect(text).not.toContain('Not available');
    expect(screen.queryByRole('note')).toBeNull();
    expect(text).toMatch(/About [\d.,]+ credits?/u);
  });

  it('says who chooses, names no model and quotes no price while models are only picked', async () => {
    const { text, container } = await show('video', 'pick');
    expect(screen.getByRole('note')).toHaveTextContent(PICK);
    expect(screen.getByRole('link', { name: 'Open chat' })).toBeInTheDocument();
    expect(text).toMatch(/clip lengths from \d+ to \d+ seconds/u);
    expect(text).not.toMatch(/About [\d.,]+ credits?/u);
    const { getModels } = await import('@agiworkforce/types');
    for (const model of getModels({ modelTypes: ['video'] })) {
      expect(container.textContent).not.toContain(model.name);
    }
  });

  it('says so first and leads elsewhere while no model is offered', async () => {
    const { text, description, container } = await show('video', 'none');
    expect(screen.getByRole('note')).toHaveTextContent(NONE);
    expect(description).toMatch(/^Not available at the moment\./u);
    expect(text).toContain('Do not choose a plan for video today.');
    expect(text).not.toMatch(/clip lengths/u);
    const first = container.querySelector('.s-actions a');
    expect(first).toHaveAttribute('href', '/features/images');
    expect(text).not.toMatch(/coming soon|\bback soon\b/iu);
  });
});

describe('the other public pages follow the catalog', () => {
  it('puts the same line on the features hub', async () => {
    expect((await show('hub', 'automatic')).text).not.toContain(PICK);
    cleanup();
    const pick = await show('hub', 'pick');
    expect(pick.text).toContain(PICK);
    expect(pick.description).toContain('video');
    cleanup();
    const none = await show('hub', 'none');
    expect(none.text).toContain(NONE);
    expect(none.description).not.toContain('video');
  });

  it('answers the question in the FAQ', async () => {
    expect((await show('faq', 'automatic')).text).toContain('uses a cloud voice');
    cleanup();
    expect((await show('faq', 'pick')).text).toContain(PICK);
    cleanup();
    expect((await show('faq', 'none')).text).toContain(NONE);
  });

  it('says whose voice reads a reply on /features/voice', async () => {
    expect((await show('voice', 'none')).text).toContain(
      'Read message aloud uses your device’s own voice.',
    );
    cleanup();
    expect((await show('voice', 'automatic')).text).toContain(
      'Read message aloud uses a cloud voice',
    );
  });
});
