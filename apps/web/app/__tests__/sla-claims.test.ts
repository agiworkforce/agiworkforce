import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { BILLING_PLAN_CAPABILITY_TIERS } from '@agiworkforce/types';
import { SLO_CATALOGUE } from '@/lib/server/slo/catalogue';
import { retentionEnforcement } from '@/lib/server/retention/enforcement';

const APP = path.resolve(__dirname, '..');
const read = (relative: string) => readFileSync(path.join(APP, relative), 'utf8');
const readProse = (relative: string) => read(relative).replace(/\s+/gu, ' ');

const sla = read('sla/page.tsx');
const enterprise = readProse('enterprise/page.tsx');
const supportMetrics = readFileSync(
  path.resolve(APP, '../lib/support/analytics/metrics.ts'),
  'utf8',
);
const statusPage = read('status/page.tsx');

/**
 * Every commitment these two pages make is checked against the code path the
 * page names. A claim nothing implements is a contract defect, not a copy one.
 */
describe('/sla claims', () => {
  it('builds its service levels from the catalogue the alerting reads', () => {
    // Internal rows are alerted on and never published, so the page reads the published list.
    expect(sla).toContain('publishedSlos()');
    expect(SLO_CATALOGUE.length).toBeGreaterThan(0);
    for (const slo of SLO_CATALOGUE) {
      if (slo.source === null) {
        expect(slo.missingInstrument, slo.domain).toBeTruthy();
      } else {
        expect(slo.source.table, slo.domain).toMatch(/^[a-z_.]+$/u);
      }
    }
  });

  it('gives no uptime figure and no credit formula, because nothing we run can carry one', () => {
    expect(sla).toContain('We give no uptime figure');
    expect(sla).toContain('no second one takes over when either is down');
    expect(sla).toContain('We have withdrawn both,');
    // The one figure left names the target that was withdrawn.
    expect(sla.match(/\d+(?:\.\d+)?%/gu)).toEqual(['99.9%']);
    expect(sla).not.toContain('formatObjective');
    expect(sla).not.toMatch(/guaranteed uptime|uptime guarantee|we guarantee/iu);
  });

  it('says first response is measured against each case deadline internally, and not published', () => {
    expect(sla).toContain('First response is measured internally, not published');
    expect(sla).toContain('Each case records when its first reply was due and when it was sent');
    expect(sla).toContain('Nothing on /status reports it yet');
    expect(supportMetrics).toContain('t.first_response_due_at as due_at');
    expect(supportMetrics).toContain('t.first_response_at as replied_at');
    expect(supportMetrics).toContain('where replied_at <= due_at) as met');
    expect(statusPage).not.toContain('first_response');
  });

  it('states the response commitment once, and /enterprise repeats the same figure', () => {
    expect(sla).toContain('4 business hours');
    expect(enterprise).toContain('4 business hours');
    const otherFigures = /(\d+)\s+business hours/gu;
    const onSla = new Set([...sla.matchAll(otherFigures)].map((match) => match[1]));
    const onEnterprise = new Set([...enterprise.matchAll(otherFigures)].map((match) => match[1]));
    for (const figure of onEnterprise) expect(onSla).toContain(figure);
  });
});

describe('/enterprise claims', () => {
  it('does not claim retention is deleted against unconditionally', () => {
    expect(enterprise).toContain('Retention enforced only when the owner turns it on');
    expect(enterprise).not.toMatch(/retention (is|will be) enforced for every workspace/iu);
  });

  it('claims a plan-required window only where the entitlement actually grants it', () => {
    expect(enterprise).toContain('enterprise controls entitlement');
    expect([...BILLING_PLAN_CAPABILITY_TIERS.enterprise_controls]).toEqual(['enterprise']);
    expect(
      retentionEnforcement({ plan: 'enterprise', retentionDays: 30, retentionEnforced: false }),
    ).toMatchObject({ required: true, enforced: false });
    expect(
      retentionEnforcement({ plan: 'team', retentionDays: 30, retentionEnforced: false }),
    ).toMatchObject({ required: false, enforced: false });
  });

  it('keeps the gap between a required window and an enforced one visible', () => {
    expect(enterprise).toContain('required and not yet enforced');
    expect(enterprise).toContain('reported as a gap, not as a control');
  });

  it('defers uptime to /sla rather than restating it', () => {
    expect(enterprise).toContain('We give no uptime figure');
    expect(enterprise).not.toMatch(/99\.\d+%/u);
  });
});
