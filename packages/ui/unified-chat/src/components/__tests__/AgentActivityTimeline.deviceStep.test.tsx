import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  finishAgentActivityLocally,
  type AgentActivityState,
  type AgentActivityToolEntry,
} from '@agiworkforce/client-runtime';
import { settledActivityStatus } from '../../lib/activity-status';
import { AgentActivityTimeline } from '../AgentActivityTimeline';

afterEach(cleanup);

function step(overrides: Partial<AgentActivityToolEntry> = {}): AgentActivityToolEntry {
  return {
    kind: 'tool',
    id: 'tool:call_1',
    toolCallId: 'call_1',
    name: 'device_read_file',
    category: 'other',
    summary: 'Read notes.txt in folder',
    status: 'awaiting-device',
    startedAtMs: 1_000,
    deviceStep: { deviceId: 'mac', deviceName: 'Mac Studio', expiresAtMs: 901_000 },
    ...overrides,
  };
}

/** What the reducer holds after the request, the awaiting-input state and the pause. */
function waiting(entries = [step()]): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session',
    turnId: 'turn',
    lastSequence: 3,
    status: 'paused',
    startedAtMs: 1_000,
    updatedAtMs: 1_000,
    entries,
  } as AgentActivityState;
}

/** The line a person sees; the same words are also announced to a screen reader. */
const shownLabel = (text: string) => screen.getByText(text, { selector: '[data-activity-label]' });

describe('a turn whose step is with a device', () => {
  it('waits for the device, whatever the pause after the request says', () => {
    expect(settledActivityStatus(waiting())).toBe('awaiting-device');
    expect(settledActivityStatus({ ...waiting(), status: 'cancelled' })).toBe('cancelled');
  });

  it('names the other device it waits for', () => {
    render(<AgentActivityTimeline activity={waiting()} />);
    expect(shownLabel('Waiting for Mac Studio: Read notes.txt in folder')).toBeTruthy();
    expect(screen.queryByText('Paused')).toBeNull();
    const spoken = screen.getByText('Waiting for Mac Studio: Read notes.txt in folder', {
      selector: '[aria-live]',
    });
    expect(spoken.getAttribute('aria-live')).toBe('polite');
  });

  it('says that a question is open on this computer', () => {
    render(
      <AgentActivityTimeline
        activity={waiting()}
        deviceStepHere={{ toolCallId: 'call_1', asking: true }}
      />,
    );
    expect(
      shownLabel('Waiting for your answer on this computer: Read notes.txt in folder'),
    ).toBeTruthy();
  });

  it('names the step this computer is on, of several', () => {
    render(
      <AgentActivityTimeline
        activity={waiting([
          step(),
          step({ id: 'tool:call_2', toolCallId: 'call_2', summary: 'Run make in folder' }),
        ])}
        deviceStepHere={{ toolCallId: 'call_2', asking: false }}
      />,
    );
    const label = shownLabel('Working on this computer: Run make in folder');
    expect(label.className).toContain('chat-activity-shimmer');
    fireEvent.click(screen.getByRole('button', { name: /^Show agent activity/ }));
    expect(screen.queryByText(/Open the desktop app to continue/)).toBeNull();
  });

  it('does not call a step that is still waited for too late', () => {
    render(<AgentActivityTimeline activity={waiting()} isApprovalExpired={() => true} />);
    fireEvent.click(screen.getByRole('button', { name: /^Show agent activity/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Read notes.txt in folder/ }));
    expect(screen.queryByText(/waited too long/)).toBeNull();
    expect(screen.getByText(/Open the desktop app to continue/)).toBeTruthy();
  });

  it.each([
    ['expired', 'This step waited too long for Mac Studio. Ask again on that device.'],
    [
      'superseded',
      'A newer message came before Mac Studio finished this step. Ask again on that device.',
    ],
  ] as const)('is no work any more once the wait is %s', (deviceWaitOver, sentence) => {
    render(<AgentActivityTimeline activity={waiting()} deviceWaitOver={deviceWaitOver} />);
    expect(screen.queryByText(/^Waiting for/)).toBeNull();
    expect(screen.getAllByText(sentence)).toHaveLength(2);
  });

  it('is over when the turn is', () => {
    const stopped = finishAgentActivityLocally(waiting(), {
      status: 'cancelled',
      completedAtMs: 2_000,
    });
    expect(stopped.status).toBe('cancelled');
    expect(stopped.entries[0]).toMatchObject({ status: 'cancelled' });
  });
});
