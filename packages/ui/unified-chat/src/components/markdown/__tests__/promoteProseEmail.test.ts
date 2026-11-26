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
