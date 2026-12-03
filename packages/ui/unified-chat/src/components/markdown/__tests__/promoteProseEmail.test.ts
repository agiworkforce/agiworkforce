import { describe, expect, it } from 'vitest';
import { parseEmailBlock, promoteProseEmailDraft } from '../richBlocks';

const DRAFT = [
  '**Subject: Heater repair request this week**',
  '',
  'Hi Sam,',
  '',
  "The heater in my unit isn't working. Could you have it repaired by Friday?",
  '',
  'Thanks,',
  'Alex',
  '',
  'Want a firmer version?',
].join('\n');

describe('promoteProseEmailDraft', () => {
  it('turns a prose email into an email block and keeps the text around it', () => {
    const out = promoteProseEmailDraft(DRAFT);
    expect(
      out.startsWith('```email\nTo:\nSubject: Heater repair request this week\n\nHi Sam,'),
    ).toBe(true);
    expect(out.endsWith('```\n\nWant a firmer version?')).toBe(true);
    const fence = /```email\n([\s\S]*?)\n```/.exec(out)![1]!;
    const parsed = parseEmailBlock(fence);
    expect(parsed?.draft.subject).toBe('Heater repair request this week');
    expect(parsed?.draft.body).toContain('Thanks,\nAlex');
  });

  it('keeps an intro line above the email', () => {
    const out = promoteProseEmailDraft(`Here's a draft:\n\n${DRAFT}`);
    expect(out.startsWith("Here's a draft:\n\n```email\n")).toBe(true);
  });

  it('leaves text alone without a greeting or a sign-off', () => {
    const notEmail = 'Subject: Photosynthesis\n\nPlants turn light into sugar.\n\nThanks,';
    expect(promoteProseEmailDraft(notEmail)).toBe(notEmail);
    const noSignOff = 'Subject: Hello\n\nHi Sam,\n\nSee you soon.';
    expect(promoteProseEmailDraft(noSignOff)).toBe(noSignOff);
  });

  it('leaves an email that is already a block alone', () => {
    const fenced = '```email\nTo:\nSubject: Hi\n\nHi,\n\nThanks,\nA\n```';
    expect(promoteProseEmailDraft(fenced)).toBe(fenced);
  });
});

const TWO_PROSE_DRAFTS = [
  '**Formal**',
  '**Subject: Request for a 12-Month Lease Renewal**',
  '',
  "Dear [Landlord's Name],",
  '',
  'I would like to renew my lease for another 12 months.',
  '',
  'Thank you,',
  '[Your Name]',
  '**Friendly**',
  '**Subject: Can I renew my lease for another year?**',
  '',
  "Hi [Landlord's Name],",
  '',
  "I've enjoyed living here and would love to stay.",
  '',
  'Thanks!',
  '[Your Name]',
].join('\n');

function emailFences(markdown: string): string[] {
  return [...markdown.matchAll(/```email\n([\s\S]*?)\n```/g)].map((match) => match[1]!);
}

describe('promoteProseEmailDraft with several drafts', () => {
  it('promotes every prose draft and keeps each label above its card', () => {
    const out = promoteProseEmailDraft(TWO_PROSE_DRAFTS);
    const fences = emailFences(out);
    expect(fences).toHaveLength(2);
    expect(parseEmailBlock(fences[0]!)?.draft.body.endsWith('Thank you,\n[Your Name]')).toBe(true);
    expect(parseEmailBlock(fences[1]!)?.draft.subject).toBe(
      'Can I renew my lease for another year?',
    );
    expect(out.startsWith('**Formal**\n```email')).toBe(true);
    expect(out).toContain('```\n**Friendly**\n```email');
  });

  it('promotes a prose draft that follows a draft the model already fenced', () => {
    const fenced = [
      '### Formal',
      '```email',
      'Subject: Lease renewal',
      '',
      'Dear Ms Lee,',
      '',
      'Please renew my lease.',
      '',
      'Regards,',
      'Sam',
      '```',
      '',
      '### Friendly',
      'Subject: Staying another year',
      '',
      'Hi Jo,',
      '',
      'Could we renew?',
      '',
      'Cheers,',
      'Sam',
    ].join('\n');
    const out = promoteProseEmailDraft(fenced);
    expect(emailFences(out)).toHaveLength(2);
    expect(out).toContain('### Friendly\n```email\nTo:\nSubject: Staying another year');
    expect(out.startsWith(fenced.split('\n### Friendly')[0]!)).toBe(true);
  });

  it('never takes a plain label right before the next draft as the signature', () => {
    const out = promoteProseEmailDraft(
      [
        'Subject: Lease renewal',
        'Dear Ms Lee,',
        'Please renew my lease.',
        'Thanks,',
        'Sam',
        'Friendly version',
        'Subject: Staying on',
        'Hi Jo,',
        'Can we renew?',
        'Cheers,',
        'Sam',
      ].join('\n'),
    );
    const fences = emailFences(out);
    expect(fences).toHaveLength(2);
    expect(parseEmailBlock(fences[0]!)?.draft.body.endsWith('Thanks,\nSam')).toBe(true);
    expect(out).toContain('```\nFriendly version\n```email');
  });

  it('leaves a Subject line inside a code fence alone', () => {
    const code = '```text\nSubject: Hi\n\nHi Sam,\n\nOk.\n\nThanks,\nA\n```';
    expect(promoteProseEmailDraft(code)).toBe(code);
  });
});

describe('promoteProseEmailDraft subject lines', () => {
  it.each([
    ['Subject: Heater repair', 'Heater repair'],
    ['**Subject:** Heater repair', 'Heater repair'],
    ['**Subject: Heater repair**', 'Heater repair'],
    ['__Subject: Heater repair__  ', 'Heater repair'],
    ['  subject:   Heater   repair  **  ', 'Heater   repair'],
  ])('reads %j', (line, subject) => {
    const draft = promoteProseEmailDraft(
      [line, '', 'Hi Sam,', '', 'Hello there.', '', 'Thanks,', 'Alex'].join('\n'),
    );
    expect(/```email\nTo:\nSubject: ([^\n]*)\n/.exec(draft)?.[1]).toBe(subject);
  });

  it('finishes quickly on a subject line made of long runs of spaces', () => {
    const lines = [
      `Subject: a${' '.repeat(100_000)}b`,
      `**Subject:${' \t'.repeat(50_000)}**x`,
      `Subject: ${'** '.repeat(30_000)}tail`,
    ];
    for (const line of lines) {
      const started = performance.now();
      promoteProseEmailDraft(
        ['Hi Sam,', '', 'Hello there.', '', line, '', 'Thanks,', 'Alex'].join('\n'),
      );
      expect(performance.now() - started).toBeLessThan(2000);
    }
  });
});
