import { isAutoModeModelId, modelDisplayNameById } from '@agiworkforce/types';
import { resolveSelectableModelId } from '@shared/stores/model-store';

/**
 * The picker names the model that answers typed turns, and asks for the call's
 * searches, tools and thinking to run on it too. The server moves them only
 * when the model can take them, so when the call runs on another model the
 * pill says which one.
 */
export function voiceBackendNote(
  pickedModelId: string | null | undefined,
  inUseModelId: string | null | undefined,
): string | null {
  if (!inUseModelId) return null;
  const picked = resolveSelectableModelId(pickedModelId);
  if (isAutoModeModelId(picked) || picked === inUseModelId) return null;
  const pickedName = modelDisplayNameById(picked);
  const inUseName = modelDisplayNameById(inUseModelId);
  if (!pickedName || !inUseName) return null;
  return `This call runs on ${inUseName}. ${pickedName} answers typed turns.`;
}
