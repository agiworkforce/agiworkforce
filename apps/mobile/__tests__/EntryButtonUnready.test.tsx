import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { EntryButton, entryColors } from '@/src/ui/entry';

const button = () => screen.getByTestId('step');
const ground = () => StyleSheet.flatten(button().props.style).backgroundColor;

describe('the main button of an entry page while an answer is missing', () => {
  it('looks off but hands the tap to the page, which says what is missing', () => {
    const onPress = jest.fn();
    render(<EntryButton testID="step" label="Continue" unready onPress={onPress} />);

    expect(ground()).toBe(entryColors(false).disabled);
    expect(button().props.accessibilityState).toEqual({ disabled: false, busy: false });
    fireEvent.press(button());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('takes no second tap while its work is running', () => {
    const onPress = jest.fn();
    render(<EntryButton testID="step" label="Continue" unready busy onPress={onPress} />);

    fireEvent.press(button());
    expect(onPress).not.toHaveBeenCalled();
  });
});
