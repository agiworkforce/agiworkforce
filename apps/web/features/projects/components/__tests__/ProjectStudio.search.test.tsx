import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PROJECT_STUDIO_OUTPUTS } from '@agiworkforce/cloud-contracts';
import { hasExplicitWebSearchRequestOptOut } from '@agiworkforce/search';
import { resolveWebSearchRequirement } from '@/lib/web-search/required-search';
import { ProjectStudio, type ProjectStudioRequest } from '../ProjectStudio';

function webPrompts(): [string, string][] {
  const onCreate = vi.fn<(request: ProjectStudioRequest) => void>();
  const view = render(<ProjectStudio onCreate={onCreate} />);
  const buttons = screen.getAllByRole('button');
  for (const button of buttons) fireEvent.click(button);
  view.unmount();
  return buttons.map((button, index) => [
    button.textContent ?? '',
    onCreate.mock.calls[index]![0].prompt,
  ]);
}

const contractPrompts = PROJECT_STUDIO_OUTPUTS.map(({ label, prompt }): [string, string] => [
  label,
  prompt,
]);

describe('project studio prompts stay on the project sources', () => {
  it('covers every output', () => {
    expect(webPrompts()).toHaveLength(contractPrompts.length);
  });

  it.each([
    ['this page', webPrompts],
    ['the shared list', () => contractPrompts],
  ])('orders no web search for any prompt of %s, in chat, Work or Research', (_list, prompts) => {
    for (const [label, prompt] of prompts()) {
      for (const [agiWorkRun, researchTask] of [
        [false, false],
        [true, false],
        [false, true],
      ] as const) {
        expect(
          resolveWebSearchRequirement({
            webSearchEnabled: true,
            agiWorkRun,
            researchTask,
            userMessage: prompt,
          }),
          label,
        ).toMatchObject({ required: false });
      }
      expect(hasExplicitWebSearchRequestOptOut(prompt), label).toBe(true);
    }
  });
});
