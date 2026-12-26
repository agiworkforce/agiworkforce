import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SupportDiagnostics } from '@agiworkforce/cloud-contracts/support';

type ModuleCaseService = typeof import('../case-service');
type ModuleConversation = typeof import('@/lib/support/conversation');

const mocks = vi.hoisted(() => ({
  createConversation: vi.fn(),
  appendCustomerMessage: vi.fn(),
  openOrReopenCase: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/support/conversation', async (importOriginal) => ({
  ...(await importOriginal<ModuleConversation>()),
  createConversation: mocks.createConversation,
  appendCustomerMessage: mocks.appendCustomerMessage,
}));
vi.mock('../case-service', async (importOriginal) => ({
  ...(await importOriginal<ModuleCaseService>()),
  openOrReopenCase: mocks.openOrReopenCase,
}));

import { openCaseFromIntake, type CaseIntake } from '../intake';

const db = {
  transaction: async (run: (tx: never) => Promise<unknown>) => run({} as never),
} as unknown as Parameters<typeof openCaseFromIntake>[0];

const INTAKE: CaseIntake = {
  owner: { ownerSessionKey: 'user_1', ownerUserId: 'user_1' },
  title: 'It crashes',
  message: 'On start',
  escalationReason: 'form',
  category: 'other',
  idempotencyKey: 'key',
};

function bundle(surface: SupportDiagnostics['surface'], platform: string): SupportDiagnostics {
  return { surface, platform } as SupportDiagnostics;
}

async function surfaceOf(intake: Partial<CaseIntake>): Promise<unknown> {
  await openCaseFromIntake(db, { ...INTAKE, ...intake });
  const [, conversation] = mocks.createConversation.mock.calls[0] as [
    unknown,
    { productSurface: unknown },
  ];
  return conversation.productSurface;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createConversation.mockResolvedValue({ conversationId: 'conv_1', replayed: false });
  mocks.openOrReopenCase.mockResolvedValue({
    ticketId: 'case_1',
    reference: 'AGI-1',
    created: true,
    commitment: null,
  });
});

describe('the surface a case from a form is filed under', () => {
  it.each(['ios', 'android', 'desktop', 'chrome', 'vscode', 'cli', 'web'] as const)(
    'keeps %s when the form states it',
    async (productSurface) => {
      expect(await surfaceOf({ productSurface })).toBe(productSurface);
    },
  );

  it.each([
    [bundle('mobile', 'ios 27.1'), 'ios'],
    [bundle('mobile', 'android 16'), 'android'],
    [bundle('desktop', 'Mozilla/5.0'), 'desktop'],
    [bundle('web', 'Mozilla/5.0'), 'web'],
  ])('reads it from the diagnostics otherwise', async (diagnostics, expected) => {
    expect(await surfaceOf({ diagnostics })).toBe(expected);
  });

  it('stays unknown when neither says', async () => {
    expect(await surfaceOf({})).toBeNull();
  });
});

it.each([
  ['an API key', `sk-proj-${'a1'.repeat(20)}`],
  ['an AWS key', 'AKIAABCDEFGHIJ123456'],
  ['a GitHub token', `ghp_${'a1B2'.repeat(9)}`],
  ['a database address with a password', 'postgres://user:hunter2secret@db.example.com:5432'],
])('keeps %s out of the conversation, its first message and the case', async (_what, secret) => {
  await openCaseFromIntake(db, {
    ...INTAKE,
    title: `Key ${secret} fails`,
    message: `Key ${secret} fails`,
  });
  const [, sent] = mocks.appendCustomerMessage.mock.calls[0] as [unknown, { body: string }];
  const [, conversation] = mocks.createConversation.mock.calls[0] as [unknown, { title: string }];
  const [, opened] = mocks.openOrReopenCase.mock.calls[0] as [
    unknown,
    { handover: { issue: string } },
  ];
  for (const title of [conversation.title, opened.handover.issue, sent.body]) {
    expect(title).toMatch(/^Key .+ fails$/);
    expect(title).not.toContain(secret);
  }
});
