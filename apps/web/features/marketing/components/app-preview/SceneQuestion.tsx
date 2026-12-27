import type { ReactNode } from 'react';
import { ChevronRight, MoreHorizontal } from 'lucide-react';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';

/** The step in the reply that waits for an answer. */
export function SceneWaitingStep({ label }: { label: string }) {
  return (
    <span className="agi-scene-waiting">
      Needs approval: {label}
      <ChevronRight className="agi-app-icon" />
    </span>
  );
}

/** The question AGI asks where the message box is. Without `answers` the buttons are only drawn. */
export function SceneQuestion({
  label,
  reason,
  change,
  answers,
}: {
  label: string;
  reason: string;
  change: Readonly<Record<string, string>>;
  answers?: ReactNode;
}) {
  return (
    <div className="agi-scene-question">
      <div className="agi-scene-question-head">
        <span className="agi-scene-question-title">{label}?</span>
        <span className="agi-app-quiet">{reason}</span>
      </div>
      <dl className="agi-scene-question-change">
        {Object.entries(change).map(([field, value]) => (
          <div key={field} data-long={value.includes('\n') || undefined}>
            <dt>{field}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="agi-scene-question-answers">
        {answers ?? (
          <>
            <span className="agi-scene-btn" data-size="md">
              {TOOL_APPROVAL_ACTION_LABELS.deny}
            </span>
            <span className="agi-scene-btn" data-size="md" data-allow="true">
              {TOOL_APPROVAL_ACTION_LABELS.allow}
            </span>
            <span className="agi-scene-btn" data-size="md">
              <MoreHorizontal className="agi-app-icon" />
            </span>
          </>
        )}
      </div>
    </div>
  );
}
