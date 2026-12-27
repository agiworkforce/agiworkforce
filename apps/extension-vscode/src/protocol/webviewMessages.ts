import { DICTATION_MIME_TYPES, MAX_DICTATION_BASE64_CHARS } from './dictationLimits';
import { z } from 'zod';
import { REMOTE_CODE_LIMITS } from '@agiworkforce/types';
import { DEVELOPER_REASONING_EFFORTS } from '@agiworkforce/local-runtime-contract';

export const AgentModeSchema = z.enum(['ask', 'auto', 'plan', 'bypass']);
export const EffortSchema = z.enum(DEVELOPER_REASONING_EFFORTS);
export const MAX_SEND_MESSAGE_CHARS = 100_000;
export const MAX_SIDE_QUESTION_CHARS = 20_000;
/** Words typed after a command that takes them, such as what /compact should keep. */
export const MAX_COMMAND_WORDS_CHARS = 4_000;
export const MAX_SEND_MESSAGE_REFERENCES = 50;
const MAX_ADDED_PARTS = 100;

const sendMessage = z.object({
  type: z.literal('sendMessage'),
  payload: z.object({
    text: z.string().min(1).max(MAX_SEND_MESSAGE_CHARS),
    model: z.string().min(1).max(200).optional(),
    browseWeb: z.boolean().optional(),
    standalone: z.boolean().optional(),
    added: z.array(z.string().max(MAX_SEND_MESSAGE_CHARS)).max(MAX_ADDED_PARTS).optional(),
    retryOf: z.string().min(1).max(200).optional(),
    followUpBehavior: z.enum(['queue', 'steer']).optional(),
    clientMessageId: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9._-]+$/u)
      .optional(),
    references: z
      .array(
        z.object({
          path: z.string().min(1).max(4096),
          range: z
            .object({
              startLine: z.number().int().nonnegative(),
              startCharacter: z.number().int().nonnegative(),
              endLine: z.number().int().nonnegative(),
              endCharacter: z.number().int().nonnegative(),
            })
            .optional(),
        }),
      )
      .max(MAX_SEND_MESSAGE_REFERENCES)
      .optional(),
  }),
});

const ready = z.object({ type: z.literal('ready') });
const viewFocused = z.object({ type: z.literal('viewFocused') });
const viewBlurred = z.object({ type: z.literal('viewBlurred') });
const openPlanDocument = z.object({ type: z.literal('openPlanDocument') });
const sideQuestion = z.object({
  type: z.literal('sideQuestion'),
  payload: z.object({
    question: z.string().trim().min(1).max(MAX_SIDE_QUESTION_CHARS),
    requestId: z.string().min(1).max(100),
  }),
});
const setUpWebSearch = z.object({ type: z.literal('setUpWebSearch') });
const reconnectMcpServer = z.object({
  type: z.literal('reconnectMcpServer'),
  payload: z.object({ server: z.string().min(1).max(200) }),
});
const openSettings = z.object({ type: z.literal('openSettings') });
const openWorkspace = z.object({ type: z.literal('openWorkspace') });
const manageWorkspaceTrust = z.object({ type: z.literal('manageWorkspaceTrust') });
const retryRuntime = z.object({ type: z.literal('retryRuntime') });
const retryStoppedTurn = z.object({ type: z.literal('retryStoppedTurn') });
const installCli = z.object({ type: z.literal('installCli') });
const cancel = z.object({ type: z.literal('cancel') });
const dismissUsageMeter = z.object({ type: z.literal('dismissUsageMeter') });
const restoreUsageMeter = z.object({ type: z.literal('restoreUsageMeter') });
const upgradeClicked = z.object({ type: z.literal('upgradeClicked') });
const manageBilling = z.object({ type: z.literal('manageBilling') });
const openModelPopover = z.object({ type: z.literal('openModelPopover') });
const openFilePicker = z.object({ type: z.literal('openFilePicker') });
const newChat = z.object({ type: z.literal('newChat') });
const cancelSignIn = z.object({ type: z.literal('cancelSignIn') });
const openOutputStyles = z.object({ type: z.literal('openOutputStyles') });
const openNextEffort = z.object({ type: z.literal('openNextEffort') });
const clearNextEffort = z.object({ type: z.literal('clearNextEffort') });
const toggleFocusView = z.object({ type: z.literal('toggleFocusView') });
const stopChildTask = z.object({
  type: z.literal('stopChildTask'),
  payload: z.object({ taskId: z.string().min(1).max(200) }),
});
const moveToBackground = z.object({
  type: z.literal('moveToBackground'),
  payload: z.object({ toolUseId: z.string().min(1).max(512) }),
});
const openChildTaskTranscript = z.object({
  type: z.literal('openChildTaskTranscript'),
  payload: z.object({ taskId: z.string().min(1).max(200) }),
});
const openBackgroundCommands = z.object({ type: z.literal('openBackgroundCommands') });
const openReplyBookmarks = z.object({ type: z.literal('openReplyBookmarks') });
const openAnsweredQuestions = z.object({ type: z.literal('openAnsweredQuestions') });
const openArchivedSessions = z.object({ type: z.literal('openArchivedSessions') });
const composerBinding = z.object({
  instance: z.string().min(1).max(64),
  revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  attachments: z.number().int().nonnegative(),
});
export type ComposerBinding = z.infer<typeof composerBinding>;
export const DictationAudioSchema = z.object({
  mimeType: z.enum(DICTATION_MIME_TYPES),
  base64: z
    .string()
    .min(4)
    .max(MAX_DICTATION_BASE64_CHARS)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/u),
  language: z.string().max(35).optional(),
});
export type DictationAudio = z.infer<typeof DictationAudioSchema>;
const startDictation = z.object({
  type: z.literal('startDictation'),
  payload: z.object({ id: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }),
});
const cancelDictation = z.object({
  type: z.literal('cancelDictation'),
  payload: startDictation.shape.payload,
});
const composerState = z.object({ type: z.literal('composerState'), payload: composerBinding });
const messageAction = z.object({
  type: z.literal('messageAction'),
  payload: z.object({
    action: z.enum(['resend', 'branch', 'branchAnswer', 'bookmarkAnswer']),
    text: z.string().min(1).max(1_000_000),
    occurrence: z.number().int().nonnegative().max(10_000),
    messageIndex: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    bookmarkButtonId: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    composer: composerBinding.optional(),
  }),
});
const planDecision = z.object({
  type: z.literal('planDecision'),
  payload: z.discriminatedUnion('decision', [
    z.object({ decision: z.literal('approve') }),
    z.object({ decision: z.literal('reject'), feedback: z.string().trim().min(1).max(4_000) }),
  ]),
});
const searchSessions = z.object({
  type: z.literal('searchSessions'),
  payload: z.object({ query: z.string().trim().min(2).max(200) }),
});
const openAccount = z.object({ type: z.literal('openAccount') });
const completeOnboarding = z.object({ type: z.literal('completeOnboarding') });
const openPermissionDocs = z.object({ type: z.literal('openPermissionDocs') });
const openPrivacySettings = z.object({ type: z.literal('openPrivacySettings') });
const openHelp = z.object({ type: z.literal('openHelp') });
const openRecentConversation = z.object({
  type: z.literal('openRecentConversation'),
  payload: z.object({ threadId: z.string().min(1) }),
});
export const CONTEXT_ATTACHMENT_KINDS = [
  'selection',
  'open-files',
  'problems',
  'git-diff',
  'terminal',
  'url',
] as const;
export const ContextAttachmentKindSchema = z.enum(CONTEXT_ATTACHMENT_KINDS);
export type ContextAttachmentKind = z.infer<typeof ContextAttachmentKindSchema>;

const requestContextMenuState = z.object({ type: z.literal('requestContextMenuState') });
const attachContext = z.object({
  type: z.literal('attachContext'),
  payload: z.object({ kind: ContextAttachmentKindSchema }),
});

const openPathReference = z.object({
  type: z.literal('openPathReference'),
  payload: z.object({
    path: z.string().min(1).max(1024),
    line: z.number().int().positive().max(1_000_000).optional(),
    column: z.number().int().positive().max(1_000_000).optional(),
  }),
});

export const MAX_COMPOSER_ATTACHMENT_BYTES = 10_000_000;
export const MAX_COMPOSER_ATTACHMENT_BATCH = 8;

const attachFiles = z.object({
  type: z.literal('attachFiles'),
  payload: z.object({
    files: z
      .array(
        z.object({
          name: z
            .string()
            .min(1)
            .max(255)
            .refine((value) => !value.includes('/') && !value.includes('\\'), {
              message: 'Filename must not contain path separators',
            }),
          mimeType: z.string().min(1).max(200),
          sizeBytes: z.number().int().min(0).max(MAX_COMPOSER_ATTACHMENT_BYTES),
          dataUrl: z
            .string()
            .min(1)
            .max(15_000_000)
            .refine((value) => value.startsWith('data:'), {
              message: 'Expected a data: URL',
            }),
        }),
      )
      .min(1)
      .max(MAX_COMPOSER_ATTACHMENT_BATCH),
  }),
});

const fileSearch = z.object({
  type: z.literal('fileSearch'),
  payload: z.object({
    query: z.string().max(500),
  }),
});

const setMode = z.object({
  type: z.literal('setMode'),
  payload: z
    .object({ mode: AgentModeSchema, editAutomatically: z.literal(true).optional() })
    .refine((value) => !value.editAutomatically || value.mode === 'auto'),
});

const setEffort = z.object({
  type: z.literal('setEffort'),
  payload: z.object({ effort: EffortSchema }),
});

const selectModel = z.object({
  type: z.literal('selectModel'),
  payload: z.object({ modelId: z.string().min(1).max(200) }),
});

const proposeDiff = z.object({
  type: z.literal('proposeDiff'),
  payload: z.object({
    code: z.string().max(500_000),
    language: z.string().max(100),
    /** The reply the code block belongs to; proposals from one reply form one batch. */
    replyKey: z.string().min(1).max(200).optional(),
  }),
});

const clearActiveProject = z.object({ type: z.literal('clearActiveProject') });

const openSurface = z.object({
  type: z.literal('openSurface'),
  payload: z.object({ surfaceId: z.string().min(1).max(64) }),
});

const requestSessions = z.object({
  type: z.literal('requestSessions'),
  payload: z.object({ source: z.enum(['local', 'cloud']) }),
});
const setSessionUnread = z.object({
  type: z.literal('setSessionUnread'),
  payload: z.object({ id: z.string().min(1).max(256), unread: z.boolean() }),
});
const setSessionPinned = z.object({
  type: z.literal('setSessionPinned'),
  payload: z.object({ id: z.string().min(1).max(256), pinned: z.boolean() }),
});
export const MAX_SESSION_GROUP_SELECTION = 100;
const groupedSessionId = z.string().min(1).max(200);
const chooseSessionGroup = z.object({
  type: z.literal('chooseSessionGroup'),
  payload: z.union([
    z.object({ id: groupedSessionId }),
    z.object({ ids: z.array(groupedSessionId).min(1).max(MAX_SESSION_GROUP_SELECTION) }),
  ]),
});
const manageSessionGroups = z.object({ type: z.literal('manageSessionGroups') });

const openSessionRow = z.object({
  type: z.literal('openSessionRow'),
  payload: z.object({
    id: z.string().min(1).max(200),
    source: z.enum(['local', 'cloud', 'cloud-code']),
  }),
});

const requestSlashCommands = z.object({ type: z.literal('requestSlashCommands') });
const continueInCloud = z.object({ type: z.literal('continueInCloud') });
const regenerate = z.object({ type: z.literal('regenerate') });
const cancelQueuedMessage = z.object({
  type: z.literal('cancelQueuedMessage'),
  payload: z.object({ clientMessageId: z.string().min(1).max(200) }),
});
const openSuggestedProject = z.object({
  type: z.literal('openSuggestedProject'),
  payload: z.object({ projectId: z.string().min(1).max(200) }),
});

const runSlashCommand = z.object({
  type: z.literal('runSlashCommand'),
  payload: z.object({
    name: z.string().min(1).max(120),
    words: z.string().max(MAX_COMMAND_WORDS_CHARS).optional(),
  }),
});

const reviewApprovalChange = z.object({
  type: z.literal('reviewApprovalChange'),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    index: z.number().int().nonnegative().max(1_000).optional(),
  }),
});

const rateAnswer = z.object({
  type: z.literal('rateAnswer'),
  payload: z.object({
    key: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9-]+$/u),
    text: z.string().min(1).max(500_000),
    rating: z.enum(['up', 'down']).nullable(),
  }),
});

export const APPROVAL_DECISIONS = ['once', 'session', 'always', 'deny', 'abort'] as const;
export const ApprovalDecisionSchema = z.enum(APPROVAL_DECISIONS);
export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>;

const respondToApproval = z.object({
  type: z.literal('respondToApproval'),
  payload: z.object({
    requestId: z.string().min(1).max(200),
    decision: ApprovalDecisionSchema,
    guidance: z.string().trim().min(1).max(REMOTE_CODE_LIMITS.guidanceLength).optional(),
    answer: z.string().trim().min(1).max(REMOTE_CODE_LIMITS.guidanceLength).optional(),
  }),
});

const resolveTurnFailure = z.object({
  type: z.literal('resolveTurnFailure'),
  payload: z.object({
    kind: z.enum([
      'sign-in-provider',
      'sign-in-account',
      'upgrade-plan',
      'open-settings',
      'switch-model',
      'update-extension',
      'open-recovery',
    ]),
    provider: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/u)
      .optional(),
  }),
});

const resolveAccountNotice = z.object({
  type: z.literal('resolveAccountNotice'),
  payload: z.object({ kind: z.enum(['primary', 'dismiss']) }),
});

const openToolDiff = z.object({
  type: z.literal('openToolDiff'),
  payload: z.object({ path: z.string().min(1).max(4096) }),
});

const turnChangeTarget = z.object({ turnId: z.string().min(1).max(200) });

const reviewTurnChanges = z.object({
  type: z.literal('reviewTurnChanges'),
  payload: turnChangeTarget.extend({ path: z.string().min(1).max(4096).optional() }),
});

const undoTurnChanges = z.object({
  type: z.literal('undoTurnChanges'),
  payload: turnChangeTarget,
});

const dismissEditorContext = z.object({
  type: z.literal('dismissEditorContext'),
  payload: z.object({ id: z.string().min(1).max(2048) }),
});

const removePendingAttachment = z.object({
  type: z.literal('removePendingAttachment'),
  payload: z.object({ id: z.string().min(1).max(200) }),
});

export const WebviewToExtSchema = z.discriminatedUnion('type', [
  sendMessage,
  ready,
  viewFocused,
  viewBlurred,
  openPlanDocument,
  sideQuestion,
  setUpWebSearch,
  reconnectMcpServer,
  openSettings,
  openWorkspace,
  manageWorkspaceTrust,
  retryRuntime,
  installCli,
  retryStoppedTurn,
  cancel,
  fileSearch,
  setMode,
  setEffort,
  dismissUsageMeter,
  restoreUsageMeter,
  upgradeClicked,
  manageBilling,
  openModelPopover,
  selectModel,
  proposeDiff,
  openFilePicker,
  newChat,
  cancelSignIn,
  openArchivedSessions,
  openReplyBookmarks,
  openAnsweredQuestions,
  openOutputStyles,
  openNextEffort,
  clearNextEffort,
  toggleFocusView,
  stopChildTask,
  moveToBackground,
  openChildTaskTranscript,
  openBackgroundCommands,
  startDictation,
  cancelDictation,
  searchSessions,
  messageAction,
  composerState,
  planDecision,
  openAccount,
  completeOnboarding,
  openPermissionDocs,
  openPrivacySettings,
  openHelp,
  openRecentConversation,
  openPathReference,
  requestContextMenuState,
  attachContext,
  dismissEditorContext,
  openToolDiff,
  reviewTurnChanges,
  undoTurnChanges,
  resolveTurnFailure,
  resolveAccountNotice,
  respondToApproval,
  attachFiles,
  removePendingAttachment,
  clearActiveProject,
  openSurface,
  requestSessions,
  setSessionUnread,
  setSessionPinned,
  chooseSessionGroup,
  manageSessionGroups,
  openSessionRow,
  requestSlashCommands,
  runSlashCommand,
  continueInCloud,
  regenerate,
  cancelQueuedMessage,
  openSuggestedProject,
  rateAnswer,
  reviewApprovalChange,
]);

export type WebviewToExtMessage = z.infer<typeof WebviewToExtSchema>;

export function parseWebviewMessage(raw: unknown): WebviewToExtMessage | undefined {
  const result = WebviewToExtSchema.safeParse(raw);
  return result.success ? result.data : undefined;
}

/**
 * Which webview a message came from, and which conversation it was written
 * against. A panel keeps running while the conversation under it is replaced,
 * so a send composed before New Chat would otherwise arrive as the first turn
 * of the conversation that replaced it.
 */
export const SessionBindingSchema = z.object({
  origin: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/u),
  epoch: z.number().int().nonnegative(),
});

export type SessionBinding = z.infer<typeof SessionBindingSchema>;

export function parseBoundWebviewMessage(
  raw: unknown,
  current: SessionBinding,
): WebviewToExtMessage | undefined {
  const binding = SessionBindingSchema.safeParse(raw);
  if (!binding.success) return undefined;
  if (binding.data.origin !== current.origin) return undefined;
  if (binding.data.epoch !== current.epoch) return undefined;
  return parseWebviewMessage(raw);
}

export interface RejectedWebviewMessage {
  type: string;
  reason: 'binding' | 'schema';
  clientMessageId?: string;
}

const RejectedSendSchema = z.object({
  type: z.literal('sendMessage'),
  payload: z.object({
    clientMessageId: sendMessage.shape.payload.shape.clientMessageId,
  }),
});

export function describeRejectedWebviewMessage(
  raw: unknown,
  current: SessionBinding,
): RejectedWebviewMessage {
  const type =
    typeof raw === 'object' && raw !== null && typeof (raw as { type?: unknown }).type === 'string'
      ? (raw as { type: string }).type.slice(0, 64)
      : 'unknown';
  const binding = SessionBindingSchema.safeParse(raw);
  if (
    !binding.success ||
    binding.data.origin !== current.origin ||
    binding.data.epoch !== current.epoch
  ) {
    return { type, reason: 'binding' };
  }
  const send = RejectedSendSchema.safeParse(raw);
  const clientMessageId = send.success ? send.data.payload.clientMessageId : undefined;
  return clientMessageId === undefined
    ? { type, reason: 'schema' }
    : { type, reason: 'schema', clientMessageId };
}
