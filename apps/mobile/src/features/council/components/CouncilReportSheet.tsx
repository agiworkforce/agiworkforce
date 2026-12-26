import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  canMessageCouncil,
  type CouncilAgent,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import { interactionMode } from '@agiworkforce/types';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { purchaseNeutralRemainder } from '@/services/failureCopy';
import { WebSearchResultCard } from '@/src/features/chat/components/WebSearchResultCard';
import { translatePlural } from '@/src/i18n/plural';
import { radii, useThemeColors } from '@/src/ui/theme';
import { spacing, typeScale } from '@/src/ui/theme/tokens';
import {
  askedNote,
  checkSummary,
  formatAmount,
  formatNumber,
  formatPercent,
  formatShare,
  memberName,
} from '../presentation';
import {
  closeCouncilReport,
  readCouncil,
  useCouncilRunStore,
  type CouncilReportView,
} from '../runStore';
import { useCouncilActions } from '../useCouncilActions';
import { Body, ButtonRow, CouncilSheet, Fact, Heading, Meter, SmallButton } from './CouncilParts';
import {
  CouncilActionButton,
  CouncilContinueButton,
  CouncilHold,
  CouncilMessageField,
  CouncilPauseButton,
  CouncilPlanOutline,
  CouncilRaiseLimit,
} from './CouncilRunParts';

const VIEWS: readonly CouncilReportView[] = ['findings', 'agents', 'usage'];
const FINISHING_STAGES: ReadonlySet<CouncilRun['stage']> = new Set(['decide', 'verify', 'done']);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.md }}>
      <Heading>{title}</Heading>
      {children}
    </View>
  );
}

/** Answers are known by their letter; the model behind one is named beside it. */
function answerName(run: CouncilRun, label: string): string {
  const author = run.agents.find((agent) => agent.answerLabel === label);
  return author ? `${label} · ${author.modelName}` : label;
}

function Findings({ run }: { run: CouncilRun }) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  const { plan, disagreements, checks, limitations, sources } = run;
  const found =
    plan || disagreements.length || checks.length || limitations.length || sources.length;
  if (!found) {
    return (
      <Body tone="secondary">
        {run.outcome === null ? t('council.findings.waiting') : t('council.findings.none')}
      </Body>
    );
  }
  return (
    <>
      {limitations.length > 0 ? (
        <Section title={t('council.findings.limitations')}>
          {limitations.map((limitation, index) => (
            <Body key={index}>{purchaseNeutralRemainder(limitation)}</Body>
          ))}
        </Section>
      ) : null}
      {disagreements.length > 0 ? (
        <Section title={t('council.findings.disagreements')}>
          {disagreements.map((item, index) => {
            const settled = [
              item.basis ? t(`council.disagreement.${item.basis}`) : null,
              item.minority ? t('council.disagreement.minority') : null,
            ].filter(Boolean);
            return (
              <View key={index} style={{ gap: spacing.xs }}>
                <Body strong>{item.topic}</Body>
                {item.positions.map((position, place) => (
                  <Body key={place} tone="secondary">
                    {`${answerName(run, position.label)}: ${position.position}`}
                  </Body>
                ))}
                {item.resolution ? (
                  <View
                    style={{
                      borderStartWidth: 2,
                      borderStartColor: colors.border,
                      paddingStart: spacing.md,
                    }}
                  >
                    <Body>{item.resolution}</Body>
                  </View>
                ) : null}
                {settled.length > 0 ? <Body tone="muted">{settled.join(' · ')}</Body> : null}
              </View>
            );
          })}
        </Section>
      ) : null}
      {checks.length > 0 ? (
        <Section title={t('council.findings.checks')}>
          {checks.map((check, index) => (
            <View key={index} style={{ gap: 2 }}>
              <Body>{check.claim}</Body>
              <Body tone={check.result === 'failed' ? 'warning' : 'secondary'}>
                {checkSummary(t, check)}
              </Body>
              {check.detail ? <Body tone="secondary">{check.detail}</Body> : null}
            </View>
          ))}
        </Section>
      ) : null}
      {sources.length > 0 ? (
        <Section title={t('council.findings.sources')}>
          <View>
            {sources.map((source) => (
              <WebSearchResultCard
                key={source.url}
                result={{ title: source.title || source.url, url: source.url }}
              />
            ))}
          </View>
        </Section>
      ) : null}
      {plan ? (
        <Section title={t('council.findings.plan')}>
          <CouncilPlanOutline plan={plan} />
        </Section>
      ) : null}
    </>
  );
}

function Agent({ agent }: { agent: CouncilAgent }) {
  const { t } = useTranslation('chat');
  const model = [agent.modelName, agent.makerName].filter(Boolean).join(', ');
  return (
    <View accessible style={{ gap: 2 }}>
      <Body strong>
        {agent.isLead
          ? `${memberName(t, agent)}, ${t('council.agent.lead')}`
          : memberName(t, agent)}
      </Body>
      <Body tone="secondary">{`${model} · ${t(`council.agentStatus.${agent.status}`)}`}</Body>
      {agent.replacedModelName ? (
        <Body tone="muted">{t('council.agent.replaced', { model: agent.replacedModelName })}</Body>
      ) : null}
      {agent.responsibility ? <Body tone="secondary">{agent.responsibility}</Body> : null}
    </View>
  );
}

function Usage({
  run,
  actions,
}: {
  run: CouncilRun;
  actions: ReturnType<typeof useCouncilActions>;
}) {
  const { t } = useTranslation('chat');
  const used = formatAmount(t, run.spent);
  const limit = formatAmount(t, run.limit);
  const usedOfLimit = t('council.usage.ofLimit', {
    percent: formatPercent(Math.round(run.limitUsedPercent)),
  });
  const agents = run.agents
    .filter((agent) => agent.sharePercent > 0)
    .sort((left, right) => right.sharePercent - left.sharePercent);
  const models = [...run.models].sort((left, right) => right.sharePercent - left.sharePercent);
  return (
    <>
      <View style={{ gap: spacing.sm }}>
        {used ? <Fact label={t('council.usage.used')} value={used} /> : null}
        {limit ? <Fact label={t('council.usage.limit')} value={limit} /> : null}
        <Meter percent={run.limitUsedPercent} label={usedOfLimit} />
        <Body tone="secondary">{usedOfLimit}</Body>
        {run.outcome === null && run.hold?.reason !== 'spend_limit' ? (
          <CouncilRaiseLimit run={run} actions={actions} />
        ) : null}
      </View>
      <Section title={t('council.usage.tokens')}>
        <View style={{ gap: spacing.xs }}>
          <Fact label={t('council.usage.input')} value={formatNumber(run.tokens.input)} />
          <Fact label={t('council.usage.cached')} value={formatNumber(run.tokens.cachedInput)} />
          <Fact label={t('council.usage.output')} value={formatNumber(run.tokens.output)} />
        </View>
      </Section>
      {agents.length > 0 ? (
        <Section title={t('council.usage.byAgent')}>
          {agents.map((agent) => (
            <Fact
              key={agent.id}
              label={`${memberName(t, agent)}, ${agent.modelName}`}
              value={formatShare(t, agent.sharePercent)}
            />
          ))}
        </Section>
      ) : null}
      {models.length > 0 ? (
        <Section title={t('council.usage.byModel')}>
          {models.map((entry) => (
            <Fact
              key={entry.model}
              label={`${entry.modelName}, ${translatePlural(
                'chat',
                'council.usage.calls',
                entry.calls,
                { one: '{{count}} call', other: '{{count}} calls' },
              )}`}
              value={formatShare(t, entry.sharePercent)}
            />
          ))}
        </Section>
      ) : null}
    </>
  );
}

function Tabs({
  view,
  onChange,
}: {
  view: CouncilReportView;
  onChange: (view: CouncilReportView) => void;
}) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        marginHorizontal: spacing.xl,
        marginBottom: spacing.md,
        padding: 3,
        borderRadius: radii.xl,
        backgroundColor: colors.neutralSurface,
      }}
    >
      {VIEWS.map((candidate) => {
        const selected = candidate === view;
        return (
          <PressableBox
            key={candidate}
            onPress={() => onChange(candidate)}
            accessibilityRole="tab"
            accessibilityLabel={t(`council.panel.${candidate}`)}
            accessibilityState={{ selected }}
            style={{
              flex: 1,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: spacing.xs,
              borderRadius: radii.lg,
              backgroundColor: selected ? colors.surfaceElevated : colors.transparent,
            }}
          >
            <Text
              style={{
                fontSize: typeScale.footnote,
                fontWeight: '600',
                textAlign: 'center',
                color: selected ? colors.textPrimary : colors.textSecondary,
              }}
            >
              {t(`council.panel.${candidate}`)}
            </Text>
          </PressableBox>
        );
      })}
    </View>
  );
}

function Report({
  runId,
  view: openedOn,
  writing: openedToWrite,
}: {
  runId: string;
  view: CouncilReportView;
  writing: boolean;
}) {
  const { t } = useTranslation('chat');
  const run = useCouncilRunStore((state) => state.runs[runId] ?? null);
  const unreachable = useCouncilRunStore((state) => state.unreachable[runId] === true);
  const actions = useCouncilActions(runId);
  const [view, setView] = useState(openedOn);
  const [writing, setWriting] = useState(openedToWrite);
  const [attempt, setAttempt] = useState(0);
  const known = run !== null;

  useEffect(() => {
    if (known) return undefined;
    const controller = new AbortController();
    void readCouncil(runId, controller.signal);
    return () => controller.abort();
  }, [attempt, known, runId]);

  const live = run !== null && run.outcome === null;
  const asked = live ? askedNote(t, run) : null;
  const reachable = live && canMessageCouncil(run);
  const finishable =
    live &&
    run.asked !== 'finish' &&
    run.hold?.reason !== 'spend_limit' &&
    !FINISHING_STAGES.has(run.stage);
  const offersNothing = run?.hold && !finishable && !reachable && !actions.failure;
  const footer =
    run && (live ? !offersNothing : run.canContinue) ? (
      <>
        {asked ? <Body tone="secondary">{asked}</Body> : null}
        {reachable && writing ? <CouncilMessageField actions={actions} focused /> : null}
        {actions.failure ? <Body tone="danger">{actions.failure}</Body> : null}
        <ButtonRow>
          {live ? (
            <>
              {run.hold ? null : <CouncilPauseButton run={run} actions={actions} />}
              {finishable ? <CouncilActionButton action="finish" actions={actions} /> : null}
              {reachable && !writing ? (
                <SmallButton
                  title={t('council.actions.message')}
                  onPress={() => setWriting(true)}
                  testID="council-report-write"
                />
              ) : null}
              {run.hold ? null : (
                <CouncilActionButton action="cancel" actions={actions} variant="ghost" />
              )}
            </>
          ) : (
            <CouncilContinueButton run={run} actions={actions} />
          )}
        </ButtonRow>
      </>
    ) : undefined;

  return (
    <CouncilSheet
      title={interactionMode('council').label}
      testID="council-report"
      onClose={closeCouncilReport}
      footer={footer}
    >
      <Tabs view={view} onChange={setView} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: spacing['2xl'],
          gap: spacing.xl,
        }}
      >
        {!run ? (
          unreachable ? (
            <View style={{ gap: spacing.md, alignItems: 'flex-start' }}>
              <Body>{t('council.live.unknown')}</Body>
              <SmallButton
                title={t('council.retry')}
                onPress={() => setAttempt((value) => value + 1)}
              />
            </View>
          ) : (
            <LoadingIndicator testID="council-report-loading" />
          )
        ) : (
          <>
            {run.hold ? <CouncilHold run={run} actions={actions} /> : null}
            {view === 'findings' ? (
              <Findings run={run} />
            ) : view === 'agents' ? (
              run.agents.map((agent) => <Agent key={agent.id} agent={agent} />)
            ) : (
              <Usage run={run} actions={actions} />
            )}
          </>
        )}
      </ScrollView>
    </CouncilSheet>
  );
}

/** The council behind an answer of this chat: who took part, what it found and what it used. */
export function CouncilReportSheet({ conversationId }: { conversationId: string }) {
  const report = useCouncilRunStore((state) =>
    state.report?.conversationId === conversationId ? state.report : null,
  );
  if (!report) return null;
  return <Report runId={report.runId} view={report.view} writing={report.writing} />;
}
