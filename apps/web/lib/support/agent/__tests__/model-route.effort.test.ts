import { describe, expect, it, vi } from 'vitest';
import {
  getModelEffortOptions,
  getModelReasoning,
  resolveModelFamilySlot,
} from '@agiworkforce/types';

type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import {
  lowestSupportedEffort,
  supportReasoningControls,
  SUPPORT_MODEL_FAMILY,
  SUPPORT_TURN_MODEL_FAMILY,
} from '../answer/model-route';

describe('the support turn slot', () => {
  it('resolves to exactly one stable family slot from the registry', () => {
    expect(SUPPORT_TURN_MODEL_FAMILY).not.toBeNull();
  });
});

describe('the effort a support call asks for', () => {
  it.each([SUPPORT_MODEL_FAMILY, SUPPORT_TURN_MODEL_FAMILY ?? SUPPORT_MODEL_FAMILY])(
    'is one the model behind %s lists, the lowest of them',
    (slot) => {
      const modelKey = resolveModelFamilySlot(slot);
      const options = getModelEffortOptions(modelKey);
      const effort = lowestSupportedEffort(modelKey);
      if (options.length === 0) {
        expect(effort).toBeUndefined();
        return;
      }
      expect(options).toContain(effort);
      const order = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
      for (const option of options) {
        expect(order.indexOf(option)).toBeGreaterThanOrEqual(order.indexOf(effort as string));
      }
    },
  );
});

describe('thinking on a support call', () => {
  it.each([SUPPORT_MODEL_FAMILY, SUPPORT_TURN_MODEL_FAMILY ?? SUPPORT_MODEL_FAMILY])(
    'is off for %s unless its effort scale can say none',
    (slot) => {
      const modelKey = resolveModelFamilySlot(slot);
      const controls = supportReasoningControls(modelKey);
      if (controls.effort === 'none') {
        expect(controls.thinkingDisabled).toBe(false);
        return;
      }
      const reasoning = getModelReasoning(modelKey);
      expect(controls.thinkingDisabled).toBe(
        reasoning.capable === true && reasoning.canDisableThinking !== false,
      );
    },
  );
});
