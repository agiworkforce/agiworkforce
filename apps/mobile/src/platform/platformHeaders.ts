import Constants from 'expo-constants';
import { PLAN_UPGRADE_CAPABILITY, clientHandshakeHeaders } from '@agiworkforce/cloud-contracts';
import type { SourceSurface } from '@agiworkforce/types';

import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';

export const SOURCE_SURFACE: SourceSurface = 'mobile';

/**
 * The version is the one Expo built into the installed binary, so a report
 * names the build the user has rather than the one in the repository. A build
 * that sells nothing never claims it can offer a plan, so the server names no
 * plan and no upgrade to it.
 */
export function platformRequestHeaders(): Record<string, string> {
  return clientHandshakeHeaders({
    surface: SOURCE_SURFACE,
    version: Constants.expoConfig?.version ?? undefined,
    ...(NATIVE_PURCHASES_AVAILABLE ? { capabilities: [PLAN_UPGRADE_CAPABILITY] } : {}),
  });
}
