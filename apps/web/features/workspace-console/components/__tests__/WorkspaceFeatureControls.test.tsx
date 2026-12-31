import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { listRetiredModels } from '@agiworkforce/model-registry';
import {
  DEFAULT_ENTERPRISE_ADMIN_POLICY,
  DEFAULT_WORKSPACE_CONTROLS,
  UNRESTRICTED_WORKSPACE_FEATURE_ACCESS,
  WORKSPACE_FEATURES,
  WORKSPACE_FEATURE_LABELS,
  REMOTE_CONTROL_COMING_SOON_LABEL,
  REMOTE_CONTROL_RELEASE_STATE,
  isModelLive,
  listChatModels,
  modelDisplayNameById,
} from '@agiworkforce/types';

const mocks = vi.hoisted(() => ({
  policy: vi.fn(),
  updatePolicy: vi.fn(),
  upsertOverride: vi.fn(),
  deleteOverride: vi.fn(),
  overrides: vi.fn(),
  models: [] as { id: string; name: string; live: boolean }[],
}));

vi.mock('@/features/settings/hooks/use-settings-queries', () => ({
  useWorkspacePolicy: () => mocks.policy(),
  useUpdateWorkspacePolicy: () => ({ mutate: mocks.updatePolicy, isPending: false }),
  useTeamMembers: () => ({
    data: [{ userId: 'user-9', name: 'Casey Contractor', email: 'casey@acme.test' }],
  }),
}));

vi.mock('../../hooks/use-model-policy', () => ({
  useModelPolicy: () => ({ data: { catalog: { models: mocks.models, providers: [] } } }),
}));

vi.mock('../../hooks/use-workspace-roles', () => ({
  usePolicyOverrides: () => mocks.overrides(),
  useWorkspaceRoles: () => ({ data: { roles: [] } }),
  useWorkspaceGroups: () => ({ data: { groups: [] } }),
  useUpsertPolicyOverride: () => ({ mutate: mocks.upsertOverride, isPending: false, error: null }),
  useDeletePolicyOverride: () => ({ mutate: mocks.deleteOverride, isPending: false, error: null }),
  usePolicyDiagnosis: () => ({ data: undefined, error: null, isFetching: false }),
}));

import {
  describeLayer,
  featureHint,
  GOVERNED_FEATURES,
  WorkspaceFeatureControls,
} from '../WorkspaceFeatureControls';

function withPolicy(
  configured = true,
  canManagePolicy = true,
  controls = DEFAULT_WORKSPACE_CONTROLS,
) {
  mocks.policy.mockReturnValue({
    data: {
      organizationId: 'org-1',
      configured,
      canManagePolicy,
      currentUserRole: canManagePolicy ? 'admin' : 'viewer',
      policy: { controls },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.models = [];
  mocks.overrides.mockReturnValue({
    data: {
      overrides: [
        {
          id: 'override-1',
          organizationId: 'org-1',
          subjectType: 'user',
          subjectId: 'user-9',
          layer: { featureAccess: { code: false } },
          updatedAt: '2026-09-17T00:00:00.000Z',
        },
      ],
    },
  });
});

describe('WorkspaceFeatureControls', () => {
  it('refuses malformed nonempty country input instead of saving an unrestricted list', () => {
    withPolicy(true, true, { ...DEFAULT_WORKSPACE_CONTROLS, allowedCountries: ['DE'] });
    render(<WorkspaceFeatureControls />);
    const input = screen.getByLabelText(/Allowed countries, as two-letter codes/);
    fireEvent.change(input, { target: { value: 'USA' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Use two-letter country codes');
    expect(screen.getByRole('button', { name: 'Save features and defaults' })).toBeDisabled();
    expect(mocks.updatePolicy).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save features and defaults' }));
    expect(mocks.updatePolicy.mock.calls[0]![0].controls.allowedCountries).toEqual([]);
  });

  it('preserves active-empty state on feature edits and clears only after an explicit reset', () => {
    withPolicy(true, true, { ...DEFAULT_WORKSPACE_CONTROLS, countryRestrictionActive: true });
    render(<WorkspaceFeatureControls />);
    expect(screen.getByText(/No countries are currently permitted/)).toBeInTheDocument();
    expect(describeLayer({ allowedCountries: [], countryRestrictionActive: true })).toBe(
      'no countries permitted',
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Allow Code' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save features and defaults' }));
    const first = mocks.updatePolicy.mock.calls[0]![0].controls;
    expect(first).not.toHaveProperty('allowedCountries');
    expect(first).not.toHaveProperty('countryRestrictionActive');
    fireEvent.click(screen.getByRole('button', { name: 'Clear country restriction' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save features and defaults' }));
    const second = mocks.updatePolicy.mock.calls[1]![0].controls;
    expect(second.allowedCountries).toEqual([]);
    expect(second).not.toHaveProperty('countryRestrictionActive');
  });
  it('saves a switched-off feature as a controls patch on the workspace policy', () => {
    withPolicy();
    render(<WorkspaceFeatureControls />);

    fireEvent.click(screen.getByRole('switch', { name: 'Allow Code' }));
    fireEvent.change(screen.getAllByLabelText('Highest reasoning level')[0]!, {
      target: { value: 'medium' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save features and defaults' }));

    const [patch] = mocks.updatePolicy.mock.calls[0] as [
      { controls: typeof DEFAULT_WORKSPACE_CONTROLS },
    ];
    expect(patch.controls.featureAccess.code).toBe(false);
    expect(patch.controls.featureAccess.work).toBe(true);
    expect(patch.controls.maxReasoningEffort).toBe('medium');
  });

  it('saves a feature while the default model is retired, and lets the admin choose Auto', () => {
    const retired = listRetiredModels()[0]!;
    const retiredName = `${retired.displayName ?? retired.id} (retired)`;
    withPolicy(true, true, { ...DEFAULT_WORKSPACE_CONTROLS, defaultModelId: retired.id });
    render(<WorkspaceFeatureControls />);
    const select = screen.getByRole('combobox', { name: /Default model/ });
    expect(select).toHaveDisplayValue(retiredName);

    fireEvent.click(screen.getByRole('switch', { name: 'Allow Code' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save features and defaults' }));
    expect(mocks.updatePolicy.mock.calls[0]![0].controls).not.toHaveProperty('defaultModelId');

    fireEvent.change(select, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save features and defaults' }));
    expect(mocks.updatePolicy.mock.calls[1]![0].controls.defaultModelId).toBeNull();
  });

  it('offers no default a member must turn on by name, and says a stored one is not used', () => {
    const live = listChatModels().filter(isModelLive);
    mocks.models = live.map(({ id, name }) => ({ id, name, live: true }));
    const named = live.filter((model) => AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(model.provider));
    expect(named.length).toBeGreaterThan(1);
    const stored = named[0]!;
    withPolicy(true, true, { ...DEFAULT_WORKSPACE_CONTROLS, defaultModelId: stored.id });
    render(<WorkspaceFeatureControls />);

    const select = screen.getByRole('combobox', { name: /Default model/ });
    const offered = within(select)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect(offered).toHaveLength(live.length - named.length + 2);
    expect(offered.filter((id) => named.some((model) => model.id === id))).toEqual([stored.id]);
    expect(select).toHaveAccessibleDescription(
      /can['’]t be the default\. Members pick it by name\. Choose Auto or another model\./,
    );

    fireEvent.change(select, { target: { value: '' } });
    expect(
      screen.queryByText(
        /can['’]t be the default\. Members pick it by name\. Choose Auto or another model\./,
      ),
    ).toBeNull();
  });

  it('says so when the default model is listed but not available', () => {
    const unavailable = listChatModels().find((model) => !isModelLive(model))!;
    withPolicy(true, true, { ...DEFAULT_WORKSPACE_CONTROLS, defaultModelId: unavailable.id });
    render(<WorkspaceFeatureControls />);
    expect(screen.getByRole('combobox', { name: /Default model/ })).toHaveDisplayValue(
      `${modelDisplayNameById(unavailable.id)} (not available)`,
    );
  });

  it('governs every feature the policy carries, so none is left ungovernable', () => {
    withPolicy();
    render(<WorkspaceFeatureControls />);

    for (const label of Object.values(WORKSPACE_FEATURE_LABELS)) {
      expect(screen.getByRole('switch', { name: `Allow ${label}` })).toBeInTheDocument();
    }
    expect(GOVERNED_FEATURES).toEqual(expect.arrayContaining([...WORKSPACE_FEATURES]));
  });

  it('says Remote Control is coming soon while its release state is coming soon', () => {
    expect(REMOTE_CONTROL_RELEASE_STATE).toBe('coming_soon');
    withPolicy();
    render(<WorkspaceFeatureControls />);

    const remoteControl = screen.getByRole('switch', { name: 'Allow Remote Control' });
    expect(remoteControl).toBeDisabled();
    const row = remoteControl.closest('li');
    expect(within(row as HTMLElement).getByText(REMOTE_CONTROL_COMING_SOON_LABEL)).toBeVisible();
    expect(screen.queryByText(/Pairing a phone to a desktop/)).toBeNull();
  });

  it('describes Remote Control again once it is released', () => {
    expect(featureHint('remote_control', 'coming_soon')).toBe(REMOTE_CONTROL_COMING_SOON_LABEL);
    expect(featureHint('remote_control', 'released')).toBe(
      'Pairing a phone to a desktop, and driving a session from it.',
    );
    expect(featureHint('code', 'coming_soon')).toBe(
      'Cloud Code sessions, their agent, commands and notebooks.',
    );
  });

  it('starts Council on, and says what it is beside its switch', () => {
    withPolicy();
    render(<WorkspaceFeatureControls />);

    const council = screen.getByRole('switch', { name: 'Allow Council' });
    expect(DEFAULT_WORKSPACE_CONTROLS.featureAccess.council).toBe(true);
    expect(council).toBeChecked();
    const row = council.closest('li') as HTMLElement;
    expect(within(row).getByText(/Several models working on one chat request/)).toBeVisible();
  });

  it('words the Fast mode hint so it is true beside the switch in every state', () => {
    const hint = featureHint('fast_mode');
    expect(hint).toContain('Members can use it only while its switch is on.');
    expect(hint).not.toMatch(/off until|on unless/i);

    expect(UNRESTRICTED_WORKSPACE_FEATURE_ACCESS.fast_mode).toBe(true);
    expect(DEFAULT_WORKSPACE_CONTROLS.featureAccess.fast_mode).toBe(false);
    expect(DEFAULT_ENTERPRISE_ADMIN_POLICY.controls.featureAccess.fast_mode).toBe(true);
  });

  it('shows the same Fast mode hint beside an off switch (saved policy) and an on switch (never saved)', () => {
    withPolicy(true, true, DEFAULT_WORKSPACE_CONTROLS);
    const saved = render(<WorkspaceFeatureControls />);
    expect(screen.getByRole('switch', { name: 'Allow Fast mode' })).not.toBeChecked();
    expect(
      screen.getByText(/Members can use it only while its switch is on\./),
    ).toBeInTheDocument();
    saved.unmount();

    withPolicy(false, true, {
      ...DEFAULT_WORKSPACE_CONTROLS,
      featureAccess: UNRESTRICTED_WORKSPACE_FEATURE_ACCESS,
    });
    render(<WorkspaceFeatureControls />);
    expect(screen.getByRole('switch', { name: 'Allow Fast mode' })).toBeChecked();
    expect(
      screen.getByText(/Members can use it only while its switch is on\./),
    ).toBeInTheDocument();
  });

  it('saves Hooks, Event triggers and Projects as controls patches and leaves Remote Control as it was', () => {
    withPolicy();
    render(<WorkspaceFeatureControls />);

    const remoteControl = screen.getByRole('switch', { name: 'Allow Remote Control' });
    expect(remoteControl).toBeDisabled();
    const remoteControlBefore = (remoteControl as HTMLInputElement).checked;
    for (const label of ['Hooks', 'Event triggers', 'Projects']) {
      fireEvent.click(screen.getByRole('switch', { name: `Allow ${label}` }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save features and defaults' }));

    const [patch] = mocks.updatePolicy.mock.calls[0] as [
      { controls: typeof DEFAULT_WORKSPACE_CONTROLS },
    ];
    expect(patch.controls.featureAccess.remote_control).toBe(remoteControlBefore);
    expect(patch.controls.featureAccess.hooks).toBe(false);
    expect(patch.controls.featureAccess.event_triggers).toBe(false);
    expect(patch.controls.featureAccess.projects).toBe(false);
  });

  it('carries the control that stops members running tools without asking', () => {
    withPolicy();
    render(<WorkspaceFeatureControls />);

    expect(
      screen.getByRole('switch', { name: 'Allow members to run actions without asking' }),
    ).toBeChecked();
  });

  it('refuses to save from here before a workspace policy exists', () => {
    withPolicy(false);
    render(<WorkspaceFeatureControls />);

    expect(screen.getByRole('switch', { name: 'Allow Code' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save features and defaults' })).toBeNull();
    expect(screen.getByText(/Save the workspace policy above first/)).toBeInTheDocument();
    expect(screen.queryByText('Exceptions')).toBeNull();
  });

  it('shows the switches read-only to someone who cannot manage policy', () => {
    withPolicy(true, false);
    render(<WorkspaceFeatureControls />);

    expect(screen.getByRole('switch', { name: 'Allow Research' })).toBeDisabled();
    expect(screen.queryByText('Exceptions')).toBeNull();
  });

  it('writes a person exception with only the controls that differ from the defaults', () => {
    withPolicy();
    render(<WorkspaceFeatureControls />);

    fireEvent.change(screen.getByLabelText('Who the exception applies to'), {
      target: { value: 'user-9' },
    });
    const exceptions = screen
      .getByRole('button', { name: 'Save exception' })
      .closest('section') as HTMLElement;
    const researchRow = within(exceptions)
      .getAllByText('Research')
      .at(-1)!
      .closest('label') as HTMLElement;
    fireEvent.change(within(researchRow).getByRole('combobox'), { target: { value: 'off' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save exception' }));

    expect(mocks.upsertOverride).toHaveBeenCalledWith(
      { subjectType: 'user', subjectId: 'user-9', layer: { featureAccess: { research: false } } },
      expect.anything(),
    );
  });

  it('asks before removing an exception and says what the person loses', () => {
    withPolicy();
    render(<WorkspaceFeatureControls />);

    expect(screen.getByText('Person: Casey Contractor')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(mocks.deleteOverride).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('goes back to the workspace defaults');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove exception' }));
    expect(mocks.deleteOverride).toHaveBeenCalledWith('override-1');
  });
});

describe('WorkspaceFeatureControls unread exceptions', () => {
  it('says the exceptions could not be loaded instead of listing none', () => {
    mocks.overrides.mockReturnValue({ data: undefined, isError: true, refetch: vi.fn() });
    withPolicy();
    render(<WorkspaceFeatureControls />);
    expect(
      screen.getByText('The exceptions could not be loaded, so none are listed here.'),
    ).toBeInTheDocument();
  });
});
