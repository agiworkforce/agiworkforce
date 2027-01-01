import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ACCOUNT_AGE_REQUIRED_MESSAGE } from '@agiworkforce/types';
import { AccountAgeCheck } from '@/src/features/auth/components/AccountAgeCheck';
import { useAdultEligibilityStore } from '@/src/features/auth/store/adultEligibilityStore';
import { FORM_COLUMN_MAX_WIDTH } from '@/src/shared/layout/contentColumn';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

function flat(style: unknown): ViewStyle {
  return (StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}) as ViewStyle;
}

describe('the age check after sign-in on a wide window', () => {
  beforeEach(() => {
    useAdultEligibilityStore.getState().reset();
    useAdultEligibilityStore.setState({ userId: 'fixture-user', status: 'age_required' });
  });

  it('keeps its fields and actions in the form column instead of the whole window', () => {
    render(
      <AccountAgeCheck userId="fixture-user" onContinueLocal={jest.fn()} onSignOut={jest.fn()} />,
    );

    const column = screen.getByTestId('mobile-age-check-column');
    expect(flat(column.props.style)).toMatchObject({
      width: '100%',
      maxWidth: FORM_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
    });
    expect(screen.getByTestId('mobile-age-check-input')).toBeOnTheScreen();
    expect(screen.getByTestId('mobile-age-check-continue')).toBeOnTheScreen();
  });

  it('says that the age is missing when Continue is tapped on an empty field', () => {
    render(
      <AccountAgeCheck userId="fixture-user" onContinueLocal={jest.fn()} onSignOut={jest.fn()} />,
    );

    fireEvent.press(screen.getByTestId('mobile-age-check-continue'));
    expect(screen.getByText(ACCOUNT_AGE_REQUIRED_MESSAGE)).toBeTruthy();
  });

  it('gives the text-only actions a 44 pt target', () => {
    render(
      <AccountAgeCheck userId="fixture-user" onContinueLocal={jest.fn()} onSignOut={jest.fn()} />,
    );

    for (const name of ['Continue in Local Mode', 'Log out']) {
      expect(flat(screen.getByRole('button', { name }).props.style).minHeight).toBe(44);
    }
  });
});
