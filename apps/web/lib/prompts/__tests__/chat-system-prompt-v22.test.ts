import { describe, expect, it } from 'vitest';

import {
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSection,
  chatSystemPromptSections,
} from '../chat-system-prompt';
import {
  assembleChatSystemPrompt,
  fileFormatList,
  renderChatToolInventory,
  toolPlaceholderValues,
  type ChatTurnState,
} from '../chat-system-prompt-assembly';

const CLOCK = { utc: '2026-11-28T12:00:00.000Z' };
const v22 = chatSystemPromptSections(22);

const fileTool = (formats: readonly string[]) => ({
  type: 'function',
  function: {
    name: 'create_office_file',
    parameters: { type: 'object', properties: { format: { type: 'string', enum: formats } } },
  },
});

const TEXT_TOOL = fileTool(['txt', 'md', 'csv']);
const OFFICE_TOOL = fileTool(['docx', 'pptx', 'xlsx', 'pdf', 'csv']);

const OVERVIEW_TURN: ChatTurnState = {
  toolNames: ['create_office_file'],
  productCapabilities: ['canChat', 'canUseCloudExecution'],
};

function body(state: ChatTurnState, version = 22): string {
  return assembleChatSystemPrompt(chatSystemPromptSections(version), state, CLOCK).body;
}

describe('chat.system@22 file formats', () => {
  it('names the formats the offered file tool accepts', () => {
    expect(fileFormatList(['txt', 'md', 'csv'])).toBe('.txt, .md and .csv');
    const line = (tool: unknown) =>
      renderChatToolInventory(v22, ['create_office_file'], undefined, toolPlaceholderValues([tool]))
        .split('\n')
        .find((entry) => entry.startsWith('- create_office_file'));
    expect(line(TEXT_TOOL)).toBe('- create_office_file, produce .txt, .md and .csv files');
    expect(line(OFFICE_TOOL)).toBe(
      '- create_office_file, produce .docx, .pptx, .xlsx, .pdf and .csv files',
    );
  });

  it('never claims Word, Excel, PowerPoint or PDF files on a turn that can make only text files', () => {
    const rendered = body({
      ...OVERVIEW_TURN,
      fileFormats: '.txt, .md and .csv',
      toolValues: toolPlaceholderValues([TEXT_TOOL]),
    });
    expect(rendered).toContain('create .txt, .md and .csv files when the user turns on Run code');
    expect(rendered).not.toMatch(/\.docx|\.xlsx|\.pptx|\.pdf|Word|PowerPoint|Excel/u);
  });

  it('leaves out a line whose formats are not known rather than sending a placeholder', () => {
    const rendered = body(OVERVIEW_TURN);
    expect(rendered).not.toContain('{fileFormats}');
    expect(rendered).not.toContain(
      chatSystemPromptSection(v22, 'product_capability.canUseCloudExecution'),
    );
    expect(rendered).toContain('- create_office_file\n');
  });

  it('reads a tool schema in either the function or the eval shape', () => {
    expect(
      toolPlaceholderValues([
        { name: 'create_office_file', inputSchema: { properties: { format: { enum: ['csv'] } } } },
      ]),
    ).toEqual({ create_office_file: { fileFormats: '.csv' } });
  });

  it('renders every earlier version exactly as before when a turn carries file formats', () => {
    const withFormats = {
      ...OVERVIEW_TURN,
      fileFormats: '.txt, .md and .csv',
      toolValues: toolPlaceholderValues([TEXT_TOOL]),
    };
    for (const { version } of CHAT_SYSTEM_PROMPT_VERSIONS.filter((entry) => entry.version < 22)) {
      expect(body(withFormats, version), `v${version}`).toBe(body(OVERVIEW_TURN, version));
    }
  });
});
