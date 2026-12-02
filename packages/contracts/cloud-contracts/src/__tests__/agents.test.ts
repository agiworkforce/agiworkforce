import { describe, expect, it } from 'vitest';
import { TOOL_APPROVAL_POLICIES } from '@agiworkforce/types';
import {
  AGENT_ENVIRONMENTS,
  AGENT_KINDS,
  AgentConfigSchema,
  AgentCreateRequestSchema,
  AgentVersionSchema,
  ManagedCloudAgentSchema,
} from '../agents';
import { NEW_AGENT_DRAFT } from '../agent-drafts';

const AGENT_ID = '7d1b5c1e-0b3f-4a43-9a43-6b1d0f2b5f11';

// A config as the versions table stored it before approvalPolicy existed.
const { approvalPolicy: _approvalPolicy, ...STORED_BEFORE } = NEW_AGENT_DRAFT;

const MANAGED_AGENT = {
  ...NEW_AGENT_DRAFT,
  name: 'Helper',
  id: AGENT_ID,
  isOwner: true,
  ownerName: null,
  organizationId: null,
  status: 'active',
  visibility: 'private',
  publishedVersion: null,
  hasUnpublishedChanges: false,
  pausedAt: null,
  retiredAt: null,
  createdAt: '2026-11-30T00:00:00.000Z',
  updatedAt: '2026-11-30T00:00:00.000Z',
};

describe('agent approval policy', () => {
  it('parses a config stored before the field existed, leaving it as it was stored', () => {
    expect(STORED_BEFORE).not.toHaveProperty('approvalPolicy');
    const parsed = AgentConfigSchema.parse({ ...STORED_BEFORE, name: 'Old agent' });
    expect(parsed).not.toHaveProperty('approvalPolicy');
    expect(parsed).toEqual({ ...STORED_BEFORE, name: 'Old agent' });
  });

  it('parses a published version whose stored config has no approvalPolicy', () => {
    const version = AgentVersionSchema.parse({
      version: 1,
      note: null,
      publishedAt: '2026-10-01T00:00:00.000Z',
      publishedByName: null,
      config: { ...STORED_BEFORE, name: 'Old agent' },
    });
    expect(version.config).not.toHaveProperty('approvalPolicy');
  });

  it('accepts every tool approval policy and null', () => {
    for (const policy of TOOL_APPROVAL_POLICIES) {
      expect(
        AgentConfigSchema.parse({ ...NEW_AGENT_DRAFT, name: 'A', approvalPolicy: policy })
          .approvalPolicy,
      ).toBe(policy);
    }
    expect(
      AgentConfigSchema.parse({ ...NEW_AGENT_DRAFT, name: 'A', approvalPolicy: null })
        .approvalPolicy,
    ).toBeNull();
  });

  it('refuses an unknown approval policy', () => {
    expect(
      AgentConfigSchema.safeParse({ ...NEW_AGENT_DRAFT, name: 'A', approvalPolicy: 'yolo' })
        .success,
    ).toBe(false);
    expect(
      AgentCreateRequestSchema.safeParse({ name: 'A', approvalPolicy: 'always_allow' }).success,
    ).toBe(false);
  });

  it('lets a create request leave the policy out', () => {
    expect(AgentCreateRequestSchema.safeParse({ name: 'A' }).success).toBe(true);
    expect(AgentCreateRequestSchema.safeParse({ name: 'A', environment: 'computer' }).success).toBe(
      true,
    );
    expect(AgentCreateRequestSchema.safeParse({ name: 'A', environment: 'desktop' }).success).toBe(
      false,
    );
  });
});

describe('managed cloud agent identity and presence', () => {
  it('keeps the allowed kinds and environments the migration constrains', () => {
    expect(AGENT_KINDS).toEqual(['assistant', 'specialist']);
    expect(AGENT_ENVIRONMENTS).toEqual(['cloud', 'computer']);
  });

  it('parses an agent from a server that sends none of the new fields', () => {
    const parsed = ManagedCloudAgentSchema.parse(MANAGED_AGENT);
    expect(parsed.kind).toBeUndefined();
    expect(parsed.presence).toBeUndefined();
  });

  it('carries kind, template, environment, thread and presence', () => {
    const parsed = ManagedCloudAgentSchema.parse({
      ...MANAGED_AGENT,
      kind: 'assistant',
      templateId: 'personal-assistant',
      environment: 'computer',
      threadConversationId: '0e1f0c4a-5f55-4d0a-9d3a-3f5d6f2c9a10',
      presence: 'needs_input',
    });
    expect(parsed).toMatchObject({
      kind: 'assistant',
      templateId: 'personal-assistant',
      environment: 'computer',
      threadConversationId: '0e1f0c4a-5f55-4d0a-9d3a-3f5d6f2c9a10',
      presence: 'needs_input',
    });
  });

  it('refuses an unknown kind, environment or presence', () => {
    for (const patch of [
      { kind: 'manager' },
      { environment: 'laptop' },
      { presence: 'done' },
      { templateId: 'Not A Slug' },
    ]) {
      expect(ManagedCloudAgentSchema.safeParse({ ...MANAGED_AGENT, ...patch }).success).toBe(false);
    }
  });
});
