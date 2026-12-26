import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  HostQuickWritePanel,
  QuickWriteOutcome,
  QuickWritePanelRequest,
  QuickWriteResult,
} from '@agiworkforce/local-runtime-contract';
import { hostBridgeStub } from '@/test/host-bridge-stub';

vi.mock('@/lib/identity/useSessionSnapshot', () => ({
  useSessionSnapshot: () => () => ({
    userId: 'user-a',
    sessionId: 'session-a',
    isCurrent: () => true,
    getToken: async () => 'session-token',
  }),
}));

const microphone = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
const audio = vi.hoisted(() => ({
  openMicrophone: vi.fn(),
  tapSpeech: vi.fn(),
  stopTap: vi.fn(),
}));
vi.mock('../lib/quick-write-audio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/quick-write-audio')>()),
  openMicrophone: audio.openMicrophone,
  tapSpeech: audio.tapSpeech,
}));

const { QuickWritePanel, QUICK_WRITE_COPY } = await import('../components/QuickWritePanel');

const SPOKEN = 'um so the launch moves to thursday';
const CLEANED = 'The launch moves to Thursday.';

let ask: (request: QuickWritePanelRequest) => void = () => undefined;
const panel = {
  onRequest: vi.fn((callback: (request: QuickWritePanelRequest) => void) => {
    ask = callback;
    return () => undefined;
  }),
  ready: vi.fn(),
  setLayout: vi.fn(),
  deviceSpeech: vi.fn(async () => 'ready' as const),
  startSpeech: vi.fn(async () => undefined),
  sendAudio: vi.fn(),
  finishSpeech: vi.fn(async () => SPOKEN),
  context: vi.fn(async () => ({
    selection: '',
    selectionCut: false,
    previous: '',
    model: '',
  })),
  readWindow: vi.fn(
    async (): Promise<{ state: 'allowed'; text: string } | { state: 'refused' }> => ({
      state: 'allowed',
      text: 'Can we meet Thursday?',
    }),
  ),
  insert: vi.fn(async (_id: number, _result: QuickWriteResult): Promise<QuickWriteOutcome> => ({
    where: 'typed',
  })),
  copy: vi.fn(async (): Promise<QuickWriteOutcome> => ({ where: 'copied' })),
  close: vi.fn(),
} satisfies HostQuickWritePanel;

const fetched = vi.fn<typeof fetch>();
const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const sent = (call = 0) => JSON.parse(String(fetched.mock.calls[call]?.[1]?.body)) as unknown;

async function open(
  mode: 'dictate' | 'speak' | 'type' = 'dictate',
  change: Partial<Extract<QuickWritePanelRequest, { kind: 'begin' }>> = {},
) {
  render(<QuickWritePanel />);
  await waitFor(() => expect(panel.ready).toHaveBeenCalled());
  act(() =>
    ask({
      kind: 'begin',
      id: 1,
      mode,
      appName: 'Notes',
      cleanUp: true,
      showWords: true,
      words: [],
      engine: 'auto',
      ...change,
    }),
  );
}

async function speak(
  mode: 'dictate' | 'speak' = 'dictate',
  change: Partial<Extract<QuickWritePanelRequest, { kind: 'begin' }>> = {},
) {
  await open(mode, change);
  await waitFor(() => expect(audio.tapSpeech).toHaveBeenCalled());
  await act(async () => ask({ kind: 'finish', id: 1 }));
}

beforeEach(() => {
  vi.clearAllMocks();
  audio.openMicrophone.mockResolvedValue(microphone);
  audio.tapSpeech.mockResolvedValue({ stop: audio.stopTap });
  panel.deviceSpeech.mockResolvedValue('ready');
  panel.finishSpeech.mockResolvedValue(SPOKEN);
  panel.insert.mockResolvedValue({ where: 'typed' });
  vi.stubGlobal('fetch', fetched);
  Object.assign(window, { agiHost: hostBridgeStub({ quickWritePanel: panel }) });
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'agiHost');
});

describe('a dictation', () => {
  it('shows the words as they are spoken and puts the cleaned text in', async () => {
    fetched.mockResolvedValue(
      answer({ outcome: 'text', use: 'insert', text: CLEANED, model: 'm' }),
    );
    await open();
    await waitFor(() => expect(audio.tapSpeech).toHaveBeenCalled());
    act(() => ask({ kind: 'heard', id: 1, text: 'um so the launch' }));
    expect(screen.getByText('um so the launch')).toBeInTheDocument();
    await act(async () => ask({ kind: 'finish', id: 1 }));
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ text: CLEANED, asked: SPOKEN, byModel: true }),
      ),
    );
    expect(sent()).toMatchObject({ task: 'clean', text: SPOKEN });
    await waitFor(() => expect(panel.close).toHaveBeenCalledWith(1));
  });

  it('asks no server when clean-up is off, and spells a saved word as saved', async () => {
    panel.finishSpeech.mockResolvedValue('ask agi workforce about the launch');
    await speak('dictate', { cleanUp: false, words: ['AGI Workforce'] });
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ text: 'ask AGI Workforce about the launch', byModel: false }),
      ),
    );
    expect(fetched).not.toHaveBeenCalled();
  });

  it.each([
    ['the server refuses', () => fetched.mockResolvedValue(answer({ error: { code: 'x' } }, 402))],
    ['there is no connection', () => fetched.mockRejectedValue(new TypeError('offline'))],
    ['the answer makes no sense', () => fetched.mockResolvedValue(answer({ outcome: 'text' }))],
  ])('writes the words as spoken when %s, and says so', async (_name, arrange) => {
    arrange();
    await speak();
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ text: SPOKEN, byModel: false }),
      ),
    );
    expect(await screen.findByText(/Written as you said it/)).toBeInTheDocument();
  });

  it('writes the words as spoken when Escape is pressed during clean-up', async () => {
    fetched.mockReturnValue(new Promise(() => undefined));
    await speak();
    await screen.findByText(/Cleaning up/);
    await act(async () => ask({ kind: 'escape', id: 1 }));
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ text: SPOKEN, byModel: false }),
      ),
    );
  });

  it('says where the words went when they could not be typed', async () => {
    panel.insert.mockResolvedValue({ where: 'copied', reason: 'app-excluded' });
    await speak('dictate', { cleanUp: false });
    expect(
      await screen.findByText('Copied. Quick Write does not type into Notes.'),
    ).toBeInTheDocument();
  });

  it('says so when nothing was heard', async () => {
    panel.finishSpeech.mockResolvedValue('  ');
    await speak();
    expect(await screen.findByText('Nothing was heard.')).toBeInTheDocument();
    expect(panel.insert).not.toHaveBeenCalled();
  });

  it('never sends sound away when only this Mac may listen', async () => {
    panel.deviceSpeech.mockResolvedValue('downloadable' as never);
    await open('dictate', { engine: 'device' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot recognise that language/);
    expect(audio.openMicrophone).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('says what to do when the microphone is refused', async () => {
    audio.openMicrophone.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await open();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Microphone access is off/);
  });

  it('forgets everything when it is cancelled', async () => {
    await open();
    await waitFor(() => expect(audio.tapSpeech).toHaveBeenCalled());
    act(() => ask({ kind: 'cancel', id: 1 }));
    expect(audio.stopTap).toHaveBeenCalled();
    await act(async () => ask({ kind: 'finish', id: 1 }));
    expect(panel.finishSpeech).not.toHaveBeenCalled();
    expect(panel.insert).not.toHaveBeenCalled();
  });
});

describe('writing on request', () => {
  it('puts a short text straight in', async () => {
    fetched.mockResolvedValue(
      answer({ outcome: 'text', use: 'insert', text: 'Thursday works.', model: 'm' }),
    );
    await speak('speak');
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ kind: 'request', text: 'Thursday works.', asked: SPOKEN }),
      ),
    );
    expect(sent()).toMatchObject({ task: 'write', mayAskForWindow: true });
  });

  it('sends the selection, and does not ask for the window then', async () => {
    panel.context.mockResolvedValueOnce({
      selection: 'a long sentence',
      selectionCut: false,
      previous: '',
      model: 'catalog-model',
    });
    fetched.mockResolvedValue(
      answer({ outcome: 'text', use: 'replace', text: 'short', model: 'm' }),
    );
    await speak('speak');
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ text: 'short', source: 'a long sentence' }),
      ),
    );
    expect(sent()).toMatchObject({
      selection: 'a long sentence',
      mayAskForWindow: false,
      model: 'catalog-model',
    });
  });

  it.each([
    [
      'with the window when it was allowed',
      { state: 'allowed', text: 'Can we meet?' },
      'Can we meet?',
    ],
    ['without it when it was refused', { state: 'refused' }, ''],
  ] as const)('asks again %s', async (_name, reading, windowText) => {
    panel.readWindow.mockResolvedValueOnce(reading);
    fetched
      .mockResolvedValueOnce(answer({ outcome: 'needs-window' }))
      .mockResolvedValueOnce(answer({ outcome: 'text', use: 'insert', text: 'Yes.', model: 'm' }));
    await speak('speak');
    await waitFor(() => expect(panel.insert).toHaveBeenCalled());
    expect(sent(1)).toMatchObject({ mayAskForWindow: false, windowText });
  });

  it('shows an answer to be read, and types nothing by itself', async () => {
    fetched.mockResolvedValue(
      answer({ outcome: 'text', use: 'answer', text: 'It means later.', model: 'm' }),
    );
    await speak('speak');
    expect(await screen.findByRole('region', { name: QUICK_WRITE_COPY.answer })).toHaveTextContent(
      'It means later.',
    );
    expect(panel.insert).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.copy }));
    expect(panel.copy).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ text: 'It means later.' }),
    );
  });

  it('shows a long text first and puts it in when told to', async () => {
    const long = 'A line.\n'.repeat(20).trim();
    fetched.mockResolvedValue(answer({ outcome: 'text', use: 'insert', text: long, model: 'm' }));
    await speak('speak');
    await userEvent.click(await screen.findByRole('button', { name: QUICK_WRITE_COPY.insert }));
    expect(panel.insert).toHaveBeenCalledWith(1, expect.objectContaining({ text: long }));
  });

  it('keeps the request and tries again after a failure', async () => {
    fetched
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(answer({ outcome: 'text', use: 'insert', text: 'Yes.', model: 'm' }));
    await speak('speak');
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be reached/);
    await userEvent.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.retry }));
    await waitFor(() => expect(panel.insert).toHaveBeenCalled());
    expect(sent(1)).toMatchObject({ text: SPOKEN });
  });

  it('writes from a typed request', async () => {
    fetched.mockResolvedValue(answer({ outcome: 'text', use: 'insert', text: 'Yes.', model: 'm' }));
    await open('type');
    act(() => ask({ kind: 'about', id: 1, appKind: 'mail', hasSelection: true, typesHere: true }));
    const field = screen.getByRole('textbox', { name: QUICK_WRITE_COPY.placeholderSelection });
    await userEvent.type(field, 'make it shorter{Enter}');
    await waitFor(() => expect(panel.insert).toHaveBeenCalled());
    expect(sent()).toMatchObject({ text: 'make it shorter', appKind: 'mail' });
    expect(audio.openMicrophone).not.toHaveBeenCalled();
  });

  it('keeps several lines for a code editor in the panel', async () => {
    panel.insert.mockResolvedValueOnce({ where: 'refused', reason: 'code-lines' });
    fetched.mockResolvedValue(answer({ outcome: 'text', use: 'insert', text: 'a\nb', model: 'm' }));
    await speak('speak');
    expect(await screen.findByText(/copy them instead/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: QUICK_WRITE_COPY.insert })).toBeNull();
  });
});

it('explains itself outside the desktop app', () => {
  Object.assign(window, { agiHost: undefined });
  render(<QuickWritePanel />);
  expect(screen.getByText(QUICK_WRITE_COPY.outsideShell)).toBeInTheDocument();
});
