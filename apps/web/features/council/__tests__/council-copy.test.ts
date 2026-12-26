import { describe, expect, it } from 'vitest';

import { memberName, starterName } from '../lib/council-copy';

const german = (key: string, english: string) =>
  key === 'council.role.critic' ? 'Kritiker' : english;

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
