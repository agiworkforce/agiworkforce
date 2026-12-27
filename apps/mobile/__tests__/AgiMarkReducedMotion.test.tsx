import { render } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import { AgiMark } from '../components/ui/AgiMark';

jest.unmock('../components/ui/AgiMark');
jest.mock('../src/ui/theme/useReduceMotion', () => ({ useReduceMotion: () => true }));

describe('the mark while something runs, on a phone with reduced motion', () => {
  afterEach(() => jest.restoreAllMocks());

  it('fades without an end, although the system asks for reduced motion', () => {
    const repeat = jest.spyOn(Reanimated, 'withRepeat');
    const timing = jest.spyOn(Reanimated, 'withTiming');
    const { getByTestId } = render(<AgiMark spinning testID="mark" />);

    expect(getByTestId('mark')).toBeTruthy();
    expect(timing).toHaveBeenCalledWith(
      expect.any(Number),
      expect.objectContaining({ reduceMotion: Reanimated.ReduceMotion.Never }),
    );
    expect(repeat.mock.calls[0]?.slice(1)).toEqual([
      -1,
      true,
      undefined,
      Reanimated.ReduceMotion.Never,
    ]);
  });

  it('stands still while nothing runs', () => {
    const repeat = jest.spyOn(Reanimated, 'withRepeat');
    render(<AgiMark testID="mark" />);

    expect(repeat).not.toHaveBeenCalled();
  });
});
