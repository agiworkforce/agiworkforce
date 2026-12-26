import { describe, expect, it, vi } from 'vitest';

import { pageShape, prepareReport } from '../report-text';
import type { ReportSourceText } from '../sources';

vi.mock('server-only', () => ({}));

const source = (over: Partial<ReportSourceText> = {}): ReportSourceText => ({
  userId: 'user_1',
  type: 'bug',
  subject: null,
  message: 'The list stays empty after a reload.',
  writtenAt: new Date('2026-12-26T10:00:00Z'),
  metadata: {},
  client: {},
  diagnostics: {},
  ...over,
});
const facts = { surface: 'web', appVersion: '1.4.0' } as const;
const prepare = (over: Partial<ReportSourceText> = {}) => prepareReport(source(over), facts);

describe('prepareReport', () => {
  it.each([
    ['Something is broken · Web chat', null],
    ['Incorrect safety refusal · Mobile chat', null],
    ['Bug report · Mobile', null],
    ['bug', null],
    ['Response rated down: Not factually correct', null],
    ['Bug report: The list stays empty', null],
    ['Feature request: The list stays…', null],
    ['Bug report: Sidebar', 'Sidebar'],
    ['Sidebar loses my chats', 'Sidebar loses my chats'],
  ])('reads the subject %j as %j', (subject, expected) => {
    expect(prepare({ subject })!.forModel.subject).toBe(expected);
  });

  it('has the same fingerprint for the same words and app only', () => {
    const one = prepare()!.fingerprint;
    expect(one).toMatch(/^[0-9a-f]{64}$/);
    expect(prepare({ message: ' the LIST  stays\nempty after a reload. ' })!.fingerprint).toBe(one);
    expect(prepare({ subject: 'Bug report: The list stays' })!.fingerprint).toBe(one);
    expect(prepare({ message: 'The list stays empty.' })!.fingerprint).not.toBe(one);
    expect(prepare({ type: 'feature' })!.fingerprint).not.toBe(one);
    expect(prepareReport(source(), { ...facts, surface: 'cli' })!.fingerprint).not.toBe(one);
  });

  it('passes on what happened around it, bounded and without what identifies anybody', () => {
    const { forModel } = prepare({
      client: {
        os: 'iOS',
        osVersion: '17.4',
        deviceModel: 'iPhone 15',
        component: 'settings.billing',
      },
      metadata: { page_path: '/chat/3f2504e0-4f89-41d3-9a0c-0305e82c3301?token=x' },
      diagnostics: {
        recentEvents: [
          ...Array.from({ length: 30 }, (_, index) => ({ message: `error ${index}` })),
          { message: `failed for jane@example.com ${'x'.repeat(1_000)}` },
          { message: 7 },
          null,
        ],
      },
    })!;
    expect(forModel).toMatchObject({
      operating_system: 'iOS 17.4',
      device: 'iPhone 15',
      part_of_the_product: 'settings-billing',
      page: '/chat',
      app_version: '1.4.0',
    });
    expect(forModel.error_messages).toHaveLength(5);
    expect(forModel.error_messages.every((message) => message.length <= 200)).toBe(true);
    expect(JSON.stringify(forModel)).not.toMatch(/jane@|3f2504e0|token|user_1/);
  });

  it('holds a long message to its limit', () => {
    const prepared = prepare({ message: 'word '.repeat(5_000) })!;
    expect(prepared.forModel.message.length).toBeLessThanOrEqual(6_000);
    expect(prepared.searchText.length).toBeLessThanOrEqual(900);
  });

  it('has nothing for a model when nothing can be read', () => {
    for (const message of ['', '…', '😀😀', '\u200B\u200B', '!']) {
      expect(prepare({ message })).toBeNull();
    }
    expect(prepare({ message: '音声が止まる' })).not.toBeNull();
  });
});

describe('pageShape', () => {
  it.each([
    ['/chat/abc-def', '/chat'],
    ['/settings/billing?plan=x', '/settings/billing'],
    ['/projects/secret-launch', '/projects'],
    ['/share/Tok3n', '/share'],
    ['/', '/'],
    ['/3f2504e0/x', null],
    [42, null],
    ['', null],
  ])('reads %j as %j', (path, expected) => {
    expect(pageShape(path)).toBe(expected);
  });
});
