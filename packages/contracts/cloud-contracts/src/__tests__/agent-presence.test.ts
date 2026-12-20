import { describe, expect, it } from 'vitest';
import type { AgentTaskState } from '@agiworkforce/types/protocol';
import { AgentTaskStateSchema } from '../agent-events';
import {
  AGENT_NOTIFY_LEVELS,
  AGENT_PRESENCES,
  AGENT_RUN_LABELS,
  AGENT_THREAD_CARD_KINDS,
  AGENT_THREAD_CARD_METADATA_KEY,
  AgentPresenceSchema,
  AgentRunLabelSchema,
  AgentThreadCardSchema,
  AgentThreadResponseSchema,
  AgentThreadSettingsSchema,
  AgentThreadSettingsUpdateSchema,
  DEFAULT_AGENT_THREAD_SETTINGS,
  agentPresenceFor,
  agentPresenceText,
  agentLabelText,
  agentRunLabelFor,
  agentRunLabelOfRun,
  agentRunLabelText,
  agentRunLabelTextOfRun,
  ATTENDED_REPLY_WORK_MODE,
  readAgentThreadCard,
} from '../agent-presence';

const ALL_STATES = AgentTaskStateSchema.options;

describe('the label of one run', () => {
  it('reads an attended reply that finished as Done, never Ready for review', () => {
    const reply = { workMode: ATTENDED_REPLY_WORK_MODE, state: 'ready_for_review' as const };
    expect(agentRunLabelOfRun(reply)).toBe('done');
    expect(agentRunLabelTextOfRun(reply)).toBe('Done');
  });

  it('keeps Ready for review for background work, and every other state as mapped', () => {
    const background = { workMode: 'agiwork', state: 'ready_for_review' as const };
    expect(agentRunLabelOfRun(background)).toBe('ready_for_review');
    expect(agentRunLabelTextOfRun(background)).toBe('Ready for review');
    for (const state of ALL_STATES.filter((candidate) => candidate !== 'ready_for_review')) {
      expect(agentRunLabelOfRun({ workMode: ATTENDED_REPLY_WORK_MODE, state }), state).toBe(
        agentRunLabelFor(state),
      );
    }
  });

  it('follows the run work state when it differs from the stored state', () => {
    const run = {
      workMode: 'chat',
      state: 'awaiting_input' as const,
      workState: 'awaiting_approval' as const,
    };
    expect(agentRunLabelOfRun(run)).toBe('needs_input');
  });
});

describe('agent run labels', () => {
  it('maps every run state to exactly one known label', () => {
    expect(ALL_STATES).toHaveLength(14);
    for (const state of ALL_STATES) {
      const label = agentRunLabelFor(state);
      expect(AgentRunLabelSchema.safeParse(label).success, state).toBe(true);
      expect(
        AGENT_RUN_LABELS.filter((candidate) => candidate === label),
        state,
      ).toHaveLength(1);
    }
  });

  it('follows the status vocabulary table', () => {
    const expected: Record<AgentTaskState, string> = {
      queued: 'working',
      planning: 'working',
      running: 'working',
      resuming: 'working',
      awaiting_input: 'needs_input',
      awaiting_approval: 'needs_input',
      ready_for_review: 'ready_for_review',
      paused: 'paused',
      completed: 'done',
      partial: 'done',
      failed: 'failed',
      timed_out: 'failed',
      cancelled: 'stopped',
      archived: 'done',
    };
    for (const state of ALL_STATES) expect(agentRunLabelFor(state), state).toBe(expected[state]);
  });

  it('says the words people see, and says Partly done for a partial run', () => {
    expect(agentRunLabelText('running')).toBe('Working');
    expect(agentRunLabelText('awaiting_approval')).toBe('Needs input');
    expect(agentRunLabelText('ready_for_review')).toBe('Ready for review');
    expect(agentRunLabelText('paused')).toBe('Paused');
    expect(agentRunLabelText('completed')).toBe('Done');
    expect(agentRunLabelText('partial')).toBe('Partly done');
    expect(agentRunLabelText('timed_out')).toBe('Failed');
    expect(agentRunLabelText('cancelled')).toBe('Stopped');
  });
});

describe('agentLabelText', () => {
  it('words every run label and every presence', () => {
    const words = [...new Set([...AGENT_RUN_LABELS, ...AGENT_PRESENCES])].map((label) =>
      agentLabelText(label),
    );
    expect(words.every((word) => word.length > 0)).toBe(true);
    expect(agentLabelText('done')).toBe('Done');
    expect(agentLabelText('failed')).toBe('Failed');
    expect(agentLabelText('stopped')).toBe('Stopped');
    expect(agentLabelText('idle')).toBe('Idle');
  });

  it('agrees with the state and presence words', () => {
    for (const state of ALL_STATES) {
      const label = agentRunLabelFor(state);
      if (state !== 'partial') expect(agentLabelText(label), state).toBe(agentRunLabelText(state));
    }
    for (const presence of AGENT_PRESENCES) {
      expect(agentLabelText(presence), presence).toBe(agentPresenceText(presence));
    }
  });
});

describe('agentPresenceFor', () => {
  it('gives Idle when no run is active', () => {
    expect(agentPresenceFor([], 'active')).toBe('idle');
    expect(
      agentPresenceFor(
        ['completed', 'failed', 'cancelled', 'archived', 'partial', 'timed_out'],
        'active',
      ),
    ).toBe('idle');
  });

  it('lets a paused agent win over every run state', () => {
    for (const state of ALL_STATES)
      expect(agentPresenceFor([state], 'paused'), state).toBe('paused');
    expect(agentPresenceFor(['awaiting_approval', 'running'], 'paused')).toBe('paused');
    expect(agentPresenceFor([], 'paused')).toBe('paused');
  });

  it('ranks Needs input above Working above Ready for review', () => {
    expect(agentPresenceFor(['ready_for_review', 'running', 'awaiting_input'], 'active')).toBe(
      'needs_input',
    );
    expect(agentPresenceFor(['ready_for_review', 'queued'], 'active')).toBe('working');
    expect(agentPresenceFor(['ready_for_review', 'completed'], 'active')).toBe('ready_for_review');
    expect(agentPresenceFor(['awaiting_approval'], 'active')).toBe('needs_input');
    for (const state of ['queued', 'planning', 'running', 'resuming'] as const) {
      expect(agentPresenceFor([state], 'active'), state).toBe('working');
    }
  });

  it('derives presence from active runs only, so a paused run does not pause the agent', () => {
    expect(agentPresenceFor(['paused'], 'active')).toBe('idle');
    expect(agentPresenceFor(['paused', 'running'], 'active')).toBe('working');
  });

  it('shows a retired agent as Idle whatever its old runs say', () => {
    expect(agentPresenceFor(['running'], 'retired')).toBe('idle');
  });

  it('says the five words', () => {
    expect(AGENT_PRESENCES.map(agentPresenceText)).toEqual([
      'Working',
      'Needs input',
      'Ready for review',
      'Paused',
      'Idle',
    ]);
    expect(AgentPresenceSchema.safeParse('done').success).toBe(false);
  });
});

describe('per-person thread settings', () => {
  it('defaults to notifying only when the agent needs the person, with memory on', () => {
    expect(DEFAULT_AGENT_THREAD_SETTINGS).toEqual({
      notifyLevel: 'needs_me',
      memoryEnabled: true,
      usesAccountMemory: true,
    });
    expect(AgentThreadSettingsSchema.parse(DEFAULT_AGENT_THREAD_SETTINGS)).toEqual(
      DEFAULT_AGENT_THREAD_SETTINGS,
    );
    expect(AGENT_NOTIFY_LEVELS).toEqual(['all', 'needs_me', 'off']);
  });

  it('refuses an unknown notify level and unknown keys in an update', () => {
    expect(
      AgentThreadSettingsSchema.safeParse({ ...DEFAULT_AGENT_THREAD_SETTINGS, notifyLevel: 'loud' })
        .success,
    ).toBe(false);
    expect(AgentThreadSettingsUpdateSchema.safeParse({ notifyLevel: 'off' }).success).toBe(true);
    expect(AgentThreadSettingsUpdateSchema.safeParse({ memoryEnabled: false }).success).toBe(true);
    expect(AgentThreadSettingsUpdateSchema.safeParse({ agentId: 'x' }).success).toBe(false);
  });

  it('describes a thread by the agent, the conversation and the person settings', () => {
    const thread = {
      agentId: '7d1b5c1e-0b3f-4a43-9a43-6b1d0f2b5f11',
      conversationId: '0e1f0c4a-5f55-4d0a-9d3a-3f5d6f2c9a10',
      settings: DEFAULT_AGENT_THREAD_SETTINGS,
    };
    expect(AgentThreadResponseSchema.parse(thread)).toEqual(thread);
  });
});

describe('AgentThreadCardSchema', () => {
  const RUN_ID = '11111111-1111-4111-8111-111111111111';
  const card = {
    kind: 'result',
    source: { type: 'run', runId: RUN_ID },
    title: 'Weekly summary',
    summary: 'Three items changed.',
    status: 'done',
    link: `/chat/work/${RUN_ID}`,
  };

  it('accepts a run card and a schedule run card', () => {
    expect(AgentThreadCardSchema.parse(card)).toEqual(card);
    const scheduled = {
      ...card,
      kind: 'update',
      source: { type: 'schedule_run', scheduleRunId: RUN_ID },
    };
    expect(AgentThreadCardSchema.parse(scheduled)).toEqual(scheduled);
    expect(AGENT_THREAD_CARD_KINDS).toEqual(['result', 'update', 'question', 'delegated']);
  });

  it('refuses a card with no source, an unknown kind, a bad status or an external link', () => {
    expect(AgentThreadCardSchema.safeParse({ ...card, source: undefined }).success).toBe(false);
    expect(AgentThreadCardSchema.safeParse({ ...card, source: { type: 'run' } }).success).toBe(
      false,
    );
    expect(AgentThreadCardSchema.safeParse({ ...card, kind: 'banner' }).success).toBe(false);
    expect(AgentThreadCardSchema.safeParse({ ...card, status: 'idle' }).success).toBe(false);
    expect(
      AgentThreadCardSchema.safeParse({ ...card, link: 'https://example.com/x' }).success,
    ).toBe(false);
    expect(AgentThreadCardSchema.safeParse({ ...card, link: '//example.com/x' }).success).toBe(
      false,
    );
    expect(AgentThreadCardSchema.safeParse({ ...card, title: '' }).success).toBe(false);
  });

  it.each([
    ['backslash', '/\\example.com/x'],
    ['tab after the slash', '/\t/example.com/x'],
    ['newline after the slash', '/\n/example.com/x'],
    ['sentinel host', '//in-app.invalid/x'],
    ['sentinel host behind a backslash', '/\\in-app.invalid/x'],
    ['leading space', ' /chat/work/x'],
  ])('refuses a card whose link is a %s address', (_, link) => {
    expect(AgentThreadCardSchema.safeParse({ ...card, link }).success).toBe(false);
  });

  it('reads back the card a message carries and nothing else', () => {
    expect(readAgentThreadCard({ [AGENT_THREAD_CARD_METADATA_KEY]: card })).toEqual(card);
    expect(readAgentThreadCard(null)).toBeNull();
    expect(readAgentThreadCard([card])).toBeNull();
    expect(readAgentThreadCard({ toolType: 'video-generation' })).toBeNull();
    expect(
      readAgentThreadCard({
        [AGENT_THREAD_CARD_METADATA_KEY]: { ...card, link: 'https://example.com' },
      }),
    ).toBeNull();
  });
});
