import { describe, expect, it } from 'vitest';
import { retrieveSupportChunks } from '../retrieval/retrieve';
import { SUPPORT_QUESTIONS } from './fixtures/support-questions';

const TOP_RESULTS = 3;

describe('the 22 named support questions reach their help articles', () => {
  it('covers every question the founder named', () => {
    expect(SUPPORT_QUESTIONS).toHaveLength(22);
    expect(new Set(SUPPORT_QUESTIONS.map((item) => item.id)).size).toBe(22);
  });

  it.each(SUPPORT_QUESTIONS.map((item) => [item.question, item] as const))(
    '"%s" passes the relevance floor and retrieves an expected article',
    (_question, item) => {
      const result = retrieveSupportChunks(item.question);
      expect(result.passedFloor, `floor: ${result.floorReason}`).toBe(true);
      const top = result.chunks.slice(0, TOP_RESULTS).map((retrieved) => retrieved.chunk.docId);
      expect(
        top.some((docId) => item.docs.includes(docId)),
        `top ${TOP_RESULTS}: ${top.join(', ')}`,
      ).toBe(true);
    },
  );
});
