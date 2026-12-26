import { describe, expect, it } from 'vitest';

import { decideDeploy, type DeployPolicyInput } from '../deploy-policy';
import { decideMerge, type MergePolicyInput } from '../merge-policy';
import { affectedSurfaces } from '../surfaces';

const READY: MergePolicyInput = {
  state: 'open',
  checks: 'passing',
  riskClass: 'low',
  changedFiles: ['apps/web/features/chat/components/Composer.tsx'],
  provenTest: true,
  notAsRecorded: null,
  headAssessed: true,
  problemWaits: true,
  newestFix: true,
  stuck: false,
  approval: 'none',
  pausedAreas: [],
  autoMerge: 'low',
};

describe('the merge policy', () => {
  it('lets a low-risk change with a proven test merge under the standing setting', () => {
    expect(decideMerge(READY)).toEqual({
      allowed: true,
      by: 'policy',
      askPerson: false,
      refusals: [],
    });
  });

  it.each<[string, Partial<MergePolicyInput>, string]>([
    ['every merge needs approval', { autoMerge: 'none' }, 'every merge needs approval'],
    ['a class above the limit', { riskClass: 'medium' }, 'medium risk and the limit is low'],
    ['high risk under any limit', { riskClass: 'high', autoMerge: 'medium' }, 'needs the CEO'],
    ['a stopped area', { pausedAreas: ['composer'] }, 'stopped in composer'],
    ['no proven test', { provenTest: false }, 'no test was seen to fail'],
    ['commits nobody assessed', { headAssessed: false }, 'added after the change was checked'],
    ['a commit the merge queue gave back', { stuck: true }, 'gave this commit back'],
  ])('asks a person for %s, and their yes lifts it', (_name, change, reason) => {
    const refused = decideMerge({ ...READY, ...change });
    expect(refused).toMatchObject({ allowed: false, by: null, askPerson: true });
    expect(refused.refusals.join()).toContain(reason);
    expect(decideMerge({ ...READY, ...change, approval: 'approved' })).toMatchObject({
      allowed: true,
      by: 'person',
      refusals: [],
    });
    expect(decideMerge({ ...READY, ...change, approval: 'pending' })).toMatchObject({
      allowed: false,
      askPerson: false,
    });
  });

  it.each<[string, Partial<MergePolicyInput>, string]>([
    ['a failed check', { checks: 'failing' }, 'a required check failed'],
    ['checks still running', { checks: 'pending' }, 'still running'],
    ['no check at all', { checks: 'none' }, 'no required check'],
    ['a closed pull request', { state: 'closed' }, 'not open'],
    ['a merged one', { state: 'merged' }, 'not open'],
    ['a newer change', { newestFix: false }, 'a newer change'],
    ['a problem that moved on', { problemWaits: false }, 'not waiting'],
    ['another change than the task handed in', { notAsRecorded: 'other files' }, 'other files'],
  ])('refuses %s even when a person approved the commit', (_name, change, reason) => {
    const decision = decideMerge({ ...READY, ...change, approval: 'approved' });
    expect(decision).toMatchObject({ allowed: false, askPerson: false });
    expect(decision.refusals.join()).toContain(reason);
  });

  it('never merges or asks again for a commit a person turned down', () => {
    expect(decideMerge({ ...READY, approval: 'rejected' })).toMatchObject({
      allowed: false,
      askPerson: false,
    });
  });

  it('needs no test for text and styling, and one for anything beside it', () => {
    const text = { ...READY, provenTest: false, changedFiles: ['docs/a.md', 'apps/web/app/x.css'] };
    expect(decideMerge(text).allowed).toBe(true);
    expect(decideMerge({ ...text, changedFiles: [...text.changedFiles, 'a.tsx'] }).allowed).toBe(
      false,
    );
    expect(decideMerge({ ...text, changedFiles: [] }).allowed).toBe(false);
  });

  it('names every reason, not only the first', () => {
    const { refusals } = decideMerge({
      ...READY,
      checks: 'failing',
      riskClass: 'high',
      provenTest: false,
      pausedAreas: ['web'],
    });
    expect(refusals).toHaveLength(4);
  });
});

const LIVE: DeployPolicyInput = {
  fixes: [{ riskClass: 'low' }],
  onlyEngineChanges: true,
  autoDeploy: 'low',
  pausedAreas: [],
  earlierAttempt: null,
};

describe('the deployment policy', () => {
  it('lets low-risk fixes of our own go live under the standing setting', () => {
    expect(decideDeploy(LIVE)).toEqual({ allowed: true, riskClass: 'low', refusals: [] });
  });

  it.each<[string, Partial<DeployPolicyInput>, 'low' | 'medium' | 'high']>([
    ['the setting is none', { autoDeploy: 'none' }, 'low'],
    [
      'one fix of several is riskier',
      { fixes: [{ riskClass: 'low' }, { riskClass: 'medium' }] },
      'medium',
    ],
    ['other people’s work would go with it', { onlyEngineChanges: false }, 'high'],
    ['no fix is waiting', { fixes: [] }, 'low'],
    ['an area is stopped', { pausedAreas: ['web'] }, 'low'],
    ['it failed before', { earlierAttempt: 'rolled back' }, 'low'],
  ])('asks the CEO when %s', (_name, change, riskClass) => {
    const decision = decideDeploy({ ...LIVE, ...change });
    expect(decision).toMatchObject({ allowed: false, riskClass });
    expect(decision.refusals.length).toBeGreaterThan(0);
  });
});

describe('the apps a fix must reach', () => {
  it('takes the apps the reports named', () => {
    expect(affectedSurfaces(['cli', 'other'], ['apps/web/app/page.tsx'])).toEqual(['cli']);
  });

  it('reads the files when no report named one', () => {
    expect(affectedSurfaces(['other'], ['crates/agiworkforce-llm/src/lib.rs'])).toEqual(['cli']);
    expect(affectedSurfaces([], ['packages/ui/unified-chat/src/a.tsx'])).toContain('mobile');
    expect(affectedSurfaces([], ['packages/platform/utils/src/a.ts'])).toEqual(['web']);
  });

  it('waits for the web release alone when a desktop problem is fixed in the web app it shows', () => {
    expect(affectedSurfaces(['desktop'], ['apps/web/app/page.tsx'])).toEqual(['web']);
    expect(
      affectedSurfaces(['desktop'], ['apps/web/app/page.tsx', 'apps/desktop/electron/main.ts']),
    ).toEqual(['desktop', 'web']);
    expect(affectedSurfaces(['desktop'], ['apps/desktop/electron/main.ts'])).toEqual(['desktop']);
  });
});
