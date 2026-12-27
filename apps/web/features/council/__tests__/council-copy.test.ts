import { describe, expect, it } from 'vitest';
import type { CouncilHold } from '@agiworkforce/cloud-contracts';

import { holdSentence, memberName, starterName } from '../lib/council-copy';

const GERMAN: Record<string, string> = {
  'council.role.critic': 'Kritiker',
  'council.hold.person': 'Sie haben den Council pausiert.',
  'council.hold.notStarted': 'Der Council konnte gerade nicht weitermachen.',
  'council.hold.agentShare': 'Ein Agent hat seinen Anteil verbraucht.',
};
const german = (key: string, english: string) => GERMAN[key] ?? english;

describe('the names of a council', () => {
  it('says a role in the reader’s language and keeps the number that tells two apart', () => {
    const critic = { role: 'critic', roleLabel: 'Critic' };
    expect(memberName(german, { ...critic, name: 'Critic' })).toBe('Kritiker');
    expect(memberName(german, { ...critic, name: 'Critic 2' })).toBe('Kritiker 2');
    expect(memberName(german, { ...critic, name: 'Critic at large' })).toBe('Critic at large');
  });

  it('keeps the server’s word for what this app does not know yet', () => {
    expect(memberName(german, { role: 'historian', roleLabel: 'Historian' })).toBe('Historian');
    expect(starterName(german, 'gardening', 'Gardening')).toBe('Gardening');
  });
});

describe('what a held council waits for', () => {
  const server = 'Said by the server.';

  it('is said in the reader’s language, also where the reason alone does not say it', () => {
    const say = (reason: CouncilHold['reason'], detail: CouncilHold['detail'] = null) =>
      holdSentence(german, { reason, detail, message: server });
    expect(say('person')).toBe('Sie haben den Council pausiert.');
    expect(say('person', 'not_started')).toBe('Der Council konnte gerade nicht weitermachen.');
    expect(say('spend_limit', 'agent_share')).toBe('Ein Agent hat seinen Anteil verbraucht.');
  });

  it('keeps the server’s sentence for a usage limit, which is about this account', () => {
    expect(holdSentence(german, { reason: 'usage_limit', detail: null, message: server })).toBe(
      server,
    );
  });
});
