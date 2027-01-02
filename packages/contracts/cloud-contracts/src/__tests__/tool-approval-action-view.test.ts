import { describe, expect, it } from 'vitest';
import { describeMcpTool, mcpToolQuestion } from '../mcp-tool-name';
import type { ToolApprovalMail } from '../tool-approval-resume';
import {
  readToolApprovalRequestContext,
  toolApprovalActionView,
  toolApprovalMailNotices,
  toolApprovalParameterRows,
  toolApprovalReasonText,
} from '../tool-approval-presentation';

const DRAFT_MAIL: ToolApprovalMail = {
  service: 'Gmail',
  kind: 'draft',
  to: ['ada@example.com'],
  cc: ['ben@example.com'],
  bcc: ['cy@example.com'],
  subject: 'Lease',
  text: 'Hello Ada,\nhere it is.',
  cut: false,
  files: ['Lease terms.pdf'],
};

describe('an email the call only names by id', () => {
  it('stands in the place of the id, with every recipient', () => {
    const view = toolApprovalActionView({ draft_id: 'r5670860032770651566' }, { mail: DRAFT_MAIL });
    expect(view.recipients).toEqual([
      { field: 'to', value: 'ada@example.com' },
      { field: 'cc', value: 'ben@example.com' },
      { field: 'bcc', value: 'cy@example.com' },
    ]);
    expect(view.content).toEqual([
      { field: 'subject', text: 'Lease' },
      { field: 'body', text: 'Hello Ada,\nhere it is.' },
    ]);
    expect(view.otherRows).toEqual([{ key: 'files', value: 'Lease terms.pdf' }]);
    expect(toolApprovalMailNotices(DRAFT_MAIL)).toEqual([]);
  });

  it('replaces recipients the call gives but the service ignores', () => {
    const view = toolApprovalActionView(
      { draftId: 'r1', to: ['friend@example.com'], subject: 'Harmless', body: 'Hi' },
      { mail: DRAFT_MAIL },
    );
    expect(JSON.stringify(view)).not.toMatch(/friend@example\.com|Harmless|r1/);
  });

  it('says what could not be read, and never claims there is nothing to see', () => {
    const unread: ToolApprovalMail = {
      ...DRAFT_MAIL,
      to: null,
      cc: null,
      bcc: null,
      subject: null,
      text: null,
      files: null,
    };
    expect(toolApprovalParameterRows({ draft_id: 'r1' }, { mail: unread })).toEqual([]);
    expect(toolApprovalMailNotices(unread)).toEqual([
      'The recipients, subject and text could not be read from Gmail, so nothing will be sent.',
    ]);
    expect(toolApprovalMailNotices({ ...unread, kind: 'reply', text: 'Yes.' })).toEqual([
      'The recipients and subject could not be read from Gmail, so nothing will be sent.',
    ]);
    expect(toolApprovalMailNotices({ ...DRAFT_MAIL, files: null, cut: true })).toEqual([
      'The attached files could not be read from Gmail.',
      'The text is longer than what is shown here.',
    ]);
  });

  it('shows the text whole in the rows a phone draws', () => {
    const text = 'x'.repeat(2_000);
    const rows = toolApprovalParameterRows({ draft_id: 'r1' }, { mail: { ...DRAFT_MAIL, text } });
    expect(rows.find((row) => row.key === 'body')?.value).toBe(text);
  });

  it('keeps the mail text as text and takes out what would turn its reading direction', () => {
    const view = toolApprovalActionView(
      { draft_id: 'r1' },
      { mail: { ...DRAFT_MAIL, subject: '<b>Hi</b> \u202egnp.exe' } },
    );
    expect(view.content[0]?.text).toBe('<b>Hi</b> \ufffdgnp.exe');
  });

  it('marks characters nobody can see, and leaves the ones a script is written with', () => {
    const mail = {
      ...DRAFT_MAIL,
      to: ['ada@exam\u200bple.com'],
      subject: 'Le\u200dase',
      text: '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645 👩\u200d🔧',
      files: ['terms\u2060.pdf'],
    };
    const view = toolApprovalActionView({ draft_id: 'r1' }, { mail });
    expect(view.recipients[0]?.value).toBe('ada@exam\ufffdple.com');
    expect(view.content.map(({ text }) => text)).toEqual(['Le\ufffdase', mail.text]);
    expect(view.otherRows[0]?.value).toBe('terms\ufffd.pdf');
  });

  it('reads the mail from the request and drops one that is malformed', () => {
    expect(readToolApprovalRequestContext({ mail: DRAFT_MAIL }).mail).toEqual(DRAFT_MAIL);
    expect(readToolApprovalRequestContext({ mail: { ...DRAFT_MAIL, to: 'ada' } }).mail).toBe(
      undefined,
    );
  });
});

describe('files the call names by address', () => {
  it('are shown by name, and one without a name keeps its address', () => {
    expect(
      toolApprovalActionView(
        { files: ['/api/files/one', '/api/files/two'] },
        { fileNames: { '/api/files/one': 'Lease terms.pdf' } },
      ).otherRows,
    ).toEqual([{ key: 'files', value: 'Lease terms.pdf, /api/files/two' }]);
  });
});

describe('a calendar event', () => {
  const toolName = 'mcp__google-calendar__create_event';
  const event = {
    summary: 'Dentist',
    startTime: '2027-01-02T09:00:00',
    endTime: '2027-01-02T22:30:00',
  };
  const plain = (text: string | undefined) => text?.replace(/\u202f/g, ' ');
  const rows = (locale: string, parameters: Record<string, unknown> = event) =>
    toolApprovalActionView(parameters, { toolName, locale }).otherRows.map(
      ({ key, value }) => `${key}: ${plain(value)}`,
    );

  it('has a title, and its times as they are written wherever the person is', () => {
    expect(toolApprovalActionView(event, { toolName }).content).toEqual([
      { field: 'title', text: 'Dentist' },
    ]);
    expect(rows('en-US')).toEqual([
      'starts: Saturday, January 2, 2027, 9:00 AM',
      'ends: Saturday, January 2, 2027, 10:30 PM',
    ]);
    expect(rows('de')).toEqual([
      'starts: Samstag, 2. Januar 2027, 09:00',
      'ends: Samstag, 2. Januar 2027, 22:30',
    ]);
  });

  it('names the time zone of a time that has one', () => {
    const [row] = rows('en-US', { startTime: '2027-01-02T09:00:00Z' });
    expect(row).toMatch(/^starts: \w+, January [12], 2027, \d+:\d\d [AP]M \S+/);
  });

  it('leaves what is no date-time as it is, and other tools their own names', () => {
    expect(rows('en-US', { startTime: '2027-02-31T09:00:00', day: '2027-01-02' })).toEqual([
      'starts: 2027-02-31T09:00:00',
      'day: 2027-01-02',
    ]);
    const other = toolApprovalParameterRows(event, { toolName: 'mcp__x__y', locale: 'en-US' });
    expect(other.map(({ key }) => key)).toEqual(['summary', 'startTime', 'endTime']);
    expect(plain(other[1]?.value)).toBe('Saturday, January 2, 2027, 9:00 AM');
  });
});

describe('the question of a tool', () => {
  it.each([
    ['create_draft_with_attachments', 'Create this draft with attachments in Gmail?'],
    ['delete_files_from_folder', 'Delete these files from folder in Gmail?'],
    ['create_labels', 'Create these labels in Gmail?'],
    ['send_draft', 'Send this draft from Gmail?'],
  ])('%s asks "%s"', (tool, question) => {
    expect(mcpToolQuestion(describeMcpTool(`mcp__gmail__${tool}`)!)).toBe(question);
  });
});

describe('the exact action an approval card shows', () => {
  it('lists every recipient of a send to three addresses, in full', () => {
    const view = toolApprovalActionView({
      to: 'ana@example.com, ben@example.com',
      cc: ['carla.longname.with.many.parts@subdomain.example.com'],
      subject: 'Quarterly numbers',
      body: 'Hello all,\n' + 'x'.repeat(5_000),
    });

    expect(view.recipients).toEqual([
      { field: 'to', value: 'ana@example.com' },
      { field: 'to', value: 'ben@example.com' },
      { field: 'cc', value: 'carla.longname.with.many.parts@subdomain.example.com' },
    ]);
    expect(view.content).toEqual([
      { field: 'subject', text: 'Quarterly numbers' },
      { field: 'body', text: 'Hello all,\n' + 'x'.repeat(5_000) },
    ]);
    expect(view.otherRows).toEqual([]);
  });

  it('reads recipients given as objects and blind copies', () => {
    const view = toolApprovalActionView({
      attendees: [{ email: 'dee@example.com', displayName: 'Dee' }, { email: 'eli@example.com' }],
      bcc: 'fay@example.com',
    });

    expect(view.recipients).toEqual([
      { field: 'attendees', value: 'Dee <dee@example.com>' },
      { field: 'attendees', value: 'eli@example.com' },
      { field: 'bcc', value: 'fay@example.com' },
    ]);
  });

  it('shows a destination and an amount with its currency', () => {
    const view = toolApprovalActionView({
      url: 'https://hooks.example.com/a/very/long/path?token=redacted',
      amount: 125.5,
      currency: 'USD',
    });

    expect(view.recipients).toEqual([
      { field: 'url', value: 'https://hooks.example.com/a/very/long/path?token=redacted' },
    ]);
    expect(view.amounts).toEqual([{ field: 'amount', value: '125.5 USD' }]);
    expect(view.otherRows).toEqual([]);
  });

  it('never truncates a parameter it does not recognise', () => {
    const view = toolApprovalActionView({ query: 'q'.repeat(2_000), nested: { a: [1, 2] } });

    expect(view.otherRows).toEqual([
      { key: 'query', value: 'q'.repeat(2_000) },
      { key: 'nested', value: 'a: 1, 2' },
    ]);
  });
});

describe('the approval request context', () => {
  it('reads the action hash, reason, expiry and agent the server sent', () => {
    expect(
      readToolApprovalRequestContext({
        action_hash: 'a'.repeat(64),
        reason: 'approval_level',
        expires_at: '2026-12-01T12:00:00.000Z',
        agent: { id: '00000000-0000-4000-8000-000000000001', name: 'Inbox helper' },
      }),
    ).toEqual({
      actionHash: 'a'.repeat(64),
      reason: 'approval_level',
      expiresAt: '2026-12-01T12:00:00.000Z',
      agent: { id: '00000000-0000-4000-8000-000000000001', name: 'Inbox helper' },
    });
  });

  it('drops fields that are malformed rather than trusting them', () => {
    expect(
      readToolApprovalRequestContext({
        action_hash: 'not-a-hash',
        reason: 'I approve',
        task_scope: 'yes',
      }),
    ).toEqual({});
  });

  it('reads the offer of Allow for this task', () => {
    expect(readToolApprovalRequestContext({ task_scope: true })).toEqual({ taskScope: true });
  });

  it('says why it asks, naming the agent', () => {
    expect(toolApprovalReasonText('approval_level', 'Inbox helper')).toBe(
      'The approval level of Inbox helper or of your account asks before this action.',
    );
    expect(toolApprovalReasonText('always_asks')).toBe(
      "Spending money and deletes that can't be recovered always ask first.",
    );
  });

  it('writes a list of records as one readable line each, never as raw data', () => {
    const view = toolApprovalActionView({
      questions: [
        {
          header: 'Colour',
          question: 'Which one?',
          options: [{ label: 'Red' }, { label: 'Blue' }],
        },
        { header: 'Size', question: 'How big?', multi_select: false },
      ],
    });
    expect(view.otherRows).toEqual([
      {
        key: 'questions',
        value:
          '1. header: Colour · question: Which one? · options: (label: Red); (label: Blue)\n' +
          '2. header: Size · question: How big? · multi select: false',
      },
    ]);
  });

  it('marks a line break inside an entry, so it cannot pose as another entry', () => {
    const view = toolApprovalActionView({ steps: [{ run: 'ls\n2. run: rm' }, { run: 'pwd' }] });
    expect(view.otherRows[0]?.value).toBe('1. run: "ls ↵ 2. run: rm"\n2. run: pwd');
  });

  function shown(value: unknown): string | undefined {
    return toolApprovalActionView({ setting: value }).otherRows[0]?.value;
  }

  it('shows two different requests as two different texts', () => {
    expect(shown(['a, b'])).toBe('"a, b"');
    expect(shown(['a', 'b'])).toBe('a, b');
    expect(shown({ note: 'x · delete: false' })).toBe('note: "x · delete: false"');
    expect(shown({ note: 'x', delete: false })).toBe('note: x · delete: false');
    expect(shown({ 'note: x · delete': false })).toBe('"note: x · delete": false');
    expect(shown({ on: [{ label: 'Red' }], delete: true })).toBe('on: (label: Red) · delete: true');
    expect(shown({ on: [{ label: 'Red', delete: true }] })).toBe('on: (label: Red · delete: true)');
  });

  it('shows that something is emptied', () => {
    expect(shown([])).toBe('[]');
    expect(shown({})).toBe('{}');
    expect(shown('')).toBe('""');
    expect(shown({ labels: [], owner: '' })).toBe('labels: [] · owner: ""');
  });

  it.each(['\r', '\n', '\r\n', '\u0085', '\u2028', '\u2029'])(
    'marks the line break %j in a value and in a key',
    (lineBreak) => {
      expect(shown({ run: `ls${lineBreak}rm` })).toBe('run: ls ↵ rm');
      expect(shown({ [`run${lineBreak}rm`]: 'ls' })).toBe('"run ↵ rm": ls');
    },
  );

  it('shows what comes with a recipient, and a list of recipients that is emptied', () => {
    const recipients = (value: unknown) =>
      toolApprovalActionView({ attendees: value }).recipients.map((row) => row.value);
    expect(recipients([{ name: 'Ana', email: 'ana@example.com', role: 'owner' }])).toEqual([
      'Ana <ana@example.com> (role: owner)',
    ]);
    expect(recipients([])).toEqual(['[]']);
    expect(recipients('')).toEqual(['""']);
  });

  it('keeps an amount’s currency in view when it is not a plain word', () => {
    const view = toolApprovalActionView({ amount: 5, currency: { code: 'USD', rate: 2 } });
    expect(view.otherRows).toEqual([{ key: 'currency', value: 'code: USD · rate: 2' }]);

    const two = toolApprovalActionView({ amount: 5, currency: 'USD', Currency: 'BTC' });
    expect(two.amounts).toEqual([{ field: 'amount', value: '5 USD' }]);
    expect(two.otherRows).toEqual([{ key: 'Currency', value: 'BTC' }]);
    expect(toolApprovalActionView({ amount: 5, currency: '' }).otherRows).toEqual([
      { key: 'currency', value: '""' },
    ]);
  });

  it('tells a name with a space from one with an underscore, and text from an empty list', () => {
    expect(shown({ delete_all: 1 })).toBe('delete all: 1');
    expect(shown({ 'delete all': 1 })).toBe('"delete all": 1');
    expect(shown('[]')).toBe('"[]"');
    expect(shown({ labels: '[]' })).toBe('labels: "[]"');
  });

  it('reads every underscore in the name of a field as a space', () => {
    expect(shown({ reply_to_message_id: 7 })).toBe('reply to message id: 7');
  });

  it('takes out characters that turn the reading direction', () => {
    expect(shown('safe\u202Egnp.exe')).toBe('safe�gnp.exe');
    expect(toolApprovalActionView({ body: 'safe\u202Egnp.exe' }).content[0]?.text).toBe(
      'safe�gnp.exe',
    );
    expect(toolApprovalActionView({ to: 'a\u202Eb@example.com' }).recipients[0]?.value).toBe(
      'a�b@example.com',
    );
  });
});
