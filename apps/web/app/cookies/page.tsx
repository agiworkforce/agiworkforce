import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { ACCOUNT_MINIMUM_AGE } from '@agiworkforce/types';
import { CookiePreferencesButton } from './CookiePreferencesButton';
import { LEGAL_ENTITY, POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { MARKETING_EMAIL_CONSENT_PURPOSE } from '@/lib/consent-purposes';
import { GLOBAL_PRIVACY_CONTROL_BLOCKS_GRANT_NOTICE } from '@/lib/consent-signals';
import { TERMS_GATE_STORAGE_KEY } from '@/app/signup/signupAttemptMarkers';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import { REFERRAL_ATTRIBUTION_COOKIE, REFERRAL_PROGRAM } from '@/lib/services/referral-program';
import {
  Clause,
  ClauseTitle,
  DocAction,
  DocActions,
  Notes,
  Paper,
  PaperBody,
  PaperHead,
  type LedgerRow,
  Terms,
} from '@/features/site/reading/Paper';
import { RelativeDate } from '@shared/components/RelativeDate';

export const metadata = buildMetadata({
  title: 'Cookie policy',
  description:
    'The cookies AGI actually sets, who controls each one, how long it lasts, and where the consent decision is stored. Analytics is opt-in and fails closed.',
  path: '/cookies',
});

const SECTIONS = [
  '01 · Cookies we set',
  '02 · What else we put on your device',
  '03 · Two common misconceptions',
  '04 · Do Not Track and Global Privacy Control',
  '05 · Your choices',
] as const;

interface CookieRow {
  name: string;
  category: 'Strictly necessary' | 'Functional' | 'Analytics' | 'Payment';
  controller: string;
  purpose: string;
  duration: string;
  source: string;
}

const COOKIES: CookieRow[] = [
  {
    name: 'Session cookies set by our authentication provider',
    category: 'Strictly necessary',
    controller: 'Clerk, on our behalf',
    purpose:
      'Keeps you signed in and lets server routes identify you. Without these you cannot use an account.',
    duration: 'Session and short-lived refresh cookies, managed by the provider.',
    source: 'lib/identity/Provider.tsx (ClerkProvider)',
  },
  {
    name: '__Host-anon-session-id',
    category: 'Strictly necessary',
    controller: LEGAL_ENTITY,
    purpose:
      'Identifies a signed-out browser so rate limits and request-integrity checks can be applied without an account. HttpOnly, Secure and SameSite=Strict, and the __Host- prefix means the browser refuses to set it from JavaScript or from another subdomain.',
    duration: '24 hours.',
    source: 'lib/anonymous-session.ts',
  },
  {
    name: REFERRAL_ATTRIBUTION_COOKIE,
    category: 'Functional',
    controller: LEGAL_ENTITY,
    purpose:
      'Set only when you open a referral link. Remembers the referral code so that, if you then create an account, the referral can be applied to it. HttpOnly and SameSite=Lax, and cleared once the referral has been evaluated for your new account.',
    duration: `${REFERRAL_PROGRAM.attributionDays} days, or until it has been applied.`,
    source: 'app/r/[code]/route.ts',
  },
  {
    name: 'agiworkforce-language',
    category: 'Strictly necessary',
    controller: LEGAL_ENTITY,
    purpose:
      'Remembers your chosen interface language so the server renders the same locale you saw last time.',
    duration: '1 year.',
    source: 'app/i18n/index.ts',
  },
  {
    name: '_ga and _ga_*',
    category: 'Analytics',
    controller: 'Google',
    purpose:
      'Google Analytics page-view and session measurement. These are set only after you opt in, and are not set at all until then.',
    duration: 'Up to 2 years, set by Google.',
    source: 'shared/components/AnalyticsConsentGate.tsx',
  },
  {
    name: '__stripe_mid, __stripe_sid',
    category: 'Payment',
    controller: 'Stripe',
    purpose:
      'Fraud prevention on card payments. Set by Stripe when their payment script loads, which happens only at the moment you confirm a payment, not while you browse, and not on the pricing page. If you never pay, they are never set.',
    duration: 'Up to 1 year (mid) and 30 minutes (sid), set by Stripe.',
    source: 'features/billing/services/stripe-payments.ts',
  },
];

interface StorageRow {
  key: string;
  store: 'Local storage' | 'Session storage';
  holds: string;
  clearedBy: string;
  source: string;
}

const STORAGE: StorageRow[] = [
  {
    key: 'cookie-consent',
    store: 'Local storage',
    holds:
      'Your analytics choice. Never sent to us. Anything unreadable counts as no decision, which means analytics stays off. A browser sending Global Privacy Control overrides whatever is stored here.',
    clearedBy: 'Clearing site data, which resets you to analytics off.',
    source: 'shared/lib/cookie-consent.ts',
  },
  {
    key: 'agi.privacy.shareTelemetry',
    store: 'Local storage',
    holds:
      'A device-local mirror of your error-reporting preference, so the choice applies before the server answers. Off unless you turn it on.',
    clearedBy: 'Clearing site data.',
    source: 'lib/sentry-shared.ts',
  },
  {
    key: 'agi-artifacts-store, agi-artifacts-store.v4',
    store: 'Local storage',
    holds:
      'Your artifacts, the changes to them that are still on their way to your account, and any question about such a change you have not answered, kept so they survive a reload. This can contain content you generated.',
    clearedBy:
      'Signing out, or clearing site data. When your session comes to its own end, only what you had not sent is kept, as described below.',
    source: 'features/chat/lib/unsent-artifact-record.ts',
  },
  {
    key: 'agi.artifact-draft:<artifact>',
    store: 'Local storage',
    holds:
      'The text you are changing in an artifact and have not saved yet, the id of your account, and a fingerprint of the saved text you started from.',
    clearedBy:
      'Saving or discarding the change, signing out, or clearing site data. When your session comes to its own end, it is kept as described below.',
    source: 'features/chat/lib/artifact-drafts.ts',
  },
  {
    key: 'agi-composer-draft',
    store: 'Local storage',
    holds:
      'Messages you typed and have not sent, and messages waiting for their turn in a chat, so a reload does not lose them. It holds your text and the names of the files you attached, not the files. The key ends with the chat it belongs to. It also holds the id of your account, so that nobody else is shown your words.',
    clearedBy:
      'Sending or deleting the text, signing out, or clearing site data. What a closed tab left behind is removed after seven days. When your session comes to its own end, it is kept as described below.',
    source: 'features/chat/components/Composer/composer-draft-storage.ts',
  },
  {
    key: 'agi.support.draft, agi.support-desk.draft, agi:schedule-draft, agi.project.pendingHandoff.v1, agi:mcp-context-pending',
    store: 'Session storage',
    holds:
      'Text on its way from one screen to the next: what you typed to support and have not sent, a message you turned into a schedule, the first message of a chat you started from a project, and the prompt or files you picked from a connector. With what you typed to support it also holds the id of your account, if you are signed in, and when you signed in, so that nobody else is shown your words.',
    clearedBy:
      'Arriving at the next screen, closing the tab, signing out or clearing site data. What you typed to support also goes when your session ends or another account signs in.',
    source:
      'features/support/lib/written-here.ts, features/schedules/components/schedule-from-turn.ts, features/projects/lib/project-chat-handoff.ts, features/connectors/lib/mcp-context-selection.ts',
  },
  {
    key: 'agi.unsent-work-kept:v1',
    store: 'Local storage',
    holds:
      'Only when your session came to its own end, by your inactivity limit or because its time was up: the messages, drafts, artifact changes and feedback you had not sent, with any screenshot and diagnostics of that feedback, the id of your account, when the session ended and the latest time seen since. It is not shown to anyone else who uses this browser, and comes back when you sign in again.',
    clearedBy:
      'Signing in again, another account signing in, logging out, or clearing site data. After seven days it is removed the next time the app is opened here.',
    source: 'shared/stores/kept-unsent-work.ts',
  },
  {
    key: 'agi.session-note',
    store: 'Local storage',
    holds:
      'The ids of your account and of your session, when that session is due to end, your inactivity limit and whether it has been reached, to tell a session that ran out from one that was ended and to keep your account hidden once your limit is up.',
    clearedBy: 'Signing out, another account signing in, or clearing site data.',
    source: 'shared/stores/session-note.ts',
  },
  {
    key: 'agi.notice.ended-session',
    store: 'Local storage',
    holds:
      'Only when your session ended here and there was something to tell you about it, such as that you were signed out for inactivity: a short code worked out from that session, so that your open tabs stop showing the notice together. It contains neither the id of the session nor anything about your account. What the notice says is kept only in the tab that shows it.',
    clearedBy:
      'Closing the notice, the next sign-in in this browser, or clearing site data. Signing out does not remove it.',
    source: 'shared/lib/ended-session-notice.ts',
  },
  {
    key: 'agi.notice.session-over',
    store: 'Local storage',
    holds:
      'From the moment your session ends here, or you ask to log out: whether you did it yourself, when, and a short code worked out from that session, so that your other open tabs hide your account at once and say the right thing. It contains neither the id of the session nor anything about your account.',
    clearedBy:
      'By itself after two minutes, or the next time a page of ours that uses it opens. Also a log-out that fails, the next sign-in in this browser, or clearing site data. Signing out does not remove it.',
    source: 'shared/stores/session-over.ts',
  },
  {
    key: 'agi.logging-out',
    store: 'Local storage',
    holds:
      'The id of your account and the time you logged out, so your other tabs do not keep unsent work. It counts for one minute.',
    clearedBy: 'The end of the log-out.',
    source: 'shared/stores/kept-unsent-work.ts',
  },
  {
    key: 'agiworkforce-web-settings, agiworkforce-web-settings:unsent',
    store: 'Local storage',
    holds:
      'Your app settings, including any custom commands you wrote. Those are your own text, held on your device. It also notes any setting or command you changed that has not reached your account yet, with what it was before, so the change can be sent later.',
    clearedBy: 'Signing out, or clearing site data.',
    source: 'shared/stores/web-settings-store.ts',
  },
  {
    key: 'agi-tool-permissions',
    store: 'Local storage',
    holds: 'The allow, ask and block verdicts you saved for individual tools.',
    clearedBy: 'Signing out, or clearing site data.',
    source: 'features/connectors/stores/tool-permissions-store.ts',
  },
  {
    key: 'agiworkforce-web-chat',
    store: 'Local storage',
    holds:
      'Your model choice, the sidebar state, and the standing per-conversation decisions you made: which connectors a chat may not reach, whether Memory is off for it, and whether it ran a multi-step task. No message text.',
    clearedBy: 'Signing out, or clearing site data.',
    source: 'shared/stores/web-chat-store.ts',
  },
  {
    key: 'agi-model-store, agi-response-style, agi-thinking-store, agi-ui-store',
    store: 'Local storage',
    holds:
      'Interface preferences with no personal data in them: the model and provider you last picked, your response style, your thinking-effort setting, and panel and layout state.',
    clearedBy: 'Signing out, or clearing site data.',
    source:
      'shared/stores/model-store.ts, features/chat/stores/style-store.ts, shared/stores/thinking-store.ts, shared/stores/layout-store.ts',
  },
  {
    key: 'agi-side-panel',
    store: 'Local storage',
    holds:
      'How you arranged the right side of a chat: the width of the side panel, whether Overview is open, and which of its sections come first or are folded. No file names and no text.',
    clearedBy: 'Signing out, or clearing site data.',
    source: 'features/chat/components/side-panel/side-panel-store.ts',
  },
  {
    key: 'agi-reported-responses',
    store: 'Local storage',
    holds:
      'The ids of the answers you reported in this browser, so that they stay marked as reported. None of their text.',
    clearedBy: 'Signing out, or clearing site data.',
    source: 'features/chat/stores/reported-responses-store.ts',
  },
  {
    key: 'agi_last_activity',
    store: 'Local storage',
    holds: 'A timestamp of your last interaction, used to time out an idle session.',
    clearedBy: 'Signing out, or clearing site data.',
    source: 'shared/hooks/useSessionTimeout.ts',
  },
  {
    key: 'theme, theme-preference',
    store: 'Local storage',
    holds:
      'Light, dark or system. Read before first paint so the page does not flash the wrong theme.',
    clearedBy: 'Clearing site data.',
    source: 'public/theme-init.js',
  },
  {
    key: 'agiworkforce-language',
    store: 'Local storage',
    holds: 'The same locale choice as the cookie above, cached for the client.',
    clearedBy: 'Clearing site data.',
    source: 'app/i18n/index.ts',
  },
  {
    key: 'agi:tts-voice-uri',
    store: 'Local storage',
    holds: 'Which system voice you picked for read-aloud.',
    clearedBy: 'Clearing site data.',
    source: 'lib/hooks/useTTS.ts',
  },
  {
    key: TERMS_GATE_STORAGE_KEY,
    store: 'Local storage',
    holds:
      'The revision of the terms named under the log-in or sign-up screen, written when an email address you enter starts a new account or when you choose a provider such as Google. It carries your agreement to the screen that finishes sign-up, including across a provider redirect, so a new account records it.',
    clearedBy:
      'Completing sign-up, entering the address of an existing account, pressing Edit beside your address, starting a passkey sign-in, signing out or clearing site data.',
    source: 'app/signup/signupAttemptMarkers.ts',
  },
  {
    key: 'agi.guest-age-checked-minimum',
    store: 'Local storage',
    holds: `Where chat without an account is offered: the minimum age the chat screen checked your typed age against, which is ${ACCOUNT_MINIMUM_AGE}, never the age itself. It is kept so you are not asked on every visit, and sent with each message you send without an account. No record of it is kept on our side.`,
    clearedBy: 'Clearing site data, which asks your age again before the next message.',
    source: 'features/chat/guest',
  },
  {
    key: 'agi.session-recovery-attempt',
    store: 'Session storage',
    holds:
      'When a page sends you to the session-expired screen: the address within this site of each page it recently tried to restore, and when. The screen reloads the page you were on to restore your session, and this entry limits how often it tries, so a session that cannot be restored is told it expired. It is not sent to us.',
    clearedBy: 'Closing the tab, signing out or clearing site data.',
    source: 'app/session-expired/SessionRecovery.tsx',
  },
  {
    key: 'agi.team.invitation-token',
    store: 'Session storage',
    holds:
      'An invitation token carried across the sign-in redirect so the invite still applies when you land back.',
    clearedBy: 'Closing the tab, or accepting the invitation.',
    source: 'features/teams/components/TeamInvitationAcceptance.tsx',
  },
  {
    key: '__storage_test__',
    store: 'Local storage',
    holds:
      'Nothing readable. It is written and removed again in the same breath, to find out whether this browser allows local storage at all before anything tries to use it.',
    clearedBy: 'Removed immediately by the check that wrote it.',
    source: 'shared/utils/browser-utils.ts',
  },
  {
    key: 'agi.feedback-report',
    store: 'Local storage',
    holds:
      'Feedback you sent that has not reached us yet: your text, a screenshot if it was small enough, the diagnostics you attached, what your report says about your app and device, and the id of your account, so that it is sent and shown for nobody else. The key ends with the id of the report.',
    clearedBy:
      'Reaching us, deleting it in the feedback form, signing out, or clearing site data. Fourteen days after you wrote it, or after we refused it, your text is removed the next time the app is opened here. A note with the date, the id of the report and the id of your account then stays until you have read it.',
    source: 'lib/feedback/unsent-reports.ts',
  },
  {
    key: 'Everything else, under an agi or agiworkforce prefix',
    store: 'Local storage',
    holds:
      'Interface state, with nothing you wrote in it: which model favourites you starred, which notices you dismissed, which conversations are unread, which interface variants you are on, how you last signed in, a checkout or a large upload you have begun, and, with break reminders on, how long you used the app that day. Some of it is kept under the number of your account or of a chat. Every remaining key the app writes carries one of those two prefixes, which is how the sign-out sweep finds them all. Nothing outside that prefix and outside this table is written by us.',
    clearedBy: 'Signing out, or clearing site data.',
    source: 'shared/stores/authentication-store.ts (APP_STORAGE_KEY_PATTERNS)',
  },
];

function cookieRows(rows: CookieRow[]): LedgerRow[] {
  return rows.map((row) => ({
    label: row.name,
    value: (
      <>
        <strong>{row.category}.</strong> {row.purpose}
        <br />
        <span className="s-soft">
          {row.controller} &middot; {row.duration} &middot; <code>{row.source}</code>
        </span>
      </>
    ),
  }));
}

function storageRows(rows: StorageRow[]): LedgerRow[] {
  return rows.map((row) => ({
    label: row.key,
    value: (
      <>
        <strong>{row.store}.</strong> {row.holds}
        <br />
        <span className="s-soft">
          Cleared by: {row.clearedBy} &middot; <code>{row.source}</code>
        </span>
      </>
    ),
  }));
}

const MISCONCEPTIONS = [
  {
    title: 'There is no CSRF cookie',
    body: 'Our cross-site request protection is a token carried in a request header and bound to your session, not a cookie. Earlier versions of this page listed a "CSRF token" cookie. Nothing set one, so it is gone.',
  },
  {
    title: 'Your consent choice is not stored in a cookie',
    body: (
      <>
        It is stored in your browser&rsquo;s local storage under the key <code>cookie-consent</code>
        , on your device only. It is never sent to us. Clearing site data resets it to the default,
        which is analytics off.
      </>
    ),
  },
];

export default function CookiesPage() {
  return (
    <Paper>
      <PaperHead
        id="agi-cookies-title"
        eyebrow="Legal"
        title="Cookies."
        lede={
          <>
            We use the minimum needed to keep you signed in and the site functional. No advertising
            cookies, ever. Analytics is opt-in and the consent check fails closed: if we cannot read
            your choice, analytics stays off. Last updated:{' '}
            <RelativeDate date={POLICY_LAST_UPDATED.cookies} />.{' '}
            <PolicyVersionsLink policy="cookies" />
          </>
        }
      />

      <PaperBody sections={SECTIONS}>
        <Clause id="s-01" labelledBy="agi-cookies-set-title">
          <ClauseTitle id="agi-cookies-set-title">01 &middot; Cookies we set.</ClauseTitle>
          <p>
            Every cookie this site sets, including the two third parties that set their own. Each
            row names the file that sets it, so you can check this table against the code rather
            than take our word for it.
          </p>

          <Terms caption="Cookies we set" rows={cookieRows(COOKIES)} />
          <p className="s-small">
            We set no advertising or cross-site tracking cookies, and we do not sell or share
            personal information for cross-context behavioural advertising. Only the analytics row
            needs your consent; the rest are necessary to keep you signed in, keep the site
            functional, apply a referral link you opened, or complete a payment you asked for.
          </p>
        </Clause>

        <Clause id="s-02" labelledBy="agi-cookies-storage-title">
          <ClauseTitle id="agi-cookies-storage-title">
            02 &middot; What else we put on your device.
          </ClauseTitle>
          <p>
            <strong>
              A cookie policy that only lists cookies is answering a narrower question than the one
              you asked.
            </strong>{' '}
            Most of what this product stores on your device is in local or session storage, not
            cookies, including your session credentials. None of it is a tracking technology and
            none of it is shared, but you should be able to see it, so here is the whole of it:
            every key that carries an identifier, a credential, or something you wrote is named
            below with the file that writes it, and the last row accounts for the remainder by the
            prefix they all share. Fourteen of the named keys were missing from this table until 12
            September 2026, including a cached copy of your profile and plan, the custom commands
            you wrote, and an unsent message you typed. A test now derives the list from the code,
            so the table cannot fall behind it again.
          </p>

          <Terms caption="Device storage" rows={storageRows(STORAGE)} />
          <p className="s-small">
            Local storage survives closing the browser; session storage does not. Clearing site data
            in your browser removes both, and will sign you out.
          </p>
        </Clause>

        <Clause id="s-03" labelledBy="agi-cookies-myths-title">
          <ClauseTitle id="agi-cookies-myths-title">
            03 &middot; Two common misconceptions.
          </ClauseTitle>
          <Notes items={MISCONCEPTIONS} />
        </Clause>

        <Clause id="s-04" labelledBy="agi-cookies-dnt-title">
          <ClauseTitle id="agi-cookies-dnt-title">
            04 &middot; Do Not Track and Global Privacy Control.
          </ClauseTitle>
          <p>
            <strong>We honour Global Privacy Control.</strong> When a consent request sends the
            Sec-GPC header, new optional-purpose grants are recorded as refusals. These include the
            account choice &ldquo;{MARKETING_EMAIL_CONSENT_PURPOSE.label}&rdquo; and waitlist
            product updates. The box for it, shown when you first accept the terms after signing in,
            is also held off when navigator.globalPrivacyControl is true, with &ldquo;
            {GLOBAL_PRIVACY_CONTROL_BLOCKS_GRANT_NOTICE}&rdquo; beside it. An existing account grant
            shown in Settings is not automatically erased by this browser signal; you can withdraw
            it there or in the consent centre. The browser signal also refuses the product-update
            list in the consent centre.
          </p>
          <p>
            For analytics, the signal is a refusal. That refusal wins over an acceptance stored in
            this browser, so an earlier &ldquo;allow analytics&rdquo; choice stops applying for as
            long as the signal is on, and the analytics switch in cookie preferences is shown off
            and locked with the reason beside it.
          </p>
          <p className="s-small">
            What it does not do: it never touches the strictly necessary cookies in the table above,
            so it cannot sign you out or keep you from signing in. Do Not Track is a separate, older
            header with no agreed meaning and we still do not read it; the outcome it asks for is
            the one Global Privacy Control now gets. We do not sell or share personal data for
            advertising, and honouring the signal does not depend on that.
          </p>
        </Clause>

        <Clause id="s-05" labelledBy="agi-cookies-choices-title">
          <ClauseTitle id="agi-cookies-choices-title">05 &middot; Your choices.</ClauseTitle>
          <p>
            <CookiePreferencesButton /> at any time: analytics stays off until you turn it on, and
            switching it back off stops it loading on your next page view. You can also manage
            cookies through your browser; clearing them will sign you out of any active session. For
            data export or deletion, see the <PageLink href="/privacy">privacy policy</PageLink>.
          </p>
          <DocActions>
            <DocAction href="/privacy">Privacy</DocAction>
            <DocAction href="/subprocessors">Subprocessors</DocAction>
          </DocActions>
        </Clause>
      </PaperBody>
    </Paper>
  );
}
