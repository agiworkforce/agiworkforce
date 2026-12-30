import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  ScrollView,
  Share,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { KeyRound, ShieldCheck, ShieldOff } from 'lucide-react-native';
import { toAsciiDigits } from '@agiworkforce/types';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { SettingsGroup, SettingsInfo, SettingsRow } from '@/src/features/settings/Common';
import {
  isCloudAccountEpochCurrent,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import type { UseStepUp } from '@/src/features/auth/hooks/useStepUp';
import { isStepUpCancelled, StepUpCancelledError } from '@/src/features/auth/services/stepUp';
import { toUserMessage } from '@/services/userMessage';
import {
  regenerateBackupCodes,
  startAuthenticatorSetup,
  turnOffTwoFactor,
  verifyAuthenticatorCode,
  type AccountSecurityStatus,
} from './service';
import { AuthenticatorQrCode } from './AuthenticatorQrCode';
import { codeFontFamily } from '@/src/ui/theme/codeFont';
import { typeScale } from '@/src/ui/theme/tokens';
import { keyboardAvoidingBehavior } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { numberKeyboard } from '@/src/shared/utils/numberKeyboard';

type Stage =
  | { name: 'idle' }
  | { name: 'enrolling'; account: CloudAccountEpoch; secret: string; otpauthUrl: string }
  | { name: 'codes'; account: CloudAccountEpoch; codes: string[] };

function ActionButton({
  label,
  onPress,
  disabled,
  primary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={{
        minHeight: 44,
        borderRadius: 12,
        paddingHorizontal: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? colors.teal : colors.neutralSurface,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text
        style={{
          fontSize: typeScale.subhead,
          fontWeight: '600',
          color: primary ? colors.accentText : colors.textPrimary,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const IDLE_STAGE: Stage = { name: 'idle' };

export function TwoFactorSection({
  status,
  account,
  statusLabel,
  withStepUp,
  onChanged,
}: {
  status: AccountSecurityStatus | null;
  account: CloudAccountEpoch | null;
  statusLabel: string;
  withStepUp: UseStepUp['withStepUp'];
  onChanged: () => void;
}) {
  const colors = useThemeColors();
  const [storedStage, setStage] = useState<Stage>(IDLE_STAGE);
  const stage: Stage =
    storedStage.name === 'idle' || isCloudAccountEpochCurrent(storedStage.account)
      ? storedStage
      : IDLE_STAGE;
  const operation = useRef(0);
  useEffect(
    () => () => {
      operation.current += 1;
    },
    [],
  );
  const stageVersion = operation.current;
  const closeStage = () => {
    if (
      stageVersion !== operation.current ||
      (stage.name !== 'idle' && !isCloudAccountEpochCurrent(stage.account))
    )
      return;
    operation.current += 1;
    setStage({ name: 'idle' });
    setCode('');
    setBusy(false);
  };
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const enabled = status?.twoFactorEnabled === true;
  const available = status?.enrollmentAvailable === true;

  const fail = useCallback((title: string, error: unknown) => {
    if (isStepUpCancelled(error)) return;
    Alert.alert(title, toUserMessage(error, 'Please try again.'));
  }, []);

  const startSetup = useCallback(async () => {
    if (!isCloudAccountEpochCurrent(account)) return;
    const request = ++operation.current;
    const current = () => operation.current === request && isCloudAccountEpochCurrent(account);
    setBusy(true);
    try {
      const setup = await withStepUp('two_factor.enable', null, (headers) => {
        if (!current()) throw new StepUpCancelledError();
        return startAuthenticatorSetup(headers, account);
      });
      if (!current()) return;
      setCode('');
      setStage({ name: 'enrolling', account, ...setup });
    } catch (error) {
      if (current()) fail('Could not start setup', error);
    } finally {
      if (current()) setBusy(false);
    }
  }, [account, fail, withStepUp]);

  const verify = useCallback(async () => {
    if (
      stageVersion !== operation.current ||
      stage.name !== 'enrolling' ||
      !isCloudAccountEpochCurrent(stage.account)
    )
      return;
    const owner = stage.account;
    const request = ++operation.current;
    const current = () => operation.current === request && isCloudAccountEpochCurrent(owner);
    setBusy(true);
    try {
      const codes = await verifyAuthenticatorCode(code.trim(), owner);
      if (!current()) return;
      setCode('');
      setStage({ name: 'codes', account: owner, codes });
      onChanged();
    } catch (error) {
      if (current()) fail('That code did not work', error);
    } finally {
      if (current()) setBusy(false);
    }
  }, [code, fail, onChanged, stage, stageVersion]);

  const regenerate = useCallback(async () => {
    if (!isCloudAccountEpochCurrent(account)) return;
    const request = ++operation.current;
    const current = () => operation.current === request && isCloudAccountEpochCurrent(account);
    setBusy(true);
    try {
      const codes = await withStepUp('two_factor.regenerate_backup_codes', null, (headers) => {
        if (!current()) throw new StepUpCancelledError();
        return regenerateBackupCodes(headers, account);
      });
      if (!current()) return;
      setStage({ name: 'codes', account, codes });
      onChanged();
    } catch (error) {
      if (current()) fail('Could not generate backup codes', error);
    } finally {
      if (current()) setBusy(false);
    }
  }, [account, fail, onChanged, withStepUp]);

  const turnOff = useCallback(() => {
    if (!isCloudAccountEpochCurrent(account)) return;
    const request = ++operation.current;
    const current = () => operation.current === request && isCloudAccountEpochCurrent(account);
    Alert.alert(
      'Turn off two-factor sign-in?',
      `Signing in will need only your password or sign-in method, and your backup codes stop working.${
        available ? '' : " You can't turn it back on until setup is available again."
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Turn off',
          style: 'destructive',
          onPress: () => {
            if (!current()) return;
            void (async () => {
              setBusy(true);
              try {
                await withStepUp('two_factor.disable', null, (headers) => {
                  if (!current()) throw new StepUpCancelledError();
                  return turnOffTwoFactor(headers, account);
                });
                if (current()) onChanged();
              } catch (error) {
                if (current()) fail('Could not turn off two-factor sign-in', error);
              } finally {
                if (current()) setBusy(false);
              }
            })();
          },
        },
      ],
    );
  }, [account, available, fail, onChanged, withStepUp]);

  const codesText = stage.name === 'codes' ? stage.codes.join('\n') : '';

  const showSection = status !== null && (available || enabled);

  return (
    <>
      {showSection ? (
        <>
          <SettingsInfo
            title="Two-factor sign-in"
            body="Require a code from an authenticator app each time you sign in."
            icon={ShieldCheck}
          />
          <SettingsGroup>
            <SettingsRow label="Authenticator app" icon={KeyRound} value={statusLabel} />
            {!enabled ? (
              <SettingsRow
                label="Set up authenticator app"
                icon={ShieldCheck}
                {...(busy ? {} : { onPress: () => void startSetup() })}
              />
            ) : null}
            {enabled ? (
              <SettingsRow
                label="Backup codes"
                icon={KeyRound}
                value={status?.backupCodesReady ? 'Ready' : 'Not set'}
              />
            ) : null}
            {enabled && available ? (
              <SettingsRow
                label="Generate new backup codes"
                icon={KeyRound}
                {...(busy ? {} : { onPress: () => void regenerate() })}
              />
            ) : null}
            {enabled ? (
              <SettingsRow
                label="Turn off two-factor"
                icon={ShieldOff}
                destructive
                isLast
                {...(busy ? {} : { onPress: turnOff })}
              />
            ) : null}
          </SettingsGroup>
        </>
      ) : null}

      <Modal
        visible={stage.name !== 'idle'}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => {
          if (stage.name === 'enrolling') closeStage();
        }}
      >
        <KeyboardAvoidingView
          accessibilityViewIsModal
          behavior={keyboardAvoidingBehavior('modal')}
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}
        >
          <ScrollView
            style={{
              ...contentColumn('reading'),
              flexGrow: 0,
              backgroundColor: colors.surfaceElevated,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
            }}
            contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}
            keyboardShouldPersistTaps="handled"
          >
            {stage.name === 'enrolling' ? (
              <>
                <Text
                  style={{
                    fontSize: typeScale.callout,
                    fontWeight: '600',
                    color: colors.textPrimary,
                  }}
                >
                  Set up authenticator app
                </Text>
                <Text
                  style={{
                    fontSize: typeScale.footnote,
                    lineHeight: 19,
                    color: colors.textSecondary,
                  }}
                >
                  Add AGI to your authenticator app, then enter the 6-digit code.
                </Text>
                <AuthenticatorQrCode value={stage.otpauthUrl} />
                <Text
                  selectable
                  accessibilityLabel="Setup key"
                  style={{
                    fontSize: typeScale.body,
                    letterSpacing: 1,
                    color: colors.textPrimary,
                    fontFamily: codeFontFamily,
                  }}
                >
                  {stage.secret}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <ActionButton
                    label="Open authenticator app"
                    onPress={() => {
                      if (
                        stageVersion !== operation.current ||
                        !isCloudAccountEpochCurrent(stage.account)
                      )
                        return;
                      Linking.openURL(stage.otpauthUrl).catch(() => {
                        if (
                          stageVersion !== operation.current ||
                          !isCloudAccountEpochCurrent(stage.account)
                        )
                          return;
                        Alert.alert(
                          'No authenticator app found',
                          'Copy the setup key and add it to your authenticator app by hand.',
                        );
                      });
                    }}
                  />
                  <ActionButton
                    label="Copy setup key"
                    onPress={() => {
                      if (
                        stageVersion === operation.current &&
                        isCloudAccountEpochCurrent(stage.account)
                      )
                        void Clipboard.setStringAsync(stage.secret);
                    }}
                  />
                </View>
                <TextInput
                  value={code}
                  onChangeText={(next) => {
                    if (
                      stageVersion !== operation.current ||
                      !isCloudAccountEpochCurrent(stage.account)
                    )
                      return;
                    setCode(toAsciiDigits(next).replace(/\D/g, '').slice(0, 6));
                  }}
                  placeholder="6-digit code"
                  placeholderTextColor={colors.textMuted}
                  keyboardType={numberKeyboard('number-pad')}
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  accessibilityLabel="Authenticator code"
                  style={{
                    minHeight: 48,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 10,
                    paddingHorizontal: 12,
                    fontSize: typeScale.headline,
                    color: colors.textPrimary,
                  }}
                />
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                  <ActionButton label="Cancel" onPress={closeStage} />
                  <ActionButton
                    label="Turn on"
                    primary
                    disabled={busy || code.length !== 6}
                    onPress={() => void verify()}
                  />
                </View>
                {busy ? <LoadingIndicator /> : null}
              </>
            ) : stage.name === 'codes' ? (
              <>
                <Text
                  style={{
                    fontSize: typeScale.callout,
                    fontWeight: '600',
                    color: colors.textPrimary,
                  }}
                >
                  Save your backup codes
                </Text>
                <Text
                  style={{
                    fontSize: typeScale.footnote,
                    lineHeight: 19,
                    color: colors.textSecondary,
                  }}
                >
                  Save these now; each works once and they won’t be shown again.
                </Text>
                <Text
                  selectable
                  style={{
                    fontSize: typeScale.body,
                    lineHeight: 24,
                    color: colors.textPrimary,
                    fontFamily: codeFontFamily,
                  }}
                >
                  {codesText}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <ActionButton
                    label="Copy codes"
                    onPress={() => {
                      if (
                        stageVersion === operation.current &&
                        isCloudAccountEpochCurrent(stage.account)
                      )
                        void Clipboard.setStringAsync(codesText);
                    }}
                  />
                  <ActionButton
                    label="Save or share"
                    onPress={() => {
                      if (
                        stageVersion !== operation.current ||
                        !isCloudAccountEpochCurrent(stage.account)
                      )
                        return;
                      Share.share({
                        title: 'AGI backup codes',
                        message: codesText,
                      }).catch(() => undefined);
                    }}
                  />
                </View>
                <ActionButton label="I saved these codes" primary onPress={closeStage} />
              </>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
