import { useEffect, useRef } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Pause } from 'lucide-react-native';
import { councilStageCount } from '@agiworkforce/client-runtime';
import {
  canMessageCouncil,
  type CouncilMessageReference,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import { AgiMark } from '@/components/ui/AgiMark';
import { renderMarkdownContent } from '@/src/features/chat/components/MessageContentRenderer';
import { radii, useThemeColors } from '@/src/ui/theme';
import { spacing } from '@/src/ui/theme/tokens';
import { askedNote, formatAmount, formatNumber, memberName } from '../presentation';
import { openCouncilReport, useCouncilRunStore } from '../runStore';
import { useCouncilActions, type CouncilActions } from '../useCouncilActions';
import { Body, ButtonRow, Meter, SmallButton } from './CouncilParts';
import { CouncilActionButton, CouncilHold, CouncilPauseButton } from './CouncilRunParts';

const SHOWN_AGENTS = 4;
const MARK_SIZE = 16;

function Working({
  run,
  conversationId,
  actions,
}: {
  run: CouncilRun;
  conversationId: string;
  actions: CouncilActions;
}) {
  const { t } = useTranslation('chat');
  const { step, steps } = councilStageCount(run);
  const working = run.agents.filter((agent) => agent.status === 'working');
  const shown = working.slice(0, SHOWN_AGENTS);
  const used = formatAmount(t, run.spent);
  const asked = askedNote(t, run);
  const stage = t('council.stage.count', {
    finished: formatNumber(step),
    total: formatNumber(steps),
  });
  return (
    <>
      <View style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <AgiMark size={MARK_SIZE} spinning />
          <View style={{ flex: 1 }}>
            <Body strong>{t(`council.activity.${run.stage}`)}</Body>
          </View>
        </View>
        <Meter percent={(step / steps) * 100} label={stage} />
        <Body tone="secondary">
          {[stage, used ? t('council.live.used', { amount: used }) : null]
            .filter(Boolean)
            .join(' · ')}
        </Body>
        {asked ? <Body>{asked}</Body> : null}
      </View>
      {shown.length > 0 ? (
        <View testID="council-agents-working" style={{ gap: spacing.xs }}>
          <Body tone="muted">{t('council.live.agents')}</Body>
          {shown.map((agent) => (
            <Body key={agent.id} lines={1}>
              {`${memberName(t, agent)} · ${agent.modelName}`}
            </Body>
          ))}
          {working.length > shown.length ? (
            <Body tone="secondary">
              {t('council.live.more', { number: formatNumber(working.length - shown.length) })}
            </Body>
          ) : null}
        </View>
      ) : null}
      <ButtonRow>
        <SmallButton
          title={t('council.live.open')}
          onPress={() => openCouncilReport(conversationId, run.id, 'agents')}
          testID="council-follow-along"
        />
        {canMessageCouncil(run) ? (
          <SmallButton
            title={t('council.actions.message')}
            onPress={() => openCouncilReport(conversationId, run.id, 'agents', true)}
            testID="council-write"
          />
        ) : null}
        <CouncilPauseButton run={run} actions={actions} />
        <CouncilActionButton action="cancel" actions={actions} variant="ghost" />
      </ButtonRow>
    </>
  );
}

function stateText(t: TFunction<'chat'>, run: CouncilRun): string {
  if (run.hold) return t('council.held.title');
  return [askedNote(t, run), t(`council.activity.${run.stage}`)].filter(Boolean).join(' ');
}

/** Says what changed to a screen reader, but not the state the card opens with. */
function useStageAnnouncement(text: string | null): void {
  const said = useRef(text);
  useEffect(() => {
    if (text === null || said.current === text) return;
    if (said.current !== null) AccessibilityInfo.announceForAccessibility(text);
    said.current = text;
  }, [text]);
}

/** The council in the place of its answer while it works or waits for the person. */
export function CouncilWorkingCard({
  reference,
  conversationId,
  earlierAnswer,
}: {
  reference: CouncilMessageReference;
  conversationId: string;
  /** What the council before this one answered, which stays until this one has its own. */
  earlierAnswer: string;
}) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  const run = useCouncilRunStore((state) => state.runs[reference.runId] ?? null);
  const unreachable = useCouncilRunStore((state) => state.unreachable[reference.runId] === true);
  const actions = useCouncilActions(reference.runId);
  useStageAnnouncement(run ? stateText(t, run) : null);

  return (
    <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.lg }}>
      <View
        testID="council-card"
        style={{
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.xl,
          borderCurve: 'continuous',
          backgroundColor: colors.surfaceBase,
          padding: spacing.md,
          gap: spacing.md,
        }}
      >
        {!run ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            {unreachable ? null : <AgiMark size={MARK_SIZE} spinning />}
            <View style={{ flex: 1 }}>
              <Body tone="secondary">
                {unreachable ? t('council.live.unknown') : t('council.live.opening')}
              </Body>
            </View>
          </View>
        ) : run.hold ? (
          <>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Pause size={MARK_SIZE} color={colors.textSecondary} style={{ marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <CouncilHold run={run} actions={actions} />
              </View>
            </View>
            <ButtonRow>
              <SmallButton
                title={t('council.held.open')}
                variant="ghost"
                onPress={() => openCouncilReport(conversationId, run.id, 'agents')}
                testID="council-details"
              />
            </ButtonRow>
          </>
        ) : (
          <Working run={run} conversationId={conversationId} actions={actions} />
        )}
        {actions.failure ? <Body tone="danger">{actions.failure}</Body> : null}
        {run && unreachable ? <Body tone="muted">{t('council.live.reconnecting')}</Body> : null}
      </View>
      {earlierAnswer ? (
        <View testID="council-earlier-answer" style={{ paddingTop: spacing.lg }}>
          {renderMarkdownContent(earlierAnswer, colors)}
        </View>
      ) : null}
    </View>
  );
}
