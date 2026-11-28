import { describe, expect, it } from 'vitest';

import { parseChatRequest } from './__fixtures__/chat-request';
import {
  applyImplicitManagedToolIntent,
  applyManagedOfficeFileCreation,
} from './request-processor';

function officeRequest(content: string) {
  return parseChatRequest({
    model: 'test-model',
    messages: [{ role: 'user', content }],
    stream: true,
    office_creation: true,
  });
}

function formatsOffered(request: ReturnType<typeof officeRequest>): string[] {
  const parameters = request.tools?.[0]?.function.parameters as {
    properties: { format: { enum: string[] } };
  };
  return parameters.properties.format.enum;
}

describe('text file tool exposure by plan', () => {
  it('offers only txt, md and csv on the Free plan', () => {
    const request = officeRequest('Make me a summary file.');
    applyManagedOfficeFileCreation(request, [], { textFilesOnly: true });
    expect(request.tools).toHaveLength(1);
    expect(request.tools?.[0]?.function.name).toBe('create_office_file');
    expect(formatsOffered(request)).toEqual(['txt', 'md', 'csv']);
  });

  it('offers the Office formats, not the text-only ones, on a paid plan', () => {
    const request = officeRequest('Make me a summary file.');
    applyManagedOfficeFileCreation(request, []);
    expect(formatsOffered(request)).toEqual(['docx', 'pptx', 'xlsx', 'pdf', 'csv']);
  });
});

describe('implicit file intent', () => {
  const context = { taskType: 'general' as const, planTier: 'free' };

  it.each([
    'Make me a summary file',
    'Save the notes as notes.md',
    'Write a downloadable text file with the checklist',
  ])('asks for the file tool on "%s"', (prompt) => {
    const request = officeRequest(prompt);
    delete request.office_creation;
    applyImplicitManagedToolIntent(request, { ...context, prompt });
    expect(request.office_creation).toBe(true);
  });

  it('leaves an ordinary answer alone', () => {
    const prompt = 'Summarise this in three bullets';
    const request = officeRequest(prompt);
    delete request.office_creation;
    applyImplicitManagedToolIntent(request, { ...context, prompt });
    expect(request.office_creation).toBeUndefined();
  });
});
