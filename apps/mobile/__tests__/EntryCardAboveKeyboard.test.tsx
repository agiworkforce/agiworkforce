import { act, render } from '@testing-library/react-native';
import { KeyboardAvoidingView, Text, View } from 'react-native';
import { EntryCard, EntryFrame } from '@/src/ui/entry';

// A page header and the offline banner stand over the card, so the card starts this far down.
const ABOVE_THE_CARD = 88;

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 20, left: 0 }),
}));

describe.each([
  ['a card', EntryCard],
  ["the sign-in service's form", EntryFrame],
])('%s over an open keyboard', (_name, Surface) => {
  it('keeps clear of the keyboard by its place in the window, not in its parent', () => {
    const page = render(
      <Surface>
        <Text>Continue</Text>
      </Surface>,
    );
    const avoiding = page.UNSAFE_getByType(KeyboardAvoidingView);
    expect(avoiding.props.keyboardVerticalOffset).toBe(0);

    const measured = page.UNSAFE_getAllByType(View).find((view) => view.props.onLayout);
    const native = measured?.instance as { measureInWindow: unknown } | null;
    if (!measured || !native) throw new Error('nothing measures where the page starts');
    native.measureInWindow = (answer: (x: number, y: number) => void) => answer(0, ABOVE_THE_CARD);
    act(() => measured.props.onLayout());

    expect(page.UNSAFE_getByType(KeyboardAvoidingView).props.keyboardVerticalOffset).toBe(
      ABOVE_THE_CARD,
    );
  });
});
