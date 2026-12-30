const mockPoll = jest.fn();
const mockAct = jest.fn();
const mockLoadMessages = jest.fn();

jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  councilApi: {
    poll: (runId: string, since: number | null, signal?: AbortSignal) =>
      mockPoll(runId, since, signal),
    act: (runId: string, action: unknown) => mockAct(runId, action),
  },
}));
jest.mock('@/stores/chat/chatMessageStore', () => ({
  useChatMessageStore: { getState: () => ({ loadMessages: mockLoadMessages }) },
}));

import { Alert, AppState, Text, type AlertButton, type AppStateStatus } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import i18next from 'i18next';
import '@/src/i18n';
import {
  councilAnswerIn,
  type CouncilHold,
  type CouncilRun,
  type CouncilTask,
} from '@agiworkforce/cloud-contracts';
import { ApiHttpError } from '@/services/apiErrors';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import type { ChatMessage } from '@/types/chat';
import { CouncilDoneLine } from '../components/CouncilDoneLine';
import { CouncilReportSheet } from '../components/CouncilReportSheet';
import { CouncilWorkingCard } from '../components/CouncilWorkingCard';
import { councilReferenceFrom, councilReferenceOf, formatAmount } from '../presentation';
import {
  clearCouncilRuns,
  openCouncilReport,
  receiveCouncilRun,
  setCouncilStarting,
  useCouncilRunStore,
} from '../runStore';
import { useCouncilChat, type CouncilChat } from '../useCouncilChat';
import {
  CONVERSATION_ID,
  councilRun,
  finishedRun,
  MESSAGE_ID,
  RUN_ID,
} from '@/test-utils/councilFixtures';

const POLL_MS = 1_500;
let appStateListeners: Array<(state: AppStateStatus) => void> = [];
let alertSpy: jest.SpyInstance;
let chat: CouncilChat;

const changed = (run: CouncilRun) => ({ changed: true as const, run });
const unchanged = { changed: false as const, revision: 1 };

function answerRow(run: CouncilRun = councilRun()): ChatMessage {
  return {
    id: MESSAGE_ID,
    conversationId: CONVERSATION_ID,
    role: 'assistant',
    content: 'The council is working on this.',
    createdAt: '2026-12-26T10:00:00.000Z',
    metadata: { council: councilReferenceFrom(run), kept: 'by others' },
  };
}

const holding = (
  reason: CouncilHold['reason'],
  message: string,
  detail: CouncilHold['detail'] = null,
): CouncilHold => ({ reason, detail, message });

const storedAnswer = () =>
  useChatCloudMessageStore
    .getState()
    .messages[CONVERSATION_ID]!.find((message) => message.id === MESSAGE_ID)!;

const deciding = (status: CouncilTask['status']): CouncilTask => ({
  id: '66666666-6666-4666-8666-666666666666',
  agentId: councilRun().agents[0]!.id,
  kind: 'decide',
  stage: 'decide',
  round: 0,
  title: 'Write the final answer',
  team: null,
  status,
  attempt: 1,
  dependsOn: [],
  preview: '',
  outputChars: 0,
  note: null,
  reused: false,
  toolsUsed: [],
  startedAt: null,
  completedAt: null,
});

const disabled = (testID: string) =>
  screen.getByTestId(testID).props.accessibilityState.disabled === true;

/** The parts of a chat screen that belong to its council. */
function ChatHarness({ focused = true }: { focused?: boolean }) {
  const messages = useChatCloudMessageStore((state) => state.messages[CONVERSATION_ID]) ?? [];
  chat = useCouncilChat({
    conversationId: CONVERSATION_ID,
    messages,
    screenFocused: focused,
  });
  const reference = messages.map(councilReferenceOf).find((entry) => entry !== null);
  return (
    <>
      <Text>{chat.busy ? 'composer busy' : 'composer free'}</Text>
      {reference && (reference.status === 'running' || reference.status === 'paused') ? (
        <CouncilWorkingCard
          reference={reference}
          conversationId={CONVERSATION_ID}
          earlierAnswer={councilAnswerIn(storedAnswer().content)}
        />
      ) : reference ? (
        <CouncilDoneLine reference={reference} conversationId={CONVERSATION_ID} />
      ) : null}
      <CouncilReportSheet conversationId={CONVERSATION_ID} />
    </>
  );
}

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function showChat(run: CouncilRun, focused = true) {
  mockPoll.mockResolvedValueOnce(changed(run));
  const view = render(<ChatHarness focused={focused} />);
  await pass(0);
  return view;
}

async function press(testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
}

function moveApp(state: AppStateStatus) {
  return act(async () => appStateListeners.forEach((listener) => listener(state)));
}

function confirm(label: string) {
  const buttons = alertSpy.mock.lastCall![2] as AlertButton[];
  return act(async () => buttons.find((button) => button.text === label)!.onPress?.());
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockPoll.mockReset().mockResolvedValue(unchanged);
  mockAct.mockReset();
  appStateListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((type, listener) => {
    if (type === 'change') appStateListeners.push(listener as (state: AppStateStatus) => void);
    return {
      remove: () => {
        appStateListeners = appStateListeners.filter((entry) => entry !== listener);
      },
    };
  });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  clearCouncilRuns();
  useChatCloudMessageStore.setState({
    conversations: [],
    messages: { [CONVERSATION_ID]: [answerRow()] },
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('a council at work', () => {
  it('shows its stage, who works and what it has used, and moves on as it is read', async () => {
    await showChat(councilRun());
    expect(screen.getByText('Answering independently')).toBeTruthy();
    expect(screen.getByText('4 of 8 · 3% of your week used')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: '4 of 8' })).toBeTruthy();
    expect(screen.getByText('Responder 0 · Model A')).toBeTruthy();
    expect(screen.queryByText('Responder 2 · Model C')).toBeNull();
    expect(screen.getByText('composer busy')).toBeTruthy();

    mockPoll.mockResolvedValueOnce(
      changed(
        councilRun({ revision: 2, stage: 'review', spent: { planPercent: 5, credits: null } }),
      ),
    );
    await pass(POLL_MS);
    expect(mockPoll).toHaveBeenLastCalledWith(RUN_ID, 1, expect.anything());
    expect(screen.getByText('Reviewing the answers')).toBeTruthy();
    expect(screen.getByText('5 of 8 · 5% of your week used')).toBeTruthy();
  });

  it('gives its place to the answer and reads the chat again when it ends', async () => {
    await showChat(councilRun());
    mockPoll.mockResolvedValueOnce(changed(finishedRun()));
    await pass(POLL_MS);

    expect(storedAnswer()).toMatchObject({
      content: 'Keep the importer and replace its parser.',
      metadata: { kept: 'by others', council: { status: 'completed' } },
    });
    expect(mockLoadMessages).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Council of 3 agents, 3 min')).toBeTruthy();
    expect(screen.getByText('composer free')).toBeTruthy();
    mockPoll.mockClear();
    await pass(60_000);
    expect(mockPoll).not.toHaveBeenCalled();
  });

  it('stops reading in the background, never stops the council, and reads on return', async () => {
    await showChat(councilRun());
    await moveApp('inactive');
    mockPoll.mockClear();
    await pass(POLL_MS);
    expect(mockPoll).toHaveBeenCalled();

    await moveApp('background');
    mockPoll.mockClear();
    await pass(60_000);
    expect(mockPoll).not.toHaveBeenCalled();
    expect(mockAct).not.toHaveBeenCalled();

    mockPoll.mockResolvedValueOnce(changed(councilRun({ revision: 5, stage: 'decide' })));
    await moveApp('active');
    await pass(0);
    expect(mockPoll).toHaveBeenCalledWith(RUN_ID, null, expect.anything());
    expect(screen.getByText('Writing the final answer')).toBeTruthy();
  });

  it('stops reading when another screen covers the chat and reads again when it is back', async () => {
    const view = await showChat(councilRun());
    view.rerender(<ChatHarness focused={false} />);
    mockPoll.mockClear();
    await pass(60_000);
    expect(mockPoll).not.toHaveBeenCalled();

    view.rerender(<ChatHarness focused />);
    await pass(0);
    expect(mockPoll).toHaveBeenCalledTimes(1);
    view.unmount();
    mockPoll.mockClear();
    await pass(60_000);
    expect(mockPoll).not.toHaveBeenCalled();
    expect(mockAct).not.toHaveBeenCalled();
  });

  it('says that the connection is lost, and frees the composer when the council is gone', async () => {
    await showChat(councilRun());
    mockPoll.mockRejectedValue(new TypeError('Network request failed'));
    await pass(20_000);
    expect(screen.getByText('Connection lost. The council keeps running.')).toBeTruthy();
    expect(screen.getByText('composer busy')).toBeTruthy();

    mockPoll.mockRejectedValue(new ApiHttpError('Council not found', 404, 'not_found'));
    await pass(60_000);
    expect(screen.getByText('The council’s progress could not be read.')).toBeTruthy();
    expect(screen.getByText('composer free')).toBeTruthy();
  });

  it('pauses, then goes on being followed once it is resumed', async () => {
    await showChat(councilRun());
    mockAct.mockResolvedValueOnce(councilRun({ revision: 2, hold: holding('person', 'Paused.') }));
    await press('council-action-pause');
    expect(mockAct).toHaveBeenLastCalledWith(RUN_ID, { action: 'pause' });
    expect(screen.getByText('You paused the council.')).toBeTruthy();
    expect(screen.getByText('composer free')).toBeTruthy();

    await pass(POLL_MS);
    mockAct.mockResolvedValueOnce(councilRun({ revision: 3 }));
    await press('council-action-resume');
    expect(mockAct).toHaveBeenLastCalledWith(RUN_ID, { action: 'resume' });
    mockPoll.mockClear();
    await pass(POLL_MS);
    expect(mockPoll).toHaveBeenCalled();
  });

  it('says that a pause waits for the running work, and takes it back', async () => {
    await showChat(councilRun());
    mockAct.mockResolvedValueOnce(councilRun({ revision: 2, asked: 'pause' }));
    await press('council-action-pause');
    expect(screen.getByText('Pauses once the running work is done.')).toBeTruthy();
    expect(screen.queryByTestId('council-action-pause')).toBeNull();

    mockAct.mockResolvedValueOnce(councilRun({ revision: 3 }));
    await act(async () => {
      fireEvent.press(screen.getByText('Keep going'));
    });
    expect(mockAct).toHaveBeenLastCalledWith(RUN_ID, { action: 'resume' });
    expect(screen.queryByText('Pauses once the running work is done.')).toBeNull();
    expect(screen.getByTestId('council-action-pause')).toBeTruthy();
  });

  it('says that it finishes, and offers that no second time', async () => {
    await showChat(councilRun());
    act(() => openCouncilReport(CONVERSATION_ID, RUN_ID));
    expect(screen.getByTestId('council-action-finish')).toBeTruthy();

    act(() => receiveCouncilRun(councilRun({ revision: 2, asked: 'finish' })));
    expect(screen.getAllByText('Finishes once the running work is done.').length).toBe(2);
    expect(screen.queryByTestId('council-action-finish')).toBeNull();
  });

  it('waits with every control while a stop is still to happen', async () => {
    await showChat(councilRun({ asked: 'stop' }));
    expect(screen.getByText('Stopping…')).toBeTruthy();
    expect(disabled('council-action-cancel')).toBe(true);
    expect(disabled('council-action-pause')).toBe(true);
  });

  it('takes messages until the final answer is being written', async () => {
    await showChat(councilRun({ stage: 'decide', tasks: [deciding('pending')] }));
    await press('council-write');
    expect(screen.getByTestId('council-message-field')).toBeTruthy();

    act(() =>
      receiveCouncilRun(
        councilRun({ revision: 2, stage: 'decide', tasks: [deciding('in_progress')] }),
      ),
    );
    expect(screen.queryByTestId('council-write')).toBeNull();
    expect(screen.queryByTestId('council-message-field')).toBeNull();
    expect(screen.queryByTestId('council-report-write')).toBeNull();
  });

  it('asks before it stops, names what is lost, and keeps going when the person says so', async () => {
    await showChat(councilRun());
    await press('council-action-cancel');
    expect(alertSpy).toHaveBeenCalledWith(
      'Stop this council?',
      'Answers still being written are lost and no final answer is written. What it already used stays used.',
      expect.anything(),
    );
    expect(mockAct).not.toHaveBeenCalled();

    mockAct.mockResolvedValueOnce(
      finishedRun({ outcome: 'cancelled', state: 'cancelled', answer: null }),
    );
    await confirm('Stop council');
    expect(mockAct).toHaveBeenCalledWith(RUN_ID, { action: 'cancel' });
    expect(screen.getByText('Council stopped.')).toBeTruthy();
  });

  it('says why an action was refused', async () => {
    await showChat(councilRun());
    mockAct.mockRejectedValueOnce(new ApiHttpError('This council has ended.', 409, 'conflict'));
    await press('council-action-pause');
    expect(screen.getByText('This council has ended.')).toBeTruthy();
  });

  it('stops a council that was still starting when the person confirmed', async () => {
    useChatCloudMessageStore.setState({ messages: { [CONVERSATION_ID]: [] } });
    act(() => setCouncilStarting(CONVERSATION_ID, true));
    render(<ChatHarness />);
    expect(screen.getByText('composer busy')).toBeTruthy();
    act(() => chat.requestStop!());
    await confirm('Stop council');
    expect(mockAct).not.toHaveBeenCalled();

    mockAct.mockResolvedValueOnce(finishedRun({ outcome: 'cancelled', state: 'cancelled' }));
    await act(async () => {
      useChatCloudMessageStore.setState({ messages: { [CONVERSATION_ID]: [answerRow()] } });
      receiveCouncilRun(councilRun());
      setCouncilStarting(CONVERSATION_ID, false);
    });
    expect(mockAct).toHaveBeenCalledWith(RUN_ID, { action: 'cancel' });
  });
});

describe('a held council', () => {
  const held = (
    reason: CouncilHold['reason'],
    message: string,
    detail: CouncilHold['detail'] = null,
  ) => councilRun({ hold: holding(reason, message, detail), plan: finishedRun().plan });

  it.each([
    ['plan_approval', null, 'The plan is ready. Approve it to start the work.'],
    [
      'spend_limit',
      null,
      'The council reached its limit. Raise it to go on, or finish with what is there.',
    ],
    [
      'spend_limit',
      'agent_share',
      'An agent used its share of the limit. Raise the limit to go on, or finish with what is there.',
    ],
    ['agent_paused', null, 'The council is waiting for an agent you paused.'],
    ['person', 'not_started', 'The council could not go on just now. Resume it to try again.'],
  ] as const)(
    'says what it waits for in the person’s language: %s, %s',
    async (reason, detail, words) => {
      await showChat(held(reason, 'As the server says it.', detail));
      expect(screen.getByText(words)).toBeTruthy();
      expect(screen.queryByText('As the server says it.')).toBeNull();
    },
  );

  it('shows the plan it waits for and starts once the person approves it', async () => {
    await showChat(held('plan_approval', 'The council waits for you to approve its plan.'));
    expect(screen.getByText('Review the plan')).toBeTruthy();
    expect(screen.getByText('Compare a rewrite with a repair.')).toBeTruthy();
    expect(screen.getByText('Measure the parser')).toBeTruthy();
    expect(screen.getByText('Both options are costed.')).toBeTruthy();
    expect(screen.queryByTestId('council-action-resume')).toBeNull();

    mockAct.mockResolvedValueOnce(councilRun({ revision: 2 }));
    await press('council-action-approve_plan');
    expect(mockAct).toHaveBeenCalledWith(RUN_ID, { action: 'approve_plan' });
    expect(screen.getByText('Answering independently')).toBeTruthy();
  });

  it('takes a higher limit in the unit of the old one, or finishes with what is there', async () => {
    await showChat(held('spend_limit', 'The council reached its limit.'));
    expect(screen.queryByTestId('council-action-resume')).toBeNull();
    const field = screen.getByLabelText('New limit, % of your week');
    expect(field.props.value).toBe('18');
    fireEvent.changeText(field, '12');
    expect(screen.getByTestId('council-raise-limit').props.accessibilityState.disabled).toBe(true);
    fireEvent.changeText(field, '30 %');

    mockAct.mockResolvedValueOnce(held('spend_limit', 'The council reached its limit.'));
    await press('council-raise-limit');
    expect(mockAct).toHaveBeenLastCalledWith(RUN_ID, {
      action: 'set_limit',
      spend: { unit: 'plan_percent', value: 30 },
    });

    mockAct.mockResolvedValueOnce(councilRun({ revision: 2, stage: 'decide' }));
    await press('council-action-finish');
    await confirm('Finish now');
    expect(mockAct).toHaveBeenLastCalledWith(RUN_ID, { action: 'finish' });
  });

  it('offers no higher limit when the whole week is allowed already', async () => {
    await showChat(
      councilRun({
        hold: holding('spend_limit', 'The council reached its limit.'),
        limit: { planPercent: 100, credits: null },
      }),
    );
    expect(screen.queryByTestId('council-limit-field')).toBeNull();
    expect(screen.getByTestId('council-action-finish')).toBeTruthy();
  });

  it('offers to resume when usage or a paused agent holds it, and sells nothing', async () => {
    await showChat(held('usage_limit', 'Your week is used. Upgrade or wait for the reset.'));
    expect(screen.getByTestId('council-action-resume')).toBeTruthy();
    expect(screen.queryByText(/Upgrade/)).toBeNull();
    expect(screen.queryByTestId('council-raise-limit')).toBeNull();
  });
});

describe('what a council used and how long it worked', () => {
  const t = i18next.getFixedT('en', 'chat');
  const both = { planPercent: 8.4, credits: 40 };

  it('names both units when the plan and credits paid', () => {
    expect(formatAmount(t, both)).toBe('8% of your week and 40 credits');
    expect(formatAmount(t, { planPercent: null, credits: 1 })).toBe('1 credit');
    expect(formatAmount(t, { planPercent: null, credits: null })).toBeNull();
  });

  it('names both units on a phone whose engine joins no lists', () => {
    const { ListFormat } = Intl;
    Object.assign(Intl, { ListFormat: undefined });
    try {
      expect(formatAmount(t, both)).toBe('8% of your week, 40 credits');
    } finally {
      Object.assign(Intl, { ListFormat });
    }
  });

  it('counts the time it worked, not the time it was held', () => {
    const reference = councilReferenceFrom(finishedRun({ activeSeconds: 120 }));
    const { rerender } = render(
      <CouncilDoneLine reference={reference} conversationId={CONVERSATION_ID} />,
    );
    expect(screen.getByText('Council of 3 agents, 2 min')).toBeTruthy();

    const { activeSeconds: _unknown, ...older } = reference;
    rerender(<CouncilDoneLine reference={older} conversationId={CONVERSATION_ID} />);
    expect(screen.getByText('Council of 3 agents, 5 min')).toBeTruthy();
  });
});

describe('the report', () => {
  beforeEach(() => {
    useChatCloudMessageStore.setState({
      messages: { [CONVERSATION_ID]: [answerRow(finishedRun())] },
    });
  });

  it('opens from the answer with findings, agents and usage', async () => {
    mockPoll.mockResolvedValueOnce(changed(finishedRun()));
    render(<ChatHarness />);
    expect(mockPoll).not.toHaveBeenCalled();
    await press('council-open-report');
    await pass(0);

    expect(screen.getByText('No load test was run.')).toBeTruthy();
    expect(screen.getByText('Whether a rewrite is faster')).toBeTruthy();
    expect(screen.getByText('A · Model A: Yes, by a week.')).toBeTruthy();
    expect(screen.getByText('Settled by evidence')).toBeTruthy();
    expect(screen.getByText('The parser takes 80% of the time')).toBeTruthy();
    expect(screen.getByText('Holds · Recalculated')).toBeTruthy();
    expect(screen.getByText('Importer notes')).toBeTruthy();
    expect(screen.getByText('Compare a rewrite with a repair.')).toBeTruthy();

    fireEvent.press(screen.getByRole('tab', { name: 'Agents' }));
    expect(screen.getByText('Responder 1')).toBeTruthy();
    expect(screen.getByText('Model B, Maker B · Working')).toBeTruthy();

    fireEvent.press(screen.getByRole('tab', { name: 'Usage' }));
    expect(screen.getByLabelText('Used: 3% of your week')).toBeTruthy();
    expect(screen.getByLabelText('Stops at: 12% of your week')).toBeTruthy();
    expect(screen.getByText('25% of its limit used')).toBeTruthy();
    expect(screen.getByLabelText('Model A, 2 calls: 60%')).toBeTruthy();
    expect(screen.queryByTestId('council-raise-limit')).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('council-report')).toBeNull();
  });

  it('says so when it cannot be read, and tries again', async () => {
    mockPoll.mockRejectedValueOnce(new TypeError('Network request failed'));
    render(<ChatHarness />);
    await press('council-open-report');
    await pass(0);
    expect(screen.getByText('The council’s progress could not be read.')).toBeTruthy();

    mockPoll.mockResolvedValueOnce(changed(finishedRun()));
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(screen.getByText('No load test was run.')).toBeTruthy();
  });

  it('sends a message to the whole council and keeps the words when it is refused', async () => {
    useChatCloudMessageStore.setState({ messages: { [CONVERSATION_ID]: [answerRow()] } });
    await showChat(councilRun());
    await press('council-write');
    const field = screen.getByTestId('council-message-field');
    fireEvent.changeText(field, '  Assume two engineers.  ');
    mockAct.mockRejectedValueOnce(
      new ApiHttpError('This council has all the messages it can take.', 409, 'conflict'),
    );
    await press('council-message-send');
    expect(mockAct).toHaveBeenLastCalledWith(RUN_ID, {
      action: 'message',
      agentId: null,
      body: 'Assume two engineers.',
    });
    expect(screen.getAllByText('This council has all the messages it can take.').length).toBe(1);
    expect(screen.getByTestId('council-message-field').props.value).toBe(
      '  Assume two engineers.  ',
    );

    mockAct.mockResolvedValueOnce(councilRun({ revision: 2 }));
    await press('council-message-send');
    expect(screen.getByTestId('council-message-field').props.value).toBe('');
  });

  it('goes on from a council that ended early, under its new id', async () => {
    const early = finishedRun({ outcome: 'partial', state: 'partial', canContinue: true });
    useChatCloudMessageStore.setState({ messages: { [CONVERSATION_ID]: [answerRow(early)] } });
    mockPoll.mockResolvedValueOnce(changed(early));
    render(<ChatHarness />);
    await pass(0);
    expect(screen.getByText('Finished with gaps.')).toBeTruthy();
    expect(screen.getByText('No load test was run.')).toBeTruthy();
    act(() => openCouncilReport(CONVERSATION_ID, RUN_ID));

    const nextId = '77777777-7777-4777-8777-777777777777';
    mockAct.mockResolvedValueOnce(councilRun({ id: nextId, continuedFromRunId: RUN_ID }));
    await act(async () => {
      fireEvent.press(screen.getAllByTestId('council-action-continue')[0]!);
    });
    expect(councilReferenceOf(storedAnswer())).toMatchObject({ runId: nextId, status: 'running' });
    expect(useCouncilRunStore.getState().report?.runId).toBe(nextId);
    mockPoll.mockClear();
    await pass(POLL_MS);
    expect(mockPoll.mock.calls[0]![0]).toBe(nextId);
  });

  describe('with an answer that is there already', () => {
    const EARLIER = 'Repair the importer for now.';
    const NEXT_ID = '77777777-7777-4777-8777-777777777777';
    const early = finishedRun({ outcome: 'partial', state: 'partial', canContinue: true });
    const second = (over: Partial<CouncilRun>) =>
      councilRun({ id: NEXT_ID, continuedFromRunId: RUN_ID, ...over });

    async function goOn() {
      useChatCloudMessageStore.setState({
        messages: { [CONVERSATION_ID]: [{ ...answerRow(early), content: EARLIER }] },
      });
      mockPoll.mockResolvedValueOnce(changed(early));
      render(<ChatHarness />);
      await pass(0);
      mockAct.mockResolvedValueOnce(second({}));
      await press('council-action-continue');
    }

    it('asks before it goes on, naming what is replaced', async () => {
      await goOn();
      expect(mockAct).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledWith(
        'Continue this council?',
        expect.stringContaining('replaces the one in this chat'),
        expect.anything(),
      );
      await confirm('Continue council');
      expect(mockAct).toHaveBeenCalledWith(RUN_ID, { action: 'continue' });
      expect(screen.getByTestId('council-card')).toBeTruthy();
      expect(screen.getByText(EARLIER)).toBeTruthy();
    });

    it.each(['cancelled', 'failed'] as const)(
      'keeps it when the second try ends %s without a decision',
      async (outcome) => {
        await goOn();
        await confirm('Continue council');
        mockPoll.mockResolvedValueOnce(
          changed(
            second({
              revision: 2,
              outcome,
              state: outcome,
              completedAt: '2026-12-26T10:09:00.000Z',
              answer: 'Half of an answer.',
            }),
          ),
        );
        await pass(POLL_MS);
        expect(storedAnswer().content).toBe(EARLIER);
        expect(councilReferenceOf(storedAnswer())).toMatchObject({
          runId: NEXT_ID,
          status: outcome,
        });
      },
    );

    it('gives way to the answer the second try decided on', async () => {
      await goOn();
      await confirm('Continue council');
      mockPoll.mockResolvedValueOnce(
        changed(
          finishedRun({
            id: NEXT_ID,
            continuedFromRunId: RUN_ID,
            tasks: [deciding('completed')],
          }),
        ),
      );
      await pass(POLL_MS);
      expect(storedAnswer().content).toBe('Keep the importer and replace its parser.');
    });

    it('stays as the server wrote it when an ended council is only read again', async () => {
      const said = `${EARLIER}\n\n**Not confirmed.** One check of this answer did not hold.`;
      useChatCloudMessageStore.setState({
        messages: { [CONVERSATION_ID]: [{ ...answerRow(early), content: said }] },
      });
      mockPoll.mockResolvedValueOnce(
        changed({ ...early, completedAt: '2026-12-26T10:05:01.000Z' }),
      );
      render(<ChatHarness />);
      await pass(0);
      expect(storedAnswer().content).toBe(said);
    });
  });
});
