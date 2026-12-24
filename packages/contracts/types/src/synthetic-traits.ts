/**
 * Test-only: gives a real catalog row a trait that no offered model has today.
 *
 * Fast mode and thinking that is turned off with `between_tools` left the roster with the models
 * that had them. The code that serves both stays, because the next model with either needs it, so
 * its tests borrow a row here instead of losing their subject. Call it before looking the model up;
 * production code never imports this file.
 */
import { getRoutingSlotModel, modelsCatalog, type ModelMetadata } from './model-catalog';

function slotModel(slot: Parameters<typeof getRoutingSlotModel>[0]): ModelMetadata {
  const model = modelsCatalog.models[getRoutingSlotModel(slot)];
  if (!model) throw new Error(`the ${slot} slot names no catalog model`);
  return model;
}

/** A model that offers fast mode at twice the price, as the last one to have it did. */
export function modelWithFastTier(): ModelMetadata {
  const model = slotModel('flagship_coding');
  model.fastTier ??= { priceMultiplier: 2 };
  return model;
}

/** A model whose provider refuses `disabled` and takes `between_tools` instead. */
export function modelWithBetweenToolsThinking(): ModelMetadata {
  const model = slotModel('coding_balanced');
  if (!model.reasoning) throw new Error(`${model.id} declares no reasoning`);
  Object.assign(model.reasoning, {
    canDisableThinking: true,
    maxEffortWhenThinkingDisabled: 'high',
    disabledThinkingType: 'between_tools',
  });
  return model;
}
