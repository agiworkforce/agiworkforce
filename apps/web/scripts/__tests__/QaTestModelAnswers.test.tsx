import { render, screen } from '@testing-library/react';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';

import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { classifyAssistantFence } from '@agiworkforce/unified-chat/assistant-fence';
import { parseDeck } from '@agiworkforce/unified-chat/deck-model';
import { answerFormatCardType } from '@agiworkforce/unified-chat/message-format';
import { parseFlashcards, parseQuiz, studySegments } from '@agiworkforce/unified-chat/study-set';
import { extractSvgSlides } from '@agiworkforce/unified-chat/svg-gallery';
import { parseAgiWorkPlanSteps } from '@/app/api/llm/v1/chat/completions/lib/agiwork-plan';
import {
  parsePlanClarify,
  parsePlanEntries,
  parsePlanTitle,
} from '@/app/api/llm/v1/chat/completions/lib/research-loop';
import { planningDirective } from '@/app/api/llm/v1/chat/completions/lib/research-planning';
import { InlineArtifactCards } from '@/features/chat/components/artifacts/InlineArtifactCards';
import { extractArtifacts, extractCodeBlocks } from '@/features/chat/utils/artifact-detector';
import { agiWorkPlanningDirective } from '@/app/api/llm/v1/chat/completions/lib/agiwork-plan';
import { CLARIFY_TOOL_NAME, executeClarifyTool } from '@/lib/services/clarify-tool-service';
import { replyTo } from '../../../../scripts/qa/lib/model-replies.mjs';

/**
 * docs/qa promises that a cue shows a card, a drawing or a form. That holds only while
 * the product's own readers accept the text the test model sends, so they read it here.
 */

const answer = (cue: string): string => replyTo({ ask: `QA ${cue}` }).text;

const artifactsOf = (cue: string) =>
  extractArtifacts(
    answer(cue),
    { conversationId: 'c', messageId: 'm' },
    undefined,
    EXPLICIT_ARTIFACT_DERIVATION_POLICY,
  );

const fenceOf = (cue: string) => {
  const [block] = extractCodeBlocks(answer(cue));
  return classifyAssistantFence(block!.language, block!.content);
};

describe('documents the test model makes', () => {
  it('opens one document card', () => {
    expect(artifactsOf('document')).toMatchObject([{ type: 'document', title: 'Test document' }]);
  });

  it('shows three of five cards, the rest behind one button, and a download for all', () => {
    const artifacts = artifactsOf('several');
    expect(artifacts.map(({ title }) => title)).toEqual(
      ['one', 'two', 'three', 'four', 'five'].map((word) => `Test document ${word}`),
    );
    render(<InlineArtifactCards artifacts={artifacts} />);
    expect(screen.getByRole('button', { name: 'View 2 more artifacts' })).toHaveTextContent(
      '+2 more',
    );
    expect(screen.getByRole('button', { name: 'Download all' })).toBeInTheDocument();
  });

  it('is a deck of three slides', () => {
    const [deck] = artifactsOf('slides');
    expect(deck).toMatchObject({ type: 'presentation', title: 'Test slides' });
    expect(parseDeck(deck!.content).slides).toHaveLength(3);
  });

  it('is a study set with a quiz and flashcards', () => {
    const [study] = artifactsOf('study');
    expect(study).toMatchObject({ type: 'document', title: 'Test study set' });
    const blocks = studySegments(study!.content);
    const quiz = blocks.find((block) => block.kind === 'quiz') as { source: string };
    const cards = blocks.find((block) => block.kind === 'flashcards') as { source: string };
    expect(parseQuiz(quiz.source)?.questions.map(({ kind }) => kind)).toEqual([
      'multiple_choice',
      'short_answer',
    ]);
    expect(parseFlashcards(cards.source)?.cards).toHaveLength(2);
  });
});

describe('blocks inside an answer', () => {
  it('draws a chart with three bars', () => {
    expect(fenceOf('chart')).toMatchObject({
      kind: 'chart',
      chartKind: 'bar',
      title: 'Fruit sold',
      points: [
        { label: 'Apple', value: 12 },
        { label: 'Pear', value: 7 },
        { label: 'Plum', value: 3 },
      ],
    });
  });

  it('is a diagram Mermaid can read', async () => {
    const [block] = extractCodeBlocks(answer('diagram'));
    expect(block!.language).toBe('mermaid');
    await expect(mermaid.parse(block!.content)).resolves.toMatchObject({
      diagramType: expect.stringContaining('flowchart'),
    });
  });

  it('reads the email draft, the writing block, the form and the map', () => {
    expect(fenceOf('email')).toMatchObject({
      kind: 'email',
      to: 'ada@example.com',
      subject: 'Test email',
    });
    expect(fenceOf('writing')).toMatchObject({ kind: 'writing', label: 'Writing' });
    expect(fenceOf('form')).toMatchObject({
      kind: 'form',
      spec: { title: 'Test form', submit: 'Send it', send: true, fields: { length: 4 } },
    });
    const map = fenceOf('map');
    expect(map.kind === 'map' && map.stops.map(({ lat }) => lat)).toEqual([41.88, 39.77, 38.25]);
  });

  it('reads the recipe, the steps and the sum as their cards', () => {
    expect(answerFormatCardType(answer('recipe'))).toBe('recipe');
    expect(answerFormatCardType(answer('steps'))).toBe('steps');
    expect(answerFormatCardType(answer('sum'))).toBe('calculation');
  });

  it('pages through three drawings', () => {
    expect(extractSvgSlides(answer('drawings')).slides).toHaveLength(3);
  });

  it('gives the sheet as a CSV block', () => {
    const [block] = extractCodeBlocks(answer('sheet'));
    expect(block).toMatchObject({ language: 'csv', lineCount: 4 });
  });
});

describe('questions and plans', () => {
  it('asks two questions the chat accepts', () => {
    const { tool } = replyTo({ ask: 'QA question', tools: [CLARIFY_TOOL_NAME] });
    const outcome = executeClarifyTool(tool!.input, {
      toolCallId: 't',
      userMessage: 'QA question',
    });
    expect(outcome).toMatchObject({
      ok: true,
      card: { kind: 'clarify.v1', body: { questions: { length: 2 } } },
    });
  });

  it('plans a task with the words the server asks in', () => {
    const plan = replyTo({ ask: agiWorkPlanningDirective({ goal: 'x '.repeat(400) }) });
    expect(parseAgiWorkPlanSteps(plan.text)).toEqual([
      'Look at the files',
      'Make the change',
      'Check the result',
    ]);
  });

  it('plans research, and asks first when the tester wants questions', () => {
    const ask = planningDirective([], true);
    const plan = replyTo({ ask, earlier: 'Compare two pages' }).text;
    expect(parsePlanTitle(plan)).toBe('Test research');
    expect(parsePlanEntries(plan)).toHaveLength(3);
    const context = { requestId: 'r', userMessage: 'QA question' };
    expect(parsePlanClarify(plan, context)).toHaveLength(0);
    const asks = replyTo({ ask, earlier: 'QA question about two pages' }).text;
    expect(parsePlanClarify(asks, context)).toHaveLength(2);
  });
});
