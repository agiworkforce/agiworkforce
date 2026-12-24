'use client';

import { createContext, use, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, Mail, Trash2 } from 'lucide-react';
import { Slate } from '@/features/site/components/Slate';
import styles from './console.module.css';
import seats from './seats.module.css';

const MEMBERS = [
  { name: 'A. Okafor', role: 'Owner', email: 'a.okafor@example.com' },
  { name: 'J. Lindqvist', role: 'Admin', email: 'j.lindqvist@example.com' },
  { name: 'M. Ferreira', role: 'Member', email: 'm.ferreira@example.com' },
] as const;
const ROLES = ['Member', 'Viewer', 'Admin'] as const;
const FIRST_GUEST = 'r.nakamura@example.com';
const MAX_INVITED = 3;

interface Invitation {
  email: string;
  role: string;
}

const InviteContext = createContext<{
  invited: readonly Invitation[];
  add: (invitation: Invitation) => void;
  revoke: (email: string) => void;
} | null>(null);

function useInvitations() {
  const value = use(InviteContext);
  if (!value) throw new Error('useInvitations needs a SeatStage around it');
  return value;
}

/** The members page of the console. An invitation made here holds a seat until it is revoked. */
export function MembersBody() {
  const { invited, add, revoke } = useInvitations();
  const [role, setRole] = useState<string>(ROLES[0]);
  const full = invited.length >= MAX_INVITED;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get('email') ?? '').trim();
    if (!email || full) return;
    add({ email, role });
    form.reset();
    const field = form.elements.namedItem('email');
    if (field instanceof HTMLInputElement) field.value = '';
  };

  return (
    <>
      <div className={`agi-scene-sheet ${styles['working']}`}>
        <div className="agi-scene-sheet-head">
          <span className="agi-scene-sheet-title">Invite teammate</span>
          <span className="agi-scene-sheet-note">Invitations expire after 7 days.</span>
        </div>
        <form className={`agi-scene-invite ${seats['invite']}`} onSubmit={submit}>
          <label className="agi-scene-invite-field" data-grow="true">
            Email address
            <input
              className="agi-scene-input"
              data-control="true"
              type="email"
              name="email"
              autoComplete="off"
              required
              defaultValue={FIRST_GUEST}
            />
          </label>
          <span className="agi-scene-invite-field">
            Role
            <span className={`agi-scene-picker ${styles['pick']}`} data-wide="true">
              {role} role
              <ChevronDown className="agi-app-icon agi-app-icon--sm" aria-hidden="true" />
              <select
                aria-label="Invitation role"
                value={role}
                onChange={(event) => setRole(event.target.value)}
              >
                {ROLES.map((option) => (
                  <option key={option} value={option}>
                    {option} role
                  </option>
                ))}
              </select>
            </span>
          </span>
          <button
            type="submit"
            className={`agi-scene-btn ${styles['press']}`}
            data-ink="true"
            data-size="control"
            disabled={full}
          >
            <Mail className="agi-scene-icon" aria-hidden="true" />
            Create invitation
          </button>
        </form>
      </div>
      <div className={`agi-scene-sheet ${styles['working']}`}>
        <div className="agi-scene-sheet-head">
          <span className="agi-scene-sheet-title">Invitations</span>
          <span className="agi-scene-sheet-note">
            {invited.length} pending {invited.length === 1 ? 'invitation' : 'invitations'}
          </span>
        </div>
        {invited.length === 0 ? (
          <p className={seats['quietly']}>No pending invitations.</p>
        ) : (
          invited.map((invitation) => (
            <div key={invitation.email} className={`agi-scene-member ${styles['arrives']}`}>
              <span className="agi-scene-member-id">
                <span className="agi-scene-member-name">{invitation.email}</span>
                <span className="agi-scene-member-email">
                  {invitation.role} · expires in 7 days
                </span>
              </span>
              <button
                type="button"
                className={`agi-scene-btn ${styles['press']} ${seats['revoke']}`}
                data-size="sm"
                aria-label={`Revoke invitation for ${invitation.email}`}
                onClick={() => revoke(invitation.email)}
              >
                Revoke
              </button>
            </div>
          ))
        )}
      </div>
      <div className="agi-scene-sheet">
        <div className="agi-scene-sheet-head">
          <span className="agi-scene-sheet-title">Members</span>
          <span className="agi-scene-sheet-note">{MEMBERS.length} active members</span>
        </div>
        {MEMBERS.map((member, index) => (
          <div key={member.email} className="agi-scene-member">
            <span className="agi-scene-avatar" aria-hidden="true">
              {member.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="agi-scene-member-id">
              <span className="agi-scene-member-name">
                {member.name}
                {index === 0 ? <i> (you)</i> : null}
              </span>
              <span className="agi-scene-member-email">{member.email}</span>
            </span>
            {index === 0 ? (
              <span className="agi-scene-member-role">{member.role} role</span>
            ) : (
              <>
                <span className="agi-scene-picker" data-wide="true">
                  {member.role} role
                  <ChevronDown className="agi-app-icon agi-app-icon--sm" aria-hidden="true" />
                </span>
                <span className="agi-scene-remove" aria-hidden="true">
                  <Trash2 className="agi-scene-icon" />
                </span>
              </>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/** The heading's count and the window under it are one thing: a seat drawn is a seat held. */
export function SeatStage({ heading, window: scene }: { heading: ReactNode; window: ReactNode }) {
  const [invited, setInvited] = useState<readonly Invitation[]>([]);
  const held = MEMBERS.length + invited.length;

  return (
    <InviteContext
      value={{
        invited,
        add: (invitation) =>
          setInvited((current) =>
            current.some(({ email }) => email === invitation.email)
              ? current
              : [...current, invitation],
          ),
        revoke: (email) => setInvited((current) => current.filter((item) => item.email !== email)),
      }}
    >
      <div className={seats['taken']}>
        <div className={seats['takenHead']}>
          {heading}
          <div className={seats['tally']}>
            <span className={seats['places']} aria-hidden="true">
              {MEMBERS.map((member) => (
                <i key={member.email} />
              ))}
              {invited.map((invitation) => (
                <i key={invitation.email} data-kind="invited" />
              ))}
            </span>
            <p role="status">
              {`${held} seats held: ${MEMBERS.length} members and ${invited.length} ${invited.length === 1 ? 'invitation' : 'invitations'}. Create one below.`}
            </p>
          </div>
        </div>
        <div className={seats['window']}>
          <div className={`${styles['console']} ${seats['stage']}`}>{scene}</div>
          <Slate>
            An example workspace that works on this page only. Nothing you type is sent.
          </Slate>
        </div>
      </div>
    </InviteContext>
  );
}
