import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { CouncilEstimateRequest } from '@agiworkforce/cloud-contracts';

import { councilApi, type CouncilApi } from '../lib/council-client';
import { CouncilSetup } from '../components/CouncilSetup';
import { estimateReply, overviewReply, starterConfig, FIXTURE_MODELS } from './council-fixtures';

type UseModelFavouritesModule = typeof import('@features/chat/lib/use-model-favourites');

vi.mock('@features/chat/lib/use-model-catalogue', () => ({
  useModelCatalogue: () => ({
    status: 'ready',
    entries: [],
    developers: [],
    count: 0,
    planTier: 'max',
    planLabel: 'Max',
    retry: vi.fn(),
  }),
}));
vi.mock('@features/chat/lib/use-model-favourites', async (importOriginal) => ({
  ...(await importOriginal<UseModelFavouritesModule>()),
  useModelFavourites: () => ({ favouriteModelIds: [], toggleFavourite: vi.fn() }),
}));

const SHOWN_LIMIT = estimateReply(starterConfig()).estimate.suggestedLimit;
const defaultConfig = overviewReply().defaultCouncil.config;
let estimateSpy: MockInstance<CouncilApi['estimate']>;

function open(props: Partial<Parameters<typeof CouncilSetup>[0]> = {}) {
  const onClose = vi.fn<Parameters<typeof CouncilSetup>[0]['onClose']>();
  const onTurnOff = vi.fn();
  render(
    <CouncilSetup
      config={null}
      objective={'a'.repeat(120)}
      conversationId={null}
      projectId={null}
      onClose={onClose}
      onTurnOff={onTurnOff}
      {...props}
    />,
  );
  return { onClose, onTurnOff };
}

beforeEach(() => {
  vi.spyOn(councilApi, 'overview').mockImplementation(async () => overviewReply());
  estimateSpy = vi
    .spyOn(councilApi, 'estimate')
    .mockImplementation(async (request: CouncilEstimateRequest) =>
      estimateReply(request.config ?? defaultConfig),
    );
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('CouncilSetup', () => {
  it('shows who takes part in the Default Council, with the estimate in shares of the week', async () => {
    const { onClose } = open();
    const members = await screen.findByRole('list', { name: 'Who takes part' });
    expect(within(members).getAllByRole('listitem')).toHaveLength(defaultConfig.seats.length);
    expect(within(members).getByText('Architect')).toBeInTheDocument();
    expect(within(members).getAllByText(FIXTURE_MODELS[0]!.name).length).toBeGreaterThan(0);

    const figures = await screen.findByTestId('council-estimate');
    expect(figures).toHaveTextContent('4% of your week');
    expect(figures).toHaveTextContent('12% of your week');
    expect(figures).toHaveTextContent('9 agents');
    expect(figures.textContent).not.toMatch(/[$€]|credit/);
    expect(estimateSpy.mock.calls[0]![0]).not.toHaveProperty('config');

    await userEvent.click(screen.getByRole('button', { name: 'Use this council' }));
    expect(onClose).toHaveBeenCalledWith(null, SHOWN_LIMIT);
  });

  it('says so when a model has no price, and states no figure', async () => {
    estimateSpy.mockImplementation(async () => estimateReply(defaultConfig, { priced: false }));
    open();
    const figures = await screen.findByTestId('council-estimate');
    expect(figures).toHaveTextContent('The estimate is unavailable');
    expect(figures).not.toHaveTextContent('% of your week');
  });

  it('offers to read the setup again when it did not load', async () => {
    const overview = vi.spyOn(councilApi, 'overview').mockRejectedValueOnce(new Error(''));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Who takes part' })).toBeInTheDocument();
    expect(overview).toHaveBeenCalledTimes(2);
  });

  it('adds and removes a seat, and keeps the choice when it is closed', async () => {
    const { onClose } = open();
    await userEvent.click(await screen.findByRole('tab', { name: 'Customize Council' }));
    const responders = screen.getByTestId('council-group-responder');
    expect(within(responders).getAllByTestId('council-seat')).toHaveLength(3);
    await userEvent.click(within(responders).getByRole('button', { name: /^Add to/ }));
    expect(within(responders).getAllByTestId('council-seat')).toHaveLength(4);
    expect(within(responders).getByRole('button', { name: /^Add to/ })).toBeDisabled();

    const critics = screen.getByTestId('council-group-reviewer');
    await userEvent.click(within(critics).getAllByRole('button', { name: /^Remove/ })[0]!);
    expect(within(critics).getAllByTestId('council-seat')).toHaveLength(1);

    await userEvent.keyboard('{Escape}');
    const kept = onClose.mock.calls[0]![0]!;
    expect(kept.seats.filter((seat) => seat.function === 'responder')).toHaveLength(4);
    expect(kept.seats.filter((seat) => seat.function === 'reviewer')).toHaveLength(1);
  });

  it('takes the offered replacement for a model that is gone in one tap', async () => {
    const config = starterConfig();
    config.seats[2] = { ...config.seats[2]!, model: 'model-gone' };
    estimateSpy.mockImplementation(async (request: CouncilEstimateRequest) => {
      const reply = estimateReply(request.config ?? defaultConfig);
      const seat = reply.seats[2]!;
      if (request.config?.seats[2]?.model === 'model-gone') {
        seat.model = 'model-gone';
        seat.issue = {
          code: 'model_retired',
          message: 'This model is no longer offered.',
          suggestedModel: 'model-b',
          suggestedModelName: 'Model B',
        };
      }
      return reply;
    });
    const { onClose } = open({ config });
    expect(await screen.findByText('This model is no longer offered.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use Model B' }));
    await waitFor(() =>
      expect(screen.queryByText('This model is no longer offered.')).not.toBeInTheDocument(),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Use this council' }));
    expect(onClose.mock.calls[0]![0]!.seats[2]!.model).toBe('model-b');
  });

  it('does not go on with a custom role that has no name', async () => {
    const config = starterConfig();
    config.seats[1] = { ...config.seats[1]!, role: 'custom' };
    const { onClose } = open({ config });
    const name = await screen.findByRole('textbox', { name: 'Role name' });
    await userEvent.click(screen.getByRole('button', { name: 'Use this council' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(name).toBeInvalid();
    await userEvent.type(name, 'Tax lawyer');
    await userEvent.click(screen.getByRole('button', { name: 'Use this council' }));
    expect(onClose.mock.calls[0]![0]!.seats[1]).toMatchObject({
      role: 'custom',
      name: 'Tax lawyer',
    });
  });

  it('keeps everything when it is closed before a custom role has its name', async () => {
    const config = starterConfig();
    config.seats[1] = { ...config.seats[1]!, role: 'custom', instructions: 'Think about tax.' };
    const { onClose } = open({ config });
    await screen.findByRole('textbox', { name: 'Role name' });
    await userEvent.keyboard('{Escape}');
    expect(onClose.mock.calls[0]![0]!.seats[1]).toMatchObject({
      role: 'custom',
      name: 'Custom role',
      instructions: 'Think about tax.',
    });
  });

  it('asks before another council replaces what was not saved', async () => {
    const { onClose } = open({ config: starterConfig('low-cost') });
    const critics = await screen.findByTestId('council-group-reviewer');
    await userEvent.click(within(critics).getByRole('button', { name: /^Add to/ }));
    const reset = async () => {
      await userEvent.click(screen.getByRole('button', { name: 'More for this council' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Reset to the default' }));
      return screen.findByRole('alertdialog');
    };
    const seats = () => within(critics).getAllByTestId('council-seat').length;
    const changed = seats();
    await userEvent.click(within(await reset()).getByRole('button', { name: 'Cancel' }));
    expect(seats()).toBe(changed);
    await userEvent.click(within(await reset()).getByRole('button', { name: 'Replace' }));
    await userEvent.click(screen.getByRole('button', { name: 'Use this council' }));
    expect(onClose.mock.calls[0]![0]).toBeNull();
  });

  it('holds a typed limit to what the account may set', async () => {
    const { onClose } = open({ config: starterConfig('deep-reasoning') });
    await userEvent.click(await screen.findByRole('button', { name: 'Limits' }));
    const minutes = screen.getByRole('spinbutton', { name: /Maximum minutes/ });
    fireEvent.change(minutes, { target: { value: '900' } });
    fireEvent.blur(minutes);
    expect(minutes).toHaveValue(60);
    await userEvent.click(screen.getByRole('button', { name: 'Use this council' }));
    expect(onClose.mock.calls[0]![0]!.limits.maxMinutes).toBe(60);
  });

  it('saves a council under a name and asks before deleting one', async () => {
    const preset = overviewReply().presets[0]!;
    const save = vi
      .spyOn(councilApi, 'savePreset')
      .mockImplementation(async ({ name, config }) => ({
        ...preset,
        id: crypto.randomUUID(),
        name,
        config,
      }));
    const remove = vi.spyOn(councilApi, 'deletePreset').mockResolvedValue();
    open({ config: starterConfig('low-cost') });
    await userEvent.click(await screen.findByRole('button', { name: 'Save as…' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Name for this council' }), 'Mine');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('combobox', { name: 'Start from' })).toHaveTextContent('Mine');

    await userEvent.click(screen.getByRole('button', { name: 'More for this council' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const question = await screen.findByRole('alertdialog');
    expect(question).toHaveTextContent(
      'This saved council is deleted for good. Past answers stay.',
    );
    expect(remove).not.toHaveBeenCalled();
    await userEvent.click(within(question).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  });
});

describe('the estimate', () => {
  it('is asked for once after a burst of changes, for the last configuration', async () => {
    open({ config: starterConfig('deep-reasoning') });
    await screen.findByTestId('council-estimate');
    const before = estimateSpy.mock.calls.length;
    vi.useFakeTimers();
    try {
      for (const name of ['Economy', 'Quality', 'Economy']) {
        fireEvent.click(screen.getByRole('button', { name }));
        act(() => void vi.advanceTimersByTime(100));
      }
      expect(estimateSpy.mock.calls).toHaveLength(before);
      await act(() => vi.advanceTimersByTimeAsync(600));
      expect(estimateSpy.mock.calls).toHaveLength(before + 1);
      expect(estimateSpy.mock.calls.at(-1)![0].config?.priority).toBe('economy');
    } finally {
      vi.useRealTimers();
    }
  });
});
