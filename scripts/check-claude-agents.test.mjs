import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkAgents, parseFrontmatter, readAgents, repoEnv } from './check-claude-agents.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const env = { skillExists: (name) => name === 'known', skillLinked: (name) => name === 'known' };
const agent = (file, frontmatter, body = 'Instructions.') => ({
  file,
  text: `---\n${frontmatter}\n---\n\n${body}\n`,
});
const valid =
  'name: web-engineer\ndescription: Builds web features.\nmodel: sonnet\ndisallowedTools: Agent, Workflow';

test('a well-formed agent in a department folder passes', () => {
  const result = checkAgents([agent('.claude/agents/engineering/web-engineer.md', valid)], env);
  assert.deepEqual(result.errors, []);
});

test('refuses what claude plugin validate accepts: a colon name, an unknown colour, a duplicate name', () => {
  const result = checkAgents(
    [
      agent('.claude/agents/a/one.md', `${valid}\ncolor: teal`),
      agent('.claude/agents/b/two.md', valid),
      agent('.claude/agents/c/three.md', 'name: probe:bad\ndescription: x\ntools: Read'),
    ],
    env,
  );
  assert.ok(result.errors.some((error) => error.includes('color "teal"')));
  assert.ok(result.errors.some((error) => error.includes('only one would load')));
  assert.ok(result.errors.some((error) => error.includes('lowercase words joined by hyphens')));
});

test('refuses unknown and refused fields, full model IDs and bad effort', () => {
  const result = checkAgents(
    [
      agent(
        '.claude/agents/x.md',
        'name: x-agent\ndescription: d\ntools: Read\npermissionMode: bypassPermissions\nmodle: opus\nmodel: provider-model-id-9\neffort: huge',
      ),
    ],
    env,
  );
  const text = result.errors.join('\n');
  assert.match(text, /permissionMode is not allowed/);
  assert.match(text, /unknown field modle/);
  assert.match(text, /model "provider-model-id-9"/);
  assert.match(text, /effort "huge"/);
});

test('the main session stays the only coordinator', () => {
  const noAllowlist = checkAgents(
    [agent('.claude/agents/x.md', 'name: x-agent\ndescription: d')],
    env,
  );
  assert.ok(
    noAllowlist.errors.some((error) => error.includes('disallowedTools must include Agent')),
  );
  const allowlisted = checkAgents(
    [agent('.claude/agents/x.md', 'name: x-agent\ndescription: d\ntools: Read, Agent')],
    env,
  );
  assert.ok(allowlisted.errors.some((error) => error.includes('tools must not include Agent')));
});

test('preloaded skills must exist and be linked; block lists parse', () => {
  const result = checkAgents(
    [
      agent(
        '.claude/agents/x.md',
        'name: x-agent\ndescription: d\ntools: Read\nskills:\n  - known\n  - missing',
      ),
    ],
    env,
  );
  assert.deepEqual(result.errors, [
    '.claude/agents/x.md: skill missing has no .agents/skills/missing/SKILL.md',
  ]);
});

test('non-agent files, missing frontmatter, built-in names and long descriptions are refused', () => {
  const result = checkAgents(
    [
      { file: '.claude/agents/README.md', text: '# Agents\n' },
      { file: '.claude/agents/notes.txt', text: 'x' },
      agent('.claude/agents/p.md', 'name: plan\ndescription: d\ntools: Read'),
      agent(
        '.claude/agents/l.md',
        `name: long-agent\ndescription: ${'x'.repeat(401)}\ntools: Read`,
      ),
    ],
    env,
  );
  const text = result.errors.join('\n');
  assert.match(text, /README\.md: does not start with a --- frontmatter block/);
  assert.match(text, /notes\.txt: only agent definitions/);
  assert.match(text, /collides with a built-in agent/);
  assert.match(text, /401 characters/);
});

test('the intentional Explore override is allowed', () => {
  const result = checkAgents(
    [
      agent(
        '.claude/agents/Explore.md',
        'name: Explore\ndescription: d\ntools: Read\nexperimental:\n  cacheTtl: 1h',
      ),
    ],
    env,
  );
  assert.deepEqual(result.errors, []);
  assert.equal(
    parseFrontmatter('---\nexperimental:\n  cacheTtl: 1h\n---\n').data.experimental.cacheTtl,
    '1h',
  );
});

test('the repository agents pass', () => {
  const result = checkAgents(readAgents(ROOT), repoEnv(ROOT));
  assert.deepEqual(result.errors, []);
  assert.ok(result.count >= 5);
});
