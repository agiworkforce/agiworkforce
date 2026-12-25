import type { z } from 'zod';
import { createError } from '@/lib/errors';
import { validationIssueMessage } from '@/lib/validation-message';

export function parseProjectRequest<T>(
  schema: z.ZodType<T>,
  input: unknown,
  refusal = 'Invalid project request',
): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;

  throw createError.validation(validationIssueMessage(parsed.error.issues[0], refusal), {
    issues: parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  });
}
