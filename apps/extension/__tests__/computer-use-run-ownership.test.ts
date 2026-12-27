import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { getMessagePolicy } from '../src/background/policy';
import {
  ComputerUseRunCoordinator,
  ComputerUseSlotQueue,
  ComputerUseStartCoordinator,
  ComputerUseTabBusyError,
} from '../src/features/computer-use/runOwnership';

const OWNER_A = { accountId: 'user-a', authIncarnation: 'session-a' } as const;
const OWNER_B = { accountId: 'user-b', authIncarnation: 'session-b' } as const;
const here = dirname(fileURLToPath(import.meta.url));
const backgroundSource = readFileSync(resolve(here, '../src/background.ts'), 'utf8');
const sidePanelSource = readFileSync(resolve(here, '../src/side_panel.ts'), 'utf8');

describe('computer-use run ownership coordinator', () => {
  it('runs tasks on two tabs side by side, each with its own lease', () => {
    const coordinator = new ComputerUseRunCoordinator();
    const runA = coordinator.begin({
      runId: 'run-a',
      generation: 1,
      tabId: 11,
      windowId: 4,
      tabIntentUrl: 'https://example.com/a',
      authOwner: OWNER_A,
      credential: 'credential-a',
    });
    const runB = coordinator.begin({
      runId: 'run-b',
      generation: 2,
      tabId: 12,
      windowId: 4,
      tabIntentUrl: 'https://example.com/b',
      authOwner: OWNER_B,
      credential: 'credential-b',
    });

    expect(coordinator.isCurrent(runA)).toBe(true);
    expect(coordinator.isCurrent(runB)).toBe(true);
    expect(coordinator.forTab(11)).toBe(runA);
    expect(coordinator.forTab(12)).toBe(runB);
    expect(coordinator.all()).toEqual([runA, runB]);
    expect(runA.initialCredential).toBe('credential-a');
  });

  it('refuses a second task on a tab a task holds, and never stops the first', () => {
    const coordinator = new ComputerUseRunCoordinator();
    const runA = coordinator.begin({
      runId: 'run-a',
      generation: 1,
      tabId: 11,
      tabIntentUrl: 'https://example.com/a',
      authOwner: OWNER_A,
      credential: 'credential-a',
    });
    expect(() =>
      coordinator.begin({
        runId: 'run-b',
        generation: 2,
        tabId: 11,
        tabIntentUrl: 'https://example.com/a',
        authOwner: OWNER_A,
        credential: 'credential-a',
      }),
    ).toThrow(ComputerUseTabBusyError);
    expect(coordinator.isCurrent(runA)).toBe(true);
    expect(runA.controller.signal.aborted).toBe(false);
  });

  it('cancels one run and leaves the other running', () => {
    const coordinator = new ComputerUseRunCoordinator();
    const runA = coordinator.begin({
      runId: 'run-a',
      generation: 1,
      tabId: 11,
      tabIntentUrl: 'https://example.com/a',
      authOwner: OWNER_A,
      credential: 'credential-a',
    });
    const runB = coordinator.begin({
      runId: 'run-b',
      generation: 2,
      tabId: 12,
      tabIntentUrl: 'https://example.com/b',
      authOwner: OWNER_B,
      credential: 'credential-b',
    });

    expect(coordinator.cancel('user_stopped', 'run-a')).toBe(runA);
    expect(runA.controller.signal.aborted).toBe(true);
    expect(() => coordinator.assertCurrent(runA)).toThrow();
    expect(coordinator.isCurrent(runB)).toBe(true);
    expect(runB.controller.signal.aborted).toBe(false);
    expect(coordinator.cancel('user_stopped', 'run-a')).toBeNull();
  });

  it('never moves a task into a tab another task holds', () => {
    const coordinator = new ComputerUseRunCoordinator();
    const runA = coordinator.begin({
      runId: 'run-a',
      generation: 1,
      tabId: 11,
      windowId: 4,
      tabIntentUrl: 'https://example.com/a',
      authOwner: OWNER_A,
      credential: 'credential-a',
    });
    coordinator.begin({
      runId: 'run-b',
      generation: 2,
      tabId: 12,
      windowId: 4,
      tabIntentUrl: 'https://example.com/b',
      authOwner: OWNER_A,
      credential: 'credential-a',
    });
    coordinator.setActionInFlight(runA, true);
    expect(() => coordinator.beginTabTransition(runA, 12)).toThrow(ComputerUseTabBusyError);
    expect(runA.tabId).toBe(11);
  });

  it('tracks the completion promise instead of detaching unowned work', () => {
    const coordinator = new ComputerUseRunCoordinator();
    const run = coordinator.begin({
      runId: 'run-a',
      generation: 1,
      tabId: 11,
      tabIntentUrl: 'https://example.com/a',
      authOwner: OWNER_A,
      credential: 'credential-a',
    });
    const completion = Promise.resolve('done');

    coordinator.trackCompletion(run, completion);

    expect(run.completion).toBe(completion);
  });
});

describe('computer-use deferred admission ownership', () => {
  it('teardown cancels the exact pending start before deferred admission can adopt it', async () => {
    const starts = new ComputerUseStartCoordinator();
    const runs = new ComputerUseRunCoordinator();
    const runId = 'cu_run_pending-a';
    const generation = 1;
    starts.begin(runId, generation);

    let releaseAdmission!: () => void;
    const admissionGate = new Promise<void>((resolve) => {
      releaseAdmission = resolve;
    });
    const deferredAdmission = admissionGate.then(() => {
      if (!starts.isCurrent(runId, generation)) return null;
      starts.cancel(runId);
      return runs.begin({
        runId,
        generation,
        tabId: 11,
        tabIntentUrl: 'https://example.com/a',
        authOwner: OWNER_A,
        credential: 'credential-a',
      });
    });

    expect(starts.cancel(runId)?.runId).toBe(runId);
    releaseAdmission();

    await expect(deferredAdmission).resolves.toBeNull();
    expect(runs.size).toBe(0);
  });

  it('admits exactly one of two simultaneous starts on the same tab', () => {
    const starts = new ComputerUseStartCoordinator();
    starts.begin('cu_run_first', 1, 11);
    expect(() => starts.begin('cu_run_second', 2, 11)).toThrow(ComputerUseTabBusyError);
    expect(starts.isCurrent('cu_run_first', 1)).toBe(true);
    expect(starts.isCurrent('cu_run_second', 2)).toBe(false);
    // A start on another tab is admitted alongside.
    starts.begin('cu_run_third', 3, 12);
    expect(starts.isCurrent('cu_run_third', 3)).toBe(true);
  });

  it('a stale panel cannot cancel a newer pending admission', () => {
    const starts = new ComputerUseStartCoordinator();
    starts.begin('cu_run_pending-b', 2);

    expect(starts.cancel('cu_run_pending-a')).toBeNull();
    expect(starts.isCurrent('cu_run_pending-b', 2)).toBe(true);
  });
});

describe('computer-use cancellation policy', () => {
  it('accepts CANCEL_COMPUTER_USE only from a trusted extension page', () => {
    expect(getMessagePolicy('CANCEL_COMPUTER_USE')).toEqual({
      senderClass: 'extension-page-only',
      allowsCrossTab: true,
    });
  });

  it('reasserts Managed Cloud owner and tab intent before credential egress', async () => {
    expect(backgroundSource).toMatch(
      /context = await getManagedCloudAuthContextOrThrow\(\)[\s\S]*sameManagedCloudOwner\(lease\.authOwner, context\.owner\)/,
    );
    const program = ts.createSourceFile(
      'background.ts',
      backgroundSource,
      ts.ScriptTarget.Latest,
      true,
    );
    let callback: ts.Expression | undefined;
    function find(node: ts.Node): void {
      if (
        ts.isPropertyAssignment(node) &&
        node.name.getText(program) === 'resolveOwnedCredential' &&
        node.initializer.getText(program).includes('assertComputerUseOwnership(lease)')
      )
        callback = node.initializer;
      ts.forEachChild(node, find);
    }
    find(program);
    if (!callback) throw new Error('The native credential ownership callback was not found.');
    const compiled = ts.transpileModule(`return (${callback.getText(program)});`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    });
    const lease = { runId: 'run-fixture' };
    const callerTask = { assertAuthority: vi.fn(async () => undefined) };
    const ownership = vi.fn(async () => 'fixture-token');
    // llm-guardrail-allow: executes the actual credential callback with isolated scope and native-ownership dependencies.
    const run = new Function(
      'callerTask',
      'assertComputerUseOwnership',
      'lease',
      compiled.outputText,
    )(callerTask, ownership, lease) as () => Promise<string>;
    await expect(run()).resolves.toBe('fixture-token');
    expect(callerTask.assertAuthority).toHaveBeenCalledOnce();
    expect(ownership).toHaveBeenCalledExactlyOnceWith(lease);
    ownership.mockClear();
    callerTask.assertAuthority.mockRejectedValueOnce(new Error('The caller workspace changed.'));
    await expect(run()).rejects.toThrow('workspace changed');
    expect(ownership).not.toHaveBeenCalled();
    expect(backgroundSource).toMatch(/tab\.url !== lease\.tabIntentUrl[\s\S]*tab_intent_changed/);
  });

  it('cancels the prior auth incarnation before managed-owner cleanup', () => {
    expect(backgroundSource).toMatch(
      /sameManagedCloudOwner\(computerUseLease\.authOwner, previousOwner\)[\s\S]*cancelActiveComputerUseRun\('account_changed'/,
    );
  });

  it('a new start never stops a task on another tab or the same tab', () => {
    expect(backgroundSource).not.toContain("cancelActiveComputerUseRun('superseded'");
    expect(backgroundSource).toMatch(/computerUseRuns\.forTab\(cuTabId\)[\s\S]*tabBusy: true/);
  });

  it('wires the panel-owned id through pending admission into the active lease', () => {
    expect(sidePanelSource).toMatch(
      /requestedRunId = `cu_run_\$\{crypto\.randomUUID\(\)\}`[\s\S]*setRunState\(true, requestedRunId\)[\s\S]*type: 'AGI_START_COMPUTER_USE',[\s\S]*runId: requestedRunId/,
    );
    expect(backgroundSource).toMatch(
      /computerUseStarts\.begin\(cuRunId, startGeneration, cuTabId, siteTask\)[\s\S]*clearPendingComputerUseStart\(cuRunId\)[\s\S]*lease = computerUseRuns\.begin\(\{[\s\S]*runId: cuRunId/,
    );
  });
});

describe('browser task slots', () => {
  it('starts up to the limit, queues the rest in order and starts the next when one ends', async () => {
    let limit = 2;
    const slots = new ComputerUseSlotQueue(() => limit);
    const started: string[] = [];
    for (const runId of ['a', 'b', 'c', 'd'])
      void slots.acquire(runId).then(
        () => started.push(runId),
        () => undefined,
      );
    await Promise.resolve();
    expect(started).toEqual(['a', 'b']);
    expect(slots.queued()).toEqual(['c', 'd']);
    expect(slots.position('d')).toBe(2);

    expect(slots.release('a')).toEqual(['c']);
    await Promise.resolve();
    expect(started).toEqual(['a', 'b', 'c']);
    expect(slots.position('d')).toBe(1);

    limit = 3;
    expect(slots.pump()).toEqual(['d']);
  });

  it('takes a stopped start out of line without giving it a slot', async () => {
    const slots = new ComputerUseSlotQueue(() => 1);
    await slots.acquire('a');
    const waiting = slots.acquire('b');
    expect(slots.withdraw('b', new Error('stopped'))).toBe(true);
    await expect(waiting).rejects.toThrow('stopped');
    expect(slots.release('a')).toEqual([]);
  });
});
