/**
 * MV3 evicts the service worker aggressively, and the extension's answer to
 * that has to be visible in the source: no unconditional periodic wake, a
 * terminal event for every run that dies with the worker, and a way for a
 * reopened panel to find a run that outlived it.
 *
 * These are source assertions because the pieces live in a 5,000-line worker
 * module that cannot be imported without a full Chrome surface. Each one names
 * the behaviour it protects rather than the line it matches.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string): string => readFileSync(join(here, rel), 'utf8');

const background = readSource('../src/background.ts');
const panel = readSource('../src/features/side-panel/computerUsePanel.ts');
const content = readSource('../src/content.ts');

describe('the worker is only woken when there is work', () => {
  it('registers exactly one periodic alarm, and only from the arming helper', () => {
    const created = [...background.matchAll(/chrome\.alarms\.create\(([^,]+),/g)].map((match) =>
      match[1]!.trim(),
    );
    expect(created).toEqual(['MAINTENANCE_ALARM']);
    expect(background).not.toContain("chrome.alarms.create('keep-alive'");
    expect(background).toContain('const maintenanceAlarm = createMaintenanceAlarmController({');
    expect(background).toMatch(
      /function armMaintenanceAlarm\(\)[\s\S]*?maintenanceAlarm\.requestWork\(\)/,
    );
  });

  it('delegates pass settlement and actual alarm reads and clears to the controller', () => {
    expect(background).toMatch(
      /async function settleMaintenanceAlarm\(\)[\s\S]*?await maintenanceAlarm\.settle\(\)/,
    );
    expect(background).toContain('read: () => chrome.alarms.get(MAINTENANCE_ALARM)');
    expect(background).toContain('await chrome.alarms.clear(MAINTENANCE_ALARM)');
    expect(background).toContain('runPass: runMaintenancePass');
  });

  it('requests demand only after a deletion was durably queued', () => {
    const handler = background.slice(
      background.indexOf("case 'DELETE_CLOUD_CONVERSATION'"),
      background.indexOf("case 'AGI_START_COMPUTER_USE'"),
    );
    expect(handler).toContain('const queued = await queueCloudConversationDeletion(');
    expect(handler).toContain('if (queued) armMaintenanceAlarm();');
  });

  it('wakes dormant work on observed valid owner transitions, not every token read', () => {
    const handler = background.slice(
      background.indexOf("case 'GET_CLOUD_AUTH_TOKEN'"),
      background.indexOf("case 'GET_CONNECTION_STATUS'"),
    );
    expect(handler).toContain('observeMaintenanceOwner(context?.owner ?? null)');
    expect(handler).toContain('observeMaintenanceOwner(null)');
    expect(background).toContain(
      'owner !== null && !sameManagedCloudOwner(maintenanceObservedOwner, owner)',
    );
    expect(background).toContain('maintenanceObservedOwner = owner ? { ...owner } : null');
    expect(background).toContain('if (changed) armMaintenanceAlarm()');
    const pass = background.slice(
      background.indexOf('async function runMaintenancePass()'),
      background.indexOf('async function settleMaintenanceAlarm()'),
    );
    expect(pass).toMatch(
      /sweepConversationSync\(\(\) => \{[\s\S]*?maintenanceObservedOwner = null;/,
    );
    const unavailableCallback = pass.slice(
      pass.indexOf('sweepConversationSync(() => {'),
      pass.indexOf('})) outstanding = true;'),
    );
    expect(unavailableCallback).not.toContain('armMaintenanceAlarm');
    expect(unavailableCallback).not.toContain('getManagedCloudAuthContext');
  });

  it('clears a task alarm whose task is gone instead of waking for it forever', () => {
    const alarmHandler = background.slice(
      background.indexOf('chrome.alarms.onAlarm.addListener'),
      background.indexOf('chrome.runtime.onSuspendCanceled.addListener'),
    );
    expect(alarmHandler).toMatch(
      /if \(!task\?\.enabled\) \{[\s\S]*?await chrome\.alarms\.clear\(alarm\.name\);\s*return;/,
    );
  });

  it('sends reports left unsent at worker start and on their own alarm, and sets none itself', () => {
    const alarmHandler = background.slice(
      background.indexOf('chrome.alarms.onAlarm.addListener'),
      background.indexOf('chrome.runtime.onSuspendCanceled.addListener'),
    );
    expect(alarmHandler).toMatch(
      /alarm\.name === FEEDBACK_OUTBOX_ALARM\) \{\s*deliverQueuedReports\(\);\s*return;/,
    );
    expect(background).toMatch(/^deliverQueuedReports\(\);$/mu);
  });

  it('clears the alarms older builds registered, which Chrome would keep firing', () => {
    expect(background).toContain("const RETIRED_ALARM_NAMES = ['keep-alive', SYNC_SWEEP_ALARM]");
    expect(background).toMatch(
      /for \(const retired of RETIRED_ALARM_NAMES\) \{\s*void chrome\.alarms\.clear\(retired\);/,
    );
  });

  it('rebuilds the context menus on install, not on every worker start', () => {
    expect(background).toMatch(
      /chrome\.runtime\.onInstalled\.addListener\(\(details\) => \{\s*void rebuildContextMenus\(\);/,
    );
    expect(background).toMatch(
      /async function rebuildContextMenus\(\)[\s\S]*?await chrome\.contextMenus\.removeAll\(\)[\s\S]*?chrome\.contextMenus\.create\(item/,
    );
    const initialize = background.slice(
      background.indexOf('function initialize(): void {'),
      background.indexOf('function handleManagedChatKeepalivePort('),
    );
    expect(initialize).not.toContain('ContextMenu');
  });

  it('registers the context-menu click listener at module evaluation', () => {
    expect(background).toContain(
      'chrome.contextMenus?.onClicked?.addListener(handleContextMenuClick);',
    );
    expect(background).not.toMatch(
      /function [A-Za-z]+\([\s\S]*?chrome\.contextMenus\.onClicked\.addListener/,
    );
  });

  it('re-arms when work is queued that the worker may not live to finish', () => {
    const syncHandler = background.slice(
      background.indexOf("case 'SYNC_CONVERSATION'"),
      background.indexOf("case 'DELETE_CLOUD_CONVERSATION'"),
    );
    expect(syncHandler).toContain('armMaintenanceAlarm()');
  });
});

describe('a computer-use run that dies with the worker ends visibly', () => {
  it('has a panel-side inactivity watchdog that asks the background before giving up', () => {
    expect(panel).toContain('RUN_ACTIVITY_TIMEOUT_MS');
    expect(panel).toMatch(/runActivityTimer = setTimeout\(\s*\(\) => \{\s*void reconcileRunState/);
    expect(panel).toMatch(
      /async function reconcileRunState\(\)[\s\S]*?await readBackgroundRunState\(\)[\s\S]*?setRunState\(false, runId\);\s*showHandoffBanner\(RUN_LOST_MESSAGE/,
    );
    expect(panel).toMatch(
      /async function readBackgroundRunState\(\)[\s\S]*?type: 'GET_COMPUTER_USE_STATE'/,
    );
  });

  it('rearms that watchdog on every lifecycle event of an owned run', () => {
    const sidePanel = readSource('../src/side_panel.ts');
    for (const messageType of ['AGI_CU_STEP', 'AGI_CU_USAGE', 'AGI_CU_ESCALATE']) {
      const handler = sidePanel.slice(
        sidePanel.indexOf(`m['type'] === '${messageType}'`),
        sidePanel.indexOf(`m['type'] === '${messageType}'`) + 200,
      );
      expect(handler, `${messageType} does not note run activity`).toContain(
        'cuPanel.noteRunActivity()',
      );
    }
  });

  it('answers a state query so a reopened panel can adopt a live run', () => {
    expect(background).toMatch(
      /case 'GET_COMPUTER_USE_STATE'[\s\S]*computerUseRuns\.all\(\)[\s\S]*running: true[\s\S]*runId: activeLease\.runId/,
    );
    expect(panel).toContain('void adoptBackgroundRun();');
  });

  it('attaches the debugger detach listener in the first turn of the worker', () => {
    const program = ts.createSourceFile('background.ts', background, ts.ScriptTarget.Latest, true);
    const imported = program.statements.find(
      (node) =>
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        node.moduleSpecifier.text === './features/computer-use/cdpDriver',
    );
    expect(
      imported &&
        ts.isImportDeclaration(imported) &&
        imported.importClause?.namedBindings &&
        !imported.importClause.isTypeOnly &&
        ts.isNamedImports(imported.importClause.namedBindings) &&
        imported.importClause.namedBindings.elements.some(
          (element) =>
            element.name.text === 'ensureOnDetachListener' &&
            (element.propertyName ?? element.name).text === 'ensureOnDetachListener' &&
            !element.isTypeOnly,
        ),
    ).toBe(true);
    const startupCalls = program.statements.filter(
      (node) =>
        ts.isExpressionStatement(node) &&
        ts.isCallExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === 'ensureOnDetachListener',
    );
    expect(startupCalls).toHaveLength(1);
  });

  it('reports that the install is alive in its first turn, not on a timer', () => {
    expect(background).toMatch(/^void sendChromeHeartbeatIfDue\(\);$/m);
    expect(background).toContain(
      "import { sendChromeHeartbeatIfDue } from './features/cloud-bridge/deviceHeartbeat';",
    );
  });

  it('drains the automation receipts a previous worker did not live to send', () => {
    expect(background).toMatch(/^void flushAutomationAuditOutbox\(\);$/m);
    expect(background).toContain('() => flushAutomationAuditOutbox().catch(() => false)');
    expect(background).toMatch(/completion\s*\.then\(cleanup, cleanup\)/);
  });

  it("treats Chrome's own debugger Cancel as a stop, not a hiccup", () => {
    expect(background).toMatch(
      /onDebuggerDetachedByUser: \(\) => \{[\s\S]*cancelActiveComputerUseRun\('debugger_detached', lease\.runId\)/,
    );
  });
});

describe('a page load does not wake the worker on a site the user never approved', () => {
  it('gates both startup calls behind the approved-origin read', () => {
    expect(content).toMatch(
      /function startApprovedFeatures\(\): void \{\s*if \(approvedStartupDone\) return;\s*approvedStartupDone = true;\s*void checkConnectionStatus\(\);\s*void notifyTabReady\(\);/,
    );
    expect(content).toContain('if (access.approved) startApprovedFeatures();');
  });

  it('injects no UI of its own into an arbitrary page', () => {
    expect(content).not.toContain('data-agi-workforce-indicator');
    expect(content).not.toContain('addAutomationIndicator');
  });

  it('decides an approved origin once per document rather than per call', () => {
    expect(content).toContain('const initialPageAccess: Promise<PageAccess>');
    expect(content).toContain('void applyPageAccess(initialPageAccess);');
    expect(content.match(/const initialPageAccess/g)).toHaveLength(1);
  });
});
