import type { UserInput } from '@agiworkforce/types';

/**
 * Words the person wrote themselves. The automatic check in Edit and run takes a permission only
 * from text marked this way, so text from a file, a tool, a project or this extension never is.
 */
export function typedTextInput(text: string): UserInput {
  return { type: 'text', text, text_elements: [], typed: true };
}
