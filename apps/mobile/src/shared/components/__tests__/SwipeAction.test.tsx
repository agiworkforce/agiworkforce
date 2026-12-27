import { Text } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { render, screen } from '@testing-library/react-native';
import { SwipeAction } from '../SwipeAction';

function renderAt(progress: number) {
  return render(
    <SwipeAction progress={{ value: progress } as SharedValue<number>}>
      <Text>Reply</Text>
    </SwipeAction>,
  );
}

describe('the action behind a swipe row', () => {
  it('is hidden while the row is closed, so it never lies under a row without a ground', () => {
    renderAt(0);
    expect(screen.getByText('Reply', { includeHiddenElements: true })).not.toBeVisible();
  });

  it('is seen as soon as the row begins to open', () => {
    renderAt(0.1);
    expect(screen.getByText('Reply')).toBeVisible();
  });
});
