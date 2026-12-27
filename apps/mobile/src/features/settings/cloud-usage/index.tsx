import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  MANAGED_USAGE_BUCKET_COPY,
  MANAGED_USAGE_BUCKET_ORDER,
  MONTHLY_METERED_UNIT_COPY,
  formatCreditAmount,
  formatResetsAvailable,
  formatUpliftLine,
  formatUsageResetIn,
  getModelMetadataById,
  getUsageUrgency,
  managedUsageBucketLabel,
  usageWorkloadLabel,
  type AccountUsageLimitsResponse,
  type AccountUsageHistoryGranularity,
  type AccountUsageBreakdownRow,
  type AccountUsageHistoryResponse,
  type ManagedUsagePrepaidCredits,
  type UsageLimitPromotionState,
} from '@agiworkforce/types';
import { Alert, Modal, ScrollView, View } from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { useRouter } from 'expo-router';
import { BarChart3, Coins, Info, RefreshCw } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { Switch } from '@/components/ui/Switch';
import { useThemeColors } from '@/src/ui/theme';
import { dialogPadding, typeScale } from '@/src/ui/theme/tokens';
import { PageSheetSafeArea } from '@/src/features/chat/components/ModalSafeArea';
import { StorageMeterBar } from '@/src/features/settings/StorageMeterBar';
import {
  CloudAccountRequired,
  CloudSyncBlockedBanner,
  SettingsGroup,
  SettingsInfo,
  SettingsRow,
  SettingsScreenShell,
} from '@/src/features/settings/Common';
import { useFastModeStore } from '@/src/features/model-picker/fastMode';
import { useCloudUsageStore } from './store';
import { useStoreTopUps } from './useStoreTopUps';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import { ApiHttpError } from '@/services/apiErrors';
import { freeProgramStopMessage } from '@/services/failureCopy';
import { billingRequestMessage } from '@/src/features/billing/mobileIapService';
import {
  applyLimitReset,
  enforcesUsageWindow,
  fetchUsageAllowances,
  fetchUsageHistory,
  fetchUsageOverage,
  saveUsageOverage,
  type UsageOverage,
} from '@/services/usage';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { usageResetLine } from '@/src/features/settings/plans/usageResetLine';
import {
  getBillingPlanPricing,
  isFreeBillingPlanTier,
  purchasedCreditLifetimeLine,
} from '@agiworkforce/types';
import { formatAttachmentSize } from '@/src/features/chat/utils/attachmentSize';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import {
  captureCloudAccountEpoch,
  isStaleCloudAccountOperation,
} from '@/src/features/auth/services/cloudAccountSession';

type HistoryRow = Pick<AccountUsageBreakdownRow, 'key' | 'label' | 'requests' | 'credits'>;

function formatResetDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  });
}

function UsagePercentBar({
  label,
  percentage,
  resetLabel,
  onInfo,
}: {
  label: string;
  percentage: number;
  resetLabel: string | null;
  onInfo?: () => void;
}) {
  const colors = useThemeColors();
  const clamped = Math.min(100, Math.max(0, percentage));
  const urgency = getUsageUrgency(clamped);
  const fillColor =
    urgency === 'critical'
      ? colors.agentError
      : urgency === 'warning'
        ? colors.agentWarning
        : colors.teal;

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text
          style={{
            color: colors.textPrimary,
            fontSize: typeScale.body,
            fontWeight: '600',
            flexShrink: 1,
          }}
        >
          {label}
        </Text>
        {onInfo ? (
          <Pressable
            onPress={onInfo}
            accessibilityRole="button"
            accessibilityLabel="About usage limits"
            style={{
              width: 44,
              height: 44,
              marginVertical: -12,
              marginLeft: -8,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Info size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <View
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: colors.progressTrack,
          overflow: 'hidden',
        }}
      >
        <View
          testID="usage-meter-fill"
          style={{
            height: 8,
            borderRadius: 4,
            backgroundColor: fillColor,
            width: `${clamped}%`,
          }}
        />
      </View>
      <View
        testID="usage-meter-caption"
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          columnGap: 12,
          rowGap: 2,
        }}
      >
        <Text style={{ color: colors.textSecondary, fontSize: typeScale.footnote, flexShrink: 1 }}>
          {`${Math.round(clamped)}% used`}
        </Text>
        {resetLabel && (
          <Text style={{ color: colors.textMuted, fontSize: typeScale.caption, flexShrink: 1 }}>
            {resetLabel}
          </Text>
        )}
      </View>
    </View>
  );
}

const HISTORY_OPTIONS: ReadonlyArray<{ value: AccountUsageHistoryGranularity; label: string }> = [
  { value: 'day', label: 'Days' },
  { value: 'week', label: 'Weeks' },
  { value: 'month', label: 'Months' },
];

const HISTORY_UNIT: Record<AccountUsageHistoryGranularity, string> = {
  day: 'UTC day',
  week: 'UTC week, Monday to Sunday',
  month: 'UTC calendar month',
};

const HISTORY_CAPTION: Record<AccountUsageHistoryGranularity, string> = {
  day: 'By day',
  week: 'By week',
  month: 'By month',
};

const HISTORY_ROW_LIMIT = 8;

/**
 * Requests, and credits only where bought or given credits paid: a plan's
 * usage is never stated in credits (owner decision 2026-12-02).
 */
function requestsAndCredits(requests: number, credits: number): string {
  const count = formatCount(requests, 'request', 'requests');
  return credits > 0 ? `${count} · ${formatCreditAmount(credits)} from your credits` : count;
}

function formatCount(value: number, one: string, many: string): string {
  return `${value.toLocaleString()} ${value === 1 ? one : many}`;
}

function formatLongDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatHistoryPeriod(start: string, granularity: AccountUsageHistoryGranularity): string {
  const date = new Date(start);
  if (granularity === 'month') {
    return date.toLocaleDateString(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' });
  }
  const day = date.toLocaleDateString(undefined, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  });
  return granularity === 'week' ? `Week of ${day}` : day;
}

interface UsageResource<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/** `refreshCount` is the page's Refresh: every card reloads when it changes, not only the meters. */
function useUsageResource<T>(
  key: string | null,
  load: () => Promise<T>,
  failure: string,
  refreshCount: number,
): UsageResource<T> {
  const [state, setState] = useState<{
    key: string | null;
    data: T | null;
    loading: boolean;
    error: string | null;
  }>({ key: null, data: null, loading: false, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) return undefined;
    let active = true;
    setState((current) => ({
      key,
      data: current.key === key ? current.data : null,
      loading: true,
      error: null,
    }));
    load()
      .then((data) => {
        if (active) setState({ key, data, loading: false, error: null });
      })
      .catch(() => {
        if (active) setState((current) => ({ ...current, key, loading: false, error: failure }));
      });
    return () => {
      active = false;
    };
  }, [key, load, failure, attempt, refreshCount]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);
  const current = state.key === key;
  return {
    data: current ? state.data : null,
    loading: current && state.loading,
    error: current ? state.error : null,
    reload,
  };
}

function SectionCard({
  title,
  note,
  children,
}: {
  title: string;
  note?: string | null;
  children: ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View
      style={{
        borderRadius: 14,
        backgroundColor: colors.surfaceElevated,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
        marginBottom: 18,
      }}
    >
      <View style={{ padding: 14, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 4 }}>
        <Text
          accessibilityRole="header"
          style={{ color: colors.textPrimary, fontSize: typeScale.body, fontWeight: '600' }}
        >
          {title}
        </Text>
        {note ? (
          <Text style={{ color: colors.textMuted, fontSize: typeScale.caption }}>{note}</Text>
        ) : null}
      </View>
      <View style={{ padding: 16, gap: 14 }}>{children}</View>
    </View>
  );
}

function DetailRow({ label, value, detail }: { label: string; value: string; detail?: string }) {
  const colors = useThemeColors();
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text
          style={{
            color: colors.textPrimary,
            fontSize: typeScale.subhead,
            fontWeight: '500',
            flexShrink: 1,
          }}
        >
          {label}
        </Text>
        <Text style={{ color: colors.textPrimary, fontSize: typeScale.subhead }}>{value}</Text>
      </View>
      {detail ? (
        <Text style={{ color: colors.textSecondary, fontSize: typeScale.caption }}>{detail}</Text>
      ) : null}
    </View>
  );
}

function ResourceStatus({
  resource,
  loadingLabel,
}: {
  resource: UsageResource<unknown>;
  loadingLabel: string;
}) {
  const colors = useThemeColors();
  if (resource.loading) {
    return <LoadingIndicator accessibilityLabel={loadingLabel} />;
  }
  if (!resource.error) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.textSecondary, fontSize: typeScale.footnote }}>
        {resource.error}
      </Text>
      <Pressable
        onPress={resource.reload}
        accessibilityRole="button"
        accessibilityLabel="Retry"
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
      >
        <Text
          style={{ color: colors.textPrimary, fontSize: typeScale.footnote, fontWeight: '600' }}
        >
          Retry
        </Text>
      </Pressable>
    </View>
  );
}

function bonusRow(
  bonus: ManagedUsagePrepaidCredits['bonus'],
): { value: string; detail: string } | null {
  if (bonus === undefined) return null;
  if (bonus === null) {
    return { value: 'Unavailable', detail: 'Could not read your bonus credits. Refresh to retry.' };
  }
  if (bonus.remaining <= 0) {
    return {
      value: 'None',
      detail: 'Referral and promotion credits show here with their expiry date.',
    };
  }
  return {
    value: formatCreditAmount(bonus.remaining),
    detail: bonus.next_expiry_at
      ? `Next expiry ${formatLongDate(bonus.next_expiry_at)}`
      : 'No expiry date recorded.',
  };
}

function purchasedRow(credits: ManagedUsagePrepaidCredits): { value: string; detail: string } {
  const remaining = credits.purchased.remaining;
  if (remaining === null) {
    return {
      value: 'Unavailable',
      detail: 'Could not read your purchased credits. Refresh to retry.',
    };
  }
  const expiry = credits.purchase_expiry;
  return {
    value: remaining > 0 ? formatCreditAmount(remaining) : 'None',
    detail:
      expiry && expiry.expiring_credits > 0 && expiry.next_expiry_at
        ? `${formatCreditAmount(expiry.expiring_credits)} bought on the web expire, the next on ${formatLongDate(expiry.next_expiry_at)}.${expiry.expiring_credits < remaining ? ' Credits bought in the app don’t expire.' : ''}`
        : purchasedCreditLifetimeLine('store'),
  };
}

/**
 * Only bought and given credits are shown in credits; the plan's own usage is
 * the percentage meters above (owner decision 2026-12-02). While the store
 * sells nothing the card is not shown, as before.
 */
function CreditBalancesCard({ credits }: { credits: ManagedUsagePrepaidCredits }) {
  if (!NATIVE_PURCHASES_AVAILABLE) return null;
  const bonus = bonusRow(credits.bonus);
  const purchased = purchasedRow(credits);
  return (
    <SectionCard
      title="Credit balances"
      note="Past a plan limit, bonus credits go first, soonest expiring, then purchased."
    >
      {bonus ? <DetailRow label="Bonus credits" value={bonus.value} detail={bonus.detail} /> : null}
      <DetailRow label="Purchased credits" value={purchased.value} detail={purchased.detail} />
    </SectionCard>
  );
}

function LimitResetsCard({
  resets,
  onApplied,
}: {
  resets: UsageLimitPromotionState['resets'];
  onApplied: () => void;
}) {
  const colors = useThemeColors();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = resets.grants[0] ?? null;

  const apply = async (grantId: string) => {
    setPending(true);
    setError(null);
    try {
      await applyLimitReset(grantId);
      onApplied();
    } catch (applyError) {
      setError(
        applyError instanceof ApiHttpError && applyError.status === 409
          ? 'This reset cannot be used right now. Use it once you are close to a limit.'
          : 'Your reset was not used. Try again.',
      );
    } finally {
      setPending(false);
    }
  };

  const confirmApply = () => {
    if (!next) return;
    Alert.alert(
      'Use your reset?',
      'Your 5-hour and weekly limits go back to full now. This uses one reset and cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Use reset', onPress: () => void apply(next.grant_id) },
      ],
    );
  };

  const detail = next
    ? resets.can_apply
      ? `Expires ${formatLongDate(next.expires_at)}.`
      : `Use it once you are close to a limit. Expires ${formatLongDate(next.expires_at)}.`
    : 'When you get one, it shows here with its expiry date.';

  return (
    <SectionCard title="Resets" note="A reset brings your 5-hour and weekly limits back to full.">
      <DetailRow label={formatResetsAvailable(resets.available)} value="" detail={detail} />
      {next ? (
        <Pressable
          onPress={confirmApply}
          disabled={pending || !resets.can_apply}
          accessibilityRole="button"
          accessibilityState={{ disabled: pending || !resets.can_apply }}
          style={{
            minHeight: 44,
            justifyContent: 'center',
            alignSelf: 'flex-start',
            paddingHorizontal: 16,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.border,
            opacity: pending || !resets.can_apply ? 0.5 : 1,
          }}
        >
          <Text
            style={{ color: colors.textPrimary, fontSize: typeScale.subhead, fontWeight: '600' }}
          >
            {pending ? 'Using reset…' : 'Use reset'}
          </Text>
        </Pressable>
      ) : null}
      {error ? (
        <Text
          accessibilityRole="alert"
          style={{ color: colors.textSecondary, fontSize: typeScale.footnote }}
        >
          {error}
        </Text>
      ) : null}
    </SectionCard>
  );
}

function AllowancesCard({ resource }: { resource: UsageResource<AccountUsageLimitsResponse> }) {
  const allowances = resource.data;
  const units =
    allowances?.units.filter((unit) => unit.hardLimit !== null || unit.consumed > 0) ?? [];
  const showImages = (allowances?.images.requests ?? 0) > 0;
  if (
    allowances &&
    units.length === 0 &&
    !showImages &&
    allowances.responses === null &&
    !resource.loading &&
    !resource.error
  ) {
    return null;
  }
  return (
    <SectionCard
      title="This month"
      note={allowances ? `Resets ${formatLongDate(allowances.resetAt)}` : null}
    >
      <ResourceStatus resource={resource} loadingLabel="Loading this month's usage" />
      {allowances && !resource.loading && !resource.error ? (
        <>
          {units.map((unit) => {
            const copy = MONTHLY_METERED_UNIT_COPY[unit.unit];
            return (
              <DetailRow
                key={unit.unit}
                label={copy.label}
                value={
                  unit.hardLimit === null
                    ? `${formatCount(unit.consumed, copy.one, copy.many)}, no monthly cap`
                    : `${unit.consumed.toLocaleString()} of ${formatCount(unit.hardLimit, copy.one, copy.many)}`
                }
              />
            );
          })}
          {showImages ? (
            <DetailRow
              label="Images"
              value={`${formatCount(allowances.images.images, 'image', 'images')}${
                allowances.images.credits > 0
                  ? ` · ${formatCreditAmount(allowances.images.credits)} from your credits`
                  : ''
              }`}
            />
          ) : null}
          {allowances.responses ? (
            <DetailRow
              label="Responses running now"
              value={`${allowances.responses.active} of ${allowances.responses.limit} at a time`}
            />
          ) : null}
        </>
      ) : null}
    </SectionCard>
  );
}

function StorageCard({ resource }: { resource: UsageResource<AccountUsageLimitsResponse> }) {
  const storage = resource.data?.storage ?? null;
  if (!storage || storage.usedBytes === null || resource.loading || resource.error) return null;
  return (
    <SectionCard
      title="File storage"
      note="Uploaded and generated files and project sources count toward this."
    >
      <DetailRow
        label="Used"
        value={
          storage.limitBytes === null
            ? formatAttachmentSize(storage.usedBytes)
            : `${formatAttachmentSize(storage.usedBytes)} of ${formatAttachmentSize(storage.limitBytes)}`
        }
      />
      {storage.limitBytes !== null && storage.limitBytes > 0 ? (
        <StorageMeterBar
          testID="usage-storage-meter"
          usedBytes={storage.usedBytes}
          totalBytes={storage.limitBytes}
          label={`File storage, ${formatAttachmentSize(storage.usedBytes)} of ${formatAttachmentSize(storage.limitBytes)} used`}
        />
      ) : null}
    </SectionCard>
  );
}

function HistoryRows({
  caption,
  rows,
  labelFor,
}: {
  caption: string;
  rows: readonly HistoryRow[];
  labelFor: (row: HistoryRow) => string;
}) {
  const colors = useThemeColors();
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.textSecondary, fontSize: typeScale.caption, fontWeight: '600' }}>
        {caption}
      </Text>
      {rows.slice(0, HISTORY_ROW_LIMIT).map((row) => (
        <View
          key={row.key}
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}
        >
          <Text style={{ color: colors.textPrimary, fontSize: typeScale.footnote, flexShrink: 1 }}>
            {labelFor(row)}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: typeScale.footnote }}>
            {requestsAndCredits(row.requests, row.credits)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function UsageHistoryCard({
  accountKey,
  refreshCount,
}: {
  accountKey: string;
  refreshCount: number;
}) {
  const colors = useThemeColors();
  const [granularity, setGranularity] = useState<AccountUsageHistoryGranularity>('day');
  const load = useCallback(() => fetchUsageHistory(granularity), [granularity]);
  const resource = useUsageResource<AccountUsageHistoryResponse>(
    `${accountKey}:${granularity}`,
    load,
    'Could not load your usage history.',
    refreshCount,
  );
  const history = resource.loading || resource.error ? null : resource.data;
  const periods =
    history?.periods
      .slice()
      .reverse()
      .map((period) => ({
        key: period.start,
        label: null,
        requests: period.requests,
        credits: period.credits,
      })) ?? [];

  return (
    <SectionCard
      title="Where your usage went"
      note={`Settled usage by ${HISTORY_UNIT[granularity]}. Pending requests aren’t counted yet.`}
    >
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {HISTORY_OPTIONS.map((option) => {
          const selected = option.value === granularity;
          return (
            <Pressable
              key={option.value}
              onPress={() => setGranularity(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Group usage by ${option.label.toLowerCase()}`}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: selected ? colors.textPrimary : colors.border,
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  color: colors.textPrimary,
                  fontSize: typeScale.footnote,
                  fontWeight: selected ? '600' : '400',
                }}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <ResourceStatus resource={resource} loadingLabel="Loading usage history" />
      {history && history.totals.requests === 0 ? (
        <Text style={{ color: colors.textSecondary, fontSize: typeScale.footnote }}>
          No settled usage in this period.
        </Text>
      ) : null}
      {history && history.totals.requests > 0 ? (
        <>
          <Text style={{ color: colors.textPrimary, fontSize: typeScale.footnote }}>
            {requestsAndCredits(history.totals.requests, history.totals.credits)}
          </Text>
          <HistoryRows
            caption={HISTORY_CAPTION[history.granularity]}
            rows={periods}
            labelFor={(row) => formatHistoryPeriod(row.key, history.granularity)}
          />
          <HistoryRows
            caption="By product area"
            rows={history.byWorkload}
            labelFor={(row) => usageWorkloadLabel(row.key)}
          />
          <HistoryRows
            caption="By model"
            rows={history.byModel}
            labelFor={(row) => row.label ?? getModelMetadataById(row.key)?.name ?? row.key}
          />
          {history.freshness.unsettledRequests > 0 ? (
            <Text
              accessibilityRole="text"
              style={{ color: colors.textSecondary, fontSize: typeScale.caption }}
            >
              {`${formatCount(history.freshness.unsettledRequests, 'request is', 'requests are')} still settling and not counted above.`}
            </Text>
          ) : null}
        </>
      ) : null}
    </SectionCard>
  );
}

const METERS_EXPLAINER = 'Meters refill when they reset. Larger models and tools use more.';
const LIMIT_REACHED_EXPLAINER =
  'At a limit, Cloud replies pause until reset. Local mode keeps working.';

function UsageLimitsExplainer({ body }: { body: string }) {
  return (
    <SettingsInfo testID="usage.limits-explainer" title="How limits work" body={body} icon={Info} />
  );
}

function UsageLimitsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useThemeColors();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      accessibilityViewIsModal
      allowSwipeDismissal
      onRequestClose={onClose}
    >
      <PageSheetSafeArea style={{ flex: 1, backgroundColor: colors.surfaceBase }}>
        <View
          testID="usage-limits-sheet"
          style={{ flex: 1, backgroundColor: colors.surfaceBase, padding: dialogPadding }}
        >
          <Text
            accessibilityRole="header"
            style={{
              color: colors.textPrimary,
              fontSize: typeScale.headline,
              fontWeight: '600',
              marginBottom: 12,
            }}
          >
            How usage limits work
          </Text>
          <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 24 }}>
            {MANAGED_USAGE_BUCKET_ORDER.map((bucket) => (
              <View key={bucket} style={{ gap: 2 }}>
                <Text
                  style={{ color: colors.textPrimary, fontSize: typeScale.body, fontWeight: '600' }}
                >
                  {managedUsageBucketLabel(bucket)}
                </Text>
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: typeScale.subhead,
                    lineHeight: 21,
                  }}
                >
                  {MANAGED_USAGE_BUCKET_COPY[bucket].description}
                </Text>
              </View>
            ))}
            <Text
              style={{ color: colors.textSecondary, fontSize: typeScale.subhead, lineHeight: 21 }}
            >
              {`${METERS_EXPLAINER} ${LIMIT_REACHED_EXPLAINER}`}
            </Text>
          </ScrollView>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Done"
            style={{
              minHeight: 44,
              alignSelf: 'stretch',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 999,
              backgroundColor: colors.textPrimary,
            }}
          >
            <Text
              style={{ color: colors.background, fontSize: typeScale.subhead, fontWeight: '600' }}
            >
              Done
            </Text>
          </Pressable>
        </View>
      </PageSheetSafeArea>
    </Modal>
  );
}

const USAGE_CREDITS_DESCRIPTION =
  'Keep going past your plan limits by spending credits you already hold.';

function UsageCreditsCard({ overage, onSaved }: { overage: UsageOverage; onSaved: () => void }) {
  const colors = useThemeColors();
  const [enabled, setEnabled] = useState(overage.enabled);
  const [balance, setBalance] = useState(overage.availableCredits);
  const [saving, setSaving] = useState(false);

  const toggle = async (next: boolean) => {
    if (saving) return;
    const previous = enabled;
    setSaving(true);
    setEnabled(next);
    try {
      const saved = await saveUsageOverage(next, captureCloudAccountEpoch());
      setEnabled(saved.enabled);
      setBalance(saved.availableCredits);
      onSaved();
    } catch (error) {
      setEnabled(previous);
      if (!isStaleCloudAccountOperation(error)) {
        Alert.alert('Could not update usage credits', billingRequestMessage(error, 'Try again.'));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard title="Usage credits">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text
          style={{
            flex: 1,
            color: colors.textSecondary,
            fontSize: typeScale.footnote,
            lineHeight: 18,
          }}
        >
          {USAGE_CREDITS_DESCRIPTION}
        </Text>
        <Switch
          testID="usage-credits-switch"
          value={enabled}
          onValueChange={(next) => void toggle(next)}
          disabled={saving}
          accessibilityLabel="Usage credits"
          accessibilityHint={USAGE_CREDITS_DESCRIPTION}
        />
      </View>
      <DetailRow label="Current balance" value={formatCreditAmount(balance)} />
    </SectionCard>
  );
}

export default function CloudUsageScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const isClerkLoaded = useAuthStore((s) => s.isClerkLoaded);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const clerkUserId = useAuthStore((s) => s.clerkUserId);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const setAppMode = useChatAppModeStore((s) => s.setAppMode);
  const isCloudModeActive = appMode === 'cloud';

  const ownerId = useCloudUsageStore((s) => s.ownerId);
  const cachedSnapshot = useCloudUsageStore((s) => s.snapshot);
  const loading = useCloudUsageStore((s) => s.loading);
  const error = useCloudUsageStore((s) => s.error);
  const updatedAt = useCloudUsageStore((s) => s.updatedAt);
  const load = useCloudUsageStore((s) => s.refresh);
  const snapshot = ownerId === clerkUserId ? cachedSnapshot : null;
  const lastUpdated =
    ownerId === clerkUserId && updatedAt !== null
      ? new Date(updatedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
      : null;

  useEffect(() => {
    if (isClerkSignedIn && isCloudModeActive) void load();
  }, [clerkUserId, load, isClerkSignedIn, isCloudModeActive]);

  const handleSignIn = useCallback(() => {
    router.push(beginCloudPostAuthIntent('cloud-usage'));
  }, [router]);

  const isFreePlan = snapshot ? isFreeBillingPlanTier(snapshot.planTier) : false;
  const accountKey =
    isClerkSignedIn && isCloudModeActive && clerkUserId && !isFreePlan ? clerkUserId : null;
  const storeSellsTopUps = useStoreTopUps(snapshot ? accountKey : null);
  const [refreshCount, setRefreshCount] = useState(0);
  const refreshAll = useCallback(() => {
    void load();
    setRefreshCount((count) => count + 1);
  }, [load]);
  const allowances = useUsageResource<AccountUsageLimitsResponse>(
    accountKey,
    fetchUsageAllowances,
    'Could not load this month’s usage.',
    refreshCount,
  );

  const overage = useUsageResource<UsageOverage>(
    snapshot ? accountKey : null,
    fetchUsageOverage,
    'Could not load the usage credits setting.',
    refreshCount,
  );
  const [limitsSheetOpen, setLimitsSheetOpen] = useState(false);
  const openLimitsSheet = useCallback(() => setLimitsSheetOpen(true), []);
  const closeLimitsSheet = useCallback(() => setLimitsSheetOpen(false), []);
  const refreshAfterCreditsSaved = useCallback(() => {
    void load();
    void useFastModeStore.getState().refresh();
  }, [load]);
  const showUsageCredits =
    overage.data !== null &&
    !overage.loading &&
    overage.error === null &&
    (overage.data.availableCredits > 0 || overage.data.enabled);

  const planLabel = snapshot ? getBillingPlanPricing(snapshot.planTier).label : '';
  const periodResetDate = snapshot ? formatResetDate(snapshot.usageResetAt) : null;
  const periodResetLabel = periodResetDate ? `Resets ${periodResetDate}` : null;

  const programStopNotice = snapshot?.programStop ? (
    <SettingsInfo
      testID="usage.program-stop"
      title="Free Cloud is paused"
      body={freeProgramStopMessage(snapshot.programStop)}
      icon={Info}
    />
  ) : null;

  if (!isClerkLoaded || !isClerkSignedIn) {
    return (
      <SettingsScreenShell title="Usage">
        <CloudAccountRequired isLoading={!isClerkLoaded} onSignIn={handleSignIn} />
      </SettingsScreenShell>
    );
  }

  if (isCloudModeActive && isFreePlan && !NATIVE_PURCHASES_AVAILABLE) {
    return (
      <SettingsScreenShell title="Usage">
        {programStopNotice}
        <SettingsInfo title="Free plan" body={usageResetLine('free')} icon={BarChart3} />
        <UsageLimitsExplainer body={LIMIT_REACHED_EXPLAINER} />
      </SettingsScreenShell>
    );
  }

  if (isCloudModeActive && isFreePlan) {
    return (
      <SettingsScreenShell title="Usage">
        {programStopNotice}
        <View
          style={{
            borderRadius: 14,
            backgroundColor: colors.surfaceElevated,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 16,
            gap: 14,
          }}
        >
          <Text
            style={{ color: colors.textPrimary, fontSize: typeScale.headline, fontWeight: '600' }}
          >
            Upgrade for more models and features
          </Text>
          <Pressable
            onPress={() =>
              router.push('/(app)/settings/cloud-billing' as Parameters<typeof router.push>[0])
            }
            accessibilityLabel="Upgrade"
            accessibilityRole="button"
          >
            {({ pressed }) => (
              <View
                style={{
                  alignSelf: 'flex-start',
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingHorizontal: 18,
                  borderRadius: 999,
                  backgroundColor: colors.textPrimary,
                  opacity: pressed ? 0.8 : 1,
                }}
              >
                <Text
                  style={{
                    color: colors.background,
                    fontSize: typeScale.subhead,
                    fontWeight: '600',
                  }}
                >
                  Upgrade
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      </SettingsScreenShell>
    );
  }

  return (
    <SettingsScreenShell
      title="Usage"
      help={
        NATIVE_PURCHASES_AVAILABLE
          ? { docId: 'usage-and-credits', label: 'How usage and credits work' }
          : undefined
      }
    >
      <SettingsInfo
        title="Plan usage"
        body="How much of your plan you’ve used this period."
        icon={BarChart3}
      />

      {!isCloudModeActive && <CloudSyncBlockedBanner onSwitchToCloud={() => setAppMode('cloud')} />}

      {isCloudModeActive && (
        <>
          {loading && !snapshot && (
            <View style={{ alignItems: 'center', paddingVertical: 32 }}>
              <LoadingIndicator size="large" />
            </View>
          )}

          {error && (
            <View
              style={{
                borderRadius: 12,
                backgroundColor: colors.dangerSurface,
                borderWidth: 1,
                borderColor: colors.dangerBorder,
                padding: 12,
                marginBottom: 18,
              }}
            >
              <Text style={{ color: colors.agentError, fontSize: typeScale.footnote }}>
                {error}
              </Text>
              <Pressable
                hitSlop={{ top: 6, bottom: 6 }}
                onPress={() => void load()}
                disabled={loading}
                accessibilityLabel="Retry loading usage"
                accessibilityRole="button"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  marginTop: 10,
                  minHeight: 32,
                }}
              >
                <RefreshCw size={14} color={colors.agentError} />
                <Text
                  style={{
                    color: colors.agentError,
                    fontSize: typeScale.footnote,
                    fontWeight: '600',
                  }}
                >
                  {loading ? 'Retrying…' : 'Retry'}
                </Text>
              </Pressable>
            </View>
          )}

          {snapshot && (
            <>
              {snapshot.limitPromotions?.uplifts.map((uplift) => (
                <Text
                  key={uplift.promotion_id}
                  testID="usage-uplift"
                  style={{
                    color: colors.textSecondary,
                    fontSize: typeScale.footnote,
                    marginBottom: 12,
                  }}
                >
                  {formatUpliftLine(uplift, formatLongDate(uplift.ends_at))}
                </Text>
              ))}
              {enforcesUsageWindow(snapshot, 'session') && (
                <View
                  style={{
                    borderRadius: 14,
                    backgroundColor: colors.surfaceElevated,
                    borderWidth: 1,
                    borderColor: colors.border,
                    padding: 16,
                    marginBottom: 18,
                  }}
                >
                  <UsagePercentBar
                    label={managedUsageBucketLabel('session')}
                    percentage={snapshot.sessionUsagePercentage}
                    resetLabel={formatUsageResetIn(snapshot.sessionResetAt)}
                    onInfo={openLimitsSheet}
                  />
                </View>
              )}

              {enforcesUsageWindow(snapshot, 'weekly') && (
                <>
                  <Text
                    style={{
                      color: colors.textMuted,
                      fontSize: typeScale.footnote,
                      fontWeight: '600',
                      marginBottom: 8,
                    }}
                  >
                    Weekly limits
                  </Text>
                  <View
                    style={{
                      borderRadius: 14,
                      backgroundColor: colors.surfaceElevated,
                      borderWidth: 1,
                      borderColor: colors.border,
                      overflow: 'hidden',
                      marginBottom: 18,
                    }}
                  >
                    <View style={{ padding: 16 }}>
                      <UsagePercentBar
                        label={managedUsageBucketLabel('weekly')}
                        percentage={snapshot.weeklyUsagePercentage}
                        resetLabel={formatUsageResetIn(snapshot.weeklyResetAt)}
                        onInfo={openLimitsSheet}
                      />
                    </View>
                    {enforcesUsageWindow(snapshot, 'weeklyFlagship') && (
                      <View
                        style={{
                          padding: 16,
                          borderTopWidth: 1,
                          borderTopColor: colors.border,
                        }}
                      >
                        <UsagePercentBar
                          label={managedUsageBucketLabel('weeklyFlagship')}
                          percentage={snapshot.flagshipWeeklyUsagePercentage}
                          resetLabel={formatUsageResetIn(snapshot.flagshipWeeklyResetAt)}
                        />
                      </View>
                    )}
                  </View>
                </>
              )}

              <View
                style={{
                  borderRadius: 14,
                  backgroundColor: colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: colors.border,
                  overflow: 'hidden',
                  marginBottom: 18,
                }}
              >
                <View
                  style={{
                    padding: 14,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    style={{
                      color: colors.textMuted,
                      fontSize: typeScale.caption,
                      fontWeight: '700',
                    }}
                  >
                    {planLabel} plan
                  </Text>
                  {lastUpdated && (
                    <Text style={{ color: colors.textMuted, fontSize: typeScale.caption }}>
                      Updated {lastUpdated}
                    </Text>
                  )}
                </View>

                <View style={{ padding: 16, gap: 20 }}>
                  <UsagePercentBar
                    label={managedUsageBucketLabel('period')}
                    percentage={snapshot.usagePercentage}
                    resetLabel={periodResetLabel}
                    onInfo={openLimitsSheet}
                  />
                </View>

                <View
                  style={{
                    padding: 12,
                    borderTopWidth: 1,
                    borderTopColor: colors.border,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                  }}
                >
                  {/*
                    No `style` prop on Pressable, its function-style
                    `style={({pressed}) => ({...})}` callback silently drops
                    layout properties (flexDirection/alignItems/padding) in
                    this stack (nativewind 4.2.3 + react-native-css-interop
                    0.2.3), which stacked the icon above "Refresh" instead of
                    beside it. Same class as MOBILE-PRESSABLE-CSSINTEROP-FLEXDIR-01
                    (audit/registers/known-flaws.md), using `children` as a
                    function instead routes pressed state through a plain
                    object-literal-style View, which renders correctly.
                  */}
                  <Pressable
                    onPress={refreshAll}
                    disabled={loading}
                    accessibilityLabel="Refresh usage"
                    accessibilityRole="button"
                  >
                    {({ pressed }) => (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: colors.border,
                          backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                          opacity: loading ? 0.5 : 1,
                        }}
                      >
                        <RefreshCw size={12} color={colors.textMuted} />
                        <Text style={{ color: colors.textMuted, fontSize: typeScale.caption }}>
                          Refresh
                        </Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              </View>

              {snapshot.limitPromotions ? (
                <LimitResetsCard
                  resets={snapshot.limitPromotions.resets}
                  onApplied={() => void load()}
                />
              ) : null}
              {snapshot.prepaidCredits ? (
                <CreditBalancesCard credits={snapshot.prepaidCredits} />
              ) : null}
              {storeSellsTopUps ? (
                <SettingsGroup>
                  <SettingsRow
                    label="Buy credits"
                    icon={Coins}
                    onPress={() =>
                      router.push(
                        '/(app)/settings/cloud-billing' as Parameters<typeof router.push>[0],
                      )
                    }
                    isLast
                  />
                </SettingsGroup>
              ) : null}
              <AllowancesCard resource={allowances} />
              {showUsageCredits && overage.data ? (
                <UsageCreditsCard
                  key={accountKey}
                  overage={overage.data}
                  onSaved={refreshAfterCreditsSaved}
                />
              ) : null}
              <StorageCard resource={allowances} />
              {accountKey ? (
                <UsageHistoryCard accountKey={accountKey} refreshCount={refreshCount} />
              ) : null}
              {NATIVE_PURCHASES_AVAILABLE ? null : (
                <UsageLimitsExplainer body={`${METERS_EXPLAINER} ${LIMIT_REACHED_EXPLAINER}`} />
              )}
              <UsageLimitsSheet visible={limitsSheetOpen} onClose={closeLimitsSheet} />
            </>
          )}
        </>
      )}
    </SettingsScreenShell>
  );
}
