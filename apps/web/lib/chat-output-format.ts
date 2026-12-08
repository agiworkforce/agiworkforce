import {
  CHAT_OUTPUT_FORMATS,
  MANAGED_OFFICE_FILE_TOOL_NAME,
  type ChatOutputFormat,
} from '@agiworkforce/cloud-contracts';
import { isFreeBillingPlanTier } from '@agiworkforce/types';

export {
  CHAT_OUTPUT_FORMAT_LABEL,
  CHAT_OUTPUT_FORMATS,
  type ChatOutputFormat,
} from '@agiworkforce/cloud-contracts';

const CHAT_OUTPUT_FORMAT_NOUN: Readonly<Record<ChatOutputFormat, string>> = {
  docx: 'a Word document',
  pptx: 'a PowerPoint presentation',
  xlsx: 'an Excel spreadsheet',
};

export function isChatOutputFormat(value: unknown): value is ChatOutputFormat {
  return typeof value === 'string' && (CHAT_OUTPUT_FORMATS as readonly string[]).includes(value);
}

export function chatOutputFormatInstruction(
  format: ChatOutputFormat,
  options: { sandboxOffered?: boolean } = {},
): string {
  const how = options.sandboxOffered
    ? `Load the skill for .${format} files and build it in the code sandbox as that skill says, or with ${MANAGED_OFFICE_FILE_TOOL_NAME} if the skill sends you there`
    : `Create it with ${MANAGED_OFFICE_FILE_TOOL_NAME} using format ${format}`;
  return (
    `The reader chose ${CHAT_OUTPUT_FORMAT_NOUN[format]} as the output of this message. ` +
    `${how}, put the complete answer in the file, and reply in one or two sentences that name it.`
  );
}

/**
 * The plan part of the rule that limits a turn to text files. The server's
 * `textFilesOnlyTurn` and the slash menu both read it, so the menu never
 * offers a skill the turn would refuse.
 */
export function officeFormatsNeedPaidPlan(planTier: string | null | undefined): boolean {
  return isFreeBillingPlanTier(planTier?.toLowerCase());
}
