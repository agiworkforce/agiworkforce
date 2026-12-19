import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/src/ui/theme';
import { radii, typeScale } from '@/src/ui/theme/tokens';
import {
  MINIMUM_PASSWORD_LENGTH,
  isLongEnoughPassword,
} from '@/src/features/auth/services/passwordRules';

export function SignUpPasswordStep({
  email,
  busy,
  onSubmit,
  onUseDifferentEmail,
}: {
  email: string;
  busy: boolean;
  onSubmit: (password: string) => void;
  onUseDifferentEmail: () => void;
}) {
  const { colors } = useTheme();
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const ready = isLongEnoughPassword(password) && !busy;
  const submit = () => {
    if (ready) onSubmit(password);
  };

  return (
    <>
      <Text
        style={{
          color: colors.textSecondary,
          fontSize: typeScale.body,
          textAlign: 'left',
          marginBottom: 24,
        }}
      >
        {`You will use it with ${email} to log in.`}
      </Text>
      <Text
        style={{
          color: colors.textPrimary,
          fontSize: typeScale.subhead,
          fontWeight: '600',
          textAlign: 'left',
          marginBottom: 8,
        }}
      >
        Password
      </Text>
      <View
        style={{
          minHeight: 52,
          borderRadius: radii.xl,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceElevated,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <TextInput
          testID="mobile-sign-up-password"
          accessibilityLabel="Password"
          autoFocus
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!shown}
          textContentType="newPassword"
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={submit}
          style={{
            flex: 1,
            minHeight: 52,
            color: colors.textPrimary,
            fontSize: typeScale.callout,
            textAlign: 'left',
            paddingHorizontal: 16,
          }}
        />
        <Pressable
          testID="mobile-sign-up-show-password"
          accessibilityRole="button"
          accessibilityLabel={shown ? 'Hide password' : 'Show password'}
          onPress={() => setShown((value) => !value)}
          style={{
            minHeight: 44,
            minWidth: 44,
            paddingHorizontal: 14,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: colors.textSecondary, fontSize: typeScale.subhead }}>
            {shown ? 'Hide' : 'Show'}
          </Text>
        </Pressable>
      </View>
      <Text
        style={{
          color: colors.textSecondary,
          fontSize: typeScale.footnote,
          textAlign: 'left',
          marginTop: 8,
        }}
      >
        {`Use at least ${MINIMUM_PASSWORD_LENGTH} characters. Passwords that are easy to guess or found in a data breach are not accepted.`}
      </Text>
      <Pressable
        testID="mobile-sign-up-create-password"
        accessibilityRole="button"
        disabled={!ready}
        onPress={submit}
        style={{
          minHeight: 52,
          borderRadius: radii.xl,
          backgroundColor: colors.textPrimary,
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 28,
          opacity: ready ? 1 : 0.5,
        }}
      >
        {busy ? (
          <LoadingIndicator />
        ) : (
          <Text
            style={{ color: colors.surfaceBase, fontSize: typeScale.callout, fontWeight: '600' }}
          >
            Continue
          </Text>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={onUseDifferentEmail}
        style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 12 }}
      >
        <Text style={{ color: colors.textSecondary }}>Use a different email</Text>
      </Pressable>
    </>
  );
}
