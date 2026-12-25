import type { z } from 'zod';

type ValidationIssue = z.core.$ZodIssue;

function fieldLabel(path: ValidationIssue['path']): string {
  const field = path.findLast((segment) => typeof segment === 'string');
  return typeof field === 'string'
    ? field
        .replace(/([a-z\d])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .toLowerCase()
    : 'text';
}

/**
 * The refusal for one invalid field. A text of the wrong length is something a
 * person typed, so it reads as a sentence. Every other issue is a client's
 * mistake and keeps the wire name of the field for whoever writes that client.
 */
export function validationIssueMessage(
  issue: ValidationIssue | undefined,
  fallback: string,
): string {
  if (!issue) return fallback;
  if (issue.code === 'too_big' && issue.origin === 'string') {
    return `The ${fieldLabel(issue.path)} is too long. Use ${issue.maximum} characters or fewer.`;
  }
  if (issue.code === 'too_small' && issue.origin === 'string') {
    return `Enter the ${fieldLabel(issue.path)}.`;
  }
  return `${issue.path.join('.') || 'body'}: ${issue.message}`;
}
