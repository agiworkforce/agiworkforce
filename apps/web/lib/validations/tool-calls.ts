import { z } from 'zod';

export const TOOL_CALL_ID_MAX_LENGTH = 128;
export const TOOL_CALL_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const TOOL_CALL_NAME_MAX_LENGTH = 64;
export const TOOL_CALL_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
export const TOOL_CALL_ARGUMENTS_MAX_LENGTH = 65_536;
export const MAX_TOOL_CALLS_PER_MESSAGE = 32;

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
