/**
 * usageBuckets.webview.test.ts, BILL-50.
 *
 * `/api/usage` publishes four independent limits (rolling session, rolling
 * week, the flagship share of that week, and the billing period), each with its
 * own reset time. The VS Code meter read only `usage_percentage` /
 * `usage_reset_at`, so a developer one percent from a session cut-off saw a
 * healthy billing-period bar and a reset day that had nothing to do with the
 * limit about to stop them. These tests pin the whole chain: raw summary JSON →
 * schema → meter → webview payload → rendered rows.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as vscode from 'vscode';
import { managedUsageBucketLabel } from '@agiworkforce/types';
import { fetchTierInfo, parseTierInfoResponse } from '../utils/api';
import { resolveUsageMeter } from '../data/usageMeter';
import { buildUsageMeterPayload } from '../features/sidebar-webview/ChatStateManager';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';
type ScanModule0 = typeof import('../utils/api');

vi.mock('../utils/api', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, fetchTierInfo: vi.fn() };
});

const NOW = Date.parse('2026-08-15T12:00:00.000Z');
const SECRETS = {} as vscode.SecretStorage;
const CLOUD_MODEL_CONTEXT = { modelId: 'fixture-cloud-model' };

const RAW_USAGE_SUMMARY = {
  plan_tier: 'max',
  usage_percentage: 25,
  usage_reset_at: '2026-09-01T00:00:00.000Z',
  has_usage_remaining: true,
  period_start: '2026-08-01T00:00:00.000Z',
  period_end: '2026-09-01T00:00:00.000Z',
  subscription_status: 'active',
  session_usage_percentage: 90,
  session_reset_at: '2026-08-15T14:00:00.000Z',
  weekly_usage_percentage: 40,
  weekly_reset_at: '2026-08-18T12:00:00.000Z',
  flagship_weekly_usage_percentage: 70,
  flagship_weekly_reset_at: '2026-08-17T12:00:00.000Z',
};

async function payloadFromServerSummary(raw: unknown) {
  vi.mocked(fetchTierInfo).mockResolvedValue(parseTierInfoResponse(raw));
  const meter = await resolveUsageMeter(SECRETS, CLOUD_MODEL_CONTEXT);
  return { meter, payload: buildUsageMeterPayload(meter, false, NOW) };
}

function renderWebview(): string {
  return getWebviewContent(
    {
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (uri: { toString(): string }) => ({
        toString: () => uri.toString().replace(/^file:/, 'https://mock'),
      }),
    } as unknown as Parameters<typeof getWebviewContent>[0],
    {
      toString: () => 'file:///mock/extension',
      fsPath: '/mock/extension',
    } as unknown as Parameters<typeof getWebviewContent>[1],
    'test-nonce-base64url-32-chars-abcdef',
    'auto',
    'medium',
    true,
    false,
    'max',
  );
}

function executeWebviewScript(): void {
  const parsed = new DOMParser().parseFromString(renderWebview(), 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;

  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage: vi.fn() }),
  });

  const inlineScript = Array.from(parsed.querySelectorAll('script')).find((script) =>
    script.textContent?.includes('acquireVsCodeApi()'),
  );
  expect(inlineScript?.textContent).toBeTruthy();

  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inlineScript?.textContent ?? '')();
}

function postUsageMeter(payload: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'usageMeter', payload } }));
}

function bucketRows(): HTMLLIElement[] {
  return Array.from(document.querySelectorAll<HTMLLIElement>('#meterBuckets .usage-bucket-row'));
}

describe('per-limit usage breakdown in the VS Code meter', () => {
  beforeEach(() => {
    vi.mocked(fetchTierInfo).mockReset();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('carries every published limit and its own reset time into the payload', async () => {
    const { meter, payload } = await payloadFromServerSummary(RAW_USAGE_SUMMARY);

    expect(meter.source).toBe('managed-plan');
    expect(meter.hasUsageRemaining).toBe(true);
    expect(payload.buckets.map((row) => row.label)).toEqual([
      managedUsageBucketLabel('session'),
      managedUsageBucketLabel('weekly'),
      managedUsageBucketLabel('weeklyFlagship'),
      managedUsageBucketLabel('period'),
    ]);
    expect(payload.buckets.map((row) => row.remainingLabel)).toEqual([
      '90% used',
      '40% used',
      '70% used',
      '25% used',
    ]);
    expect(payload.buckets.map((row) => row.resetsIn)).toEqual([
      'Resets in 2 hours',
      'Resets in 3 days',
      'Resets in 2 days',
      'Resets in 17 days',
    ]);
    expect(payload.bucketsEmptyLabel).toBeNull();
  });

  it('headlines the limit that binds first rather than the billing period', async () => {
    const { meter, payload } = await payloadFromServerSummary(RAW_USAGE_SUMMARY);

    expect(meter.bindingBucket).toBe('session');
    expect(meter.remaining).toBeCloseTo(0.1, 5);
    expect(payload.usageLabel).toBe(`${managedUsageBucketLabel('session')} - 90% used`);
    expect(payload.resetsIn).toBe('Resets in 2 hours');
    expect(payload.showUpgrade).toBe(true);
    expect(payload.buckets.filter((row) => row.binding).map((row) => row.label)).toEqual([
      managedUsageBucketLabel('session'),
    ]);
  });

  it('renders one row per limit in the webview', async () => {
    const { payload } = await payloadFromServerSummary(RAW_USAGE_SUMMARY);

    executeWebviewScript();
    postUsageMeter(payload);

    const rows = bucketRows();
    expect(rows).toHaveLength(4);
    expect(document.getElementById('meterBuckets')?.style.display).toBe('block');
    expect(rows[0]?.classList.contains('binding')).toBe(true);
    expect(rows[0]?.textContent).toContain(managedUsageBucketLabel('session'));
    expect(rows[0]?.textContent).toContain('90% used');
    expect(rows[0]?.textContent).toContain('Resets in 2 hours');
    expect(rows[3]?.textContent).toContain(managedUsageBucketLabel('period'));
    expect(rows[3]?.textContent).toContain('25% used');
    expect(rows[3]?.classList.contains('binding')).toBe(false);
  });

  it('shows an explicit empty state when the summary cannot be read', () => {
    const payload = buildUsageMeterPayload(
      { remaining: null, resetsAt: null, source: 'managed-plan' },
      false,
      NOW,
    );

    expect(payload.bucketsEmptyLabel).toBe('Per-limit breakdown unavailable');

    executeWebviewScript();
    postUsageMeter(payload);

    const rows = bucketRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toBe('Per-limit breakdown unavailable');
  });

  it('claims no managed limits on a BYOK boundary', async () => {
    vi.mocked(fetchTierInfo).mockResolvedValue(undefined);
    const meter = await resolveUsageMeter(SECRETS, CLOUD_MODEL_CONTEXT);
    const payload = buildUsageMeterPayload(meter, false, NOW);

    expect(payload.buckets).toEqual([]);
    expect(payload.bucketsEmptyLabel).toBeNull();

    executeWebviewScript();
    postUsageMeter(payload);

    expect(bucketRows()).toHaveLength(0);
    expect(document.getElementById('meterBuckets')?.style.display).toBe('none');
  });
});

describe('per-limit rows stay out of the way until a limit is near', () => {
  beforeEach(() => {
    vi.mocked(fetchTierInfo).mockReset();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('shows no usage row at all while every limit is comfortable', async () => {
    const { payload } = await payloadFromServerSummary({
      ...RAW_USAGE_SUMMARY,
      session_usage_percentage: 10,
      weekly_usage_percentage: 20,
      flagship_weekly_usage_percentage: 30,
    });
    expect(payload.showUpgrade).toBe(false);

    executeWebviewScript();
    postUsageMeter(payload);

    // VSCODE-USAGE-PANEL-OPEN-ON-EVERY-CHAT-01: the banner is a warning, not a
    // permanent row; Account & usage holds the figures.
    expect(document.getElementById('usageMeterBanner')?.style.display).toBe('none');
    expect(document.getElementById('usageMeterCollapsed')?.style.display).toBe('none');
    expect(document.getElementById('meterBuckets')?.style.display).toBe('none');
  });

  it('brings the one-line banner back once a limit is near', async () => {
    const { payload } = await payloadFromServerSummary(RAW_USAGE_SUMMARY);
    expect(payload.showUpgrade).toBe(true);

    executeWebviewScript();
    postUsageMeter(payload);

    expect(document.getElementById('usageMeterBanner')?.style.display).toBe('flex');
    expect(document.getElementById('meterText')?.textContent).toContain('90% used');
  });

  it('says in plain words that a limit was reached, and when it resets', async () => {
    const { payload } = await payloadFromServerSummary({
      ...RAW_USAGE_SUMMARY,
      session_usage_percentage: 100,
    });

    executeWebviewScript();
    postUsageMeter(payload);

    expect(document.getElementById('meterText')?.textContent).toBe('Plan limit reached');
    expect(document.getElementById('meterReset')?.textContent).toMatch(/Resets in/);
    expect(document.getElementById('upgradeBtn')?.style.display).toBe('inline-block');
  });
});
