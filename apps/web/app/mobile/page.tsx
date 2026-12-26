import { PRODUCT_NAMES } from '@agiworkforce/types';
import { SitePage } from '@/features/site/components/SitePage';
import {
  HardLine,
  MobileWords,
  PhoneFeatures,
  type PhoneFeature,
  type PhoneMode,
} from '@/features/site/apps/mobile/MobileSections';
import { PhoneTour, type PhoneStory } from '@/features/site/apps/mobile/PhoneTour';
import {
  DrawerPiece,
  LocalPiece,
  ModelsPiece,
  SettingsPiece,
} from '@/features/site/apps/mobile/Pieces';
import { DocumentPiece, FactsPiece } from '@/features/site/features/Boxes';
import { LAUNCH, NOTIFY_CTA, SURFACE_STATUS } from '../../lib/marketing-constants';
import { buildMetadata } from '@/lib/seo/metadata';
import styles from '@/features/site/apps/mobile/mobile.module.css';

export const metadata = buildMetadata({
  title: 'AI app for iPhone and Android',
  description:
    'A phone app that can run a small AI model on the device itself, with cloud models when you sign in. See the release status and leave your email to be told.',
  path: '/mobile',
});

const LOCAL_STORIES: readonly PhoneStory[] = [
  {
    screen: 'local',
    name: 'Chat that runs on the phone',
    tagline: 'Local Mode is the planned default.',
    body: 'The planned app opens directly into Local chat, with on-device inference through AGI Standard and no account required.',
    capabilities: [
      'Planned on-device Local chat',
      'Planned offline operation',
      'Planned AGI Standard runtime',
      'Planned model availability states',
    ],
    status: 'Planned: Local by default',
  },
  {
    screen: 'asks',
    name: 'Your data stays on the phone',
    tagline: 'Planned: no route or sync without your choice.',
    body: 'The planned app keeps chats, memory, projects, and files on-device. Nothing is designed to move to a server unless you choose it; the route is labeled before anything leaves.',
    capabilities: [
      'Planned chats & memory on-device',
      'Planned projects & files on-device',
      'Planned personalization on-device',
      'Planned explicit, labeled continuation',
    ],
    status: 'Planned: on-device by default',
  },
  {
    screen: 'drawer',
    name: 'A complete workspace on the phone',
    tagline: 'The full AGI workspace in one hand.',
    body: 'The planned app includes a model picker, projects drawer, and settings for memory, appearance, and safety without leaving Local Mode.',
    capabilities: [
      'Planned model picker',
      'Planned projects & recents drawer',
      'Planned full settings',
      'Planned memory & personalization controls',
    ],
    status: 'Planned Local + Cloud',
  },
];

const LOCAL: PhoneMode = {
  mode: 'Local',
  title: 'Planned Local chat runs on the phone and is free forever.',
  body: 'On-device chat is planned as the default when the app is published.',
  points: [
    'Conversations run on the phone',
    'Works offline',
    'No account required',
    'Free forever',
  ],
  cta: { href: '/local', label: 'See how Local works' },
};

const BOUNDARY: PhoneMode = {
  mode: 'The boundary',
  title: 'Nothing moves without you.',
  body: 'Routes are visible, and changing one is always your call.',
  points: [
    'Local chats never silently route to the cloud',
    'Continuation requires explicit consent',
    'Telemetry separated from conversation content',
    'DPDP & GDPR disclosures, in progress',
  ],
  cta: { href: '/mobile/legal', label: 'Read the Mobile privacy policy' },
};

const CLOUD: PhoneMode = {
  mode: 'Cloud',
  title: 'Cloud compute in public alpha.',
  body: 'Hosted capacity, open by default, with controls keeping pace.',
  points: [
    'Public alpha: sign in and start, no waitlist',
    'Synced chats and hosted models',
    'Separate from Local by design',
    'Usage metered and transparent',
  ],
  cta: { href: '/get-started', label: 'Get started' },
};

const FEATURES: readonly PhoneFeature[] = [
  {
    title: 'Local chat',
    body: 'Planned on-device conversations with the AGI Standard runtime, online or off.',
    href: '/features/ai-chat',
    piece: <LocalPiece />,
    whole: true,
  },
  {
    title: 'Model picker',
    body: 'The planned picker shows installed, downloadable, and locked model states.',
    href: '/local',
    piece: <ModelsPiece />,
    whole: true,
  },
  {
    title: 'Projects and recents',
    body: 'The planned drawer keeps work organized by topic and one tap away.',
    href: '/features/projects',
    piece: <DrawerPiece />,
    whole: true,
  },
  {
    title: 'Artifacts',
    body: 'A planned gallery and preview for generated documents and outputs.',
    href: '/features/artifacts',
    piece: <DocumentPiece />,
  },
  {
    title: 'Memory',
    body: 'Planned on-device memory and personalization you can inspect and control.',
    href: '/features/memory',
    piece: <FactsPiece />,
  },
  {
    title: 'Full settings',
    body: 'Planned appearance, data controls, app lock, and safety settings on-device.',
    href: '/security',
    piece: <SettingsPiece />,
    whole: true,
  },
];

const HERO_ID = 'agi-mobile-hero-title';

export default function MobilePage() {
  return (
    <SitePage>
      <div className={`s-wrap ${styles['hero']}`}>
        <PhoneTour
          words={
            <MobileWords
              id={HERO_ID}
              status={`${PRODUCT_NAMES.mobile} is ${SURFACE_STATUS.mobile.toLowerCase()}.`}
              title="An AI app that can run on the phone itself"
              lead="The plan is a small model on the device for private chats, with cloud models when you sign in. It is not on the App Store or Google Play yet."
              notify={NOTIFY_CTA}
              enterprise="Discuss Enterprise access"
              note={`${SURFACE_STATUS.mobile}. iPhone and Android, ${LAUNCH.shortLabel.toLowerCase()}.`}
            />
          }
          phoneLabel={`Authored example of the ${PRODUCT_NAMES.mobile} chat screen`}
          title="The planned app runs on the phone."
          lead="The planned runtime keeps inference, memory, and your workspace on the device. Managed cloud is designed as an explicit continuation, not the default route."
          stories={LOCAL_STORIES}
        />
      </div>

      <HardLine
        title="Two modes with a hard line between them."
        lead="The planned Mobile design keeps Local and Cloud separate. The app is not published, and these are previewed boundaries rather than current availability."
        local={LOCAL}
        line={BOUNDARY}
        cloud={CLOUD}
      />

      <PhoneFeatures title="The planned feature set on your phone." items={FEATURES} />
    </SitePage>
  );
}
