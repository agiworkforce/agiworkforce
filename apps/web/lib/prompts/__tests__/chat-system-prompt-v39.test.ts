import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSections,
  serializeChatSystemPrompt,
} from '../chat-system-prompt';
import {
  assembleChatSystemPrompt,
  type ChatSetup,
  type ChatTurnState,
} from '../chat-system-prompt-assembly';
import { productFactValues } from '../product-facts';
import { promptReleaseChannel } from '../prompt-release';

const v38 = chatSystemPromptSections(38);
const v39 = chatSystemPromptSections(39);
const CONNECTOR_READS = String(v39['connector_reads']);
const NOW = { utc: '2026-12-20T12:00:00.000Z' };

// The request seen answered from the mail search preview on 2026-12-20.
const OBSERVED =
  'Find the email with the subject "AGI connector demo" in my Gmail and tell me what it says.';

// Memory, past chats and projects off, so no chat-state need carries the setup
// block and masks where the line is placed.
function chatSetup(connectors: ChatSetup['connectors']): ChatSetup {
  return {
    savedChat: true,
    temporaryChat: false,
    memory: 'off',
    pastChats: false,
    project: 'none',
    projectChats: false,
    personalization: 'none',
    toolsSupported: true,
    connectors,
    skills: 'off',
  };
}

function turn(
  connectors: ChatSetup['connectors'] | null,
  text = OBSERVED,
  toolNames: readonly string[] = ['web_search'],
): ChatTurnState {
  return {
    toolNames,
    settingsGuidance: 'web',
    ...(connectors === null
      ? {}
      : {
          setup: {
            chat: chatSetup(connectors),
            tools: { memoryTools: false, fileSearchTools: false },
            temporaryChatRetentionDays: 30,
          },
        }),
    conversation: { userTexts: [text], assistantTexts: [], attachments: false },
  };
}

function assemble(sections: Readonly<Record<string, string>>, state: ChatTurnState) {
  return assembleChatSystemPrompt(sections, state, NOW);
}

describe('chat.system@39', () => {
  it('enters on internal, so the pin and customer traffic stay where they are', () => {
    expect(promptReleaseChannel('chat.system', 39)).toBe('internal');
    expect(CHAT_SYSTEM_PROMPT_PINNED_VERSION).toBe(26);
  });

  it('is v38 with only connector_reads added', () => {
    expect(v38['connector_reads']).toBeUndefined();
    const rest = Object.fromEntries(
      Object.entries(v39).filter(([key]) => key !== 'connector_reads'),
    );
    expect(serializeChatSystemPrompt(rest)).toBe(serializeChatSystemPrompt(v38));
  });

  it('leaves every earlier version, the pinned one included, rendering exactly as before', () => {
    for (const { version, sections } of CHAT_SYSTEM_PROMPT_VERSIONS) {
      if (version >= 39) continue;
      expect(sections['connector_reads'], `v${version}`).toBeUndefined();
    }
    const pinned = chatSystemPromptSections(CHAT_SYSTEM_PROMPT_PINNED_VERSION);
    const on = assemble(pinned, turn('on'));
    const off = assemble(pinned, turn('off'));
    expect(on.body).not.toContain("A connected app's search returns");
    expect(off.body).not.toContain("A connected app's search returns");
  });

  it('tells the model to read the item before saying what it says, and when a preview is enough', () => {
    expect(CONNECTOR_READS).toContain('previews, not their content');
    expect(CONNECTOR_READS).toContain('what an email, message, document, file or event says');
    expect(CONNECTOR_READS).toContain('summarized or quoted');
    expect(CONNECTOR_READS).toContain('read tool before answering');
    expect(CONNECTOR_READS).toContain('loading that tool from the directory first');
    expect(CONNECTOR_READS).toContain('just wants items found, listed or counted');
    expect(CONNECTOR_READS).toContain('or when the app has no read tool');
    expect(CONNECTOR_READS).toContain('say you saw only a preview');
  });

  it('names no app, vendor or tool, so it holds for any connector with a search and a read', () => {
    const { connectorNames = [] } = productFactValues({
      settingsGuidance: 'web',
      connectorAccess: 'granted',
    });
    expect(connectorNames.length).toBeGreaterThan(0);
    for (const name of [...connectorNames, 'Gmail', 'Google', 'Outlook', 'Microsoft', 'Drive']) {
      expect(new RegExp(`\\b${name}\\b`, 'iu').test(CONNECTOR_READS), name).toBe(false);
    }
    // A tool identifier such as search_threads, get_message or mcp__gmail__get_thread.
    expect(CONNECTOR_READS).not.toMatch(/\b\w+_\w+\b/u);
    expect(CONNECTOR_READS).not.toMatch(/\bthreads?\b/iu);
  });

  it('says nothing that waives the approval a read tool asks for', () => {
    expect(CONNECTOR_READS).not.toMatch(/approv|permission|without asking|confirm/iu);
  });

  it('is in the cached body on the observed request when connected apps are on', () => {
    const out = assemble(v39, turn('on'));
    expect(out.body).toContain(CONNECTOR_READS);
    expect(out.guidance).not.toContain(CONNECTOR_READS);
  });

  it('is sent on a turn that is offered only the connector directory', () => {
    const out = assemble(v39, turn('on', OBSERVED, ['load_connector_tools']));
    expect(out.body).toContain(CONNECTOR_READS);
  });

  // Connector tools join the turn after the prompt is built, so the chat's
  // connectors switch decides, not the tools listed here: a chat with
  // connected apps on carries the line even when no tool is listed yet.
  it('follows the connectors switch, not the tools offered when the prompt is built', () => {
    const out = assemble(v39, turn('on', OBSERVED, []));
    expect(out.body).toContain(CONNECTOR_READS);
  });

  it.each(['off', 'unavailable', 'locked_down'] as const)(
    'is absent when connected apps are %s for the chat',
    (connectors) => {
      const out = assemble(v39, turn(connectors));
      expect(`${out.body}\n${out.guidance}`).not.toContain(CONNECTOR_READS);
    },
  );

  it('is absent from a turn with no chat setup and no tools', () => {
    const out = assemble(v39, turn(null, OBSERVED, []));
    expect(`${out.body}\n${out.guidance}`).not.toContain(CONNECTOR_READS);
  });

  it('keeps the cached body identical whatever the request asks', () => {
    const find = assemble(v39, turn('on', 'Find the emails from Sam last week.'));
    const read = assemble(v39, turn('on', OBSERVED));
    const other = assemble(v39, turn('on', 'Write a haiku about rain.'));
    expect(read.body).toContain(CONNECTOR_READS);
    expect(find.body).toBe(read.body);
    expect(other.body).toContain(CONNECTOR_READS);
  });
});
