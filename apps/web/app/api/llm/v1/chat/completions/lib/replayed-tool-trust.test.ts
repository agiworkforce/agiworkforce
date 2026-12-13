import { describe, expect, it } from 'vitest';
import { PER_CALL_OUTSIDE_CONTENT_TOOL_NAMES } from '@agiworkforce/cloud-contracts';
import { SKILL_TOOL_NAME } from '@agiworkforce/skills';

import { SEARCH_MEMORY_TOOL_NAME } from '@/lib/server/tools/memory-tools';
import {
  replayedToolResultMayHoldOutsideContent,
  resolveToolMetadata,
  toolAcceptsUntrustedContent,
} from './tool-metadata';

describe('tools whose outside content is decided per call', () => {
  it('names the skill and memory search tools by their own constants', () => {
    expect([...PER_CALL_OUTSIDE_CONTENT_TOOL_NAMES].sort()).toEqual(
      [SEARCH_MEMORY_TOOL_NAME, SKILL_TOOL_NAME].sort(),
    );
  });

  it('are declared platform tools whose live result decides, and count in full on replay', () => {
    for (const name of PER_CALL_OUTSIDE_CONTENT_TOOL_NAMES) {
      expect(resolveToolMetadata(name).declared).toBe(true);
      expect(toolAcceptsUntrustedContent(name)).toBe(false);
      expect(replayedToolResultMayHoldOutsideContent(name)).toBe(true);
    }
    expect(replayedToolResultMayHoldOutsideContent('search_maps')).toBe(false);
    expect(replayedToolResultMayHoldOutsideContent('web_search')).toBe(true);
  });

  it('counts a caller-run browser command on replay, though its live result is decided by the caller', () => {
    expect(toolAcceptsUntrustedContent('browser_navigate')).toBe(false);
    expect(replayedToolResultMayHoldOutsideContent('browser_navigate')).toBe(true);
    expect(replayedToolResultMayHoldOutsideContent('browser_open_tab')).toBe(true);
  });
});
