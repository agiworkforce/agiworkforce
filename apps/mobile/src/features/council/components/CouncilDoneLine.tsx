import { useEffect } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CircleAlert, CircleStop, Scale } from 'lucide-react-native';
import type { CouncilMessageReference, CouncilRun } from '@agiworkforce/cloud-contracts';
import { translatePlural } from '@/src/i18n/plural';
import { useThemeColors } from '@/src/ui/theme';
import { spacing } from '@/src/ui/theme/tokens';
import { formatDuration } from '../presentation';
import { openCouncilReport, readCouncil, useCouncilRunStore } from '../runStore';
import { useCouncilActions } from '../useCouncilActions';
import { Body, ButtonRow, SmallButton } from './CouncilParts';
import { CouncilActionButton } from './CouncilRunParts';

const ICON_SIZE = 16;

function secondsOf(reference: CouncilMessageReference, run: CouncilRun | null): number | null {
  const worked = run?.activeSeconds ?? reference.activeSeconds;
  if (worked !== undefined) return worked;
  if (!reference.endedAt) return null;
  const seconds = (Date.parse(reference.endedAt) - Date.parse(reference.startedAt)) / 1_000;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

const OUTCOME_KEY = {
  failed: 'council.done.failed',
  cancelled: 'council.done.stopped',
  partial: 'council.done.partial',
} as const;

/** One quiet line above the answer of a council that is over, with the way to its report. */
export function CouncilDoneLine({
  reference,
  conversationId,
}: {
  reference: CouncilMessageReference;
  conversationId: string;
}) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  const run = useCouncilRunStore((state) => state.runs[reference.runId] ?? null);
  const actions = useCouncilActions(reference.runId);
  const { runId, status } = reference;
  const endedEarly = status === 'failed' || status === 'cancelled' || status === 'partial';
  const known = run !== null;

  // Only a council that ended early has a reason to say and may go on from here.
  useEffect(() => {
    if (!endedEarly || known) return undefined;
    const controller = new AbortController();
    void readCouncil(runId, controller.signal);
    return () => controller.abort();
  }, [endedEarly, known, runId]);

  const seconds = secondsOf(reference, run);
  const size = translatePlural('chat', 'council.done.size', reference.agents, {
    one: 'Council of {{count}} agent',
    other: 'Council of {{count}} agents',
  });
  const summary =
    seconds === null
      ? size
      : t('council.done.sizeAndTime', { size, time: formatDuration(t, seconds) });
  const Icon = status === 'failed' ? CircleAlert : status === 'cancelled' ? CircleStop : Scale;
  const reason = endedEarly && status !== 'cancelled' ? (run?.limitations[0] ?? null) : null;

  return (
    <View testID="council-done" style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Icon
          size={ICON_SIZE}
          color={status === 'failed' ? colors.agentError : colors.textSecondary}
          style={{ marginTop: 2 }}
        />
        <View style={{ flex: 1 }}>
          <Body tone="secondary">{summary}</Body>
          {endedEarly ? <Body>{t(OUTCOME_KEY[status])}</Body> : null}
          {reason ? <Body tone="secondary">{reason}</Body> : null}
        </View>
      </View>
      <ButtonRow>
        <SmallButton
          title={t('council.done.open')}
          onPress={() => openCouncilReport(conversationId, runId)}
          testID="council-open-report"
        />
        {run?.canContinue ? <CouncilActionButton action="continue" actions={actions} /> : null}
      </ButtonRow>
      {actions.failure ? <Body tone="danger">{actions.failure}</Body> : null}
    </View>
  );
}
