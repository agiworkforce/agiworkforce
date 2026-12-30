import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  EntryBody,
  EntryButton,
  EntryError,
  EntryField,
  EntryLinkButton,
  EntryNote,
  EntryPasswordReveal,
} from '@/src/ui/entry';
import {
  MINIMUM_PASSWORD_LENGTH,
  isLongEnoughPassword,
} from '@/src/features/auth/services/passwordRules';

export function SignUpPasswordStep({
  email,
  busy,
  error,
  onSubmit,
  onUseDifferentEmail,
}: {
  email: string;
  busy: boolean;
  error: string | null;
  onSubmit: (password: string) => void;
  onUseDifferentEmail: () => void;
}) {
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const ready = isLongEnoughPassword(password) && !busy;
  const submit = (typed: string = password) => {
    if (isLongEnoughPassword(typed) && !busy) onSubmit(typed);
  };

  return (
    <>
      <EntryBody style={styles.lead}>{`You will use it with ${email} to log in.`}</EntryBody>
      <View style={styles.field}>
        <EntryField
          testID="mobile-sign-up-password"
          label="Password"
          autoFocus
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!shown}
          textContentType="newPassword"
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitText={submit}
          trailing={
            <EntryPasswordReveal
              testID="mobile-sign-up-show-password"
              shown={shown}
              onToggle={() => setShown((value) => !value)}
            />
          }
        />
      </View>
      <EntryNote style={styles.rule}>
        {`Use at least ${MINIMUM_PASSWORD_LENGTH} characters. Passwords that are easy to guess or found in a data breach are not accepted.`}
      </EntryNote>
      {error ? <EntryError>{error}</EntryError> : null}
      <EntryButton
        testID="mobile-sign-up-create-password"
        label="Continue"
        busy={busy}
        disabled={!ready}
        onPress={() => submit()}
        style={styles.action}
      />
      <EntryLinkButton
        label="Use a different email"
        disabled={busy}
        onPress={onUseDifferentEmail}
        style={styles.aside}
      />
    </>
  );
}

const styles = StyleSheet.create({
  lead: { marginTop: 8 },
  field: { marginTop: 24 },
  rule: { marginTop: 8 },
  action: { marginTop: 20 },
  aside: { marginTop: 12 },
});
