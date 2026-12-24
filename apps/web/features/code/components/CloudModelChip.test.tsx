import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getDefaultAutoRoutingProfile,
  getModelMetadataById,
  resolveCloudCodeAgentModel,
} from '@agiworkforce/types';
import { onAppCommand } from '@shared/lib/app-commands';
import { isAutoModeModelId } from '@shared/config/llm';
import { AVAILABLE_MODELS, useModelStore } from '@shared/stores/model-store';
import { modelLock } from '@features/chat/lib/model-plan-admission';
import { CODE_MODELS_COPY, CODE_ROUTE_LABELS } from '../code-models';
import { LOCAL_FAILURE_ACTION_LABELS } from '../local-code';
import { CloudModelChip } from './CloudModelChip';

const admission = vi.hoisted(() => ({ tier: 'premium' }));
vi.mock('@features/chat/lib/use-model-plan-admission', () => ({
  useModelPlanAdmission: () => ({
    tier: admission.tier,
    knownTier: admission.tier,
    billingPolicyReady: true,
    promotionReady: true,
    promotedModelId: null,
  }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn() }),
  usePathname: () => '/code',
}));

const AUTO = getDefaultAutoRoutingProfile();
const runsCode = (id: string) => getModelMetadataById(id)?.capabilities.tools === true;

async function open() {
  const user = userEvent.setup();
  render(<CloudModelChip />);
  await user.click(screen.getByRole('button', { name: /^Model: / }));
  return { user, models: within(screen.getByRole('list', { name: CODE_MODELS_COPY.models })) };
}

beforeEach(() => {
  admission.tier = 'premium';
  useModelStore.setState({ selectedModelId: AUTO.id });
});

describe('the cloud model choice in Code', () => {
  it('names the model Auto codes with, since a cloud task does not route each message', async () => {
    const { models } = await open();
    const coding = getModelMetadataById(resolveCloudCodeAgentModel(AUTO.id, 'premium'))!.name;
    expect(models.getByText(CODE_MODELS_COPY.autoCodingModel(coding))).toBeVisible();
    expect(screen.queryByText(CODE_MODELS_COPY.autoGuidance)).toBeNull();
  });

  it('offers no reasoning level, because a cloud task does not send one, and says so', async () => {
    await open();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByText(CODE_MODELS_COPY.cloudReasoning)).toBeVisible();
  });

  it('puts the picked model in the store the next task reads', async () => {
    const model = AVAILABLE_MODELS.find(
      (entry) =>
        !isAutoModeModelId(entry.id) &&
        runsCode(entry.id) &&
        !modelLock(entry, 'premium', null).locked,
    )!;
    const { user, models } = await open();
    await user.type(screen.getByRole('searchbox'), model.name);
    const [row] = models
      .getAllByRole('button', { name: new RegExp(`${CODE_ROUTE_LABELS.managed}$`, 'u') })
      .filter((button) => button.textContent?.startsWith(model.name));
    await user.click(row!);
    expect(useModelStore.getState().selectedModelId).toBe(model.id);
  });

  it('opens the plan dialog for a model the plan does not include', async () => {
    admission.tier = 'premium';
    const locked = AVAILABLE_MODELS.find((entry) => {
      const lock = modelLock(entry, 'premium', null);
      return lock.locked && lock.kind === 'tier';
    });
    expect(locked).toBeDefined();
    const upgrade = vi.fn();
    const release = onAppCommand('open-upgrade', upgrade);
    const { user, models } = await open();
    await user.type(screen.getByRole('searchbox'), locked!.name);
    await user.click(
      models.getByRole('button', {
        name: `${LOCAL_FAILURE_ACTION_LABELS.upgrade}: ${locked!.name}`,
      }),
    );
    expect(upgrade).toHaveBeenCalledTimes(1);
    release();
  });
});
