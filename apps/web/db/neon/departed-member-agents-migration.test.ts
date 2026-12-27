// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const directory = path.resolve(__dirname);
const filename = readdirSync(directory).find((name) =>
  name.endsWith('_departed_member_agents.sql'),
)!;
const up = readFileSync(path.join(directory, filename), 'utf8');
const down = readFileSync(
  path.join(directory, 'down', filename.replace(/\.sql$/, '.down.sql')),
  'utf8',
);
const READABLE = 'public.app_org_resource_is_readable(';

describe('agents of a member who left the workspace', () => {
  it('asks for the workspace wherever an agent answers to its builder', () => {
    const policy = up.slice(up.indexOf('create policy user_agents_owner'));
    const readable = policy.slice(policy.indexOf('using ('), policy.indexOf('with check ('));
    expect(readable).toContain('organization_id is null');
    expect(readable).toContain(READABLE);

    const owns = up.slice(
      up.indexOf('create or replace function public.app_owns_user_agent'),
      up.indexOf('drop policy'),
    );
    expect(owns).toContain('agent.organization_id is null');
    expect(owns).toContain(READABLE);
  });

  it('removes its own ledger entry when it is reversed', () => {
    expect(down).toContain(`where filename = '${filename}'`);
  });
});
