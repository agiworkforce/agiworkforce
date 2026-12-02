import 'server-only';

import { CloudComputerRulesSchema, type CloudComputerRules } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * The person's rules for one agent's cloud computer, kept on their thread with
 * that agent (`user_agent_threads.computer_rules`, migration 0455). Only the
 * person writes them, through their own signed-in request; no tool the model
 * can call reaches this, so a page or a tool result can never change them.
 */

export type AgentComputerRulesRead =
  { ok: true; rules: CloudComputerRules } | { ok: false; reason: 'no_thread' | 'unreadable' };

export async function readAgentComputerRules(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
): Promise<AgentComputerRulesRead> {
  const [row] = await db.query<{ computer_rules: unknown }>(
    `select computer_rules
       from public.user_agent_threads
      where agent_id = $1::uuid
        and user_id = $2
      limit 1`,
    [agentId, userId],
  );
  if (!row) return { ok: false, reason: 'no_thread' };
  const rules = CloudComputerRulesSchema.safeParse(row.computer_rules ?? {});
  return rules.success ? { ok: true, rules: rules.data } : { ok: false, reason: 'unreadable' };
}

/** Replaces the rules. Null when the person has no thread with this agent yet. */
export async function writeAgentComputerRules(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  rules: CloudComputerRules,
): Promise<CloudComputerRules | null> {
  const parsed = CloudComputerRulesSchema.parse(rules);
  const [row] = await db.query<{ computer_rules: unknown }>(
    `update public.user_agent_threads
        set computer_rules = $3::jsonb,
            updated_at = now()
      where agent_id = $1::uuid
        and user_id = $2
      returning computer_rules`,
    [agentId, userId, JSON.stringify(parsed)],
  );
  return row ? CloudComputerRulesSchema.parse(row.computer_rules) : null;
}
