'use client';

import { Settings } from '@agiworkforce/icons';
import { getRoutingSlotModel, modelDisplayNameById, PRODUCT_BRAND } from '@agiworkforce/types';
import { AgiMark } from '@shared/components/agi/AgiMark';

import { LIVE_VOICES } from '@features/chat/lib/live-voices';
import { useVoiceSessionStore } from '@features/chat/stores/voice-session-store';

const LABEL = {
  mode: 'Voice',
  settings: 'Voice settings',
} as const;

/** The live voice model is one routing slot; the header names it and the voice. */
function liveVoiceModelName(): string | null {
  return modelDisplayNameById(getRoutingSlotModel('voice_live'));
}

export function VoiceHeaderLabel() {
  const setSettingsOpen = useVoiceSessionStore((store) => store.setSettingsOpen);
  const voiceUri = useVoiceSessionStore((store) => store.voice);
  const backendModel = useVoiceSessionStore((store) => store.backendModel);
  const voiceName = LIVE_VOICES.find((voice) => voice.voiceURI === voiceUri)?.name ?? null;
  // During a call the header names the model its searches, tools and
  // thinking run on, as the server applied it; before one, the voice model.
  const modelName =
    (backendModel ? modelDisplayNameById(backendModel) : null) ?? liveVoiceModelName();
  const detail = [voiceName, modelName].filter(Boolean).join(' · ');

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <p data-testid="voice-header-label" className="flex min-w-0 items-baseline gap-1.5 text-sm">
        <AgiMark className="h-5 w-5 shrink-0 self-center" ariaLabel={PRODUCT_BRAND} />
        <span className="shrink-0 font-medium text-[var(--chat-text-primary)]">{LABEL.mode}</span>
        {detail ? (
          <span
            data-testid="voice-header-detail"
            className="min-w-0 truncate font-normal text-[var(--chat-text-muted)]"
          >
            {detail}
          </span>
        ) : null}
      </p>
      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        aria-label={LABEL.settings}
        title={LABEL.settings}
        data-testid="voice-settings-trigger"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] pointer-coarse:h-11 pointer-coarse:w-11"
      >
        <Settings className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
