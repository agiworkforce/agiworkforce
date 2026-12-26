import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const { mockQuery, mockExecute, mockGetClerkAuthUser, mockInvoicePage } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockExecute: vi.fn(),
  mockGetClerkAuthUser: vi.fn(),
  mockInvoicePage: vi.fn(),
}));

vi.mock('@/lib/error-handler', () => ({
  withErrorHandler:
    (handler: (request: NextRequest) => Promise<Response>) => (request: NextRequest) =>
      handler(request),
}));
vi.mock('@/lib/cors', () => ({
  withCorsRoute: (handler: (request: NextRequest) => Promise<Response>) => handler,
  handleCorsPreflightRequest: () => null,
  getCorsHeaders: () => ({}),
  getSecurityHeaders: () => ({}),
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({
  getClerkAuthUser: (...args: unknown[]) => mockGetClerkAuthUser(...args),
}));
vi.mock('@/lib/security-audit', () => ({
  recordAuditEvent: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
  logAuthFailure: vi.fn(async () => undefined),
  logRateLimitExceeded: vi.fn(),
}));
vi.mock('@/lib/services/billing-invoice-service', () => ({
  BILLING_INVOICE_PAGE_LIMIT: 24,
  listUserBillingInvoices: vi.fn(async () => []),
  readUserBillingInvoicePage: mockInvoicePage,
}));
vi.mock('@/lib/services/managed-usage-summary-service', () => ({
  getManagedUsageSummary: vi.fn(async () => ({})),
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({
    query: (...args: unknown[]) => mockQuery(...args),
    execute: (...args: unknown[]) => mockExecute(...args),
    transaction: async (run: (tx: unknown) => Promise<unknown>) =>
      run({
        query: (...args: unknown[]) => mockQuery(...args),
        execute: (...args: unknown[]) => mockExecute(...args),
      }),
  }),
}));

import {
  DataExportCompletenessSchema,
  DataExportResponseSchema,
} from '@agiworkforce/cloud-contracts';
import { GET } from '../route';

function exportRequest(url = 'https://agiworkforce.com/api/user/export'): NextRequest {
  return new NextRequest(url);
}

describe('GET /api/user/export completeness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user_export', email: 'user@example.com' });
    mockQuery.mockReset().mockResolvedValue([]);
    mockInvoicePage.mockReset().mockResolvedValue({
      invoices: [],
      available: true,
      hasMore: false,
      truncatedLineItems: [],
    });
  });

  it('says a capped section is truncated instead of calling the export complete', async () => {
    // The two highest-cardinality sections are capped so the download stays
    // usable. Reporting 'complete' while holding only the most recent rows is
    // the one claim an access request must not make loosely.
    mockQuery.mockImplementation(async (sql: unknown) =>
      String(sql).includes('security_audit_logs')
        ? Array.from({ length: 1000 }, (_, index) => ({
            id: `evt-${index}`,
            event_type: 'login',
            severity: 'info',
            ip_address: null,
            user_agent: null,
            endpoint: null,
            created_at: '2026-09-01T00:00:00.000Z',
          }))
        : [],
    );

    const body = await (await GET(exportRequest())).json();

    expect(body.data.export_metadata.completeness.status).toBe('partial');
    expect(body.data.export_metadata.completeness.truncated_sections).toEqual([
      { section: 'security_audit_logs', limit: 1000 },
    ]);
    const envelope = DataExportResponseSchema.parse(body);
    expect(envelope).toMatchObject({ success: false, status: 'partial' });
    expect(
      DataExportCompletenessSchema.parse(body.data.export_metadata.completeness),
    ).toMatchObject({ status: 'partial' });
  });

  it('reports a complete export when every section was read', async () => {
    const response = await GET(exportRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('X-Export-Status')).toBe('complete');
    expect(body.success).toBe(true);
    expect(body.status).toBe('complete');
    expect(body.data.export_metadata.completeness).toMatchObject({
      status: 'complete',
      unavailable_sections: [],
      skipped_rows: [],
    });
  });

  it.each(['json', 'download'])(
    'reports invoice and embedded line limits in %s output',
    async (format) => {
      const invoices = [
        { id: 'in_outer', line_items: [{ id: 'line_returned' }] },
        { id: 'in_empty', line_items: [] },
      ];
      mockInvoicePage.mockResolvedValue({
        invoices,
        available: true,
        hasMore: true,
        truncatedLineItems: [
          { invoiceId: 'in_outer', returnedCount: 1 },
          { invoiceId: 'in_empty', returnedCount: 0 },
        ],
      });

      const response = await GET(
        exportRequest(
          `https://agiworkforce.com/api/user/export${format === 'download' ? '?download=true' : ''}`,
        ),
      );
      const body = await response.json();
      const data = format === 'download' ? body : body.data;

      expect(response.status).toBe(200);
      expect(response.headers.get('X-Export-Status')).toBe('partial');
      expect(data.billing_invoices).toEqual(invoices);
      expect(data.export_metadata.completeness.truncated_sections).toEqual([
        { section: 'billing_invoices', limit: 24 },
        { section: 'billing_invoices.in_empty.line_items', limit: 0 },
        { section: 'billing_invoices.in_outer.line_items', limit: 1 },
      ]);
      expect(data.export_metadata.completeness.retry).toContain(
        'does not retrieve the omitted rows',
      );
      if (format === 'json') {
        expect(body.success).toBe(false);
        expect(body.status).toBe('partial');
      }
      expect(mockInvoicePage).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'user_export');
    },
  );

  it('marks embedded lines partial even when the invoice page is complete', async () => {
    const invoices = [{ id: 'in_partial_lines', line_items: [{ id: 'line_returned' }] }];
    mockInvoicePage.mockResolvedValue({
      invoices,
      available: true,
      hasMore: false,
      truncatedLineItems: [{ invoiceId: 'in_partial_lines', returnedCount: 1 }],
    });

    const body = await (await GET(exportRequest())).json();

    expect(body.success).toBe(false);
    expect(body.data.billing_invoices).toEqual(invoices);
    expect(body.data.export_metadata.completeness).toMatchObject({
      status: 'partial',
      unavailable_sections: [],
      truncated_sections: [{ section: 'billing_invoices.in_partial_lines.line_items', limit: 1 }],
    });
  });

  it('marks absent invoice-provider configuration unavailable instead of verified empty', async () => {
    mockInvoicePage.mockResolvedValue({
      invoices: [],
      available: false,
      hasMore: false,
      truncatedLineItems: [],
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(response.headers.get('X-Export-Status')).toBe('partial');
    expect(body.data.billing_invoices).toEqual([]);
    expect(body.data.export_metadata.completeness).toMatchObject({
      status: 'partial',
      unavailable_sections: ['billing_invoices'],
      truncated_sections: [],
    });
  });

  it.each(['provider unavailable', 'Billing invoice pagination metadata is invalid'])(
    'marks rejected invoice reads unavailable: %s',
    async (message) => {
      mockInvoicePage.mockRejectedValue(new Error(message));

      const body = await (await GET(exportRequest())).json();

      expect(body.success).toBe(false);
      expect(body.data.billing_invoices).toEqual([]);
      expect(body.data.export_metadata.completeness).toMatchObject({
        status: 'partial',
        unavailable_sections: ['billing_invoices'],
        truncated_sections: [],
      });
    },
  );

  it('exports linked bank metadata and exclusions without authentication material', async () => {
    const createdAt = '2026-09-01T00:00:00.000Z';
    const updatedAt = '2026-09-02T00:00:00.000Z';
    const credentialFixture = 'never-export-this-credential';
    const items = [
      {
        id: 'bank-item-linked',
        plaid_item_id: 'linked-item-fixture',
        institution_name: 'Fixture bank',
        excluded_account_ids: ['account-hidden-fixture'],
        created_at: createdAt,
        updated_at: updatedAt,
      },
      {
        id: 'bank-item-legacy',
        plaid_item_id: null,
        institution_name: null,
        excluded_account_ids: [],
        created_at: createdAt,
        updated_at: updatedAt,
      },
    ];
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from bank_account_items')
        ? items.map((item) => ({
            ...item,
            created_at: new Date(item.created_at),
            user_id: 'user_export',
            access_token_enc: credentialFixture,
          }))
        : [],
    );

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.bank_account_items).toEqual(items);
    expect(JSON.stringify(body)).not.toContain(credentialFixture);
    expect(body.data.bank_account_items[0]).not.toHaveProperty('access_token_enc');
    expect(body.data.bank_account_items[0]).not.toHaveProperty('user_id');
    const reads = mockQuery.mock.calls.filter(([sql]) =>
      String(sql).includes('from bank_account_items'),
    );
    expect(reads).toHaveLength(1);
    expect(reads[0]?.[0]).toMatch(/where user_id = \$1/);
    expect(reads[0]?.[0]).not.toMatch(/\*|access_token_enc/);
    expect(reads[0]?.[1]).toEqual(['user_export']);
  });

  it('exports redeemed invites using only their existing columns and the requesting user invite ids', async () => {
    const redeemedAt = '2026-09-01T00:00:00.000Z';
    const invites = [
      { id: '10000000-0000-4000-8000-000000000001', plan_tier: 'fixture-plan', trial_days: 0 },
      { id: '10000000-0000-4000-8000-000000000002', plan_tier: null, trial_days: null },
    ];
    const redemptions = invites.map((invite, index) => ({
      id: `redemption-${index}`,
      invite_id: invite.id,
      redeemed_at: redeemedAt,
      surface: null,
      source: 'fixture-source',
    }));
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from beta_redemptions')) {
        return redemptions.map((row) => ({ ...row, redeemed_at: new Date(row.redeemed_at) }));
      }
      if (sql.includes('from beta_invites')) return invites;
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('X-Export-Status')).toBe('complete');
    expect(body.data.beta_redemptions).toEqual(
      redemptions.map((redemption, index) => ({ ...redemption, beta_invite: invites[index] })),
    );
    expect(body.data.export_metadata.completeness).toMatchObject({
      status: 'complete',
      unavailable_sections: [],
      skipped_rows: [],
    });
    const redemptionReads = mockQuery.mock.calls.filter(([sql]) =>
      String(sql).includes('from beta_redemptions'),
    );
    expect(redemptionReads).toHaveLength(1);
    expect(redemptionReads[0]?.[0]).toMatch(/where user_id = \$1/);
    expect(redemptionReads[0]?.[1]).toEqual(['user_export']);
    const inviteReads = mockQuery.mock.calls.filter(([sql]) =>
      String(sql).includes('from beta_invites'),
    );
    expect(inviteReads).toHaveLength(1);
    expect(String(inviteReads[0]?.[0]).replace(/\s+/g, ' ').trim()).toBe(
      'select id, plan_tier, trial_days from beta_invites where id = any($1::uuid[])',
    );
    expect(inviteReads[0]?.[1]).toEqual([invites.map((invite) => invite.id)]);
    expect(inviteReads[0]?.[0]).not.toMatch(/updated_at|\*/);
  });

  it('keeps linked invite read failures in the export completeness ledger', async () => {
    const redemption = {
      id: 'redemption-fixture',
      invite_id: '10000000-0000-4000-8000-000000000001',
      redeemed_at: '2026-09-01T00:00:00.000Z',
      surface: null,
      source: null,
    };
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from beta_redemptions')) return [redemption];
      if (sql.includes('from beta_invites')) throw new Error('invite read unavailable');
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('X-Export-Status')).toBe('partial');
    expect(body.data.beta_redemptions).toEqual([{ ...redemption, beta_invite: null }]);
    expect(body.data.export_metadata.completeness.unavailable_sections).toEqual(['beta_invites']);
  });

  it('names linked banks as unavailable instead of silently omitting a failed read', async () => {
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from bank_account_items')) throw new Error('linked banks unavailable');
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(response.headers.get('X-Export-Status')).toBe('partial');
    expect(body.success).toBe(false);
    expect(body.data.export_metadata.completeness.unavailable_sections).toEqual([
      'bank_account_items',
    ]);
  });

  it('reports invalid linked bank rows instead of calling their omission complete', async () => {
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from bank_account_items') ? [{ id: 'bank-item-invalid' }] : [],
    );

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(body.status).toBe('partial');
    expect(body.data.export_metadata.completeness.skipped_rows).toEqual([
      { section: 'bank_account_items', count: 1 },
    ]);
  });

  it('does not read linked banks before the requester authenticates', async () => {
    mockGetClerkAuthUser.mockRejectedValueOnce(new Error('Sign-in required'));

    await expect(GET(exportRequest())).rejects.toThrow('Sign-in required');

    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('marks the export partial and names the section when a read fails', async () => {
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from web_conversations')) throw new Error('relation is being rebuilt');
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(false);
    expect(body.status).toBe('partial');
    expect(body.data.export_metadata.completeness.unavailable_sections).toEqual(['conversations']);
    expect(body.data.export_metadata.completeness.retry).toMatch(/again/i);
  });

  describe('before the ads migration is applied', () => {
    const ADS_SECTIONS = ['ad_turn_facts', 'ad_decisions', 'ad_events', 'ad_preferences'];
    const undefinedTable = (table: string) =>
      Object.assign(new Error(`relation "${table}" does not exist`), { code: '42P01' });

    it('exports completely when the four ads tables are not on the database yet', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        for (const table of ADS_SECTIONS) {
          if (new RegExp(`from ${table}\\b`).test(sql)) throw undefinedTable(table);
        }
        return [];
      });

      const response = await GET(exportRequest());
      const body = await response.json();

      expect(response.headers.get('X-Export-Status')).toBe('complete');
      expect(body.status).toBe('complete');
      expect(body.data.export_metadata.completeness.unavailable_sections).toEqual([]);
      for (const table of ADS_SECTIONS) expect(body.data[table] ?? []).toEqual([]);
    });

    it('exports the provider that served an answer with its ads facts', async () => {
      const fact = Object.fromEntries(
        [
          'workspace_turn',
          'temporary_chat',
          'work_mode',
          'agent_turn',
          'cloud_host',
          'research_mode',
          'cloud_run',
          'tool_used',
          'sources_cited',
          'google_user_data',
          'untrusted_context',
          'attachments_present',
          'large_file_turn',
          'project_sources_present',
          'health_space',
          'memory_in_context',
          'memory_cited',
          'past_chats_cited',
          'sensitive_context',
          'zero_data_retention_only',
          'no_training_only',
        ].map((column) => [column, false]),
      );
      mockQuery.mockImplementation(async (sql: string) =>
        /from ad_turn_facts\b/.test(sql)
          ? [
              {
                ...fact,
                message_id: 'm1',
                conversation_id: 'c1',
                surface: 'web',
                plan_tier: 'free',
                task_type: 'general',
                served_provider: 'provider-a',
                created_at: '2026-12-01T00:00:00.000Z',
              },
            ]
          : [],
      );

      const body = await (await GET(exportRequest())).json();

      expect(body.status).toBe('complete');
      expect(body.data.ad_turn_facts).toHaveLength(1);
      expect(body.data.ad_turn_facts[0].served_provider).toBe('provider-a');
    });

    it('still names an ads section unavailable when it fails for any other reason', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (/from ad_decisions\b/.test(sql)) throw new Error('deadlock detected');
        return [];
      });

      const body = await (await GET(exportRequest())).json();

      expect(body.status).toBe('partial');
      expect(body.data.export_metadata.completeness.unavailable_sections).toEqual(['ad_decisions']);
    });

    it('still names a section unavailable when another relation is the one that is missing', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (/from ad_events\b/.test(sql)) throw undefinedTable('profiles');
        return [];
      });

      const body = await (await GET(exportRequest())).json();

      expect(body.data.export_metadata.completeness.unavailable_sections).toEqual(['ad_events']);
    });

    it('does not widen the rule to a table that is not an ads table', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (sql.includes('from user_memories')) throw undefinedTable('user_memories');
        return [];
      });

      const body = await (await GET(exportRequest())).json();

      expect(body.data.export_metadata.completeness.unavailable_sections).toEqual(['memories']);
    });
  });

  it('counts rows it had to skip instead of pretending they were exported', async () => {
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from user_memories')) return [{ id: 42, content: null }];
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(body.status).toBe('partial');
    expect(body.data.export_metadata.completeness.skipped_rows).toEqual([
      { section: 'memories', count: 1 },
    ]);
  });

  it('with the chat file schema absent the export is complete and has no chat_file_intakes section', async () => {
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('to_regclass(')) {
        return [{ intakes_table: false, preparations_table: false, scanned_sha256_column: false }];
      }
      if (sql.includes('chat_file_intakes')) {
        throw new Error('relation "chat_file_intakes" does not exist');
      }
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(body.status).toBe('complete');
    expect(body.data.export_metadata.completeness.unavailable_sections).toEqual([]);
    expect(body.data).not.toHaveProperty('chat_file_intakes');
    expect(
      mockQuery.mock.calls.filter(
        ([sql]) =>
          String(sql).includes('chat_file_intakes') && !String(sql).includes('to_regclass('),
      ),
    ).toEqual([]);
  });

  it('with the schema present the intake rows are exported', async () => {
    const intake = {
      id: '6c1f4a52-0d9e-4b7a-9f13-2e8c5d7a1b40',
      organization_id: null,
      conversation_id: null,
      temporary_chat: false,
      file_name: 'quarterly-report.pdf',
      mime_type: 'application/pdf',
      byte_count: '73400320',
      declared_sha256: 'a'.repeat(64),
      state: 'rejected',
      refusal_code: 'encrypted',
      failure_code: null,
      cancel_reason: null,
      media_asset_id: null,
      created_at: '2026-11-15T10:00:00.000Z',
      state_changed_at: '2026-11-15T10:01:00.000Z',
      updated_at: '2026-11-15T10:01:00.000Z',
    };
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('to_regclass(')) {
        return [{ intakes_table: true, preparations_table: true, scanned_sha256_column: true }];
      }
      if (sql.includes('from chat_file_intakes')) return [intake];
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(body.status).toBe('complete');
    expect(body.data.chat_file_intakes).toEqual([intake]);
    const reads = mockQuery.mock.calls.filter(([sql]) =>
      String(sql).includes('from chat_file_intakes'),
    );
    expect(reads.length).toBeGreaterThan(0);
    for (const [sql] of reads) {
      expect(String(sql)).not.toMatch(/staging_key|multipart_upload_id|scan_job_id|etag/);
    }
  });

  describe('councils', () => {
    const COUNCIL_SECTIONS = [
      'councils',
      'council_tasks',
      'council_messages',
      'council_artifacts',
      'council_presets',
    ];
    const at = '2026-12-26T10:00:00.000Z';
    const rows: Record<string, Record<string, unknown>> = {
      councils: {
        run_id: 'run-1',
        organization_id: null,
        conversation_id: 'chat-1',
        user_message_id: 'm1',
        assistant_message_id: 'm2',
        continued_from_run_id: null,
        objective: 'What should we build?',
        context_text: '',
        instructions_text: '',
        config: { version: 1 },
        plan: { approach: 'Compare' },
        stage: 'done',
        round: 1,
        plan_approved_at: null,
        disagreements: [],
        checks: [],
        limitations: [],
        answer: 'Build the smaller one.',
        outcome: 'completed',
        created_at: at,
        updated_at: at,
      },
      council_tasks: {
        id: 't1',
        run_id: 'run-1',
        agent_name: 'Lead',
        agent_role: 'lead',
        agent_instructions: 'Be brief',
        agent_responsibility: '',
        model: 'fixture',
        kind: 'plan',
        stage: 'plan',
        round: 0,
        team: null,
        title: 'Plan',
        assignment: 'Plan the answer',
        status: 'completed',
        attempt: 1,
        output: 'The plan',
        structured: null,
        sources: [],
        note: null,
        tools_used: [],
        started_at: at,
        completed_at: at,
        created_at: at,
        updated_at: at,
      },
      council_messages: {
        id: 'cm1',
        run_id: 'run-1',
        kind: 'instruction',
        author: 'person',
        from_agent: null,
        to_agent: 'Lead',
        team: null,
        task_id: null,
        body: 'Keep it short',
        created_at: at,
      },
      council_artifacts: {
        id: 'ca1',
        run_id: 'run-1',
        agent_name: 'Lead',
        task_id: 't1',
        name: 'draft',
        version: 1,
        content: 'Draft',
        created_at: at,
      },
      council_presets: {
        id: 'p1',
        organization_id: null,
        name: 'Mine',
        config: { version: 1 },
        created_at: at,
        updated_at: at,
      },
    };
    const sectionOf = (sql: string) =>
      COUNCIL_SECTIONS.find((table) => new RegExp(`from ${table}\\b`).test(sql));

    it('exports what was asked, what each agent wrote and the saved councils', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        const section = sectionOf(sql);
        return section ? [rows[section]] : [];
      });

      const response = await GET(exportRequest());
      const body = await response.json();

      expect(body.status).toBe('complete');
      const reads = mockQuery.mock.calls.map(([sql]) => String(sql));
      for (const section of COUNCIL_SECTIONS) {
        expect(body.data[section], section).toEqual([rows[section]]);
        const sql = reads.find((read) => sectionOf(read) === section)!;
        expect(sql).toMatch(/user_id = \$1/);
        expect(sql).not.toMatch(/launch_id|lease_|input_hash|microusd|billing_state/);
        if (section !== 'council_presets') expect(sql).toMatch(/c\.is_temporary = false/);
      }
    });

    it('stays complete where migration 0491 is not applied', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        const section = sectionOf(sql);
        if (section) {
          throw Object.assign(new Error(`relation "${section}" does not exist`), { code: '42P01' });
        }
        return [];
      });

      const response = await GET(exportRequest());
      const body = await response.json();

      expect(body.status).toBe('complete');
      for (const section of COUNCIL_SECTIONS) expect(body.data[section]).toBeUndefined();
    });
  });

  it('exports background connector tasks with their results, leaving out polling and temporary chats', async () => {
    const task = {
      id: '2b7e1c90-4d3a-4f6e-9a11-7c5d2e8f0a31',
      organization_id: null,
      conversation_id: '9d4f2a10-6b7c-4e8d-8f12-3a5b6c7d8e90',
      connector_id: 'gmail',
      tool_name: 'search_threads',
      task_id: 'task-123',
      status: 'completed',
      status_message: null,
      result_text: 'Three threads matched.',
      result_is_error: false,
      error_text: null,
      google_user_data: true,
      cancel_requested_at: null,
      delivered_at: '2026-12-20T10:02:00.000Z',
      created_at: '2026-12-20T10:00:00.000Z',
      updated_at: '2026-12-20T10:02:00.000Z',
    };
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from mcp_background_tasks') ? [task] : [],
    );

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(body.status).toBe('complete');
    expect(body.data.mcp_background_tasks).toEqual([task]);
    const reads = mockQuery.mock.calls
      .map(([sql]) => String(sql))
      .filter((sql) => sql.includes('from mcp_background_tasks'));
    expect(reads.length).toBeGreaterThan(0);
    for (const sql of reads) {
      expect(sql).not.toMatch(/poll_seq|poll_failures|next_poll_at|poll_interval_ms|ttl_ms/);
      expect(sql).toMatch(/c\.is_temporary = false/);
    }
  });

  it('exports the summary and link a New chat with a summary carries, once 0464 is present', async () => {
    const continuation = {
      conversation_id: '0190a000-0000-7000-8000-0000000000cc',
      continued_from_conversation_id: '0190a000-0000-7000-8000-0000000000aa',
      continuation_summary: 'They picked Lisbon in May.',
    };
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('information_schema.columns') && sql.includes('continuation_summary')) {
        return [{ present: 3 }];
      }
      if (sql.includes('continuation_summary\n') && sql.includes('from web_conversations')) {
        return [continuation];
      }
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(body.status).toBe('complete');
    expect(body.data.conversation_continuations).toEqual([continuation]);
  });

  it('reads no continuation columns on a database without 0464', async () => {
    const response = await GET(exportRequest());
    const body = await response.json();

    expect(body.status).toBe('complete');
    expect(body.data).not.toHaveProperty('conversation_continuations');
    expect(
      mockQuery.mock.calls.filter(
        ([sql]) =>
          String(sql).includes('continuation_summary') &&
          !String(sql).includes('information_schema.columns'),
      ),
    ).toEqual([]);
  });

  it('marks the chat file section unavailable when the schema cannot be probed', async () => {
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('to_regclass(')) throw new Error('connection reset');
      return [];
    });

    const response = await GET(exportRequest());
    const body = await response.json();

    expect(body.status).toBe('partial');
    expect(body.data.export_metadata.completeness.unavailable_sections).toEqual([
      'chat_file_intakes',
    ]);
  });

  it('stamps the download variant with the same status header', async () => {
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from web_conversations')) throw new Error('unavailable');
      return [];
    });

    const response = await GET(
      exportRequest('https://agiworkforce.com/api/user/export?download=true'),
    );

    expect(response.headers.get('X-Export-Status')).toBe('partial');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const body = JSON.parse(await response.text());
    expect(body.export_metadata.completeness.status).toBe('partial');
  });
});
