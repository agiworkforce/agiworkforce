import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { resources } from '@agiworkforce/i18n';
import {
  toolApprovalMailNotices,
  type ToolApprovalMail,
  type ToolApprovalRequestContext,
  type ToolApprovalSay,
} from '@agiworkforce/cloud-contracts';
import { approvalWords } from './approval-words';
import { ToolApprovalCard } from './ToolApprovalCard';

const english: ToolApprovalSay = (_key, text, values) =>
  text.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => values?.[name] ?? '');

const DRAFT: ToolApprovalMail = {
  service: 'Gmail',
  kind: 'draft',
  to: ['ada@example.com'],
  cc: ['ben@example.com'],
  bcc: ['cy@example.com'],
  subject: 'Lease',
  text: 'Hello Ada, <b>here</b> it is.',
  cut: false,
  files: ['Lease terms.pdf'],
};
const UNREAD: ToolApprovalMail = {
  ...DRAFT,
  to: null,
  cc: null,
  bcc: null,
  subject: null,
  text: null,
  files: null,
};

function ask(
  tool: string,
  parameters: Record<string, unknown>,
  request: ToolApprovalRequestContext = {},
): string {
  render(
    <ToolApprovalCard
      toolCallId="call-1"
      {...approvalWords(`mcp__gmail__${tool}`, english)}
      parameters={parameters}
      request={request}
      review={{ riskTier: 'high', destructive: false, scopes: ['once'] }}
      decided={false}
      onDecide={vi.fn()}
    />,
  );
  return document.body.textContent ?? '';
}

describe('the question before an event is saved', () => {
  it('has a title and times a person reads', () => {
    render(
      <ToolApprovalCard
        toolCallId="call-1"
        {...approvalWords('mcp__google-calendar__create_event', english)}
        parameters={{
          summary: 'Dentist',
          startTime: '2027-01-02T09:00:00',
          endTime: '2027-01-02T10:00:00',
        }}
        decided={false}
        onDecide={vi.fn()}
      />,
    );
    const text = document.body.textContent?.replace(/\u202f/g, ' ') ?? '';
    expect(text).toContain('titleDentist');
    expect(text).toContain('startsSaturday, January 2, 2027, 9:00 AM');
    expect(text).toContain('endsSaturday, January 2, 2027, 10:00 AM');
    expect(text).not.toMatch(/summary|T09:00/i);
  });
});

describe('the question before an email leaves', () => {
  it('names who gets a draft, its subject, its text and its files', () => {
    const text = ask('send_draft', { draft_id: 'r5670860032770651566' }, { mail: DRAFT });
    expect(text).toContain('Send this draft from Gmail?');
    for (const shown of ['ada@example.com', 'ben@example.com', 'cy@example.com', 'Lease']) {
      expect(screen.getByText(shown)).toBeInTheDocument();
    }
    expect(screen.getByText('Hello Ada, <b>here</b> it is.')).toBeInTheDocument();
    expect(screen.getByText('Lease terms.pdf')).toBeInTheDocument();
    expect(text).not.toContain('r5670860032770651566');
  });

  it('names who gets a reply and the conversation', () => {
    const text = ask(
      'reply',
      { messageId: '19a', body: 'Friday works.' },
      { mail: { ...DRAFT, kind: 'reply', cc: [], bcc: [], text: 'Friday works.', files: [] } },
    );
    expect(text).toContain('Reply from Gmail?');
    expect(text).toContain('ada@example.com');
    expect(text).toContain('Lease');
    expect(text.match(/Friday works\./g)).toHaveLength(1);
    expect(text).not.toContain('19a');
  });

  it('is asked all the same when Gmail did not answer, and says so', () => {
    const text = ask('send_draft', { draft_id: 'r567' }, { mail: UNREAD });
    expect(text).toContain(
      'The recipients, subject and text could not be read from Gmail, so nothing will be sent.',
    );
    expect(text).not.toContain('No parameters.');
    expect(screen.getByRole('button', { name: 'Allow' })).toBeEnabled();
  });

  it('shows attached files by name', () => {
    const text = ask(
      'create_draft_with_attachments',
      { to: ['ada@example.com'], subject: 'Lease', body: 'Hi', files: ['/api/files/f591d7fc'] },
      { fileNames: { '/api/files/f591d7fc': 'Lease terms.pdf' } },
    );
    expect(text).toContain('Create this draft with attachments in Gmail?');
    expect(text).toContain('Lease terms.pdf');
    expect(text).not.toContain('f591d7fc');
  });

  it('never shows the raw name of a parameter', () => {
    const text = ask('label_message', { messageId: '19a', label_ids: ['x'] });
    expect(text).toContain('Message id');
    expect(text).toContain('Label ids');
    expect(text).not.toMatch(/messageId|label_ids/);
  });

  it.each(Object.keys(resources))('has its words in %s', (language) => {
    const { approval } = resources[language as keyof typeof resources].chat;
    const said: [string, string][] = [];
    const record: ToolApprovalSay = (key, text) => {
      said.push([key, text]);
      return text;
    };
    toolApprovalMailNotices({ ...UNREAD, cut: true }, record);
    toolApprovalMailNotices({ ...UNREAD, kind: 'reply' }, record);
    toolApprovalMailNotices({ ...DRAFT, files: null }, record);
    expect(said).toHaveLength(4);
    for (const [key, text] of said) {
      const translated = approval.mail[key.split('.').pop() as keyof typeof approval.mail];
      expect(translated.includes('{{service}}')).toBe(text.includes('{{service}}'));
      if (language === 'en') expect(translated).toBe(text);
      else expect(translated).not.toBe(text);
    }
    for (const field of ['cc', 'bcc', 'files', 'starts', 'ends'] as const)
      expect(approval.field[field]).toBeTruthy();
  });
});
