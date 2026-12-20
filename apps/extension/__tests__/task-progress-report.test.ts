import { describe, expect, it } from 'vitest';
import type { AutomationOutcome } from '@agiworkforce/types';
import type { AgentLoopStep } from '../src/features/computer-use/agentLoop';
import { TaskProgressReport } from '../src/features/background/taskProgressReport';

function outcome(status: AutomationOutcome['status']): AutomationOutcome {
  return {
    runId: 'cu_run_test',
    action: 'click',
    surface: 'extension',
    deviceId: null,
    sessionKind: null,
    startedAtMs: 0,
    status,
    reason: '',
    verified: status === 'succeeded',
    verification: null,
    settledAtMs: 1,
    durationMs: 1,
  };
}

function result(
  toolName: string,
  toolResult: string,
  status: AutomationOutcome['status'] = 'succeeded',
): AgentLoopStep {
  return {
    kind: 'tool_result',
    stepNumber: 1,
    toolName,
    toolResult,
    actionOutcome: outcome(status),
  };
}

describe('TaskProgressReport', () => {
  it('reports nothing when no step changed the page', () => {
    const report = new TaskProgressReport();
    report.note(result('read_dom', 'page text'));
    report.note(result('screenshot', 'Captured the page.'));
    report.note({ kind: 'tool_call', stepNumber: 1, toolName: 'click', toolArgs: { index: 3 } });
    expect(report.text()).toBeNull();
  });

  it('lists a submit that ran, with the page the browser landed on', () => {
    const report = new TaskProgressReport();
    report.note(
      result(
        'click',
        'Clicked element [12]\nverified: page URL after click = http://crm.acme.test:4180/contacts/CR-0001',
      ),
    );
    const text = report.text() ?? '';
    expect(text).toContain('already done');
    expect(text).toContain('/contacts/CR-0001');
    expect(text).not.toContain('not checked');
  });

  it('never repeats a typed value and marks unchecked steps', () => {
    const report = new TaskProgressReport();
    report.note(result('type', 'Typed "hunter2" into element [4]', 'attempted'));
    const text = report.text() ?? '';
    expect(text).not.toContain('hunter2');
    expect(text).toContain('Typed into a field. (not checked afterwards)');
  });

  it('leaves out refused, failed and handed-over steps', () => {
    const report = new TaskProgressReport();
    report.note(result('click', 'declined', 'refused'));
    report.note(result('click', 'Tool error', 'failed'));
    report.note({ ...result('click', 'left'), leftToPerson: true });
    expect(report.text()).toBeNull();
  });

  it('keeps the latest steps and says how many earlier ones are not listed', () => {
    const report = new TaskProgressReport();
    for (let step = 1; step <= 15; step += 1)
      report.note(result('click', `Clicked element [${step}]`));
    const text = report.text() ?? '';
    expect(text).toContain('3 earlier steps not listed');
    expect(text).toContain('Clicked element [15]');
    expect(text).not.toContain('Clicked element [3]\n');
  });
  it('says the last action ran when it moved the tab, without the query string', () => {
    const report = new TaskProgressReport();
    report.notePageMovedByTask(
      'http://crm.acme.test:4180/contacts/CR-0003?flash=Contact%20created&token=secret',
    );
    const text = report.text() ?? '';
    expect(text).toContain('last action had already run');
    expect(text).toContain('crm.acme.test:4180/contacts/CR-0003');
    expect(text).not.toContain('secret');
    report.clearPageMove();
    expect(report.text()).toBeNull();
  });
});
