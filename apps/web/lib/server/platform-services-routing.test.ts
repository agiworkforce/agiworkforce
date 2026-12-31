import { describe, expect, it, vi } from 'vitest';
import { getDefaultAutoRoutingProfile } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  SERVICE_CHAT_CHOICES,
  SERVICE_CHAT_JOBS,
} from '@/features/admin/lib/platform-service-options';
import { resolveWebCloudModelRoute } from '@/lib/server/managed-cloud-routing/routing-request';

const AUTO = getDefaultAutoRoutingProfile().id;
const PLANS = ['premium', 'max', 'ultra', 'team', 'enterprise'];

const JOBS = Object.entries(SERVICE_CHAT_JOBS).flatMap(([key, tasks]) =>
  tasks.flatMap((task) => SERVICE_CHAT_CHOICES.map((choice) => ({ key, task, choice }))),
);

describe('a model chosen in the console', () => {
  it.each(JOBS)('$choice.family answers $task on every paid plan', ({ task, choice }) => {
    const served = PLANS.map((plan) => {
      const decision = resolveWebCloudModelRoute(AUTO, plan, task, undefined, choice.slots);
      return `${plan}: ${decision.status === 'selected' ? decision.modelKey : decision.reason}`;
    });

    expect(served).toEqual(PLANS.map((plan) => `${plan}: ${choice.modelKey}`));
  });
});
