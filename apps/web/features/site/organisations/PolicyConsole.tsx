'use client';

import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, ShieldCheck } from 'lucide-react';
import { contactMailto } from '@/lib/legal-constants';
import { Arrow } from '@/features/site/components/Action';
import styles from './console.module.css';
import layout from './policy.module.css';
import { PolicyContext, usePolicy, type PolicyState, type SwitchId } from './policy-state';

export const POLICY_SWITCHES: readonly {
  id: SwitchId;
  title: string;
  on: string;
  off: string;
  effect: readonly [subject: string, on: string, off: string];
}[] = [
  {
    id: 'cloud',
    title: 'Cloud compute',
    on: 'When off, members of this workspace cannot run Cloud turns, images, video, embeddings, or transcription.',
    off: 'When off, members of this workspace cannot run Cloud turns, images, video, embeddings, or transcription.',
    effect: ['Cloud', 'Members may run it', 'Refused for every member'],
  },
  {
    id: 'sharing',
    title: 'Public sharing',
    on: 'Members may publish a chat or an artifact to an anonymous public link.',
    off: 'Off. No new public links. Existing links stay up until revoked.',
    effect: ['Public links', 'Members may publish', 'No new ones'],
  },
  {
    id: 'memory',
    title: 'Memory',
    on: 'Members may use memory here. Each member turns it on for this workspace in their own settings.',
    off: 'Off for every member of this workspace.',
    effect: ['Memory', 'Each member decides', 'Off for everyone'],
  },
];

export const SECRET_MODES = {
  warn: {
    label: 'Warn',
    hint: 'The member sees a warning and can still send the message as written.',
    effect: 'Sent after a warning',
  },
  redact: {
    label: 'Redact',
    hint: 'The secret is removed from the message before it is sent, and the member is told how many were removed.',
    effect: 'Removed before sending',
  },
  block: {
    label: 'Block',
    hint: 'The message is not sent until the member removes the secret.',
    effect: 'Held until it is taken out',
  },
} as const;

export const PRIVACY_MODES = { local: 'Local', byok: 'Your own keys', cloud: 'Cloud' } as const;

const START_EFFECT = {
  local: 'Starts in Local',
  byok: 'Starts on your own keys',
  cloud: 'Starts in Cloud',
} as const;

const DEFAULT_POLICY: PolicyState = {
  cloud: true,
  start: 'cloud',
  sharing: true,
  memory: true,
  secrets: 'redact',
};
const MAIL_SUBJECT = 'Enterprise workspace policy';

function effects(policy: PolicyState): readonly (readonly [string, string])[] {
  return [
    ...POLICY_SWITCHES.map(
      ({ id, effect: [subject, on, off] }) => [subject, policy[id] ? on : off] as const,
    ),
    ['A new conversation', START_EFFECT[policy.start]] as const,
    ['A secret typed into chat', SECRET_MODES[policy.secrets].effect] as const,
  ];
}

function Choice({
  title,
  note,
  value,
  options,
  onChange,
}: {
  title: string;
  note: string;
  value: string;
  options: readonly (readonly [value: string, label: string])[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="agi-scene-rule">
      <span>
        <span className="agi-scene-rule-title">{title}</span>
        <span className="agi-scene-sheet-note">{note}</span>
      </span>
      <span className={`agi-scene-picker ${styles['pick']}`}>
        {options.find(([option]) => option === value)?.[1]}
        <ChevronDown className="agi-app-icon agi-app-icon--sm agi-app-quiet" aria-hidden="true" />
        <select aria-label={title} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map(([option, label]) => (
            <option key={option} value={option}>
              {label}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}

/** The policy page of the console, with switches that switch. The copy is the product's own. */
export function PolicyBody() {
  const { policy, change } = usePolicy();
  const [cloud, ...rest] = POLICY_SWITCHES;
  const rule = (item: (typeof POLICY_SWITCHES)[number] | undefined) =>
    item ? (
      <label key={item.id} className={`agi-scene-rule ${styles['rule']}`}>
        <span>
          <span className="agi-scene-rule-title">{item.title}</span>
          <span className="agi-scene-sheet-note">{policy[item.id] ? item.on : item.off}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={item.title}
          checked={policy[item.id]}
          onChange={(event) => change({ [item.id]: event.target.checked })}
        />
        <span className="agi-scene-tick" data-on={policy[item.id] || undefined} aria-hidden="true">
          <Check className="agi-scene-tick-mark" />
        </span>
      </label>
    ) : null;

  return (
    <div className={`agi-scene-sheet ${styles['working']} ${styles['sheet']}`}>
      <div className="agi-scene-sheet-head">
        <span className="agi-scene-sheet-heading">
          <ShieldCheck className="agi-scene-icon" aria-hidden="true" />
          Workspace policy
        </span>
        <span className="agi-scene-sheet-note" data-gap="true">
          These rules bind every member of this workspace. Personal accounts are unaffected.
        </span>
      </div>
      {rule(cloud)}
      <Choice
        title="Default privacy mode"
        note="What a new conversation starts in for members of this workspace."
        value={policy.start}
        options={Object.entries(PRIVACY_MODES)}
        onChange={(start) => change({ start: start as PolicyState['start'] })}
      />
      {rest.map(rule)}
      <Choice
        title="Secrets typed into chat"
        note={SECRET_MODES[policy.secrets].hint}
        value={policy.secrets}
        options={Object.entries(SECRET_MODES).map(([value, { label }]) => [value, label])}
        onChange={(secrets) => change({ secrets: secrets as PolicyState['secrets'] })}
      />
    </div>
  );
}

/** Puts the policy window beside what each setting means for a member, and lets it be sent on. */
export function PolicyBench({
  children,
  window: scene,
}: {
  children: ReactNode;
  window: ReactNode;
}) {
  const [policy, setPolicy] = useState(DEFAULT_POLICY);
  const rows = effects(policy);
  const body = `We would like to run the workspace like this:\n\n${rows
    .map(([subject, state]) => `${subject}: ${state}`)
    .join('\n')}\n`;

  return (
    <PolicyContext
      value={{ policy, change: (next) => setPolicy((current) => ({ ...current, ...next })) }}
    >
      <div className={layout['bench']}>
        <div className={layout['words']}>
          {children}
          <dl className={layout['effects']} aria-live="polite">
            {rows.map(([subject, state]) => (
              <div key={subject}>
                <dt>{subject}</dt>
                <dd key={state}>{state}</dd>
              </div>
            ))}
          </dl>
          <a className="s-btn" data-kind="line" href={contactMailto(MAIL_SUBJECT, body)}>
            Send these settings to sales
            <Arrow />
          </a>
        </div>
        <div className={`${styles['console']} ${layout['window']}`}>{scene}</div>
      </div>
    </PolicyContext>
  );
}
