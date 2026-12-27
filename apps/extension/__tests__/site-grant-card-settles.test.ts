import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
  'utf8',
);
const program = ts.createSourceFile('side_panel.ts', source, ts.ScriptTarget.Latest, true);

function bodyOf(name: string): string {
  const node = program.statements.find(
    (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === name,
  );
  if (!node) throw new Error(`${name} not found`);
  return node.getText(program);
}

describe('site access prompts end with their task', () => {
  it.each(['handleStreamError', 'cancelCurrentManagedStream'])(
    '%s settles any waiting site access prompt',
    (name) => {
      const body = bodyOf(name);
      const dismissed = body.indexOf('dismissPendingSiteGrants()');
      expect(dismissed).toBeGreaterThan(-1);
      expect(dismissed).toBeLessThan(body.indexOf('endTaskSites('));
    },
  );

  it('settling a prompt removes its card', () => {
    const start = source.indexOf('const access = await new Promise<BrowserSiteAccess>');
    const body = source.slice(start, source.indexOf('pendingSiteGrants.add(dismiss);', start));
    expect(body).toContain('pendingSiteGrants.delete(dismiss);');
    expect(body).toContain('card?.remove();');
  });
});

describe('the inactivity watchdog while browser tools wait on the user', () => {
  it('stays off for a stream whose tools are waiting here', () => {
    const body = bodyOf('armManagedStreamInactivityWatchdog');
    const cleared = body.indexOf('clearTimeout(_ctx.streamTimeoutHandle)');
    const held = body.indexOf('if (localToolHandoffs.has(streamId)) return;');
    const armed = body.indexOf('_ctx.streamTimeoutHandle = setTimeout(');
    expect(cleared).toBeGreaterThan(-1);
    expect(held).toBeGreaterThan(cleared);
    expect(armed).toBeGreaterThan(held);
  });
});

describe('chat tool handoffs', () => {
  it('hold the watchdog for exactly the time the tools run', () => {
    // handleChatToolHandoff only guards against running one step twice; the steps run here.
    const body = bodyOf('runChatToolHandoff');
    const added = body.indexOf('localToolHandoffs.add(streamId);');
    const loop = body.indexOf('for (const [index, call] of message.calls.entries())');
    const released = body.indexOf('localToolHandoffs.delete(streamId);');
    expect(added).toBeGreaterThan(-1);
    expect(added).toBeLessThan(loop);
    expect(released).toBeGreaterThan(loop);
    expect(released).toBeLessThan(body.indexOf('armManagedStreamInactivityWatchdog(streamId);'));
  });
});

describe('caller site access requests', () => {
  it('hold the watchdog while the user decides', () => {
    const start = source.indexOf("message.type === 'REQUEST_CALLER_SITE_ACCESS'");
    const handler = source.slice(start, source.indexOf("'CHAT_TOOL_HANDOFF'", start));
    const added = handler.indexOf('localToolHandoffs.add(streamId);');
    const asked = handler.indexOf('requestBrowserSiteAccess(streamId, scope)');
    const released = handler.indexOf('localToolHandoffs.delete(streamId);');
    expect(added).toBeGreaterThan(-1);
    expect(added).toBeLessThan(asked);
    expect(handler.indexOf('.finally(')).toBeLessThan(released);
    expect(released).toBeGreaterThan(asked);
  });
});

describe('the site access card tells a decline from a dismissal', () => {
  const start = source.indexOf('const access = await new Promise<BrowserSiteAccess>');
  const card = source.slice(start, source.indexOf('releaseBrowserTurnControls(streamId);', start));

  it('reports only the Decline button as declined', () => {
    const declined = card.slice(card.indexOf("if (choice === 'decline') {"));
    expect(declined.slice(0, declined.indexOf('return;'))).toContain("status: 'declined'");
    const dismissal = card.slice(
      card.indexOf('const dismiss = (): void =>'),
      card.indexOf('pendingSiteGrants.add(dismiss);'),
    );
    expect(dismissal).toContain("status: 'dismissed'");
    expect(dismissal).not.toContain("'declined'");
  });

  it('keeps a refusal by Chrome apart from a refusal by the user', () => {
    expect(card).toContain('chromeRefusedAccess(origin, host)');
    expect(card).not.toContain("status: 'declined', origin, reason: t('spBrowserAccessRefused'");
  });
});

describe('the caller site access reply', () => {
  const start = source.indexOf("message.type === 'REQUEST_CALLER_SITE_ACCESS'");
  const handler = source.slice(start, source.indexOf("'CHAT_TOOL_HANDOFF'", start));

  it('answers every request that belongs to this panel with a status and a reason', () => {
    expect(handler).not.toMatch(/sendResponse\((?:true|false)\)/);
    expect(handler).toContain("request['scope'] === 'read'");
  });
});

describe('the worker gate before a caller action', () => {
  const background = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../src/background.ts'),
    'utf8',
  );
  const gate = background.slice(
    background.indexOf('async function assertOwnedCallerBrowserAction('),
    background.indexOf('async function resumeOwnedManagedRun('),
  );

  it('lets a read reach the access prompt on a page admitted without a document identity', () => {
    expect(gate).toContain("scope === 'act' && !browserContext.documentId");
  });

  it('holds a read to the read bar and every other call to the browser-control bar', () => {
    expect(gate).toContain('authorizeBrowserReadTab(browserContext.tabId)');
    expect(gate).toContain(
      'authorizeBrowserToolTab(browserContext.tabId, { task: active.streamId })',
    );
    expect(background).toContain('callerCallScope(call)');
    const callerGate = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/features/cloud-bridge/callerGate.ts'),
      'utf8',
    );
    expect(callerGate).toContain("call?.function.name === CHAT_READ_PAGE_TOOL ? 'read' : 'act'");
  });

  it('reports a refusal in its own words instead of a recovery failure', () => {
    expect(background).toContain('throw callerGateFailure(error)');
  });
});

describe('a turn that is waiting for the user', () => {
  const cancellation = source.slice(
    source.indexOf('async function requestStreamCancellation('),
    source.indexOf('function stopManagedChatKeepalive('),
  );
  const access = source.slice(
    source.indexOf('async function requestBrowserSiteAccess('),
    source.indexOf('function pageChipLabel(') > 0
      ? source.indexOf('async function requestBrowserSiteAccess(') + 20000
      : undefined,
  );

  it('is not ended by the inactivity watchdog while its site card is open', () => {
    expect(access).toContain('const holdsWatchdogMark = localToolHandoffs.has(streamId);');
    expect(access).toContain('localToolHandoffs.add(streamId);');
    expect(access.indexOf('localToolHandoffs.add(streamId);')).toBeLessThan(
      access.indexOf('const access = await new Promise<BrowserSiteAccess>'),
    );
    expect(access).toContain('localToolHandoffs.delete(streamId);');
  });

  it('treats stopping a turn the worker holds no stream for as done, not as a failure with an internal sentence', () => {
    expect(cancellation).toContain(
      'response?.success !== true && response?.error === NO_ACTIVE_STREAM && !cloudRun',
    );
    expect(source).toContain("const NO_ACTIVE_STREAM = 'No active stream for id';");
  });

  it('keeps the reason of a turn that failed on its own, so Retry resends it instead of retrying Stop', () => {
    const settled = cancellation.slice(
      cancellation.indexOf('response?.error === NO_ACTIVE_STREAM'),
    );
    expect(settled).toContain('assistant.errorText !== STREAM_CANCELLATION_CONFIRMING_TEXT');
    expect(settled.indexOf('delete assistant.streamCancellation;')).toBeLessThan(
      settled.indexOf("settleChatToolActivity(assistant, 'cancelled');"),
    );
    expect(source).not.toContain('No AGI Cloud activity was received for 90 seconds.');
  });
});
