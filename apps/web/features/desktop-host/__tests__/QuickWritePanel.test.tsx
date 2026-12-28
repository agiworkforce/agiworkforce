import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLEANED,
  SPOKEN,
  installPanel,
  microphone,
  removePanel,
  server,
  sound,
  type FakePanel,
} from './quick-write-harness';

type SessionSnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<SessionSnapshotModule>()),
  useSessionSnapshot: () => () => ({
    userId: 'user-a',
    sessionId: 'session-a',
    isCurrent: () => true,
    getToken: async () => 'session-token',
  }),
}));

const { QuickWritePanel, QUICK_WRITE_COPY } = await import('../components/QuickWritePanel');

type Change = Parameters<FakePanel['begin']>[0];
let panel: FakePanel;

async function open(mode: 'dictate' | 'speak' | 'type' = 'dictate', change: Change = {}) {
  render(<QuickWritePanel />);
  await waitFor(() => expect(panel.ready).toHaveBeenCalled());
  await panel.begin({ mode, ...change });
}

async function speak(mode: 'dictate' | 'speak' = 'dictate', change: Change = {}) {
  await open(mode, change);
  await sound();
  await panel.ask({ kind: 'finish', id: 1 });
}

/** So that a slow machine cannot use up a moment a test is about. */
const stopTheClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
const pass = (milliseconds: number) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(milliseconds)));
async function until(done: () => boolean) {
  for (let tries = 0; tries < 300 && !done(); tries += 1) await pass(1);
  expect(done()).toBe(true);
}

beforeEach(() => {
  panel = installPanel();
});

afterEach(() => {
  vi.useRealTimers();
  removePanel();
});

describe('a dictation', () => {
  it('shows the words as they are spoken and puts the cleaned text in', async () => {
    server.writes(CLEANED);
    await open();
    await sound();
    await panel.ask({ kind: 'heard', id: 1, text: 'um so the launch' });
    expect(screen.getByText('um so the launch')).toBeInTheDocument();
    await panel.ask({ kind: 'finish', id: 1 });
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ text: CLEANED, asked: SPOKEN }),
      ),
    );
    expect(server.asked()).toMatchObject({ task: 'clean', text: SPOKEN });
    await waitFor(() => expect(panel.close).toHaveBeenCalledWith(1));
  });

  it('asks no server when clean-up is off, and spells a saved word as saved', async () => {
    panel.finishSpeech.mockResolvedValue('ask agi workforce about the launch');
    await speak('dictate', { cleanUp: false, words: ['AGI Workforce'] });
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ text: 'ask AGI Workforce about the launch' }),
      ),
    );
    expect(server.write).not.toHaveBeenCalled();
  });

  it.each([
    [
      'the server refuses',
      () => server.write.mockResolvedValue(server.answer({ error: { code: 'x' } }, 402)),
    ],
    ['there is no connection', () => server.write.mockRejectedValue(new TypeError('offline'))],
    [
      'the answer makes no sense',
      () => server.write.mockResolvedValue(server.answer({ outcome: 'text' })),
    ],
  ])('writes the words as spoken when %s, and says so', async (_name, arrange) => {
    arrange();
    await speak();
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(1, expect.objectContaining({ text: SPOKEN })),
    );
    expect(await screen.findByText(/Written as you said it/)).toBeInTheDocument();
  });

  it('writes the words as spoken when Escape is pressed during clean-up', async () => {
    server.write.mockReturnValue(new Promise(() => undefined));
    await speak();
    await screen.findByText(/Cleaning up/);
    await panel.ask({ kind: 'escape', id: 1 });
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(1, expect.objectContaining({ text: SPOKEN })),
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
    panel.deviceSpeech.mockResolvedValue('downloadable');
    await open('dictate', { engine: 'device' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot recognise that language/);
    expect(microphone.open).not.toHaveBeenCalled();
  });

  it('forgets everything when it is cancelled', async () => {
    await open();
    await sound();
    await panel.ask({ kind: 'cancel', id: 1 });
    expect(screen.getByRole('main')).toBeEmptyDOMElement();
    await panel.ask({ kind: 'finish', id: 1 });
    expect(panel.finishSpeech).not.toHaveBeenCalled();
    expect(panel.insert).not.toHaveBeenCalled();
  });
});

describe('writing on request', () => {
  it('puts a short text straight in', async () => {
    server.writes('Thursday works.');
    await speak('speak');
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ kind: 'request', text: 'Thursday works.', asked: SPOKEN }),
      ),
    );
    expect(server.asked()).toMatchObject({ task: 'write', mayAskForWindow: true });
  });

  it('sends the selection, and does not ask for the window then', async () => {
    panel.context.mockResolvedValueOnce({
      selection: 'a long sentence',
      selectionCut: false,
      previous: '',
      model: 'catalog-model',
    });
    server.writes('short', 'replace');
    await speak('speak');
    await waitFor(() =>
      expect(panel.insert).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ text: 'short', source: 'a long sentence' }),
      ),
    );
    expect(server.asked()).toMatchObject({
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
    server.write
      .mockResolvedValueOnce(server.answer({ outcome: 'needs-window' }))
      .mockResolvedValueOnce(
        server.answer({ outcome: 'text', use: 'insert', text: 'Yes.', model: 'm' }),
      );
    await speak('speak');
    await waitFor(() => expect(panel.insert).toHaveBeenCalled());
    expect(server.asked(1)).toMatchObject({ mayAskForWindow: false, windowText });
  });

  it('shows an answer to be read, and types nothing by itself', async () => {
    server.writes('It means later.', 'answer');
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
    server.writes(long);
    await speak('speak');
    await userEvent.click(await screen.findByRole('button', { name: QUICK_WRITE_COPY.insert }));
    expect(panel.insert).toHaveBeenCalledWith(1, expect.objectContaining({ text: long }));
  });

  it('keeps the request and tries again after a failure', async () => {
    server.write
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(
        server.answer({ outcome: 'text', use: 'insert', text: 'Yes.', model: 'm' }),
      );
    await speak('speak');
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be reached/);
    await userEvent.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.retry }));
    await waitFor(() => expect(panel.insert).toHaveBeenCalled());
    expect(server.asked(1)).toMatchObject({ text: SPOKEN });
  });

  it('writes from a typed request', async () => {
    server.writes('Yes.');
    await open('type');
    await panel.ask({
      kind: 'about',
      id: 1,
      appKind: 'mail',
      hasSelection: true,
      typesHere: true,
    });
    const field = screen.getByRole('textbox', { name: QUICK_WRITE_COPY.placeholderSelection });
    await userEvent.type(field, 'make it shorter{Enter}');
    await waitFor(() => expect(panel.insert).toHaveBeenCalled());
    expect(server.asked()).toMatchObject({ text: 'make it shorter', appKind: 'mail' });
    expect(microphone.open).not.toHaveBeenCalled();
  });

  it('keeps several lines for a code editor in the panel', async () => {
    panel.insert.mockResolvedValueOnce({ where: 'refused', reason: 'code-lines' });
    server.writes('a\nb');
    await speak('speak');
    expect(await screen.findByText(/copy them instead/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: QUICK_WRITE_COPY.insert })).toBeNull();
  });
});

describe('a new spoken request over a draft', () => {
  const DRAFT = 'A line of the draft.\n'.repeat(12).trim();

  async function draftOverSelection() {
    panel.context.mockResolvedValue({
      selection: 'the original words',
      selectionCut: false,
      previous: 'what was written before',
      model: '',
    });
    server.writes(DRAFT, 'replace');
    await speak('speak');
    await screen.findByRole('region', { name: QUICK_WRITE_COPY.draft });
    expect(panel.setPhase).toHaveBeenLastCalledWith(1, 'draft');
    server.writes('Shorter.', 'replace');
  }

  async function askAgain() {
    await panel.begin({ id: 2, mode: 'speak' });
    await sound(undefined, 2);
    await panel.ask({ kind: 'finish', id: 2 });
    await waitFor(() => expect(panel.insert).toHaveBeenCalled());
  }

  it('is about the draft, and its text takes the place of what was selected', async () => {
    await draftOverSelection();
    // The shell ends the draft's press before it begins the next one.
    await panel.ask({ kind: 'cancel', id: 1 });
    await askAgain();
    expect(server.asked(1)).toMatchObject({ selection: DRAFT, previous: '' });
    expect(panel.insert).toHaveBeenCalledExactlyOnceWith(
      2,
      expect.objectContaining({ text: 'Shorter.', source: 'the original words' }),
    );
  });

  it('is about the selection again once the draft was closed', async () => {
    await draftOverSelection();
    await userEvent.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.close }));
    await askAgain();
    expect(server.asked(1)).toMatchObject({ selection: 'the original words' });
  });
});

it('keeps a spoken follow-up to an answer an answer, never over the selection', async () => {
  panel.context.mockResolvedValue({
    selection: 'the original words',
    selectionCut: false,
    previous: '',
    model: '',
  });
  server.writes('It means later.', 'answer');
  await speak('speak');
  await screen.findByRole('region', { name: QUICK_WRITE_COPY.answer });
  await panel.ask({ kind: 'cancel', id: 1 });

  server.writes('Later.', 'replace');
  await panel.begin({ id: 2, mode: 'speak' });
  await sound(undefined, 2);
  await panel.ask({ kind: 'finish', id: 2 });
  expect(await screen.findByRole('region', { name: QUICK_WRITE_COPY.answer })).toHaveTextContent(
    'Later.',
  );
  expect(server.asked(1)).toMatchObject({ selection: 'It means later.' });
  expect(panel.insert).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.insert }));
  expect(panel.insert).toHaveBeenCalledExactlyOnceWith(
    2,
    expect.objectContaining({ text: 'Later.', source: '' }),
  );
});

describe('a draft card', () => {
  it('offers only Copy when only part of the selection was read', async () => {
    panel.context.mockResolvedValue({
      selection: 'the first part',
      selectionCut: true,
      previous: '',
      model: '',
    });
    server.writes('Short.', 'replace');
    await speak('speak');
    const card = await screen.findByRole('region', { name: QUICK_WRITE_COPY.draft });
    expect(card).toHaveTextContent(/Only the first part of the selection was read/u);
    expect(
      screen
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label') ?? button.textContent),
    ).toEqual([QUICK_WRITE_COPY.close, QUICK_WRITE_COPY.copy]);
    expect(panel.insert).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.copy }));
    expect(panel.copy).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ text: 'Short.', source: 'the first part' }),
    );
    expect(await screen.findByText('Copied.')).toBeInTheDocument();
  });

  it('asks the model again for a request the shell held back', async () => {
    panel.insert.mockResolvedValueOnce({ where: 'refused', reason: 'unknown-lines' });
    server.writes('one\ntwo');
    await speak('speak');
    await screen.findByRole('region', { name: QUICK_WRITE_COPY.draft });
    server.writes('one, two');
    await userEvent.click(screen.getByRole('button', { name: QUICK_WRITE_COPY.retry }));
    await waitFor(() =>
      expect(panel.insert).toHaveBeenLastCalledWith(
        1,
        expect.objectContaining({ text: 'one, two', asked: SPOKEN }),
      ),
    );
    expect(server.asked(1)).toEqual(server.asked(0));
    await waitFor(() => expect(panel.close).toHaveBeenCalledWith(1));
  });

  it('offers no second try for a dictation, which has nothing else to give', async () => {
    panel.insert.mockResolvedValueOnce({ where: 'refused', reason: 'unknown-lines' });
    await speak('dictate', { cleanUp: false });
    await screen.findByRole('region', { name: QUICK_WRITE_COPY.draft });
    expect(screen.queryByRole('button', { name: QUICK_WRITE_COPY.retry })).toBeNull();
  });

  it.each([
    [QUICK_WRITE_COPY.copy, 'copy'],
    [QUICK_WRITE_COPY.insert, 'insert'],
  ] as const)('keeps a held-back dictation a dictation through %s', async (button, answered) => {
    panel.insert.mockResolvedValueOnce({ where: 'refused', reason: 'selection-changed' });
    await speak('dictate', { cleanUp: false });
    await userEvent.click(await screen.findByRole('button', { name: button }));
    expect(panel[answered]).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ kind: 'dictation', text: SPOKEN }),
    );
  });

  it('says to the next press that it is still open', async () => {
    server.writes('A line.\n'.repeat(10).trim());
    await speak('speak');
    await screen.findByRole('region', { name: QUICK_WRITE_COPY.draft });
    expect(panel.setPhase).toHaveBeenLastCalledWith(1, 'draft');
    expect(screen.getByRole('status')).toHaveTextContent(QUICK_WRITE_COPY.check);
    await panel.ask({ kind: 'busy', id: 1 });
    expect(screen.getByRole('status')).toHaveTextContent(QUICK_WRITE_COPY.open);
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent(QUICK_WRITE_COPY.check),
      { timeout: 4_000 },
    );
  });

  it.each([
    ['Insert', true, QUICK_WRITE_COPY.insert],
    ['Copy, when there is no Insert,', false, QUICK_WRITE_COPY.copy],
  ] as const)(
    'keeps the focus off its buttons at first, and puts %s under Return a moment after the last key',
    async (_name, typesHere, button) => {
      server.writes('A line.\n'.repeat(10).trim());
      await open('speak');
      await sound();
      await panel.ask({ kind: 'about', id: 1, appKind: 'mail', hasSelection: false, typesHere });
      stopTheClock();
      await panel.ask({ kind: 'finish', id: 1 });
      await until(() => screen.queryByRole('button', { name: button }) !== null);
      const main = screen.getByRole('button', { name: button });
      expect(screen.getByText(/^A line\./u)).toHaveFocus();
      const typing = userEvent.setup({ advanceTimers: (delay) => vi.advanceTimersByTime(delay) });
      const keys = typing.keyboard('{Enter} ');
      await vi.advanceTimersByTimeAsync(100);
      await keys;
      expect(panel.insert).not.toHaveBeenCalled();
      expect(panel.copy).not.toHaveBeenCalled();
      await pass(300);
      const again = typing.keyboard('a');
      await vi.advanceTimersByTimeAsync(50);
      await again;
      // More than the moment since it opened, less than the moment since the last key.
      await pass(400);
      expect(screen.getByText(/^A line\./u)).toHaveFocus();
      await pass(300);
      expect(main).toHaveFocus();

      vi.useRealTimers();
      await userEvent.keyboard('{Enter}');
      expect(typesHere ? panel.insert : panel.copy).toHaveBeenCalledOnce();
    },
  );

  it('leaves the focus where the person put it', async () => {
    server.writes('A line.\n'.repeat(10).trim());
    await open('speak');
    await sound();
    stopTheClock();
    await panel.ask({ kind: 'finish', id: 1 });
    await until(() => screen.queryByRole('region') !== null);
    const close = screen.getByRole('button', { name: QUICK_WRITE_COPY.close });
    close.focus();
    await pass(700);
    expect(close).toHaveFocus();
  });
});

it('explains itself outside the desktop app', () => {
  Object.assign(window, { agiHost: undefined });
  render(<QuickWritePanel />);
  expect(screen.getByText(QUICK_WRITE_COPY.outsideShell)).toBeInTheDocument();
});
