import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SeatPaymentError = vi.hoisted(
  () =>
    class SeatTypePaymentRequiredError extends Error {
      readonly paymentUrl: string | null;
      constructor(message: string, paymentUrl: string | null) {
        super(message);
        this.paymentUrl = paymentUrl;
      }
    },
);

const state = vi.hoisted(() => ({
  ownerKey: 'owner-1',
  canonicalAvailable: true,
  seatDataAvailable: true,
  organization: null as null | {
    id: string;
    name: string;
    slug: string;
    plan: string;
    memberCount: number;
    maxMembers: number | null;
    currentUserRole: 'owner' | 'admin' | 'member' | 'viewer';
  },
  activeOrganizationId: null as string | null,
  workspaces: [] as Array<{
    id: string;
    name: string;
    slug: string;
    role: 'owner' | 'admin' | 'member' | 'viewer';
    joinedAt: string;
  }>,
  access: {
    plan: 'team',
    canManageTeam: true,
    maxMembers: null as number | null,
    seatsConsumed: null as number | null,
    seatsAvailable: null as number | null,
    seatSource: 'unknown' as 'billing' | 'unprovisioned' | 'unknown',
  },
  members: [] as Array<{
    id: string;
    userId: string;
    organizationId: string;
    email: string;
    name: string;
    avatarUrl: string | null;
    role: 'owner' | 'admin' | 'member' | 'viewer';
    status: 'active';
    provisionedAt: string | null;
    joinedAt: string | null;
    lastActiveAt: string | null;
    permissions: string[];
    isCurrentUser: boolean;
    seatType?: 'standard' | 'premium';
    premiumPaidThrough?: string | null;
  }>,
  seatTypes: null as null | {
    licensedPremiumSeats: number;
    premiumSeatsAssigned: number;
    billing: { interval: 'monthly' | 'yearly'; currency: string; premiumSeatsSold: boolean };
  },
  updateSeatType: vi.fn(async () => ({})),
  seatError: null as Error | null,
  create: vi.fn(),
  switchWorkspace: vi.fn(),
  updateOrganization: vi.fn(),
  createInvitation: vi.fn(),
  resendInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  leaveOrganization: vi.fn(),
  updateRole: vi.fn(),
  removeMember: vi.fn(),
  transferOwnership: vi.fn(),
  transferPhase: null as 'writing' | null,
  inviteError: null as Error | null,
  invitations: [] as Array<{
    id: string;
    organizationId: string;
    email: string;
    role: 'admin' | 'member' | 'viewer';
    status: 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';
    invitedByUserId: string;
    acceptedByUserId: string | null;
    expiresAt: string;
    resentAt: string | null;
    resendCount: number;
    createdAt: string;
    updatedAt: string;
  }>,
}));

vi.mock('../hooks/use-settings-queries', () => ({
  useOrganizationOverview: () => ({
    data: {
      organization: state.organization,
      activeOrganizationId: state.activeOrganizationId,
      workspaces: state.workspaces,
      access: state.access,
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useTeamMembers: () => ({
    data: state.members,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useTeamSeatTypes: () => ({
    data: state.seatTypes,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  SeatTypePaymentRequiredError: SeatPaymentError,
  useUpdateTeamMemberSeatType: () => ({
    mutate: state.updateSeatType,
    mutateAsync: state.updateSeatType,
    isPending: false,
    error: state.seatError,
  }),
  useTeamInvitations: () => ({
    data: {
      invitations: state.invitations,
      seats: state.seatDataAvailable
        ? {
            organizationId: 'org-1',
            licensedSeats: state.access.maxMembers ?? 2,
            seatsConsumed: state.access.seatsConsumed ?? 1,
            seatsAvailable: state.access.seatsAvailable ?? 1,
            seatSource: state.access.seatSource === 'billing' ? 'billing' : 'unprovisioned',
            ownerUserId: 'owner',
          }
        : null,
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useCreateOrganization: () => ({
    ownerKey: state.ownerKey,
    mutate: state.create,
    isPending: false,
    error: null,
  }),
  useSwitchWorkspace: () => ({
    ownerKey: state.ownerKey,
    accountWorkspaces: state.canonicalAvailable
      ? {
          workspaces: state.workspaces.map((workspace) => ({
            ...workspace,
            id: `workspace:${workspace.id}`,
            organizationId: workspace.id,
            kind: 'organization',
            isPrimary: true,
          })),
          scope: state.activeOrganizationId ? 'organization' : 'personal',
          activeOrganizationId: state.activeOrganizationId,
          activeWorkspaceId: state.activeOrganizationId
            ? `workspace:${state.activeOrganizationId}`
            : null,
        }
      : undefined,
    mutate: state.switchWorkspace,
    isPending: false,
    error: null,
  }),
  useUpdateOrganizationSettings: () => ({
    mutate: state.updateOrganization,
    isPending: false,
    error: null,
  }),
  useCreateTeamInvitation: () => ({
    mutate: state.createInvitation,
    isPending: false,
    error: state.inviteError,
  }),
  useResendTeamInvitation: () => ({
    mutate: state.resendInvitation,
    isPending: false,
    error: null,
  }),
  useRevokeTeamInvitation: () => ({
    mutate: state.revokeInvitation,
    isPending: false,
    error: null,
  }),
  useLeaveOrganization: () => ({
    ownerKey: state.ownerKey,
    organizationId: state.organization?.id ?? null,
    workspaceName: state.organization?.name ?? null,
    currentUserRole: state.organization?.currentUserRole ?? null,
    actorUserId: 'owner',
    canMutate: state.canonicalAvailable,
    phase: null,
    prepare: (input: unknown) => {
      let current = true;
      return {
        isCurrent: () => current,
        cancel: () => {
          current = false;
        },
        submit: () => {
          if (current) {
            current = false;
            state.leaveOrganization(input);
          }
        },
      };
    },
    mutate: state.leaveOrganization,
    isPending: false,
    error: null,
  }),
  useUpdateTeamMemberRole: () => ({
    mutate: state.updateRole,
    isPending: false,
    error: null,
  }),
  useRemoveTeamMember: () => ({
    mutate: state.removeMember,
    isPending: false,
    error: null,
  }),
  useTransferOrganizationOwnership: () => ({
    ownerKey: state.ownerKey,
    organizationId: state.organization?.id ?? null,
    workspaceName: state.organization?.name ?? null,
    currentUserRole: state.organization?.currentUserRole ?? null,
    actorUserId: 'owner',
    canMutate: state.canonicalAvailable,
    phase: state.transferPhase,
    prepare: (input: unknown) => {
      let current = true;
      return {
        isCurrent: () => current,
        cancel: () => {
          current = false;
        },
        submit: () => {
          if (current) {
            current = false;
            state.transferOwnership(input);
          }
        },
      };
    },
    mutate: state.transferOwnership,
    mutateAsync: state.transferOwnership,
    isPending: false,
    error: null,
    stepUpDialog: <div data-testid="transfer-step-up-dialog" />,
  }),
}));

vi.mock('./team/SSOPanel', () => ({ SSOPanel: () => null }));

import { useChatStore } from '@shared/stores/web-chat-store';
import { TeamSection } from './TeamSection';
import { SettingsSectionNavigationProvider } from '../components/SettingsSectionLink';
import { getBillingPlanPricing } from '@agiworkforce/types';
import { memberRemovalDescription, seatPricesSentence } from '../lib/team-seat-change';

describe('TeamSection', () => {
  beforeEach(() => {
    state.seatDataAvailable = true;
    state.organization = null;
    state.activeOrganizationId = null;
    state.ownerKey = 'owner-1';
    state.canonicalAvailable = true;
    state.workspaces = [];
    state.access = {
      plan: 'team',
      canManageTeam: true,
      maxMembers: null,
      seatsConsumed: null,
      seatsAvailable: null,
      seatSource: 'unknown',
    };
    state.members = [];
    state.seatTypes = null;
    state.seatError = null;
    state.invitations = [];
    state.inviteError = null;
    state.transferPhase = null;
    vi.clearAllMocks();
  });

  it('does not send a workspace name made of spaces', () => {
    render(<TeamSection />);

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Workspace slug'), { target: { value: 'demo-team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }));

    expect(state.create).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Workspace name') as HTMLInputElement).validity.valid).toBe(
      false,
    );
  });

  it('lets an entitled user create their one real workspace', () => {
    render(<TeamSection />);

    fireEvent.change(screen.getByLabelText('Workspace name'), {
      target: { value: 'Demo Team' },
    });
    fireEvent.change(screen.getByLabelText('Workspace slug'), {
      target: { value: 'demo-team' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }));

    expect(state.create).toHaveBeenCalledWith({
      name: 'Demo Team',
      slug: 'demo-team',
    });
    expect(screen.queryByText(/SSO|SCIM/)).toBeNull();
  });

  it('does not reuse creation fields after the admission owner changes', () => {
    const { rerender } = render(<TeamSection />);
    fireEvent.change(screen.getByLabelText('Workspace name'), {
      target: { value: 'Private draft' },
    });
    fireEvent.change(screen.getByLabelText('Workspace slug'), {
      target: { value: 'private-draft' },
    });
    state.ownerKey = 'owner-2';
    rerender(<TeamSection />);
    expect(screen.getByLabelText('Workspace name')).toHaveValue('');
    expect(screen.getByLabelText('Workspace slug')).toHaveValue('');
  });

  it('does not infer Personal from an unavailable canonical workspace result', () => {
    state.canonicalAvailable = false;
    render(<TeamSection />);
    expect(screen.queryByRole('combobox', { name: 'Active workspace' })).toBeNull();
  });

  it('switches among Personal and every membership without conflating membership with ownership', () => {
    state.workspaces = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Invited Team',
        slug: 'invited-team',
        role: 'member',
        joinedAt: '2026-08-11T00:00:00.000Z',
      },
    ];

    render(<TeamSection />);

    fireEvent.change(screen.getByRole('combobox', { name: 'Active workspace' }), {
      target: { value: '11111111-1111-4111-8111-111111111111' },
    });

    expect(state.switchWorkspace).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
    expect(screen.getByRole('option', { name: 'Invited Team, member' })).toBeVisible();
  });

  it('names unsent work and waits for a decision before switching away from it', async () => {
    state.workspaces = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Invited Team',
        slug: 'invited-team',
        role: 'member',
        joinedAt: '2026-08-11T00:00:00.000Z',
      },
    ];
    useChatStore.setState({ draftsByConversation: { 'conv-1': 'half a question' } });
    try {
      render(<TeamSection />);

      fireEvent.change(screen.getByRole('combobox', { name: 'Active workspace' }), {
        target: { value: '11111111-1111-4111-8111-111111111111' },
      });

      expect(await screen.findByText(/You have an unsent message\./)).toBeVisible();
      expect(state.switchWorkspace).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Stay in this workspace' }));
      expect(state.switchWorkspace).not.toHaveBeenCalled();

      fireEvent.change(screen.getByRole('combobox', { name: 'Active workspace' }), {
        target: { value: '11111111-1111-4111-8111-111111111111' },
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Switch anyway' }));
      await waitFor(() =>
        expect(state.switchWorkspace).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111'),
      );
    } finally {
      useChatStore.setState({ draftsByConversation: {} });
    }
  });

  it('renders the workspace picker as a label-left row, not a titled card', () => {
    state.workspaces = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Invited Team',
        slug: 'invited-team',
        role: 'member',
        joinedAt: '2026-08-11T00:00:00.000Z',
      },
    ];

    render(<TeamSection />);

    // The page heading is also "Workspace" since the one-vocabulary rename, so
    // the picker is identified by the label bound to its own control.
    const picker = screen.getByRole('combobox', { name: 'Active workspace' });
    const label = document.querySelector<HTMLLabelElement>(`label[for="${picker.id}"]`);
    expect(label).toHaveTextContent('Workspace');
    const row = label!.parentElement!;
    expect(row).toHaveStyle({ display: 'flex', alignItems: 'center' });
    expect(row).toContainElement(picker);
    expect(screen.queryByText('Active workspace')).toBeNull();
    expect(screen.queryByText(/Switching reloads tenant-owned/)).toBeNull();
  });

  it('shows the plan gate as one muted line instead of a bordered notice', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'free',
      memberCount: 1,
      maxMembers: null,
      currentUserRole: 'owner',
    };
    state.access = {
      plan: 'free',
      canManageTeam: false,
      maxMembers: null,
      seatsConsumed: null,
      seatsAvailable: null,
      seatSource: 'unknown',
    };

    render(<TeamSection />);

    const notice = screen.getByText(/This workspace is on Free/i);
    expect(notice.tagName).toBe('P');
    expect(notice.closest('[role="alert"]')).toBe(notice);
  });

  it('keeps Remove and Revoke, and nothing that adds access, once the plan has lapsed', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'free',
      memberCount: 2,
      maxMembers: null,
      currentUserRole: 'owner',
    };
    state.access = {
      plan: 'free',
      canManageTeam: false,
      maxMembers: null,
      seatsConsumed: null,
      seatsAvailable: null,
      seatSource: 'unknown',
    };
    state.members = [
      {
        id: 'org-1:dismissed',
        userId: 'dismissed',
        organizationId: 'org-1',
        avatarUrl: null,
        name: 'Dismissed',
        email: 'dismissed@example.com',
        role: 'member',
        status: 'active',
        provisionedAt: null,
        joinedAt: null,
        lastActiveAt: null,
        permissions: [],
        isCurrentUser: false,
      },
    ];
    state.invitations = [
      {
        id: 'invite-1',
        organizationId: 'org-1',
        email: 'wrong@example.com',
        role: 'member',
        status: 'pending',
        expiresAt: '2026-09-01T00:00:00.000Z',
        resentAt: null,
        createdAt: '2026-08-20T00:00:00.000Z',
        updatedAt: '2026-08-20T00:00:00.000Z',
        invitedByUserId: 'owner',
        acceptedByUserId: null,
        resendCount: 0,
      },
    ];

    render(<TeamSection />);

    expect(screen.getByRole('button', { name: 'Remove Dismissed' })).toBeEnabled();
    expect(
      screen.getByRole('button', { name: 'Revoke invitation for wrong@example.com' }),
    ).toBeEnabled();
    expect(
      screen.getByText(/You can still remove people and revoke invitations\./),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Renew invitation/ })).toBeNull();
    expect(screen.queryByLabelText('Role for Dismissed')).toBeNull();
    expect(screen.queryByLabelText('Invitee email')).toBeNull();
  });

  it('shows an honest gated empty state to plans without team_admin', () => {
    state.access = {
      plan: 'ultra',
      canManageTeam: false,
      maxMembers: null,
      seatsConsumed: null,
      seatsAvailable: null,
      seatSource: 'unknown',
    };

    const onExit = vi.fn();
    render(
      <SettingsSectionNavigationProvider onNavigate={vi.fn()} onExit={onExit}>
        <TeamSection />
      </SettingsSectionNavigationProvider>,
    );

    expect(
      screen.getByText(
        /Workspaces need a Team plan with at least 2 seats, or Enterprise\. You['’]re on/i,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        /Workspaces need a Team plan with at least 2 seats, or Enterprise\. You['’]re on/i,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(new RegExp(`You['’]re on ${getBillingPlanPricing('ultra').label}`, 'i')),
    ).toBeVisible();
    expect(screen.queryByText(/Max_15x/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create workspace' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Choose Team seats' })).toHaveAttribute(
      'href',
      '/pricing#pricing-team-title',
    );
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    fireEvent.click(screen.getByRole('link', { name: 'Choose Team seats' }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('renders real members and creates a private invitation without claiming email delivery', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 2,
      maxMembers: null,
      currentUserRole: 'owner',
    };
    state.members = [
      {
        id: 'org-1:owner',
        userId: 'owner',
        organizationId: 'org-1',
        email: 'owner@example.com',
        name: 'Owner',
        avatarUrl: null,
        role: 'owner',
        status: 'active',
        provisionedAt: null,
        joinedAt: '2026-07-25T00:00:00.000Z',
        lastActiveAt: null,
        permissions: [],
        isCurrentUser: true,
      },
    ];

    render(<TeamSection />);

    expect(screen.getByText('Owner')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Invitee email'), {
      target: { value: 'member@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create invitation' }));

    expect(state.createInvitation).toHaveBeenCalledWith(
      {
        organizationId: 'org-1',
        email: 'member@example.com',
        role: 'member',
      },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    expect(screen.queryByText(/No email is sent yet/i)).toBeNull();
  });

  it.each([
    [
      { emailSent: true as const },
      'Invitation sent to member@example.com. You can also share this link.',
    ],
    [
      {
        emailSent: false as const,
        reason: 'No transactional email provider is configured. Send the link yourself.',
      },
      'No transactional email provider is configured. Send the link yourself.',
    ],
  ])('says whether the invitation email went out: %o', (delivery, sentence) => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 1,
      maxMembers: null,
      currentUserRole: 'owner',
    };
    state.createInvitation.mockImplementation(
      (_input: unknown, options: { onSuccess: (result: unknown) => void }) =>
        options.onSuccess({
          invitation: { id: 'inv-1' },
          inviteToken: 'x'.repeat(32),
          delivery,
        }),
    );

    render(<TeamSection />);
    fireEvent.change(screen.getByLabelText('Invitee email'), {
      target: { value: 'member@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create invitation' }));

    expect(screen.getByText(sentence)).toBeVisible();
  });

  it('surfaces an invitation error inline', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 1,
      maxMembers: null,
      currentUserRole: 'owner',
    };
    state.inviteError = new Error('An invitation for that address is already pending.');

    render(<TeamSection />);

    expect(screen.getByRole('alert')).toHaveTextContent('already pending');
  });

  it('routes contract-priced workspace seat changes to the existing contract page', () => {
    state.organization = {
      id: 'org-1',
      name: 'Enterprise',
      slug: 'enterprise',
      plan: 'enterprise',
      memberCount: 1,
      maxMembers: 1,
      currentUserRole: 'owner',
    };
    state.access.plan = 'enterprise';
    render(<TeamSection />);
    expect(screen.getByRole('link', { name: 'Review contract' })).toHaveAttribute(
      'href',
      '/workspace/billing',
    );
    expect(screen.queryByRole('link', { name: 'Change seats' })).toBeNull();
  });

  it('names unknown seat values instead of showing punctuation as a value', () => {
    state.organization = {
      id: 'org-1',
      name: 'Enterprise',
      slug: 'enterprise',
      plan: 'enterprise',
      memberCount: 1,
      maxMembers: null,
      currentUserRole: 'owner',
    };
    state.seatDataAvailable = false;
    render(<TeamSection />);
    expect(screen.getByText('Licensed').nextSibling).toHaveTextContent('Not set');
    expect(screen.getByText('In use').nextSibling).toHaveTextContent('Unavailable');
    expect(screen.getByText('Available').nextSibling).toHaveTextContent('Unknown');
  });

  describe.each(['member', 'viewer'] as const)('seat billing links for a %s', (role) => {
    it('are not shown to someone who cannot administer the workspace', () => {
      state.organization = {
        id: 'org-1',
        name: 'Demo Team',
        slug: 'demo-team',
        plan: 'team',
        memberCount: 2,
        maxMembers: 5,
        currentUserRole: role,
      };
      state.access = {
        plan: 'team',
        canManageTeam: false,
        maxMembers: 5,
        seatsConsumed: 3,
        seatsAvailable: 2,
        seatSource: 'billing',
      };

      render(<TeamSection />);

      expect(screen.queryByRole('link', { name: 'Change seats' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Manage billing' })).toBeNull();
      expect(screen.queryByTestId('team-reduce-seats')).toBeNull();
    });
  });

  it('offers the owner of a billed workspace an in-app seat reduction, but not an admin', () => {
    const base = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 2,
      maxMembers: 5,
    };
    state.access = {
      plan: 'team',
      canManageTeam: true,
      maxMembers: 5,
      seatsConsumed: 3,
      seatsAvailable: 2,
      seatSource: 'billing',
    };
    state.seatTypes = {
      licensedPremiumSeats: 0,
      premiumSeatsAssigned: 0,
      billing: { interval: 'yearly', currency: 'usd', premiumSeatsSold: true },
    } as NonNullable<typeof state.seatTypes>;
    state.organization = { ...base, currentUserRole: 'owner' };
    const { unmount } = render(<TeamSection />);
    expect(screen.getByTestId('team-reduce-seats')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reduce seats' })).toBeDisabled();
    unmount();

    state.organization = { ...base, currentUserRole: 'admin' };
    render(<TeamSection />);
    expect(screen.queryByTestId('team-reduce-seats')).toBeNull();
    expect(screen.getByRole('link', { name: 'Change seats' })).toBeVisible();
  });

  it('tells the owner why seats cannot be reduced when every seat is held', () => {
    state.seatTypes = {
      licensedPremiumSeats: 0,
      premiumSeatsAssigned: 0,
      billing: { interval: 'monthly', currency: 'usd', premiumSeatsSold: true },
    } as NonNullable<typeof state.seatTypes>;
    state.access = {
      plan: 'team',
      canManageTeam: true,
      maxMembers: 4,
      seatsConsumed: 4,
      seatsAvailable: 0,
      seatSource: 'billing',
    };
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 3,
      maxMembers: 4,
      currentUserRole: 'owner',
    };

    render(<TeamSection />);

    expect(screen.queryByTestId('team-reduce-seats')).toBeNull();
    expect(screen.getByTestId('team-reduce-seats-held')).toHaveTextContent(
      'Every seat is in use or reserved. Remove a member or revoke an invitation first.',
    );
  });

  it('shows billing-backed available seats and manages a pending invitation', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 2,
      maxMembers: 5,
      currentUserRole: 'owner',
    };
    state.access = {
      plan: 'team',
      canManageTeam: true,
      maxMembers: 5,
      seatsConsumed: 3,
      seatsAvailable: 2,
      seatSource: 'billing',
    };
    state.invitations = [
      {
        id: 'invite-1',
        organizationId: 'org-1',
        email: 'pending@example.com',
        role: 'viewer',
        status: 'pending',
        invitedByUserId: 'owner',
        acceptedByUserId: null,
        expiresAt: '2026-08-18T00:00:00.000Z',
        resentAt: null,
        resendCount: 0,
        createdAt: '2026-08-11T00:00:00.000Z',
        updatedAt: '2026-08-11T00:00:00.000Z',
      },
    ];

    render(<TeamSection />);

    expect(screen.getByText('Licensed').nextSibling).toHaveTextContent('5');
    expect(screen.getByText('In use').nextSibling).toHaveTextContent('3');
    expect(screen.getByText('Available').nextSibling).toHaveTextContent('2');
    expect(screen.getByRole('link', { name: 'Change seats' })).toHaveAttribute(
      'href',
      '/pricing?seats=5#pricing-team-title',
    );
    expect(screen.getByText('pending@example.com')).toBeVisible();

    state.resendInvitation.mockImplementationOnce(
      (_input: unknown, options: { onSuccess: (result: unknown) => void }) =>
        options.onSuccess({
          invitation: { id: 'invite-1' },
          inviteToken: 'y'.repeat(32),
          delivery: { emailSent: true },
        }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Renew invitation for pending@example.com' }),
    );
    expect(state.resendInvitation).toHaveBeenCalledWith(
      { organizationId: 'org-1', invitationId: 'invite-1' },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    expect(screen.getByText('Private link for pending@example.com')).toBeVisible();

    state.revokeInvitation.mockImplementationOnce(
      (_input: unknown, options: { onSuccess: () => void }) => options.onSuccess(),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Revoke invitation for pending@example.com' }),
    );
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'can no longer join with this link. The seat is free now.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Revoke invitation' }));
    expect(state.revokeInvitation).toHaveBeenCalledWith(
      { organizationId: 'org-1', invitationId: 'invite-1' },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    expect(screen.queryByText('Private link for pending@example.com')).not.toBeInTheDocument();
  });

  it('says in one line when fewer seats are paid for than are in use', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 30,
      maxMembers: 2,
      currentUserRole: 'owner',
    };
    state.access = {
      plan: 'team',
      canManageTeam: true,
      maxMembers: 2,
      seatsConsumed: 30,
      seatsAvailable: 0,
      seatSource: 'billing',
    };

    render(<TeamSection />);

    expect(screen.getByTestId('team-seats-over-capacity')).toHaveTextContent(
      '30 of 2 seats in use. Members past 2 have no seat until you free seats or buy more.',
    );
    expect(screen.getByText('Available').nextSibling).toHaveTextContent('0');
  });

  it('shows no over-capacity notice while seats in use fit the licence', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 3,
      maxMembers: 5,
      currentUserRole: 'owner',
    };
    state.access = {
      plan: 'team',
      canManageTeam: true,
      maxMembers: 5,
      seatsConsumed: 3,
      seatsAvailable: 2,
      seatSource: 'billing',
    };

    render(<TeamSection />);

    expect(screen.getByText('In use').nextSibling).toHaveTextContent('3');
    expect(screen.queryByTestId('team-seats-over-capacity')).toBeNull();
  });

  it('uses wrapping form layouts that stay usable in a narrow settings dialog', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 1,
      maxMembers: null,
      currentUserRole: 'owner',
    };

    render(<TeamSection />);

    const detailsForm = screen.getByLabelText('Workspace name').closest('form');
    const addMemberForm = screen.getByLabelText('Invitee email').closest('form');

    expect(detailsForm?.style.gridTemplateColumns).toContain('auto-fit');
    expect(addMemberForm?.style.flexWrap).toBe('wrap');
  });

  it('lets a non-owner safely leave and explains that the seat is released', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 2,
      maxMembers: 5,
      currentUserRole: 'member',
    };

    render(<TeamSection />);

    fireEvent.click(screen.getByRole('button', { name: 'Leave workspace' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('You lose access to Demo Team now');
    fireEvent.click(screen.getByRole('button', { name: 'Leave workspace' }));
    expect(state.leaveOrganization).toHaveBeenCalledWith({ organizationId: 'org-1' });
  });

  it('transfers ownership and leaves atomically from the owner UI', () => {
    state.organization = {
      id: 'org-1',
      name: 'Demo Team',
      slug: 'demo-team',
      plan: 'team',
      memberCount: 2,
      maxMembers: 5,
      currentUserRole: 'owner',
    };
    state.members = [
      {
        id: 'org-1:owner',
        userId: 'owner',
        organizationId: 'org-1',
        email: 'owner@example.com',
        name: 'Owner',
        avatarUrl: null,
        role: 'owner',
        status: 'active',
        provisionedAt: null,
        joinedAt: null,
        lastActiveAt: null,
        permissions: [],
        isCurrentUser: true,
      },
      {
        id: 'org-1:successor',
        userId: 'successor',
        organizationId: 'org-1',
        email: 'successor@example.com',
        name: 'Successor',
        avatarUrl: null,
        role: 'admin',
        status: 'active',
        provisionedAt: null,
        joinedAt: null,
        lastActiveAt: null,
        permissions: [],
        isCurrentUser: false,
      },
    ];

    render(<TeamSection />);

    const leaveButton = screen.getByRole('button', { name: 'Transfer ownership and leave' });
    expect(leaveButton).toBeDisabled();
    fireEvent.change(screen.getByLabelText('New workspace owner'), {
      target: { value: 'successor' },
    });
    expect(leaveButton).toBeEnabled();
    fireEvent.click(leaveButton);
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'If you bought the plan, your card is charged until you cancel in Settings > Billing. Only the person who bought it can change or cancel it, and cancelling ends it for everyone in the workspace.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Transfer and leave' }));
    expect(state.leaveOrganization).toHaveBeenCalledWith({
      organizationId: 'org-1',
      successorUserId: 'successor',
    });
  });

  function renderAsOwnerWithMember() {
    state.organization = {
      id: 'org-1',
      name: 'Acme',
      slug: 'acme',
      plan: 'team',
      memberCount: 2,
      maxMembers: null,
      currentUserRole: 'owner',
    };
    state.members = [
      {
        id: 'm-1',
        userId: 'owner',
        organizationId: 'org-1',
        email: 'owner@example.com',
        name: 'Owner',
        avatarUrl: null,
        role: 'owner',
        status: 'active',
        provisionedAt: null,
        joinedAt: null,
        lastActiveAt: null,
        permissions: [],
        isCurrentUser: true,
      },
      {
        id: 'm-2',
        userId: 'successor',
        organizationId: 'org-1',
        email: 'successor@example.com',
        name: 'Successor',
        avatarUrl: null,
        role: 'member',
        status: 'active',
        provisionedAt: null,
        joinedAt: null,
        lastActiveAt: null,
        permissions: [],
        isCurrentUser: false,
      },
    ];
    render(<TeamSection />);
  }

  it('transfers ownership without leaving, and keeps the outgoing role the owner picked', () => {
    renderAsOwnerWithMember();

    const submit = screen.getByTestId('transfer-ownership-submit');
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByTestId('transfer-ownership-member'), {
      target: { value: 'successor' },
    });
    fireEvent.change(screen.getByTestId('transfer-ownership-outgoing-role'), {
      target: { value: 'viewer' },
    });
    expect(submit).toBeEnabled();

    fireEvent.click(submit);
    fireEvent.click(screen.getByRole('button', { name: 'Transfer ownership' }));

    expect(state.transferOwnership).toHaveBeenCalledWith({
      organizationId: 'org-1',
      toUserId: 'successor',
      outgoingOwnerRole: 'viewer',
    });
    expect(state.leaveOrganization).not.toHaveBeenCalled();
  });

  it('mounts the step-up challenge, which the 403 has no other way to reach', () => {
    state.transferPhase = 'writing';
    renderAsOwnerWithMember();

    expect(screen.getByTestId('transfer-step-up-dialog')).toBeInTheDocument();
  });

  it('names who gains what and what the owner loses before transferring', () => {
    renderAsOwnerWithMember();

    fireEvent.change(screen.getByTestId('transfer-ownership-member'), {
      target: { value: 'successor' },
    });
    fireEvent.click(screen.getByTestId('transfer-ownership-submit'));

    const description = screen.getByText(/becomes the owner of Acme/i);
    expect(description.textContent).toContain('Successor');
    expect(description.textContent).not.toContain('with billing');
    expect(description.textContent).toContain("Billing doesn't move.");
    expect(description.textContent).toContain(
      'If you bought the plan, your card is charged until you cancel in Settings > Billing. Only the person who bought it can change or cancel it, and cancelling ends it for everyone in the workspace.',
    );
    expect(description.textContent).toContain('You become Admin');
    expect(state.transferOwnership).not.toHaveBeenCalled();
  });

  it('lets the ownership fields stack instead of holding the pane open at 390', () => {
    // The pane's own container is a grid column that cannot shrink below its
    // widest child's min-content. A bare minmax(220px, 1fr) put a 454px floor
    // under this card, which held the whole Team pane at 496px inside 348px and
    // pushed every heading off a phone. min(220px, 100%) lets the track fall to
    // the container width, so the two fields stack.
    renderAsOwnerWithMember();

    const field = screen.getByTestId('transfer-ownership-member');
    const grid = field.closest('div[style*="grid-template-columns"]');
    expect(grid, 'the two ownership fields should share one grid').not.toBeNull();

    const columns = (grid as HTMLElement).style.gridTemplateColumns;
    expect(columns).toContain('min(220px, 100%)');
    expect(
      columns,
      'a bare pixel floor cannot shrink, which is what broke the phone width',
    ).not.toMatch(/minmax\(\s*220px/);
  });

  it('gives the owner a way to reach workspace deletion, and says what it costs', () => {
    state.organization = {
      id: 'org-1',
      name: 'Acme',
      slug: 'acme',
      plan: 'team',
      memberCount: 12,
      maxMembers: null,
      currentUserRole: 'owner',
    };

    render(<TeamSection />);

    const link = screen.getByRole('link', { name: 'Delete workspace' });
    expect(link).toHaveAttribute('href', '/admin/workspace-deletion');
    expect(screen.getByText(/for all 12 members/)).toBeVisible();
    expect(
      screen.getByText(/\. You schedule it on the next page and can cancel until that date\./),
    ).toBeVisible();
  });

  it('does not offer deletion to an admin who does not own the workspace', () => {
    state.organization = {
      id: 'org-1',
      name: 'Acme',
      slug: 'acme',
      plan: 'team',
      memberCount: 12,
      maxMembers: null,
      currentUserRole: 'admin',
    };

    render(<TeamSection />);

    expect(screen.queryByRole('link', { name: 'Delete workspace' })).toBeNull();
  });

  it('never offers the transfer to a member who is not the owner', () => {
    state.organization = {
      id: 'org-1',
      name: 'Acme',
      slug: 'acme',
      plan: 'team',
      memberCount: 2,
      maxMembers: null,
      currentUserRole: 'admin',
    };
    state.members = [];

    render(<TeamSection />);

    expect(screen.queryByTestId('transfer-ownership-submit')).toBeNull();
  });

  describe('seat types', () => {
    function teamWorkspace(role: 'owner' | 'admin' | 'member') {
      state.organization = {
        id: 'org-1',
        name: 'Acme',
        slug: 'acme',
        plan: 'team',
        memberCount: 2,
        maxMembers: 4,
        currentUserRole: role,
      };
      state.access = { ...state.access, maxMembers: 4, seatsConsumed: 2, seatsAvailable: 2 };
      state.members = [
        seatMember('owner-1', 'Ada Owner', 'owner', 'standard', role === 'owner'),
        seatMember('member-1', 'Grace Member', 'member', 'standard', role !== 'owner'),
      ];
    }

    function seatMember(
      userId: string,
      name: string,
      role: 'owner' | 'admin' | 'member',
      seatType: 'standard' | 'premium',
      isCurrentUser: boolean,
    ) {
      return {
        id: `org-1:${userId}`,
        userId,
        organizationId: 'org-1',
        email: `${userId}@example.com`,
        name,
        avatarUrl: null,
        role,
        status: 'active' as const,
        provisionedAt: null,
        joinedAt: '2026-10-01T00:00:00.000Z',
        lastActiveAt: null,
        permissions: [],
        isCurrentUser,
        seatType,
        premiumPaidThrough: null,
      };
    }

    function sellPremiumSeats(overrides: Partial<NonNullable<typeof state.seatTypes>> = {}): void {
      state.seatTypes = {
        licensedPremiumSeats: 0,
        premiumSeatsAssigned: 0,
        billing: { interval: 'monthly', currency: 'usd', premiumSeatsSold: true },
        ...overrides,
      };
    }

    it('names the price change and waits for the answer before a Premium seat is charged', async () => {
      teamWorkspace('owner');
      sellPremiumSeats();
      render(<TeamSection />);

      fireEvent.change(screen.getByRole('combobox', { name: 'Seat type for Grace Member' }), {
        target: { value: 'premium' },
      });

      expect(await screen.findByText('Move Grace Member to a Premium seat?')).toBeVisible();
      expect(screen.getByText(/This seat goes from \$25\/month to \$125\/month\./)).toBeVisible();
      expect(
        screen.getByText(
          /\. The difference for this billing period is charged now, and renewals cost the Premium price\./,
        ),
      ).toBeVisible();
      expect(state.updateSeatType).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Keep Standard seat' }));
      expect(state.updateSeatType).not.toHaveBeenCalled();

      fireEvent.change(screen.getByRole('combobox', { name: 'Seat type for Grace Member' }), {
        target: { value: 'premium' },
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Move to Premium' }));

      await waitFor(() =>
        expect(state.updateSeatType).toHaveBeenCalledWith({
          memberId: 'org-1:member-1',
          organizationId: 'org-1',
          seatType: 'premium',
        }),
      );
    });

    it('quotes yearly prices to a workspace billed yearly', async () => {
      teamWorkspace('owner');
      sellPremiumSeats({
        billing: { interval: 'yearly', currency: 'usd', premiumSeatsSold: true },
      });
      render(<TeamSection />);

      fireEvent.change(screen.getByRole('combobox', { name: 'Seat type for Grace Member' }), {
        target: { value: 'premium' },
      });

      expect(
        await screen.findByText(/This seat goes from \$240\/year to \$1,200\/year\./),
      ).toBeVisible();
    });

    it('says nothing more is charged when a paid Premium seat is unassigned', async () => {
      teamWorkspace('owner');
      sellPremiumSeats({ licensedPremiumSeats: 2, premiumSeatsAssigned: 1 });
      render(<TeamSection />);

      fireEvent.change(screen.getByRole('combobox', { name: 'Seat type for Grace Member' }), {
        target: { value: 'premium' },
      });

      expect(
        await screen.findByText(
          /already pays for 1 unassigned Premium seat, so there's no extra charge/,
        ),
      ).toBeVisible();
      expect(screen.getByText(/This workspace already pays for/)).toBeVisible();
    });

    it('says a move to Standard keeps Premium usage until the paid period ends, with no refund', async () => {
      teamWorkspace('owner');
      sellPremiumSeats({ licensedPremiumSeats: 1, premiumSeatsAssigned: 1 });
      state.members = [
        seatMember('owner-1', 'Ada Owner', 'owner', 'standard', true),
        seatMember('member-1', 'Grace Member', 'member', 'premium', false),
      ];
      render(<TeamSection />);

      fireEvent.change(screen.getByRole('combobox', { name: 'Seat type for Grace Member' }), {
        target: { value: 'standard' },
      });

      expect(await screen.findByText('Move Grace Member to a Standard seat?')).toBeVisible();
      expect(
        screen.getByText(
          /From the next renewal this seat costs \$25\/month instead of \$125\/month\./,
        ),
      ).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Move to Standard' }));
      await waitFor(() =>
        expect(state.updateSeatType).toHaveBeenCalledWith(
          expect.objectContaining({ memberId: 'org-1:member-1', seatType: 'standard' }),
        ),
      );
    });

    it('lets an admin assign only a Premium seat that is already paid for', () => {
      teamWorkspace('admin');
      state.members = [
        seatMember('owner-1', 'Ada Owner', 'owner', 'premium', false),
        seatMember('member-1', 'Grace Member', 'member', 'standard', false),
        seatMember('admin-1', 'Alan Admin', 'admin', 'standard', true),
      ];
      sellPremiumSeats({ licensedPremiumSeats: 1, premiumSeatsAssigned: 1 });
      const { unmount } = render(<TeamSection />);

      expect(screen.getByRole('combobox', { name: 'Seat type for Grace Member' })).toBeDisabled();
      expect(screen.getByRole('combobox', { name: 'Seat type for Alan Admin' })).toBeDisabled();
      expect(screen.getByRole('combobox', { name: 'Seat type for Ada Owner' })).toBeDisabled();
      expect(screen.getByRole('combobox', { name: 'Seat type for Grace Member' })).toHaveAttribute(
        'title',
        expect.stringContaining('Only the workspace owner'),
      );
      unmount();

      sellPremiumSeats({ licensedPremiumSeats: 2, premiumSeatsAssigned: 1 });
      render(<TeamSection />);

      expect(screen.getByRole('combobox', { name: 'Seat type for Grace Member' })).toBeEnabled();
      expect(screen.getByRole('combobox', { name: 'Seat type for Ada Owner' })).toBeDisabled();
    });

    it('shows the invoice link and asks for the seat to be assigned again when the charge needs payment', () => {
      teamWorkspace('owner');
      sellPremiumSeats();
      state.seatError = new SeatPaymentError(
        'The charge for the Premium seat has not completed. Pay the invoice, then assign the Premium seat again.',
        'https://invoice.stripe.test/in_1',
      );
      render(<TeamSection />);

      const alert = screen.getByTestId('team-seat-payment-pending');
      expect(alert).toHaveTextContent('assign the Premium seat again');
      expect(screen.getByRole('link', { name: 'Pay the invoice' })).toHaveAttribute(
        'href',
        'https://invoice.stripe.test/in_1',
      );
    });

    it('lets the owner set their own seat type', () => {
      teamWorkspace('owner');
      sellPremiumSeats();
      render(<TeamSection />);

      expect(screen.getByRole('combobox', { name: 'Seat type for Ada Owner' })).toBeEnabled();
    });

    it('shows a member each seat type without any control to change it', () => {
      teamWorkspace('member');
      sellPremiumSeats({ licensedPremiumSeats: 1, premiumSeatsAssigned: 1 });
      state.members = [
        seatMember('owner-1', 'Ada Owner', 'owner', 'premium', false),
        seatMember('member-1', 'Grace Member', 'member', 'standard', true),
      ];
      render(<TeamSection />);

      expect(screen.queryByRole('combobox', { name: /Seat type for/ })).toBeNull();
      expect(screen.getByText('Premium seat')).toBeVisible();
      expect(screen.getByText('Standard seat')).toBeVisible();
    });

    it('offers no Premium seat where the workspace is billed in a currency that has none', () => {
      teamWorkspace('owner');
      sellPremiumSeats({
        billing: { interval: 'monthly', currency: 'inr', premiumSeatsSold: false },
      });
      render(<TeamSection />);

      expect(screen.getByRole('combobox', { name: 'Seat type for Grace Member' })).toBeDisabled();
    });

    it('shows how many paid Premium seats are assigned', () => {
      teamWorkspace('owner');
      sellPremiumSeats({ licensedPremiumSeats: 3, premiumSeatsAssigned: 1 });
      render(<TeamSection />);

      expect(screen.getByTestId('team-premium-seats')).toHaveTextContent('1 of 3');
      expect(screen.getByText(seatPricesSentence('monthly'), { exact: false })).toBeVisible();
    });

    it('shows the list prices where seats can be bought but no subscription pays for them yet', () => {
      teamWorkspace('owner');
      state.access = { ...state.access, plan: 'team', seatSource: 'unprovisioned' };
      render(<TeamSection />);

      expect(screen.getByRole('link', { name: 'Change seats' })).toBeVisible();
      expect(screen.getByText(seatPricesSentence('monthly'), { exact: false })).toBeVisible();
    });

    it.each(['billing', 'unprovisioned'] as const)(
      'says what removing a member does to a seat that is %s',
      (seatSource) => {
        teamWorkspace('owner');
        state.access = { ...state.access, plan: 'team', seatSource };
        render(<TeamSection />);
        fireEvent.click(screen.getByRole('button', { name: 'Remove Grace Member' }));

        const question = memberRemovalDescription('Grace Member', seatSource === 'billing');
        expect(screen.getByRole('alertdialog')).toHaveTextContent(question);
        expect(question.includes('you pay for it until you reduce your seats')).toBe(
          seatSource === 'billing',
        );
      },
    );

    it('shows no seat types on a workspace that has none to assign', () => {
      teamWorkspace('owner');
      render(<TeamSection />);

      expect(screen.queryByRole('combobox', { name: /Seat type for/ })).toBeNull();
      expect(screen.queryByTestId('team-premium-seats')).toBeNull();
    });
  });
});
