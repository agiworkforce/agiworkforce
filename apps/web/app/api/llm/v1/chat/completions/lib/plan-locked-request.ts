import { classifyImageToolIntent } from '@agiworkforce/routing';
import {
  UPGRADE_ROUTE,
  billingPlanCapabilityPartOfLine,
  canUseBillingPlanCapability,
} from '@agiworkforce/types';

/**
 * The line a reply opens with when the person asks for a picture their plan
 * cannot make, with the Upgrade link on the same line.
 */
export function imageGenerationPlanLine(): string {
  return `${billingPlanCapabilityPartOfLine('image_generation')} [Upgrade](${UPGRADE_ROUTE})`;
}

/**
 * The turn notice for a picture request on a plan without image generation.
 * The turn is still answered, as ChatGPT and Claude answer it: the reply says
 * in one line where image generation starts and then offers what this plan can
 * do. Null when the plan makes images, when the turn already carries an image
 * tool, or when the message does not ask for a new picture.
 */
export function planLockedImageRequestNotice(params: {
  planTier: string | null | undefined;
  userMessage: string;
  turnOffersImageTool: boolean;
}): string | null {
  if (params.turnOffersImageTool) return null;
  if (!canUseBillingPlanCapability(params.planTier, 'managed_chat')) return null;
  if (canUseBillingPlanCapability(params.planTier, 'image_generation')) return null;
  if (classifyImageToolIntent(params.userMessage) !== 'generate') return null;
  return (
    'The reader asked for a picture, and this plan does not make images. Start the reply with ' +
    `this line, exactly as written and on its own: ${imageGenerationPlanLine()} Then, without ` +
    'repeating it, offer what you can do here: describe the picture in words, or draw it as an ' +
    'SVG in the answer.'
  );
}
