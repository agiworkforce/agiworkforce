import { describe, expect, it } from 'vitest';
import type { QuickWriteContextRule } from '@agiworkforce/local-runtime-contract';
import {
  appKind,
  builtInExclusions,
  contextRuleFor,
  contextSubject,
  isPrivateWindow,
  siteOf,
  standingOf,
} from '../quickWrite/apps';
import { saysPrivate } from '../quickWrite/privateWindows';

const CHROME = { app: 'Chrome', bundleId: 'com.google.Chrome', browser: true };
/** A browser nobody listed, which macOS says may open web addresses. */
const UNLISTED = { app: 'Zen', bundleId: 'app.zen-browser.zen', browser: true };
/** An app that shows a web page and is not a browser. */
const SHELL = { app: 'Wiki', bundleId: 'com.example.wiki', browser: false };

describe('what an app is', () => {
  it('reads a site in a browser as the kind of place it is', () => {
    const at = (address: string | null) => ({ ...CHROME, address });
    expect(appKind(CHROME.bundleId, at('https://mail.google.com/mail/u/0'))).toBe('mail');
    expect(appKind(CHROME.bundleId, at('https://app.slack.com/client'))).toBe('chat');
    expect(appKind(CHROME.bundleId, at('https://docs.google.com/document'))).toBe('document');
    expect(appKind(CHROME.bundleId, at('https://mail.google.com.evil.example/'))).toBe('browser');
    expect(appKind(CHROME.bundleId, at(null))).toBe('browser');
    expect(appKind(UNLISTED.bundleId, { ...UNLISTED, address: null })).toBe('browser');
    expect(appKind(SHELL.bundleId, { ...SHELL, address: null })).toBe('other');
    expect(appKind('com.jetbrains.intellij', null)).toBe('code');
    expect(appKind(null, null)).toBe('other');
  });

  it('matches a family of identifiers without matching a neighbour', () => {
    expect(standingOf('com.1password.1password', [])).toBe('guarded');
    expect(standingOf('com.1passwordish.app', [])).toBe('open');
    expect(standingOf('com.apple.terminal', [])).toBe('excluded');
    expect(standingOf(null, [])).toBe('open');
  });

  it.each([
    'com.apple.Terminal',
    'com.googlecode.iterm2',
    'dev.warp.Warp-Stable',
    'com.mitchellh.ghostty',
    'net.kovidgoyal.kitty',
    'com.apple.ScreenSharing',
    'com.microsoft.rdc.macos',
    'com.citrix.receiver.icaviewer.mac',
    'com.teamviewer.TeamViewer',
    'com.philandro.anydesk',
  ])('never types into %s, a terminal or a screen of another computer', (bundleId) => {
    expect(standingOf(bundleId, [])).toBe('excluded');
  });

  it('counts an app the person added, and never lets that open a guarded one', () => {
    const mine = [
      { bundleId: 'com.apple.Notes', name: 'Notes' },
      { bundleId: 'com.apple.Passwords', name: 'Passwords' },
    ];
    expect(standingOf('com.apple.Notes', mine)).toBe('excluded');
    expect(standingOf('com.apple.Passwords', mine)).toBe('guarded');
  });

  it('lists what it leaves alone for the settings page, without the sign-in prompts', () => {
    const names = builtInExclusions().map((app) => app.name);
    expect(names).toEqual(expect.arrayContaining(['Terminal', 'Screen Sharing', '1Password']));
    expect(names).not.toContain('Login window');
  });
});

describe('what an answer about reading a window is saved under', () => {
  const site = (subject: string) => ({ kind: 'site', subject, label: subject });

  it('is the host of the page, in a browser and in an app that shows one', () => {
    expect(contextSubject({ ...CHROME, address: 'https://a.example.com/x?y' })).toEqual(
      site('a.example.com'),
    );
    expect(contextSubject({ ...SHELL, address: 'https://wiki.example/page' })).toEqual(
      site('wiki.example'),
    );
  });

  it('is nothing in a browser whose page has no host, listed or not', () => {
    expect(contextSubject({ ...CHROME, address: 'chrome://settings' })).toBeNull();
    expect(contextSubject({ ...CHROME, browser: false, address: null })).toBeNull();
    expect(contextSubject({ ...UNLISTED, address: null })).toBeNull();
    expect(contextSubject({ ...SHELL, bundleId: null, address: null })).toBeNull();
  });

  it('is the app everywhere else', () => {
    expect(contextSubject({ ...SHELL, address: null })).toEqual({
      kind: 'app',
      subject: SHELL.bundleId,
      label: 'Wiki',
    });
  });

  it('covers that host and no other, and never an app of the same name', () => {
    const rules: QuickWriteContextRule[] = [
      { kind: 'site', subject: 'example.com', label: 'example.com', allow: true },
      { kind: 'app', subject: 'mail.example.com', label: 'x', allow: true },
    ];
    expect(contextRuleFor(rules, { kind: 'site', subject: 'example.com' })?.allow).toBe(true);
    expect(contextRuleFor(rules, { kind: 'site', subject: 'mail.example.com' })).toBeNull();
    expect(contextRuleFor(rules, { kind: 'site', subject: 'example.com.evil' })).toBeNull();
  });

  it('takes only web pages for a site', () => {
    expect(siteOf('https://bank.example:8443/x')).toBe('bank.example');
    expect(siteOf('file:///etc/hosts')).toBeNull();
    expect(siteOf('not an address')).toBeNull();
    expect(siteOf(null)).toBeNull();
  });
});

describe('a private window', () => {
  it.each([
    ['English', 'Incognito'],
    ['German', 'Inkognito'],
    ['French', 'Navigation priv\u{e9}e'],
    ['Spanish', 'Inc\u{f3}gnito'],
    ['Italian', 'In incognito'],
    ['Russian', '\u{418}\u{43d}\u{43a}\u{43e}\u{433}\u{43d}\u{438}\u{442}\u{43e}'],
    ['Korean', '\u{c2dc}\u{d06c}\u{b9bf} \u{baa8}\u{b4dc}'],
    ['Hindi', '\u{917}\u{941}\u{92a}\u{94d}\u{924}'],
    ['Hebrew', '\u{5d0}\u{5e0}\u{5d5}\u{5e0}\u{5d9}\u{5de}\u{5d9}'],
    ['Thai', '\u{e1c}\u{e39}\u{e49}\u{e21}\u{e32}\u{e40}\u{e22}\u{e37}\u{e2d}\u{e19}'],
    ['a guest', 'Guest'],
  ])('is known from the brackets Chrome adds in %s', (_language, mark) => {
    expect(saysPrivate(['Bank - Google Chrome (', ')'].join(mark))).toBe(true);
    expect(saysPrivate([mark, ' - Google Chrome'].join(''))).toBe(false);
  });

  it.each([
    ['Japanese', '\u{30b7}\u{30fc}\u{30af}\u{30ec}\u{30c3}\u{30c8} \u{30e2}\u{30fc}\u{30c9}'],
    ['Chinese', '\u{65e0}\u{75d5}\u{6a21}\u{5f0f}'],
  ])('is known from the wide brackets of %s', (_language, mark) => {
    expect(saysPrivate(['Bank - Google Chrome\u{ff08}', '\u{ff09}'].join(mark))).toBe(true);
  });

  it.each([
    ['German', 'Privater Modus'],
    ['French', 'Navigation priv\u{e9}e'],
    ['Spanish', 'Navegaci\u{f3}n privada'],
    ['Italian', 'Navigazione anonima'],
    ['Portuguese', 'Navega\u{e7}\u{e3}o privada'],
    ['Polish', 'Tryb prywatny'],
    ['Turkish', 'Gizli Gezinti'],
    ['Finnish', 'Yksityinen selaus'],
    [
      'Japanese',
      '\u{30d7}\u{30e9}\u{30a4}\u{30d9}\u{30fc}\u{30c8}\u{30d6}\u{30e9}\u{30a6}\u{30b8}\u{30f3}\u{30b0}',
    ],
    ['Chinese', '\u{9690}\u{79c1}\u{6d4f}\u{89c8}'],
  ])('is known from what Firefox adds after a long dash in %s', (_language, mark) => {
    expect(saysPrivate(['Bank \u{2014} ', ''].join(mark))).toBe(true);
    expect(saysPrivate([mark, ' \u{2014} Mozilla Firefox'].join(''))).toBe(false);
    expect(saysPrivate(['Bank \u{2014} ', ' explained'].join(mark))).toBe(false);
  });

  it.each([
    'What incognito does and does not hide - Google Chrome',
    'Guest house in Porto - Booking - Google Chrome',
    'Inkognito unterwegs \u{2014} Mozilla Firefox',
    'Report (final) - Google Chrome',
    'Host a guest (and more) - Google Chrome',
    '',
  ])('is not what an ordinary title says: %s', (title) => {
    expect(isPrivateWindow({ ...CHROME, window: title })).toBe(false);
  });

  it('is only ever a browser, one nobody listed included, and one that hides its title counts', () => {
    const window = 'Bank (Incognito)';
    expect(isPrivateWindow({ ...UNLISTED, window })).toBe(true);
    expect(isPrivateWindow({ ...UNLISTED, window: null })).toBe(true);
    // Nobody knows how a browser that is not listed marks a private window.
    expect(isPrivateWindow({ ...UNLISTED, window: 'Bank' })).toBe(true);
    expect(isPrivateWindow({ ...CHROME, browser: false, window })).toBe(true);
    expect(isPrivateWindow({ ...SHELL, window })).toBe(false);
    expect(isPrivateWindow({ ...SHELL, window: null })).toBe(false);
  });
});
