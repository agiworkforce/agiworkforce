import { redirectSystemPath } from '../app/+native-intent';

jest.mock('expo-linking', () => ({
  createURL: () => 'agiworkforce:///login',
  parse: (link: string) => {
    const url = new URL(link);
    return {
      scheme: url.protocol.replace(/:$/, ''),
      hostname: url.hostname,
      path: url.pathname.replace(/^\//, ''),
    };
  },
}));

const open = (path: string) => redirectSystemPath({ path, initial: false });

describe('links arriving from outside the app', () => {
  it('opens a chat from a link but never starts live voice for it', () => {
    expect(open('agiworkforce://chat/conv-1?voice=live')).toBe('agiworkforce://chat/conv-1');
    expect(open('https://agiworkforce.com/chat/conv-1?voice=live')).toBe(
      'https://agiworkforce.com/chat/conv-1',
    );
  });

  it('drops a file a link names before the transcription, scan or camera screen sees it', () => {
    const named = encodeURIComponent('file:///data/user/0/com.agiworkforce.app/files/agi.db');
    expect(open(`agiworkforce://voice?audioUri=${named}`)).toBe('agiworkforce://voice');
    expect(open(`agiworkforce://scan?imageUri=${named}`)).toBe('agiworkforce://scan');
    expect(open(`agiworkforce://camera?question=What%20is%20this&imageUri=${named}`)).toBe(
      'agiworkforce://camera?question=What%20is%20this',
    );
  });

  it('also catches a parameter whose name is percent-encoded', () => {
    expect(open('agiworkforce://chat/conv-1?%76oice=live&from=project')).toBe(
      'agiworkforce://chat/conv-1?from=project',
    );
  });

  it('keeps every other parameter and the fragment as they arrived', () => {
    expect(open('agiworkforce://chat/conv-1?prompt=hello%20there#m-2')).toBe(
      'agiworkforce://chat/conv-1?prompt=hello%20there#m-2',
    );
    expect(open('https://agiworkforce.com/github/installed?state=s&code=c')).toBe(
      'https://agiworkforce.com/github/installed?state=s&code=c',
    );
  });

  it('leaves intent and pairing links to the root layout', () => {
    expect(open('agiworkforce://intent/voice')).toBeNull();
    expect(open('agiworkforce://pair?code=x')).toBeNull();
    expect(open('https://agiworkforce.com/auth/reset-password')).toBeNull();
  });

  it('does not navigate when reading the link throws', () => {
    expect(open('not a url at all')).toBeNull();
  });
});
