import { useCallback, useEffect, useRef, useState } from 'react';

import {
  cloudWebActionFor,
  getCloudTwoFactorStatus,
  listCloudSecurityActivity,
  type CloudSecurityActivity,
  type CloudTwoFactorStatus,
  type CloudWebAction,
} from '../../../api/cloudAccountSettings';
import {
  isPresentationModeEnabled,
  setPresentationModeEnabled,
} from '../../../services/ownedWindowPresentation';
import { CloudBridgedSection } from './CloudBridgedSection';
import { CloudWebActionNotice } from './CloudWebActionNotice';
import { SectionError, SectionHeading, SectionLoading, formatSettingsDate } from './SectionChrome';

function PresentationModeRow() {
  const [enabled, setEnabled] = useState(() => isPresentationModeEnabled());

  return (
    <div className="rounded-lg border border-border bg-card/40 p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">Presentation mode</p>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
            Payment windows are hidden from screen sharing and recording. Turning this on lets
            viewers see your card details. This device only.
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            aria-label="Presentation mode"
            checked={enabled}
            onChange={(event) => {
              const next = event.target.checked;
              setPresentationModeEnabled(next);
              setEnabled(next);
            }}
          />
          {enabled ? 'On' : 'Off'}
        </label>
      </div>
      {enabled ? (
        <p role="status" className="mt-3 text-xs text-muted-foreground">
          Payment windows can now be recorded. Turn this off after your demo.
        </p>
      ) : null}
    </div>
  );
}

export function CloudSecuritySection() {
  const [twoFactor, setTwoFactor] = useState<CloudTwoFactorStatus | null>(null);
  const [activity, setActivity] = useState<CloudSecurityActivity[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [webAction, setWebAction] = useState<CloudWebAction | null>(null);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError(null);
    setWebAction(null);
    try {
      const [status, entries] = await Promise.all([
        getCloudTwoFactorStatus(),
        listCloudSecurityActivity(10),
      ]);
      if (generation.current !== current) return;
      setTwoFactor(status);
      setActivity(entries);
    } catch (caught) {
      if (generation.current === current) {
        const action = cloudWebActionFor(caught);
        if (action) setWebAction(action);
        else
          setError(
            caught instanceof Error ? caught.message : 'Could not load your Cloud security status.',
          );
      }
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  return (
    <div className="flex flex-col gap-6" data-testid="cloud-security">
      <SectionHeading
        title="Security"
        description="Two-factor sign-in and recent activity on your AGI Cloud account."
      />

      {loading ? <SectionLoading label="Loading Cloud security status…" /> : null}
      {error ? <SectionError message={error} onRetry={() => void load()} /> : null}
      {webAction ? <CloudWebActionNotice action={webAction} /> : null}

      {!loading && twoFactor ? (
        <div className="rounded-lg border border-border bg-card/40 p-5">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-medium text-foreground">Two-factor authentication</p>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                twoFactor.enabled ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
              }`}
            >
              {twoFactor.enabled ? 'Enabled' : 'Not enabled'}
            </span>
          </div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            {twoFactor.enabled
              ? twoFactor.backupCodesReady
                ? 'Backup codes are set.'
                : 'No backup codes yet. Create some so you can sign in without your authenticator app.'
              : 'Add a second step to protect your account.'}
          </p>
        </div>
      ) : null}

      <PresentationModeRow />

      {!loading && activity !== null ? (
        <div>
          <h3 className="text-sm font-medium text-foreground">Recent account activity</h3>
          {activity.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">No recorded account activity yet.</p>
          ) : (
            <ul className="mt-3 overflow-hidden rounded-lg border border-border bg-card/40">
              {activity.map((entry, index) => (
                <li
                  key={entry.id}
                  className={`flex items-center justify-between gap-4 p-4 ${
                    index > 0 ? 'border-t border-border/60' : ''
                  }`}
                >
                  <p className="min-w-0 truncate text-xs text-foreground">{entry.description}</p>
                  <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {formatSettingsDate(entry.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="border-t border-border pt-6">
        <CloudBridgedSection
          sectionKey="security-credentials"
          title="Password and two-factor enrollment"
          description="Change your password or add a second step on the web."
          path="/settings/security"
          action="Open credential settings"
        />
      </div>
    </div>
  );
}
