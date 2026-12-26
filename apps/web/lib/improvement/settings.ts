import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  IMPROVEMENT_AUTONOMY_KEY,
  IMPROVEMENT_AUTO_DEPLOY_KEY,
  IMPROVEMENT_AUTO_MERGE_KEY,
  IMPROVEMENT_MONITOR_HOURS_KEY,
  IMPROVEMENT_NOTIFY_REPORTERS_KEY,
  IMPROVEMENT_OPEN_TASKS_KEY,
  IMPROVEMENT_TASK_ATTEMPTS_KEY,
  IMPROVEMENT_TASK_BUDGET_KEY,
  settingDefinition,
  type SettingValueOf,
  type StoredSettingKey,
} from '@/features/admin/lib/settings-definitions';
import { PRODUCT_IMPROVEMENT_LEVER, readPlatformLever } from '@/lib/feature-flags/platform-levers';
import { logger } from '@/lib/logger';
import { resolveSetting } from '@/lib/server/settings-registry';

const KEYS = [
  IMPROVEMENT_AUTONOMY_KEY,
  IMPROVEMENT_AUTO_MERGE_KEY,
  IMPROVEMENT_AUTO_DEPLOY_KEY,
  IMPROVEMENT_TASK_BUDGET_KEY,
  IMPROVEMENT_TASK_ATTEMPTS_KEY,
  IMPROVEMENT_OPEN_TASKS_KEY,
  IMPROVEMENT_MONITOR_HOURS_KEY,
  IMPROVEMENT_NOTIFY_REPORTERS_KEY,
] as const satisfies readonly StoredSettingKey[];

export interface ImprovementSettings {
  readonly autonomy: SettingValueOf<typeof IMPROVEMENT_AUTONOMY_KEY>;
  readonly autoMerge: SettingValueOf<typeof IMPROVEMENT_AUTO_MERGE_KEY>;
  readonly autoDeploy: SettingValueOf<typeof IMPROVEMENT_AUTO_DEPLOY_KEY>;
  readonly taskBudgetMicrousd: number;
  readonly taskAttempts: number;
  readonly openTasks: number;
  readonly monitorHours: number;
  readonly notifyReporters: boolean;
}

/**
 * The founder's limits, read from the store for this decision and through the caller's own
 * connection. The registry's cached read may serve a value from before a change, or a
 * fallback when the store is down; a decision to spend, merge or deploy must see the
 * current one, and a store that cannot be read stops the decision by throwing.
 */
export async function readImprovementSettings(db: DatabaseAdapter): Promise<ImprovementSettings> {
  const rows = await db.query<{ key: string; value: unknown }>(
    'select key, value from public.platform_settings where key = any($1::text[])',
    [[...KEYS]],
  );
  const stored = new Map(rows.map((row) => [row.key, row.value]));
  const read = <K extends StoredSettingKey>(key: K): SettingValueOf<K> => {
    const definition = settingDefinition(key);
    if (!definition) throw new Error(`${key} is not a setting`);
    const resolved = resolveSetting(definition, stored.get(key), undefined);
    if (resolved.problem) {
      logger.error({ setting: key, problem: resolved.problem }, '[improvement] default used');
    }
    return resolved.value as SettingValueOf<K>;
  };
  return {
    autonomy: read(IMPROVEMENT_AUTONOMY_KEY),
    autoMerge: read(IMPROVEMENT_AUTO_MERGE_KEY),
    autoDeploy: read(IMPROVEMENT_AUTO_DEPLOY_KEY),
    taskBudgetMicrousd: read(IMPROVEMENT_TASK_BUDGET_KEY),
    taskAttempts: read(IMPROVEMENT_TASK_ATTEMPTS_KEY),
    openTasks: read(IMPROVEMENT_OPEN_TASKS_KEY),
    monitorHours: read(IMPROVEMENT_MONITOR_HOURS_KEY),
    notifyReporters: read(IMPROVEMENT_NOTIFY_REPORTERS_KEY),
  };
}

/** Whether the engine is switched on. A store that cannot be read is off. */
export async function improvementEngineOn(db: DatabaseAdapter): Promise<boolean> {
  return (await readPlatformLever(PRODUCT_IMPROVEMENT_LEVER, db)).effective === 'on';
}
