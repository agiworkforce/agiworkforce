import { describe, expect, it } from 'vitest';

import { PRODUCT_NAMES } from '@agiworkforce/types';
import { SYSTEM_PROMPT_CACHE_BOUNDARY } from '@agiworkforce/provider-protocol';

import { chatSystemPromptSections } from '@/lib/prompts/chat-system-prompt';
import { isReleased } from '@/lib/surface-status';

import { buildCapabilityPreamble, buildTextOnlyPreamble } from './capability-preamble';

const NOW = new Date('2026-12-09T12:00:00.000Z');
const FACTS_VERSIONS = [32, 33, 34] as const;
const select = (version: number) => ({ variants: { 'chat.system': version } });
const heading = (version: number) =>
  String(chatSystemPromptSections(version)['product_facts_heading']);
const ask = (text: string) => ({ userTexts: [text], assistantTexts: [], attachments: false });

const CONNECT_CLAIMS = ['No app can be connected', 'Connecting apps is not available here'];

describe('product facts for a caller that passes no capability set', () => {
  describe.each(FACTS_VERSIONS)('chat.system@%s', (version) => {
    it.each(['scheduled', 'slack'] as const)(
      'claims nothing about connecting on a %s run, which passes no conversation',
      (surface) => {
        const preamble = String(
          buildCapabilityPreamble({
            tools: [],
            surface,
            now: NOW,
            promptSelection: select(version),
          }),
        );
        const body = preamble.split(SYSTEM_PROMPT_CACHE_BOUNDARY)[0] ?? '';

        expect(body).toContain(heading(version));
        expect(body).toMatch(/Coming soon[^\n]*\bGmail\b/u);
        for (const claim of CONNECT_CLAIMS) expect(body).not.toContain(claim);
      },
    );

    it('claims nothing about connecting in the text-only preamble', () => {
      const preamble = buildTextOnlyPreamble({ now: NOW, promptSelection: select(version) });

      expect(preamble).toContain(heading(version));
      expect(preamble).toMatch(/Coming soon[^\n]*\bGmail\b/u);
      for (const claim of CONNECT_CLAIMS) expect(preamble).not.toContain(claim);
    });
  });
});

describe('the text-only preamble with the conversation', () => {
  it('attaches the facts after the cache boundary on a question about an app', () => {
    const preamble = buildTextOnlyPreamble({
      now: NOW,
      promptSelection: select(34),
      conversation: ask('Can you add Gmail?'),
    });
    const [body, turn] = preamble.split(SYSTEM_PROMPT_CACHE_BOUNDARY);

    expect(body).not.toContain(heading(34));
    expect(turn).toContain(heading(34));
  });

  it('leaves them off an ordinary turn', () => {
    const preamble = buildTextOnlyPreamble({
      now: NOW,
      promptSelection: select(34),
      conversation: ask('Can you check my linear algebra homework?'),
    });

    expect(preamble).not.toContain(heading(34));
  });
});

describe('the app a turn comes from', () => {
  const NOT_OUT = /coming soon|not available|not publicly released|not released/iu;
  const FOR_THOSE_USING_IT = /already using one[^\n]*help them with it/iu;
  /** Lines that call the app not out yet with no word for someone already using it (N5). */
  const toldUnavailable = (preamble: string, name: string) =>
    preamble
      .split('\n')
      .filter(
        (line) => line.includes(name) && NOT_OUT.test(line) && !FOR_THOSE_USING_IT.test(line),
      );
  const turnFrom = (surface: 'web' | 'mobile' | 'desktop', version: number, name: string) =>
    String(
      buildCapabilityPreamble({
        tools: [],
        surface,
        now: NOW,
        conversation: ask(`How do I use voice in ${name}?`),
        promptSelection: select(version),
      }),
    );

  it.each([
    ['mobile', PRODUCT_NAMES.mobile],
    ['desktop', PRODUCT_NAMES.desktop],
  ] as const)('never tells a turn from %s that its own app is unavailable', (surface, name) => {
    const preamble = turnFrom(surface, 34, name);

    expect(toldUnavailable(preamble, name)).toEqual([]);
    if (isReleased(surface)) {
      expect(preamble).toMatch(new RegExp(`^- Its apps available now: [^\\n]*${name}`, 'mu'));
    } else {
      // The release registry still lists it, in words that hold for a tester.
      expect(preamble).toMatch(
        new RegExp(`^- Its apps not publicly released yet \\(coming soon\\): [^\\n]*${name}`, 'mu'),
      );
      // The same check flags chat.system@33, whose line has no such words, so
      // it is not passing over a line it never reads.
      expect(toldUnavailable(turnFrom(surface, 33, name), name)).not.toEqual([]);
    }
  });

  it('gives the web and the desktop, which share a Settings guidance, the same text', () => {
    const name = PRODUCT_NAMES.desktop;

    expect(turnFrom('desktop', 34, name)).toBe(turnFrom('web', 34, name));
  });

  it('says the same on the text-only path, which names no surface', () => {
    const preamble = buildTextOnlyPreamble({
      now: NOW,
      promptSelection: select(34),
      artifacts: true,
      conversation: ask('Can you add Gmail? Then show me a chart of my week.'),
    });

    for (const name of [PRODUCT_NAMES.mobile, PRODUCT_NAMES.desktop]) {
      expect(toldUnavailable(preamble, name)).toEqual([]);
    }
  });
});

// WEB-CHAT-PRODUCT-FACTS-CONNECTOR-POLICY-01: the turn passes the apps this account may
// connect, so the facts name none that its workspace blocks.
describe('the apps an account may connect', () => {
  const connectLine = (preamble: string) =>
    preamble.split('\n').find((line) => line.startsWith('- Apps the user can connect now')) ?? '';
  const turn = (connectableConnectorIds?: ReadonlySet<string>) =>
    String(
      buildCapabilityPreamble({
        tools: [],
        surface: 'web',
        now: NOW,
        promptSelection: select(34),
        productCapabilities: ['canUseConnectors'],
        conversation: ask('Which apps can I connect?'),
        ...(connectableConnectorIds ? { connectableConnectorIds } : {}),
      }),
    );

  it('names only the apps the account may connect when the turn passes them', () => {
    const offered = connectLine(turn());
    expect(offered).toMatch(/\bLinear\b/u);
    expect(offered).toMatch(/\bNotion\b/u);

    const allowed = connectLine(turn(new Set(['linear'])));
    expect(allowed).toMatch(/\bLinear\b/u);
    expect(allowed).not.toMatch(/\bNotion\b/u);
  });

  it('says connecting is not available when the account may connect none', () => {
    const preamble = turn(new Set());
    expect(connectLine(preamble)).toBe('');
    expect(preamble).toContain('Connecting apps is not available here');
  });
});
