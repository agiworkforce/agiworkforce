import { describe, expect, it } from 'vitest';
import { getModelsForProvider, type ProviderMessage, type TextBlock } from '@agiworkforce/types';
import { formatTurnContextAfterToolResults } from '@agiworkforce/provider-protocol';

import { translateChatRequest } from '../translate';

const anthropic = getModelsForProvider('anthropic');
const TAKES_SYSTEM_MESSAGES = anthropic.find((model) => model.cachePolicy?.effortUpdates === true);
const WITHOUT_THE_FACT = anthropic.find((model) => model.cachePolicy?.effortUpdates !== true);
if (!TAKES_SYSTEM_MESSAGES) throw new Error('The catalog must hold a model with effort messages');

const TEXT = formatTurnContextAfterToolResults('The time is X.');
const CONTEXT: TextBlock = { type: 'text', text: TEXT, turnContext: true };
const AS_SYSTEM = { role: 'system', content: [{ type: 'text', text: TEXT }] };
const AS_USER = { role: 'user', content: [{ type: 'text', text: TEXT }] };

const user = (content: ProviderMessage['content']): ProviderMessage => ({ role: 'user', content });
const LOOP: ProviderMessage[] = [
  user('Change the comment.'),
  { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'edit', input: {} }] },
  user([{ type: 'tool_result', toolUseId: 't1', content: 'Edited.' }]),
];

function translated(messages: ProviderMessage[], model: string, firstPartyHost: boolean) {
  return translateChatRequest(
    { model, messages, tools: [{ name: 'edit', description: '', inputSchema: {} }] },
    { firstPartyHost },
  ).messages;
}

describe('turn context after tool results', () => {
  const claude = (messages: ProviderMessage[]) =>
    translated(messages, TAKES_SYSTEM_MESSAGES.id, true);

  it('is a system message at the end and before a reply', () => {
    expect(claude([...LOOP, user([CONTEXT])]).at(-1)).toEqual(AS_SYSTEM);
    expect(
      claude([...LOOP, user([CONTEXT]), { role: 'assistant', content: 'done' }, user('Thanks')])[3],
    ).toEqual(AS_SYSTEM);
  });

  it('stays a user message where the API takes no system message', () => {
    expect(claude([...LOOP, user([CONTEXT]), user('And the changelog.')])[3]).toEqual(AS_USER);
    expect(claude([user('Hi'), { role: 'assistant', content: 'Hi' }, user([CONTEXT])])[2]).toEqual(
      AS_USER,
    );
  });

  it('stays a user message on another host, and on a model without the fact', () => {
    const messages = [...LOOP, user([CONTEXT])];

    expect(translated(messages, TAKES_SYSTEM_MESSAGES.id, false).at(-1)).toEqual(AS_USER);
    expect(translated(messages, WITHOUT_THE_FACT?.id ?? 'uncatalogued', true).at(-1)).toEqual(
      AS_USER,
    );
  });

  it('is never taken from the text alone', () => {
    expect(claude([...LOOP, user([{ type: 'text', text: TEXT }])]).at(-1)).toEqual(AS_USER);
    expect(claude([...LOOP, user(TEXT)]).at(-1)).toEqual(AS_USER);
  });
});
