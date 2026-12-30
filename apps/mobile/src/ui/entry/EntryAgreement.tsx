import type { TextProps } from 'react-native';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { EntryInlineLink, EntryNote } from './EntryText';

export const PRIVACY_POLICY_PATH = '/privacy';
export const TERMS_OF_USE_PATH = '/terms';

/** The agreement sentence, in one wording, beside every button that relies on it. */
export function EntryAgreement({
  act = 'continuing',
  linkTestID,
  ...props
}: TextProps & { act?: 'continuing' | 'signing up'; linkTestID: string }) {
  return (
    <EntryNote {...props}>
      {`By ${act}, you agree to the `}
      <EntryInlineLink
        testID={`${linkTestID}-terms-link`}
        label="Read the terms of use"
        onPress={() => void openWebContentPage(TERMS_OF_USE_PATH)}
      >
        Terms of Use
      </EntryInlineLink>
      {' and acknowledge the '}
      <EntryInlineLink
        testID={`${linkTestID}-privacy-link`}
        label="Read the privacy policy"
        onPress={() => void openWebContentPage(PRIVACY_POLICY_PATH)}
      >
        Privacy Policy
      </EntryInlineLink>
      .
    </EntryNote>
  );
}
