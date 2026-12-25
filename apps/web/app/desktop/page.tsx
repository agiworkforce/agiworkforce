import { buildMetadata } from '@/lib/seo/metadata';
import { COMPUTER_USE_STOP_SHORTCUT } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES, connectorsAvailabilityNote, connectorsReleased } from '@agiworkforce/types';
import { greetingHeadline } from '@agiworkforce/utils/greeting';
import { SitePage } from '@/features/site/components/SitePage';
import {
  AboutWindow,
  DesktopAdds,
  DesktopHero,
  DesktopSides,
  type Side,
  type WindowAdds,
} from '@/features/site/apps/desktop/DesktopSections';
import { MacDesk } from '@/features/site/apps/desktop/MacDesk';
import { chordOf } from '@/features/site/apps/desktop/chords';
import {
  ComposerPiece,
  FolderPiece,
  PairPiece,
  SchedulePiece,
  ScreenPiece,
  ShortcutPiece,
} from '@/features/site/apps/desktop/Pieces';
import { DesktopAppPreview } from '@/features/marketing/components/app-preview/AppPreviews';
import { SURFACE_STATUS } from '@/lib/surface-status';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { DesktopDownloadAvailability } from '../download/DesktopDownloadAvailability';

const QUICK_ASK = { label: 'Quick Ask', keys: chordOf('quickAsk') };
const OTHER_SHORTCUTS = [
  { label: 'Screenshot to Chat', keys: chordOf('screenshot') },
  { label: 'Window to Chat', keys: chordOf('windowShot') },
  { label: 'Dictation', keys: chordOf('voice') },
];

const ACCOUNT_CARRIES = connectorsReleased()
  ? 'Chats, projects, memory and connectors are the ones you have on the web.'
  : `Chats, projects and memory are the ones you have on the web. ${connectorsAvailabilityNote()}`;

export const metadata = buildMetadata({
  title: 'Desktop AI app for macOS',
  description:
    'A macOS window for your AI chats that stays open, works with the folders you approve and asks before it uses your screen. See the release status and what it will do.',
  path: '/desktop',
});

const ADDS: readonly WindowAdds[] = [
  {
    title: 'Approved folders',
    body: 'Attach files from folders on this Mac that you approve once. Anything outside them asks.',
    href: '/features/tools',
    size: 'half',
    piece: <FolderPiece />,
  },
  {
    title: 'Computer use: screen and pointer',
    body: `On macOS, with Screen Recording and Accessibility granted, the app can look at the screen and act on it. It asks each session and before each app, not at every step. ${COMPUTER_USE_STOP_SHORTCUT} stops it.`,
    href: '/features/agents',
    size: 'half',
    piece: <ScreenPiece />,
  },
  {
    title: 'Quick Ask from the menu bar',
    body: 'A global shortcut opens a small composer anywhere. Screenshot to chat and dictation have shortcuts of their own.',
    href: '/features/ai-chat',
    size: 'narrow',
    piece: <ShortcutPiece shortcuts={[QUICK_ASK, ...OTHER_SHORTCUTS]} />,
  },
  {
    title: 'Scheduled work',
    body: 'Schedule recurring runs. A step that needs this machine waits for it here.',
    href: '/agi-work',
    size: 'wide',
    piece: <SchedulePiece />,
  },
  {
    title: 'Desktop chat runs on Cloud',
    body: 'Desktop chat uses the same cloud account as the web app. It has no provider-key or local-model entry path.',
    href: '/providers',
    size: 'wide',
    piece: <ComposerPiece />,
  },
  {
    title: 'Pairs with Chrome',
    body: 'The Chrome extension pairs with the desktop app over a local bridge you approve.',
    href: '/chrome-extension',
    size: 'narrow',
    piece: <PairPiece />,
  },
];

const SIDES: readonly Side[] = [
  {
    mode: 'Cloud',
    title: 'Your account, signed in once.',
    body: ACCOUNT_CARRIES,
    points: [
      'One account across web, desktop, mobile, CLI, VS Code and Chrome',
      'Sign-in opens the browser; tokens are encrypted with the system keychain',
      'Usage metered and transparent',
    ],
    cta: { href: '/get-started', label: 'Get started' },
  },
  {
    mode: 'Boundary',
    title: 'Device access stays explicit.',
    body: 'Desktop chat is cloud-only for inference, and Desktop takes no provider key. A local coding session runs the CLI, which can use a local model server or a provider key you set up there.',
    points: [
      'Approved folders are the only local files a step can reach',
      'The selected managed model and route stay visible',
      'Local models and your own key run through the CLI, also in Desktop coding sessions',
    ],
    cta: { href: '/local', label: 'Run Local from the CLI' },
  },
  {
    mode: 'Consent',
    title: 'Device access asks first.',
    body: 'Folders, programs, the screen and the pointer each ask before their first use. You allow one for this session or, for lower-risk access, always; computer use lasts only until you quit.',
    points: [
      'Approved folders and programs, nothing else',
      'Computer use needs Screen Recording and Accessibility, granted in System Settings',
      'Access you deny does not run',
    ],
    cta: { href: '/trust', label: 'How trust works' },
  },
];

const SPECIFICATIONS = [
  { k: 'Engine', v: 'Electron shell over the hosted app · native helpers in Swift' },
  { k: 'Platforms', v: 'macOS, Apple silicon and Intel · Windows not published' },
  {
    k: 'Account',
    v: 'Your AGI account · sign-in in the browser · tokens encrypted with the system keychain',
  },
  { k: 'Inference', v: 'Cloud · no local-model or provider-key entry' },
  { k: 'Local access', v: 'Approved folders and programs · each grant is explicit' },
  {
    k: 'Computer use',
    v: 'macOS · screen capture and input · Screen Recording and Accessibility permissions',
  },
  { k: 'Browser', v: 'Pairs with the Chrome extension over a local bridge' },
  { k: 'Shortcuts', v: 'Quick Ask · screenshot to chat · dictation · launch at login' },
  {
    k: 'Signing',
    v: 'Developer ID signed · hardened runtime · notarized and stapled per architecture',
  },
  {
    k: 'Updates',
    v: 'The app checks the release API every day and downloads a signed update in the background · it installs when you choose Relaunch to update or the next time the app starts',
  },
  { k: 'Windows', v: 'Installer not published · no release date announced' },
];

export default function DesktopPage() {
  return (
    <SitePage>
      <DesktopHero
        id="agi-fl-desktop-hero-title"
        status={SURFACE_STATUS.desktop}
        product={PRODUCT_NAMES.desktop}
        title="Your AI workspace in a Mac app"
        lead="A window that stays open, reads the folders you approve and can use your screen after you say yes. It uses the same account as the web app."
        check={{ href: '#desktop-downloads', label: 'Check installer availability' }}
        chat={{ href: WEB_ENTRY_HREF, label: 'Use Chat' }}
        enterprise="Discuss Enterprise access"
      >
        <MacDesk
          windows={{
            thread: <DesktopAppPreview />,
            'new-chat': <DesktopAppPreview view="new-chat" />,
          }}
          greeting={greetingHeadline('afternoon', 0)}
          quickAsk={QUICK_ASK}
          shortcuts={OTHER_SHORTCUTS}
        />
      </DesktopHero>

      <DesktopAdds title="What the window adds." items={ADDS} />

      <DesktopSides
        title="Your account and your machine stay separate."
        lead="Nothing crosses from one to the other without a label and your consent."
        sides={SIDES}
      />

      <DesktopDownloadAvailability>
        <p>
          A download control appears only once the release API verifies a signed build for your
          architecture, so this page shows what is published rather than what is built. The list
          below reports what that check finds for macOS right now.
        </p>
      </DesktopDownloadAvailability>

      <AboutWindow
        title="Specifications"
        name={PRODUCT_NAMES.desktop}
        status={SURFACE_STATUS.desktop}
        rows={SPECIFICATIONS}
      />
    </SitePage>
  );
}
