const mockInitExecutorch = jest.fn();
const mockExpoResourceFetcher = { fetch: jest.fn(), readAsString: jest.fn() };

jest.mock('react-native-executorch/legacy', () => ({
  initExecutorch: mockInitExecutorch,
}));

jest.mock(
  'react-native-executorch-expo-resource-fetcher',
  () => ({ ExpoResourceFetcher: mockExpoResourceFetcher }),
  { virtual: true },
);

jest.mock('expo-router/entry', () => {});

jest.mock('../polyfills', () => {});

describe('apps/mobile/index.ts: executorch startup wiring', () => {
  beforeAll(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('../index');
  });

  it('calls initExecutorch exactly once at startup', () => {
    expect(mockInitExecutorch).toHaveBeenCalledTimes(1);
  });

  it('passes ExpoResourceFetcher as the resourceFetcher adapter', () => {
    expect(mockInitExecutorch).toHaveBeenCalledWith({
      resourceFetcher: mockExpoResourceFetcher,
    });
  });
});

describe('apps/mobile/index.ts: a runtime that cannot start does not stop the app', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  afterEach(() => {
    warn.mockClear();
    jest.dontMock('react-native-executorch/legacy');
    jest.resetModules();
  });

  afterAll(() => warn.mockRestore());

  it('keeps loading when installing the runtime throws', () => {
    mockInitExecutorch.mockImplementationOnce(() => {
      throw new Error('The native module could not be found');
    });

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      expect(() => require('../index')).not.toThrow();
    });

    expect(warn).toHaveBeenCalledWith(
      '[startup] The on-device model runtime did not start:',
      expect.objectContaining({ message: 'The native module could not be found' }),
    );
  });

  it('keeps loading when importing the runtime throws', () => {
    jest.doMock('react-native-executorch/legacy', () => {
      throw new Error('Failed to install react-native-executorch');
    });

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      expect(() => require('../index')).not.toThrow();
    });

    expect(warn).toHaveBeenCalledTimes(1);
  });
});
