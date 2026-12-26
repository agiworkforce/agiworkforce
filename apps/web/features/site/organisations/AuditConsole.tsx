'use client';

import { useState } from 'react';
import { ChevronDown, Download, ScrollText } from 'lucide-react';
import { auditWords } from '@/features/workspace-console/audit-words';
import styles from './console.module.css';

const COLUMNS = ['When', 'Actor', 'Action', 'Resource', 'Surface', 'Outcome'];
export const AUDIT_ROWS = [
  ['Example', 'example-owner', 'admin_policy_changed', 'organization', 'web', 'success'],
  ['Example', 'system', 'scim_user_provisioned', 'scim_provisioned_user', 'web', 'success'],
  ['Example', 'example-admin', 'data_exported', 'enterprise_audit_events', 'web', 'denied'],
  ['Example', 'example-owner', 'admin_policy_changed', 'organization', 'web', 'failure'],
] as const;
const ACTIONS = [...new Set(AUDIT_ROWS.map((row) => row[2]))];
const OUTCOMES = [...new Set(AUDIT_ROWS.map((row) => row[5]))];

function Filter({
  every,
  value,
  options,
  onChange,
}: {
  every: string;
  value: string;
  options: readonly string[];
  onChange: (next: string) => void;
}) {
  return (
    <span className={`agi-scene-picker ${styles['pick']}`}>
      {value ? auditWords(value) : every}
      <ChevronDown className="agi-app-icon agi-app-icon--sm agi-app-quiet" aria-hidden="true" />
      <select aria-label={every} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{every}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {auditWords(option)}
          </option>
        ))}
      </select>
    </span>
  );
}

/** The audit page of the console. Its filters filter, and its export leads to what an export holds. */
export function AuditBody({ exportHref }: { exportHref: string }) {
  const [action, setAction] = useState('');
  const [outcome, setOutcome] = useState('');
  const rows = AUDIT_ROWS.filter(
    (row) => (!action || row[2] === action) && (!outcome || row[5] === outcome),
  );

  return (
    <div className={`agi-scene-sheet ${styles['working']}`}>
      <div className="agi-scene-sheet-head" data-split="true">
        <span>
          <span className="agi-scene-sheet-heading">
            <ScrollText className="agi-scene-icon" aria-hidden="true" />
            Audit trail
          </span>
          <span className="agi-scene-sheet-note" data-gap="true">
            Administrative and identity events for this workspace. Append-only, entries cannot be
            edited or removed, including by an owner. Exporting is itself recorded here.
          </span>
        </span>
        <a className={`agi-scene-picker ${styles['press']}`} data-export="true" href={exportHref}>
          <Download className="agi-app-icon agi-app-icon--sm" aria-hidden="true" />
          Export JSONL
        </a>
      </div>
      <div className="agi-scene-filters">
        <Filter every="All actions" value={action} options={ACTIONS} onChange={setAction} />
        <Filter every="All outcomes" value={outcome} options={OUTCOMES} onChange={setOutcome} />
      </div>
      <div className={`agi-scene-audit ${styles['audit']}`}>
        {COLUMNS.map((column) => (
          <span key={column} className="agi-scene-audit-th">
            {column}
          </span>
        ))}
        {rows.flatMap(([when, actor, name, resource, surface, result], row) => [
          <span key={`${row}when`}>{when}</span>,
          <span key={`${row}actor`}>{actor}</span>,
          <span key={`${row}action`} data-strong="true">
            {auditWords(name)}
          </span>,
          <span key={`${row}resource`}>{auditWords(resource)}</span>,
          <span key={`${row}surface`} className="agi-app-quiet">
            {auditWords(surface)}
          </span>,
          <span key={`${row}outcome`}>
            <span className="agi-scene-outcome" data-outcome={result}>
              {auditWords(result)}
            </span>
          </span>,
        ])}
      </div>
      <div className="agi-scene-sheet-foot" role="status">
        <span className="agi-scene-sheet-note">
          {rows.length === 0
            ? 'No example event matches both filters.'
            : `Showing the most recent ${rows.length}. Export to get every matching event.`}
        </span>
      </div>
    </div>
  );
}
