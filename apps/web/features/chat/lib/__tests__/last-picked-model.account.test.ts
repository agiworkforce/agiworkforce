import { beforeEach, describe, expect, it } from 'vitest';
import { getRoutingSlotModel } from '@agiworkforce/types';
import {
  forgetLastPickedModelAccount,
  getLastPick,
  noteModelChoice,
  resetLastPickedModelForTest,
} from '../last-picked-model';

const MODEL_KEY = 'agi-last-picked-model';
const PROFILE_KEY = 'agi-last-picked-routing-profile';

beforeEach(() => {
  resetLastPickedModelForTest();
});

describe('forgetting the last pick when the account changes', () => {
  it('drops the pick held in memory once the saved pick is gone', () => {
    noteModelChoice(getRoutingSlotModel('coding_balanced'));
    localStorage.removeItem(MODEL_KEY);
    localStorage.removeItem(PROFILE_KEY);

    forgetLastPickedModelAccount();

    expect(getLastPick()).toBeNull();
  });

  it('reads the saved pick again, so a pick the next account made in another tab is kept', () => {
    noteModelChoice(getRoutingSlotModel('coding_balanced'));
    const nextAccountPick = 'next-account-pick';
    // Another tab of the next account wrote this; this tab got no storage event for it yet.
    localStorage.setItem(MODEL_KEY, nextAccountPick);
    localStorage.setItem(PROFILE_KEY, 'auto');

    forgetLastPickedModelAccount();

    expect(getLastPick()).toEqual({ modelId: nextAccountPick, routingProfile: 'auto' });
  });
});
