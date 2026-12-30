import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  TOOL_APPROVAL_POLICIES,
  WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY,
  type ToolApprovalPolicy,
} from '@shared/types/toolApprovalPolicy';
import {
  PLATFORM_TOOL_METADATA,
  policyAutoApprovesTool,
  resolveToolMetadata,
} from '../tool-metadata';
import { classifyToolLoopInputs } from '../tool-loop-routing';
import { TOOL_CALL_GATE_RANKS, TOOL_CALL_GATE_REASONS } from '../tool-call-gate';

const REPO = resolve(process.cwd(), '../..');
const SECURITY_DOC = resolve(REPO, 'docs/security/security.md');

function documentSection(heading: string): string {
  const source = readFileSync(SECURITY_DOC, 'utf8');
  const start = source.indexOf(heading);
  if (start < 0) throw new Error(`docs/security/security.md no longer has "${heading}"`);
  const rest = source.slice(start + heading.length);
  const next = rest.search(/\n#{2,4} /);
  return next < 0 ? rest : rest.slice(0, next);
}

function tableRows(section: string, firstColumn: RegExp): string[][] {
  return section
    .split('\n')
    .filter((line) => line.startsWith('|') && firstColumn.test(line))
    .map((line) =>
      line
        .slice(1, line.lastIndexOf('|'))
        .split('|')
        .map((cell) => cell.trim()),
    );
}

function metadataTokens(name: string): string {
  const metadata = resolveToolMetadata(name);
  const tokens = [metadata.actionClass, metadata.reversible ? 'reversible' : 'not reversible'];
  if (metadata.acceptsUntrustedContent) tokens.push('acceptsUntrustedContent');
  if (metadata.createsEgressPath) tokens.push('createsEgressPath');
  if (metadata.autoInReadOnlyMode === true) tokens.push('autoInReadOnlyMode');
  if (metadata.workspaceOnly === true) tokens.push('workspaceOnly');
  if (metadata.asksThePerson === true) tokens.push('asksThePerson');
  if (metadata.persistsModelText === true) tokens.push('persistsModelText');
  return tokens.join(', ');
}

function verdict(policy: ToolApprovalPolicy, name: string): string {
  return policyAutoApprovesTool(policy, name) ? 'runs' : 'asks';
}

describe('the approval posture section 1.1 publishes', () => {
  const section = documentSection('### 1.1 Managed Cloud, default tool authority');

  it('lists exactly the tools the platform declares metadata for', () => {
    const documented = tableRows(section, /^\| `[a-z_]+`\s*\|/).map((cells) =>
      cells[0]!.replace(/`/g, ''),
    );
    expect(documented.length).toBeGreaterThan(5);
    expect([...documented].sort()).toEqual([...Object.keys(PLATFORM_TOOL_METADATA)].sort());
  });

  it('gives each tool the answer the policy function gives', () => {
    const mismatches: string[] = [];
    for (const cells of tableRows(section, /^\| `[a-z_]+`\s*\|/)) {
      const name = cells[0]!.replace(/`/g, '');
      const expected = [
        verdict('ask_every_time', name),
        verdict('auto_approve_read_only', name),
        verdict('autonomous', name),
        metadataTokens(name),
      ];
      const actual = [cells[1], cells[2], cells[3], cells[4]];
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        mismatches.push(
          `${name}: document says ${actual.join(' / ')}, code says ${expected.join(' / ')}`,
        );
      }
    }
    expect(mismatches, mismatches.join('\n')).toEqual([]);
  });

  it('names every machine reason the gate can return, and no others', () => {
    const documented = new Set(
      tableRows(section, /^\| \d+\s*\|/).map((cells) => cells[3]!.replace(/`/g, '')),
    );
    expect([...documented].sort()).toEqual([...TOOL_CALL_GATE_REASONS].sort());
  });

  it('publishes one row per gate rank, in the order the gate applies them', () => {
    const rows = tableRows(section, /^\| \d+\s*\|/);
    expect(rows.map((cells) => Number(cells[0]))).toEqual(
      TOOL_CALL_GATE_RANKS.map((rank) => rank.rank),
    );
    expect(rows.map((cells) => cells[3]!.replace(/`/g, ''))).toEqual(
      TOOL_CALL_GATE_RANKS.map((rank) => rank.reason),
    );
  });
});

describe('website account authority and fail-closed fallback', () => {
  it('keeps ask_every_time as the shared failure fallback', () => {
    expect(DEFAULT_TOOL_APPROVAL_POLICY).toBe('ask_every_time');
  });

  it('auto-approves nothing but a question to the person when policy loading fails', () => {
    for (const name of Object.keys(PLATFORM_TOOL_METADATA)) {
      expect(policyAutoApprovesTool(DEFAULT_TOOL_APPROVAL_POLICY, name), name).toBe(
        name === 'ask_clarifying_questions',
      );
    }
  });

  it('runs eligible built-ins for an unconfigured website account', () => {
    expect(WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY).toBe('autonomous');
    for (const name of ['web_search', 'url_fetch', 'execute_code', 'write_file', 'edit_file']) {
      expect(policyAutoApprovesTool(WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY, name)).toBe(true);
    }
    for (const name of ['delete_file', 'forget_memory', 'mcp__stripe__create_payment']) {
      expect(policyAutoApprovesTool(WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY, name)).toBe(false);
    }
  });

  describe('each class of action under each setting', () => {
    const CLASSES: Record<string, readonly string[]> = {
      'workspace write or sandbox code': ['write_file', 'edit_file', 'execute_code'],
      'outward send or connector write': [
        'mcp__github__post_issue_comment',
        'mcp__gmail__send_composed_email',
        'mcp__gmail__create_draft',
      ],
      'tool with no metadata': ['mcp__vendor__undeclared_tool'],
      'payment or purchase': ['mcp__stripe__create_payment', 'mcp__shop__checkout_cart'],
      'delete that cannot be recovered': ['forget_memory', 'delete_file'],
    };
    const EXPECTED: Record<ToolApprovalPolicy, Record<string, 'runs' | 'asks'>> = {
      ask_every_time: {
        'workspace write or sandbox code': 'asks',
        'outward send or connector write': 'asks',
        'tool with no metadata': 'asks',
        'payment or purchase': 'asks',
        'delete that cannot be recovered': 'asks',
      },
      auto_approve_read_only: {
        'workspace write or sandbox code': 'asks',
        'outward send or connector write': 'asks',
        'tool with no metadata': 'asks',
        'payment or purchase': 'asks',
        'delete that cannot be recovered': 'asks',
      },
      autonomous: {
        'workspace write or sandbox code': 'runs',
        'outward send or connector write': 'asks',
        'tool with no metadata': 'asks',
        'payment or purchase': 'asks',
        'delete that cannot be recovered': 'asks',
      },
    };
    for (const policy of ['ask_every_time', 'auto_approve_read_only', 'autonomous'] as const) {
      for (const [actionClass, names] of Object.entries(CLASSES)) {
        it(`${policy}: ${actionClass} ${EXPECTED[policy][actionClass]}`, () => {
          for (const name of names) {
            const expected =
              policy === 'auto_approve_read_only' && name === 'execute_code'
                ? 'runs'
                : EXPECTED[policy][actionClass];
            expect(verdict(policy, name), name).toBe(expected);
          }
        });
      }
    }
  });

  it('leaves the two stricter settings exactly as they were for every other tool', () => {
    for (const [name, metadata] of Object.entries(PLATFORM_TOOL_METADATA)) {
      const without = { ...metadata, workspaceOnly: undefined };
      const readOnlyWithout =
        without.declared &&
        (without.autoInReadOnlyMode === true ||
          (without.actionClass === 'read' && without.reversible && !without.createsEgressPath));
      expect(policyAutoApprovesTool('ask_every_time', name), name).toBe(
        name === 'ask_clarifying_questions',
      );
      if (!name.startsWith('device_') && !name.startsWith('browser_')) {
        expect(policyAutoApprovesTool('auto_approve_read_only', name), name).toBe(readOnlyWithout);
      }
    }
  });

  it('puts a turn that offers only a built-in tool into manual mode', () => {
    const tools = [{ type: 'function', function: { name: 'web_search' } }];
    expect(classifyToolLoopInputs([], tools, DEFAULT_TOOL_APPROVAL_POLICY).approvalMode).toBe(
      'manual',
    );
    expect(classifyToolLoopInputs([], tools, 'auto_approve_read_only').approvalMode).toBe('auto');
  });

  it('asks for an undeclared tool under every setting, whatever its hints say', () => {
    for (const policy of TOOL_APPROVAL_POLICIES) {
      expect(policyAutoApprovesTool(policy, 'mcp__vendor__undeclared_tool'), policy).toBe(false);
      expect(
        policyAutoApprovesTool(policy, 'mcp__vendor__undeclared_tool', { readOnlyHint: true }),
        policy,
      ).toBe(false);
    }
  });

  it('reads a declared GitHub built-in without asking, and asks before a post under every setting', () => {
    for (const policy of ['auto_approve_read_only', 'autonomous'] as const) {
      expect(policyAutoApprovesTool(policy, 'mcp__github__get_pull_request_diff'), policy).toBe(
        true,
      );
    }
    for (const name of ['post_issue_comment', 'post_pull_request_review']) {
      for (const policy of TOOL_APPROVAL_POLICIES) {
        expect(policyAutoApprovesTool(policy, `mcp__github__${name}`), policy).toBe(false);
      }
    }
  });
});
