export type HomeStarterId = 'image' | 'write' | 'connect' | 'summarize' | 'explain';

export type HomeStarterAction = 'image' | 'prefill' | 'connect' | 'attach';

export type HomeStarterIconName = 'Image' | 'Pencil' | 'Connectors' | 'FileText' | 'Lightbulb';

/**
 * What the host must answer for a starter to be offered. The host computes
 * each answer from the entitlement or server rule it already reads for the
 * matching control, so a starter never carries a plan rule of its own.
 */
export type HomeStarterRequirement = 'imageGeneration' | 'connectableApps';

export interface HomeStarterDefinition {
  id: HomeStarterId;
  iconName: HomeStarterIconName;
  action: HomeStarterAction;
  requires?: HomeStarterRequirement;
}

export const HOME_STARTER_LIMIT = 3;

export const HOME_STARTERS: readonly HomeStarterDefinition[] = [
  { id: 'image', iconName: 'Image', action: 'image', requires: 'imageGeneration' },
  { id: 'write', iconName: 'Pencil', action: 'prefill' },
  { id: 'connect', iconName: 'Connectors', action: 'connect', requires: 'connectableApps' },
  { id: 'summarize', iconName: 'FileText', action: 'attach' },
  { id: 'explain', iconName: 'Lightbulb', action: 'prefill' },
];

export function selectHomeStarters(
  isEligible: (requirement: HomeStarterRequirement) => boolean,
): HomeStarterDefinition[] {
  return HOME_STARTERS.filter((starter) => !starter.requires || isEligible(starter.requires)).slice(
    0,
    HOME_STARTER_LIMIT,
  );
}
