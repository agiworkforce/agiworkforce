import type { CouncilMessageReference } from '@agiworkforce/cloud-contracts';

export {
  councilReferenceFrom,
  isCouncilMoving,
  isOpenCouncil as isOpenCouncilReference,
} from '@agiworkforce/cloud-contracts';

export function sameCouncilReference(
  left: CouncilMessageReference | null | undefined,
  right: CouncilMessageReference | null | undefined,
): boolean {
  return (
    left?.runId === right?.runId &&
    left?.status === right?.status &&
    left?.agents === right?.agents &&
    left?.endedAt === right?.endedAt
  );
}
