import { TOOL_ACCESS_SETTING_KEY } from '@agiworkforce/cloud-contracts';

/** Every switch the Capabilities page knows how to draw. */
export const CAPABILITY_SWITCHES = [
  'artifacts',
  'inlineVisualizations',
  TOOL_ACCESS_SETTING_KEY,
] as const;

export type CapabilitySwitch = (typeof CAPABILITY_SWITCHES)[number];

/** Those the server offers. The page draws no other, and the search of Settings finds no other. */
export const AVAILABLE_CAPABILITY_SWITCHES: readonly CapabilitySwitch[] = [TOOL_ACCESS_SETTING_KEY];

const withheld: ReadonlySet<string> = new Set(
  CAPABILITY_SWITCHES.filter((key) => !AVAILABLE_CAPABILITY_SWITCHES.includes(key)),
);

export function isWithheldCapabilitySwitch(settingsRow: string): boolean {
  return withheld.has(settingsRow);
}
