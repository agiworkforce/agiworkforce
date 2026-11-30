import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  CLOUD_COMPUTER_RULE_CLASSES,
  CloudComputerRuleSchema,
} from '@agiworkforce/cloud-contracts';

const migration = fs.readFileSync(
  path.resolve(import.meta.dirname, '0455_agent_computer_rules.sql'),
  'utf8',
);
const down = fs.readFileSync(
  path.resolve(import.meta.dirname, 'down/0455_agent_computer_rules.down.sql'),
  'utf8',
);

describe('0455 matches the contract lists for computer rules', () => {
  it('admits exactly the rule classes', () => {
    const keys = /computer_rules - array\[([^\]]+)\]/.exec(migration)?.[1] ?? '';
    expect([...keys.matchAll(/'([a-z_]+)'/g)].map((match) => match[1])).toEqual([
      ...CLOUD_COMPUTER_RULE_CLASSES,
    ]);
  });

  it('admits exactly the rule values', () => {
    const values = /\|\| \(([^)]+)\)/.exec(migration)?.[1] ?? '';
    expect([...values.matchAll(/"([a-z_]+)"/g)].map((match) => match[1])).toEqual([
      ...CloudComputerRuleSchema.options,
    ]);
  });

  it('is reversed by its down file, which names what is lost', () => {
    expect(down).toContain('drop column if exists computer_rules');
    expect(down).toContain('WHAT THIS COSTS');
  });
});
