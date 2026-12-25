import { describe, expect, it } from 'vitest';
import { getRoutingSlotModel, resolveModelFamilySlot } from '@agiworkforce/types';

import { retargetToolsToProvider } from './managed-failover';

const functionTool = {
  type: 'function',
  function: { name: 'create_office_file', parameters: { type: 'object' } },
};
const anthropicSearch = {
  type: 'web_search_20260209',
  name: 'web_search',
  allowed_callers: ['direct'],
  max_uses: 3,
};
const anthropicFetch = {
  type: 'web_fetch_20260209',
  name: 'web_fetch',
  allowed_callers: ['direct'],
};

describe('retargetToolsToProvider', () => {
  it('rebuilds a native search for the new provider and keeps function tools', () => {
    const tools = retargetToolsToProvider(
      [functionTool, anthropicSearch],
      'anthropic',
      'openai',
      resolveModelFamilySlot('openai/gpt-balanced'),
    );
    expect(tools).toContainEqual(functionTool);
    expect(tools).toContainEqual({ type: 'web_search' });
    expect(JSON.stringify(tools)).not.toContain('web_search_20260209');
  });

  it('turns an Anthropic native fetch into a function tool elsewhere', () => {
    const tools = retargetToolsToProvider(
      [functionTool, anthropicFetch],
      'anthropic',
      'google',
      resolveModelFamilySlot('google/gemini-flash'),
    );
    expect(JSON.stringify(tools)).not.toContain('web_fetch_20260209');
    expect(
      tools?.every((tool) => typeof tool === 'object' && tool !== null && 'function' in tool),
    ).toBe(true);
    expect(tools?.length).toBe(2);
  });

  it('drops native tools a gateway provider cannot take', () => {
    const tools = retargetToolsToProvider(
      [functionTool, anthropicSearch],
      'anthropic',
      'vercel_gateway',
      resolveModelFamilySlot('moonshot/kimi'),
    );
    expect(tools).toEqual([functionTool]);
  });

  it('leaves the tools alone on the same provider', () => {
    const tools = [functionTool, anthropicSearch];
    expect(
      retargetToolsToProvider(
        tools,
        'anthropic',
        'Anthropic',
        getRoutingSlotModel('fast_anthropic'),
      ),
    ).toBe(tools);
  });
});
