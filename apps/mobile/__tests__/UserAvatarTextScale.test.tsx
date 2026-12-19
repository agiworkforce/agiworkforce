import { render, screen } from '@testing-library/react-native';
import { UserAvatar } from '@/src/shared/components/UserAvatar';
import { MONOGRAM_TEXT_SCALE_LIMIT } from '@/src/ui/theme/tokens';

describe('the avatar monogram follows the reader text size up to the circle', () => {
  it('scales with the system setting, capped so the letter stays inside the circle', () => {
    render(<UserAvatar size={40} initials="Test" accessibilityLabel="Test" />);
    const letter = screen.getByText('T');
    expect(letter.props.allowFontScaling).not.toBe(false);
    expect(letter.props.maxFontSizeMultiplier).toBe(MONOGRAM_TEXT_SCALE_LIMIT);
  });
});
