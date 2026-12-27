import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEVELOPER_REASONING_EFFORTS,
  type DeveloperReasoningEffort,
} from '@agiworkforce/local-runtime-contract';
import { getDefaultAutoRoutingProfile } from '@agiworkforce/types';
import { onAppCommand } from '@shared/lib/app-commands';
import { CODE_MODELS_COPY, type CodeModelRow } from '../code-models';
import { CODE_COPY } from '../code-surface';
import { LOCAL_CODE_COPY, LOCAL_FAILURE_ACTION_LABELS } from '../local-code';
import { CodeModelPanel, type CodeModelPanelProps } from './CodeModelPanel';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn() }),
  usePathname: () => '/code',
}));

const AUTO = getDefaultAutoRoutingProfile();

function row(id: string, maker: string, patch: Partial<CodeModelRow> = {}): CodeModelRow {
  return {
    key: id,
    modelId: id,
    label: id,
    maker,
    makerLabel: maker,
    route: 'managed',
    ...patch,
  };
}

const ROWS: CodeModelRow[] = [
  row(AUTO.id, 'managed_cloud', { label: AUTO.label, hint: CODE_MODELS_COPY.autoGuidance }),
  row('alpha-one', 'alpha'),
  row('alpha-two', 'alpha'),
  row('beta-one', 'beta', { route: 'byok' }),
  row('setup:gamma', 'gamma', {
    modelId: null,
    label: 'Gamma',
    route: null,
    blocked: {
      reason: CODE_MODELS_COPY.signInNeeded('Gamma'),
      offer: { kind: 'copy', text: 'agi login gamma' },
    },
  }),
];

function renderPanel(patch: Partial<CodeModelPanelProps> = {}) {
  const props: CodeModelPanelProps = {
    rows: ROWS,
    selectedId: 'alpha-one',
    current: 'alpha-one',
    favourites: [],
    onToggleFavourite: vi.fn(),
    onSelect: vi.fn(),
    onStartSession: vi.fn(),
    reasoning: null,
    ...patch,
  };
  render(<CodeModelPanel {...props} />);
  return props;
}

async function open() {
  const user = userEvent.setup();
  await user.click(
    screen.getByRole('button', { name: new RegExp(`^${CODE_COPY.modelControl}: `, 'u') }),
  );
  return { user, models: within(screen.getByRole('list', { name: CODE_MODELS_COPY.models })) };
}

function reasoning(
  levels: readonly DeveloperReasoningEffort[],
  value: DeveloperReasoningEffort = 'medium',
) {
  return { levels, value, defaultLevel: 'medium' as const, onChange: vi.fn() };
}

beforeEach(() => vi.clearAllMocks());

describe('the model rows', () => {
  it('says where each model runs and marks the one in use', async () => {
    renderPanel();
    const { models } = await open();

    expect(models.getByRole('button', { name: 'alpha-one, Cloud' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(models.getByRole('button', { name: 'beta-one, Your key' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(models.getByText(CODE_MODELS_COPY.autoGuidance)).toBeVisible();
  });

  it('shows every maker in the same grey', async () => {
    renderPanel();
    await open();

    const makers = within(screen.getByRole('group', { name: CODE_MODELS_COPY.makers }));
    for (const name of ['alpha', 'beta']) {
      expect(makers.getByRole('button', { name }).querySelector('[style*="color"]')).toBeNull();
    }
  });

  it('starts on the model in use, and a number picks its row', async () => {
    const props = renderPanel();
    const { user, models } = await open();

    expect(models.getByRole('button', { name: 'alpha-one, Cloud' })).toHaveFocus();
    await user.keyboard('3');

    expect(props.onSelect).toHaveBeenCalledExactlyOnceWith('alpha-two');
    expect(screen.queryByRole('list', { name: CODE_MODELS_COPY.models })).toBeNull();
  });

  it('keeps a number typed in the search as text', async () => {
    const props = renderPanel();
    const { user } = await open();
    const search = screen.getByRole('searchbox', { name: CODE_MODELS_COPY.search });

    await user.click(search);
    await user.keyboard('3');

    expect(search).toHaveValue('3');
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(CODE_MODELS_COPY.noMatches);
  });

  it('narrows to one maker and searches across all of them', async () => {
    renderPanel();
    const { user, models } = await open();

    await user.click(screen.getByRole('button', { name: 'beta' }));
    expect(models.getAllByRole('listitem')).toHaveLength(2);
    expect(models.queryByText('alpha-one')).toBeNull();

    await user.type(screen.getByRole('searchbox'), 'two');
    expect(models.getAllByRole('listitem')).toHaveLength(1);
    expect(models.getByText('alpha-two')).toBeVisible();
  });

  it('opens on the starred models once there are any, with Auto and the model in use', async () => {
    renderPanel({ favourites: ['beta-one'] });
    const { models } = await open();

    expect(models.getByText('beta-one')).toBeVisible();
    expect(models.getByText('alpha-one')).toBeVisible();
    expect(models.getByText(AUTO.label)).toBeVisible();
    expect(models.queryByText('alpha-two')).toBeNull();
  });

  it('stars a model without choosing it', async () => {
    const props = renderPanel();
    const { user, models } = await open();

    await user.click(
      models.getByRole('button', { name: CODE_MODELS_COPY.addFavourite('beta-one') }),
    );
    expect(props.onToggleFavourite).toHaveBeenCalledExactlyOnceWith('beta-one');
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it('starts a session for a model this one cannot switch to', async () => {
    const props = renderPanel({
      rows: [ROWS[1]!, row('beta-one', 'beta', { route: 'byok', startsSession: true })],
    });
    const { user, models } = await open();

    await user.click(
      models.getByRole('button', { name: LOCAL_CODE_COPY.newSessionWith('beta-one') }),
    );
    expect(props.onStartSession).toHaveBeenCalledExactlyOnceWith('beta-one');
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it('keeps the model still while a turn runs, and says why', async () => {
    const props = renderPanel({ modelLocked: true, reasoning: reasoning(['low', 'medium']) });
    const { user, models } = await open();

    const other = models.getByRole('button', { name: 'alpha-two, Cloud' });
    expect(other).toHaveAccessibleDescription(CODE_MODELS_COPY.lockedWhileRunning);
    await user.click(other);
    await user.keyboard('3');
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'low' })).toBeEnabled();
  });
});

describe('a route that is not ready', () => {
  it('says why in one sentence and copies the step that changes it', async () => {
    renderPanel();
    const { user, models } = await open();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');

    expect(models.getByText(CODE_MODELS_COPY.signInNeeded('Gamma'))).toBeVisible();
    await user.click(
      models.getByRole('button', { name: `${LOCAL_FAILURE_ACTION_LABELS.copy}: Gamma` }),
    );

    expect(writeText).toHaveBeenCalledWith('agi login gamma');
    expect(
      await models.findByRole('button', { name: `${LOCAL_FAILURE_ACTION_LABELS.copied}: Gamma` }),
    ).toBeVisible();
  });

  it('opens the plan offer for a model the plan leaves out', async () => {
    const upgrade = vi.fn();
    const release = onAppCommand('open-upgrade', upgrade);
    renderPanel({
      rows: [
        ROWS[1]!,
        row('delta', 'delta', { blocked: { reason: 'Pro and above', offer: { kind: 'upgrade' } } }),
      ],
    });
    const { user, models } = await open();

    await user.click(
      models.getByRole('button', { name: `${LOCAL_FAILURE_ACTION_LABELS.upgrade}: delta` }),
    );
    expect(upgrade).toHaveBeenCalledTimes(1);
    release();
  });
});

describe('the reasoning column', () => {
  it('offers every level it is given, by the shared names, and marks the default', async () => {
    const choice = reasoning(DEVELOPER_REASONING_EFFORTS, 'high');
    renderPanel({ reasoning: choice });
    const { user } = await open();
    const levels = within(
      screen.getByRole('radiogroup', { name: LOCAL_CODE_COPY.reasoningEffort }),
    );

    expect(levels.getAllByRole('radio').map((level) => level.getAttribute('aria-label'))).toEqual([
      ...DEVELOPER_REASONING_EFFORTS,
    ]);
    expect(levels.getByRole('radio', { checked: true })).toHaveAccessibleName('high');
    expect(levels.getByRole('radio', { name: 'medium' })).toHaveTextContent(
      LOCAL_CODE_COPY.reasoningDefault,
    );

    await user.click(levels.getByRole('radio', { name: 'xhigh' }));
    expect(choice.onChange).toHaveBeenCalledExactlyOnceWith('xhigh');
    expect(screen.getByRole('radiogroup')).toBeVisible();
  });

  it('says the model and the level on the button as plain words, without a mark or an arrow', () => {
    renderPanel({ reasoning: reasoning(['none', 'low', 'medium', 'high']) });
    const button = screen.getByRole('button', {
      name: `${CODE_COPY.modelControl}: alpha-one, ${LOCAL_CODE_COPY.reasoningEffort}: medium`,
    });
    expect(button).toHaveTextContent(/^alpha-onemedium$/);
    expect(button.querySelector('svg')).toBeNull();
  });

  it('says a model takes no level instead of offering one', async () => {
    renderPanel({ reasoning: reasoning([]) });
    await open();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByText(CODE_MODELS_COPY.noReasoning)).toBeVisible();
  });

  it('moves between the makers, the models and the levels with the arrow keys', async () => {
    renderPanel({ reasoning: reasoning(['low', 'medium']) });
    const { user } = await open();

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'medium' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('radio', { name: 'low' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('button', { name: CODE_MODELS_COPY.favourites })).toHaveFocus();
  });
});
