import {
  RESPONSE_STOPPED_MESSAGE,
  buildStreamAnnouncement,
} from '../components/messages/stream-announcement';

export const TASK_DONE_TITLE = 'Task finished';
export const RESEARCH_DONE_TITLE = 'Your research report is ready';
export const REPLY_DONE_TITLE = 'Your reply is ready';

export interface CompletedTurn {
  research?: boolean | undefined;
  reply?:
    | {
        role: string;
        error?: boolean | undefined;
        content?: string | undefined;
        ranAsTask?: boolean | undefined;
        metadata?: unknown;
      }
    | undefined;
  conversationTitle?: string | undefined;
  untitled: string;
}

/**
 * The heading of the desktop notification for a turn that finished while the
 * app was in the background, or null when nothing worth announcing arrived. A
 * turn the person stopped did not finish, whatever text it left.
 */
export function completionNotificationTitle(turn: CompletedTurn): string | null {
  if (turn.reply && buildStreamAnnouncement(turn.reply) === RESPONSE_STOPPED_MESSAGE) return null;
  if (turn.reply?.ranAsTask) return TASK_DONE_TITLE;
  if (turn.research) return RESEARCH_DONE_TITLE;
  const answered =
    turn.reply?.role === 'assistant' && !turn.reply.error && Boolean(turn.reply.content);
  if (!answered) return null;
  return turn.conversationTitle && turn.conversationTitle !== turn.untitled
    ? turn.conversationTitle
    : REPLY_DONE_TITLE;
}

const NOTIFICATION_BODY_MAX_CHARS = 100;

/** The start of the reply, as ChatGPT and Claude show it, or null when the reply has no text. */
export function completionNotificationBody(reply: string | undefined): string | null {
  const text = (reply ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return text.length > NOTIFICATION_BODY_MAX_CHARS
    ? `${text.slice(0, NOTIFICATION_BODY_MAX_CHARS - 1).trimEnd()}…`
    : text;
}
