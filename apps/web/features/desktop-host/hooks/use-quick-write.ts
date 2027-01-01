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
import { isMicrophoneRefusal, useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import { createRequestAuthority, type RequestAuthority } from '@/lib/identity/request-authority';
import { useSessionSnapshot } from '@/lib/identity/useSessionSnapshot';
import { toUserMessage } from '@/lib/user-error-message';
import { accountIsCovered, whenAccountCovered } from '@shared/lib/account-cover';
import { SPOKEN_TURN_EVENT } from '@shared/stores/session-note';
import { useDesktopHost } from '../lib/host';
import type { QuickWriteRequest } from '@agiworkforce/cloud-contracts';
import { askQuickWrite } from '../lib/quick-write-api';
import {
  closeMicrophone,
  openMicrophone,
  prepareSpeechTap,
  speechLevel,
  tapSpeech,
  type SpeechTap,
} from '../lib/quick-write-audio';
import {
  canStillInsert,
  goesStraightIn,
  hasWords,
  heldBackNote,
  outcomeMessage,
  phaseOf,
  spellSavedWords,
  type QuickWriteDraft,
  type QuickWriteRecording,
  type QuickWriteView,
} from '../lib/quick-write-view';

type BeginRequest = Extract<QuickWritePanelRequest, { kind: 'begin' }>;

/** People let go on their last word; this keeps the end of it. */
const RELEASE_TAIL_MS = 200;
const SAID_MS = 2_600;
/** "Yes, thanks" needs no model to tidy it. */
const FEWEST_WORDS_TO_CLEAN = 4;
/** Past this a person would rather have their own words than wait for better ones. */
const CLEAN_PATIENCE_MS = 8_000;
const SILENCE_MS = 6_000;
/** Below this a microphone gives nothing but its own noise. */
const SOUND_LEVEL = 0.01;
const BUSY_NOTE_MS = 2_000;
/** A new request this soon after a draft closed is about that draft. */
const FOLLOW_UP_MS = 2_000;

const NOTHING_HEARD = 'Nothing was heard.';
const SIGNED_OUT = 'Sign in to the app to use Quick Write.';
const LANGUAGE_NOT_READY =
  'This Mac cannot recognize that language yet. Choose another in Settings, Desktop app, Quick Write.';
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
  /** The sound for the recogniser on this Mac, kept until its text has landed. */
  sound: ArrayBuffer[];
  /** A draft this request is about, still in the panel when it was made. */
  draft: string;
  /** That draft was an answer to read, so what follows it is one too. */
  aboutAnswer: boolean;
  /** Something louder than the microphone's own noise arrived. */
  heardSound: boolean;
  finishing: boolean;
  dropped: boolean;
}

function microphoneMessage(error: unknown): string {
  return isMicrophoneRefusal(error) ? MICROPHONE_REFUSED : MICROPHONE_FAILED;
}

/** The views another press cannot take the place of. */
function isBusy(
  view: QuickWriteView,
): view is Extract<QuickWriteView, { at: 'working' | 'draft' | 'failed' }> {
  return view.at === 'working' || view.at === 'draft' || view.at === 'failed';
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
  const shown = useRef<QuickWriteView>(view);
  shown.current = view;
  /** A press this page could not take, whose panel still has to be closed. */
  const orphan = useRef<number | null>(null);
  const lastDraft = useRef<{ text: string; isAnswer: boolean; at: number } | null>(null);

  /** A dictation that is being tidied behind the next one shows nothing. */
  const show = useCallback(
    (current: Run, next: QuickWriteView, layout: QuickWriteLayout) => {
      if (run.current !== current) return;
      setView(next);
      panel?.setPhase(current.request.id, phaseOf(next));
      panel?.setLayout(current.request.id, layout);
    },
    [panel],
  );

  const recording = useCallback((current: Run, change: Partial<QuickWriteRecording>) => {
    if (run.current !== current) return;
    setView((before) => (before.at === 'recording' ? { ...before, ...change } : before));
  }, []);

  const stopSound = useCallback((current: Run) => {
    current.tap?.stop();
    current.tap = null;
    closeMicrophone(current.stream);
    current.stream = null;
  }, []);

  const drop = useCallback(
    (current: Run) => {
      current.dropped = true;
      current.sound = [];
      stopSound(current);
      current.skipCleaning?.abort();
      if (current.engine === 'cloud') {
        useVoiceInputStore.getState().cancelListening(current.authority);
      }
      current.authority.retire();
      if (run.current !== current) return;
      if (shown.current.at === 'draft') {
        const { text, isAnswer } = shown.current.draft;
        lastDraft.current = { text, isAnswer, at: Date.now() };
      }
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
      lastDraft.current = null;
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
      const { id, appName } = current.request;
      try {
        const outcome = await panel.insert(id, result);
        if (current.dropped) return;
        if (run.current !== current) {
          // Nobody can look at a draft while they are already speaking again.
          if (outcome.where === 'refused') await panel.copy(id, result);
          close(current);
          return;
        }
        if (outcome.where === 'refused') {
          const draft: QuickWriteDraft = {
            kind: result.kind,
            text: result.text,
            isAnswer: false,
            asked: result.asked,
            source: '',
            note: heldBackNote(outcome.reason),
            canInsert: canStillInsert(outcome.reason),
            canRetry: current.again !== null,
          };
          show(current, { at: 'draft', draft }, 'card');
          return;
        }
        const message = outcomeMessage(outcome, appName) ?? note;
        if (message === null) close(current);
        else say(current, message);
      } catch (error) {
        if (run.current === current) fail(current, toUserMessage(error, SPEECH_FAILED));
        else if (!current.dropped) close(current);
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
      };
      if (!current.request.cleanUp || !hasWords(words, FEWEST_WORDS_TO_CLEAN)) {
        await deliver(current, raw);
        return;
      }
      const skip = new AbortController();
      current.skipCleaning = skip;
      show(current, { at: 'working', doing: 'cleaning' }, 'bar');
      const skipped = new Promise<null>((resolve) => {
        skip.signal.addEventListener('abort', () => resolve(null), { once: true });
      });
      let patience: ReturnType<typeof setTimeout> | undefined;
      const tooSlow = new Promise<never>((_resolve, reject) => {
        patience = setTimeout(() => reject(new Error('slow')), CLEAN_PATIENCE_MS);
      });
      try {
        const { model } = (await panel?.context(current.request.id)) ?? { model: '' };
        const answer = await Promise.race([
          askQuickWrite(current.authority, { ...requestFor(current, 'clean', words), model }),
          skipped,
          tooSlow,
        ]);
        if (current.dropped) return;
        current.skipCleaning = null;
        const cleaned = answer?.outcome === 'text' ? answer.text : null;
        await deliver(current, cleaned === null ? raw : { ...raw, text: cleaned });
      } catch {
        if (current.dropped) return;
        current.skipCleaning = null;
        await deliver(current, raw, TYPED_AS_SPOKEN);
      } finally {
        clearTimeout(patience);
      }
    },
    [deliver, panel, requestFor, show],
  );

  const write = useCallback(
    async (current: Run, instruction: string) => {
      if (!panel) return;
      const { id } = current.request;
      current.again = () => void write(current, instruction);
      show(current, { at: 'working', doing: 'writing' }, 'bar');
      try {
        const context = await panel.context(id);
        // "Make it shorter" over a draft is about the draft, and its text still
        // goes where the draft would have gone.
        const selection = current.draft || context.selection;
        const asked: QuickWriteRequest = {
          ...requestFor(current, 'write', instruction),
          selection,
          previous: current.draft ? '' : context.previous,
          model: context.model,
          mayAskForWindow: selection === '',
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
        const { text } = answer;
        const use = current.aboutAnswer ? 'answer' : answer.use;
        const source = use === 'replace' ? context.selection : '';
        const cut = source !== '' && context.selectionCut;
        if (use !== 'answer' && current.typesHere && !cut && goesStraightIn(text)) {
          await deliver(current, { kind: 'request', text, asked: instruction, source });
          return;
        }
        const draft: QuickWriteDraft = {
          kind: 'request',
          text,
          isAnswer: use === 'answer',
          asked: instruction,
          source,
          note: cut ? heldBackNote('selection-cut') : null,
          canInsert: current.typesHere && !cut,
          canRetry: !cut,
        };
        show(current, { at: 'draft', draft }, 'card');
      } catch (error) {
        if (run.current !== current) return;
        fail(current, toUserMessage(error, SPEECH_FAILED), current.again);
      }
    },
    [deliver, fail, panel, requestFor, show],
  );

  const heard = useCallback(
    async (current: Run, transcript: string) => {
      const said = transcript.trim();
      const words = spellSavedWords(said, current.request.words);
      // Given near silence, a recogniser hands back the words it was told to expect.
      const isWordList =
        current.request.words.length > 1 && said === current.request.words.join(', ');
      if (words === '' || isWordList) say(current, NOTHING_HEARD);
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

  /** Hears the same sound again, for a recogniser that failed the first time. */
  const relisten = useCallback(
    async (current: Run) => {
      if (!panel) return;
      const { id } = current.request;
      show(current, { at: 'working', doing: 'transcribing' }, 'bar');
      try {
        await panel.startSpeech(id, useVoiceInputStore.getState().language);
        for (const samples of current.sound) panel.sendAudio(id, samples);
        const words = await panel.finishSpeech(id);
        if (!current.dropped) await heard(current, words);
      } catch (error) {
        fail(current, toUserMessage(error, SPEECH_FAILED), () => void relisten(current));
      }
    },
    [fail, heard, panel, show],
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
            const message = store.microphoneRefused ? MICROPHONE_REFUSED : store.error;
            fail(current, message ?? MICROPHONE_FAILED);
            return false;
          }
        }
        const stream = current.stream ?? useVoiceInputStore.getState().captureStream;
        if (run.current !== current || !stream) {
          stopSound(current);
          return false;
        }
        const microphone = stream.getAudioTracks()[0];
        const name = microphone?.label || 'the microphone';
        // Unplugged or taken away: what was heard until then is still worth having.
        microphone?.addEventListener('ended', () => void finishRef.current(current), {
          once: true,
        });
        let quietSince = Date.now();
        const tap = await tapSpeech(stream, (samples) => {
          const level = speechLevel(new Int16Array(samples));
          setBars((earlier) => pushWaveformSample(earlier, level));
          if (level > SOUND_LEVEL) {
            quietSince = Date.now();
            current.heardSound = true;
          }
          recording(current, {
            live: true,
            silent: Date.now() - quietSince > SILENCE_MS ? name : null,
          });
          if (!onDevice && !current.listening) return;
          if (onDevice) current.sound.push(samples);
          if (current.listening) panel?.sendAudio(id, samples);
        }).catch((error: unknown) => {
          // The recorder for the server works without this; only the bars are lost.
          if (onDevice) throw error;
          current.heardSound = true;
          recording(current, { live: true });
          return null;
        });
        if (run.current !== current) {
          tap?.stop();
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
    [fail, panel, recording, stopSound],
  );

  const begin = useCallback(
    (request: BeginRequest) => {
      if (closing.current) clearTimeout(closing.current);
      const earlier = run.current;
      const tidying = shown.current.at === 'working' && shown.current.doing === 'cleaning';
      // A dictation that is being tidied goes on by itself, unseen.
      if (earlier && !tidying) drop(earlier);
      run.current = null;
      window.dispatchEvent(new Event(SPOKEN_TURN_EVENT));
      if (accountIsCovered()) {
        setView({ at: 'idle' });
        panel?.close(request.id);
        return;
      }
      const session = captureSession();
      if (!session) {
        setView({ at: 'failed', message: SIGNED_OUT, retry: false });
        orphan.current = request.id;
        panel?.setPhase(request.id, 'resting');
        closing.current = setTimeout(() => {
          setView({ at: 'idle' });
          panel?.close(request.id);
        }, SAID_MS);
        return;
      }
      const draft = lastDraft.current;
      lastDraft.current = null;
      const followsDraft =
        request.mode === 'speak' && draft !== null && Date.now() - draft.at < FOLLOW_UP_MS;
      const known = speech.current;
      const { language } = useVoiceInputStore.getState();
      const ready = known?.status === 'ready' && known.language === language;
      const current: Run = {
        request,
        mode: request.mode,
        appKind: 'other',
        typesHere: true,
        authority: createRequestAuthority(session, () => !current.dropped),
        engine: request.engine === 'cloud' || !ready ? 'cloud' : 'device',
        stream: null,
        tap: null,
        listening: false,
        started: Promise.resolve(false),
        skipCleaning: null,
        again: null,
        sound: [],
        draft: followsDraft ? draft.text : '',
        aboutAnswer: followsDraft && draft.isAnswer,
        heardSound: false,
        finishing: false,
        dropped: false,
      };
      run.current = current;
      setBars(createWaveform());
      if (request.mode === 'type') {
        setView({ at: 'field', appName: request.appName, hasSelection: false });
        return;
      }
      setView({
        at: 'recording',
        mode: request.mode,
        heard: '',
        handsFree: request.handsFree,
        live: false,
        silent: null,
        secondsLeft: null,
      });
      if (request.engine === 'device' && !ready) {
        fail(current, LANGUAGE_NOT_READY);
        return;
      }
      current.started = listen(current, request.showWords && ready);
    },
    [captureSession, drop, fail, listen, panel],
  );

  const finish = useCallback(
    async (current: Run) => {
      // The key can come up after the microphone went away and finished it already.
      if (current.finishing) return;
      current.finishing = true;
      if (!(await current.started) || run.current !== current) return;
      await wait(RELEASE_TAIL_MS);
      if (run.current !== current) return;
      if (current.engine === 'cloud') {
        current.tap?.stop();
        current.tap = null;
        if (!current.heardSound) {
          // A model given silence answers with a phrase nobody said.
          useVoiceInputStore.getState().cancelListening(current.authority);
          say(current, NOTHING_HEARD);
          return;
        }
        await transcribeInCloud(current, () =>
          useVoiceInputStore.getState().stopListening(current.authority),
        );
        return;
      }
      stopSound(current);
      show(current, { at: 'working', doing: 'transcribing' }, 'bar');
      try {
        const words = (await panel?.finishSpeech(current.request.id)) ?? '';
        if (!current.dropped) await heard(current, words);
      } catch (error) {
        const again = current.sound.length > 0 ? () => void relisten(current) : null;
        fail(current, toUserMessage(error, SPEECH_FAILED), again);
      }
    },
    [fail, heard, panel, relisten, say, show, stopSound, transcribeInCloud],
  );
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const checkSpeech = useCallback(async () => {
    const { language } = useVoiceInputStore.getState();
    const status = (await panel?.deviceSpeech(language).catch(() => null)) ?? 'unavailable';
    // A slow answer about a language chosen before must not replace a newer one.
    if (language !== useVoiceInputStore.getState().language) return;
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
    if (current?.request.id !== request.id) {
      // A press this page knows nothing about must not hold the Escape key.
      if (request.kind === 'escape') panel?.close(request.id);
      return;
    }
    switch (request.kind) {
      case 'about':
        current.appKind = request.appKind;
        current.typesHere = request.typesHere;
        setView((before) =>
          before.at === 'field' ? { ...before, hasSelection: request.hasSelection } : before,
        );
        break;
      case 'mode':
        current.mode = request.mode;
        if (request.mode !== 'type') recording(current, { mode: request.mode });
        break;
      case 'heard':
        if (current.request.showWords) recording(current, { heard: request.text });
        break;
      case 'limit':
        recording(current, { secondsLeft: request.seconds });
        break;
      case 'busy':
        setView((before) => (isBusy(before) ? { ...before, waited: true } : before));
        setTimeout(() => {
          setView((before) => (isBusy(before) ? { ...before, waited: false } : before));
        }, BUSY_NOTE_MS);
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
    prepareSpeechTap().catch(() => undefined);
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

  useEffect(
    () =>
      whenAccountCovered(() => {
        lastDraft.current = null;
        if (run.current) close(run.current);
      }),
    [close],
  );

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
          kind: draft.kind,
          text: draft.text,
          asked: draft.asked,
          source: draft.source,
        });
      })(),
    copy: (draft: QuickWriteDraft) =>
      act((current) => {
        panel
          ?.copy(current.request.id, {
            kind: draft.kind,
            text: draft.text,
            asked: draft.asked,
            source: draft.source,
          })
          .then(
            () => say(current, 'Copied.'),
            (error: unknown) => fail(current, toUserMessage(error, SPEECH_FAILED)),
          );
      })(),
    retry: act((current) => current.again?.()),
    close: () => {
      if (run.current) close(run.current);
      else if (orphan.current !== null) panel?.close(orphan.current);
    },
  };
}
