import { buildMetadata } from '@/lib/seo/metadata';
import {
  BROWSER_BRIDGE_DEFAULT_PORT,
  PRODUCT_COPYRIGHT_NAME,
  PRODUCT_NAMES,
} from '@agiworkforce/types';
import Link from 'next/link';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { Reveal } from '@/features/marketing/components/Reveal';
import { isReleased, surfaceCta } from '@/lib/surface-status';
import { ChromeSidePanelPreview } from './ChromeSidePanelPreview';
import styles from './chrome-extension.module.css';

const chromeCta = surfaceCta('chrome');
const extensionName = `${PRODUCT_COPYRIGHT_NAME} ${PRODUCT_NAMES.extension}`;

export const metadata = buildMetadata({
  title: `${extensionName} for Chrome`,
  description: `Ask about the page you’re reading from the ${PRODUCT_COPYRIGHT_NAME} side panel in Chrome. Choose what to share and approve sites before the extension acts.`,
  path: '/chrome-extension',
});

const INSTALL_STEPS = [
  {
    title: 'Install the extension',
    body: `Choose ${chromeCta.label} in the Chrome Web Store and follow Chrome’s prompts.`,
  },
  {
    title: 'Open the side panel',
    body: `Go to a page you want help with. Select ${extensionName} from Chrome’s Extensions menu and sign in.`,
  },
  {
    title: 'Pin it for later',
    body: `Select the pin next to ${extensionName} in the Extensions menu to keep it in your toolbar.`,
  },
];

const ARCHITECTURE_STEPS = [
  {
    n: '01',
    title: 'Browser captures intent',
    body: 'The side panel and content scripts read the active tab and your prompt only when you ask. No model runs in the browser process and no provider key is ever stored there.',
  },
  {
    n: '02',
    title: 'Cloud answers',
    body: 'Your message, the conversation so far, and any page text you attached go to Cloud under your signed-in account. The extension ships no local chat runtime, so this is the only road an answer can take.',
  },
  {
    n: '03',
    title: 'Computer use sends the pictures too',
    body: 'Driving a tab keeps the same gateway and changes the payload: every step posts the whole conversation, including every screenshot the run has taken of your tab, to the Cloud gateway under your account token.',
  },
];

const CAPABILITIES = [
  {
    meta: 'Panel',
    title: 'Side panel on any page',
    body: 'A persistent Manifest V3 side panel opens beside the tab you are reading. No window juggling, no copy-paste.',
  },
  {
    meta: 'Context',
    title: 'Page context on request',
    body: 'Content scripts capture page content when you ask. Capture is an explicit action you take, never something running in the background.',
  },
  {
    meta: 'Chat',
    title: 'Answers from Cloud',
    body: 'Press send and the conversation goes to Cloud under your account. The panel holds no provider key and offers no second chat route.',
  },
  {
    meta: 'Bridge',
    title: 'Paired Desktop handoff',
    body: `Native messaging, Chrome's direct channel to an app installed on your computer, carries a selection, a page capture or a queued message to Desktop in HMAC-signed messages. Pairing runs over loopback on your own machine, at localhost port ${BROWSER_BRIDGE_DEFAULT_PORT}, with a code or token from Desktop. It moves context into Desktop rather than answering in the panel.`,
  },
  {
    meta: 'Computer use',
    title: 'Cloud-executed browser control',
    body: 'Driving a tab requires Cloud sign-in. Each step sends the conversation and the screenshots taken of your tab to the Cloud gateway, so a secret rendered on the page travels with the picture of it.',
  },
  {
    meta: 'Permissions',
    title: 'Approved-site permissions',
    body: "You keep the list of approved sites in the extension's settings, and the assistant controls a tab only on a site you approved and confirmed browser control for, or on one you allowed for a single task. Removing a site ends its access and stops a task running on it.",
  },
  {
    meta: 'Automation',
    title: 'Workflow recording',
    body: 'Record a browser flow as element selectors. Field values stay out of the recording by default. Replay it when the task comes back.',
  },
  {
    meta: 'Automation',
    title: 'Scheduled tasks',
    body: "Put recurring browser work on a schedule. Tasks persist in the extension and fire through Chrome's built-in alarms.",
  },
];

const BOUNDARY_LEDGER = [
  { k: 'Manifest', v: 'Chrome MV3 with side panel' },
  {
    k: 'Bridge',
    v: 'Optional native messaging to Desktop · selections, captures and queued messages · HMAC-signed messages',
  },
  {
    k: 'Pairing',
    v: `Explicit pairing over loopback at localhost port ${BROWSER_BRIDGE_DEFAULT_PORT} · a code or token from Desktop`,
  },
  {
    k: 'Inference in Chrome',
    v: 'None. Chat answers come from Cloud, and computer use calls the Cloud gateway directly from the extension with the screenshots it takes.',
  },
  {
    k: 'Keys in Chrome',
    v: 'None. Chat and computer use run on AGI’s server-side provider keys, not on yours. The current Desktop app also accepts no provider keys.',
  },
  {
    k: 'Computer-use egress',
    v: 'The whole conversation and every screenshot POST to the Cloud gateway under your account token. Screenshots are not redacted and cannot be.',
  },
  {
    k: 'Chat-memory sync',
    v: 'Cloud chats mirror to your account by default. Turn mirroring off under Data handling in the extension options and they stay in local extension storage.',
  },
  {
    k: 'Security story',
    v: 'Threat model maintained in the repo (apps/extension/docs/threat-model.md)',
  },
  {
    k: 'Status',
    v: 'Chat and computer use scoped to Cloud · the Desktop bridge is an optional local handoff',
  },
];

export default function ChromeExtensionPage() {
  return (
    <div data-design="agi">
      <Header />
      <main id="main-content" tabIndex={-1} className="agi-shell agi-surface">
        <section className="agi-fl-hero" aria-labelledby="agi-fl-chrome-hero-title">
          <div className={styles['heroLayout']}>
            <div className="agi-fl-hero-copy">
              <div>
                <h1 id="agi-fl-chrome-hero-title" className="agi-fl-h1">
                  {PRODUCT_COPYRIGHT_NAME} for Chrome
                </h1>
                <p className="agi-fl-lede">
                  Ask about the tab you’re on from Chrome’s side panel. You choose what to share and
                  which sites the extension can act on.
                </p>
              </div>
              <div className="agi-fl-cta-row">
                <Link href={chromeCta.href} className="agi-fl-cta agi-fl-cta--primary">
                  {chromeCta.label}
                </Link>
              </div>
            </div>
            <ChromeSidePanelPreview />
          </div>
        </section>

        {isReleased('chrome') && (
          <section
            className="agi-fl-section grid gap-6"
            aria-labelledby="agi-fl-chrome-install-title"
          >
            <h2 id="agi-fl-chrome-install-title" className="agi-fl-h2">
              Get started in Chrome
            </h2>
            <ol className="agi-steps">
              {INSTALL_STEPS.map((step, index) => (
                <li key={step.title} className="agi-step">
                  <span className="agi-step-n" aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3 className="agi-step-h">{step.title}</h3>
                  <p className="agi-step-body">{step.body}</p>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="agi-fl-section" aria-labelledby="agi-fl-chrome-arch-title">
          <h2 id="agi-fl-chrome-arch-title" className="agi-fl-h2">
            The browser asks. Cloud answers.
          </h2>
          <p className="agi-fl-section-lede">
            Extension never runs a model locally and never stores provider keys. It captures what
            you point at, sends it to Cloud under your account, and brings the answer back into the
            panel. Pairing Desktop adds a local road for selections and captures, not a second place
            an answer can come from. Computer use keeps the same gateway and adds the screenshots it
            takes of your tab.
          </p>
          <ol className="agi-steps">
            {ARCHITECTURE_STEPS.map((step, i) => (
              <Reveal as="li" key={step.n} delay={i * 80} className="agi-step">
                <span className="agi-step-n" aria-hidden="true">
                  {step.n}
                </span>
                <h3 className="agi-step-h">{step.title}</h3>
                <p className="agi-step-body">{step.body}</p>
              </Reveal>
            ))}
          </ol>
        </section>

        <section className="agi-fl-section" aria-labelledby="agi-fl-chrome-caps-title">
          <h2 id="agi-fl-chrome-caps-title" className="agi-fl-h2">
            What you can do in Chrome
          </h2>
          <p className="agi-fl-section-lede">
            Everything below is built into the extension, scoped to the pages and tasks you approve.
          </p>
          <div className="agi-signal-grid">
            {CAPABILITIES.map((item, i) => (
              <Reveal
                as="article"
                key={item.title}
                delay={(i % 3) * 60}
                className="agi-signal-card"
              >
                <p className="agi-signal-meta">{item.meta}</p>
                <h3 className="agi-signal-title">{item.title}</h3>
                <p className="agi-signal-body">{item.body}</p>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="agi-fl-section" aria-labelledby="agi-fl-chrome-boundary-title">
          <h2 id="agi-fl-chrome-boundary-title" className="agi-fl-h2">
            Where your data goes
          </h2>
          <p className="agi-fl-section-lede">
            Local, BYOK, and Cloud are separate trust boundaries, and the panel sits in the cloud
            one. Chat answers come back from Cloud under your account whatever route you run on
            Desktop. Each computer-use step sends the conversation and its screenshots directly from
            the extension to the Cloud gateway, along with any console messages and request records
            it reads. You explicitly start each session. The session gates, the site allowlist, and
            the residual screenshot risk are written out at{' '}
            <Link href="/agent-permissions">/agent-permissions</Link>. Those chats mirror to your
            account until you turn mirroring off in the extension options.
          </p>
          <table className="agi-ledger">
            <tbody>
              {BOUNDARY_LEDGER.map((row) => (
                <tr key={row.k}>
                  <td>{row.k}</td>
                  <td>{row.v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
