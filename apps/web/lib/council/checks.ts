import type { CouncilCheck } from '@agiworkforce/cloud-contracts';

import { checkSum } from './calculate';
import type { DecisionReply } from './parse';
import { councilSources, type CouncilState } from './state';

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`\]}]+/giu;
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

/** An address without the punctuation of the sentence or link around it. */
function withoutTail(address: string): string {
  let url = address;
  for (;;) {
    const trimmed = url.replace(/[.,;:!?*_|]+$/u, '');
    const opened = (trimmed.match(/\(/gu) ?? []).length;
    const closed = (trimmed.match(/\)/gu) ?? []).length;
    const next = trimmed.endsWith(')') && closed > opened ? trimmed.slice(0, -1) : trimmed;
    if (next === url) return url;
    url = next;
  }
}

export function addressesIn(text: string): string[] {
  return [...new Set((text.match(URL_IN_TEXT) ?? []).map(withoutTail))];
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
  state: Pick<CouncilState, 'answer' | 'objective' | 'contextText' | 'tasks'>,
  decision: DecisionReply | null,
): CouncilCheck[] {
  const answer = state.answer ?? '';
  const sums = (decision?.calculations ?? []).map((entry): CouncilCheck => {
    const check = checkSum(entry.expression, entry.result);
    if (check.result === 'not_checked') {
      return {
        claim: entry.claim,
        method: 'calculation',
        result: 'not_checked',
        detail: `"${entry.expression}" could not be worked out.`,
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

  const given = new Set(
    [...addressesIn(state.objective), ...addressesIn(state.contextText)].flatMap(
      (address) => sourceKey(address) ?? [],
    ),
  );
  const opened = new Set(councilSources(state).flatMap((source) => sourceKey(source.url) ?? []));
  const sources = linksIn(answer)
    .slice(0, MAX_SOURCE_CHECKS)
    .flatMap((address): CouncilCheck[] => {
      const key = sourceKey(address);
      if (key === null || given.has(key)) return [];
      return [
        opened.has(key)
          ? {
              claim: address,
              method: 'source',
              result: 'passed',
              detail: 'The council opened this source.',
            }
          : {
              claim: address,
              method: 'source',
              result: 'failed',
              detail: 'Nobody in the council opened this address.',
            },
      ];
    });
  return [...sums, ...sources];
}
