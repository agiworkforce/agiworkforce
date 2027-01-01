import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  ACCOUNT_AGE_REQUIREMENT_NOTICE,
  ACCOUNT_MINIMUM_AGE,
  accountAgeRefusalMessage,
  evaluateAccountAge,
} from '@agiworkforce/types';
import {
  EntryBody,
  EntryButton,
  EntryCard,
  EntryError,
  EntryField,
  EntryFieldGroup,
  EntryHeading,
  EntryLinkButton,
  EntryPage,
} from '@/src/ui/entry';
import { ageDigits } from '@/src/features/auth/services/ageDigits';
import { AgeRefused } from '@/src/features/auth/components/AgeRefused';
import { useAdultEligibilityStore } from '@/src/features/auth/store/adultEligibilityStore';
import { numberKeyboard } from '@/src/shared/utils/numberKeyboard';

type AccountAgeCheckProps = {
  userId: string;
  onContinueLocal: () => void;
  onSignOut: () => void;
};

export function AccountAgeCheck({ userId, onContinueLocal, onSignOut }: AccountAgeCheckProps) {
  const status = useAdultEligibilityStore((state) => state.status);
  const storeError = useAdultEligibilityStore((state) => state.error);
  const [ageText, setAgeText] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);

  if (status === 'ineligible') {
    return (
      <AgeRefused
        scope="account"
        threshold={ACCOUNT_MINIMUM_AGE}
        signedIn
        onSignOut={onSignOut}
        onContinueLocal={onContinueLocal}
      />
    );
  }

  const asking = status === 'age_required';
  const message = entryError ?? storeError;

  const submit = (typed: string) => {
    const verdict = evaluateAccountAge(typed);
    if (verdict === 'missing' || verdict === 'invalid') {
      setEntryError(accountAgeRefusalMessage(verdict));
      return;
    }
    setEntryError(null);
    const age = Number(typed.trim());
    setAgeText('');
    void useAdultEligibilityStore.getState().submitAge(userId, age);
  };

  return (
    <EntryPage>
      <EntryCard scrollTestID="mobile-age-check" cardTestID="mobile-age-check-column">
        <EntryHeading>
          {asking ? 'Confirm your age' : 'AGI Cloud sign-in could not finish'}
        </EntryHeading>
        <EntryBody style={styles.lead}>
          {asking ? ACCOUNT_AGE_REQUIREMENT_NOTICE : storeError}
        </EntryBody>
        {asking ? (
          <EntryFieldGroup>
            <View style={styles.field}>
              <EntryField
                label="Your age"
                testID="mobile-age-check-input"
                value={ageText}
                onChangeText={(text) => {
                  setAgeText(ageDigits(text));
                  setEntryError(null);
                }}
                keyboardType={numberKeyboard('number-pad')}
                maxLength={3}
                returnKeyType="done"
                onSubmitText={(text) => submit(ageDigits(text))}
                accessibilityLabel="Enter your age in years"
                invalid={message !== null}
              />
              {message ? <EntryError testID="mobile-age-check-error">{message}</EntryError> : null}
            </View>
            <EntryButton
              testID="mobile-age-check-continue"
              label="Continue"
              unready={ageText.length === 0}
              onPress={() => submit(ageText)}
              style={styles.action}
            />
          </EntryFieldGroup>
        ) : (
          <EntryButton
            testID="mobile-age-check-retry"
            label="Try again"
            onPress={() => void useAdultEligibilityStore.getState().verify(userId)}
            style={styles.field}
          />
        )}
        <EntryLinkButton
          label="Continue in Local Mode"
          onPress={onContinueLocal}
          style={styles.asides}
        />
        <EntryLinkButton testID="mobile-age-check-sign-out" label="Log out" onPress={onSignOut} />
      </EntryCard>
    </EntryPage>
  );
}

const styles = StyleSheet.create({
  lead: { marginTop: 8 },
  field: { marginTop: 24 },
  action: { marginTop: 20 },
  asides: { marginTop: 12 },
});
