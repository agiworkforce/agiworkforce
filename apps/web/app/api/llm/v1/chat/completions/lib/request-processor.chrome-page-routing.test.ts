import { describe, expect, it } from 'vitest';

import {
  CALLER_PAGE_TOOL_NAMES,
  classifyTaskLocally,
  resolveAutoRoute,
} from '@agiworkforce/routing';
import { getRoutingSlotModel } from '@agiworkforce/types';
import { buildWebCloudAutoRoutingRequest } from '@/lib/server/managed-cloud-routing/routing-request';
import { parseChatRequest } from './__fixtures__/chat-request';
import { resolveToolAwareTaskType, routingRuntimeForTurn } from './request-processor';

const browserTools = [CALLER_PAGE_TOOL_NAMES.readPage, CALLER_PAGE_TOOL_NAMES.browserTask].map(
  (name) => ({ type: 'function' as const, function: { name, parameters: { type: 'object' } } }),
);

/** The model the server picks for a turn, the way processRequest routes it. */
function routedModel(
  surface: 'chrome' | 'web',
  text: string,
  tools = browserTools,
  { model = 'auto', flags = {} }: { model?: string; flags?: Record<string, unknown> } = {},
) {
  const request = parseChatRequest({
    model,
    messages: [{ role: 'user', content: text }],
    stream: true,
    tools,
    ...flags,
  });
  const turn = routingRuntimeForTurn(classifyTaskLocally(text, []).type, {
    surface,
    request,
    text,
  });
  const decision = resolveAutoRoute({
    ...buildWebCloudAutoRoutingRequest(model, 'max', turn.taskType),
    runtimeProfileId: turn.runtimeProfileId,
  });
  return { taskType: turn.taskType, runtimeProfileId: turn.runtimeProfileId, decision };
}

describe('Auto on a Chrome side-panel turn', () => {
  it.each([
    'On the careers page open in my tab, click the QA Lead job link.',
    'Click the Glide Pro Wireless Mouse link.',
  ])('routes the page action "%s" to the computer-use slot on the browser-task profile', (text) => {
    const { taskType, runtimeProfileId, decision } = routedModel('chrome', text);
    expect(taskType).toBe('computer-use');
    expect(runtimeProfileId).toBe('chrome/managed-browser-task');
    expect(decision.status).toBe('selected');
    if (decision.status === 'selected')
      expect(decision.modelKey).toBe(getRoutingSlotModel('computer_use_balanced'));
  });

  it('keeps a plain question on the web chat profile and off the computer-use model', () => {
    const { taskType, runtimeProfileId, decision } = routedModel(
      'chrome',
      'What is the pay range for this role?',
    );
    expect(taskType).not.toBe('computer-use');
    expect(runtimeProfileId).toBe('web/cloud-chat');
    if (decision.status === 'selected')
      expect(decision.modelKey).not.toBe(getRoutingSlotModel('computer_use_balanced'));
  });

  it.each([{ office_creation: true }, { work_mode: 'agiwork' }])(
    'runs a page action that the request makes a task (%o) on the web chat profile, so a named model is not refused',
    (flags) => {
      const named = getRoutingSlotModel('computer_use_balanced');
      const { taskType, runtimeProfileId, decision } = routedModel(
        'chrome',
        'Apply to the QA Lead role on this careers site. Fill in the form from my attached resume.',
        browserTools,
        { model: named, flags },
      );
      // Before, the browser-task profile was kept for the task and every named model was refused
      // with explicit_model_ineligible (toolDiscovery is not a feature of that profile).
      expect(taskType).toBe('agentic');
      expect(runtimeProfileId).toBe('web/cloud-chat');
      const onBrowserProfile = resolveAutoRoute({
        ...buildWebCloudAutoRoutingRequest(named, 'max', taskType),
        runtimeProfileId: 'chrome/managed-browser-task',
      });
      expect(onBrowserProfile.status).toBe('unavailable');
      expect(decision.status).toBe('selected');
      if (decision.status === 'selected') expect(decision.modelKey).toBe(named);
    },
  );

  it('leaves a web-surface turn exactly as before, browser tools or not', () => {
    const text = 'Click the Glide Pro Wireless Mouse link.';
    const web = routedModel('web', text);
    expect(web.runtimeProfileId).toBe('web/cloud-chat');
    const request = parseChatRequest({
      model: 'auto',
      messages: [{ role: 'user', content: text }],
      stream: true,
      tools: browserTools,
    });
    expect(web.taskType).toBe(
      resolveToolAwareTaskType(classifyTaskLocally(text, []).type, request),
    );
  });
});
