import type { ReactNode } from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/features/site/components/SitePage', () => ({
  SitePage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

import PrivacyPage from '../page';

const WEB_DIR = path.join(__dirname, '..', '..', '..');

function read(relative: string): string {
  return readFileSync(path.join(WEB_DIR, relative), 'utf8');
}

function voiceSessionsMigration(): string {
  const dir = path.join(WEB_DIR, 'db', 'neon');
  const file = readdirSync(dir).find((name) => name.endsWith('_voice_sessions.sql'));
  if (!file) throw new Error('no voice_sessions migration found');
  return readFileSync(path.join(dir, file), 'utf8');
}

function flatCopy(): string {
  return document.body.textContent?.replace(/\s+/g, ' ') ?? '';
}

describe('/privacy discloses microphone audio', () => {
  it('names when audio is captured, where it goes, and that it is not stored', () => {
    render(<PrivacyPage />);
    const copy = flatCopy();

    expect(screen.getByText('Voice and audio')).toBeInTheDocument();
    expect(copy).toMatch(/captured only while you are dictating into the composer or holding a/);
    expect(copy).toMatch(/transcription endpoint/);
    expect(copy).toMatch(/We do not store the audio\./);
    expect(copy).toMatch(/no voiceprint, speaker identification or other biometric identifier/);
  });

  it('keeps the disclosure tied to the routes that send the audio', () => {
    const dictation = read('app/api/llm/v1/audio/transcriptions/route.ts');
    const live = read('app/api/voice/live/sessions/route.ts');
    // e7302d6bf3 moved the provider key names to the live voice provider session.
    const liveKeys = read('lib/voice/live-voice-provider-session.ts');

    expect(dictation).toContain("providerApiUrl('openai', 'audio/transcriptions')");
    expect(live).toContain('OPENAI_KEY_ENV = LIVE_VOICE_PROVIDER_KEY_ENV.openai');
    expect(liveKeys).toContain("openai: 'OPENAI_API_KEY'");
  });

  it('keeps the no-stored-audio claim tied to the session table that holds no audio', () => {
    const migration = voiceSessionsMigration();
    const table = /create table if not exists public\.voice_sessions \(([\s\S]*?)\n\);/.exec(
      migration,
    )?.[1];

    expect(
      table,
      'the voice session table is no longer declared where the claim reads it',
    ).toBeTruthy();
    expect(table).not.toMatch(/\baudio\b/i);
  });
});

describe('/privacy discloses how a breach notice would reach a reader', () => {
  it('states the procedure, the clock, and the delivery limit rather than implying email', () => {
    render(<PrivacyPage />);
    const copy = flatCopy();

    expect(screen.getByRole('heading', { name: 'Security incidents' })).toBeInTheDocument();
    expect(copy).toMatch(/72-hour clock for notifying a regulator where a law requires one/);
    expect(copy).toMatch(
      /The product sends email to one account at a time; the Resend entry on \/subprocessors lists those messages\./,
    );
    expect(copy).toMatch(
      /It has not been used in an incident or practised with real mail, so we do not promise that email reaches you\./,
    );
    expect(copy).not.toMatch(/no account-lifecycle mail/i);
    expect(copy).not.toMatch(/the only email (?:it can send|this product sends)/i);
    expect(copy).toMatch(/You get no confirmation email\. Cancellation is self-serve/);
    expect(copy).toMatch(
      /as an in-product message and at a dated public address, with direct email where we hold your address/,
    );
    expect(copy).toMatch(
      /Neither that in-product notice nor that public page exists as a built feature/,
    );
  });

  it('does not promise a notice the product cannot send', () => {
    render(<PrivacyPage />);
    const copy = flatCopy();

    expect(copy).not.toMatch(
      /Confirm your email first\. Sign in again and we['’]ll send you a code\./i,
    );
    expect(copy).not.toMatch(/notify you by email/i);
  });
});

describe('what /privacy says about pictures', () => {
  it('says location, camera and time details are removed before a picture leaves the device', () => {
    render(<PrivacyPage />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('AGI removes the location, camera and time details stored inside it');
    expect(text).toContain('A picture that cannot be read well enough to do this is not sent.');
  });

  it('rests on a strip that the attachment path really calls', () => {
    const attachments = read('features/chat/hooks/use-attachments.ts');
    const upload = read('features/chat/services/chat-attachment-upload.ts');
    expect(attachments).toMatch(/prepareChatAttachments?\(/);
    expect(upload).toMatch(/prepareChatAttachments\(/);
    expect(read('features/chat/lib/attachment-metadata.ts')).toMatch(/stripImageMetadata/);
  });
});
