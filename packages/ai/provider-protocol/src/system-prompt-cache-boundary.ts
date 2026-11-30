import { normalizeStructuredPromptSection } from './lib/prompt-cache-stability';

export const SYSTEM_PROMPT_CACHE_BOUNDARY = '\n<!-- AGIWORKFORCE_CACHE_BOUNDARY -->\n';

/**
 * Inside the stable prefix: the end of the text every user is sent, ahead of
 * one user's own instructions (project, custom, conversation). A provider
 * whose cache is shared by everyone on the account (Anthropic's, per
 * workspace) marks this point so every user reads the shared part. Every other
 * reader sees the plain paragraph break it stands in for.
 */
export const SYSTEM_PROMPT_SHARED_PREFIX_BOUNDARY = '\n<!-- AGIWORKFORCE_SHARED_PREFIX_END -->\n';

function withoutSharedPrefixBoundary(text: string): string {
  return text.replaceAll(SYSTEM_PROMPT_SHARED_PREFIX_BOUNDARY, '\n\n');
}

export function stripSystemPromptCacheBoundary(text: string): string {
  return withoutSharedPrefixBoundary(text).replaceAll(SYSTEM_PROMPT_CACHE_BOUNDARY, '\n\n');
}

export function splitSystemPromptCacheBoundary(
  text: string,
): { stablePrefix: string; dynamicSuffix: string } | undefined {
  const boundaryIndex = text.indexOf(SYSTEM_PROMPT_CACHE_BOUNDARY);
  if (boundaryIndex === -1) {
    return undefined;
  }
  return {
    stablePrefix: withoutSharedPrefixBoundary(text.slice(0, boundaryIndex)).trimEnd(),
    dynamicSuffix: withoutSharedPrefixBoundary(
      text.slice(boundaryIndex + SYSTEM_PROMPT_CACHE_BOUNDARY.length),
    ).trimStart(),
  };
}

/**
 * The stable prefix in its two cacheable layers: the part every user is sent
 * and the part that is one user's own, each byte for byte what the plain split
 * would join with a paragraph break. `shared` is absent when the text marks no
 * such point.
 */
export function splitSystemPromptCacheLayers(text: string): {
  shared?: string;
  personal: string;
  dynamicSuffix: string;
} {
  const boundaryIndex = text.indexOf(SYSTEM_PROMPT_CACHE_BOUNDARY);
  const stable = boundaryIndex === -1 ? text : text.slice(0, boundaryIndex);
  const dynamicSuffix =
    boundaryIndex === -1
      ? ''
      : withoutSharedPrefixBoundary(
          text.slice(boundaryIndex + SYSTEM_PROMPT_CACHE_BOUNDARY.length),
        ).trimStart();
  const sharedIndex = stable.indexOf(SYSTEM_PROMPT_SHARED_PREFIX_BOUNDARY);
  if (sharedIndex === -1) {
    return {
      personal: boundaryIndex === -1 ? stable : stable.trimEnd(),
      dynamicSuffix,
    };
  }
  const personal = withoutSharedPrefixBoundary(
    stable.slice(sharedIndex + SYSTEM_PROMPT_SHARED_PREFIX_BOUNDARY.length),
  );
  return {
    shared: stable.slice(0, sharedIndex),
    personal: boundaryIndex === -1 ? personal : personal.trimEnd(),
    dynamicSuffix,
  };
}

export function prependSystemPromptAdditionAfterCacheBoundary(params: {
  systemPrompt: string;
  systemPromptAddition?: string;
}): string {
  const systemPromptAddition =
    typeof params.systemPromptAddition === 'string'
      ? normalizeStructuredPromptSection(params.systemPromptAddition)
      : '';
  if (!systemPromptAddition) {
    return params.systemPrompt;
  }

  const split = splitSystemPromptCacheBoundary(params.systemPrompt);
  if (!split) {
    return `${systemPromptAddition}\n\n${params.systemPrompt}`;
  }

  const dynamicSuffix = split.dynamicSuffix
    ? normalizeStructuredPromptSection(split.dynamicSuffix)
    : '';
  if (!dynamicSuffix) {
    return `${split.stablePrefix}${SYSTEM_PROMPT_CACHE_BOUNDARY}${systemPromptAddition}`;
  }

  return `${split.stablePrefix}${SYSTEM_PROMPT_CACHE_BOUNDARY}${systemPromptAddition}\n\n${dynamicSuffix}`;
}

/**
 * Joins the system messages that open a conversation with any a client sent
 * later in it. The later ones go behind the cache boundary, so the cached
 * prefix is the same bytes whether or not a later system message arrived; the
 * opening text loses trailing whitespace either way, because the split that
 * caches the prefix trims it.
 */
export function joinSystemTextsAtCacheBoundary(
  opening: readonly string[],
  later: readonly string[],
): string {
  const joinedOpening = opening.filter((text) => text.length > 0).join('\n\n');
  const hasBoundary = joinedOpening.includes(SYSTEM_PROMPT_CACHE_BOUNDARY);
  const stable = hasBoundary ? joinedOpening : joinedOpening.trimEnd();
  const tail = later.filter((text) => text.length > 0).join('\n\n');
  if (!tail) return stable;
  return hasBoundary ? `${stable}\n\n${tail}` : `${stable}${SYSTEM_PROMPT_CACHE_BOUNDARY}${tail}`;
}
