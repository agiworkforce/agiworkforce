import { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, RefreshControl, Alert } from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AlertCircle, Building2, Check, Users, UserRound, Trash2 } from 'lucide-react-native';

import { Text } from '@/components/ui/Text';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { getBillingPlanPricing, isOrganizationAdminRole } from '@agiworkforce/types';
import { openExternalUrl } from '@/lib/safeOpenURL';
import { webPageUrl } from '@/src/platform/webContentPage';
import { useWebBillingLinksAllowed } from '@/src/features/billing/webBillingLinks';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { CloudAccountRequired, CloudSyncBlockedBanner } from '@/src/features/settings/Common';
import { ScreenHeader } from '@/src/shared/components/cloud-screen';
import {
  WORKSPACE_ROLES,
  fetchWorkspaceMembers,
  fetchWorkspaceOverview,
  removeWorkspaceMember,
  transferWorkspaceOwnership,
  updateWorkspaceMemberRole,
  type WorkspaceMember,
  type WorkspaceOverview,
  type WorkspaceRole,
} from '@/src/features/team';
import { RolePickerModal } from '@/src/features/team/RolePickerModal';
import { WorkspaceAdministration } from '@/src/features/team/WorkspaceAdministration';
import { switchWorkspace } from '@/src/features/team/switchWorkspace';
import { translatePlural } from '@/src/i18n/plural';
import { useStepUp } from '@/src/features/auth/hooks/useStepUp';
import { isStepUpCancelled, StepUpCancelledError } from '@/src/features/auth/services/stepUp';

import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
  subscribeCloudAccountEpochChange,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import { contentColumn } from '@/src/shared/layout/contentColumn';

const WEB_TEAM_PATH = '/settings/team';

type LoadState =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      account: CloudAccountEpoch;
      overview: WorkspaceOverview;
      members: WorkspaceMember[];
    }
  | { kind: 'error'; message: string };

const LOADING_STATE: LoadState = { kind: 'loading' };

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function planLabel(plan: string): string {
  return getBillingPlanPricing(plan).label;
}

export default function WorkspaceScreen() {
  const router = useRouter();
  const webLinksAllowed = useWebBillingLinksAllowed();
  const { colors: c, statusBarStyle } = useTheme();
  const isClerkLoaded = useAuthStore((state) => state.isClerkLoaded);
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const appMode = useChatAppModeStore((state) => state.appMode);
  const setAppMode = useChatAppModeStore((state) => state.setAppMode);

  const [loadedState, setState] = useState<LoadState>(LOADING_STATE);
  const state: LoadState =
    loadedState.kind === 'ready' &&
    (!isCloudAccountEpochCurrent(loadedState.account) ||
      loadedState.account.ownerId !== clerkUserId)
      ? LOADING_STATE
      : loadedState;
  const readyState = useRef(state);
  readyState.current = state;
  const [accountRevision, setAccountRevision] = useState(0);
  const loadRequest = useRef(0);
  const transferRequest = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const [roleTarget, setRoleTarget] = useState<{
    member: WorkspaceMember;
    account: CloudAccountEpoch;
    workspaceId: string;
    workspaceName: string;
    request: number;
  } | null>(null);
  const { withStepUp, modal: stepUpModal } = useStepUp();

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const account = captureCloudAccountEpoch();
      if (!account || account.ownerId !== clerkUserId) return;
      const request = ++loadRequest.current;
      const current = () =>
        !signal?.aborted && request === loadRequest.current && isCloudAccountEpochCurrent(account);
      try {
        const overview = await fetchWorkspaceOverview(signal, account);
        if (!current()) return;
        const members = overview.workspace
          ? await fetchWorkspaceMembers(overview.workspace.id, signal, account)
          : [];
        if (!current()) return;
        setState({ kind: 'ready', account, overview, members });
      } catch {
        if (!current()) return;
        setState({ kind: 'error', message: 'Could not load your workspace. Retry.' });
      }
    },
    [clerkUserId],
  );

  useEffect(() => {
    const unsubscribe = subscribeCloudAccountEpochChange(() => {
      loadRequest.current += 1;
      transferRequest.current += 1;
      setRoleTarget(null);
      setBusyMemberId(null);
      setState({ kind: 'loading' });
      setAccountRevision((revision) => revision + 1);
    });
    return () => {
      unsubscribe();
      loadRequest.current += 1;
      transferRequest.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!isClerkSignedIn || appMode !== 'cloud') return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [accountRevision, appMode, isClerkSignedIn, load]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(app)/settings' as Parameters<typeof router.replace>[0]);
  }, [router]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const handleSelectWorkspace = useCallback(
    (organizationId: string | null) => {
      setSwitchingWorkspace(true);
      void (async () => {
        try {
          if (await switchWorkspace(organizationId)) await load();
        } finally {
          setSwitchingWorkspace(false);
        }
      })();
    },
    [load],
  );

  const applyRole = useCallback(
    (member: WorkspaceMember, role: WorkspaceRole) => {
      void (async () => {
        setBusyMemberId(member.id);
        try {
          // Granting or removing an administrative role asks for a fresh proof for this member.
          await withStepUp('organization.member_role_change', member.userId, (headers) =>
            updateWorkspaceMemberRole(member.id, role, headers),
          );
          await load();
        } catch (error) {
          if (isStepUpCancelled(error)) return;
          Alert.alert('Could not change role', 'The member’s role was not changed. Retry.');
        } finally {
          setBusyMemberId(null);
        }
      })();
    },
    [load, withStepUp],
  );

  const transferOwnership = useCallback(
    (intent: NonNullable<typeof roleTarget>) => {
      const { account, member, workspaceId } = intent;
      const ready = readyState.current;
      if (
        intent.request !== transferRequest.current ||
        !isCloudAccountEpochCurrent(account) ||
        account.ownerId !== clerkUserId ||
        ready.kind !== 'ready' ||
        ready.account.epoch !== account.epoch ||
        ready.account.ownerId !== account.ownerId ||
        ready.overview.workspace?.id !== workspaceId
      )
        return;
      const request = ++transferRequest.current;
      const current = () =>
        request === transferRequest.current && isCloudAccountEpochCurrent(account);
      void (async () => {
        setBusyMemberId(member.id);
        try {
          await withStepUp('organization.transfer_ownership', workspaceId, (headers) => {
            if (!current()) throw new StepUpCancelledError();
            return transferWorkspaceOwnership(workspaceId, member.userId, headers, account);
          });
          if (current()) await load();
        } catch (error) {
          if (!current() || isStepUpCancelled(error)) return;
          Alert.alert('Could not transfer ownership', 'Check the workspace before retrying.');
        } finally {
          if (current()) setBusyMemberId(null);
        }
      })();
    },
    [clerkUserId, load, withStepUp],
  );

  const isWorkspaceOwner =
    state.kind === 'ready' && state.overview.workspace?.currentUserRole === 'owner';
  const assignableRoles = WORKSPACE_ROLES.filter((role) => role !== 'owner' || isWorkspaceOwner);
  const visibleRoleTarget =
    roleTarget &&
    isCloudAccountEpochCurrent(roleTarget.account) &&
    roleTarget.request === transferRequest.current &&
    state.kind === 'ready' &&
    state.account.epoch === roleTarget.account.epoch &&
    state.account.ownerId === roleTarget.account.ownerId &&
    state.overview.workspace?.id === roleTarget.workspaceId
      ? roleTarget
      : null;
  const ownershipConsequence =
    visibleRoleTarget && state.kind === 'ready' && state.overview.workspace
      ? `${visibleRoleTarget.member.name} takes over every admin control of ${visibleRoleTarget.workspaceName}, and only they can give ownership back. Billing does not move: if you bought the plan, you keep paying for it until you cancel it.`
      : null;

  const handleChangeRole = useCallback(
    (member: WorkspaceMember) => {
      if (
        state.kind !== 'ready' ||
        !state.overview.workspace ||
        !isCloudAccountEpochCurrent(state.account)
      )
        return;
      transferRequest.current += 1;
      setBusyMemberId(null);
      setRoleTarget({
        member,
        account: state.account,
        workspaceId: state.overview.workspace.id,
        workspaceName: state.overview.workspace.name,
        request: transferRequest.current,
      });
    },
    [state],
  );

  const chooseRole = useCallback(
    (member: WorkspaceMember, role: WorkspaceRole) => {
      if (
        role === 'owner' &&
        (!roleTarget ||
          roleTarget.request !== transferRequest.current ||
          !isCloudAccountEpochCurrent(roleTarget.account) ||
          readyState.current.kind !== 'ready' ||
          readyState.current.overview.workspace?.id !== roleTarget.workspaceId)
      )
        return;
      setRoleTarget(null);
      if (role === 'owner') {
        if (roleTarget?.member === member) transferOwnership(roleTarget);
      } else applyRole(member, role);
    },
    [applyRole, roleTarget, transferOwnership],
  );

  const handleRemoveMember = useCallback(
    (member: WorkspaceMember) => {
      Alert.alert('Remove from workspace?', `${member.name} will lose access to this workspace.`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusyMemberId(member.id);
              try {
                const { cleanupComplete } = await removeWorkspaceMember(member.id);
                if (!cleanupComplete) {
                  Alert.alert(
                    'Member removed',
                    `${member.name} no longer has access to this workspace, but some of their sign-ins or keys could not be revoked. Check the web admin console.`,
                  );
                }
                await load();
              } catch {
                Alert.alert('Could not remove member', 'Check the member list before retrying.');
              } finally {
                setBusyMemberId(null);
              }
            })();
          },
        },
      ]);
    },
    [load],
  );

  const header = <ScreenHeader title="Workspace" onBack={handleBack} />;

  if (!isClerkLoaded || !isClerkSignedIn) {
    return (
      <SafeAreaView className="flex-1" style={{ backgroundColor: c.surfaceBase }}>
        <StatusBar style={statusBarStyle} />
        {header}
        <View className="flex-1 px-4">
          <CloudAccountRequired
            isLoading={!isClerkLoaded}
            onSignIn={() => router.push(beginCloudPostAuthIntent('cloud-workspace'))}
          />
        </View>
      </SafeAreaView>
    );
  }

  const overview = state.kind === 'ready' ? state.overview : null;
  const workspace = overview?.workspace ?? null;
  const canManage = overview?.access.canManageTeam ?? false;
  // Taking access away never waits for a payment, so Remove outlives the plan.
  const canRemoveMembers = workspace !== null && isOrganizationAdminRole(workspace.currentUserRole);

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: c.surfaceBase }}>
      {stepUpModal}
      <RolePickerModal
        member={visibleRoleTarget?.member ?? null}
        roles={assignableRoles}
        ownershipConsequence={ownershipConsequence}
        onCancel={() => {
          if (roleTarget?.request !== transferRequest.current) return;
          transferRequest.current += 1;
          setRoleTarget(null);
        }}
        onChoose={chooseRole}
      />
      <StatusBar style={statusBarStyle} />
      {header}

      <ScrollView
        className="flex-1 px-4"
        contentContainerStyle={{ ...contentColumn('reading'), paddingTop: 6, paddingBottom: 44 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={c.teal} />
        }
      >
        {appMode !== 'cloud' ? (
          <View style={{ marginBottom: 12 }}>
            <CloudSyncBlockedBanner onSwitchToCloud={() => setAppMode('cloud')} />
          </View>
        ) : null}

        {state.kind === 'loading' && appMode === 'cloud' && (
          <Text
            style={{ color: c.textSecondary, fontSize: typeScale.footnote, paddingVertical: 24 }}
          >
            Loading your workspace…
          </Text>
        )}

        {state.kind === 'error' && (
          <View
            style={{
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.warningBorder,
              backgroundColor: c.warningSurface,
              padding: 14,
            }}
            accessible
            accessibilityLabel={`Could not load your workspace. ${state.message}`}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <AlertCircle size={14} color={c.agentWarning} />
              <Text
                style={{ color: c.agentWarning, fontSize: typeScale.footnote, fontWeight: '600' }}
              >
                Could not load your workspace
              </Text>
            </View>
            <Text style={{ color: c.textSecondary, fontSize: typeScale.caption, lineHeight: 17 }}>
              {state.message}
            </Text>
            <Pressable
              onPress={() => void load()}
              accessibilityRole="button"
              accessibilityLabel="Retry loading your workspace"
              style={{ marginTop: 10, alignSelf: 'flex-start' }}
            >
              <Text style={{ color: c.teal, fontSize: typeScale.footnote, fontWeight: '600' }}>
                Retry
              </Text>
            </Pressable>
          </View>
        )}

        {state.kind === 'ready' && state.overview.workspaces.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <Text
              style={{
                fontSize: typeScale.caption,
                fontWeight: '700',
                color: c.textMuted,
                marginBottom: 8,
              }}
            >
              Active workspace
            </Text>
            <Card>
              {[
                { id: null as string | null, name: 'Personal', Icon: UserRound },
                ...state.overview.workspaces.map((membership) => ({
                  id: membership.id as string | null,
                  name: membership.name,
                  Icon: Building2,
                })),
              ].map((row, index) => {
                const selected = state.overview.activeWorkspaceId === row.id;
                return (
                  <Pressable
                    key={row.id ?? 'personal'}
                    onPress={() => {
                      if (!selected && !switchingWorkspace) handleSelectWorkspace(row.id);
                    }}
                    disabled={switchingWorkspace}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, disabled: switchingWorkspace }}
                    accessibilityLabel={`Switch to ${row.name}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingHorizontal: 14,
                      paddingVertical: 13,
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: c.border,
                      opacity: switchingWorkspace && !selected ? 0.5 : 1,
                    }}
                  >
                    <row.Icon size={16} color={c.textSecondary} />
                    <Text
                      style={{ flex: 1, color: c.textPrimary, fontSize: typeScale.body }}
                      numberOfLines={1}
                    >
                      {row.name}
                    </Text>
                    {selected && <Check size={16} color={c.teal} />}
                  </Pressable>
                );
              })}
            </Card>
          </View>
        )}

        {/* Not entitled, say which plan the account is actually on rather than
            hiding the section and leaving the user guessing. */}
        {state.kind === 'ready' && !canManage && (
          <Card>
            <View className="items-center py-8 gap-3">
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 14,
                  backgroundColor: c.accentSurface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Users size={26} color={c.teal} strokeWidth={1.5} />
              </View>
              <Text
                style={{ fontSize: typeScale.headline, fontWeight: '600', color: c.textPrimary }}
              >
                Workspace administration
              </Text>
              <Text
                style={{
                  fontSize: typeScale.footnote,
                  color: c.textSecondary,
                  textAlign: 'center',
                  lineHeight: 18,
                  maxWidth: 300,
                }}
              >
                {NATIVE_PURCHASES_AVAILABLE
                  ? `This needs a provisioned Team or Enterprise plan. Your current plan is ${planLabel(overview?.access.plan ?? 'free')}.`
                  : "Workspaces aren't included in your plan."}
              </Text>
            </View>
          </Card>
        )}

        {state.kind === 'ready' && canManage && !workspace && (
          <Card>
            <View className="items-center py-8 gap-3">
              <Text
                style={{ fontSize: typeScale.headline, fontWeight: '600', color: c.textPrimary }}
              >
                No workspace yet
              </Text>
              {NATIVE_PURCHASES_AVAILABLE ? (
                <>
                  <Text
                    style={{
                      fontSize: typeScale.footnote,
                      color: c.textSecondary,
                      textAlign: 'center',
                      lineHeight: 18,
                      maxWidth: 300,
                    }}
                  >
                    Create your workspace on the web, then manage its members from here.
                  </Text>
                  {webLinksAllowed ? (
                    <Pressable
                      onPress={() => void openExternalUrl(webPageUrl(WEB_TEAM_PATH))}
                      accessibilityRole="button"
                      accessibilityLabel="Create a workspace on the web"
                    >
                      <Text
                        style={{ color: c.teal, fontSize: typeScale.footnote, fontWeight: '600' }}
                      >
                        Create on web
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              ) : null}
            </View>
          </Card>
        )}

        {state.kind === 'ready' && workspace && (
          <>
            <Card>
              <View style={{ padding: 16, gap: 4 }}>
                <Text
                  style={{ fontSize: typeScale.headline, fontWeight: '700', color: c.textPrimary }}
                >
                  {workspace.name}
                </Text>
                <Text style={{ fontSize: typeScale.caption, color: c.textMuted }}>
                  {workspace.slug}
                </Text>
                <Text
                  style={{ fontSize: typeScale.footnote, color: c.textSecondary, marginTop: 6 }}
                >
                  {planLabel(workspace.plan)} ·{' '}
                  {workspace.maxMembers === null
                    ? translatePlural('settings', 'counts.members', workspace.memberCount, {
                        one: '{{count}} member',
                        other: '{{count}} members',
                      })
                    : `${workspace.memberCount} of ${workspace.maxMembers} seats used`}
                </Text>
                <Text style={{ fontSize: typeScale.caption, color: c.textMuted, marginTop: 2 }}>
                  You are {titleCase(workspace.currentUserRole)}
                </Text>
              </View>
            </Card>

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 18,
                marginBottom: 8,
              }}
            >
              <Text style={{ fontSize: typeScale.body, fontWeight: '600', color: c.textPrimary }}>
                Members
              </Text>
            </View>

            {state.members.map((member) => (
              <Card key={member.id}>
                <View style={{ padding: 14, gap: 6 }}>
                  <Text
                    style={{ color: c.textPrimary, fontSize: typeScale.body, fontWeight: '600' }}
                    numberOfLines={1}
                  >
                    {member.name}
                    {member.isCurrentUser ? ' (you)' : ''}
                  </Text>
                  {member.email ? (
                    <Text
                      style={{ color: c.textSecondary, fontSize: typeScale.caption }}
                      numberOfLines={1}
                    >
                      {member.email}
                    </Text>
                  ) : null}
                  <Text style={{ color: c.textMuted, fontSize: typeScale.caption }}>
                    {titleCase(member.role)}
                  </Text>

                  {/* The server refuses self-removal and blocks admins from
                      removing owners, so those controls are not offered. */}
                  {canRemoveMembers && !member.isCurrentUser && (
                    <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
                      {canManage && (
                        <Pressable
                          onPress={() => handleChangeRole(member)}
                          disabled={busyMemberId === member.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Change role for ${member.name}`}
                        >
                          <Text
                            style={{
                              color: c.teal,
                              fontSize: typeScale.footnote,
                              fontWeight: '600',
                            }}
                          >
                            {busyMemberId === member.id ? 'Working…' : 'Change role'}
                          </Text>
                        </Pressable>
                      )}
                      {member.role !== 'owner' && (
                        <Pressable
                          onPress={() => handleRemoveMember(member)}
                          disabled={busyMemberId === member.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${member.name}`}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                        >
                          <Trash2 size={13} color={c.agentError} />
                          <Text
                            style={{
                              color: c.agentError,
                              fontSize: typeScale.footnote,
                              fontWeight: '600',
                            }}
                          >
                            Remove
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                </View>
              </Card>
            ))}

            {canManage && workspace ? (
              <View style={{ marginTop: 18 }}>
                <WorkspaceAdministration organizationId={workspace.id} />
              </View>
            ) : null}

            {webLinksAllowed ? (
              <Pressable
                onPress={() => void openExternalUrl(webPageUrl(WEB_TEAM_PATH))}
                accessibilityRole="button"
                accessibilityLabel="Open workspace settings on the web"
                style={{ alignSelf: 'center', paddingVertical: 16 }}
              >
                <Text style={{ color: c.teal, fontSize: typeScale.footnote, fontWeight: '600' }}>
                  Rename or delete this workspace on the web
                </Text>
              </Pressable>
            ) : (
              <Text
                style={{
                  alignSelf: 'center',
                  paddingVertical: 16,
                  color: c.textSecondary,
                  fontSize: typeScale.footnote,
                }}
              >
                Rename or delete on the web
              </Text>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
