import { render, screen } from '@testing-library/react-native';

const mockExpoImage = jest.fn();

jest.mock('expo-image', () => ({
  Image: (props: Record<string, unknown>) => {
    mockExpoImage(props);
    return null;
  },
}));

jest.mock('@/src/features/image/hooks/useGeneratedImageSource', () => ({
  useGeneratedImageSource: () => ({
    source: {
      uri: 'https://api.agi.test/api/files/44444444-4444-4444-8444-444444444444',
      headers: { Authorization: 'Bearer session-token' },
    },
    status: 'ready',
  }),
}));

import { StoredImageView } from '../src/features/chat/components/artifact-viewers/StoredImageView';

describe('an image artifact kept in AGI Cloud', () => {
  it('is held in memory only, so signing out leaves no copy of it on disk', () => {
    render(
      <StoredImageView path="/api/files/44444444-4444-4444-8444-444444444444" label="Chart" />,
    );

    expect(screen.getByLabelText('Chart')).toBeOnTheScreen();
    expect(mockExpoImage).toHaveBeenCalledWith(expect.objectContaining({ cachePolicy: 'memory' }));
  });
});
