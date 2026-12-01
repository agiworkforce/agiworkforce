import 'server-only';

import { CloudComputerRulesSchema, type CloudComputerRules } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { canUseCloudComputer } from '@agiworkforce/types';
import {
  DEVICE_STEP_DEFINITIONS,
  type DesktopHostDeclaration,
  type DeviceStepCapability,
  type DeviceStepRoot,
} from '@agiworkforce/local-runtime-contract';

import { agentHomeAvailable } from '@/lib/e2b/agent-home';
import { readCloudComputerAllowed } from '@/lib/feature-flags/cloud-computer-gate';
import { logger } from '@/lib/logger';

import { CLOUD_HOST_STEP_TOOLS } from './cloud-host-steps';
import { deviceStepToolDefs, type DeviceToolDef } from './device-tools';

/**
 * The server's own declaration of an agent's cloud computer for one turn. It is
 * made on the server from the database, never from a header: the person's
 * client cannot ask for it, and it exists only on a turn in the thread of an
 * agent whose environment is `computer`, for an account the flag and the plan
 * admit, on Managed Cloud.
 */
export interface CloudHostDeclaration {
  userId: string;
  agentId: string;
  conversationId: string;
  planTier: string;
  /** The person's own rules for this agent's computer; they only tighten. */
  rules: CloudComputerRules;
}

export const CLOUD_HOST_HOME_DIRECTORY = '/home/agent';

/** The one folder file steps act in: the agent user's home on the computer. */
export const CLOUD_HOST_ROOTS: readonly DeviceStepRoot[] = Object.freeze([
  { id: 'home', name: 'Home', path: CLOUD_HOST_HOME_DIRECTORY },
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ThreadAgentRow {
  agent_id: string;
  environment: string;
  status: string;
  computer_rules: unknown;
}

export interface ResolveCloudHostInput {
  db: DatabaseAdapter;
  userId: string;
  conversationId: string | null | undefined;
  planTier: string | null | undefined;
  /** Overridable for tests; production reads the flag store. */
  readAllowed?: (userId: string, planTier: string | null | undefined) => Promise<boolean>;
  /** Overridable for tests; production checks the E2B key and the template. */
  available?: () => boolean;
}

/**
 * The cloud host for this turn, or null. Null is the answer for every turn that
 * is not in the person's own conversation with an active `computer` agent, and
 * for every account the flag or the plan does not admit. A lookup failure is
 * null too: the turn then runs without a computer rather than with one it may
 * not have.
 */
export async function resolveCloudHostForTurn(
  input: ResolveCloudHostInput,
): Promise<CloudHostDeclaration | null> {
  const { db, userId, conversationId, planTier } = input;
  if (!conversationId || !UUID_PATTERN.test(conversationId) || !planTier) return null;
  if (!(input.available ?? agentHomeAvailable)()) return null;
  // Most turns are on plans that never get a computer; they cost no query.
  if (!canUseCloudComputer(planTier)) return null;

  let row: ThreadAgentRow | undefined;
  try {
    [row] = await db.query<ThreadAgentRow>(
      `select a.id as agent_id, a.environment, a.status, t.computer_rules
         from public.web_conversations c
         join public.user_agents a on a.id = c.agent_id
         left join public.user_agent_threads t on t.agent_id = a.id and t.user_id = c.user_id
        where c.id = $1::uuid
          and c.user_id = $2
        limit 1`,
      [conversationId, userId],
    );
  } catch (err) {
    logger.warn({ err, conversationId }, '[cloud-host] thread agent unreadable; no computer');
    return null;
  }
  if (!row || row.environment !== 'computer' || row.status !== 'active') return null;
  // Rules that do not parse are not an empty rule set: the turn runs without
  // the computer rather than without the person's rules.
  const rules = CloudComputerRulesSchema.safeParse(row.computer_rules ?? {});
  if (!rules.success) {
    logger.error({ conversationId }, '[cloud-host] computer rules unreadable; no computer');
    return null;
  }

  const allowed = await (input.readAllowed ?? readCloudComputerAllowed)(userId, planTier);
  if (!allowed) return null;

  return { userId, agentId: row.agent_id, conversationId, planTier, rules: rules.data };
}

/** The device-step declaration the shared tool definitions are built from. */
function cloudHostToolDeclaration(host: CloudHostDeclaration): DesktopHostDeclaration {
  const capabilities = [
    ...new Set<DeviceStepCapability>(
      CLOUD_HOST_STEP_TOOLS.map((tool) => DEVICE_STEP_DEFINITIONS[tool].capability),
    ),
  ];
  return {
    deviceId: `cloud-computer:${host.agentId}`,
    deviceName: 'cloud computer',
    platform: 'linux',
    appVersion: 'agent-home',
    capabilities,
    roots: [...CLOUD_HOST_ROOTS],
  };
}

export function cloudHostStepToolDefs(host: CloudHostDeclaration): DeviceToolDef[] {
  return deviceStepToolDefs(cloudHostToolDeclaration(host), {
    only: CLOUD_HOST_STEP_TOOLS,
    runsOn:
      "Runs on the agent's own cloud computer (a Linux desktop with Chrome); the person can watch it and take over. The turn waits while it does.",
  });
}
