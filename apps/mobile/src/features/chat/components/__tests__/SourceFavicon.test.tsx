import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { Image: (props: Record<string, unknown>) => <View {...props} /> };
});

import { API_URL } from '@/lib/constants';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { colors, lightColors } from '@/src/ui/theme';
import { SourceFavicon, sourceFaviconUri } from '../SourceFavicon';

const API_ORIGIN = new URL(API_URL).origin;

function setMode(appMode: 'local' | 'cloud') {
  act(() => useChatAppModeStore.setState({ appMode }));
}

function imageUri(): string {
  return (screen.getByTestId('source-favicon').props.source as { uri: string }).uri;
}

function globeShown(): boolean {
  return screen.queryAllByTestId('source-favicon-globe').length > 0;
}

describe('sourceFaviconUri', () => {
  it('asks our own server for the publisher icon', () => {
    expect(sourceFaviconUri({ url: 'https://www.reuters.com/markets/rates' })).toBe(
      `${API_URL}/api/favicon?domain=reuters.com`,
    );
  });

  it('asks for the publisher a routed search result names, not the search vendor', () => {
    expect(
      sourceFaviconUri({
        url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc',
        title: 'nytimes.com',
      }),
    ).toBe(`${API_URL}/api/favicon?domain=nytimes.com`);
  });

  it('builds the address on the API base it is given', () => {
    expect(sourceFaviconUri({ url: 'https://ft.com/b' }, 'https://staging.example.test')).toBe(
      'https://staging.example.test/api/favicon?domain=ft.com',
    );
  });

  it.each(['http://localhost:3000/notes', 'http://192.168.1.4/router', 'not an address'])(
    'asks for nothing when %s has no public site name',
    (url) => {
      expect(sourceFaviconUri({ url })).toBeNull();
    },
  );
});

describe('SourceFavicon', () => {
  afterEach(() => setMode('local'));

  it('loads no image in Local and shows a globe', () => {
    setMode('local');
    render(<SourceFavicon source={{ url: 'https://www.reuters.com/a' }} size={14} />);

    expect(screen.queryByTestId('source-favicon')).toBeNull();
    expect(globeShown()).toBe(true);
  });

  it('loads the icon from our own server only in Cloud, even when the source names its own icon', () => {
    setMode('cloud');
    const source = {
      url: 'https://www.reuters.com/a',
      favicon: 'https://tracker.example.net/reuters.ico',
    };
    render(<SourceFavicon source={source} size={14} />);

    expect(new URL(imageUri()).origin).toBe(API_ORIGIN);
    expect(imageUri()).not.toContain('tracker.example.net');
    expect(globeShown()).toBe(false);
  });

  it('draws the icon on a light plate at the size asked for, in either theme', () => {
    setMode('cloud');
    const { rerender } = render(
      <SourceFavicon source={{ url: 'https://ft.com/b' }} size={14} colors={colors} />,
    );
    expect(screen.getByTestId('source-favicon')).toHaveStyle({
      width: 14,
      height: 14,
      backgroundColor: colors.white,
    });

    rerender(<SourceFavicon source={{ url: 'https://ft.com/b' }} size={22} colors={lightColors} />);
    expect(screen.getByTestId('source-favicon')).toHaveStyle({
      width: 22,
      backgroundColor: lightColors.white,
    });
  });

  it('falls back to the globe when the icon fails, and tries again for another site', () => {
    setMode('cloud');
    const { rerender } = render(
      <SourceFavicon source={{ url: 'https://www.reuters.com/a' }} size={14} />,
    );

    fireEvent(screen.getByTestId('source-favicon'), 'error');
    expect(screen.queryByTestId('source-favicon')).toBeNull();
    expect(globeShown()).toBe(true);

    rerender(<SourceFavicon source={{ url: 'https://ft.com/b' }} size={14} />);
    expect(imageUri()).toBe(`${API_URL}/api/favicon?domain=ft.com`);
  });

  it('shows the globe for a source with no public site name, even in Cloud', () => {
    setMode('cloud');
    render(<SourceFavicon source={{ url: 'http://localhost:3000/notes' }} size={14} />);

    expect(screen.queryByTestId('source-favicon')).toBeNull();
    expect(globeShown()).toBe(true);
  });

  it('stops loading icons when the app leaves Cloud', () => {
    setMode('cloud');
    render(<SourceFavicon source={{ url: 'https://ft.com/b' }} size={14} />);
    expect(screen.getByTestId('source-favicon')).toBeTruthy();

    setMode('local');
    expect(screen.queryByTestId('source-favicon')).toBeNull();
    expect(globeShown()).toBe(true);
  });
});
