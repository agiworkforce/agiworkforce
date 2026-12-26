'use client';

import type { FeedbackReportType } from '@agiworkforce/cloud-contracts';
import { emitAppCommand } from '@shared/lib/app-commands';

let requested: FeedbackReportType | null = null;

/** Opens the feedback form with a kind already chosen, or runs `fallback` where no screen has one. */
export function openFeedbackReport(kind: FeedbackReportType, fallback: () => void): void {
  requested = kind;
  if (emitAppCommand('open-feedback')) return;
  requested = null;
  fallback();
}

/** The kind the form was opened for, once: opened any other way it keeps the person's own choice. */
export function takeRequestedFeedbackKind(): FeedbackReportType | null {
  const kind = requested;
  requested = null;
  return kind;
}
