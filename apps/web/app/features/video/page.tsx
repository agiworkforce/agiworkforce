import { buildMetadata } from '@/lib/seo/metadata';
import {
  billingPlanCapabilityPlanLabels,
  billingPlanCapabilityWireTiers,
  getBillingPlanPricing,
  getTierPolicy,
  interactionMode,
  PRODUCT_NAMES,
} from '@agiworkforce/types';
import { SitePage } from '@/features/site/components/SitePage';
import { VideoPage } from '@/features/site/features/VideoPage';
import { SURFACE_STATUS } from '@/lib/marketing-constants';

const VIDEO_PLANS = billingPlanCapabilityPlanLabels('video_generation');
const CREATE_VIDEO = interactionMode('video').label;
const VIDEO_ALLOWANCES = billingPlanCapabilityWireTiers('video_generation').flatMap((tier) => {
  const seconds = getTierPolicy(tier).videoSecondsPerMonth;
  return seconds == null
    ? []
    : [
        `${getBillingPlanPricing(tier).label} includes ${seconds} seconds of video per calendar month; a request that would exceed it is refused.`,
      ];
});

export const metadata = buildMetadata({
  title: 'AI video generation in chat',
  description:
    'Describe a short video, choose the options the model offers, and play or download the result. How video jobs, limits and plans work.',
  path: '/features/video',
});

const IDS = {
  hero: 'agi-features-video-title',
  wait: 'agi-features-video-wait-title',
  turn: 'agi-features-video-turn-title',
  bounds: 'agi-features-video-bounds-title',
  close: 'agi-features-video-close-title',
} as const;

const VIDEO_BOUNDS = [
  'Video generation works from your prompt only; attached files are not sent.',
  'Prompts pass a safety check before a job is admitted.',
  'Video requests are rate limited per minute.',
  ...VIDEO_ALLOWANCES,
  'A workspace owner or admin can turn off Cloud compute, which includes video, for its members.',
] as const;

export default function VideoFeaturePage() {
  return (
    <SitePage>
      <VideoPage
        ids={IDS}
        crumbs={[{ label: 'Features', href: '/features' }, { label: 'Video generation' }]}
        title="Make a short video from a prompt"
        lead="Describe the scene, choose the options the model offers and let it render while you do something else. The result comes back to the chat."
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The video on this page is a drawn example.`}
        actions={[
          { href: '/login?redirectTo=%2Fchat', label: 'Open chat' },
          { href: '/pricing#pricing-compare-title', label: 'See plans' },
        ]}
        turn={{
          title: 'From the prompt to the\u00a0player.',
          body: 'Set the video up in the composer. The chat message that holds it then shows progress and plays the result. These are the stages for video your plan includes.',
          list: 'Stages of a video generation turn',
          stages: [
            {
              label: 'Start',
              value: `Open the composer’s + menu and choose ${CREATE_VIDEO}. The composer switches to video mode and asks you to describe the video you want.`,
            },
            {
              label: 'Shape',
              value:
                'Aspect ratio, quality and length menus list what the selected video model publishes in the catalog. A menu with a single option is not shown.',
            },
            {
              label: 'Estimate',
              value:
                'When you pay with credits and the model has a published price, the composer shows an estimate before you send. The final cost settles when the video is delivered.',
            },
            {
              label: 'Wait',
              value:
                'The message shows Creating your video with an elapsed clock, plus a percentage when the provider reports progress.',
            },
            {
              label: 'Stop',
              value:
                'Stop generating asks the server to cancel the job. A video cancelled before it finishes is not delivered or charged.',
            },
            {
              label: 'Watch',
              value:
                'A finished video plays in the message with the browser’s player controls and a download button.',
            },
          ],
        }}
        wait={{
          title: 'Start a video, then leave the\u00a0chat.',
          heading: 'The job keeps running on the\u00a0server',
          body: 'For video your plan includes, a server workflow drives each job to its end state, so it finishes whether or not the tab that started it stays open. The chat checks the job every few seconds. If the browser stops checking, the message says the video is still being generated and offers Resume checking. When the job ends, AGI records a notification and sends a push notice to devices registered for push.',
        }}
        bounds={{ title: 'What bounds a video\u00a0request.', items: VIDEO_BOUNDS }}
        close={{
          title: 'Choose a plan with video\u00a0generation.',
          body: `Video generation is included on ${VIDEO_PLANS} plans, up to any monthly allowance the plan sets. On other plans the ${CREATE_VIDEO} row shows Upgrade. Model choices also depend on what the deployment has available.`,
          action: { href: '/pricing#pricing-compare-title', label: 'See which plans include it' },
        }}
      />
    </SitePage>
  );
}
