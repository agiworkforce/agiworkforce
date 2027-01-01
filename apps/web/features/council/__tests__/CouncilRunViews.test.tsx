import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { CouncilRun } from '@agiworkforce/cloud-contracts';

import { useChatStore } from '@shared/stores/web-chat-store';

import { CouncilActivity } from '../components/CouncilActivity';
import { CouncilPanel } from '../components/CouncilPanel';
import { councilApi, type CouncilApi } from '../lib/council-client';
import { councilReferenceFrom } from '../lib/council-reference';
import { useCouncilPanelStore } from '../stores/council-panel-store';
import {
  receiveCouncilRun,
  resetCouncilRuns,
  useCouncilRunStore,
} from '../stores/council-run-store';
import {
  agentId,
  CONVERSATION_ID,
  MESSAGE_ID,
  RUN_ID,
  runFixture,
  settledRun,
  taskId,
} from './council-fixtures';

let actSpy: MockInstance<CouncilApi['act']>;

beforeEach(() => {
  vi.spyOn(councilApi, 'poll').mockImplementation(async (_id, since) => ({
    changed: false,
    revision: since ?? 0,
  }));
  actSpy = vi.spyOn(councilApi, 'act').mockImplementation(async () => runFixture({ revision: 50 }));
  useCouncilPanelStore.getState().setAvailable(true);
  useChatStore.getState().setActiveConversation(CONVERSATION_ID);
});
afterEach(() => {
  resetCouncilRuns();
  useChatStore.getState().reset();
  useCouncilPanelStore.setState({ panelOpen: false, runId: null, view: 'progress', agentId: null });
  vi.restoreAllMocks();
});

function showActivity(run: CouncilRun) {
  receiveCouncilRun(run);
  render(<CouncilActivity reference={councilReferenceFrom(run)} />);
  return screen.getByTestId('council-activity');
}

function showPanel(run: CouncilRun) {
  receiveCouncilRun(run);
  useCouncilPanelStore.getState().open(run.id);
  render(<CouncilPanel />);
  return screen.getByTestId('council-panel');
}

describe('the council in its message', () => {
  it('names the stage, who is at work and what is used', () => {
    const block = showActivity(runFixture());
    expect(block).toHaveTextContent('Answering independently');
    expect(block).toHaveTextContent('3% of your week used');
    const agents = within(block).getByRole('list', { name: 'Agents working now' });
    expect(within(agents).getAllByRole('listitem')).toHaveLength(3);
  });

  it('is one quiet line when it is over, with the way to its report', async () => {
    const block = showActivity(settledRun());
    expect(block).toHaveTextContent('Council of 9 agents, 4 min');
    expect(within(block).queryByRole('list')).not.toBeInTheDocument();
    await userEvent.click(within(block).getByRole('button', { name: 'Open report' }));
    expect(useCouncilPanelStore.getState()).toMatchObject({
      panelOpen: true,
      runId: RUN_ID,
      view: 'findings',
    });
  });

  it('shows the plan it waits on and starts on approval', async () => {
    const block = showActivity(
      runFixture({ hold: { reason: 'plan_approval', message: 'Waiting for you.', detail: null } }),
    );
    expect(block).toHaveTextContent('Compare one ledger with two');
    await userEvent.click(within(block).getByRole('button', { name: 'Approve and start' }));
    expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'approve_plan' });
  });

  it('raises a limit in the unit the limit is stated in', async () => {
    const block = showActivity(
      runFixture({
        hold: { reason: 'spend_limit', message: 'The limit is reached.', detail: null },
      }),
    );
    expect(within(block).getByRole('spinbutton')).toHaveValue(18);
    await userEvent.click(within(block).getByRole('button', { name: 'Raise limit' }));
    expect(actSpy).toHaveBeenCalledWith(RUN_ID, {
      action: 'set_limit',
      spend: { unit: 'plan_percent', value: 18 },
    });
  });

  it('can finish at its limit, and offers no higher one than the whole week', async () => {
    const block = showActivity(
      runFixture({
        hold: { reason: 'spend_limit', message: 'The limit is reached.', detail: null },
        limit: { planPercent: 100, credits: null },
      }),
    );
    expect(within(block).queryByRole('spinbutton')).not.toBeInTheDocument();
    await userEvent.click(within(block).getByRole('button', { name: 'Finish now' }));
    const question = await screen.findByRole('alertdialog');
    expect(question).toHaveTextContent('No new task starts. The final answer uses what is there.');
    await userEvent.click(within(question).getByRole('button', { name: 'Finish now' }));
    expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'finish' });
  });

  it('tells the time it worked before and after its report is read', () => {
    const run = settledRun({ createdAt: '2026-12-25T10:00:00.000Z' });
    render(<CouncilActivity reference={councilReferenceFrom(run)} />);
    expect(screen.getByTestId('council-activity')).toHaveTextContent('Council of 9 agents, 4 min');
  });

  it('goes on from a council that could not finish', async () => {
    const block = showActivity(
      settledRun({ outcome: 'failed', canContinue: true, limitations: ['Too few answers.'] }),
    );
    expect(block).toHaveTextContent('The council could not finish.');
    expect(block).toHaveTextContent('Too few answers.');
    await userEvent.click(within(block).getByRole('button', { name: 'Continue from here' }));
    expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'continue' });
  });

  it('asks before it goes on where the chat has an answer that would be replaced', async () => {
    const run = settledRun({ outcome: 'partial', canContinue: true });
    useChatStore
      .getState()
      .setMessages(
        [{ id: MESSAGE_ID, role: 'assistant', content: run.answer!, createdAt: run.createdAt }],
        CONVERSATION_ID,
      );
    const block = showActivity(run);
    await userEvent.click(within(block).getByRole('button', { name: 'Continue from here' }));
    expect(actSpy).not.toHaveBeenCalled();
    const question = await screen.findByRole('alertdialog');
    expect(question).toHaveTextContent(
      'This uses more of your plan. A new answer replaces the one in this chat for good.',
    );
    await userEvent.click(within(question).getByRole('button', { name: 'Continue council' }));
    await waitFor(() => expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'continue' }));
  });

  it('shows no work in progress once it can no longer be opened', () => {
    const block = showActivity(runFixture());
    act(() => useCouncilRunStore.setState({ unreachable: { [RUN_ID]: 'gone' } }));
    expect(screen.getByText('This council can no longer be opened.')).toBeInTheDocument();
    expect(block).not.toHaveTextContent('Answering independently');
  });

  it('offers nothing in a branched chat, where the council answers another message', () => {
    useChatStore.getState().setActiveConversation('a-branch');
    showActivity(settledRun({ outcome: 'partial', canContinue: true }));
    expect(screen.queryByRole('button', { name: 'Continue from here' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open report' })).toBeInTheDocument();

    const held = { reason: 'person', message: '', detail: null } as const;
    const panel = showPanel(runFixture({ revision: 60, hold: held }));
    act(() => useCouncilPanelStore.getState().openAgent(agentId(2)));
    for (const name of ['Resume', 'Pause', 'Stop', 'Finish now', 'Message', 'Send']) {
      expect(within(panel).queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(within(panel).getByRole('button', { name: 'All agents' })).toBeInTheDocument();
  });
});

describe('the council panel', () => {
  it('shows the stages, the board with what blocks a task, and the messages', () => {
    const panel = showPanel(runFixture());
    expect(within(panel).getByText('Independent answers').closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(panel).toHaveTextContent('Waits for a figure only you have.');
    expect(panel).toHaveTextContent('Waits for: Answer the request');
    expect(panel).toHaveTextContent('You to Everyone');
  });

  it('asks before it stops the council, and names what is lost', async () => {
    showPanel(runFixture());
    const controls = screen.getByTestId('council-controls');
    await userEvent.click(within(controls).getByRole('button', { name: 'Stop' }));
    expect(actSpy).not.toHaveBeenCalled();
    const question = await screen.findByRole('alertdialog');
    expect(question).toHaveTextContent(
      'Answers in progress stay unfinished, and there is no final answer. Usage so far still counts.',
    );
    await userEvent.click(within(question).getByRole('button', { name: 'Stop council' }));
    await waitFor(() => expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'cancel' }));
  });

  it('pauses, and sends a message to everyone', async () => {
    showPanel(runFixture());
    const controls = screen.getByTestId('council-controls');
    await userEvent.click(within(controls).getByRole('button', { name: 'Pause' }));
    expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'pause' });
    await userEvent.click(within(controls).getByRole('button', { name: 'Message' }));
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Message to the council' }),
      'We close in March.{Enter}',
    );
    await waitFor(() =>
      expect(actSpy).toHaveBeenCalledWith(RUN_ID, {
        action: 'message',
        agentId: null,
        body: 'We close in March.',
      }),
    );
  });

  it('says what it was asked and has not done yet, and lets a pause be taken back', async () => {
    showPanel(runFixture({ asked: 'pause' }));
    const controls = screen.getByTestId('council-controls');
    expect(screen.getByText('Pauses once the running work is done.')).toBeInTheDocument();
    await userEvent.click(within(controls).getByRole('button', { name: 'Keep going' }));
    expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'resume' });
  });

  it('offers no message once the final answer is being written', () => {
    const run = runFixture({ stage: 'decide' });
    const [first, ...rest] = run.tasks;
    showPanel({
      ...run,
      tasks: [...rest, { ...first!, kind: 'decide', stage: 'decide', status: 'in_progress' }],
    });
    const controls = within(screen.getByTestId('council-controls'));
    expect(controls.queryByRole('button', { name: 'Message' })).not.toBeInTheDocument();
    expect(controls.getByRole('button', { name: 'Stop' })).toBeEnabled();
  });

  it('keeps the focus when an agent is opened and closed', async () => {
    vi.spyOn(councilApi, 'agent').mockReturnValue(new Promise(() => {}));
    const panel = showPanel(runFixture());
    await userEvent.click(within(panel).getByRole('tab', { name: 'Agents' }));
    const rows = () =>
      within(within(panel).getByRole('list', { name: 'Agents' })).getAllByRole('button');
    await userEvent.click(rows()[2]!);
    const back = await screen.findByRole('button', { name: 'All agents' });
    expect(back).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(rows()[2]).toHaveFocus();
  });

  it('opens one agent with its own conversation and controls', async () => {
    const run = runFixture();
    vi.spyOn(councilApi, 'agent').mockResolvedValue({
      agent: run.agents[2]!,
      turns: [
        {
          taskId: taskId(2),
          kind: 'respond',
          title: 'Answer the request',
          status: 'in_progress',
          round: 0,
          assignment: 'Answer alone.',
          output: 'One ledger is better.',
          note: null,
          startedAt: null,
          completedAt: null,
        },
      ],
      messages: [],
      artifacts: [],
    });
    showPanel(run);
    act(() => useCouncilPanelStore.getState().openAgent(agentId(2)));
    const agent = await screen.findByTestId('council-agent');
    expect(await within(agent).findByText('One ledger is better.')).toBeInTheDocument();
    expect(agent).toHaveTextContent('20% of this council');
    await userEvent.click(within(agent).getByRole('button', { name: 'Pause' }));
    expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'pause_agent', agentId: agentId(2) });
    await userEvent.click(within(agent).getByRole('button', { name: 'All agents' }));
    expect(screen.queryByTestId('council-agent')).not.toBeInTheDocument();
  });

  it('keeps what a stopped agent had written, marked as stopped', async () => {
    const run = runFixture();
    vi.spyOn(councilApi, 'agent').mockResolvedValue({
      agent: { ...run.agents[2]!, status: 'cancelled' },
      turns: [
        {
          taskId: taskId(2),
          kind: 'respond',
          title: 'Answer the request',
          status: 'cancelled',
          round: 0,
          assignment: '',
          output: 'One ledger is better once',
          note: 'This was stopped.',
          startedAt: null,
          completedAt: null,
        },
      ],
      messages: [],
      artifacts: [],
    });
    run.agents[2] = {
      ...run.agents[2]!,
      status: 'cancelled',
      tokens: { ...run.agents[2]!.tokens, input: 0, output: 0 },
    };
    showPanel(run);
    act(() => useCouncilPanelStore.getState().openAgent(agentId(2)));
    const agent = await screen.findByTestId('council-agent');
    expect(await within(agent).findByText('One ledger is better once')).toBeInTheDocument();
    expect(agent).toHaveTextContent('Stopped');
    expect(agent).not.toHaveTextContent('This was stopped.');
    expect(agent).not.toHaveTextContent('input tokens');
  });

  it('says that a working agent will pause, and lets that be taken back', async () => {
    vi.spyOn(councilApi, 'agent').mockReturnValue(new Promise(() => {}));
    const run = runFixture();
    showPanel(run);
    act(() => useCouncilPanelStore.getState().openAgent(agentId(2)));
    const agent = screen.getByTestId('council-agent');
    const said = within(agent).getByRole('status');
    expect(said).toBeEmptyDOMElement();

    act(() =>
      receiveCouncilRun({
        ...run,
        revision: run.revision + 1,
        agents: run.agents.map((entry, index) =>
          index === 2 ? { ...entry, pausing: true } : entry,
        ),
      }),
    );
    expect(said).toHaveTextContent('Pauses once the running work is done.');
    await userEvent.click(within(agent).getByRole('button', { name: 'Keep going' }));
    expect(actSpy).toHaveBeenCalledWith(RUN_ID, { action: 'resume_agent', agentId: agentId(2) });
  });

  it('offers no Stop for the adjudicator, because the council cannot decide without it', () => {
    const run = runFixture();
    const adjudicator = run.agents.find((agent) => agent.function === 'adjudicator')!;
    vi.spyOn(councilApi, 'agent').mockReturnValue(new Promise(() => {}));
    const panel = showPanel(run);
    act(() => useCouncilPanelStore.getState().openAgent(adjudicator.id));
    const main = within(panel);
    const pauses = main.getAllByRole('button', { name: 'Pause' }).length;
    const stops = main.getAllByRole('button', { name: 'Stop' }).length;
    expect({ pauses, stops }).toEqual({ pauses: 2, stops: 1 });
  });

  it('says that a minority answer won and how each claim was checked', async () => {
    const panel = showPanel(settledRun());
    await userEvent.click(within(panel).getByRole('tab', { name: 'Findings' }));
    expect(panel).toHaveTextContent('Fewer answers held this view, and it won');
    expect(panel).toHaveTextContent('Holds, recalculated');
    expect(panel).toHaveTextContent('The page did not open.');
    expect(within(panel).getByRole('link', { name: 'Merging ledgers' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    expect(screen.queryByTestId('council-controls')).not.toBeInTheDocument();
  });

  it('shows usage against the limit, with the cached input, by agent and by model', async () => {
    const panel = showPanel(runFixture());
    await userEvent.click(within(panel).getByRole('tab', { name: 'Usage' }));
    expect(panel).toHaveTextContent('25% of its limit used');
    expect(panel).toHaveTextContent('Input from cache30K');
    expect(panel).toHaveTextContent('By agent');
    expect(panel).toHaveTextContent('3 calls');
    expect(panel.textContent).not.toMatch(/[$€]/);
  });
});
