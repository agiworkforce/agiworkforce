import {
  CHAT_HISTORY_TOOL_CALL_ID_MAX_LENGTH as TOOL_CALL_ID_MAX_LENGTH,
  CHAT_HISTORY_TOOL_CALL_ID_PATTERN as TOOL_CALL_ID_PATTERN,
  CHAT_HISTORY_TOOL_CALL_NAME_MAX_LENGTH as TOOL_CALL_NAME_MAX_LENGTH,
  CHAT_HISTORY_TOOL_CALL_NAME_PATTERN as TOOL_CALL_NAME_PATTERN,
  MAX_CHAT_HISTORY_TOOL_CALLS_PER_MESSAGE as MAX_TOOL_CALLS_PER_MESSAGE,
} from '@agiworkforce/cloud-contracts';
import { z } from 'zod';

export {
  MAX_TOOL_CALLS_PER_MESSAGE,
  TOOL_CALL_ID_MAX_LENGTH,
  TOOL_CALL_ID_PATTERN,
  TOOL_CALL_NAME_MAX_LENGTH,
  TOOL_CALL_NAME_PATTERN,
};
export const TOOL_CALL_ARGUMENTS_MAX_LENGTH = 65_536;

export const ToolCallResponseSchema = z.object({
  id: z.string().min(1).max(TOOL_CALL_ID_MAX_LENGTH).regex(TOOL_CALL_ID_PATTERN),
  type: z.literal('function'),
  function: z.object({
    name: z.string().min(1).max(TOOL_CALL_NAME_MAX_LENGTH).regex(TOOL_CALL_NAME_PATTERN),
    arguments: z.string().max(TOOL_CALL_ARGUMENTS_MAX_LENGTH),
  }),
});

export type ToolCallResponse = z.infer<typeof ToolCallResponseSchema>;

export const ToolCallResponseArraySchema = z
  .array(ToolCallResponseSchema)
  .max(MAX_TOOL_CALLS_PER_MESSAGE);
