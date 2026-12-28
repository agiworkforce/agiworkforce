import { beforeEach, describe, expect, it, vi } from 'vitest';

type Done = (error: Error | null, stdout: string) => void;
let reply: { error: Error | null; stdout: string } = { error: null, stdout: '' };
const execFile = vi.fn(
  (_file: string, _args: string[], _options: { timeout: number }, done: Done) =>
    done(reply.error, reply.stdout),
);
vi.mock('node:child_process', () => ({ default: { execFile }, execFile }));

const { networkIsLowData } = await import('../networkCost');

describe('whether this Mac should spare the network', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    execFile.mockClear();
    Object.defineProperty(process, 'resourcesPath', {
      value: '/App/Contents/Resources',
      configurable: true,
    });
  });

  it.each([
    ['Low Data Mode', { constrained: true, expensive: false }, true],
    ['a personal hotspot', { constrained: false, expensive: true }, true],
    ['an ordinary network', { constrained: false, expensive: false }, false],
  ])('reads %s from the bundled helper', async (_network, answer, expected) => {
    reply = { error: null, stdout: `${JSON.stringify({ ok: true, ...answer })}\n` };

    await expect(networkIsLowData()).resolves.toBe(expected);
    expect(execFile.mock.calls[0]?.slice(0, 2)).toEqual([
      '/App/Contents/Resources/agi-input',
      ['network'],
    ]);
    expect(execFile.mock.calls[0]?.[2].timeout).toBeGreaterThan(0);
  });

  it.each([
    ['did not run', { error: new Error('ENOENT'), stdout: '' }],
    ['said nothing', { error: null, stdout: '' }],
    ['did not know', { error: null, stdout: '{"ok":false}' }],
  ])('lets updates through when the helper %s', async (_case, answer) => {
    reply = answer;

    await expect(networkIsLowData()).resolves.toBe(false);
  });
});
