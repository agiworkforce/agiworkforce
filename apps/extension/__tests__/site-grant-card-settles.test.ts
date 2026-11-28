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
      expect(dismissed).toBeLessThan(body.indexOf('taskSiteGrants.releaseTask('));
    },
  );

  it('settling a prompt removes its card', () => {
    const body = source.slice(
      source.indexOf('const access = await new Promise<BrowserSiteAccess>'),
      source.indexOf('pendingSiteGrants.add(dismiss);'),
    );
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
    const body = bodyOf('handleChatToolHandoff');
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
    const asked = handler.indexOf("requestBrowserSiteAccess(streamId, 'act')");
    const released = handler.indexOf('localToolHandoffs.delete(streamId);');
    expect(added).toBeGreaterThan(-1);
    expect(added).toBeLessThan(asked);
    expect(handler.indexOf('.finally(')).toBeLessThan(released);
    expect(released).toBeGreaterThan(asked);
  });
});
