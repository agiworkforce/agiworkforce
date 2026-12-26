export interface ReportIdentity {
  reportId: string;
  /** When the person first pressed send, which a report sent later keeps. */
  occurredAt: string;
}

export interface DraftIdentity {
  /** The id of the draft holding exactly this content, the same on every attempt to send it. */
  identify: (...content: readonly unknown[]) => ReportIdentity;
  /** The server has the report, or it waits here to be sent: what is written next is another. */
  settle: () => void;
}

/**
 * An attempt whose answer was lost may have been stored, so the same content goes again under the
 * same id. Changed content gets its own: under the old id the server would answer for the first
 * version and drop the change.
 */
export function createDraftIdentity(newReportId: () => string): DraftIdentity {
  let current: { content: readonly unknown[]; identity: ReportIdentity } | null = null;
  return {
    identify: (...content) => {
      const same =
        current !== null &&
        current.content.length === content.length &&
        content.every((part, index) => Object.is(part, current?.content[index]));
      if (!same || current === null) {
        current = {
          content,
          identity: { reportId: newReportId(), occurredAt: new Date().toISOString() },
        };
      }
      return current.identity;
    },
    settle: () => {
      current = null;
    },
  };
}
