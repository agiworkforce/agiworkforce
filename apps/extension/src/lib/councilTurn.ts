import {
  CouncilMessageReferenceSchema,
  type CouncilMessageReference,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import { UUID_PATTERN } from './uuid';

/** The start of a council that has not come back yet, kept so it is never asked for twice. */
export interface CouncilStart {
  /** The request id and the answer's message id, the same one until the account says no. */
  id: string;
  /** Set once the account refused it, so the turn is an ordinary failed one. */
  refused?: true;
}

export interface CouncilTurnFields {
  council?: CouncilMessageReference;
  councilStart?: CouncilStart;
}

export function councilReference(run: CouncilRun): CouncilMessageReference {
  return {
    runId: run.id,
    status: run.outcome ?? (run.hold ? 'paused' : 'running'),
    agents: run.agents.length,
    startedAt: run.createdAt,
    ...(run.completedAt ? { endedAt: run.completedAt } : {}),
  };
}

export function sameCouncilReference(
  left: CouncilMessageReference | undefined,
  right: CouncilMessageReference,
): boolean {
  return (
    left?.runId === right.runId &&
    left.status === right.status &&
    left.agents === right.agents &&
    left.endedAt === right.endedAt
  );
}

export function isOpenCouncil(reference: CouncilMessageReference): boolean {
  return reference.status === 'running' || reference.status === 'paused';
}

/** The council fields of a stored turn, or none when what was stored cannot be trusted. */
export function readCouncilTurn(message: Record<string, unknown>): CouncilTurnFields {
  const reference = CouncilMessageReferenceSchema.safeParse(message['council']);
  if (reference.success) return { council: reference.data };
  const start = message['councilStart'];
  if (!start || typeof start !== 'object') return {};
  const { id, refused } = start as Record<string, unknown>;
  if (typeof id !== 'string' || !UUID_PATTERN.test(id)) return {};
  return { councilStart: { id, ...(refused === true ? { refused: true as const } : {}) } };
}

/** Whether the account writes this answer, so a copy from this device must never replace it. */
export function councilOwnsAnswer(message: CouncilTurnFields | undefined): boolean {
  if (!message) return false;
  if (message.council) return true;
  return message.councilStart !== undefined && message.councilStart.refused !== true;
}
