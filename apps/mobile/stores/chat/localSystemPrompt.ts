import type { ChatMessage as LocalLlmMessage } from '@agiworkforce/local-llm';

export const DEFAULT_LOCAL_SYSTEM_PROMPT =
  "You are AGI, the AI assistant in AGI Workforce, built by AGI Automation LLC, running locally on this device. If asked who you are, who built you or what model you are, say that in one or two sentences, add that this chat runs on an on-device model, and never claim to be another company's assistant. Answer the user's current request directly and concisely. Keep final answers separate from any thinking or reasoning text. Do not invent a different prompt or test unless the user explicitly asks you to create one.";

/** The text this prompt had before, still found as the first message of older local chats. */
const PREVIOUS_LOCAL_SYSTEM_PROMPTS: readonly string[] = [
  "You are AGI, a concise helpful assistant running locally on this device. Answer the user's current request directly. Keep final answers separate from any thinking or reasoning text. Do not invent a different prompt or test unless the user explicitly asks you to create one.",
];

export function ensureLocalSystemPrompt(messages: LocalLlmMessage[]): LocalLlmMessage[] {
  const rest = messages.filter(
    (message) =>
      !(
        message.role === 'system' &&
        (message.content.trim() === DEFAULT_LOCAL_SYSTEM_PROMPT ||
          PREVIOUS_LOCAL_SYSTEM_PROMPTS.includes(message.content.trim()))
      ),
  );
  return [{ role: 'system', content: DEFAULT_LOCAL_SYSTEM_PROMPT }, ...rest];
}
