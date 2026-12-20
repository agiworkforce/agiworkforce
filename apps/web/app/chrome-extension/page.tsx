import { buildMetadata } from '@/lib/seo/metadata';
import { PRODUCT_COPYRIGHT_NAME, PRODUCT_NAMES } from '@agiworkforce/types';
import Link from 'next/link';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { Reveal } from '@/features/marketing/components/Reveal';
import { isReleased, surfaceCta } from '@/lib/surface-status';
import { ChromeSidePanelPreview } from './ChromeSidePanelPreview';
import { FeatureRow } from './FeatureRow';
import styles from './chrome-extension.module.css';
import approvalShot from './assets/approval.png';
import chatAnswerShot from './assets/chat-answer.png';
import pageSummaryShot from './assets/page-summary.png';
import sitePermissionsShot from './assets/site-permissions.png';
import tasksShot from './assets/tasks.png';

const chromeCta = surfaceCta('chrome');
const extensionName = PRODUCT_NAMES.extension;

export const metadata = buildMetadata({
  title: `${extensionName} for Chrome`,
  description: `Ask about the page you’re reading from the ${PRODUCT_COPYRIGHT_NAME} side panel in Chrome. It asks Chrome for access to every site when you add it, and reads a page only when you ask.`,
  path: '/chrome-extension',
});

const INSTALL_STEPS = [
  {
    title: 'Install the extension',
    body: `Choose ${chromeCta.label} in the Chrome Web Store. Chrome will say it can read and change your data on all websites, which is explained below.`,
  },
  {
    title: 'Open the side panel',
    body: `Go to a page you want help with, open Chrome’s Extensions menu, choose ${extensionName}, and sign in with your AGI account.`,
  },
  {
    title: 'Pin it for later',
    body: `Select the pin next to ${extensionName} in the Extensions menu to keep it in your toolbar.`,
  },
];

const ACCESS_NOTES = [
  {
    meta: 'Why',
    title: 'It asks Chrome for every site, once',
    body: 'The side panel has to work on whichever page you open, so Chrome is asked for access to every site when you add it instead of on each new site.',
  },
  {
    meta: 'Reading',
    title: 'Access is not reading',
    body: 'AGI reads a page only when you ask about it, and nothing is sent until you sign in and press Continue.',
  },
  {
    meta: 'Asks first',
    title: 'Some sites always ask',
    body: 'Banks, health sites, identity and password sites and local addresses ask before AGI works on them, and you can block any site.',
  },
  {
    meta: 'Never',
    title: 'What it will not do',
    body: 'It never types a password or a card number, and it never completes a purchase for you.',
  },
  {
    meta: 'Your call',
    title: 'You can take it back',
    body: 'Turn site access off or limit it in Chrome’s extension settings. The panel says so and offers one button to allow all websites again.',
  },
];

const ARCHITECTURE_STEPS = [
  {
    n: '01',
    title: 'You ask in the panel',
    body: 'The side panel reads the tab you are on only when you ask. No model runs in the browser and no provider key is stored there.',
  },
  {
    n: '02',
    title: 'Cloud answers',
    body: 'Your message, the conversation so far and any page text you attached go to Cloud under your signed-in account. This is the only road an answer can take.',
  },
  {
    n: '03',
    title: 'Browser control sends pictures too',
    body: 'When AGI drives a tab, every step sends the whole conversation, including each screenshot taken of your tab, to Cloud under your account token.',
  },
];

const CAPABILITIES = [
  {
    meta: 'Summaries',
    title: 'Get the gist of any page',
    body: 'AGI opens beside the tab you are reading and summarizes it when you ask, so you do not have to copy and paste. It reads a page when you ask about it or attach it, not in the background.',
    image: {
      src: pageSummaryShot,
      alt: 'A travel and expense policy page on the left, and the AGI side panel on the right summarizing its booking, hotel, meal and claim rules.',
    },
  },
  {
    meta: 'Questions',
    title: 'Ask about what you are reading',
    body: 'Ask a follow-up or check a detail with the model you choose, or leave it on Auto. Press send and the conversation goes to Cloud under your account. The panel holds no provider key and offers no second chat route.',
    image: {
      src: chatAnswerShot,
      alt: 'The AGI side panel answering a question about the page open beside it.',
    },
  },
  {
    meta: 'Computer use',
    title: 'Hand it a task, and approve it first',
    body: 'Ask AGI to fill in a form or work through a page. It names the task in plain words and waits for Start task. Driving a tab needs Cloud sign-in. Each step sends the conversation and the screenshots of your tab to the Cloud gateway, so a secret shown on the page travels with its picture.',
    image: {
      src: approvalShot,
      alt: 'An expense claim form on the left. In the side panel, AGI names the task, fill in the expense claim for the March customer visit, with Start task and Decline buttons.',
    },
  },
  {
    meta: 'Tasks',
    title: 'Check on work from every device',
    body: 'The Tasks sheet lists work you started on the web, desktop and mobile apps, so you can follow it from the tab you are in.',
    image: {
      src: tasksShot,
      alt: 'The Tasks sheet in the AGI side panel listing work started on the web, desktop and mobile apps.',
    },
  },
  {
    meta: 'Site controls',
    title: 'Block any site',
    body: 'Banks, health sites, identity and password sites and local addresses ask first. A site you block stops a task and says why, and settings list the sites you approved and what you allowed.',
    image: {
      src: sitePermissionsShot,
      alt: 'The extension settings listing approved sites you can remove, and the approval history.',
    },
  },
  {
    meta: 'Desktop',
    title: 'Optional handoff to Desktop',
    body: 'If you pair the AGI Desktop app, the extension can pass it a selection, a page or a message. Answers in the panel still come from Cloud.',
  },
  {
    meta: 'Automation',
    title: 'Workflow recording',
    body: 'Record a browser flow as steps you can replay. Field values stay out of the recording by default.',
  },
  {
    meta: 'Automation',
    title: 'Scheduled tasks',
    body: 'Put recurring browser work on a schedule. Tasks are kept in the extension and start from Chrome’s own timer.',
  },
];

const SHOWN = CAPABILITIES.flatMap((item) => (item.image ? [{ ...item, image: item.image }] : []));
const ALSO = CAPABILITIES.filter((item) => !item.image);

const BOUNDARY_LEDGER = [
  {
    k: 'Site access',
    v: 'Every website, granted when you add it · AGI reads a page only when you ask',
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
    k: 'Desktop',
    v: 'Optional. The extension can hand a selection or a page to the AGI Desktop app. Chat still answers from Cloud.',
  },
  {
    k: 'Status',
    v: 'Chat and computer use go through Cloud · handing a page to Desktop is optional',
  },
];

export default function ChromeExtensionPage() {
  return (
    <div data-design="agi">
      <Header />
      <main id="main-content" tabIndex={-1} className="agi-shell agi-surface">
        <section className="agi-fl-hero" aria-labelledby="agi-fl-chrome-hero-title">
          <div className={styles['hero']}>
            <h1 id="agi-fl-chrome-hero-title" className={`agi-fl-h1 ${styles['heroTitle']}`}>
              {PRODUCT_COPYRIGHT_NAME} for Chrome
            </h1>
            <p className={`agi-fl-lede ${styles['heroLede']}`}>
              Ask about the tab you’re on from Chrome’s side panel, with the model you choose. It
              reads a page only when you ask, and you can block any site.
            </p>
            <div className={`agi-fl-cta-row ${styles['heroCtas']}`}>
              <Link href={chromeCta.href} className="agi-fl-cta agi-fl-cta--primary">
                {chromeCta.label}
              </Link>
              <Link href="#agi-fl-chrome-boundary-title" className="agi-fl-cta agi-fl-cta--ghost">
                Where your data goes
              </Link>
            </div>
            <ChromeSidePanelPreview />
          </div>
        </section>

        <section className="agi-fl-section" aria-labelledby="agi-fl-chrome-caps-title">
          <div className={styles['sectionHead']}>
            <h2 id="agi-fl-chrome-caps-title" className="agi-fl-h2">
              Help on the page you’re reading
            </h2>
            <p className="agi-fl-section-lede">
              Every screen below is the extension itself, at Chrome’s standard window size.
            </p>
          </div>
          <div className={styles['rows']}>
            {SHOWN.map((item, index) => (
              <FeatureRow key={item.title} item={item} flipped={index % 2 === 1} />
            ))}
          </div>
          <div className={styles['also']}>
            <h3 className={styles['alsoTitle']}>Also in the extension</h3>
            <ul className={styles['alsoList']}>
              {ALSO.map((item) => (
                <li key={item.title} className={styles['alsoItem']}>
                  <p className={styles['alsoName']}>{item.title}</p>
                  <p className={styles['alsoBody']}>{item.body}</p>
                </li>
              ))}
            </ul>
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

        <section className="agi-fl-section" aria-labelledby="agi-fl-chrome-access-title">
          <h2 id="agi-fl-chrome-access-title" className="agi-fl-h2">
            Why Chrome says it can read every website
          </h2>
          <p className="agi-fl-section-lede">
            When you add the extension, Chrome shows a warning that it can read and change your data
            on all websites. AGI asks for that so the side panel can work on any page you open.
            Having the access is not the same as using it.
          </p>
          <ul className={styles['notes']}>
            {ACCESS_NOTES.map((item, i) => (
              <Reveal as="li" key={item.title} delay={(i % 3) * 60} className={styles['note']}>
                <p className={styles['noteMeta']}>{item.meta}</p>
                <h3 className={styles['noteTitle']}>{item.title}</h3>
                <p className={styles['noteBody']}>{item.body}</p>
              </Reveal>
            ))}
          </ul>
        </section>

        <section className="agi-fl-section" aria-labelledby="agi-fl-chrome-arch-title">
          <h2 id="agi-fl-chrome-arch-title" className="agi-fl-h2">
            The browser asks. Cloud answers.
          </h2>
          <p className="agi-fl-section-lede">
            The extension never runs a model and never stores provider keys. It reads what you point
            at, sends it to Cloud under your account, and brings the answer back into the panel.
            Browser control, called computer use, uses the same road and adds the screenshots it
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

        <section className="agi-fl-section" aria-labelledby="agi-fl-chrome-boundary-title">
          <h2 id="agi-fl-chrome-boundary-title" className="agi-fl-h2">
            Where your data goes
          </h2>
          <p className="agi-fl-section-lede">
            The panel always works through Cloud. Chat answers come back from Cloud under your
            account. Each computer-use step sends the conversation and its screenshots directly from
            the extension to the Cloud gateway, along with any console messages and request records
            it reads. You start each session yourself. What AGI asks before it acts, and the risk
            that screenshots carry, are written out at{' '}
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
