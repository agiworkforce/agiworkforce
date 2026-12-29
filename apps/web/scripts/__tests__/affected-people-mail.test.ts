// @vitest-environment node
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { runNotice } from '../affected-people-mail/cli';
import { parseMessage, parseRecipients } from '../affected-people-mail/plan';
import {
  sendBulkTransactionalEmail,
  type SendBulkEmailInput,
} from '@/lib/support/handoff/resend-client';

const NOTICE =
  'Subject: [DRILL] A security incident affected your account\n\nThis is a drill.\n\nWhat happened: a <test> & nothing else.\nSecond line.\n';
const ENV = { AGI_NOTIFICATIONS_FROM_EMAIL: 'notices@example.com', RESEND_API_KEY: 'test-key' };

let folder: string;
let recipients: string;
let message: string;
let printed: string[];
const post = vi.fn();
const query = vi.fn();
const dispose = vi.fn();

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'agi-notice-'));
  recipients = join(folder, 'people.txt');
  message = join(folder, 'notice.txt');
  await writeFile(message, NOTICE);
  printed = [];
  post.mockReset().mockImplementation(async () => Response.json({ id: 'mail-1' }));
  query.mockReset().mockResolvedValue([]);
  dispose.mockReset();
  vi.stubGlobal('fetch', post);
  vi.stubEnv('RESEND_API_KEY', 'test-key');
  vi.stubEnv('VERCEL_ENV', '');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true });
});

const run = (extra: string[] = [], env: Record<string, string | undefined> = ENV) =>
  runNotice(['--recipients', recipients, '--message', message, '--campaign', 'drill-1', ...extra], {
    openDatabase: async () => ({ query, dispose }) as unknown as DatabaseAdapter,
    send: (input: SendBulkEmailInput) => sendBulkTransactionalEmail({ ...input, maxPerSecond: 10 }),
    print: (line) => printed.push(line),
    env,
  });
const outcomes = async () =>
  (await readFile(join(folder, 'drill-1.outcomes.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { to: string; delivered: boolean });

describe('mailing the people an incident affected', () => {
  it('mails nobody without --send and says how many it would mail', async () => {
    await writeFile(recipients, '# the list\na@example.com\nA@Example.com\n\nb@example.com\n');
    expect(await run()).toBe(0);
    expect(post).not.toHaveBeenCalled();
    expect(printed).toContain('To mail now: 2');
    expect(printed.at(-1)).toBe('To send it, add: --send --confirm 2');
  });

  it('refuses to send when the repeated number is not the number of people', async () => {
    await writeFile(recipients, 'a@example.com\nb@example.com\n');
    expect(await run(['--send'])).toBe(2);
    expect(await run(['--send', '--confirm', '3'])).toBe(2);
    expect(post).not.toHaveBeenCalled();
  });

  it('sends each person one message and keeps a private record of who was reached', async () => {
    await writeFile(recipients, 'a@example.com\nuser_one\nuser_gone\n');
    query.mockResolvedValue([{ id: 'user_one', email: 'one@example.com' }]);
    expect(await run(['--send', '--confirm', '2'])).toBe(1);
    expect(post).toHaveBeenCalledTimes(2);
    expect(dispose).toHaveBeenCalledTimes(1);
    const bodies = post.mock.calls.map(([, init]) =>
      JSON.parse((init as RequestInit).body as string),
    );
    expect(bodies.map((body) => body.to).flat()).toEqual(['a@example.com', 'one@example.com']);
    expect(bodies[0].html).toContain('a &lt;test&gt; &amp; nothing else.<br>Second line.');
    expect(printed.join('\n')).toContain(
      'Accounts without an address, tell them another way: user_gone',
    );
    expect(await outcomes()).toHaveLength(2);
    expect((await stat(join(folder, 'drill-1.outcomes.jsonl'))).mode & 0o077).toBe(0);
  });

  it('reaches only the people it missed when the same notice is run again', async () => {
    await writeFile(recipients, 'a@example.com\nb@example.com\n');
    post.mockImplementation(async (_url: string, init: RequestInit) =>
      (init.body as string).includes('b@example.com')
        ? Response.json({ message: 'no' }, { status: 422 })
        : Response.json({ id: 'mail-1' }),
    );
    expect(await run(['--send', '--confirm', '2'])).toBe(1);
    expect(printed.join('\n')).toContain('Not reached: b***@example.com');

    post.mockReset().mockImplementation(async () => Response.json({ id: 'mail-2' }));
    expect(await run(['--send', '--confirm', '1'])).toBe(0);
    expect(post).toHaveBeenCalledTimes(1);
    expect((await outcomes()).filter((outcome) => outcome.delivered)).toHaveLength(2);
    expect(await run(['--send'])).toBe(0);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('starts nothing without a sender and a key', async () => {
    await writeFile(recipients, 'a@example.com\n');
    expect(await run(['--send', '--confirm', '1'], {})).toBe(2);
    expect(post).not.toHaveBeenCalled();
  });
});

describe('what the two files have to hold', () => {
  it('names the lines that are neither an address nor an account', () => {
    expect(() => parseRecipients('a@example.com\nnot an address\n@nobody\n')).toThrow('Lines 2, 3');
  });

  it('refuses a notice with parts still to fill in, and allows the drill mark', () => {
    expect(() => parseMessage('Subject: Important\n\nIt happened on [date].')).toThrow('[date]');
    expect(() => parseMessage('Important\n\nText')).toThrow('Subject');
    expect(parseMessage(NOTICE).subject).toBe('[DRILL] A security incident affected your account');
  });
});
