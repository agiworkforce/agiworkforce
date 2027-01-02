import { describe, expect, it } from 'vitest';

import { parseChatRequest } from './__fixtures__/chat-request';
import { SKILL_TOOL_NAME } from '@agiworkforce/skills';

import {
  applyImplicitManagedToolIntent,
  applyManagedOfficeFileCreation,
  continuesOfficeFileWork,
  withDiscoverableOfficeFileTool,
} from './request-processor';

describe('managed Office file request enrichment', () => {
  it('accepts the logical client flag and injects the server-owned tool once', () => {
    const request = parseChatRequest({
      model: 'test-model',
      messages: [{ role: 'user', content: 'Create a PowerPoint release plan.' }],
      stream: true,
      office_creation: true,
      tools: [
        {
          type: 'function',
          function: { name: 'create_office_file', description: 'untrusted', parameters: {} },
        },
      ],
    });

    applyManagedOfficeFileCreation(request);

    expect(request.tools).toHaveLength(1);
    expect(request.tools?.[0]?.function.name).toBe('create_office_file');
    expect(request.tools?.[0]?.function.description).not.toBe('untrusted');
  });

  it('does not add the tool when file creation was not selected', () => {
    const request = parseChatRequest({
      model: 'test-model',
      messages: [{ role: 'user', content: 'Hello.' }],
      stream: true,
    });

    applyManagedOfficeFileCreation(request);

    expect(request.tools).toBeUndefined();
  });
});

describe('an office tool a skill adds to the turn', () => {
  it('lists the files made earlier in this chat as edit sources', () => {
    const { tools, added } = withDiscoverableOfficeFileTool(
      { stream: true },
      [{ type: 'function', function: { name: SKILL_TOOL_NAME } }],
      {
        skillNeedsOfficeFileTool: true,
        toolsCapable: true,
        attachments: [],
        earlierFiles: [
          {
            id: 'f',
            filename: 'primes-note.docx',
            sha256: 'a'.repeat(64),
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
        ],
      },
    );

    expect(added).toBe(true);
    const office = tools?.at(-1) as { function: { description: string } };
    expect(office.function.description).toContain('primes-note.docx');
  });
});

describe('a follow-up that changes a file this chat just made', () => {
  const budgetPrompt =
    'Create an Excel budget tracker for January to June with rows for salary, rent, groceries, transport and savings, monthly totals calculated with formulas, and a line chart of the monthly net balance.';
  const followUp =
    'Add a July column with the same values as June and update the totals and the chart.';

  function thread(previous: Record<string, unknown>[], last = followUp) {
    const messages = [
      { role: 'user', content: budgetPrompt },
      ...previous,
      { role: 'user', content: last },
    ];
    return { messages, lastUserIndex: messages.length - 1 };
  }

  const madeFile = [
    {
      role: 'assistant',
      content: '',
      tool_calls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'create_office_file', arguments: '{"format":"xlsx"}' },
        },
      ],
    },
    { role: 'tool', tool_call_id: 'call_1', content: '{"ok":true}' },
    { role: 'assistant', content: 'Your budget tracker is ready.' },
  ];

  it('offers the file tool after a turn that called it, with office_creation left unset', () => {
    const { messages, lastUserIndex } = thread(madeFile);
    const request = parseChatRequest({ model: 'test-model', messages, stream: true });

    applyImplicitManagedToolIntent(request, {
      prompt: followUp,
      taskType: 'general',
      planTier: 'premium',
    });
    // The follow-up names no file, so the wording alone does not ask for one.
    expect(request.office_creation).toBeUndefined();
    expect(continuesOfficeFileWork(request.messages, lastUserIndex, followUp)).toBe(true);

    applyManagedOfficeFileCreation(request, [], { continuingFileWork: true });
    expect(request.tools?.map((tool) => tool.function.name)).toEqual(['create_office_file']);
    expect(request.office_creation).toBeUndefined();
  });

  it('recognises the earlier file from the reply text or the earlier request alone', () => {
    const named = thread([{ role: 'assistant', content: 'I made budget-tracker.xlsx for you.' }]);
    expect(
      continuesOfficeFileWork(parseMessages(named.messages), named.lastUserIndex, followUp),
    ).toBe(true);
    // The first attempt failed and named no file: the request itself still counts.
    const failed = thread([{ role: 'assistant', content: 'The tool failed.' }]);
    expect(
      continuesOfficeFileWork(parseMessages(failed.messages), failed.lastUserIndex, followUp),
    ).toBe(true);
  });

  it('does not take file names in our own system text for file work of the chat', () => {
    const messages = parseMessages([
      { role: 'system', content: 'Use the skill to write a Word (.docx) document.' },
      { role: 'user', content: 'Which holidays are this month?' },
      { role: 'assistant', content: 'New Year.' },
      { role: 'user', content: followUp },
    ]);
    expect(continuesOfficeFileWork(messages, messages.length - 1, followUp)).toBe(false);
  });

  it.each(['Translate my doc into Spanish.', 'Shorten budget-tracker.', 'Simplify the notes.'])(
    'offers it for every word that asks for a change: %s',
    (asked) => {
      const { messages, lastUserIndex } = thread(madeFile, asked);
      expect(continuesOfficeFileWork(parseMessages(messages), lastUserIndex, asked)).toBe(true);
    },
  );

  it('does not offer it without an edit verb or without file work in the turns before', () => {
    const asked = 'Why is June lower than May?';
    const question = thread(madeFile, asked);
    expect(
      continuesOfficeFileWork(parseMessages(question.messages), question.lastUserIndex, asked),
    ).toBe(false);

    const plain = [
      { role: 'user', content: 'Tell me about budgeting.' },
      { role: 'assistant', content: 'Budgeting is planning spending.' },
      { role: 'user', content: 'Add an example.' },
    ];
    expect(continuesOfficeFileWork(parseMessages(plain), 2, 'Add an example.')).toBe(false);
  });
});

function parseMessages(messages: Record<string, unknown>[]) {
  return parseChatRequest({ model: 'test-model', messages, stream: true }).messages;
}
