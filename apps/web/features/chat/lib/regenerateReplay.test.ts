import { describe, expect, it } from 'vitest';
import { getRegenerateReplayDecision, replayToSendOptions } from './regenerateReplay';

describe('regenerate replay decisions', () => {
  it('preserves safe replay options for new turns', () => {
    const decision = getRegenerateReplayDecision({
      userMetadata: {
        sendReplay: {
          webSearchEnabled: true,
          thinkingEnabled: false,
          officeCreationEnabled: true,
          workMode: 'agiwork',
          styleMode: 'concise',
        },
      },
    });

    expect(decision).toEqual({
      ok: true,
      replay: {
        webSearchEnabled: true,
        thinkingEnabled: false,
        officeCreationEnabled: true,
        workMode: 'agiwork',
        styleMode: 'concise',
      },
    });
    expect(decision.ok && replayToSendOptions(decision.replay)).toEqual({
      webSearch: true,
      thinkingEnabled: false,
      codeExecution: undefined,
      officeCreation: true,
      workMode: 'agiwork',
      styleMode: 'concise',
    });
  });

  it('keeps a chat turn a chat when its only tool use was one analysis code step (G154)', () => {
    const decision = getRegenerateReplayDecision({
      userMetadata: {
        sendReplay: {
          thinkingEffort: 'medium',
          thinkingEnabled: false,
          webSearchEnabled: true,
          codeExecutionEnabled: false,
          officeCreationEnabled: false,
        },
      },
      assistantMetadata: {
        agentActivity: {
          status: 'completed',
          entries: [
            { kind: 'progress', progressId: 'provider-step:1', summary: 'Selected 1 next action' },
            { kind: 'tool', toolName: 'execute_code', status: 'completed' },
          ],
        },
        cloudAgentRun: { runId: 'run-chat' },
        tools: [{ name: 'execute_code', status: 'completed' }],
        thinkingContent: 'Checking the syllables',
      },
    });

    expect(decision.ok).toBe(true);
    expect(
      decision.ok && (decision.replay as { workMode?: string } | undefined)?.workMode,
    ).toBeUndefined();
    expect(decision.ok && replayToSendOptions(decision.replay).workMode).toBeUndefined();
  });

  it('regenerates a managed chat turn with no replay metadata as a chat, not a refusal', () => {
    const decision = getRegenerateReplayDecision({
      assistantMetadata: {
        agentActivity: { status: 'completed', entries: [] },
        cloudAgentRun: { runId: 'run-1' },
        thinkingContent: 'Thinking it through',
      },
    });

    expect(decision.ok).toBe(true);
    expect(
      decision.ok && (decision.replay as { workMode?: string } | undefined)?.workMode,
    ).toBeUndefined();
  });

  it('restores AGI Work for a legacy turn whose activity shows the Work planner', () => {
    const decision = getRegenerateReplayDecision({
      assistantMetadata: {
        agentActivity: {
          status: 'completed',
          entries: [
            { kind: 'progress', progressId: 'agiwork:goal', summary: 'Build the CSV' },
            { kind: 'progress', progressId: 'agiwork:plan:1', summary: '1. Write fruit.csv' },
            { kind: 'tool', toolName: 'write_file', status: 'completed' },
          ],
        },
        cloudAgentRun: { runId: 'run-work' },
      },
    });

    expect(decision).toEqual({
      ok: true,
      replay: { workMode: 'agiwork' },
    });
    expect(decision.ok && replayToSendOptions(decision.replay)).toMatchObject({
      workMode: 'agiwork',
    });
  });

  it('leaves a server-promoted Work turn to the server rather than forcing explicit Work', () => {
    const decision = getRegenerateReplayDecision({
      userMetadata: { sendReplay: { thinkingEnabled: false, webSearchEnabled: true } },
      assistantMetadata: {
        agentActivity: {
          status: 'completed',
          entries: [{ kind: 'progress', progressId: 'agiwork:goal', summary: 'Build the CSV' }],
        },
        cloudAgentRun: { runId: 'run-auto-work' },
      },
    });

    expect(decision.ok).toBe(true);
    expect(
      decision.ok && (decision.replay as { workMode?: string } | undefined)?.workMode,
    ).toBeUndefined();
  });

  it('keeps a recorded Work send as Work even when its run planned nothing', () => {
    const decision = getRegenerateReplayDecision({
      userMetadata: { sendReplay: { workMode: 'agiwork', webSearchEnabled: true } },
      assistantMetadata: {
        agentActivity: {
          status: 'completed',
          entries: [{ kind: 'tool', toolName: 'browser_navigate', status: 'completed' }],
        },
        cloudAgentRun: { runId: 'run-browser' },
      },
    });

    expect(decision.ok && decision.replay?.workMode).toBe('agiwork');
  });

  it('blocks a skill turn recorded before the skill was named', () => {
    // The block exists so the skill's body text never lands in message
    // metadata. A turn from before the name was recorded still cannot be
    // reproduced, so it still refuses.
    const decision = getRegenerateReplayDecision({
      userMetadata: { sendReplay: { hasSkillInstruction: true } },
    });

    expect(decision.ok).toBe(false);
    expect(decision.ok ? '' : decision.message).toMatch(
      /This older reply used a skill, so it can['’]t be regenerated\. Send the prompt again\./i,
    );
  });

  it('regenerates a skill turn that names its skill, keeping the skill', () => {
    // The name is enough: the send path identifies a skill by skill_name. A
    // failed skill turn used to offer only "re-send the prompt", which loses
    // the turn and asks the user to retype it.
    const decision = getRegenerateReplayDecision({
      userMetadata: {
        sendReplay: { hasSkillInstruction: true, skillName: 'literature-review' },
      },
    });

    expect(decision.ok).toBe(true);
    expect(decision.ok ? decision.replay?.skillName : null).toBe('literature-review');
    expect(replayToSendOptions(decision.ok ? decision.replay : undefined).skillName).toBe(
      'literature-review',
    );
  });

  it('carries no skill name for a turn that used none', () => {
    const decision = getRegenerateReplayDecision({
      userMetadata: { sendReplay: { webSearchEnabled: true } },
    });

    expect(decision.ok).toBe(true);
    expect(
      replayToSendOptions(decision.ok ? decision.replay : undefined).skillName,
    ).toBeUndefined();
  });

  it('blocks older tool-assisted turns that lack replay metadata', () => {
    const decision = getRegenerateReplayDecision({
      assistantMetadata: {
        tools: [{ name: 'web_search', status: 'completed' }],
      },
    });

    expect(decision.ok).toBe(false);
    expect(decision.ok ? '' : decision.message).toMatch(
      /This older reply can['’]t be regenerated\. Send the prompt again\./i,
    );
  });

  it('allows legacy plain turns without replay metadata', () => {
    expect(getRegenerateReplayDecision({})).toEqual({ ok: true });
  });
});
