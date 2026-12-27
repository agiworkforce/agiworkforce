import { buildMetadata } from '@/lib/seo/metadata';
import { PRODUCT_COPYRIGHT_NAME, PRODUCT_NAMES } from '@agiworkforce/types';
import Link from 'next/link';
import { SitePage } from '@/features/site/components/SitePage';
import {
  ChromeAccess,
  ChromeData,
  ChromeHelp,
  ChromeHero,
  ChromeInstall,
  ChromeRoad,
} from '@/features/site/apps/chrome/ChromeSections';
import { ShotShelf } from '@/features/site/apps/chrome/ShotShelf';
import { SURFACE_STATUS, isReleased, surfaceCta } from '@/lib/surface-status';
import approvalShot from './assets/approval.jpg';
import chatAnswerShot from './assets/chat-answer.jpg';
import pageSummaryShot from './assets/page-summary.jpg';
import sitePermissionsShot from './assets/site-permissions.jpg';
import tasksShot from './assets/tasks.jpg';

const chromeCta = surfaceCta('chrome');
const extensionName = PRODUCT_NAMES.extension;

export const metadata = buildMetadata({
  title: `${extensionName} for Chrome`,
  description: `Ask about the page you’re reading from the ${PRODUCT_COPYRIGHT_NAME} side panel in Chrome. It asks Chrome for access to every site when you add it, and reads the page you are on when you send a message.`,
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
    body: 'Nothing is read or sent until you sign in and press Continue. After that the page you are on goes with each message you send. A chip shows it, and you can take a page off or turn this off.',
  },
  {
    meta: 'Asks first',
    title: 'Some sites always ask',
    body: 'Banks, health sites, identity and password sites and local addresses ask before AGI works on them, and you can block any site.',
  },
  {
    meta: 'Also listed',
    title: 'The other lines Chrome may show',
    body: `The page debugger is how AGI clicks, types and takes screenshots during computer use. Downloads covers files you ask for, notifications tell you how a task is going, tab groups keep its tabs together, and native applications is the link to ${PRODUCT_NAMES.desktop}.`,
  },
  {
    meta: 'Never',
    title: 'What it will not do',
    body: 'It never types a password or a card number, and it is built to stop before a purchase and hand it back to you. It can miss an unusual checkout page, so watch it on any page with your card.',
  },
  {
    meta: 'Your call',
    title: 'You can take it back',
    body: 'Turn site access off or limit it in Chrome’s extension settings. The panel says so and offers one button to allow all websites again.',
  },
];

const ARCHITECTURE_STEPS = [
  {
    title: 'You ask in the panel',
    body: 'The side panel reads the tab you are on when you send a message, unless you have taken that page off. No model runs in the browser and no provider key is stored there.',
  },
  {
    title: 'Cloud answers',
    body: 'Your message, the conversation so far and the text of the page you share go to Cloud under your signed-in account. This is the only road an answer can take.',
  },
  {
    title: 'Browser control sends pictures too',
    body: 'When AGI drives a tab, every step sends the whole conversation, including each screenshot taken of your tab, to Cloud under your account token.',
  },
];

const CAPABILITIES = [
  {
    meta: 'Summaries',
    title: 'Get the gist of any page',
    body: 'AGI opens beside the tab you are reading and summarizes it when you ask, so you do not have to copy and paste. It reads a page when you send a message or ask for a summary, not in the background.',
    image: {
      src: pageSummaryShot,
      alt: 'A travel site with four places to stay in Lisbon on the left, and the AGI side panel on the right summing up each one with its price.',
    },
  },
  {
    meta: 'Questions',
    title: 'Ask about what you are reading',
    body: 'Ask a follow-up or check a detail with the model you choose, or leave it on Auto. Press send and the conversation goes to Cloud under your account. The panel holds no provider key and offers no second chat route.',
    image: {
      src: chatAnswerShot,
      alt: 'The AGI side panel answering which of the four stays suits two people with breakfast under $180, with a small table of prices.',
    },
  },
  {
    meta: 'Computer use',
    title: 'Hand it a task, and approve it first',
    body: 'Ask AGI to fill in a form or work through a page. It names the task in plain words and waits for Start task. Driving a tab needs Cloud sign-in. Each step sends the conversation and the screenshots of your tab to the Cloud gateway, so a secret shown on the page travels with its picture.',
    image: {
      src: approvalShot,
      alt: 'An empty booking form on the left. In the side panel, AGI names the task, type the names, email, arrival time and wishes into the booking form, with Start task and Decline buttons.',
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
    v: 'Every website, granted when you add it. AGI reads a page when you send a message, unless you take it off',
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
    v: 'Chat and computer use go through Cloud. Handing a page to Desktop is optional',
  },
];

export default function ChromeExtensionPage() {
  return (
    <SitePage>
      <ChromeHero
        id="agi-fl-chrome-hero-title"
        status={`${extensionName} is ${SURFACE_STATUS.chrome.toLowerCase()}`}
        title={`${PRODUCT_COPYRIGHT_NAME} for Chrome`}
        lede="Ask about the tab you’re on from Chrome’s side panel, with the model you choose. The page goes with your message, you can take it off, and you can block any site."
        ctas={[
          { href: chromeCta.href, label: chromeCta.label },
          { href: '#agi-fl-chrome-boundary-title', label: 'Where your data goes' },
        ]}
        windowLabel={`Chrome with a travel site open and the ${extensionName} side panel beside it`}
        slate="An example page. Ask the panel about it, or close it from the toolbar."
      />

      <ChromeHelp
        id="agi-fl-chrome-caps-title"
        title="Help on the page you’re reading"
        lede="Every screen below is the extension itself, at Chrome’s standard window size."
        alsoTitle="Also in the extension"
        also={ALSO}
      >
        <ShotShelf label="Screens of the extension" shots={SHOWN} />
      </ChromeHelp>

      {isReleased('chrome') && (
        <ChromeInstall
          id="agi-fl-chrome-install-title"
          title="Get started in Chrome"
          name={extensionName}
          install={chromeCta.label}
          steps={INSTALL_STEPS}
        />
      )}

      <ChromeAccess
        id="agi-fl-chrome-access-title"
        title="Why Chrome says it can read every website"
        lede="When you add the extension, Chrome shows a warning that it can read and change your data on all websites. AGI asks for that so the side panel can work on any page you open. Having the access is not the same as using it."
        notes={ACCESS_NOTES}
      />

      <ChromeRoad
        id="agi-fl-chrome-arch-title"
        title="The browser asks. Cloud answers."
        lede="The extension never runs a model and never stores provider keys. It reads what you point at, sends it to Cloud under your account, and brings the answer back into the panel. Browser control, called computer use, uses the same road and adds the screenshots it takes of your tab."
        steps={ARCHITECTURE_STEPS}
      />

      <ChromeData
        id="agi-fl-chrome-boundary-title"
        title="Where your data goes"
        lede={
          <>
            The panel always works through Cloud. Chat answers come back from Cloud under your
            account. Each computer-use step sends the conversation and its screenshots directly from
            the extension to the Cloud gateway, along with any console messages and request records
            it reads. You start each session yourself. What AGI asks before it acts, and the risk
            that screenshots carry, are written out at{' '}
            <Link href="/agent-permissions" className="s-link">
              /agent-permissions
            </Link>
            . Those chats mirror to your account until you turn mirroring off in the extension
            options.
          </>
        }
        rows={BOUNDARY_LEDGER}
      />
    </SitePage>
  );
}
