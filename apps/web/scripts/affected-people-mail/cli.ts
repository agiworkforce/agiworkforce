import { appendFile, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { sendBulkTransactionalEmail } from '@/lib/support/handoff/resend-client';
import {
  MailRefusal,
  maskAddress,
  parseMessage,
  parseRecipients,
  reachedBefore,
  type RecordedOutcome,
} from './plan';

const USAGE = [
  'Usage: pnpm notify:affected --recipients <file> --message <file> --campaign <id>',
  '                            [--send --confirm <number of people>]',
  '  Mails every person in the recipients file the same notice. Without --send it',
  '  mails nobody and shows what would happen.',
  '  --recipients  one address or account id (user_...) on a line',
  '  --message     "Subject: ..." on the first line, an empty line, then the text',
  '  --campaign    a name for this notice; use the same one again to finish a run',
  '  --send        really send; --confirm has to repeat the number the preview gave',
  'Procedure: docs/runbooks/personal-data-breach.md, section 5.',
].join('\n');

const QUIET_LOG_LEVEL = 'silent';
const PRIVATE_FILE_MODE = 0o600;
const CAMPAIGN_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/iu;
const VALUE_FLAGS = ['--recipients', '--message', '--campaign', '--confirm'] as const;
type ValueFlag = (typeof VALUE_FLAGS)[number];

export interface NoticeArgs {
  recipients: string;
  message: string;
  campaign: string;
  send: boolean;
  confirm: number | null;
}

export function parseNoticeArgs(argv: readonly string[]): NoticeArgs | null {
  const values = new Map<ValueFlag, string>();
  let send = false;
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === '--send') {
      send = true;
      continue;
    }
    const known = VALUE_FLAGS.find((name) => name === flag);
    const value = argv[index + 1];
    if (!known || value === undefined || value.startsWith('--')) return null;
    values.set(known, value);
    index += 1;
  }
  const recipients = values.get('--recipients');
  const message = values.get('--message');
  const campaign = values.get('--campaign');
  const confirm = values.get('--confirm');
  if (!recipients || !message || !campaign || !CAMPAIGN_RE.test(campaign)) return null;
  if (confirm !== undefined && !/^\d+$/u.test(confirm)) return null;
  return {
    recipients,
    message,
    campaign,
    send,
    confirm: confirm === undefined ? null : Number(confirm),
  };
}

export interface NoticeDependencies {
  openDatabase: () => Promise<DatabaseAdapter>;
  send: typeof sendBulkTransactionalEmail;
  print: (line: string) => void;
  env: Record<string, string | undefined>;
}

async function addressesOf(
  accountIds: readonly string[],
  openDatabase: () => Promise<DatabaseAdapter>,
): Promise<{ addresses: string[]; missing: string[] }> {
  if (accountIds.length === 0) return { addresses: [], missing: [] };
  const db = await openDatabase();
  try {
    const rows = await db.query<{ id: string; email: string | null }>(
      'select id, email from public.profiles where id = any($1::text[])',
      [accountIds],
    );
    const found = new Map(rows.map((row) => [row.id, row.email?.trim() ?? '']));
    return {
      addresses: [...found.values()].filter(Boolean),
      missing: accountIds.filter((id) => !found.get(id)),
    };
  } finally {
    await db.dispose();
  }
}

async function readReport(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw error;
  }
}

/** 0 when everybody was reached or this was a preview, 1 when somebody was not, 2 when nothing was started. */
export async function runNotice(
  argv: readonly string[],
  { openDatabase, send, print, env }: NoticeDependencies,
): Promise<number> {
  const args = parseNoticeArgs(argv);
  if (!args) {
    print(USAGE);
    return 2;
  }
  try {
    const listed = parseRecipients(await readFile(args.recipients, 'utf8'));
    const message = parseMessage(await readFile(args.message, 'utf8'));
    const reportPath = join(dirname(args.recipients), `${args.campaign}.outcomes.jsonl`);
    const reached = reachedBefore(await readReport(reportPath), args.campaign);
    const looked = await addressesOf(listed.accountIds, openDatabase);
    const everyone = new Map(
      [...listed.addresses, ...looked.addresses].map((to) => [to.toLowerCase(), to]),
    );
    const waiting = [...everyone].filter(([key]) => !reached.has(key)).map(([, to]) => to);

    print(`Notice "${args.campaign}": ${message.subject}`);
    print(`People in the file: ${everyone.size + looked.missing.length}`);
    print(`Reached by an earlier run: ${everyone.size - waiting.length}`);
    if (looked.missing.length > 0) {
      print(`Accounts without an address, tell them another way: ${looked.missing.join(', ')}`);
    }
    print(`To mail now: ${waiting.length}`);
    if (!args.send) {
      print('Preview only, nobody was mailed. The text people would read:');
      print(message.text);
      print(`To send it, add: --send --confirm ${waiting.length}`);
      return 0;
    }
    if (waiting.length === 0) {
      print('Nobody is left to mail.');
      return looked.missing.length > 0 ? 1 : 0;
    }
    if (args.confirm !== waiting.length) {
      throw new MailRefusal(
        `--confirm has to be ${waiting.length}, the number of people this would mail.`,
      );
    }
    const from = env['AGI_NOTIFICATIONS_FROM_EMAIL']?.trim();
    if (!from || !env['RESEND_API_KEY']?.trim()) {
      throw new MailRefusal('AGI_NOTIFICATIONS_FROM_EMAIL and RESEND_API_KEY have to be set.');
    }
    await appendFile(reportPath, '', { mode: PRIVATE_FILE_MODE });
    const result = await send({
      from,
      recipients: waiting,
      subject: message.subject,
      text: message.text,
      html: message.html,
      campaignId: args.campaign,
      onOutcome: async (outcome) => {
        const recorded: RecordedOutcome & Record<string, unknown> = {
          at: new Date().toISOString(),
          campaignId: args.campaign,
          ...outcome,
        };
        await appendFile(reportPath, `${JSON.stringify(recorded)}\n`);
        if (!outcome.delivered) {
          print(`Not reached: ${maskAddress(outcome.to)} (${outcome.reason}: ${outcome.detail})`);
        }
      },
    });
    print(`Accepted by the mail service: ${result.delivered} of ${result.attempted}.`);
    print(`Who was reached and who was not is in ${reportPath}`);
    if (result.failed > 0) print('Run the same command again to try the others.');
    return result.failed > 0 || looked.missing.length > 0 ? 1 : 0;
  } catch (error) {
    if (!(error instanceof MailRefusal)) throw error;
    print(`Nobody was mailed. ${error.message}`);
    return 2;
  }
}

async function main(): Promise<void> {
  process.env['LOG_LEVEL'] ??= QUIET_LOG_LEVEL;
  try {
    process.exitCode = await runNotice(process.argv.slice(2), {
      openDatabase: async () => (await import('@/lib/server/neon-db')).getNeonDb(),
      send: async (input) =>
        (await import('@/lib/support/handoff/resend-client')).sendBulkTransactionalEmail(input),
      print: (line) => process.stdout.write(`${line}\n`),
      env: process.env,
    });
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
  await new Promise<void>((done) => process.stdout.write('', () => done()));
  process.exit();
}

if (require.main === module) void main();
