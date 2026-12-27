import { describe, expect, it } from 'vitest';

import {
  customCommandsDelta,
  readAccountCustomCommands,
  settledCustomCommands,
} from '@/features/settings/lib/custom-commands-namespace';

const command = (id: string, name = id) => ({ id, name, description: '', template: name });

describe('custom commands on the account', () => {
  it('tells an account that never kept any from one whose commands were all removed', () => {
    expect(readAccountCustomCommands({})).toBeNull();
    expect(readAccountCustomCommands({ commands: 'x' })).toBeNull();
    expect(readAccountCustomCommands({ commands: [] })).toEqual([]);
    expect(readAccountCustomCommands({ 'command.a': null })).toEqual([]);
  });

  it('puts single entries over the old list, which keeps its order', () => {
    expect(
      readAccountCustomCommands({
        commands: [command('b'), command('a'), command('c')],
        'command.z': command('z'),
        'command.d': command('d'),
        'command.a': command('a', 'renamed'),
        'command.c': null,
      }),
    ).toEqual([command('b'), command('a', 'renamed'), command('d'), command('z')]);
  });

  it('leaves out what it cannot read, and keeps the older value of such a command', () => {
    expect(
      readAccountCustomCommands({
        commands: [command('a'), { id: 7 }],
        'command.a': { id: 'a' },
        'command.b': command('other'),
      }),
    ).toEqual([command('a')]);
  });

  it('keeps nothing of a removed command once the account settles a save', () => {
    const settled = settledCustomCommands({
      commands: [command('a', 'secret prompt'), command('b')],
      'command.a': null,
      'command.c': command('c'),
    });

    expect(settled).toEqual({ commands: [], 'command.b': command('b'), 'command.c': command('c') });
    expect(readAccountCustomCommands(settled)).toEqual([command('b'), command('c')]);
    expect(settledCustomCommands({ ...settled, 'command.b': null, 'command.c': null })).toEqual({
      commands: [],
    });
  });

  it('settles nothing it cannot read', () => {
    const stored = { commands: [command('a')], 'command.a': { id: 'a' } };
    expect(settledCustomCommands(stored)).toBe(stored);
    expect(settledCustomCommands({})).toEqual({});
  });

  it('saves only what differs', () => {
    const account = [command('a'), command('b')];
    expect(customCommandsDelta(account, account)).toBeNull();
    expect(customCommandsDelta(null, [])).toBeNull();
    expect(customCommandsDelta(account, [command('b', 'renamed'), command('c')])).toEqual({
      'command.a': null,
      'command.b': command('b', 'renamed'),
      'command.c': command('c'),
    });
  });
});
