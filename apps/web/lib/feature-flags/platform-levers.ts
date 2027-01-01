import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { Capability } from '@/features/admin/lib/staff-capabilities';
import { logger } from '@/lib/logger';
import { dbLowPowerEnabled } from '@/lib/server/cron-low-power';
import { getKeyValueStore } from '@/lib/server/key-value';
import { getNeonDb } from '@/lib/server/neon-db';

import {
  FLAG_OFF_VARIANT,
  FLAG_ON_VARIANT,
  type FlagDefinition,
  type FlagDefinitionInput,
} from './flag-definition';
import { getFlagDefinition } from './flag-store';

export { PLATFORM_LEVER_PREFIX } from './platform-lever-key';

export const SOFT_DELETED_PURGE_LEVER = 'platform.soft_deleted_purge';
export const CHECKOUT_LEVER = 'platform.checkout';
export const SUPPORT_AGENT_LEVER = 'platform.support_agent';
export const PAY_PER_USE_LEVER = 'platform.pay_per_use';
export const PRODUCT_IMPROVEMENT_LEVER = 'platform.product_improvement';

export type PlatformLeverKey =
  | typeof SOFT_DELETED_PURGE_LEVER
  | typeof CHECKOUT_LEVER
  | typeof SUPPORT_AGENT_LEVER
  | typeof PAY_PER_USE_LEVER
  | typeof PRODUCT_IMPROVEMENT_LEVER;

export type LeverSetting = 'on' | 'off';

/**
 * A switch that used to live only in a deployment variable. The variable keeps
 * two jobs: an explicit "off" is the break-glass that the runtime value cannot
 * override, and otherwise it is the value used until an operator stores one.
 */
export interface PlatformLever {
  key: PlatformLeverKey;
  label: string;
  envVar: string;
  /** The deployment variable's raw value, read by name so the config-key guard sees the read. */
  envValue: () => string | undefined;
  /** What the deployment variable says: on, off, or nothing (unset or unrecognised). */
  readEnv: (raw: string | undefined) => LeverSetting | null;
  /** The value when neither the store nor the variable says anything. */
  unsetDefault: LeverSetting;
  /** The side a lever takes when its stored value cannot be read. */
  storeUnavailable: 'off' | 'bootstrap';
  onEffect: string;
  offEffect: string;
  /** A phrase the operator types, checked by the server, for the direction that does harm. */
  typedPhrase: Partial<Record<LeverSetting, string>>;
  /** What a direction needs beyond managing levers, and who that leaves, in the words of the refusal. */
  needs?: Partial<Record<LeverSetting, { capability: Capability; refusal: string }>>;
}

const OFF_WORDS = new Set(['0', 'false', 'off', 'no']);
const ON_WORDS = new Set(['1', 'true', 'on', 'yes']);

function readBooleanish(raw: string | undefined): LeverSetting | null {
  const value = raw?.trim().toLowerCase();
  if (!value) return null;
  if (OFF_WORDS.has(value)) return 'off';
  if (ON_WORDS.has(value)) return 'on';
  return null;
}

// Only the exact word the purge has always required turns it on; anything else
// that is not an explicit off leaves it to the runtime value.
function readPurgeEnv(raw: string | undefined): LeverSetting | null {
  const value = raw?.trim().toLowerCase();
  if (value === 'true') return 'on';
  return value && OFF_WORDS.has(value) ? 'off' : null;
}

export const SOFT_DELETED_PURGE_PHRASE = 'purge soft-deleted data';

export const PLATFORM_LEVERS: readonly PlatformLever[] = [
  {
    key: SOFT_DELETED_PURGE_LEVER,
    label: 'Purge of soft-deleted data',
    envVar: 'SOFT_DELETED_RESOURCE_PURGE_ENABLED',
    envValue: () => process.env['SOFT_DELETED_RESOURCE_PURGE_ENABLED'],
    readEnv: readPurgeEnv,
    unsetDefault: 'off',
    storeUnavailable: 'off',
    onEffect:
      'The nightly sweep permanently deletes every soft-deleted resource past its recovery window, for every account. Rows under a legal hold are kept. Deleted rows cannot be restored.',
    offEffect:
      'The nightly sweep deletes nothing, so data people deleted stays past the 30 days the privacy page promises.',
    typedPhrase: { on: SOFT_DELETED_PURGE_PHRASE },
  },
  {
    key: CHECKOUT_LEVER,
    label: 'Checkout and top-ups',
    envVar: 'STRIPE_CHECKOUT_ENABLED',
    envValue: () => process.env['STRIPE_CHECKOUT_ENABLED'],
    readEnv: readBooleanish,
    unsetDefault: 'off',
    storeUnavailable: 'off',
    onEffect: 'Accounts can start a paid checkout, buy a top-up and be auto-reloaded.',
    offEffect:
      'Every new checkout, top-up and auto-reload is refused for every account. Existing subscriptions keep renewing.',
    typedPhrase: {},
  },
  {
    key: SUPPORT_AGENT_LEVER,
    label: 'Automated support answers',
    envVar: 'SUPPORT_AGENT_ENABLED',
    envValue: () => process.env['SUPPORT_AGENT_ENABLED'],
    readEnv: readBooleanish,
    unsetDefault: 'on',
    storeUnavailable: 'bootstrap',
    onEffect: 'Help and Support answers questions with the support agent before a person.',
    offEffect:
      'Help and Support stops answering automatically; every question waits for a ticket or live chat.',
    typedPhrase: {},
  },
  {
    key: PAY_PER_USE_LEVER,
    label: 'Credits without a plan',
    envVar: 'PAY_PER_USE_ENABLED',
    envValue: () => process.env['PAY_PER_USE_ENABLED'],
    readEnv: readBooleanish,
    unsetDefault: 'off',
    storeUnavailable: 'off',
    onEffect:
      'A person on Free can buy credits and use them for models, images, deep research and multi-step tasks that Free does not include.',
    offEffect:
      'Credits are sold only with a paid plan. A balance bought on Free stays, but pays for nothing until this is on again.',
    typedPhrase: {},
  },
  {
    key: PRODUCT_IMPROVEMENT_LEVER,
    label: 'Product improvement agents',
    envVar: 'PRODUCT_IMPROVEMENT_ENABLED',
    envValue: () => process.env['PRODUCT_IMPROVEMENT_ENABLED'],
    readEnv: readBooleanish,
    unsetDefault: 'off',
    storeUnavailable: 'off',
    onEffect:
      'Reports are read by an AI analyst, grouped into problems and, as far as the settings allow, investigated and fixed.',
    offEffect:
      'No report is analysed, no engineering task starts, running ones are told to stop, and nothing merges or deploys. Reports are still stored.',
    typedPhrase: {},
    needs: {
      on: {
        capability: 'improvement.configure',
        refusal:
          'Only the CEO can switch the product improvement agents on. You can switch them off at any time.',
      },
    },
  },
];

const LEVERS_BY_KEY: ReadonlyMap<string, PlatformLever> = new Map(
  PLATFORM_LEVERS.map((lever) => [lever.key, lever]),
);

export function platformLever(key: string): PlatformLever | null {
  return LEVERS_BY_KEY.get(key) ?? null;
}

export type StoredLever = LeverSetting | 'absent' | 'unavailable';

export interface LeverResolution {
  effective: LeverSetting;
  /** The deployment variable says off, so no stored value can turn the lever on. */
  pinnedByEnv: boolean;
  source: 'env_pin' | 'runtime' | 'env_default' | 'default' | 'store_unavailable';
}

/**
 * The single precedence rule for every lever. An explicit "off" in the
 * deployment variable wins over everything; then the stored value; then the
 * variable as a bootstrap; then the lever's own default. An unreadable store
 * takes the lever's declared safe side.
 */
export function resolveLever(
  lever: Pick<PlatformLever, 'readEnv' | 'unsetDefault' | 'storeUnavailable'>,
  envRaw: string | undefined,
  stored: StoredLever,
): LeverResolution {
  const env = lever.readEnv(envRaw);
  if (env === 'off') return { effective: 'off', pinnedByEnv: true, source: 'env_pin' };
  const bootstrap = env ?? lever.unsetDefault;
  if (stored === 'unavailable') {
    return {
      effective: lever.storeUnavailable === 'off' ? 'off' : bootstrap,
      pinnedByEnv: false,
      source: 'store_unavailable',
    };
  }
  if (stored === 'absent') {
    return { effective: bootstrap, pinnedByEnv: false, source: env ? 'env_default' : 'default' };
  }
  return { effective: stored, pinnedByEnv: false, source: 'runtime' };
}

/** The deployment itself says that nothing is sold, whatever the console's switch says. */
export function checkoutPinnedClosed(): boolean {
  const lever = LEVERS_BY_KEY.get(CHECKOUT_LEVER)!;
  return resolveLever(lever, lever.envValue(), 'absent').pinnedByEnv;
}

export function storedLeverSetting(definition: FlagDefinition | null): StoredLever {
  if (!definition || definition.archivedAt !== null) return 'absent';
  if (definition.killSwitch) return 'off';
  return definition.defaultVariant === FLAG_ON_VARIANT ? 'on' : 'off';
}

export function platformLeverDefinition(
  lever: PlatformLever,
  setting: LeverSetting,
): FlagDefinitionInput {
  return {
    key: lever.key,
    description: `${lever.label}. Runtime value under ${lever.envVar}, which pins it off when set to off.`,
    killSwitch: false,
    variants: [FLAG_ON_VARIANT, FLAG_OFF_VARIANT],
    defaultVariant: setting === 'on' ? FLAG_ON_VARIANT : FLAG_OFF_VARIANT,
    rules: [],
    expiresAt: null,
    maturity: 'general_availability',
    owner: 'platform',
  };
}

export async function readStoredLever(
  key: PlatformLeverKey,
  db: DatabaseAdapter = getNeonDb(),
): Promise<StoredLever> {
  try {
    return storedLeverSetting(await getFlagDefinition(key, db));
  } catch (error) {
    logger.error({ error, lever: key }, '[platform-levers] stored value unreadable');
    return 'unavailable';
  }
}

/**
 * Reads the store on every call, so a lever change applies to the next request on every instance.
 * A lever the deployment holds off is answered without it: public pages ask, and every read wakes a
 * database that suspends.
 */
export async function readPlatformLever(
  key: PlatformLeverKey,
  db: DatabaseAdapter = getNeonDb(),
): Promise<LeverResolution> {
  const lever = LEVERS_BY_KEY.get(key);
  if (!lever) throw new Error(`Unknown platform lever ${key}`);
  const envRaw = lever.envValue();
  const pinned = resolveLever(lever, envRaw, 'absent');
  if (pinned.pinnedByEnv) return pinned;
  return resolveLever(lever, envRaw, await readStoredLever(key, db));
}

export async function platformLeverOn(key: PlatformLeverKey): Promise<boolean> {
  return (await readPlatformLever(key)).effective === 'on';
}

/** The levers a public page speaks of. */
const SHOWN_LEVERS: ReadonlySet<PlatformLeverKey> = new Set([CHECKOUT_LEVER]);

const SHOWN_LEVER_KEY_PREFIX = 'agi-platform-lever:stored:';
/**
 * "On" is a promise to the reader, so a page repeats it only this long after the
 * database said so, a change that could not be told included.
 */
const SHOWN_ON_TTL_SECONDS = 15 * 60;
/**
 * "Off" promises nothing and is what stands until launch. It lasts until the
 * hourly renewal, with one missed probe to spare, so that no visit wakes the
 * database for it.
 */
const SHOWN_OFF_TTL_SECONDS = 2 * 60 * 60;

/**
 * Keeps a stored value beside the database, for the pages that only show it.
 * False when the pages could not be told, which the operator has to hear.
 */
export async function rememberShownLever(
  key: PlatformLeverKey,
  stored: LeverSetting | 'absent',
): Promise<boolean> {
  const lever = LEVERS_BY_KEY.get(key);
  if (!lever || !SHOWN_LEVERS.has(key) || !dbLowPowerEnabled()) return true;
  const on = resolveLever(lever, lever.envValue(), stored).effective === 'on';
  try {
    const store = getKeyValueStore();
    if (!store) return true;
    return await store.set(`${SHOWN_LEVER_KEY_PREFIX}${key}`, stored, {
      ttlSeconds: on ? SHOWN_ON_TTL_SECONDS : SHOWN_OFF_TTL_SECONDS,
    });
  } catch (error) {
    logger.error({ error, lever: key }, '[platform-levers] public pages could not be told');
    return false;
  }
}

async function recallShownLever(key: PlatformLeverKey): Promise<StoredLever | null> {
  if (!dbLowPowerEnabled()) return null;
  try {
    const value = await getKeyValueStore()?.get<string>(`${SHOWN_LEVER_KEY_PREFIX}${key}`);
    return value === 'on' || value === 'off' || value === 'absent' ? value : null;
  } catch (error) {
    logger.warn({ error, lever: key }, '[platform-levers] remembered value unreadable');
    return null;
  }
}

async function readAndRememberLever(key: PlatformLeverKey): Promise<LeverResolution> {
  const resolution = await readPlatformLever(key);
  if (resolution.source === 'runtime') await rememberShownLever(key, resolution.effective);
  else if (resolution.source === 'default' || resolution.source === 'env_default') {
    await rememberShownLever(key, 'absent');
  }
  return resolution;
}

/**
 * What a public page says about a lever. In database low power it may come from
 * the last stored value, which a change replaces at once, so that a visit does
 * not wake the database. Whatever acts on a lever asks {@link platformLeverOn}.
 */
export async function platformLeverShownOn(key: PlatformLeverKey): Promise<boolean> {
  const recalled = await recallShownLever(key);
  const lever = LEVERS_BY_KEY.get(key);
  if (recalled !== null && lever) {
    return resolveLever(lever, lever.envValue(), recalled).effective === 'on';
  }
  return (await readAndRememberLever(key)).effective === 'on';
}

/** Reads the shown levers again, for the hourly run that has the database up anyway. */
export async function renewShownLevers(): Promise<void> {
  if (!dbLowPowerEnabled()) return;
  for (const key of SHOWN_LEVERS) await readAndRememberLever(key);
}
