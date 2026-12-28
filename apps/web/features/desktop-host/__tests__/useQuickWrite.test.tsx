import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuickWriteEngine } from '@agiworkforce/local-runtime-contract';
import { useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import { ACCOUNT_COVERED_ATTRIBUTE } from '@shared/lib/account-cover';
import { SPOKEN_TURN_EVENT } from '@shared/stores/session-note';
import {
  CLEANED,
  SILENT,
  SPOKEN,
  installPanel,
  microphone,
  removePanel,
  server,
  sound,
  type FakePanel,
} from './quick-write-harness';

const session = vi.hoisted(() => ({ signedIn: true }));
type SessionSnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<SessionSnapshotModule>()),
  useSessionSnapshot: () => () =>
    session.signedIn
      ? {
          userId: 'user-a',
          sessionId: 'session-a',
          isCurrent: () => true,
          getToken: async () => 'session-token',
        }
      : null,
}));

const { QuickWritePanel, QUICK_WRITE_COPY } = await import('../components/QuickWritePanel');

const never = () => new Promise<never>(() => undefined);
const ENGINES: QuickWriteEngine[] = ['device', 'cloud'];
let panel: FakePanel;
let user: ReturnType<typeof userEvent.setup>;

async function open() {
  const view = render(<QuickWritePanel />);
  await waitFor(() => expect(panel.ready).toHaveBeenCalled());
  return view;
}

/** Presses, says something and lets go. */
async function speak(change: Parameters<FakePanel['begin']>[0] = {}) {
  await panel.begin(change);
  await sound();
  await panel.ask({ kind: 'finish', id: change.id ?? 1 });
}

const pass = (milliseconds: number) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(milliseconds)));
const inserted = (id = 1) =>
  waitFor(() => {
    const call = panel.insert.mock.calls.find(([press]) => press === id);
    expect(call).toBeDefined();
    return call?.[1];
  });
const retry = () => user.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.retry }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  user = userEvent.setup({ advanceTimers: (delay) => vi.advanceTimersByTime(delay) });
  session.signedIn = true;
  panel = installPanel();
});

afterEach(() => {
  vi.useRealTimers();
  removePanel();
});

describe('while it listens', () => {
  it.each(ENGINES)('says Starting until sound arrives, on %s', async (engine) => {
    await open();
    await panel.begin({ engine });
    await waitFor(() => expect(microphone.taps).toHaveLength(1));
    expect(screen.getByText(QUICK_WRITE_COPY.starting)).toBeInTheDocument();

    await sound(SILENT);
    expect(screen.getByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();
    expect(screen.queryByText(QUICK_WRITE_COPY.starting)).toBeNull();
  });

  it('names a microphone that gives no sound for six seconds, until it does', async () => {
    await open();
    await panel.begin();
    await sound(SILENT);
    await pass(4_000);
    await sound(SILENT);
    expect(screen.getByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();

    await pass(2_500);
    await sound(SILENT);
    expect(screen.getByText('No sound from Desk microphone.')).toBeInTheDocument();

    await sound();
    expect(screen.getByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();
  });

  it.each([
    ['dictate', QUICK_WRITE_COPY.dictating],
    ['speak', QUICK_WRITE_COPY.speaking],
  ] as const)('says how to finish only when no key is held, for %s', async (mode, label) => {
    await open();
    await panel.begin({ mode });
    await sound();
    expect(screen.getByText(label)).toBeInTheDocument();
    await panel.ask({ kind: 'cancel', id: 1 });

    await panel.begin({ id: 2, mode, handsFree: true });
    await sound(undefined, 2);
    expect(screen.getByText(`${label}. ${QUICK_WRITE_COPY.handsFree}`)).toBeInTheDocument();
  });

  it('says when a minute is left', async () => {
    await open();
    await panel.begin();
    await sound();
    expect(screen.queryByText(QUICK_WRITE_COPY.limit)).toBeNull();
    await panel.ask({ kind: 'limit', id: 1, seconds: 60 });
    expect(screen.getByRole('status')).toHaveTextContent(QUICK_WRITE_COPY.limit);
  });

  it('finishes with what was heard when the microphone goes away', async () => {
    await open();
    await panel.begin({ engine: 'device', cleanUp: false });
    await sound();
    await act(async () => microphone.tracks[0]?.unplug());
    expect(await inserted()).toMatchObject({ kind: 'dictation', text: SPOKEN });
  });
});

describe('the inactivity limit', () => {
  const cover = () =>
    act(async () => void document.documentElement.toggleAttribute(ACCOUNT_COVERED_ATTRIBUTE, true));

  afterEach(() => document.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE));

  it('counts every press as use, because nothing on the page is touched', async () => {
    const used = vi.fn();
    window.addEventListener(SPOKEN_TURN_EVENT, used);
    await open();
    expect(used).not.toHaveBeenCalled();
    await speak();
    await inserted();
    window.removeEventListener(SPOKEN_TURN_EVENT, used);
    expect(used).toHaveBeenCalledOnce();
  });

  it.each(ENGINES)('ends a recording that it interrupts, on %s', async (engine) => {
    await open();
    await panel.begin({ engine });
    await sound();
    await cover();

    expect(microphone.tracks.every((track) => track.stopped)).toBe(true);
    expect(panel.close).toHaveBeenCalledExactlyOnceWith(1);
    await panel.ask({ kind: 'finish', id: 1 });
    await pass(1_000);
    expect(panel.insert).not.toHaveBeenCalled();
    expect(server.transcribe).not.toHaveBeenCalled();
  });

  it('starts nothing once the account is hidden', async () => {
    await open();
    await cover();
    await panel.begin();
    await pass(1_000);

    expect(microphone.open).not.toHaveBeenCalled();
    expect(panel.close).toHaveBeenCalledExactlyOnceWith(1);
  });
});

describe.each(ENGINES)('a microphone unplugged before the key comes up, on %s', (engine) => {
  it('finishes once', async () => {
    let write: () => void = () => undefined;
    const written = new Promise<void>((resolve) => (write = resolve));
    server.transcribe.mockImplementation(async () => {
      await written;
      return server.answer({ text: SPOKEN });
    });
    const recognise = panel.finishSpeech.getMockImplementation();
    panel.finishSpeech.mockImplementation(async (id) => {
      const words = await recognise!(id);
      await written;
      return words;
    });
    await open();
    await panel.begin({ engine, cleanUp: false });
    await sound();
    await act(async () => microphone.tracks[0]?.unplug());
    await screen.findByText('Writing down what you said');

    await panel.ask({ kind: 'finish', id: 1 });
    await pass(1_000);
    expect(screen.getByText('Writing down what you said')).toBeInTheDocument();
    await act(async () => write());
    expect(await inserted()).toMatchObject({ text: SPOKEN });
    expect(panel.insert).toHaveBeenCalledOnce();
  });
});

describe('a microphone that cannot be used', () => {
  const refuse = (name: string) => microphone.open.mockRejectedValue(new DOMException('no', name));

  it.each(ENGINES)('says where to allow it, on %s', async (engine) => {
    refuse('NotAllowedError');
    await open();
    await panel.begin({ engine });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Microphone access is off for this app. Turn it on in System Settings, Privacy & Security.',
    );
    expect(screen.queryByRole('button', { name: QUICK_WRITE_COPY.retry })).toBeNull();
  });

  it.each([
    ['device', 'The microphone could not be started.'],
    ['cloud', /^Your microphone is busy or unavailable\./u],
  ] as const)('does not blame a permission for one that is busy, on %s', async (engine, words) => {
    refuse('NotReadableError');
    await open();
    await panel.begin({ engine });
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
  });

  it('still sends the recording when only the sound meter fails', async () => {
    microphone.meterFails = true;
    await open();
    await panel.begin({ engine: 'cloud', cleanUp: false });
    expect(await screen.findByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();
    await panel.ask({ kind: 'finish', id: 1 });
    expect(await inserted()).toMatchObject({ text: SPOKEN });
    expect(server.transcribe).toHaveBeenCalledOnce();
  });

  it('says so on this Mac, whose recogniser gets its sound from that meter', async () => {
    microphone.meterFails = true;
    await open();
    await panel.begin({ engine: 'device' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The microphone could not be started.',
    );
    expect(microphone.tracks[0]?.stopped).toBe(true);
  });
});

describe('what was heard', () => {
  it('does not send a silent recording to the server', async () => {
    await open();
    await panel.begin({ engine: 'cloud' });
    await sound(SILENT);
    await panel.ask({ kind: 'finish', id: 1 });
    expect(await screen.findByText('Nothing was heard.')).toBeInTheDocument();
    expect(server.transcribe).not.toHaveBeenCalled();
    expect(microphone.tracks[0]?.stopped).toBe(true);
    await pass(2_600);
    expect(panel.close).toHaveBeenCalledWith(1);
  });

  it('takes the saved words handed back as a list for silence', async () => {
    const words = ['Ada Lovelace', 'Example'];
    server.hears(words.join(', '));
    await open();
    await speak({ engine: 'cloud', words });
    expect(await screen.findByText('Nothing was heard.')).toBeInTheDocument();
    expect(server.transcribe.mock.lastCall?.[0].getAll('keywords[]')).toEqual(words);
    expect(panel.insert).not.toHaveBeenCalled();
  });

  it('keeps a saved word that was the whole of what was said', async () => {
    server.hears('example');
    await open();
    await speak({ engine: 'cloud', words: ['Example'] });
    expect(await inserted()).toMatchObject({ text: 'Example' });
  });

  it('does not force the spelling of short words in capitals', async () => {
    panel.finishSpeech.mockResolvedValue('give it to us and tell nasa');
    await open();
    await speak({ cleanUp: false, words: ['IT', 'US', 'NASA'] });
    expect(await inserted()).toMatchObject({ text: 'give it to us and tell NASA' });
  });
});

it('lets the server listen when this Mac cannot, and only when that is allowed', async () => {
  panel.deviceSpeech.mockResolvedValue('unavailable');
  await open();
  await speak({ cleanUp: false });
  expect(await inserted()).toMatchObject({ text: SPOKEN });
  expect(server.transcribe).toHaveBeenCalledOnce();
  expect(panel.startSpeech).not.toHaveBeenCalled();

  await panel.begin({ id: 2, engine: 'device' });
  expect(await screen.findByRole('alert')).toHaveTextContent(/cannot recognise that language/u);
  expect(server.transcribe).toHaveBeenCalledOnce();
});

describe('a recogniser on this Mac that fails', () => {
  it('hears the same sound again on request, and never sends it away', async () => {
    panel.finishSpeech.mockRejectedValueOnce(new Error('The recogniser stopped.'));
    panel.finishSpeech.mockRejectedValueOnce(new Error('The recogniser stopped.'));
    await open();
    await panel.begin({ engine: 'device', cleanUp: false });
    await sound(8_000);
    await sound(9_000);
    const first = panel.sendAudio.mock.calls.map(([, samples]) => samples);
    expect(first).toHaveLength(2);
    await panel.ask({ kind: 'finish', id: 1 });
    await screen.findByRole('alert');

    await retry();
    await screen.findByRole('alert');
    panel.sendAudio.mockClear();
    await retry();
    expect(await inserted()).toMatchObject({ text: SPOKEN });
    expect(panel.sendAudio.mock.calls).toEqual(first.map((samples) => [1, samples]));
    expect(server.transcribe).not.toHaveBeenCalled();
  });

  it('says nothing when it fails after the press was cancelled', async () => {
    let fail: (reason: Error) => void = () => undefined;
    panel.finishSpeech.mockImplementation(() => new Promise((_resolve, reject) => (fail = reject)));
    await open();
    await speak({ engine: 'device' });
    await waitFor(() => expect(panel.finishSpeech).toHaveBeenCalled());
    await panel.ask({ kind: 'cancel', id: 1 });
    await act(async () => fail(new Error('The recogniser stopped.')));
    expect(screen.getByRole('main')).toBeEmptyDOMElement();
  });

  it('keeps the sound when it did not even start', async () => {
    panel.startSpeech.mockRejectedValueOnce(new Error('The recogniser is busy.'));
    await open();
    await panel.begin({ engine: 'device', cleanUp: false });
    await sound();
    expect(panel.sendAudio).not.toHaveBeenCalled();
    await panel.ask({ kind: 'finish', id: 1 });
    await screen.findByRole('alert');
    await retry();
    expect(await inserted()).toMatchObject({ text: SPOKEN });
    expect(panel.sendAudio).toHaveBeenCalledOnce();
    expect(server.transcribe).not.toHaveBeenCalled();
  });
});

it('sends the same recording again when the server could not take it', async () => {
  server.transcribe.mockResolvedValueOnce(server.answer({}, 503));
  await open();
  await speak({ engine: 'cloud', cleanUp: false });
  expect(await screen.findByRole('alert')).toHaveTextContent(/Transcription is unavailable/u);
  await retry();
  expect(await inserted()).toMatchObject({ text: SPOKEN });
  expect(server.transcribe).toHaveBeenCalledTimes(2);
});

describe('clean-up', () => {
  it('types the words as spoken when it takes more than eight seconds', async () => {
    server.write.mockImplementation(never);
    await open();
    await speak();
    await screen.findByText(/^Cleaning up/u);
    await pass(6_000);
    expect(panel.insert).not.toHaveBeenCalled();
    await pass(2_500);
    expect(await inserted()).toMatchObject({ text: SPOKEN });
    expect(await screen.findByText(/^Written as you said it/u)).toBeInTheDocument();
  });

  it.each([
    ['English', 'Yes, thanks.', 'Yes, the launch moves.'],
    ['Japanese', 'はい、元気です。', '会議は木曜日に変わります。'],
    ['Thai', 'ขอบคุณครับ', 'เราเลื่อนการประชุมไปวันพฤหัสบดี'],
  ])('is left out for a few words of %s, and only then', async (_language, few, more) => {
    panel.finishSpeech.mockResolvedValueOnce(few).mockResolvedValueOnce(more);
    await open();
    await speak();
    expect(await inserted(1)).toMatchObject({ text: few });
    expect(server.write).not.toHaveBeenCalled();

    await speak({ id: 2 });
    expect(await inserted(2)).toMatchObject({ text: CLEANED });
    expect(server.asked()).toMatchObject({ task: 'clean', text: more });
  });
});

describe('Escape', () => {
  const closed = async () => {
    await panel.ask({ kind: 'escape', id: 1 });
    expect(panel.close).toHaveBeenCalledExactlyOnceWith(1);
    await pass(9_000);
    expect(panel.insert).not.toHaveBeenCalled();
    expect(screen.getByRole('main')).toBeEmptyDOMElement();
  };

  it('ends a recording', async () => {
    await open();
    await panel.begin();
    await sound();
    await closed();
    expect(microphone.tracks[0]?.stopped).toBe(true);
  });

  it('ends a typed request', async () => {
    await open();
    await panel.begin({ mode: 'type' });
    await closed();
  });

  it('ends it while words are written down', async () => {
    server.transcribe.mockImplementation(never);
    await open();
    await speak({ engine: 'cloud' });
    await screen.findByText('Writing down what you said');
    await closed();
  });

  it('ends it while text is written, and stops the request', async () => {
    server.write.mockImplementation(never);
    await open();
    await speak({ mode: 'speak' });
    await waitFor(() => expect(server.write).toHaveBeenCalled());
    await closed();
    expect(server.write.mock.lastCall?.[1].aborted).toBe(true);
  });

  it('ends a note at once', async () => {
    panel.finishSpeech.mockResolvedValue('');
    await open();
    await speak({ engine: 'device' });
    await screen.findByText('Nothing was heard.');
    await closed();
  });

  it('ends a draft and a failure', async () => {
    server.writes('It means later.', 'answer');
    await open();
    await speak({ mode: 'speak' });
    await screen.findByRole('region', { name: QUICK_WRITE_COPY.answer });
    await closed();

    panel.close.mockClear();
    server.write.mockRejectedValue(new TypeError('offline'));
    await speak({ mode: 'speak' });
    await screen.findByRole('alert');
    await closed();
  });

  it('keeps the words as spoken during clean-up, without waiting for it', async () => {
    server.write.mockImplementation(never);
    await open();
    await speak();
    await screen.findByText(/^Cleaning up/u);
    await panel.ask({ kind: 'escape', id: 1 });
    expect(await inserted()).toMatchObject({ text: SPOKEN });
    expect(screen.queryByText(/^Written as you said it/u)).toBeNull();
  });

  it('closes a press this page does not know, and leaves its own alone', async () => {
    await open();
    await panel.ask({ kind: 'finish', id: 7 });
    expect(panel.close).not.toHaveBeenCalled();
    await panel.begin();
    await sound();
    await panel.ask({ kind: 'escape', id: 7 });
    expect(panel.close).toHaveBeenCalledExactlyOnceWith(7);
    expect(screen.getByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();
  });
});

describe('a second press', () => {
  async function overtake() {
    let land: (response: Response) => void = () => undefined;
    server.write.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    await open();
    await speak({ engine: 'device' });
    await screen.findByText(/^Cleaning up/u);
    expect(panel.setPhase).toHaveBeenLastCalledWith(1, 'tidying');
    await panel.begin({ id: 2, engine: 'device' });
    await sound(undefined, 2);
    panel.setLayout.mockClear();
    panel.setPhase.mockClear();
    return () =>
      act(async () =>
        land(server.answer({ outcome: 'text', use: 'insert', text: CLEANED, model: 'm' })),
      );
  }

  it('lets a dictation that is being tidied land unseen behind it', async () => {
    const land = await overtake();
    await land();
    expect(await inserted(1)).toMatchObject({ text: CLEANED });
    await waitFor(() => expect(panel.close).toHaveBeenCalledExactlyOnceWith(1));
    expect(screen.getByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();
    expect(panel.setLayout).not.toHaveBeenCalled();
    expect(panel.setPhase).not.toHaveBeenCalled();
    expect(microphone.tracks[1]?.stopped).toBe(false);

    await panel.ask({ kind: 'finish', id: 2 });
    expect(await inserted(2)).toMatchObject({ text: CLEANED });
  });

  it('leaves the clean-up of the first running when the server hears both', async () => {
    let land: (response: Response) => void = () => undefined;
    server.write.mockImplementationOnce(
      (_body, signal) =>
        new Promise((resolve, reject) => {
          land = resolve;
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
    );
    await open();
    await speak({ engine: 'cloud' });
    await screen.findByText(/^Cleaning up/u);
    await panel.begin({ id: 2, engine: 'cloud' });
    await sound(undefined, 2);
    expect(server.write.mock.lastCall?.[1].aborted).toBe(false);
    await act(async () =>
      land(server.answer({ outcome: 'text', use: 'insert', text: CLEANED, model: 'm' })),
    );
    expect(await inserted(1)).toMatchObject({ text: CLEANED });
    expect(screen.getByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();
  });

  it('hears nothing of the first when its clean-up fails', async () => {
    panel.insert.mockResolvedValueOnce({ where: 'copied', reason: 'no-field' });
    let fail: (reason: Error) => void = () => undefined;
    server.write.mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = reject)));
    await open();
    await speak({ engine: 'device' });
    await screen.findByText(/^Cleaning up/u);
    await panel.begin({ id: 2, engine: 'device' });
    await sound(undefined, 2);
    await act(async () => fail(new TypeError('offline')));
    expect(await inserted(1)).toMatchObject({ text: SPOKEN });
    await waitFor(() => expect(panel.close).toHaveBeenCalledExactlyOnceWith(1));
    expect(screen.getByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();
  });

  it('copies the first when the shell held it back, because nobody can see a draft', async () => {
    panel.insert.mockResolvedValueOnce({ where: 'refused', reason: 'unknown-lines' });
    const land = await overtake();
    await land();
    await waitFor(() =>
      expect(panel.copy).toHaveBeenCalledExactlyOnceWith(
        1,
        expect.objectContaining({ kind: 'dictation', text: CLEANED }),
      ),
    );
    expect(panel.close).toHaveBeenCalledExactlyOnceWith(1);
    expect(screen.getByText(QUICK_WRITE_COPY.dictating)).toBeInTheDocument();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('is answered in words for two seconds while text is being written', async () => {
    server.write.mockImplementation(never);
    await open();
    await speak({ mode: 'speak' });
    await waitFor(() => expect(server.write).toHaveBeenCalled());
    expect(panel.setPhase).toHaveBeenLastCalledWith(1, 'working');
    await panel.ask({ kind: 'busy', id: 1 });
    expect(screen.getByRole('status')).toHaveTextContent(QUICK_WRITE_COPY.busy);
    await pass(2_100);
    expect(screen.getByRole('status')).toHaveTextContent('Writing');
  });
});

it('keeps a failure that still holds the recording, and says so to the next press', async () => {
  server.transcribe.mockResolvedValueOnce(server.answer({}, 503));
  await open();
  await speak({ engine: 'cloud', cleanUp: false });
  const failure = await screen.findByRole('alert');
  expect(panel.setPhase).toHaveBeenLastCalledWith(1, 'working');
  await panel.ask({ kind: 'busy', id: 1 });
  expect(failure).toHaveTextContent(QUICK_WRITE_COPY.open);
  await pass(2_100);
  expect(failure).toHaveTextContent(/Transcription is unavailable/u);
  await retry();
  expect(await inserted()).toMatchObject({ text: SPOKEN });
});

describe('without a sign-in', () => {
  beforeEach(() => {
    session.signedIn = false;
  });

  it('says so, listens to nothing and closes by itself', async () => {
    await open();
    await panel.begin();
    expect(screen.getByRole('alert')).toHaveTextContent('Sign in to the app to use Quick Write.');
    expect(panel.setPhase).toHaveBeenLastCalledWith(1, 'resting');
    expect(microphone.open).not.toHaveBeenCalled();
    await pass(2_700);
    expect(panel.close).toHaveBeenCalledExactlyOnceWith(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closes at once with the X', async () => {
    await open();
    await panel.begin();
    await user.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.close }));
    expect(panel.close).toHaveBeenCalledWith(1);
  });
});

describe('what another window of the app chose', () => {
  it('is used from the next press on', async () => {
    await open();
    const { name, version } = useVoiceInputStore.persist.getOptions();
    localStorage.setItem(
      String(name),
      JSON.stringify({ state: { language: 'ja-JP', microphoneId: 'usb-1' }, version }),
    );
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'other' })));
    expect(panel.deviceSpeech).toHaveBeenCalledExactlyOnceWith('en-US');
    await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: name })));
    expect(panel.deviceSpeech).toHaveBeenLastCalledWith('ja-JP');

    await panel.begin({ engine: 'device' });
    await sound();
    expect(panel.startSpeech).toHaveBeenCalledWith(1, 'ja-JP');
    expect(microphone.open).toHaveBeenCalledWith({
      audio: expect.objectContaining({ deviceId: { ideal: 'usb-1' } }),
    });
  });
});

it('does not take the old language being ready for the new one', async () => {
  await open();
  panel.deviceSpeech.mockImplementation(never);
  await act(async () => useVoiceInputStore.getState().setLanguage('ja-JP'));
  await panel.begin({ engine: 'auto', cleanUp: false });
  await sound();
  expect(panel.startSpeech).not.toHaveBeenCalled();
  await panel.ask({ kind: 'finish', id: 1 });
  expect(await inserted()).toMatchObject({ text: SPOKEN });
  expect(server.transcribe).toHaveBeenCalledOnce();
});

it('keeps the answer about the newest language when an older one comes late', async () => {
  await open();
  const answers = new Map<string, (status: 'ready' | 'unavailable') => void>();
  panel.deviceSpeech.mockImplementation(
    (language: string) => new Promise((resolve) => answers.set(language, resolve)),
  );
  await act(async () => useVoiceInputStore.getState().setLanguage('de-DE'));
  await act(async () => useVoiceInputStore.getState().setLanguage('ja-JP'));
  await act(async () => answers.get('ja-JP')?.('ready'));
  await act(async () => answers.get('de-DE')?.('unavailable'));
  await panel.begin({ engine: 'device', cleanUp: false });
  await sound();
  expect(panel.startSpeech).toHaveBeenCalledWith(1, 'ja-JP');
});

describe.each(ENGINES)('the microphone is let go, on %s', (engine) => {
  const stopped = () => microphone.tracks.map((track) => track.stopped);

  it('after a cancel', async () => {
    await open();
    await panel.begin({ engine });
    await sound();
    expect(stopped()).toEqual([false]);
    await panel.ask({ kind: 'cancel', id: 1 });
    expect(stopped()).toEqual([true]);
    await panel.ask({ kind: 'finish', id: 1 });
    await pass(1_000);
    expect(panel.insert).not.toHaveBeenCalled();
    expect(server.transcribe).not.toHaveBeenCalled();
  });

  it('after a finish, before the text is there', async () => {
    panel.finishSpeech.mockImplementation(never);
    server.transcribe.mockImplementation(never);
    await open();
    await speak({ engine });
    await waitFor(() => expect(stopped()).toEqual([true]));
  });

  it('when the page goes away', async () => {
    const { unmount } = await open();
    await panel.begin({ engine });
    await sound();
    unmount();
    expect(stopped()).toEqual([true]);
  });

  it('when it opens only after the press was cancelled', async () => {
    let give: () => void = () => undefined;
    const late = microphone.open.getMockImplementation();
    microphone.open.mockImplementation(async (constraints) => {
      await new Promise<void>((resolve) => (give = resolve));
      return late!(constraints);
    });
    await open();
    await panel.begin({ engine });
    await panel.ask({ kind: 'cancel', id: 1 });
    await act(async () => give());
    await waitFor(() => expect(stopped()).toEqual([true]));
    expect(microphone.taps).toHaveLength(0);
  });
});
