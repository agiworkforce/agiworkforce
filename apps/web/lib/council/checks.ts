import type { CouncilCheck } from '@agiworkforce/cloud-contracts';

import { checkSum } from './calculate';
import type { DecisionReply } from './parse';
import { councilSources, type CouncilState } from './state';

/** The target of a markdown link, up to the parenthesis that closes the link. */
const LINK_TARGET = /(?<=\]\(\s*<?)https?:\/\/(?:[^\s<>()]|\((?:[^\s<>()]|\([^\s<>()]*\))*\))+/u;
/** An address in running text, which the punctuation of any language ends. */
const BARE_ADDRESS =
  /https?:\/\/(?:[^\s<>()"'`\]}|。、，．！？；：（）「」『』【】〔〕〈〉《》｛｝［］।॥،؛؟۔\u2012-\u2015…“”„‘’‚«»‹›]|\((?:[^\s<>()]|\([^\s<>()]*\))*\))+/u;
const ADDRESS = new RegExp(`(${LINK_TARGET.source})|${BARE_ADDRESS.source}`, 'giu');
/** Code and markup name addresses that are not sources: a namespace, a local server, an endpoint. */
const CODE = /(`{3,}|~{3,})[\s\S]*?(?:\1|$)|`[^`\n]*`/gu;
const MARKUP = /<(?!https?:\/\/)[a-z!/][^>]*>/giu;
const NOT_PUBLIC =
  /^(?:localhost|.*\.(?:localhost|local|test|invalid|internal)|(?:www\.)?example\.(?:com|org|net)|.*\.example\.(?:com|org|net)|0\.0\.0\.0|127\..*|10\..*|192\.168\..*|172\.(?:1[6-9]|2\d|3[01])\..*|\[.*\])$/iu;
const MAX_SOURCE_CHECKS = 20;

/** One address in one spelling, so a trailing slash or a tracking tag does not make a source look unread. */
export function sourceKey(address: string): string | null {
  try {
    const url = new URL(withoutTail(address));
    const path = decoded(url.pathname).replace(/\/+$/u, '');
    const query = [...url.searchParams]
      .filter(([name]) => !/^(?:utm_|ref$|fbclid$|gclid$)/iu.test(name))
      .map(([name, value]) => `${name}=${value}`)
      .sort()
      .join('&');
    return `${url.hostname.replace(/^www\./iu, '').toLowerCase()}${path}${query ? `?${query}` : ''}`;
  } catch {
    return null;
  }
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** An address without the punctuation of the sentence after it. */
function withoutTail(address: string): string {
  return address.replace(/[.,;:!?*_|]+$/u, '');
}

export function addressesIn(text: string): string[] {
  const found = [...text.matchAll(ADDRESS)].map(([bare, link]) => link ?? withoutTail(bare));
  return [...new Set(found)];
}

/**
 * The keys an address may have. Chinese or Korean text can follow one without a
 * space, so it is also read up to where its own letters end.
 */
function keysOf(address: string): string[] {
  const own = /^[\x21-\x7e]*\w(?=\P{ASCII})/u.exec(address);
  return [address, ...(own ?? [])].flatMap((reading) => sourceKey(reading) ?? []);
}

/** The addresses an answer gives its reader as sources or links. */
export function linksIn(answer: string): string[] {
  return addressesIn(answer.replace(CODE, ' ').replace(MARKUP, ' ')).filter((address) => {
    try {
      return !NOT_PUBLIC.test(new URL(address).hostname);
    } catch {
      return false;
    }
  });
}

/**
 * The checks that need no model: sums are worked out again, and every address in
 * the answer is compared with what the council opened or the person gave.
 */
export function runDeterministicChecks(
  state: Pick<
    CouncilState,
    'answer' | 'objective' | 'instructionsText' | 'contextText' | 'tasks' | 'messages'
  >,
  decision: DecisionReply | null,
): CouncilCheck[] {
  const answer = state.answer ?? '';
  const sums = (decision?.calculations ?? []).map((entry): CouncilCheck => {
    const check = checkSum(entry.expression, entry.result, entry.claim);
    if (check.result === 'not_checked') {
      return {
        claim: entry.claim,
        method: 'calculation',
        result: 'not_checked',
        detail: `"${entry.expression}" could not be compared with "${entry.result}".`,
      };
    }
    const value = Number(check.value.toPrecision(12)).toLocaleString('en-US', {
      maximumFractionDigits: 6,
    });
    return {
      claim: entry.claim,
      method: 'calculation',
      result: check.result,
      detail:
        check.result === 'passed'
          ? `${entry.expression} = ${value}`
          : `${entry.expression} = ${value}, not ${entry.result}`,
    };
  });

  const said = state.messages.filter((message) => message.author === 'person');
  const given = new Set(
    [
      state.objective,
      state.instructionsText,
      state.contextText,
      ...said.map((message) => message.body),
    ]
      .flatMap(addressesIn)
      .flatMap(keysOf),
  );
  const listed = councilSources(state);
  const found = new Set(listed.flatMap((source) => sourceKey(source.url) ?? []));
  const opened = new Set(
    listed.flatMap((source) => (source.opened === false ? [] : (sourceKey(source.url) ?? []))),
  );
  const sources = linksIn(answer)
    .slice(0, MAX_SOURCE_CHECKS)
    .flatMap((address): CouncilCheck[] => {
      const keys = keysOf(address);
      if (keys.length === 0 || keys.some((key) => given.has(key))) return [];
      const [result, detail] = keys.some((key) => opened.has(key))
        ? (['passed', 'The council opened this source.'] as const)
        : keys.some((key) => found.has(key))
          ? (['not_checked', 'Found by a search, not opened.'] as const)
          : (['failed', 'Nobody in the council opened this address.'] as const);
      return [{ claim: address, method: 'source', result, detail }];
    });
  return [...sums, ...sources];
}
