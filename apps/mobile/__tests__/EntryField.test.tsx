import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { EntryField, entryColors } from '../src/ui/entry';

const edge = (field: ReturnType<typeof render>) =>
  StyleSheet.flatten(field.getByTestId('field-box').props.style).borderColor;

describe('EntryField', () => {
  it('hands over on Return what the field holds, not what was last drawn', () => {
    const onSubmitText = jest.fn();
    const field = render(
      <EntryField testID="field" label="Your age" value="3" onSubmitText={onSubmitText} />,
    );
    fireEvent(field.getByTestId('field'), 'submitEditing', { nativeEvent: { text: '34' } });
    expect(onSubmitText).toHaveBeenCalledWith('34');
  });

  it('draws its edge in the colour that the contrast test measures', () => {
    const colors = entryColors(false);
    const field = render(<EntryField testID="field" label="Email address" />);
    expect(edge(field)).toBe(colors.control);

    fireEvent(field.getByTestId('field'), 'focus');
    expect(edge(field)).toBe(colors.blue);

    field.rerender(<EntryField testID="field" label="Email address" invalid />);
    expect(edge(field)).toBe(colors.danger);
  });
});
