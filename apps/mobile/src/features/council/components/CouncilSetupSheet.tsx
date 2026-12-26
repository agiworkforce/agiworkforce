import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type {
  CouncilEstimate,
  CouncilEstimateReply,
  CouncilOverviewReply,
  CouncilResolvedSeat,
} from '@agiworkforce/cloud-contracts';
import { denseScriptCharacters, interactionMode } from '@agiworkforce/types';
import { Button } from '@/components/ui/Button';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { purchaseNeutralRemainder } from '@/services/failureCopy';
import { exitMediaMode } from '@/src/features/chat/actions/mediaMode';
import { useOutputFormatStore } from '@/src/features/chat/store/outputFormatStore';
import { useMobileSkillSelectionStore } from '@/src/features/skills/selectionStore';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { resolveCloudProjectId } from '@/stores/chat/chatMessageStore';
import { useChatViewStore } from '@/stores/chat/chatViewStore';
import { radii, useThemeColors } from '@/src/ui/theme';
import { spacing, typeScale } from '@/src/ui/theme/tokens';
import {
  councilDraft,
  DEFAULT_COUNCIL_CHOICE,
  useCouncilComposerStore,
  type CouncilChoice,
} from '../composerStore';
import { formatAmount, memberName, starterName } from '../presentation';
import { councilApi, councilFailureMessage } from '../service';
import { Body, CouncilSheet, Fact, Heading, SmallButton } from './CouncilParts';

interface Loaded<T> {
  value: T | null;
  failure: string | null;
  retry: () => void;
}

/** One read for the sheet, asked for again when what it depends on changes or on retry. */
function useCouncilRead<T>(
  read: ((signal: AbortSignal) => Promise<T>) | null,
  failed: string,
): Loaded<T> {
  const [state, setState] = useState<{ value: T | null; failure: string | null }>({
    value: null,
    failure: null,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!read) return undefined;
    const controller = new AbortController();
    setState({ value: null, failure: null });
    read(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setState({ value, failure: null });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ value: null, failure: councilFailureMessage(error, failed) });
      },
    );
    return () => controller.abort();
  }, [attempt, failed, read]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { ...state, retry };
}

/** A council answers with its own team, so a choice made for one model's turn makes way for it. */
function clearSingleModelChoices(): void {
  exitMediaMode();
  useChatViewStore.getState().setFeature('research', false);
  useOutputFormatStore.getState().setFormat(null);
  useMobileSkillSelectionStore.getState().clearSkill();
}

function councilsOf(overview: CouncilOverviewReply, t: Parameters<typeof starterName>[0]) {
  const starters: CouncilChoice[] = overview.starters.map((starter) => ({
    choice: `starter:${starter.id}`,
    name: starterName(t, starter.id, starter.name),
    config: starter.config,
  }));
  const saved: CouncilChoice[] = overview.presets.map((preset) => ({
    choice: `saved:${preset.id}`,
    name: preset.name,
    config: preset.config,
  }));
  return { starters, saved };
}

const DEFAULT_COUNCIL: CouncilChoice = {
  choice: DEFAULT_COUNCIL_CHOICE,
  name: null,
  config: null,
};

function Choice({
  label,
  checked,
  onPress,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <PressableBox
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      style={{
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        borderRadius: radii.lg,
        backgroundColor: checked ? colors.accentSurface : colors.transparent,
      }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 2,
          borderColor: checked ? colors.teal : colors.textMuted,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? (
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.teal }} />
        ) : null}
      </View>
      <Text style={{ flex: 1, fontSize: typeScale.body, color: colors.textPrimary }}>{label}</Text>
    </PressableBox>
  );
}

function Seat({ seat }: { seat: CouncilResolvedSeat }) {
  const { t } = useTranslation('chat');
  const model = seat.modelName
    ? [seat.modelName, seat.makerName].filter(Boolean).join(', ')
    : t('council.model.none');
  return (
    <View accessible style={{ gap: 2 }}>
      <Body strong>{memberName(t, seat)}</Body>
      <Body tone="secondary">{model}</Body>
      {seat.issue ? (
        <Body tone="warning">{purchaseNeutralRemainder(seat.issue.message)}</Body>
      ) : null}
    </View>
  );
}

function Estimate({ estimate }: { estimate: CouncilEstimate }) {
  const { t } = useTranslation('chat');
  const typical = estimate.priced ? formatAmount(t, estimate.typical) : null;
  const ceiling = estimate.priced ? formatAmount(t, estimate.ceiling) : null;
  const shortfall = estimate.shortfall ? purchaseNeutralRemainder(estimate.shortfall) : null;
  return (
    <View testID="council-estimate" style={{ gap: spacing.xs }}>
      {typical && ceiling ? (
        <>
          <Fact label={t('council.estimate.typical')} value={typical} />
          <Fact label={t('council.estimate.most')} value={ceiling} />
        </>
      ) : (
        <Body>{t('council.estimate.unpriced')}</Body>
      )}
      {shortfall ? <Body tone="warning">{shortfall}</Body> : null}
    </View>
  );
}

function Setup({ draftKey }: { draftKey: string }) {
  const { t } = useTranslation('chat');
  const armed = useCouncilComposerStore((state) => state.armed[draftKey]);
  const { arm, disarm, closeSetup } = useCouncilComposerStore.getState();
  const savedChat = useChatCloudMessageStore((state) =>
    state.conversations.some((chat) => chat.id === draftKey),
  );
  const [picked, setPicked] = useState<CouncilChoice>(armed ?? DEFAULT_COUNCIL);

  const overview = useCouncilRead(councilApi.overview, t('council.setup.failed'));
  const available = overview.value?.available === true;
  const readEstimate = useMemo(() => {
    if (!available) return null;
    const draft = councilDraft(draftKey).trim();
    const projectId = savedChat ? undefined : resolveCloudProjectId();
    return (signal: AbortSignal): Promise<CouncilEstimateReply> =>
      councilApi.estimate(
        {
          ...(picked.config ? { config: picked.config } : {}),
          objectiveChars: draft.length,
          denseChars: denseScriptCharacters(draft),
          ...(savedChat ? { conversationId: draftKey } : {}),
          ...(projectId ? { projectId } : {}),
        },
        signal,
      );
  }, [available, draftKey, picked, savedChat]);
  const estimate = useCouncilRead(readEstimate, t('council.estimate.failed'));
  const councils = useMemo(
    () => (overview.value ? councilsOf(overview.value, t) : null),
    [overview.value, t],
  );
  const seats =
    estimate.value?.seats ??
    (picked.config === null ? overview.value?.defaultCouncil.seats : undefined);

  const choices = (list: readonly CouncilChoice[]) =>
    list.map((council) => (
      <Choice
        key={council.choice}
        label={council.name ?? t('council.setup.default')}
        checked={council.choice === picked.choice}
        onPress={() => setPicked(council)}
      />
    ));

  return (
    <CouncilSheet
      title={interactionMode('council').label}
      testID="council-setup"
      onClose={closeSetup}
      footer={
        available || armed ? (
          <>
            {available ? (
              <Button
                title={t('council.setup.done')}
                disabled={estimate.value?.ready !== true}
                onPress={() => {
                  if (!estimate.value) return;
                  const { config, estimate: shown } = estimate.value;
                  clearSingleModelChoices();
                  arm(draftKey, {
                    ...picked,
                    limit: config.limits.spend === null ? shown.suggestedLimit : null,
                  });
                }}
                testID="council-setup-use"
              />
            ) : null}
            {armed ? (
              <Button
                title={t('council.setup.turnOff')}
                variant="ghost"
                onPress={() => {
                  disarm(draftKey);
                  closeSetup();
                }}
              />
            ) : null}
          </>
        ) : undefined
      }
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: spacing['2xl'],
          gap: spacing.xl,
        }}
      >
        {overview.failure ? (
          <View style={{ gap: spacing.md, alignItems: 'flex-start' }}>
            <Body tone="danger">{overview.failure}</Body>
            <SmallButton title={t('council.retry')} onPress={overview.retry} />
          </View>
        ) : !overview.value || !councils ? (
          <LoadingIndicator testID="council-setup-loading" />
        ) : !available ? (
          <Body>
            {overview.value.unavailable && overview.value.unavailable.reason !== 'plan'
              ? overview.value.unavailable.message
              : t('council.setup.unavailable')}
          </Body>
        ) : (
          <>
            <Body tone="secondary">{t('council.setup.description')}</Body>
            <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
              {choices([DEFAULT_COUNCIL])}
              {councils.saved.length > 0 ? <Heading>{t('council.preset.saved')}</Heading> : null}
              {choices(councils.saved)}
              {councils.starters.length > 0 ? (
                <Heading>{t('council.preset.starters')}</Heading>
              ) : null}
              {choices(councils.starters)}
            </View>
            <View style={{ gap: spacing.sm }}>
              {estimate.failure ? (
                <View style={{ gap: spacing.sm, alignItems: 'flex-start' }}>
                  <Body tone="danger">{estimate.failure}</Body>
                  <SmallButton title={t('council.retry')} onPress={estimate.retry} />
                </View>
              ) : estimate.value ? (
                <Estimate estimate={estimate.value.estimate} />
              ) : (
                <LoadingIndicator testID="council-estimate-loading" />
              )}
            </View>
            {seats ? (
              <View testID="council-seats" style={{ gap: spacing.md }}>
                <Heading>{t('council.setup.members')}</Heading>
                {seats.map((seat) => (
                  <Seat key={seat.seatId} seat={seat} />
                ))}
              </View>
            ) : null}
            <Body tone="muted">
              {t('council.setup.editOnWeb', {
                defaultValue: 'Change roles, models and limits on the web.',
              })}
            </Body>
          </>
        )}
      </ScrollView>
    </CouncilSheet>
  );
}

/** The council for the next message: which one, who sits in it and what it may use. */
export function CouncilSetupSheet({ draftKey }: { draftKey: string }) {
  const open = useCouncilComposerStore((state) => state.settingUp === draftKey);
  return open ? <Setup draftKey={draftKey} /> : null;
}
