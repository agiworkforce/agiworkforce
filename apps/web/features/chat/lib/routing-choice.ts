import {
  conversationModelForRoutingChoice,
  getDefaultAutoRoutingProfile,
  isAutoModeModelId,
  type RoutingProfileChoice,
} from '@agiworkforce/types';
import {
  effectiveRoutingProfile,
  routingPlanOf,
} from '@features/chat/lib/effective-routing-profile';
import { recordPickedModel } from '@features/chat/lib/last-picked-model';
import { useModelStore } from '@shared/stores/model-store';
import { useBillingStore } from '@shared/stores/web-auth-store';

/**
 * The one place a routing choice (Auto, Fast, and a stored Best or Economy) is
 * applied once it is saved with its chat: the live store the label and the send
 * read, and the person's last pick, which a new chat starts from. The composer
 * and voice settings both come through here, after the chat's saved model
 * (`conversationModelForRoutingChoice`) has been written.
 */
export function applyRoutingChoice(choice: RoutingProfileChoice): void {
  recordPickedModel(getDefaultAutoRoutingProfile().id);
  useModelStore.getState().setRoutingProfile(choice);
}

/**
 * The model a new chat is saved with. A chat started on Auto keeps the routing
 * choice in force when it is created (Fast is saved as the economy alias), so
 * the choice follows the chat to every device and whichever path created it:
 * the first message, voice, an image, a video or a retry. While the plan is
 * unread the person's own choice is saved; the label and the send clamp it.
 */
export function savedModelForNewChat(modelId: string): string {
  if (!isAutoModeModelId(modelId)) return modelId;
  const choice = useModelStore.getState().routingProfile;
  const plan = routingPlanOf(useBillingStore.getState());
  return conversationModelForRoutingChoice(
    plan.known ? effectiveRoutingProfile(choice, plan) : choice,
  );
}
