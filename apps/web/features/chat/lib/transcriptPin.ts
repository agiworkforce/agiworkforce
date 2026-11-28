export type TranscriptScroll = 'pin-question' | 'follow-bottom' | 'stay';

export interface TranscriptScrollInput {
  freshUserTurn: boolean;
  questionPinned: boolean;
  userScrolledUp: boolean;
}

export function nextTranscriptScroll({
  freshUserTurn,
  questionPinned,
  userScrolledUp,
}: TranscriptScrollInput): TranscriptScroll {
  if (freshUserTurn) return 'pin-question';
  if (userScrolledUp) return 'stay';
  return questionPinned ? 'pin-question' : 'follow-bottom';
}

export interface LatestTurnReserveInput {
  viewportHeight: number;
  questionRowHeight: number;
  footerRowHeight: number;
  questionIsLastRow: boolean;
}

export function latestTurnMinHeight({
  viewportHeight,
  questionRowHeight,
  footerRowHeight,
  questionIsLastRow,
}: LatestTurnReserveInput): number {
  const above = questionIsLastRow ? 0 : questionRowHeight;
  return Math.max(0, viewportHeight - above - footerRowHeight);
}

export interface QuestionAskedInput {
  previousConversationId: string | null;
  conversationId: string | null;
  previousQuestionId: string | null;
  questionId: string | null;
  previousMessageCount: number;
  messageCount: number;
  awaitingAnswer: boolean;
  answerInFlight: boolean;
}

const FIRST_TURN_MESSAGE_COUNT = 2;

export function questionJustAsked({
  previousConversationId,
  conversationId,
  previousQuestionId,
  questionId,
  previousMessageCount,
  messageCount,
  awaitingAnswer,
  answerInFlight,
}: QuestionAskedInput): boolean {
  if (!questionId || questionId === previousQuestionId) return false;
  if (previousConversationId !== null && previousConversationId !== conversationId) return false;
  if (previousQuestionId !== null) return true;
  if (!awaitingAnswer) return false;
  return (
    previousMessageCount === 0 ||
    (previousMessageCount < 0 && answerInFlight && messageCount <= FIRST_TURN_MESSAGE_COUNT)
  );
}

export interface ConversationSwitchInput {
  previousConversationId: string | null;
  conversationId: string | null;
  previousQuestionId: string | null;
  questionId: string | null;
}

export function conversationSwitched({
  previousConversationId,
  conversationId,
  previousQuestionId,
  questionId,
}: ConversationSwitchInput): boolean {
  if (previousConversationId === null || previousConversationId === conversationId) return false;
  return questionId === null || questionId !== previousQuestionId;
}

export interface UserScrollInput {
  scrollTop: number;
  pinnedScrollTop: number;
  atBottom: boolean;
  thresholdPx: number;
}

export function userScrollKeepsPin({
  scrollTop,
  pinnedScrollTop,
  atBottom,
  thresholdPx,
}: UserScrollInput): boolean {
  return atBottom && scrollTop >= pinnedScrollTop && scrollTop - pinnedScrollTop <= thresholdPx;
}
