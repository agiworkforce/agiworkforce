import { fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard, ScrollView, TextInput, View } from 'react-native';
import { EntryButton, EntryCard, EntryField, EntryFieldGroup } from '@/src/ui/entry';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 20, left: 0 }),
}));

// The sign-in card of an iPad in landscape: the keyboard takes everything from here down.
const KEYBOARD_TOP = 398;
const PAGE_TOP = 88;
const FIELD_TOP = 410;
const FIELD_BOTTOM = 485;
const BUTTON_BOTTOM = 553;

type Measured = { measureInWindow: (answer: (...frame: number[]) => void) => void };

function place(node: { instance: unknown } | undefined, top: number, bottom: number) {
  if (!node) throw new Error('nothing to place on the page');
  (node.instance as Measured).measureInWindow = (answer) => answer(0, top, 440, bottom - top);
}

describe('a field of an entry page over an open keyboard', () => {
  beforeEach(() => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    jest
      .spyOn(Keyboard, 'metrics')
      .mockReturnValue({ screenX: 0, screenY: KEYBOARD_TOP, width: 1180, height: 422 });
  });
  afterEach(() => jest.restoreAllMocks());

  it('brings the field and the button that sends it above the keyboard', () => {
    render(
      <EntryCard>
        <EntryFieldGroup>
          <EntryField testID="email" label="Email address" />
          <EntryButton label="Continue" onPress={jest.fn()} />
        </EntryFieldGroup>
      </EntryCard>,
    );
    const scroller = screen.UNSAFE_getByType(ScrollView);
    const scrollTo = jest.fn();
    Object.assign(scroller.instance as object, { scrollTo });
    place(scroller, PAGE_TOP, KEYBOARD_TOP);
    place(screen.UNSAFE_getByType(TextInput), FIELD_TOP, FIELD_BOTTOM);
    const group = screen
      .UNSAFE_getAllByType(View)
      .find((view) => view.props.collapsable === false && view.findAllByType(EntryButton).length);
    place(group, FIELD_TOP, BUTTON_BOTTOM);

    fireEvent(screen.getByTestId('email'), 'focus');

    expect(scrollTo).toHaveBeenCalledTimes(1);
    const moved = (scrollTo.mock.calls[0]?.[0] as { y: number }).y;
    expect(BUTTON_BOTTOM - moved).toBeLessThanOrEqual(KEYBOARD_TOP);
    expect(FIELD_TOP - moved).toBeGreaterThanOrEqual(PAGE_TOP);
  });
});
