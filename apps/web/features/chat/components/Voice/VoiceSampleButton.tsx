'use client';

import { useEffect, useRef, useState } from 'react';
import { Square, Volume2 } from '@agiworkforce/icons';

import { cn } from '@shared/lib/utils';

import {
  parseVoiceSampleManifest,
  VOICE_SAMPLE_MANIFEST_URL,
  voiceSampleUrl,
} from '@features/chat/lib/voice-samples';

let samplesRequest: Promise<Record<string, string>> | null = null;

function loadVoiceSamples(): Promise<Record<string, string>> {
  samplesRequest ??= fetch(VOICE_SAMPLE_MANIFEST_URL)
    .then((response) => (response.ok ? response.json() : null))
    .then(parseVoiceSampleManifest, () => {
      samplesRequest = null;
      return {};
    });
  return samplesRequest;
}

export function VoiceSampleButton({
  voiceUri,
  voiceName,
  compact = false,
}: {
  voiceUri: string;
  voiceName: string;
  /** Only its sign, beside a list of voices. */
  compact?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    setUrl(null);
    setPlaying(false);
    setStarting(false);
    setErrorMessage(null);
    void loadVoiceSamples().then((samples) => {
      const file = samples[voiceUri];
      if (active && file) setUrl(voiceSampleUrl(file));
    });
    return () => {
      active = false;
      const retired = audioRef.current;
      audioRef.current = null;
      if (retired) {
        retired.onended = null;
        retired.onerror = null;
        retired.pause();
      }
    };
  }, [voiceUri]);

  if (!url) return null;

  const toggle = () => {
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    const audio = audioRef.current ?? new Audio(url);
    audioRef.current = audio;
    audio.currentTime = 0;
    const isCurrent = () => audioRef.current === audio;
    audio.onended = () => {
      if (isCurrent()) setPlaying(false);
    };
    audio.onerror = () => {
      if (!isCurrent()) return;
      setPlaying(false);
      setStarting(false);
      setErrorMessage('The sample could not play. Try again later.');
    };
    setErrorMessage(null);
    setStarting(true);
    void audio.play().then(
      () => {
        if (!isCurrent()) return;
        setStarting(false);
        setPlaying(true);
      },
      () => {
        if (!isCurrent()) return;
        setStarting(false);
        setPlaying(false);
        setErrorMessage('The sample could not play. Try again later.');
      },
    );
  };

  return (
    <div className={compact ? 'shrink-0' : 'mx-auto flex flex-col items-center gap-1'}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={playing}
        aria-busy={starting}
        aria-label={playing ? `Stop the ${voiceName} sample` : `Play a sample of ${voiceName}`}
        data-testid="voice-sample-toggle"
        className={cn(
          'inline-flex items-center justify-center gap-1.5 rounded-md border text-sm font-medium text-[var(--chat-text-secondary)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          compact
            ? 'h-8 w-8 border-border pointer-coarse:h-11 pointer-coarse:w-11'
            : 'min-h-11 border-[var(--chat-border-strong)] px-4 py-2',
        )}
      >
        {playing ? (
          <Square className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Volume2 className="h-4 w-4" aria-hidden="true" />
        )}
        {compact ? null : playing ? 'Stop' : 'Play sample'}
      </button>
      {errorMessage ? (
        <p
          role="status"
          className={cn('text-xs text-[var(--chat-text-secondary)]', compact && 'sr-only')}
        >
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
