// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createScriptedAgentRun } from './fixtures/scripted-agent-run';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { runAgentLoop } from '../src/features/computer-use/agentLoop';

type Scripted = ReturnType<typeof createScriptedAgentRun>;

const watched = vi.fn();

beforeEach(() => {
  (run as Scripted).reset();
  watched.mockClear();
  Object.assign(run.chrome, {
    downloads: {
      onCreated: { addListener: watched, removeListener: () => undefined },
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
      search: async () => [],
    },
  });
});

describe('a gesture that crosses a page can start a download', () => {
  it.each([
    ['drag', { startX: 10, startY: 20, endX: 150, endY: 60, commits: 'none' }],
    ['swipe', { startX: 10, startY: 20, endX: 150, endY: 60, commits: 'none' }],
  ])('and a %s is watched for one, as a click is', async (tool, args) => {
    run.page('<title>Slide</title><div>From</div><div>To</div>');
    run.model([{ calls: [[tool, args]] }, { text: 'Done.' }]);
    await runAgentLoop('Slide it', 42, { onBeforeAction: async () => true });
    expect(watched).toHaveBeenCalledTimes(1);
  });
});
