import type { ReactNode } from 'react';
import {
  ChevronDown,
  Cloud,
  FileDiff,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  Shield,
  Square,
} from 'lucide-react';
import { DEVELOPER_AGENT_MODE_LABELS } from '@agiworkforce/local-runtime-contract';
import { AgiMark } from '@/shared/components/agi/AgiMark';

export interface EditorPanelChange {
  file: string;
  folder: string;
  rows: readonly { line: number; kind?: 'add' | 'remove'; text: string }[];
}

/** The tab VS Code gives a change that waits for an answer. */
export const proposedTab = (file: string) => `${file}, proposed change`;

function Question({ file, folder, rows }: EditorPanelChange) {
  const added = rows.filter((row) => row.kind === 'add').length;
  const removed = rows.filter((row) => row.kind === 'remove').length;
  return (
    <div className="agi-app-approval">
      <span className="agi-app-approval-title">
        <Pencil className="agi-app-icon" />
        {`Edit ${file}?`}
      </span>
      <span className="agi-app-approval-file">
        {folder}
        <span className="agi-app-diffstat">
          {added > 0 ? <b>+{added}</b> : null}
          {removed > 0 ? <i>{`\u2212${removed}`}</i> : null}
        </span>
        <FileDiff className="agi-app-icon" />
      </span>
      <span className="agi-app-approval-change">
        {rows.map((row) => (
          <span key={`${row.line}${row.text}`} data-change={row.kind}>
            <i>{row.line}</i>
            <b>{row.kind === 'add' ? '+' : row.kind === 'remove' ? '\u2212' : ''}</b>
            <span>{row.text}</span>
          </span>
        ))}
      </span>
      <span className="agi-app-approval-actions">
        <span className="agi-app-approval-allow">
          <span>Allow</span>
          <span>
            <ChevronDown className="agi-app-icon agi-app-icon--sm" />
          </span>
        </span>
        <span>Deny</span>
      </span>
    </div>
  );
}

/** The extension's own panel while it waits for an answer to a file change. */
export function EditorPanel({
  children,
  change,
  hidden,
}: {
  children: ReactNode;
  change: EditorPanelChange;
  hidden?: true;
}) {
  return (
    <div className="agi-app-view">
      <div className="agi-app-view-head" aria-hidden={hidden}>
        <AgiMark className="agi-app-mark" />
        <span className="agi-app-view-title">Chat</span>
        <History className="agi-app-icon agi-app-end" />
        <Plus className="agi-app-icon" />
        <MoreHorizontal className="agi-app-icon" />
      </div>
      <div className="agi-app-view-thread">{children}</div>
      <Question {...change} />
      <div className="agi-app-view-composer" aria-hidden={hidden}>
        <span className="agi-app-view-placeholder">Or tell AGI what to do instead</span>
        <div className="agi-app-view-bar">
          <Plus className="agi-app-icon" />
          <span className="agi-app-view-choice">
            <Shield className="agi-app-icon agi-app-icon--sm" />
            {DEVELOPER_AGENT_MODE_LABELS.ask}
            <ChevronDown className="agi-app-icon agi-app-icon--sm" />
          </span>
          <span className="agi-app-view-choice agi-app-end">
            Auto
            <ChevronDown className="agi-app-icon agi-app-icon--sm" />
          </span>
          <span className="agi-app-view-stop">
            <Square className="agi-app-icon agi-app-icon--sm" />
          </span>
        </div>
      </div>
      <span className="agi-app-view-route" aria-hidden={hidden}>
        <Cloud className="agi-app-icon agi-app-icon--sm" />
        Cloud
      </span>
    </div>
  );
}
