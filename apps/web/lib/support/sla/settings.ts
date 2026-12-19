import 'server-only';

import { TICKET_PRIORITIES, type TicketPriority } from '@agiworkforce/cloud-contracts/support';

import { logger } from '@/lib/logger';
import { readSetting } from '@/lib/server/settings-registry';

import { DEFAULT_RESPONSE_POLICY, type SupportResponsePolicy } from './policy';
import { SUPPORT_SLA_SETTING_KEYS as KEYS, policyFromSettings } from './policy-from-settings';

/**
 * The response policy in force: the governed settings (D-2026-12-13-05) through the
 * registry's short cache, with the default put back for any part that does not fit
 * together. Never throws; a settings store that cannot be read resolves to the
 * registry's own fallback, which is the declared default.
 */
export async function loadResponsePolicy(): Promise<SupportResponsePolicy> {
  try {
    const perPriority = async (
      keys: Readonly<
        Record<
          TicketPriority,
          (typeof KEYS.minHours)[TicketPriority] | (typeof KEYS.maxHours)[TicketPriority]
        >
      >,
    ): Promise<Record<TicketPriority, unknown>> => {
      const values = await Promise.all(
        TICKET_PRIORITIES.map((priority) => readSetting(keys[priority])),
      );
      return Object.fromEntries(
        TICKET_PRIORITIES.map((priority, index) => [priority, values[index]]),
      ) as Record<TicketPriority, unknown>;
    };
    const [timeZone, businessDays, openMinute, closeMinute, holidays, minHours, maxHours] =
      await Promise.all([
        readSetting(KEYS.timeZone),
        readSetting(KEYS.businessDays),
        readSetting(KEYS.openMinute),
        readSetting(KEYS.closeMinute),
        readSetting(KEYS.holidays),
        perPriority(KEYS.minHours),
        perPriority(KEYS.maxHours),
      ]);
    const resolved = policyFromSettings({
      timeZone,
      businessDays,
      openMinute,
      closeMinute,
      holidays,
      minHours,
      maxHours,
    });
    if (resolved.problems.length > 0) {
      logger.warn(
        { problems: resolved.problems },
        '[support-sla] part of the support hours settings does not fit; defaults used for it',
      );
    }
    return resolved.policy;
  } catch (error) {
    logger.error({ error }, '[support-sla] support hours settings unreadable; defaults used');
    return DEFAULT_RESPONSE_POLICY;
  }
}
