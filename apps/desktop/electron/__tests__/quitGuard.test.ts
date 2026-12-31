import { describe, expect, it } from 'vitest';
import {
  GUARD_CONFIRM_INDEX,
  quitPrompt,
  revokeComputerUsePrompt,
  stopAgentsPrompt,
  withdrawFolderPrompt,
  type LiveWork,
} from '../quitGuard';

const idle: LiveWork = {
  shellRuns: 0,
  agentTurns: 0,
  agiCodeTurns: 0,
  screenControl: 'idle',
  hostedTurns: 0,
  hostedOnThisComputer: 0,
  remoteControl: { status: 'idle', phoneName: null },
};

describe('quit guard', () => {
  it('names AGI Code turns, and asks when AGI Code does not say', () => {
    expect(quitPrompt({ ...idle, agiCodeTurns: 1 })?.detail).toContain('1 AGI Code turn still');
    expect(quitPrompt({ ...idle, agiCodeTurns: 2 })?.detail).toContain('2 AGI Code turns still');
    expect(quitPrompt({ ...idle, agiCodeTurns: null })?.detail).toContain('may still be working');
    expect(stopAgentsPrompt({ ...idle, agiCodeTurns: 1 })).not.toBeNull();
  });

  it('asks nothing when no work would stop', () => {
    expect(quitPrompt(idle)).toBeNull();
    expect(quitPrompt({ ...idle, remoteControl: { status: 'error', phoneName: null } })).toBeNull();
  });

  it('names each kind of work and its count, with Cancel as the default', () => {
    const prompt = quitPrompt({
      ...idle,
      shellRuns: 2,
      agentTurns: 1,
      remoteControl: { status: 'connected', phoneName: 'Pixel' },
    });

    expect(prompt).not.toBeNull();
    expect(prompt?.detail).toContain('1 coding agent turn still running');
    expect(prompt?.detail).toContain('2 local commands still running');
    expect(prompt?.detail).toContain('Remote Control with Pixel');
    expect(prompt?.buttons[prompt.defaultId]).toBe('Cancel');
    expect(prompt?.cancelId).toBe(0);
    expect(prompt?.buttons[GUARD_CONFIRM_INDEX]).toBe('Quit and Stop All');
  });

  it('counts a Remote Control session still waiting for a phone', () => {
    expect(
      quitPrompt({ ...idle, remoteControl: { status: 'waiting', phoneName: null } })?.detail,
    ).toContain('waiting for a phone');
  });
});

describe('quitting while computer use runs', () => {
  it('names screen control and what is lost, running or waiting for the hand back', () => {
    const running = quitPrompt({ ...idle, screenControl: 'active' });
    expect(running?.detail).toContain('Computer use is controlling your screen');
    expect(running?.detail).toContain('gives up the screen in the middle of its task');
    expect(running?.detail).toContain('the rest has to be asked for again');
    expect(running?.buttons[running.defaultId]).toBe('Cancel');

    expect(quitPrompt({ ...idle, screenControl: 'paused' })?.detail).toContain(
      'waiting for you to hand back the screen',
    );
  });

  it('says nothing of the screen when other work is what would stop', () => {
    expect(quitPrompt({ ...idle, agentTurns: 1 })?.detail).not.toMatch(/screen/i);
  });
});

describe('chats and tasks in the windows', () => {
  it('asks before quitting only for one that uses this computer, since the others carry on', () => {
    expect(quitPrompt({ ...idle, hostedTurns: 2 })).toBeNull();

    const detail = quitPrompt({ ...idle, hostedTurns: 2, hostedOnThisComputer: 1 })?.detail;
    expect(detail).toContain('1 chat or task using this computer');
    expect(detail).toContain('loses the step it is on here');
    expect(detail).not.toContain('2 chats');
  });

  it('are named by Stop All, which stops them', () => {
    const prompt = stopAgentsPrompt({ ...idle, hostedTurns: 2, hostedOnThisComputer: 1 });
    expect(prompt?.detail).toContain('2 chats and tasks still working');
    expect(prompt?.detail).not.toContain('using this computer:');
    expect(prompt?.message).toContain('Stops every agent, chat and task working on this computer.');
  });
});

describe('stop all agents', () => {
  it('counts a screen run it would take over, and not one the user already holds', () => {
    expect(stopAgentsPrompt({ ...idle, screenControl: 'active' })?.detail).toContain(
      'Computer use is controlling your screen',
    );
    expect(stopAgentsPrompt({ ...idle, screenControl: 'paused' })).toBeNull();
  });

  it('asks only about agent turns, and only when one is running', () => {
    expect(
      stopAgentsPrompt({
        ...idle,
        shellRuns: 3,
        remoteControl: { status: 'connected', phoneName: 'Pixel' },
      }),
    ).toBeNull();

    const prompt = stopAgentsPrompt({ ...idle, agentTurns: 2 });
    expect(prompt?.detail).toContain('2 coding agent turns still running');
    expect(prompt?.detail).not.toContain('Remote Control');
    expect(prompt?.detail).not.toContain('AGI Code');
    expect(prompt?.buttons[prompt.defaultId]).toBe('Cancel');
  });

  it('says that AGI Code itself stops when it is working, or may be', () => {
    for (const agiCodeTurns of [1, null]) {
      const detail = stopAgentsPrompt({ ...idle, agiCodeTurns })?.detail;
      expect(detail).toContain('AGI Code itself stops too');
      expect(detail).toContain('are kept');
    }
  });
});

describe('revoking computer use', () => {
  it('names the consequence and defaults to Cancel', () => {
    const prompt = revokeComputerUsePrompt();

    expect(prompt.message).toBe('Agents lose control of this screen until you allow it again.');
    expect(prompt.buttons[prompt.defaultId]).toBe('Cancel');
    expect(prompt.buttons[GUARD_CONFIRM_INDEX]).toBe('Stop and Revoke');
  });
});

describe('withdrawing a folder or the agent grant on it', () => {
  it('asks nothing when nothing is running there', () => {
    expect(withdrawFolderPrompt('ledger', { shellRuns: 0, agentTurns: 0 })).toBeNull();
  });

  it('names the folder and the work that stops, with Cancel as the default', () => {
    const prompt = withdrawFolderPrompt('ledger', { shellRuns: 1, agentTurns: 2 });

    expect(prompt?.message).toBe('Withdrawing this stops what is running in ledger.');
    expect(prompt?.detail).toContain('2 coding agent turns still running');
    expect(prompt?.detail).toContain('1 local command still running');
    expect(prompt?.detail).toContain('asks for permission first');
    expect(prompt?.detail).not.toContain('Remote Control');
    expect(prompt?.buttons[prompt.defaultId]).toBe('Cancel');
    expect(prompt?.buttons[GUARD_CONFIRM_INDEX]).toBe('Withdraw and Stop');
  });
});
