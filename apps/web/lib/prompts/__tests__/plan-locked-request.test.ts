import {
  CLIENT_CAPABILITIES_REQUEST_HEADER,
  LARGE_CHAT_FILES_CAPABILITY,
  PLAN_UPGRADE_CAPABILITY,
} from '@agiworkforce/cloud-contracts';
import {
  BILLING_PLAN_PRICING,
  UPGRADE_ROUTE,
  billingPlanCapabilityPartOfLine,
} from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import {
  clientOffersPlanUpgrade,
  imageGenerationPlanLine,
  planLockedImageRequestNotice,
} from '../plan-locked-request';

const PICTURE = 'Generate an image of a red bicycle leaning against a white wall.';

function notice(
  planTier: string | null,
  userMessage = PICTURE,
  options: { turnOffersImageTool?: boolean; clientOffersUpgrade?: boolean } = {},
) {
  return planLockedImageRequestNotice({
    planTier,
    userMessage,
    turnOffersImageTool: options.turnOffersImageTool ?? false,
    clientOffersUpgrade: options.clientOffersUpgrade ?? true,
  });
}

describe('which client may be shown plans and Upgrade', () => {
  it('is a client that declares the plan-upgrade capability', () => {
    expect(
      clientOffersPlanUpgrade(
        new Headers({
          [CLIENT_CAPABILITIES_REQUEST_HEADER]: `${LARGE_CHAT_FILES_CAPABILITY}, ${PLAN_UPGRADE_CAPABILITY}`,
        }),
      ),
    ).toBe(true);
  });

  it('is never a client that does not declare it, so an unknown client gets the neutral line', () => {
    expect(clientOffersPlanUpgrade(new Headers())).toBe(false);
    expect(
      clientOffersPlanUpgrade(
        new Headers({ [CLIENT_CAPABILITIES_REQUEST_HEADER]: LARGE_CHAT_FILES_CAPABILITY }),
      ),
    ).toBe(false);
  });
});

describe('the reply line for a picture request on a plan without image generation', () => {
  it('gives a client that can sell a plan where image generation starts and Upgrade, in one line', () => {
    const line = imageGenerationPlanLine(true);
    expect(line).not.toContain('\n');
    expect(line).toContain(billingPlanCapabilityPartOfLine('image_generation'));
    expect(line).toContain(`[Upgrade](${UPGRADE_ROUTE})`);
  });

  it('gives any other client one line with no plan, price or link', () => {
    const line = imageGenerationPlanLine(false);
    expect(line).toBe('Image generation is not available on your current plan.');
    for (const plan of Object.values(BILLING_PLAN_PRICING)) {
      if (plan.label !== 'Free') expect(line).not.toContain(plan.label);
    }
    expect(line).not.toMatch(/upgrade|\$|\]\(/i);
  });

  it('asks a Free turn to open with the line for its client, then offer a description or an SVG', () => {
    for (const clientOffersUpgrade of [true, false]) {
      const text = notice('free', PICTURE, { clientOffersUpgrade });
      expect(text).toContain(imageGenerationPlanLine(clientOffersUpgrade));
      expect(text).toMatch(/describe the picture in words/);
      expect(text).toMatch(/SVG/);
    }
    expect(notice('free', PICTURE, { clientOffersUpgrade: false })).not.toContain('[Upgrade]');
  });

  it.each(['basic', 'premium', 'max', 'ultra', 'team', 'enterprise'])(
    'leaves a %s turn alone, since that plan makes images',
    (plan) => {
      expect(notice(plan)).toBeNull();
    },
  );

  it('leaves a turn alone that already carries the image tool', () => {
    expect(notice('free', PICTURE, { turnOffersImageTool: true })).toBeNull();
  });

  it('leaves Local, own-key and unread plans alone', () => {
    expect(notice('local-only')).toBeNull();
    expect(notice('byok')).toBeNull();
    expect(notice(null)).toBeNull();
  });

  it.each([
    'Write an image description for this product photo.',
    'Summarise this article in three bullets.',
  ])('does not fire on a message that asks for no new picture: %s', (message) => {
    expect(notice('free', message)).toBeNull();
  });

  it('reads a picture request that begins with a quoted reply, as mobile sends it', () => {
    const quoted = `> Assistant: Here is a short poem about the rain.\n\n${PICTURE}`;
    expect(notice('free', quoted)).toContain(imageGenerationPlanLine(true));
  });
});
