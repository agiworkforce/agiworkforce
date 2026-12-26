import type { Capability } from '@/features/admin/lib/staff-capabilities';

export type HoldsCapability = (capability: Capability) => boolean;

/** The person's role does not reach this change, although it reaches the problem. */
export class ImprovementCapabilityError extends Error {
  constructor(
    readonly capability: Capability,
    /** The areas agents are stopped in that the change would let them back into. */
    readonly areas: readonly string[] = [],
  ) {
    super(`This change needs ${capability}`);
    this.name = 'ImprovementCapabilityError';
  }
}
