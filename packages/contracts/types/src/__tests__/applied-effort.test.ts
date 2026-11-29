import { describe, expect, it } from 'vitest';

import {
  addAppliedEffortHeaders,
  APPLIED_EFFORT_HEADER,
  describeAppliedEffort,
  EFFORT_LABEL,
  REQUESTED_EFFORT_HEADER,
} from '../design-system/effort';

describe('the effort a reply ran at', () => {
  it('names the effort that ran and the picked one when the turn ran below it', () => {
    expect(describeAppliedEffort('xhigh', 'high')).toBe(
      `Ran at ${EFFORT_LABEL.high}, not ${EFFORT_LABEL.xhigh}, for this short request.`,
    );
  });

  it('says nothing when the turn ran at the picked effort or the values are not efforts', () => {
    expect(describeAppliedEffort('high', 'high')).toBeNull();
    expect(describeAppliedEffort(undefined, 'high')).toBeNull();
    expect(describeAppliedEffort('xhigh', 'turbo')).toBeNull();
  });

  it('sends the picked effort header only when it differs from the one that ran', () => {
    const lowered: Record<string, string> = {};
    addAppliedEffortHeaders(lowered, { appliedEffort: 'high', requestedEffort: 'xhigh' });
    expect(lowered).toEqual({
      [APPLIED_EFFORT_HEADER]: 'high',
      [REQUESTED_EFFORT_HEADER]: 'xhigh',
    });

    const same: Record<string, string> = {};
    addAppliedEffortHeaders(same, { appliedEffort: 'high', requestedEffort: 'high' });
    expect(same).toEqual({ [APPLIED_EFFORT_HEADER]: 'high' });

    const none: Record<string, string> = {};
    addAppliedEffortHeaders(none, { appliedEffort: null, requestedEffort: 'xhigh' });
    expect(none).toEqual({});
  });
});
