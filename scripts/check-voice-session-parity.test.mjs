import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  MOBILE_SESSION_PATH,
  REPO_ROOT,
  WEB_SESSION_PATH,
  checkVoiceSessionParity,
  readDelegationTerminalEvents,
  readHandledEvents,
  readDisposingEndings,
  repliesPendingMute,
} from './check-voice-session-parity.mjs';

const roots = [];

const DIRECT_CLOSE = `  async close(): Promise<void> {
    this.closing = true;
    this.dispose();
  }`;
const DELEGATING_CLOSE = `  close(): Promise<void> {
    this.closePromise ??= this.closeOnce();
    return this.closePromise;
  }

  private async closeOnce(): Promise<void> {
    this.closing = true;
    this.dispose();
  }`;
const DELEGATING_CLOSE_WITHOUT_DISPOSE = `  close(): Promise<void> {
    this.closePromise ??= this.closeOnce();
    return this.closePromise;
  }

  private async closeOnce(): Promise<void> {
    this.closing = true;
  }`;

const CLOSE_HANDING_TO_FAIL = `  close(): void {
    this.closing = true;
    this.fail();
  }`;

function sessionSource({ events, terminal, pendingMute = true, close = DIRECT_CLOSE }) {
  return `
const DELEGATION_TERMINAL_EVENTS = new Set([
${terminal.map((entry) => `  '${entry}',`).join('\n')}
]);

export class LiveVoiceSession {
  setMuted(muted: boolean): void {
    if (!this.started) {
${pendingMute ? '      this.pendingMuted = muted;' : '      return;'}
      return;
    }
    this.sendMuteState(muted);
  }

  private sendMuteState(muted: boolean): void {
    this.send({ type: muted ? 'session.input_audio.mute' : 'session.input_audio.unmute' });
  }

${close}

  dispose(): void {
    this.disposed = true;
  }

  private fail(): void {
    this.callbacks.onError('dropped');
    this.dispose();
  }

  private handleMessage(payload: string): void {
    switch (parsed.type) {
${events
  .map((event) =>
    event === 'session.closed'
      ? `      case 'session.closed': {\n        this.dispose();\n        return;\n      }`
      : event === 'session.started'
        ? `      case 'session.started': {\n        this.started = true;\n        const pendingMuted = this.pendingMuted;\n        if (pendingMuted !== null) this.sendMuteState(pendingMuted);\n        return;\n      }`
        : `      case '${event}':\n        return;`,
  )
  .join('\n')}
      default:
        return;
    }
  }
}
`;
}

const EVENTS = [
  'session.started',
  'session.input_transcript.delta',
  'session.output_transcript.delta',
  'session.usage.updated',
  'session.closed',
];
const TERMINAL = ['response.completed', 'response.failed'];

function makeRoot(webOverrides = {}, mobileOverrides = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'voice-parity-'));
  roots.push(root);
  for (const [relativePath, overrides] of [
    [WEB_SESSION_PATH, webOverrides],
    [MOBILE_SESSION_PATH, mobileOverrides],
  ]) {
    const absolute = path.join(root, relativePath);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, sessionSource({ events: EVENTS, terminal: TERMINAL, ...overrides }));
  }
  return root;
}

test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('two implementations that handle the same events pass', () => {
  assert.deepEqual(checkVoiceSessionParity(makeRoot()), []);
});

test('follows close delegation while refusing missing cleanup and recursive helpers', () => {
  const source = sessionSource({ events: EVENTS, terminal: TERMINAL }).replace(
    'this.closing = true;\n    this.dispose();',
    'return this.closeOnce();',
  );
  assert.ok(
    readDisposingEndings(
      source.replace(/\n}\s*$/, '\n  private closeOnce() { this.dispose(); }\n}'),
    ).includes('close'),
  );
  assert.equal(readDisposingEndings(source).includes('close'), false);
  assert.equal(
    readDisposingEndings(
      source.replace(/\n}\s*$/, '\n  private closeOnce() { return this.close(); }\n}'),
    ).includes('close'),
    false,
  );
});

test('an event only one surface handles is reported', () => {
  const root = makeRoot({ events: [...EVENTS, 'session.delegation.created'] });
  const failures = checkVoiceSessionParity(root);
  assert.ok(
    failures.some((failure) => failure.includes('only web handles session.delegation.created')),
    failures.join('; '),
  );
});

test('a delegation ending only one surface knows is reported', () => {
  const root = makeRoot({}, { terminal: [...TERMINAL, 'response.cancelled'] });
  const failures = checkVoiceSessionParity(root);
  assert.ok(
    failures.some((failure) => failure.includes('only mobile handles response.cancelled')),
    failures.join('; '),
  );
});

test('a mute dropped before the session starts is reported', () => {
  const failures = checkVoiceSessionParity(makeRoot({ pendingMute: false }));
  assert.ok(
    failures.some((failure) => failure.startsWith('web: a mute chosen')),
    failures.join('; '),
  );
});

test('a close that hands off to a method which disposes passes', () => {
  assert.deepEqual(checkVoiceSessionParity(makeRoot({}, { close: DELEGATING_CLOSE })), []);
});

test('a close that hands off to a method which never disposes is reported', () => {
  const failures = checkVoiceSessionParity(
    makeRoot({}, { close: DELEGATING_CLOSE_WITHOUT_DISPOSE }),
  );
  assert.ok(
    failures.some((failure) =>
      failure.includes('mobile: close ends the session without disposing'),
    ),
    failures.join('; '),
  );
});

test('a close that only hands off to another ending method is reported', () => {
  const failures = checkVoiceSessionParity(makeRoot({}, { close: CLOSE_HANDING_TO_FAIL }));
  assert.ok(
    failures.some((failure) =>
      failure.includes('mobile: close ends the session without disposing'),
    ),
    failures.join('; '),
  );
});

test('the checked-in implementations agree', () => {
  assert.deepEqual(checkVoiceSessionParity(REPO_ROOT), []);
});

test('the checked-in implementations name the same non-empty protocol', () => {
  const web = readFileSync(path.join(REPO_ROOT, WEB_SESSION_PATH), 'utf8');
  const mobile = readFileSync(path.join(REPO_ROOT, MOBILE_SESSION_PATH), 'utf8');
  const events = readHandledEvents(web);
  assert.ok(events.includes('session.started') && events.includes('session.closed'));
  assert.deepEqual(events, readHandledEvents(mobile));
  assert.deepEqual(readDelegationTerminalEvents(web), readDelegationTerminalEvents(mobile));
});

// AUDIT-VOICE-PARITY-INERT-PROOF-CREDIT-01: a proof that is only a comment is no proof.
test('disposal and a pending mute that exist only in comments are refused', () => {
  const source = sessionSource({ events: EVENTS, terminal: TERMINAL })
    .replace(
      'this.closing = true;\n    this.dispose();',
      'this.closing = true;\n    /* this.dispose(); */',
    )
    .replace(
      "case 'session.closed': {\n        this.dispose();",
      "case 'session.closed': {\n        // this.dispose();",
    )
    .replace('      this.pendingMuted = muted;', '      // this.pendingMuted = muted;')
    .replace(
      '        const pendingMuted = this.pendingMuted;\n        if (pendingMuted !== null) this.sendMuteState(pendingMuted);',
      '        // const pendingMuted = this.pendingMuted; this.sendMuteState(pendingMuted);',
    );
  assert.deepEqual(readDisposingEndings(source), ['fail']);
  assert.equal(repliesPendingMute(source), false);
  assert.equal(repliesPendingMute(sessionSource({ events: EVENTS, terminal: TERMINAL })), true);
});

// AUDIT-VOICE-CLOSED-DISPOSE-BRANCH-CREDIT-01: a later case's dispose is not session.closed's.
test('session.closed does not borrow the disposal of a later case', () => {
  const source = sessionSource({ events: EVENTS, terminal: TERMINAL })
    .replace("case 'session.closed': {\n        this.dispose();", "case 'session.closed': {")
    .replace(
      '      default:\n        return;',
      "      case 'session.usage.updated': {\n        this.dispose();\n        return;\n      }\n      default:\n        return;",
    );
  assert.equal(readDisposingEndings(source).includes('session.closed'), false);
  const stacked = sessionSource({ events: EVENTS, terminal: TERMINAL }).replace(
    "case 'session.closed': {",
    "case 'session.closed':\n      case 'session.ended': {",
  );
  assert.ok(readDisposingEndings(stacked).includes('session.closed'));
  const root = makeRoot({}, {});
  const mobile = path.join(root, MOBILE_SESSION_PATH);
  writeFileSync(mobile, source);
  const failures = checkVoiceSessionParity(root);
  assert.ok(
    failures.includes('mobile: session.closed ends the session without disposing it'),
    failures.join('; '),
  );
});

// AUDIT-VOICE-PENDING-MUTE-REPLAY-CREDIT-01: the name alone is not a replay.
test('a session.started branch that never sends the stored mute is refused', () => {
  const unrelated = sessionSource({ events: EVENTS, terminal: TERMINAL }).replace(
    '        const pendingMuted = this.pendingMuted;\n        if (pendingMuted !== null) this.sendMuteState(pendingMuted);',
    '        let pendingMuted = null;\n        if (pendingMuted !== null) this.sendMuteState(pendingMuted);',
  );
  assert.equal(repliesPendingMute(unrelated), false);
  const readNotSent = sessionSource({ events: EVENTS, terminal: TERMINAL }).replace(
    '        if (pendingMuted !== null) this.sendMuteState(pendingMuted);',
    '        this.lastMuted = pendingMuted;',
  );
  assert.equal(repliesPendingMute(readNotSent), false);
  const direct = sessionSource({ events: EVENTS, terminal: TERMINAL }).replace(
    '        const pendingMuted = this.pendingMuted;\n        if (pendingMuted !== null) this.sendMuteState(pendingMuted);',
    '        if (this.pendingMuted !== null) this.sendMuteState(this.pendingMuted);',
  );
  assert.equal(repliesPendingMute(direct), true);
  const failures = checkVoiceSessionParity(makeRoot({}, {}));
  assert.deepEqual(failures, []);
  const root = makeRoot({}, {});
  writeFileSync(path.join(root, WEB_SESSION_PATH), unrelated);
  assert.ok(
    checkVoiceSessionParity(root).includes(
      'web: a mute chosen before the session starts is dropped',
    ),
  );
});
