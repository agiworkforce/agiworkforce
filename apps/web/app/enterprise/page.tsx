import { buildMetadata } from '@/lib/seo/metadata';
import { ENTERPRISE_SSO_COMING_SOON_LABEL, PRODUCT_NAMES } from '@agiworkforce/types';
import { ConsoleScenePreview } from '@/features/marketing/components/app-preview/ScenePreviews';
import { Action } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import { Window } from '@/features/site/components/Window';
import { AuditBody } from '@/features/site/organisations/AuditConsole';
import { ControlBand } from '@/features/site/organisations/ControlBand';
import { ExportReader } from '@/features/site/organisations/ExportReader';
import { ClaimRows, Facts } from '@/features/site/organisations/Facts';
import { LitConsole } from '@/features/site/organisations/LitConsole';
import { PolicyBench, PolicyBody } from '@/features/site/organisations/PolicyConsole';
import console from '@/features/site/organisations/console.module.css';
import styles from '@/features/site/organisations/enterprise.module.css';
import { BYOK_SURFACES, CLI_AVAILABILITY_NOTE, SURFACE_STATUS } from '@/lib/marketing-constants';

export const metadata = buildMetadata({
  title: 'Enterprise AI workspace: policy, audit, retention',
  description:
    'Run AI under your own controls: workspace policy, SCIM provisioning, audit export and retention windows, with a dated list of what is and is not built.',
  path: '/enterprise',
});

/** When the control rows were last checked against the code. Change it with any row. */
const STATUS_AS_OF = '6 December 2026';

/**
 * Field order is what `formatAuditEvent` emits; the metadata keys are the ones
 * the sanitiser in lib/security-audit.ts admits; the denial row is what the
 * export route records before it throws; newest-first matches the iterator.
 * Every value here is format, never a measurement, do not add counts.
 */
const AUDIT_EXPORT_FILENAME = 'agi-audit-<workspace-id>-2026-08-23.jsonl';

const AUDIT_EXPORT_EVENTS = [
  '{"id":"1f8a4d6c-7b52-4a19-9e30-2c6d84b1f077","organizationId":"7d2c9b41-53e8-4f60-a1b7-9c0e5d8a3f24","actorUserId":"user_31Kk8fQpZ2mXvR7d","surface":"web","action":"data_exported","resourceType":"enterprise_audit_events","resourceId":"7d2c9b41-53e8-4f60-a1b7-9c0e5d8a3f24","outcome":"denied","severity":"warning","metadata":{"resourceType":"enterprise_audit_events","resourceId":"7d2c9b41-53e8-4f60-a1b7-9c0e5d8a3f24","reason":"audit_export_disabled"},"createdAt":"2026-08-23T16:41:07.402Z"}',
  '{"id":"0b73e5aa-1c94-4d28-8f57-3ae0629b4d11","organizationId":"7d2c9b41-53e8-4f60-a1b7-9c0e5d8a3f24","actorUserId":"user_31Kk8fQpZ2mXvR7d","surface":"web","action":"admin_policy_changed","resourceType":"organization_admin_policy","resourceId":"7d2c9b41-53e8-4f60-a1b7-9c0e5d8a3f24","outcome":"success","severity":"warning","metadata":{"resourceType":"organization_admin_policy","resourceId":"7d2c9b41-53e8-4f60-a1b7-9c0e5d8a3f24","role":"owner","status":"updated","changedKeys":["auditExportEnabled"]},"createdAt":"2026-08-23T09:02:44.517Z"}',
];

const AUDIT_EXPORT_QUERY = "jq -c '{action, outcome}' agi-audit-*.jsonl";

const AUDIT_EXPORT_ANSWER = AUDIT_EXPORT_EVENTS.map((event) => {
  const record = JSON.parse(event) as Record<string, string>;
  return JSON.stringify({ action: record['action'], outcome: record['outcome'] });
});

export default function EnterprisePage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-enterprise-title">
        <h1 className={styles['title']} id="agi-enterprise-title">
          <span>Enterprise AI</span> <span>under your own controls</span>
        </h1>
        <div className={styles['heroWords']}>
          <p className="s-lead">
            {`The ${PRODUCT_NAMES.cli} runs fully local or on your own provider keys, so that work does not reach Cloud while the review runs. ${CLI_AVAILABILITY_NOTE} Identity, policy, audit and retention sit with your own owner in the workspace console.`}
          </p>
          <div className="s-actions">
            <Action href="/contact-sales" arrow>
              Contact sales
            </Action>
            <Action href="/trust" kind="line">
              Read the dated trust ledger
            </Action>
          </div>
        </div>
      </section>

      {/*
        Every control row must match shipped code in both directions. There is no data-region
        pinning. Retention enforcement is opt-in per workspace
        (lib/server/retention/enforcement.ts), so never describe it as unconditional. Response
        and uptime figures belong to /sla.
      */}
      <section id="contract-coverage" aria-labelledby="agi-enterprise-contract-title">
        <div className={`s-wrap ${styles['scope']}`}>
          <h2 className="s-h3" id="agi-enterprise-contract-title">
            Enterprise capabilities and contract scope
          </h2>
          <p className="s-small">
            Reviewed {STATUS_AS_OF}. Every control below except single sign-on is built into the
            product and comes with the Enterprise plan; single sign-on is{' '}
            {ENTERPRISE_SSO_COMING_SOON_LABEL}. We have not yet seen these controls working end to
            end in production. Once the plan is on the account, the workspace owner configures
            directory provisioning directly, an admin can read and filter the audit trail, and the
            owner can set a retention window and decide whether it is enforced.
          </p>
        </div>

        <ControlBand control="Identity" id="agi-enterprise-identity-title" ground="paper">
          <LitConsole
            label="What is decided on this page of the console"
            window={
              <Window shared>
                <ConsoleScenePreview view="members" />
              </Window>
            }
            decisions={[
              {
                id: 'invite',
                title: 'Who joins, and in which role',
                body: 'SCIM 2.0 users and groups, with a provisioning log. Or an invitation that expires after 7 days.',
              },
              {
                id: 'role',
                title: 'What each person may administer',
                body: 'The role is set beside the name. A member who already has a password can still sign in with it.',
              },
              {
                id: 'remove',
                title: 'Who leaves',
                body: 'Deactivating a user in your IdP removes their membership; an owner who wants to keep a seat nominates a successor first.',
              },
            ]}
          >
            <h3 className="s-h2" id="agi-enterprise-identity-title">
              Directory provisioning, configured by your owner.{' '}
              <span className="s-tone">Single sign-on is {ENTERPRISE_SSO_COMING_SOON_LABEL}.</span>
            </h3>
            <p className="s-copy">
              SCIM 2.0 user and group provisioning from your IdP, with token issuance and a
              provisioning event log at /workspace/identity. SAML 2.0 and OIDC single sign-on is{' '}
              {ENTERPRISE_SSO_COMING_SOON_LABEL}; members keep signing in as they do today.
            </p>
          </LitConsole>
        </ControlBand>

        <ControlBand control="Policy and retention" id="agi-enterprise-policy-title" ground="mist">
          <h3 className={`s-h1 ${styles['policyTitle']}`} id="agi-enterprise-policy-title">
            The console enforces the workspace policy as a ceiling.
          </h3>
          <PolicyBench
            window={
              <Window>
                <ConsoleScenePreview view="policy">
                  <PolicyBody />
                </ConsoleScenePreview>
              </Window>
            }
          >
            <p className="s-small">
              Local, Your key and Cloud allowed per workspace, and which client surfaces may sync.
              Public share links and phone sync switch off server side. Change a setting and read
              what it means for a member.
            </p>
          </PolicyBench>
          <div className={styles['retention']}>
            <p className={styles['span']}>
              <strong>1 to 3650 days</strong>
              <span>
                Your workspace owner sets a retention window and decides whether it is enforced;
                until enforcement is on, the window is recorded, nothing is deleted.
              </span>
            </p>
            <Facts
              caption="How retention is enforced"
              dense
              rows={[
                {
                  label: 'Enforcement',
                  value: 'Retention enforced only when the owner turns it on.',
                },
                {
                  label: 'Your contract',
                  value:
                    'On a plan that carries the enterprise controls entitlement that window is a contractual commitment, so the console reports it as required and not yet enforced until an owner turns enforcement on: a window that is not enforced is reported as a gap, not as a control.',
                },
                { label: 'Exemption', value: 'Legal holds exempt any thread.' },
              ]}
            />
          </div>
        </ControlBand>

        <ControlBand control="Audit" id="agi-enterprise-audit-title" ground="coal">
          <div className={styles['auditHead']}>
            <h3 className="s-h1" id="agi-enterprise-audit-title">
              Every administrative and identity event, readable and streamable.
            </h3>
            <p>
              Events are written through a security-definer function into an append-only table the
              application cannot update or delete, read by an admin with filters, exported as JSONL,
              and streamed to your SIEM in batches signed with a per-workspace secret, drained to
              your endpoint every thirty minutes.
            </p>
          </div>
          <Reveal className={console['console']}>
            <Window>
              <ConsoleScenePreview view="audit">
                <AuditBody exportHref="#audit-artifact" />
              </ConsoleScenePreview>
            </Window>
          </Reveal>
        </ControlBand>
      </section>

      <section
        id="audit-artifact"
        className={`s-coal ${styles['export']}`}
        aria-labelledby="agi-enterprise-export-title"
      >
        <div className={`s-wrap ${styles['exportGrid']}`}>
          <div className={styles['exportWords']}>
            <h2 className="s-h2" id="agi-enterprise-export-title">
              Your reviewer can read the export line by line.
            </h2>
            <p>
              An owner switched export off that morning, and the afternoon attempt to download the
              trail was refused. A refusal is recorded in the same trail as the change that caused
              it, newest first, one event per line, streamed as it is read.
            </p>
          </div>
          <ExportReader
            caption="Two rows of an audit export"
            lines={AUDIT_EXPORT_EVENTS}
            filename={AUDIT_EXPORT_FILENAME}
            query={AUDIT_EXPORT_QUERY}
            answer={AUDIT_EXPORT_ANSWER}
          />
        </div>
      </section>

      <section
        id="enterprise-close"
        className="s-mist s-chapter"
        aria-labelledby="agi-enterprise-close-title"
      >
        <div className="s-wrap">
          <h2 className="s-h1" id="agi-enterprise-close-title">
            Two ways to evaluate.
          </h2>
          <div className={styles['ways']}>
            <div>
              <h3 className="s-h3">On your own hardware, in the CLI</h3>
              <p>
                Local models and your own key run in the CLI and need no contract, no trial, and no
                seat. {CLI_AVAILABILITY_NOTE} The download page shows what is published.
              </p>
              <ul>
                <li>In Local mode, conversations stay on your device and are never uploaded</li>
                <li>Traffic on your own key goes straight to your provider contract</li>
                <li>The status bar names the route in use</li>
              </ul>
              <Action href="/download" kind="line">
                See what&rsquo;s live
              </Action>
            </div>
            <div>
              <h3 className="s-h3">Send the questionnaire</h3>
              <p>
                You will get direct answers, including the ones where the answer is &lsquo;not
                yet&rsquo;.
              </p>
              <ul>
                <li>Dated claims on the trust ledger</li>
                <li>A contract negotiated against your procurement</li>
                <li>A named contact with a first-response window</li>
              </ul>
              <Action href="/contact-sales" kind="line">
                Contact sales
              </Action>
            </div>
          </div>
        </div>
      </section>

      {/*
        These rows must agree with /trust, which is the dated ledger and the page a reviewer is
        sent to. SOC 2 language stays as written: no auditor is engaged and no audit is in
        progress, and compliance-claim-honesty.test.ts fails the build if audit-programme language
        returns on any page. GDPR and CCPA are implemented through /api/user/export,
        /api/user/delete-account and the purge cron.
      */}
      <section
        id="compliance-posture"
        className={`s-wrap s-chapter ${styles['posture']}`}
        aria-labelledby="agi-enterprise-compliance-title"
      >
        <div className={styles['postureHead']}>
          <h2 className="s-h1" id="agi-enterprise-compliance-title">
            We claim only what is complete.
          </h2>
          <p className="s-small">{`Compliance posture as of ${STATUS_AS_OF}`}</p>
        </div>
        <ClaimRows
          caption="Compliance posture"
          rows={[
            {
              label: 'SOC 2 Type II',
              value:
                'Not held. No report exists, no auditor is engaged, and no audit is in progress. We are not going to describe internal work as an audit programme.',
            },
            {
              label: 'GDPR: data subject rights',
              value:
                'Implemented. Self-service export returns your account data as a download, and account deletion runs an enumerated erasure on a scheduled job.',
            },
            {
              label: 'CCPA / CPRA',
              value:
                'Implemented, through the same export and erasure paths. We do not sell personal information; the privacy policy carries that disclosure.',
            },
            {
              label: 'HIPAA',
              value: 'Not available. AGI does not offer HIPAA-covered workflows today.',
            },
            {
              label: 'ISO 27001',
              value: 'Not held. No certification body is engaged and no date is claimed.',
            },
            {
              label: 'Everything else',
              value:
                'Not claimed here. The trust ledger carries the remaining rows, each with the artifact that would prove it and the date it was checked.',
            },
          ]}
        />
        <h3 className="s-h2" id="agi-enterprise-terms-title">
          What the contract says
        </h3>
        <Facts
          caption="Contract terms"
          rows={[
            {
              label: 'Your own keys',
              value: `The ${PRODUCT_NAMES.cli} can run fully local or on your own provider keys, so that work does not reach Cloud. ${BYOK_SURFACES.availability} ${PRODUCT_NAMES.desktop} chat is cloud only, its local coding sessions run the ${PRODUCT_NAMES.cli}, and ${PRODUCT_NAMES.desktop} is ${SURFACE_STATUS.desktop.toLowerCase()}. A member who moves a CLI thread to cloud does so through an explicit, reviewed handoff.`,
            },
            {
              label: 'Service levels',
              value:
                'Your named contact gets a first response within 4 business hours (Central Time) for a service-down report, and within 1 business day otherwise, with an escalation path and the status page. Uptime numbers remain planned targets rather than binding commitments; see the SLA page for exactly which is which.',
            },
            {
              label: 'MSA',
              value: 'We negotiate against your procurement, with no forced click-through.',
            },
          ]}
        />
      </section>
    </SitePage>
  );
}
