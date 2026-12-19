import {
  UPGRADE_ROUTE,
  billingPlanCapabilityPartOfLine,
  lowestSelfServePlanWith,
} from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import { imageGenerationPlanLine, planLockedImageRequestNotice } from './plan-locked-request';

const PICTURE = 'Generate an image of a red bicycle leaning against a white wall.';

function notice(planTier: string | null, userMessage = PICTURE, turnOffersImageTool = false) {
  return planLockedImageRequestNotice({ planTier, userMessage, turnOffersImageTool });
}

describe('the reply line for a picture request on a plan without image generation', () => {
  it('is one line naming where image generation starts, with Upgrade on the same line', () => {
    const line = imageGenerationPlanLine();
    expect(line).not.toContain('\n');
    expect(line).toContain(billingPlanCapabilityPartOfLine('image_generation'));
    expect(line).toContain(`[Upgrade](${UPGRADE_ROUTE})`);
    expect(lowestSelfServePlanWith('image_generation')).not.toBeNull();
  });

  it('asks a Free turn to open with that line and then offer a description or an SVG', () => {
    const text = notice('free');
    expect(text).toContain(imageGenerationPlanLine());
    expect(text).toMatch(/describe the picture in words/);
    expect(text).toMatch(/SVG/);
  });

  it.each(['basic', 'premium', 'max', 'ultra', 'team', 'enterprise'])(
    'leaves a %s turn alone, since that plan makes images',
    (plan) => {
      expect(notice(plan)).toBeNull();
    },
  );

  it('leaves a turn alone that already carries the image tool', () => {
    expect(notice('free', PICTURE, true)).toBeNull();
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
});
