import type { SupportCaseCategory } from '@agiworkforce/cloud-contracts/support';

/**
 * The case topic an accessibility report opens with. The server gives it top
 * priority (lib/support/handoff/priority.ts); the client sends only the topic.
 */
export const ACCESSIBILITY_CATEGORY: SupportCaseCategory = 'accessibility';
