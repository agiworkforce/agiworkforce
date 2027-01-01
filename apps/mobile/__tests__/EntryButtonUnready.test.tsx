import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { EntryButton, EntryError, entryColors } from '@/src/ui/entry';

const button = () => screen.getByTestId('step');
const ground = () => StyleSheet.flatten(button().props.style).backgroundColor;

describe('the main button of an entry page while an answer is missing', () => {
  it('looks off but hands the tap to the page, which says what is missing', () => {
    const onPress = jest.fn();
    render(<EntryButton testID="step" label="Continue" unready onPress={onPress} />);

    expect(ground()).toBe(entryColors(false).disabled);
    expect(button().props.accessibilityState).toEqual({ disabled: false, busy: false });
    expect(button().props.accessibilityHint).toBe('An answer is still missing.');
    fireEvent.press(button());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('takes no second tap while its work is running', () => {
    const onPress = jest.fn();
    render(<EntryButton testID="step" label="Continue" unready busy onPress={onPress} />);

    fireEvent.press(button());
    expect(onPress).not.toHaveBeenCalled();
  });

  it('has what is missing spoken, and a new message again', () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
    try {
      const view = render(<EntryError testID="said">Enter your email address.</EntryError>);
      expect(screen.getByTestId('said').props.accessibilityLiveRegion).toBe('polite');
      view.rerender(<EntryError testID="said">Enter your password.</EntryError>);
      expect(say.mock.calls).toEqual([['Enter your email address.'], ['Enter your password.']]);
    } finally {
      say.mockRestore();
    }
  });
});
