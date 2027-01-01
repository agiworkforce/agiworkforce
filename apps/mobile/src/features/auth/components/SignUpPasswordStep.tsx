import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  EntryBody,
  EntryButton,
  EntryError,
  EntryField,
  EntryFieldGroup,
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
  const [tooShort, setTooShort] = useState(false);
  const submit = (typed: string = password) => {
    if (busy) return;
    setTooShort(!isLongEnoughPassword(typed));
    if (isLongEnoughPassword(typed)) onSubmit(typed);
  };
  const problem = tooShort
    ? `Enter a password of at least ${MINIMUM_PASSWORD_LENGTH} characters.`
    : error;

  return (
    <>
      <EntryBody style={styles.lead}>{`You will use it with ${email} to log in.`}</EntryBody>
      <EntryFieldGroup>
        <View style={styles.field}>
          <EntryField
            testID="mobile-sign-up-password"
            label="Password"
            autoFocus
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setTooShort(false);
            }}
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
          Use at least {MINIMUM_PASSWORD_LENGTH} characters. Common or leaked passwords aren’t
          accepted.
        </EntryNote>
        {problem ? <EntryError>{problem}</EntryError> : null}
        <EntryButton
          testID="mobile-sign-up-create-password"
          label="Continue"
          busy={busy}
          unready={!isLongEnoughPassword(password)}
          onPress={() => submit()}
          style={styles.action}
        />
      </EntryFieldGroup>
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
