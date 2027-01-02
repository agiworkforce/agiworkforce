import { describe, expect, it, vi } from 'vitest';

type ConnectorCapabilityModule = typeof import('@/lib/connectors/connector-capability');
type LoggerModule = typeof import('@/lib/logger');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');
type OauthStoreModule = typeof import('@/lib/connectors/oauth-store');
type ConnectorPolicyServiceModule = typeof import('@/lib/services/connector-policy-service');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type HealthSpaceServiceModule = typeof import('@/lib/services/health-space-service');
type AgentTurnConfigModule = typeof import('@/lib/agents/agent-turn-config');
type MailSendModule = typeof import('@/lib/connectors/mail-send');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<UserConnectorToolsModule>()),
  getUserActiveConnectorIds: vi.fn(),
  getUserGithubInstallations: vi.fn(),
}));
vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<OauthStoreModule>()),
  getUserConnectorOAuthGrantSummaries: vi.fn(),
}));
vi.mock('@/lib/connectors/offered-connectors', () => ({
  GITHUB_CONNECTOR_ID: 'github',
  offeredConnectorIds: vi.fn(() => []),
}));
vi.mock('@/lib/services/connector-policy-service', async (importOriginal) => ({
  ...(await importOriginal<ConnectorPolicyServiceModule>()),
  readConnectorPolicy: vi.fn(),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(),
}));
vi.mock('@/lib/services/health-space-service', async (importOriginal) => ({
  ...(await importOriginal<HealthSpaceServiceModule>()),
  isHealthSpaceConnector: (id: string) => id === 'epic-fhir',
}));
vi.mock('@/lib/agents/agent-turn-config', async (importOriginal) => ({
  ...(await importOriginal<AgentTurnConfigModule>()),
  agentAllowsConnector: (config: { connectorIds: string[] | null } | null, id: string) =>
    config === null || config.connectorIds === null || config.connectorIds.includes(id),
}));
vi.mock('@/lib/connectors/mail-send', async (importOriginal) => ({
  ...(await importOriginal<MailSendModule>()),
  conversationIsManagedCloud: vi.fn(),
}));
vi.mock('@/lib/connectors/connector-capability', async (importOriginal) => ({
  ...(await importOriginal<ConnectorCapabilityModule>()),
  connectorKillSwitchOpenForTurn: vi.fn(),
}));

import { offeredConnectorIds } from '@/lib/connectors/offered-connectors';
import { conversationIsManagedCloud } from '@/lib/connectors/mail-send';
import {
  connectorOfferCandidates,
  connectorOfferForTurn,
  connectorsNamedIn,
  type ConnectorOfferDeps,
  type ConnectorOfferTurn,
} from '../connector-offer';

function turn(overrides: Partial<ConnectorOfferTurn> = {}): ConnectorOfferTurn {
  return {
    request: new Request('https://app.test/api/llm/v1/chat/completions'),
    userId: 'user-1',
    db: {} as ConnectorOfferTurn['db'],
    conversationId: 'conv-1',
    userText: 'use my Airtable workspace to find the launch plan',
    planTier: 'premium',
    organizationId: null,
    surface: 'web',
    agentConfig: null,
    ...overrides,
  };
}

function deps(overrides: Partial<ConnectorOfferDeps> = {}): ConnectorOfferDeps {
  return {
    managedCloudConversation: async () => true,
    killSwitchOpen: async () => true,
    workspaceAllows: async () => () => true,
    connectedIds: async () => new Set<string>(),
    availableIds: () => new Set(['airtable', 'linear', 'jira']),
    googleConnectionsOpen: async () => true,
    ...overrides,
  };
}

describe('connectorsNamedIn', () => {
  it.each([
    ['use my Airtable workspace to find the launch plan', ['airtable']],
    ['what are my open Jira tickets', ['jira']],
    ['connect Linear', ['linear']],
    ["what's in our Linear board", ['linear']],
    ['summarize the Confluence pages about onboarding', ['confluence']],
    ['how do I connect Airtable', ['airtable']],
    ['summarize our Linear issues and our Slack channels', ['linear', 'slack']],
    ['summarize our Linear issues and post them to Slack', ['linear']],
    ['update my monday board', ['monday']],
  ])('finds the app in %j', (text, expected) => {
    expect(connectorsNamedIn(text)).toEqual(expected);
  });

  it.each([
    'explain linear regression',
    'set up a meeting on Monday',
    'zoom in on the chart',
    'cut me some slack',
    'what is the outlook for 2027',
    'I have a airtable that this is wrong',
    'how do I share a page in Airtable',
    'open a terminal and run ls',
    'predict prices using linear regression',
    'use square brackets',
    'check box',
    'open the box',
    'deploy this to Cloudflare',
    'send errors to Datadog',
    'migrate from Jira to Linear',
    'push to GitHub',
    'use the stripe api',
    'search youtube for cats',
    '',
  ])('names no app in %j', (text) => {
    expect(connectorsNamedIn(text)).toEqual([]);
  });

  it('falls back to the personal-data apps only when no app is named', () => {
    expect(connectorOfferCandidates('do I have any interviews this week')).toEqual([
      'google-calendar',
      'gmail',
    ]);
    expect(connectorOfferCandidates('check my Outlook inbox')).toEqual(['outlook']);
  });
});

describe('connectorOfferForTurn', () => {
  it('offers Connect for a released, available app on a plan with connectors', async () => {
    await expect(connectorOfferForTurn(turn(), deps())).resolves.toEqual([
      { id: 'airtable', state: 'connect' },
    ]);
  });

  it('offers Connect on the Free plan too, as connectors are on every plan (D-2026-12-07-04)', async () => {
    await expect(connectorOfferForTurn(turn({ planTier: 'free' }), deps())).resolves.toEqual([
      { id: 'airtable', state: 'connect' },
    ]);
  });

  it('offers Upgrade for the same app when the plan cannot be read, the only plan without connectors', async () => {
    await expect(connectorOfferForTurn(turn({ planTier: 'not-a-plan' }), deps())).resolves.toEqual([
      { id: 'airtable', state: 'upgrade' },
    ]);
  });

  it('says Coming soon for an unreleased app on every plan', async () => {
    const text = 'summarize our Slack channels about the invoice';
    for (const planTier of ['free', 'premium']) {
      await expect(
        connectorOfferForTurn(turn({ userText: text, planTier }), deps()),
      ).resolves.toEqual([{ id: 'slack', state: 'coming_soon' }]);
    }
  });

  it('leaves out an app already connected, and draws no card when none is left', async () => {
    await expect(
      connectorOfferForTurn(turn(), deps({ connectedIds: async () => new Set(['airtable']) })),
    ).resolves.toBeNull();
  });

  it('draws no card when the kill switch is closed', async () => {
    await expect(
      connectorOfferForTurn(turn(), deps({ killSwitchOpen: async () => false })),
    ).resolves.toBeNull();
  });

  it('leaves out an app the workspace policy denies, and withholds all when unreadable', async () => {
    const orgTurn = turn({
      organizationId: 'org-1',
      userText: 'use our Airtable workspace and our Linear issues',
    });
    await expect(
      connectorOfferForTurn(
        orgTurn,
        deps({ workspaceAllows: async () => (id) => id !== 'airtable' }),
      ),
    ).resolves.toEqual([{ id: 'linear', state: 'connect' }]);
    await expect(
      connectorOfferForTurn(orgTurn, deps({ workspaceAllows: async () => false })),
    ).resolves.toBeNull();
  });

  it('leaves out an app the agent may not use', async () => {
    await expect(
      connectorOfferForTurn(turn({ agentConfig: { connectorIds: ['linear'] } } as never), deps()),
    ).resolves.toBeNull();
  });

  it('leaves out a released app this deployment cannot connect', async () => {
    await expect(
      connectorOfferForTurn(turn(), deps({ availableIds: () => new Set() })),
    ).resolves.toBeNull();
  });

  it('offers nothing on a surface that does not draw the card', async () => {
    for (const surface of ['mobile', 'api', 'cli'] as const) {
      await expect(connectorOfferForTurn(turn({ surface }), deps())).resolves.toBeNull();
    }
  });

  it('fails closed when a lookup throws', async () => {
    await expect(
      connectorOfferForTurn(
        turn(),
        deps({
          connectedIds: async () => {
            throw new Error('db down');
          },
        }),
      ),
    ).resolves.toBeNull();
  });

  it('offers nothing for a chat that is not managed cloud, and reads nothing more', async () => {
    const connectedIds = vi.fn(async () => new Set<string>());
    const killSwitchOpen = vi.fn(async () => true);
    await expect(
      connectorOfferForTurn(
        turn(),
        deps({ managedCloudConversation: async () => false, connectedIds, killSwitchOpen }),
      ),
    ).resolves.toBeNull();
    expect(killSwitchOpen).not.toHaveBeenCalled();
    expect(connectedIds).not.toHaveBeenCalled();
  });

  it('by default asks the managed-cloud owner about this user’s own conversation', async () => {
    vi.mocked(offeredConnectorIds).mockReturnValue(['airtable']);
    vi.mocked(conversationIsManagedCloud).mockResolvedValue(false);
    await expect(connectorOfferForTurn(turn({ organizationId: 'org-1' }))).resolves.toBeNull();
    expect(conversationIsManagedCloud).toHaveBeenCalledWith({
      db: expect.anything(),
      userId: 'user-1',
      organizationId: 'org-1',
      conversationId: 'conv-1',
    });
  });

  it('offers nothing without a saved conversation to check', async () => {
    const managedCloudConversation = vi.fn(async () => true);
    await expect(
      connectorOfferForTurn(
        turn({ conversationId: undefined }),
        deps({ managedCloudConversation }),
      ),
    ).resolves.toBeNull();
    expect(managedCloudConversation).not.toHaveBeenCalled();
  });

  it('offers nothing when the conversation’s trust boundary cannot be read', async () => {
    await expect(
      connectorOfferForTurn(
        turn(),
        deps({
          managedCloudConversation: async () => {
            throw new Error('db down');
          },
        }),
      ),
    ).resolves.toBeNull();
  });

  it('reads nothing for a request that names no app', async () => {
    const connectedIds = vi.fn(async () => new Set<string>());
    await expect(
      connectorOfferForTurn(turn({ userText: 'write a haiku' }), deps({ connectedIds })),
    ).resolves.toBeNull();
    expect(connectedIds).not.toHaveBeenCalled();
  });
});

describe("Google's limit on users of the unverified app", () => {
  const mailTurn = turn({ userText: 'summarize my Gmail inbox and my Airtable pages' });
  const available = () => new Set(['gmail', 'airtable']);

  it('withholds a Google connector the start route would refuse, and keeps the rest', async () => {
    const gate = vi.fn(async () => false);
    const offer = await connectorOfferForTurn(
      mailTurn,
      deps({ availableIds: available, googleConnectionsOpen: gate }),
    );
    expect(offer).toEqual([{ id: 'airtable', state: 'connect' }]);
    expect(gate).toHaveBeenCalledWith('user-1', false);
  });

  it('offers it while the gate is open, and says when the account already holds a Google grant', async () => {
    const gate = vi.fn(async () => true);
    const offer = await connectorOfferForTurn(
      mailTurn,
      deps({
        availableIds: available,
        connectedIds: async () => new Set(['google-calendar']),
        googleConnectionsOpen: gate,
      }),
    );
    expect(offer?.map((entry) => entry.id)).toEqual(['gmail', 'airtable']);
    expect(gate).toHaveBeenCalledWith('user-1', true);
  });

  it('never reads the gate when no Google connector is offered', async () => {
    const gate = vi.fn(async () => false);
    await connectorOfferForTurn(turn(), deps({ googleConnectionsOpen: gate }));
    expect(gate).not.toHaveBeenCalled();
  });
});
