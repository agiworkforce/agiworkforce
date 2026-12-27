import { extractExpoPathFromURL } from 'expo-router/build/fork/extractPathFromURL';
import { parseQueryParams } from 'expo-router/build/fork/getStateFromPath-forks';
import { redirectSystemPath } from '../app/+native-intent';

jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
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

const CHAT = 'agiworkforce://chat/0193f6a2-5b7c-7d8e-9f01-23456789abcd';
const open = (path: string) => redirectSystemPath({ path, initial: false });

/** What the screen would receive, decoded by expo-router itself. */
function screenParams(url: string): Record<string, unknown> {
  const routerPath = extractExpoPathFromURL([], url);
  return (
    (parseQueryParams(routerPath, { name: 'chat/[id]' } as never, undefined, undefined) as
      Record<string, unknown> | undefined) ?? {}
  );
}

const ATTACKS = [
  `${CHAT}?voice=live`,
  `${CHAT}?%2576oice=live`,
  `${CHAT}?a=%26voice%3Dlive`,
  `${CHAT}?%09voice=live`,
  `${CHAT}?%252576oice=live`,
  `https://agiworkforce.com/chat/0193f6a2-5b7c-7d8e-9f01-23456789abcd?%2576oice=live`,
  `${CHAT}?__expo_url=${encodeURIComponent(`${CHAT}?voice=live`)}`,
  `agiworkforce://voice?audioUri=${encodeURIComponent('file:///data/agi.db')}`,
  `agiworkforce://scan?%2569mageUri=file%253A%252F%252F%252Fdata%252Fagi.db`,
];

describe('links arriving from outside the app', () => {
  it('reproduces the router decoding that defeats a single-decode filter', () => {
    expect(screenParams(`${CHAT}?%2576oice=live`)).toMatchObject({ voice: 'live' });
    expect(screenParams(`${CHAT}?a=%26voice%3Dlive`)).toMatchObject({ voice: 'live' });
  });

  it.each(ATTACKS)('never hands the screen an in-app-only parameter: %s', (attack) => {
    const passed = open(attack);
    const params = passed === null ? {} : screenParams(passed);
    const names = Object.keys(params).map((name) => name.trim().toLowerCase());
    expect(names).not.toContain('voice');
    expect(names).not.toContain('audiouri');
    expect(names).not.toContain('imageuri');
  });

  it('still opens the chat a malicious link named, without its query', () => {
    expect(open(`${CHAT}?%2576oice=live&from=project`)).toBe(CHAT);
  });

  it('keeps an ordinary query and fragment as they arrived', () => {
    expect(open(`${CHAT}?prompt=set%20voice%3Dcalm#m-2`)).toBe(
      `${CHAT}?prompt=set%20voice%3Dcalm#m-2`,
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
});
