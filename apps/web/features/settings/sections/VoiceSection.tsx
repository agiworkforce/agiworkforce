'use client';

import { useCallback, useEffect, useState } from 'react';
import { Switch } from '@agiworkforce/ui';
import { defaultLanguage as DEFAULT_LANGUAGE_CODE, SUPPORTED_LANGUAGES } from '@/app/i18n/index';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import {
  useVoiceSessionStore,
  VOICE_LANGUAGE_AUTO,
} from '@features/chat/stores/voice-session-store';
import { LIVE_VOICES } from '@features/chat/lib/live-voices';
import { VoiceSampleButton } from '@features/chat/components/Voice/VoiceSampleButton';
import { HelpArticleLink } from '@/features/support/components/HelpArticleLink';
import { PaneTitle } from '@shared/components/PaneTitle';
import {
  SETTINGS_ROWS_CLASS,
  SETTINGS_SELECT_CLASS,
  SettingsPreferenceRow,
} from '../components/SettingsPreferenceRow';
import { settingsRowName } from '@/features/settings/lib/settings-rows';

const SYSTEM_DEFAULT_MICROPHONE = '';

function useMicrophones(): MediaDeviceInfo[] | null {
  const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null);
  const refresh = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter((device) => device.kind === 'audioinput' && device.deviceId));
    } catch {
      setDevices([]);
    }
  }, []);

  useEffect(() => {
    const media = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (!media || typeof media.enumerateDevices !== 'function') return;
    void refresh();
    media.addEventListener?.('devicechange', refresh);
    return () => media.removeEventListener?.('devicechange', refresh);
  }, [refresh]);

  return devices;
}

export function VoiceSection() {
  const dictationEnabled = useSettingsStore((state) => state.dictationEnabled);
  const setDictationEnabled = useSettingsStore((state) => state.setDictationEnabled);
  const dictationLanguage = useVoiceInputStore((state) => state.language);
  const setDictationLanguage = useVoiceInputStore((state) => state.setLanguage);
  const microphoneId = useVoiceInputStore((state) => state.microphoneId);
  const setMicrophoneId = useVoiceInputStore((state) => state.setMicrophoneId);
  const microphones = useMicrophones();
  const voice = useVoiceSessionStore((state) => state.voice);
  const setVoice = useVoiceSessionStore((state) => state.setVoice);
  const voiceLanguage = useVoiceSessionStore((state) => state.language);
  const setVoiceLanguage = useVoiceSessionStore((state) => state.setLanguage);
  const voiceName = LIVE_VOICES.find((option) => option.voiceURI === voice)?.name;
  const dictationLanguageCode = dictationLanguage.split('-')[0]?.toLowerCase() ?? '';
  const selectedLanguageCode = SUPPORTED_LANGUAGES.some(
    (lang) => lang.code === dictationLanguageCode,
  )
    ? dictationLanguageCode
    : DEFAULT_LANGUAGE_CODE;

  return (
    <div className="flex flex-col gap-2">
      <div>
        <PaneTitle className="mb-1">Voice</PaneTitle>
        <p className="text-xs text-muted-foreground">
          Choose your voice and dictate with the microphone button.
        </p>
        <div className="mt-2">
          <HelpArticleLink docId="voice" label="How voice works" />
        </div>
      </div>

      <div className={SETTINGS_ROWS_CLASS}>
        <SettingsPreferenceRow label={settingsRowName('voiceChoice')}>
          <div className="flex items-center gap-2">
            {voiceName ? (
              <VoiceSampleButton compact voiceUri={voice} voiceName={voiceName} />
            ) : null}
            <select
              value={voice}
              onChange={(event) => setVoice(event.target.value)}
              aria-label={settingsRowName('voiceChoice')}
              className={SETTINGS_SELECT_CLASS}
            >
              {LIVE_VOICES.map((option) => (
                <option key={option.voiceURI} value={option.voiceURI}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
        </SettingsPreferenceRow>

        <SettingsPreferenceRow
          label={settingsRowName('voiceLanguage')}
          hint="What you speak in a voice conversation."
        >
          <select
            value={voiceLanguage}
            onChange={(event) => setVoiceLanguage(event.target.value)}
            aria-label={settingsRowName('voiceLanguage')}
            className={SETTINGS_SELECT_CLASS}
          >
            <option value={VOICE_LANGUAGE_AUTO}>Auto-detect</option>
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName}
              </option>
            ))}
          </select>
        </SettingsPreferenceRow>

        <SettingsPreferenceRow
          label={settingsRowName('dictation')}
          hint="Speak into the message box with the microphone button."
        >
          <Switch
            checked={dictationEnabled}
            aria-label={settingsRowName('dictation')}
            onCheckedChange={setDictationEnabled}
          />
        </SettingsPreferenceRow>

        {microphones && (
          <SettingsPreferenceRow label={settingsRowName('microphone')} hint="Used for dictation.">
            <select
              value={
                microphones.some((device) => device.deviceId === microphoneId)
                  ? microphoneId
                  : SYSTEM_DEFAULT_MICROPHONE
              }
              disabled={!dictationEnabled}
              onChange={(event) => setMicrophoneId(event.target.value)}
              aria-label={settingsRowName('microphone')}
              className={`${SETTINGS_SELECT_CLASS} disabled:opacity-60`}
            >
              <option value={SYSTEM_DEFAULT_MICROPHONE}>System default</option>
              {microphones
                .filter((device) => device.deviceId !== 'default')
                .map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Microphone ${index + 1}`}
                  </option>
                ))}
            </select>
          </SettingsPreferenceRow>
        )}

        <SettingsPreferenceRow label={settingsRowName('dictationLanguage')}>
          <select
            value={selectedLanguageCode}
            disabled={!dictationEnabled}
            onChange={(event) => setDictationLanguage(event.target.value)}
            aria-label={settingsRowName('dictationLanguage')}
            className={`${SETTINGS_SELECT_CLASS} disabled:opacity-60`}
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName}
              </option>
            ))}
          </select>
        </SettingsPreferenceRow>
      </div>
    </div>
  );
}
