import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  billingPlanCapabilityPlanLabels,
  billingPlanCapabilityWireTiers,
  findRoutingSlotModel,
  getBillingPlanPricing,
  getModels,
  getTierPolicy,
  interactionMode,
  PRIVACY_MODE_DISPLAY,
} from '@agiworkforce/types';

type ReactModule = typeof import('react');

vi.mock('@shared/components/layout/Header', () => ({ Header: () => <div /> }));
vi.mock('@/features/site/components/SiteFooter', () => ({ SiteFooter: () => <div /> }));
vi.mock('react', async (load) => ({
  ...(await load<ReactModule>()),
  ViewTransition: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

import VideoFeaturePage from './page';

const WEB_ROOT = resolve(__dirname, '..', '..', '..');
const source = (path: string) => readFileSync(resolve(WEB_ROOT, path), 'utf8');

const PAGE_SOURCE = source('app/features/video/page.tsx');
const SCENE_SOURCE = source('features/marketing/components/scenes/VideoScene.tsx');

const UNSHIPPED_LANGUAGE =
  /rolling out|coming soon|on the roadmap|in preview|early access|when it lands/i;
const PLAN_NAME_LITERAL = /\b(Free|Basic|Pro|Premium|Max|Max 20x|Ultra|Team|Enterprise)\b plans?/;
const SECTION_HEADINGS = [
  'Start a video, then leave the chat.',
  'From the prompt to the player.',
  'What bounds a video request.',
  'Choose a plan with video generation.',
];
const TYPED_SECONDS = /\d+\s+seconds/;
const spaced = (text: string) => text.replaceAll('\u00a0', ' ');
const PLUS_MENU = 'features/chat/components/Composer/ComposerPlusMenu.tsx';
const PRODUCT_STRINGS: ReadonlyArray<readonly [string, string]> = [
  ['Upgrade', PLUS_MENU],
  ['Describe the video you want', 'features/chat/components/Composer/ChatComposerNew.tsx'],
  ['Creating your video', 'features/chat/components/messages/MediaGenerationPlaceholder.tsx'],
  ['Stop generating', 'features/chat/components/messages/MediaGenerationPlaceholder.tsx'],
  ['Your video is ready.', 'features/chat/components/messages/MessageBubble.tsx'],
  ['Resume checking', 'features/chat/components/messages/MessageBubble.tsx'],
  ['Video generation', 'features/chat/pages/WebChatPage.tsx'],
  [
    `${PRIVACY_MODE_DISPLAY.managed.label} compute`,
    'features/settings/sections/WorkspacePolicySection.tsx',
  ],
];

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
});

describe('VideoFeaturePage', () => {
  it('renders a visible page heading and every section heading', () => {
    render(<VideoFeaturePage />);

    const hero = screen.getByRole('heading', {
      level: 1,
      name: 'Make a short video from a prompt',
    });
    expect(hero).not.toHaveClass('sr-only');
    for (const heading of SECTION_HEADINGS) {
      expect(
        screen.getByRole('heading', { level: 2, name: (name) => spaced(name) === heading }),
      ).toBeInTheDocument();
    }
    const stages = screen.getByRole('list', { name: 'Stages of a video generation turn' });
    expect(within(stages).getAllByRole('listitem')).toHaveLength(6);
  });

  it('reads the plans that include video generation from the billing catalog', () => {
    const { container } = render(<VideoFeaturePage />);

    const plans = billingPlanCapabilityPlanLabels('video_generation');
    expect(plans).not.toBe('');
    expect(container.textContent ?? '').toContain(
      `Video generation is included on ${plans} plans, up to any monthly allowance the plan sets.`,
    );
    expect(PAGE_SOURCE).not.toMatch(PLAN_NAME_LITERAL);
    expect(PAGE_SOURCE).toContain("billingPlanCapabilityPlanLabels('video_generation')");
  });

  it('states each monthly video allowance the tier policy sets, and no other', () => {
    const { container } = render(<VideoFeaturePage />);

    const allowances = billingPlanCapabilityWireTiers('video_generation').flatMap((tier) => {
      const seconds = getTierPolicy(tier).videoSecondsPerMonth;
      return seconds == null
        ? []
        : [
            `${getBillingPlanPricing(tier).label} includes ${seconds} seconds of video per calendar month; a request that would exceed it is refused.`,
          ];
    });
    const bounds = Array.from(
      container.querySelectorAll('ul[aria-labelledby="agi-features-video-bounds-title"] li'),
      (item) => item.textContent ?? '',
    );
    expect(bounds.filter((fact) => fact.includes('per calendar month'))).toEqual(allowances);
    expect(bounds).toHaveLength(5 + allowances.length);
    expect(PAGE_SOURCE).not.toMatch(TYPED_SECONDS);
  });

  it('names the composer row and its badges the way the product does', () => {
    const { container } = render(<VideoFeaturePage />);

    const createVideo = interactionMode('video').label;
    const text = container.textContent ?? '';
    expect(source(PLUS_MENU)).toContain(`'${createVideo}'`);
    expect(text).toContain(`choose ${createVideo}.`);
    expect(text).toContain(`the ${createVideo} row shows Upgrade.`);
    expect(text).not.toMatch(/free video|temporary free|limited free/iu);
    expect(PAGE_SOURCE).not.toContain(createVideo);
  });

  it('sends plan questions to pricing instead of promising a purchase', () => {
    const { container } = render(<VideoFeaturePage />);

    const pricingLinks = screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href') === '/pricing#pricing-compare-title');
    expect(pricingLinks.length).toBeGreaterThanOrEqual(2);
    expect(container.textContent ?? '').not.toMatch(/buy now|subscribe now|checkout/i);
  });

  it('labels nothing on the page as unshipped', () => {
    const { container } = render(<VideoFeaturePage />);

    expect(container.textContent ?? '').not.toMatch(UNSHIPPED_LANGUAGE);
  });
});

describe('VideoFeaturePage coded previews', () => {
  it('shows the chat that is left generating and the same chat with its finished video', () => {
    const { container } = render(<VideoFeaturePage />);

    const generating = container.querySelector('figure[data-scene="video-generating"]');
    const ready = container.querySelector('figure[data-scene="video-ready"]');
    const left = 'section[aria-labelledby="agi-features-video-wait-title"]';
    expect(generating?.closest(left)).not.toBeNull();
    expect(ready?.closest(left)).not.toBeNull();
    expect(generating?.textContent ?? '').toContain('Creating your video');
    expect(generating?.textContent ?? '').toContain('Stop generating');
    expect(ready?.textContent ?? '').toContain('Your video is ready.');
    expect(ready?.textContent ?? '').toContain('Describe the video you want');
    // As in the product, the card holds only the attach, mic and send controls; the mode,
    // shape, quality, length, cost and model choices sit in the row under it.
    const composer = ready?.querySelector('.agi-video-composer');
    expect(composer?.querySelector('.agi-video-mode, .agi-video-choice')).toBeNull();
    const chips = composer?.nextElementSibling;
    expect(chips).toHaveClass('agi-video-pills');
    expect(chips?.querySelector('.agi-video-mode')?.textContent).toBe('Video');
    expect(chips?.querySelector('.agi-video-choice.agi-app-end')).not.toBeNull();
  });

  it('names the routed video model, and none where the person picks one', () => {
    const { container } = render(<VideoFeaturePage />);

    const scene = container.querySelector('figure[data-scene="video-generating"]')?.textContent;
    const routed = findRoutingSlotModel('video_generation');
    const models = getModels({ modelTypes: ['video'] });
    expect(models.filter(({ name }) => scene?.includes(name)).map(({ id }) => id)).toEqual(
      routed === null ? [] : [routed],
    );
    for (const { id, name } of models) {
      expect(SCENE_SOURCE).not.toContain(`'${name}'`);
      expect(SCENE_SOURCE).not.toContain(`'${id}'`);
    }
  });

  it('quotes strings that exist in the product source', () => {
    for (const [text, file] of PRODUCT_STRINGS) {
      expect(source(file), `${text} in ${file}`).toContain(text);
      expect(`${PAGE_SOURCE}\n${SCENE_SOURCE}`, text).toContain(text);
    }
  });
});
