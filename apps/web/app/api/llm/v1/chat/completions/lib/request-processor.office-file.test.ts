import { describe, expect, it } from 'vitest';

import { parseChatRequest } from './__fixtures__/chat-request';
import { SKILL_TOOL_NAME } from '@agiworkforce/skills';

import {
  applyManagedOfficeFileCreation,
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
        textFilesOnly: false,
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
