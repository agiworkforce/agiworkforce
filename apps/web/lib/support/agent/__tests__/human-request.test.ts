import { describe, expect, it } from 'vitest';

import { acceptsHumanOffer, isExplicitHumanRequest } from '../turn/human-request';
import type { SupportTurnThreadMessage } from '../turn-types';

const message = (
  author: 'user' | 'ai',
  body: string,
  payload: Record<string, unknown> = {},
): SupportTurnThreadMessage => ({
  seq: 1,
  author,
  kind: 'message',
  eventType: null,
  body,
  createdAt: '2026-12-26T10:00:00Z',
  payload,
});

describe('a request for a person', () => {
  it.each([
    'I need a person',
    'I need someone to help me with this',
    'can I get a human on the phone?',
    'Get me someone from the billing team',
    'I want a real person, not a bot',
    'I want someone to look into my account',
    'I need a human to check my refund',
    'I need someone who can explain this charge',
    'I want to speak to a person to cancel my plan',
    'I would like a human being please',
    'can I talk to people at your company',
    'I need a manager now',
    'I need a real person because this is urgent',
  ])('is one: %j', (text) => {
    expect(isExplicitHumanRequest(text)).toBe(true);
  });

  it.each([
    'Can I have a person removed from my team?',
    'Get a person added to my workspace',
    'I need people to see my shared project',
    'Can I get someone invited to a project?',
    'I want a person moved to another workspace',
    'I need someone promoted to admin',
    'I need a manager role on my workspace',
    'Can I have someone join my call?',
    'I need people and permissions set up',
    'Can I get a person’s chats back after they leave?',
    'I need someone to read our shared files',
    'Can I still chat with someone I removed from my team?',
    'How do I email a person an invite?',
    'I want someone who can access my project to lose it',
    'Find me someone in my workspace',
  ])('is not about the customer’s own people: %j', (text) => {
    expect(isExplicitHumanRequest(text)).toBe(false);
  });
});

describe('a yes to an offered person', () => {
  const accepts = (reply: string, answer: string, payload: Record<string, unknown> = {}) =>
    acceptsHumanOffer(answer, [
      message('user', 'My export is empty!!'),
      message('ai', reply, { humanOffered: true, turn: 'answer', abstention: null, ...payload }),
      message('user', answer),
    ]);

  it.each([
    ['Do you want a person to look into it?', 'yes'],
    ['Would you like me to ask the support team to take over?', 'ok'],
    ['Shall I hand this to a specialist?', 'sure'],
    ['Open Settings, then Data. If it stays empty, a person can look at it.', 'yes please'],
    ["I couldn't check your account. A person on the support team can look into it.", 'ok'],
    ['I could not verify it.', 'yes please'],
  ])('after %j is taken as one: %j', (reply, answer) => {
    expect(accepts(reply, answer)).toBe(true);
  });

  it.each([
    ['Open Settings, then Data, and choose Export data. It is ready in a few minutes.', 'ok'],
    ['Open Settings, then Data, and choose Export data. It is ready in a few minutes.', 'yes'],
    ['Open Settings, then Data. If it stays empty, a person can look at it.', 'ok'],
    ['Is your team member able to sign in?', 'yes'],
    ['Did someone else change the project?', 'yes'],
    ['Do you want to add a person to your team?', 'yes'],
    ['Do you want the person you invited to edit it?', 'yes please'],
    ['A person on the support team can help too. Which app are you using?', 'yes'],
    ['Would you like to have a person removed from the workspace?', 'yes'],
  ])('after %j is not one: %j', (reply, answer) => {
    expect(accepts(reply, answer)).toBe(false);
  });

  it('is taken from every reply that says we could not help', () => {
    expect(
      accepts('A person on the support team can help.', 'ok', { abstention: 'no_relevant_source' }),
    ).toBe(true);
  });
});
