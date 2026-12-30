import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  COUNCIL_LIMITS,
  type CouncilAction,
  type CouncilPlan,
  type CouncilRun,
  type CouncilSpendLimit,
} from '@agiworkforce/cloud-contracts';
import { Text } from '@/components/ui/Text';
import { radii, useThemeColors } from '@/src/ui/theme';
import { spacing, typeScale } from '@/src/ui/theme/tokens';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { numberKeyboard } from '@/src/shared/utils/numberKeyboard';
import { typedNumber } from '@/src/shared/utils/typedNumber';
import { holdSentence } from '../presentation';
import { councilHasAnswer } from '../runStore';
import { useCouncilConfirm, type CouncilActions } from '../useCouncilActions';
import { Body, ButtonRow, Heading, SmallButton } from './CouncilParts';

const RAISE_FACTOR = 1.5;
const MOST_PLAN_PERCENT = 100;

function useFieldStyle() {
  const colors = useThemeColors();
  return {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderCurve: 'continuous' as const,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.textPrimary,
    fontSize: typeScale.body,
  };
}

/** The plan a waiting council asks about, as the person has to judge it. */
export function CouncilPlanOutline({ plan }: { plan: CouncilPlan }) {
  const { t } = useTranslation('chat');
  return (
    <View testID="council-plan" style={{ gap: spacing.sm }}>
      {plan.approach ? <Body>{plan.approach}</Body> : null}
      {plan.workstreams.map((stream, index) => (
        <View key={index}>
          <Body strong>{stream.title}</Body>
          <Body tone="secondary">{[stream.role, stream.team].filter(Boolean).join(', ')}</Body>
        </View>
      ))}
      {plan.completionCriteria.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          <Heading>{t('council.plan.criteria')}</Heading>
          {plan.completionCriteria.map((criterion, index) => (
            <Body key={index} tone="secondary">
              {criterion}
            </Body>
          ))}
        </View>
      ) : null}
      {plan.standard ? <Body tone="muted">{t('council.plan.standard')}</Body> : null}
    </View>
  );
}

function limitOf(run: CouncilRun): CouncilSpendLimit | null {
  if (run.limit.credits !== null) return { unit: 'credits', value: run.limit.credits };
  if (run.limit.planPercent !== null) return { unit: 'plan_percent', value: run.limit.planPercent };
  return null;
}

/** Lets a council use more than it was given, in the unit its limit is stated in. */
export function CouncilRaiseLimit({ run, actions }: { run: CouncilRun; actions: CouncilActions }) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  const fieldStyle = useFieldStyle();
  const limit = limitOf(run);
  const most = limit?.unit === 'plan_percent' ? MOST_PLAN_PERCENT : Number.MAX_SAFE_INTEGER;
  const [text, setText] = useState(() =>
    limit ? String(Math.min(most, Math.ceil(limit.value * RAISE_FACTOR) || 1)) : '',
  );
  if (!limit || limit.value >= most) return null;
  const value = Number(text);
  const valid =
    text.trim() !== '' && Number.isFinite(value) && value > limit.value && value <= most;
  const label =
    limit.unit === 'credits' ? t('council.limit.newCredits') : t('council.limit.newPlan');
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ fontSize: typeScale.footnote, color: colors.textSecondary }}>{label}</Text>
      <ButtonRow>
        <TextInput
          value={text}
          onChangeText={(next) => setText(typedNumber(next))}
          keyboardType={numberKeyboard('decimal-pad')}
          accessibilityLabel={label}
          testID="council-limit-field"
          style={{ ...fieldStyle, minWidth: 88, minHeight: 44, textAlign: 'center' }}
        />
        <SmallButton
          title={
            actions.busy === 'set_limit' ? t('council.limit.raising') : t('council.limit.raise')
          }
          variant={run.hold?.reason === 'spend_limit' ? 'primary' : 'outline'}
          disabled={!valid || actions.busy !== null}
          onPress={() =>
            void actions.act({ action: 'set_limit', spend: { unit: limit.unit, value } })
          }
          testID="council-raise-limit"
        />
      </ButtonRow>
    </View>
  );
}

/** Says something to the council while it runs. Everyone reads it word for word in their next turn. */
export function CouncilMessageField({
  actions,
  focused,
}: {
  actions: CouncilActions;
  focused: boolean;
}) {
  const { t } = useTranslation('chat');
  const colors = useThemeColors();
  const fieldStyle = useFieldStyle();
  const [body, setBody] = useState('');
  const sending = actions.busy === 'message';
  const send = async () => {
    const refused = await actions.act({ action: 'message', agentId: null, body: body.trim() });
    if (refused === null) setBody('');
  };
  return (
    <View style={{ gap: spacing.sm }}>
      <TextInput
        value={body}
        onChangeText={setBody}
        multiline
        autoFocus={focused}
        editable={!sending}
        maxLength={COUNCIL_LIMITS.maxMessageChars}
        placeholder={t('council.message.placeholder')}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={t('council.message.label')}
        testID="council-message-field"
        style={{ ...fieldStyle, minHeight: 64, maxHeight: 160, textAlignVertical: 'top' }}
      />
      <ButtonRow>
        <SmallButton
          title={sending ? t('council.message.sending') : t('council.message.send')}
          disabled={body.trim() === '' || actions.busy !== null}
          onPress={() => void send()}
          testID="council-message-send"
        />
      </ButtonRow>
    </View>
  );
}

type Labels = readonly [idle: string, busy: string];

const ACTION_LABELS = {
  pause: ['council.actions.pause', 'council.actions.pausing'],
  resume: ['council.actions.resume', 'council.actions.resuming'],
  cancel: ['council.actions.stop', 'council.actions.stopping'],
  finish: ['council.actions.finish', 'council.actions.finishing'],
  approve_plan: ['council.actions.approve', 'council.actions.starting'],
  continue: ['council.actions.continue', 'council.actions.continuing'],
} as const satisfies Partial<Record<CouncilAction['action'], Labels>>;

/** One action of a council, which shows itself while it is on its way. */
export function CouncilActionButton({
  action,
  actions,
  title,
  variant = 'outline',
  asksFirst = action === 'cancel' || action === 'finish',
}: {
  action: keyof typeof ACTION_LABELS;
  actions: CouncilActions;
  /** What the action is called where its own name would not say what it does here. */
  title?: string;
  variant?: 'primary' | 'outline' | 'ghost' | 'destructive';
  asksFirst?: boolean;
}) {
  const { t } = useTranslation('chat');
  const confirm = useCouncilConfirm();
  const [idle, busy] = ACTION_LABELS[action];
  const act = () => void actions.act({ action });
  const ask = () => {
    if (action === 'cancel' || action === 'finish' || action === 'continue') confirm(action, act);
  };
  return (
    <SmallButton
      title={actions.busy === action ? t(busy) : (title ?? t(idle))}
      variant={variant}
      disabled={actions.busy !== null}
      onPress={asksFirst ? ask : act}
      testID={`council-action-${action}`}
    />
  );
}

/** Goes on from a council that ended early, and asks first where an answer would be replaced. */
export function CouncilContinueButton({
  run,
  actions,
}: {
  run: CouncilRun;
  actions: CouncilActions;
}) {
  const replaces = useChatCloudMessageStore(() => councilHasAnswer(run));
  return <CouncilActionButton action="continue" actions={actions} asksFirst={replaces} />;
}

/** Pauses a working council, or takes that back while the running work is still being done. */
export function CouncilPauseButton({ run, actions }: { run: CouncilRun; actions: CouncilActions }) {
  const { t } = useTranslation('chat');
  return run.asked === 'pause' ? (
    <CouncilActionButton
      action="resume"
      actions={actions}
      title={t('council.actions.keepWorking')}
    />
  ) : (
    <CouncilActionButton action="pause" actions={actions} />
  );
}

/** What a held council waits for, and every step that lets it go on or ends it. */
export function CouncilHold({ run, actions }: { run: CouncilRun; actions: CouncilActions }) {
  const { t } = useTranslation('chat');
  if (!run.hold) return null;
  const { reason } = run.hold;
  const message = holdSentence(t, run.hold);
  const plan = reason === 'plan_approval' ? run.plan : null;
  return (
    <View testID="council-hold" style={{ gap: spacing.md }}>
      <View style={{ gap: 2 }}>
        <Body strong>{plan ? t('council.held.plan') : t('council.held.title')}</Body>
        {message ? <Body tone="secondary">{message}</Body> : null}
      </View>
      {plan ? <CouncilPlanOutline plan={plan} /> : null}
      {reason === 'spend_limit' ? <CouncilRaiseLimit run={run} actions={actions} /> : null}
      <ButtonRow>
        {reason === 'plan_approval' ? (
          <CouncilActionButton action="approve_plan" actions={actions} variant="primary" />
        ) : reason === 'spend_limit' ? (
          <CouncilActionButton action="finish" actions={actions} />
        ) : (
          <CouncilActionButton action="resume" actions={actions} variant="primary" />
        )}
        <CouncilActionButton action="cancel" actions={actions} variant="ghost" />
      </ButtonRow>
    </View>
  );
}
