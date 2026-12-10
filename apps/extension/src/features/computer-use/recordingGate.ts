/**
 * Whether a page may be recorded. A recording works on a site AGI may act on: one the person approved by
 * name, or any ordinary website once they have turned on "Work on all websites". An account page, a
 * blocked site and a site nothing covers are refused, each in its own words.
 */
export const RECORDING_NEEDS_APPROVAL = 'Approve this site in Permissions before recording.';

export async function recordingRefusalFor(input: {
  readonly origin: string | null;
  readonly isAccountOrigin: (origin: string) => boolean;
  readonly isBlocked: (origin: string) => Promise<boolean>;
  readonly approvedByName: (origin: string) => boolean;
  readonly allSitesCovers: (origin: string) => Promise<boolean>;
}): Promise<string | null> {
  const { origin } = input;
  if (!origin || input.isAccountOrigin(origin)) return 'Only an eligible website can be recorded.';
  if (await input.isBlocked(origin)) return 'Recording is disabled for this blocked site.';
  if (input.approvedByName(origin)) return null;
  if (await input.allSitesCovers(origin).catch(() => false)) return null;
  return RECORDING_NEEDS_APPROVAL;
}
