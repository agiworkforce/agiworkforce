import { buildMetadata } from '@/lib/seo/metadata';
import {
  billingPlanCapabilityWireTiers,
  getBillingPlanPricing,
  getTierPolicy,
  isFreeBillingPlanTier,
  PRODUCT_NAMES,
  TOOL_APPROVAL_ACTION_LABELS,
} from '@agiworkforce/types';
import { LIVE_VOICES } from '@agiworkforce/types/live-voices';
import { WEB_COMPOSER_PLACEHOLDER } from '@/features/marketing/components/app-preview/AppPreviews';
import { VOICE_SCENE_CAPTIONS } from '@/features/marketing/components/scenes/VoiceScene';
import { SitePage } from '@/features/site/components/SitePage';
import { VoicePage } from '@/features/site/features/VoicePage';
import { SURFACE_STATUS } from '@/lib/marketing-constants';
import { readAloudNote } from '@/lib/served-capabilities';

const VOICE_TIERS = billingPlanCapabilityWireTiers('managed_chat').filter(
  (plan) => getTierPolicy(plan).allowVoice,
);
const VOICE_PLANS = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(
  VOICE_TIERS.map((plan) => getBillingPlanPricing(plan).label),
);
const FREE_TIER = VOICE_TIERS.find(isFreeBillingPlanTier);
const FREE_PLAN = FREE_TIER ? getBillingPlanPricing(FREE_TIER).label : null;
const FREE_VOICE_MINUTES = FREE_TIER ? (getTierPolicy(FREE_TIER).voiceMinutesPerMonth ?? 0) : 0;

export const metadata = buildMetadata({
  title: 'AI voice chat and dictation',
  description:
    'Hold a spoken conversation with AI or dictate messages into a chat. How voice sessions, transcripts, languages and plan limits work.',
  path: '/features/voice',
});

const IDS = {
  hero: 'agi-features-voice-title',
  dictation: 'agi-features-voice-dictation-title',
  session: 'agi-features-voice-session-title',
  settings: 'agi-features-voice-settings-title',
  close: 'agi-features-voice-close-title',
} as const;

export default function VoiceFeaturePage() {
  return (
    <SitePage>
      <VoicePage
        ids={IDS}
        title="Talk to AI, or dictate a message"
        lead="Start a spoken conversation from the composer, or record a message and edit it before you send. What you say is added to the chat as text."
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The conversation is an example.`}
        actions={[
          { href: '/login?redirectTo=%2Fchat', label: 'Open chat' },
          { href: '/pricing#pricing-compare-title', label: 'See plans' },
        ]}
        session={{
          title: 'A spoken conversation that stays in the chat.',
          body: 'Voice mode replaces the composer with a voice bar until you end the session.',
          list: 'Controls in a voice session',
          label: 'A voice session to try',
          lines: VOICE_SCENE_CAPTIONS,
          controls: [
            {
              id: 'start',
              label: 'Start',
              value: 'When the composer is empty, the round button at its end starts voice mode.',
            },
            {
              id: 'speak',
              label: 'Speak',
              value:
                'Speak and the assistant answers aloud. Each spoken turn is added to the chat.',
            },
            {
              id: 'type',
              label: 'Type',
              value:
                'Type in the voice bar to send a normal text turn without leaving the session.',
            },
            {
              id: 'mute',
              label: 'Mute',
              value:
                'The microphone button, or Space in the empty Type field, mutes and unmutes you.',
            },
            {
              id: 'captions',
              label: 'Captions',
              value: 'Captions, in the plus button’s menu, shows each side’s words on screen.',
            },
            {
              id: 'pause',
              label: 'Pause',
              value:
                'Pause call in that menu closes the call, so nothing is used until you resume.',
            },
            {
              id: 'approve',
              label: 'Approve',
              value: `An action that needs your approval waits on screen with ${TOOL_APPROVAL_ACTION_LABELS.approve} and ${TOOL_APPROVAL_ACTION_LABELS.deny}.`,
            },
            {
              id: 'end',
              label: 'End',
              value:
                'The end button or Escape ends the voice session and brings the composer back.',
            },
          ],
          words: {
            start: 'Start voice mode',
            field: 'Type',
            empty: WEB_COMPOSER_PLACEHOLDER.empty,
            mute: 'Mute',
            unmute: 'Unmute',
            captions: 'Captions',
            pause: 'Pause call',
            resume: 'Resume call',
            menu: 'More voice controls',
            end: 'End the voice session',
            live: 'An example. Your microphone stays off.',
            muted: 'You are muted.',
            paused: 'The call is closed and nothing is being used.',
            ended: 'The session has ended and the composer is back.',
          },
        }}
        dictation={{
          title: 'Dictate a message into the composer.',
          discard: 'The close button or Escape discards the recording.',
          stop: 'Stop transcribes the recording into the composer so you can edit it.',
          send: 'Send transcribes and sends it in one step.',
          settings:
            'The microphone button in the composer starts a recording and shows its waveform. Dictation and its language are set in Settings, Capabilities, Voice.',
        }}
        settings={{
          title: 'Voice settings sit in the chat header.',
          voices: LIVE_VOICES.map((voice) => ({
            id: voice.voiceURI,
            name: voice.name,
            accent: voice.lang,
          })),
          lines: [
            'The gear in the chat header opens voice settings during a session.',
            <>
              Pick one of {LIVE_VOICES.length} voices, a speaking pace, and a language or{' '}
              <span className="whitespace-nowrap">Auto-detect</span>.
            </>,
            'Under Voice reasoning, Thinking is for paid plans, from your next voice session.',
            `A written reply can be read out too. ${readAloudNote()}`,
          ],
        }}
        close={{
          title: 'Voice on your plan.',
          body: (
            <>
              Voice is included on {VOICE_PLANS} plans.{' '}
              {FREE_PLAN && FREE_VOICE_MINUTES > 0
                ? `On the ${FREE_PLAN} plan, voice mode and dictation share ${FREE_VOICE_MINUTES} minutes each calendar month. `
                : null}
              Paid plans charge voice to the plan’s usage budget. Availability also depends on
              account access.
            </>
          ),
          action: { href: '/pricing#pricing-compare-title', label: 'See plans' },
        }}
      />
    </SitePage>
  );
}
