'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type HostQuickWritePanel,
  type QuickWriteAppKind,
  type QuickWriteDeviceSpeech,
  type QuickWriteLayout,
  type QuickWriteMode,
  type QuickWritePanelRequest,
  type QuickWriteResult,
} from '@agiworkforce/local-runtime-contract';
import { createWaveform, pushWaveformSample } from '@features/chat/lib/dictation-machine';
import { useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import { createRequestAuthority, type RequestAuthority } from '@/lib/identity/request-authority';
import { useSessionSnapshot } from '@/lib/identity/useSessionSnapshot';
import { toUserMessage } from '@/lib/user-error-message';
import { useDesktopHost } from '../lib/host';
import type { QuickWriteRequest } from '@agiworkforce/cloud-contracts';
import { askQuickWrite } from '../lib/quick-write-api';
import {
  closeMicrophone,
  openMicrophone,
  speechLevel,
  tapSpeech,
  type SpeechTap,
} from '../lib/quick-write-audio';
import {
  goesStraightIn,
  heldBackNote,
  outcomeMessage,
  spellSavedWords,
  type QuickWriteDraft,
  type QuickWriteView,
} from '../lib/quick-write-view';

type BeginRequest = Extract<QuickWritePanelRequest, { kind: 'begin' }>;

/** People let go on their last word; this keeps the end of it. */
const RELEASE_TAIL_MS = 200;
const SAID_MS = 2_600;
/** "Yes, thanks" needs no model to tidy it. */
const FEWEST_WORDS_TO_CLEAN = 4;

const NOTHING_HEARD = 'Nothing was heard.';
const SIGNED_OUT = 'Sign in to the app to use Quick Write.';
const LANGUAGE_NOT_READY =
  'This Mac cannot recognise that language yet. Choose another in Settings, Desktop app, Quick Write.';
const MICROPHONE_FAILED = 'The microphone could not be started.';
const MICROPHONE_REFUSED =
  'Microphone access is off for this app. Turn it on in System Settings, Privacy & Security.';
const SPEECH_FAILED = 'That could not be turned into text.';
const TYPED_AS_SPOKEN = 'Written as you said it. Clean-up did not work this time.';

interface Run {
  request: BeginRequest;
  mode: QuickWriteMode;
  appKind: QuickWriteAppKind;
  typesHere: boolean;
  authority: RequestAuthority;
  engine: 'device' | 'cloud';
  stream: MediaStream | null;
  tap: SpeechTap | null;
  listening: boolean;
  started: Promise<boolean>;
  /** Ends the clean-up early and keeps the words as they were said. */
  skipCleaning: AbortController | null;
  again: (() => void) | null;
}

function microphoneMessage(error: unknown): string {
  const refused = error instanceof DOMException && error.name === 'NotAllowedError';
  return refused ? MICROPHONE_REFUSED : MICROPHONE_FAILED;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * What the Quick Write panel does between a key going down and its text being
 * handed to the shell. The shell decides where the text goes; this records,
 * asks the server, and keeps the words when something fails.
 */
export function useQuickWrite() {
  const panel: HostQuickWritePanel | undefined = useDesktopHost()?.quickWritePanel;
  const captureSession = useSessionSnapshot();
  const [view, setView] = useState<QuickWriteView>({ at: 'idle' });
  const [bars, setBars] = useState(createWaveform);
  const run = useRef<Run | null>(null);
  const speech = useRef<{ language: string; status: QuickWriteDeviceSpeech } | null>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (current: Run, next: QuickWriteView, layout: QuickWriteLayout) => {
      if (run.current !== current) return;
      setView(next);
      panel?.setLayout(current.request.id, layout);
    },
    [panel],
  );

  const stopSound = useCallback((current: Run) => {
    current.tap?.stop();
    current.tap = null;
    closeMicrophone(current.stream);
    current.stream = null;
  }, []);

  const drop = useCallback(
    (current: Run) => {
      stopSound(current);
      current.skipCleaning?.abort();
      if (current.engine === 'cloud') {
        useVoiceInputStore.getState().cancelListening(current.authority);
      }
      current.authority.retire();
      if (run.current !== current) return;
      run.current = null;
      setView({ at: 'idle' });
      setBars(createWaveform());
    },
    [stopSound],
  );

  const close = useCallback(
    (current: Run) => {
      const { id } = current.request;
      drop(current);
      panel?.close(id);
    },
    [drop, panel],
  );

  const say = useCallback(
    (current: Run, message: string) => {
      show(current, { at: 'said', message }, 'bar');
      closing.current = setTimeout(() => {
        if (run.current === current) close(current);
      }, SAID_MS);
    },
    [close, show],
  );

  const fail = useCallback(
    (current: Run, message: string, again: (() => void) | null = null) => {
      current.again = again;
      show(current, { at: 'failed', message, retry: again !== null }, 'bar');
    },
    [show],
  );

  const deliver = useCallback(
    async (current: Run, result: QuickWriteResult, note: string | null = null) => {
      if (!panel) return;
      try {
        const outcome = await panel.insert(current.request.id, result);
        if (run.current !== current) return;
        if (outcome.where === 'refused') {
          const draft: QuickWriteDraft = {
            text: result.text,
            isAnswer: false,
            asked: result.asked,
            source: '',
            note: heldBackNote(outcome.reason),
            canInsert: outcome.reason !== 'code-lines',
          };
          show(current, { at: 'draft', draft }, 'card');
          return;
        }
        const message = outcomeMessage(outcome, current.request.appName) ?? note;
        if (message === null) close(current);
        else say(current, message);
      } catch (error) {
        fail(current, toUserMessage(error, SPEECH_FAILED));
      }
    },
    [close, fail, panel, say, show],
  );

  const requestFor = useCallback(
    (current: Run, task: QuickWriteRequest['task'], text: string): QuickWriteRequest => ({
      task,
      text,
      selection: '',
      previous: '',
      windowText: '',
      mayAskForWindow: false,
      appKind: current.appKind,
      words: current.request.words,
      language: useVoiceInputStore.getState().language,
      model: '',
    }),
    [],
  );

  const dictated = useCallback(
    async (current: Run, words: string) => {
      const raw: QuickWriteResult = {
        kind: 'dictation',
        text: words,
        asked: words,
        source: '',
        byModel: false,
      };
      if (!current.request.cleanUp || words.split(/\s+/u).length < FEWEST_WORDS_TO_CLEAN) {
        await deliver(current, raw);
        return;
      }
      const skip = new AbortController();
      current.skipCleaning = skip;
      show(current, { at: 'working', doing: 'cleaning' }, 'bar');
      const skipped = new Promise<null>((resolve) => {
        skip.signal.addEventListener('abort', () => resolve(null), { once: true });
      });
      try {
        const { model } = (await panel?.context(current.request.id)) ?? { model: '' };
        const answer = await Promise.race([
          askQuickWrite(current.authority, { ...requestFor(current, 'clean', words), model }),
          skipped,
        ]);
        if (run.current !== current) return;
        current.skipCleaning = null;
        const cleaned = answer?.outcome === 'text' ? answer.text : null;
        await deliver(current, cleaned === null ? raw : { ...raw, text: cleaned, byModel: true });
      } catch {
        if (run.current !== current) return;
        current.skipCleaning = null;
        await deliver(current, raw, TYPED_AS_SPOKEN);
      }
    },
    [deliver, panel, requestFor, show],
  );

  const write = useCallback(
    async (current: Run, instruction: string) => {
      if (!panel) return;
      const { id } = current.request;
      show(current, { at: 'working', doing: 'writing' }, 'bar');
      try {
        const context = await panel.context(id);
        const asked: QuickWriteRequest = {
          ...requestFor(current, 'write', instruction),
          selection: context.selection,
          previous: context.previous,
          model: context.model,
          mayAskForWindow: context.selection === '',
        };
        let answer = await askQuickWrite(current.authority, asked);
        if (run.current !== current) return;
        if (answer.outcome === 'needs-window') {
          const reading = await panel.readWindow(id);
          if (run.current !== current) return;
          answer = await askQuickWrite(current.authority, {
            ...asked,
            mayAskForWindow: false,
            windowText: reading.state === 'allowed' ? reading.text : '',
          });
          if (run.current !== current) return;
        }
        if (answer.outcome !== 'text') throw new Error(SPEECH_FAILED);
        const { text, use } = answer;
        const source = use === 'replace' ? context.selection : '';
        if (use !== 'answer' && current.typesHere && goesStraightIn(text)) {
          await deliver(current, {
            kind: 'request',
            text,
            asked: instruction,
            source,
            byModel: true,
          });
          return;
        }
        const draft: QuickWriteDraft = {
          text,
          isAnswer: use === 'answer',
          asked: instruction,
          source,
          note:
            use === 'replace' && context.selectionCut
              ? 'Only the first part of the selection was read.'
              : null,
          canInsert: current.typesHere,
        };
        current.again = () => void write(current, instruction);
        show(current, { at: 'draft', draft }, 'card');
      } catch (error) {
        if (run.current !== current) return;
        fail(current, toUserMessage(error, SPEECH_FAILED), () => void write(current, instruction));
      }
    },
    [deliver, fail, panel, requestFor, show],
  );

  const heard = useCallback(
    async (current: Run, transcript: string) => {
      const words = spellSavedWords(transcript.trim(), current.request.words);
      if (words === '') say(current, NOTHING_HEARD);
      else if (current.mode === 'dictate') await dictated(current, words);
      else await write(current, words);
    },
    [dictated, say, write],
  );

  const transcribeInCloud = useCallback(
    async (current: Run, send: () => Promise<void>) => {
      show(current, { at: 'working', doing: 'transcribing' }, 'bar');
      await send();
      if (run.current !== current) return;
      const store = useVoiceInputStore.getState();
      if (store.mode === 'error') {
        const again = store.canRetryTranscription
          ? () =>
              void transcribeInCloud(current, () =>
                useVoiceInputStore.getState().retryTranscription(current.authority),
              )
          : null;
        fail(current, store.error ?? SPEECH_FAILED, again);
        return;
      }
      await heard(current, store.transcript);
    },
    [fail, heard, show],
  );

  const listen = useCallback(
    async (current: Run, withWords: boolean): Promise<boolean> => {
      const { id } = current.request;
      const { language, microphoneId } = useVoiceInputStore.getState();
      const onDevice = current.engine === 'device';
      try {
        if (onDevice || withWords) {
          current.listening = true;
          panel?.startSpeech(id, language).catch(() => {
            current.listening = false;
          });
        }
        if (onDevice) current.stream = await openMicrophone(microphoneId);
        else {
          await useVoiceInputStore
            .getState()
            .startListening(current.authority, current.request.words);
          const store = useVoiceInputStore.getState();
          if (run.current !== current) return false;
          if (store.mode === 'error') {
            fail(current, store.error ?? MICROPHONE_FAILED);
            return false;
          }
        }
        const stream = current.stream ?? useVoiceInputStore.getState().captureStream;
        if (run.current !== current || !stream) {
          stopSound(current);
          return false;
        }
        const tap = await tapSpeech(stream, (samples) => {
          setBars((earlier) => pushWaveformSample(earlier, speechLevel(new Int16Array(samples))));
          if (current.listening) panel?.sendAudio(id, samples);
        });
        if (run.current !== current) {
          tap.stop();
          stopSound(current);
          return false;
        }
        current.tap = tap;
        return true;
      } catch (error) {
        stopSound(current);
        if (run.current === current) fail(current, microphoneMessage(error));
        return false;
      }
    },
    [fail, panel, stopSound],
  );

  const begin = useCallback(
    (request: BeginRequest) => {
      if (closing.current) clearTimeout(closing.current);
      if (run.current) drop(run.current);
      const session = captureSession();
      if (!session) {
        setView({ at: 'failed', message: SIGNED_OUT, retry: false });
        return;
      }
      const known = speech.current;
      const ready = known?.status === 'ready';
      const current: Run = {
        request,
        mode: request.mode,
        appKind: 'other',
        typesHere: true,
        authority: createRequestAuthority(session, () => run.current === current),
        engine: request.engine === 'cloud' || !ready ? 'cloud' : 'device',
        stream: null,
        tap: null,
        listening: false,
        started: Promise.resolve(false),
        skipCleaning: null,
        again: null,
      };
      run.current = current;
      setBars(createWaveform());
      if (request.mode === 'type') {
        setView({ at: 'field', appName: request.appName, hasSelection: false });
        return;
      }
      setView({ at: 'recording', mode: request.mode, heard: '' });
      if (request.engine === 'device' && !ready) {
        fail(current, LANGUAGE_NOT_READY);
        return;
      }
      current.started = listen(current, request.showWords && ready);
    },
    [captureSession, drop, fail, listen],
  );

  const finish = useCallback(
    async (current: Run) => {
      if (!(await current.started) || run.current !== current) return;
      await wait(RELEASE_TAIL_MS);
      if (run.current !== current) return;
      if (current.engine === 'cloud') {
        current.tap?.stop();
        current.tap = null;
        await transcribeInCloud(current, () =>
          useVoiceInputStore.getState().stopListening(current.authority),
        );
        return;
      }
      stopSound(current);
      show(current, { at: 'working', doing: 'transcribing' }, 'bar');
      try {
        const words = (await panel?.finishSpeech(current.request.id)) ?? '';
        if (run.current === current) await heard(current, words);
      } catch (error) {
        fail(current, toUserMessage(error, SPEECH_FAILED));
      }
    },
    [fail, heard, panel, show, stopSound, transcribeInCloud],
  );

  const checkSpeech = useCallback(async () => {
    const { language } = useVoiceInputStore.getState();
    const status = (await panel?.deviceSpeech(language).catch(() => null)) ?? 'unavailable';
    speech.current = { language, status };
  }, [panel]);

  const handle = useRef<(request: QuickWritePanelRequest) => void>(() => undefined);
  handle.current = (request) => {
    if (request.kind === 'begin') {
      begin(request);
      void checkSpeech();
      return;
    }
    const current = run.current;
    if (current?.request.id !== request.id) return;
    switch (request.kind) {
      case 'about':
        current.appKind = request.appKind;
        current.typesHere = request.typesHere;
        setView((shown) =>
          shown.at === 'field' ? { ...shown, hasSelection: request.hasSelection } : shown,
        );
        break;
      case 'mode':
        current.mode = request.mode;
        setView((shown) =>
          shown.at === 'recording' && request.mode !== 'type'
            ? { ...shown, mode: request.mode }
            : shown,
        );
        break;
      case 'heard':
        if (!current.request.showWords) break;
        setView((shown) => (shown.at === 'recording' ? { ...shown, heard: request.text } : shown));
        break;
      case 'finish':
        void finish(current);
        break;
      case 'escape':
        if (current.skipCleaning) current.skipCleaning.abort();
        else close(current);
        break;
      case 'cancel':
        drop(current);
        break;
    }
  };

  useEffect(() => {
    if (!panel) return undefined;
    const stop = panel.onRequest((request) => handle.current(request));
    void checkSpeech().finally(() => panel.ready());
    const unsubscribe = useVoiceInputStore.subscribe((state, before) => {
      if (state.language !== before.language) void checkSpeech();
    });
    return () => {
      stop();
      unsubscribe();
      if (closing.current) clearTimeout(closing.current);
      if (run.current) drop(run.current);
    };
  }, [checkSpeech, drop, panel]);

  const act = (work: (current: Run) => void) => () => {
    if (run.current) work(run.current);
  };

  return {
    available: panel !== undefined,
    view,
    bars: bars.bars,
    submit: (instruction: string) => {
      const text = instruction.trim();
      if (run.current && text !== '') void write(run.current, text);
    },
    insert: (draft: QuickWriteDraft) =>
      act((current) => {
        void deliver(current, {
          kind: 'request',
          text: draft.text,
          asked: draft.asked,
          source: draft.source,
          byModel: true,
        });
      })(),
    copy: (draft: QuickWriteDraft) =>
      act((current) => {
        panel
          ?.copy(current.request.id, {
            kind: 'request',
            text: draft.text,
            asked: draft.asked,
            source: draft.source,
            byModel: true,
          })
          .then(
            () => say(current, 'Copied.'),
            (error: unknown) => fail(current, toUserMessage(error, SPEECH_FAILED)),
          );
      })(),
    retry: act((current) => current.again?.()),
    close: act(close),
  };
}
