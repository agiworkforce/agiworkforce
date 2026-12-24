import { PRODUCT_NAMES } from '@agiworkforce/types';
import Link from 'next/link';
import { Header } from '@shared/components/layout/Header';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  CapabilityGrid,
  FinalCta,
  TrustTriptych,
} from '@/features/marketing/components/SurfaceSections';
import { ProductFrame } from '@/features/marketing/components/ProductFrame';
import { Reveal } from '@/features/marketing/components/Reveal';
import { WaitlistTrigger } from '@/features/marketing/components/WaitlistModal';
import { LAUNCH, NOTIFY_CTA, SURFACE_STATUS } from '../../lib/marketing-constants';
import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: 'AI app for iPhone and Android',
  description:
    'A phone app that can run a small AI model on the device itself, with cloud models when you sign in. See the release status and leave your email to be told.',
  path: '/mobile',
});

const LOCAL_STORIES = [
  {
    name: 'Chat that runs on the phone',
    tagline: 'Local Mode is the planned default.',
    body: 'The planned app opens directly into Local chat, with on-device inference through AGI Standard and no account required.',
    capabilities: [
      'Planned on-device Local chat',
      'Planned offline operation',
      'Planned AGI Standard runtime',
      'Planned model availability states',
    ],
    platforms: 'iPhone · Android',
    status: 'Planned: Local by default',
    frame: { title: 'Mobile', badge: 'Local' },
  },
  {
    name: 'Your data stays on the phone',
    tagline: 'Planned: no route or sync without your choice.',
    body: 'The planned app keeps chats, memory, projects, and files on-device. Nothing is designed to move to a server unless you choose it; the route is labeled before anything leaves.',
    capabilities: [
      'Planned chats & memory on-device',
      'Planned projects & files on-device',
      'Planned personalization on-device',
      'Planned explicit, labeled continuation',
    ],
    platforms: 'iPhone · Android',
    status: 'Planned: on-device by default',
    frame: { title: 'Mobile', badge: 'On-device' },
  },
  {
    name: 'A complete workspace on the phone',
    tagline: 'The full AGI workspace in one hand.',
    body: 'The planned app includes a model picker, projects drawer, and settings for memory, appearance, and safety without leaving Local Mode.',
    capabilities: [
      'Planned model picker',
      'Planned projects & recents drawer',
      'Planned full settings',
      'Planned memory & personalization controls',
    ],
    platforms: 'iPhone · Android',
    status: 'Planned Local + Cloud',
    frame: { title: 'Mobile', badge: 'Local' },
  },
] as const;

export default function MobilePage() {
  return (
    <div data-design="agi">
      <Header />
      <main id="main-content" tabIndex={-1} className="agi-shell agi-surface">
        <PageHero
          id="agi-mobile-hero-title"
          eyebrow={`${PRODUCT_NAMES.mobile} · ${SURFACE_STATUS.mobile}`}
          title="An AI app that can run on the phone itself"
          lede="The plan is a small model on the device for private chats, with cloud models when you sign in. It is not on the App Store or Google Play yet."
          ctas={[]}
          visual={
            <div aria-hidden="true">
              <ProductFrame variant="phone" title="Mobile" badge="Local" />
            </div>
          }
        >
          <div className="agi-fl-cta-row">
            <Link href={NOTIFY_CTA.href} className="agi-fl-cta agi-fl-cta--primary">
              {NOTIFY_CTA.label}
            </Link>
            <WaitlistTrigger
              label="Discuss Enterprise access"
              source="website"
              className="agi-fl-cta agi-fl-cta--secondary"
            />
          </div>
        </PageHero>

        <section className="agi-fl-section" aria-labelledby="agi-mobile-local-title">
          <h2 id="agi-mobile-local-title" className="agi-fl-h2">
            The planned app runs on the phone.
          </h2>
          <p className="agi-fl-section-lede">
            The planned runtime keeps inference, memory, and your workspace on the device. Managed
            cloud is designed as an explicit continuation, not the default route.
          </p>

          <ul className="agi-fl-surface-list">
            {LOCAL_STORIES.map((story) => (
              <Reveal as="li" key={story.name} className="agi-fl-surface-row">
                <div className="agi-fl-surface-copy">
                  <h3 className="agi-fl-surface-name">{story.name}</h3>
                  <p className="agi-fl-surface-tagline">{story.tagline}</p>
                  <p className="agi-fl-surface-body">{story.body}</p>
                  <ul className="agi-fl-surface-caps">
                    {story.capabilities.map((cap) => (
                      <li key={cap}>{cap}</li>
                    ))}
                  </ul>
                  <p className="agi-fl-surface-meta">
                    <span>{story.platforms}</span>
                    <span className="agi-fl-surface-status">{story.status}</span>
                  </p>
                </div>
                <div className="agi-fl-surface-visual">
                  <ProductFrame
                    variant="phone"
                    title={story.frame.title}
                    badge={story.frame.badge}
                  />
                </div>
              </Reveal>
            ))}
          </ul>
        </section>

        <TrustTriptych
          title="Two modes with a hard line between them."
          lede="The planned Mobile design keeps Local and Cloud separate. The app is not published, and these are previewed boundaries rather than current availability."
          cards={[
            {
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
            },
            {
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
            },
            {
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
            },
          ]}
        />

        <CapabilityGrid
          title="The planned feature set on your phone."
          items={[
            {
              title: 'Local chat',
              body: 'Planned on-device conversations with the AGI Standard runtime, online or off.',
              href: '/features/ai-chat',
            },
            {
              title: 'Model picker',
              body: 'The planned picker shows installed, downloadable, and locked model states.',
              href: '/local',
            },
            {
              title: 'Projects and recents',
              body: 'The planned drawer keeps work organized by topic and one tap away.',
              href: '/features/projects',
            },
            {
              title: 'Memory',
              body: 'Planned on-device memory and personalization you can inspect and control.',
              href: '/features/memory',
            },
            {
              title: 'Artifacts',
              body: 'A planned gallery and preview for generated documents and outputs.',
              href: '/features/artifacts',
            },
            {
              title: 'Full settings',
              body: 'Planned appearance, data controls, app lock, and safety settings on-device.',
              href: '/security',
            },
          ]}
        />

        <FinalCta
          eyebrow={SURFACE_STATUS.mobile}
          title="Get notified when Mobile ships."
          body="Mobile is not published. The planned iPhone and Android app uses Local Mode by default and offers an explicit cloud continuation."
          ctas={[NOTIFY_CTA, { label: 'Discuss Enterprise access', waitlist: true }]}
          stamp={`iPhone & Android · ${LAUNCH.shortLabel}`}
        />
      </main>
      <MarketingFooter />
    </div>
  );
}
