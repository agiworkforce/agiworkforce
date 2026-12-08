import {
  CLIENT_CAPABILITIES_REQUEST_HEADER,
  PLAN_UPGRADE_CAPABILITY,
  hasClientCapability,
} from '@agiworkforce/cloud-contracts';
import { classifyImageToolIntent } from '@agiworkforce/routing';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  UPGRADE_ROUTE,
  billingPlanCapabilityPartOfLine,
  canUseBillingPlanCapability,
} from '@agiworkforce/types';

/**
 * Whether the calling build may show plans and an Upgrade action. Absent means
 * no: a store build that sells nothing must not be steered to a purchase, so
 * an unknown client gets the wording that names no plan.
 */
export function clientOffersPlanUpgrade(headers: Pick<Headers, 'get'>): boolean {
  return hasClientCapability(
    headers.get(CLIENT_CAPABILITIES_REQUEST_HEADER),
    PLAN_UPGRADE_CAPABILITY,
  );
}

/**
 * The one line a reply opens with when the person asks for a picture their
 * plan cannot make. A client that can sell a plan gets where image generation
 * starts and the Upgrade link; any other gets only that it is not available.
 */
export function imageGenerationPlanLine(clientOffersUpgrade: boolean): string {
  return clientOffersUpgrade
    ? `${billingPlanCapabilityPartOfLine('image_generation')} [Upgrade](${UPGRADE_ROUTE})`
    : `${BILLING_PLAN_CAPABILITY_LABELS.image_generation} is not available on your current plan.`;
}

/**
 * A reply that quotes an earlier message is sent as a block quote above the
 * request (`> Assistant: ...`, then a blank line). The quote is context, not
 * the request, so it is set aside before the request is read.
 */
const LEADING_QUOTED_REPLY = /^(?:[ \t]*>[^\n]*\n)+[ \t]*\n/u;

function requestAfterQuotedReply(message: string): string {
  return message.replace(LEADING_QUOTED_REPLY, '');
}

/**
 * The turn notice for a picture request on a plan without image generation.
 * The turn is still answered, as ChatGPT and Claude answer it: the reply says
 * so in one line and then offers what this plan can do. Null when the plan
 * makes images, when the turn already carries an image tool, or when the
 * message does not ask for a new picture.
 */
export function planLockedImageRequestNotice(params: {
  planTier: string | null | undefined;
  userMessage: string;
  turnOffersImageTool: boolean;
  clientOffersUpgrade: boolean;
}): string | null {
  if (params.turnOffersImageTool) return null;
  if (!canUseBillingPlanCapability(params.planTier, 'managed_chat')) return null;
  if (canUseBillingPlanCapability(params.planTier, 'image_generation')) return null;
  if (classifyImageToolIntent(requestAfterQuotedReply(params.userMessage)) !== 'generate') {
    return null;
  }
  return (
    'The reader asked for a picture, and this plan does not make images. Start the reply with ' +
    `this line, exactly as written and on its own: ${imageGenerationPlanLine(params.clientOffersUpgrade)} ` +
    'Then, without repeating it or naming any plan, price or upgrade, offer what you can do ' +
    'here: describe the picture in words, or draw it as an SVG in the answer.'
  );
}
