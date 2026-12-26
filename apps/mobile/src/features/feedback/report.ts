import {
  feedbackReportBody,
  type FeedbackClient,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';
import type { ReportIdentity } from '@agiworkforce/utils/draft-identity';
import type {
  QueuedFeedback,
  QueuedFeedbackBody,
  SafetyRefusalMetadata,
} from '@/services/feedbackQueue';
import { collectMobileDiagnostics } from '@/src/features/settings/diagnostics';
import { SUPPORT_EMAIL } from '@/src/features/support/contact';
import { feedbackClientContext, readOsVersion } from './clientContext';

const SUBJECT_PREVIEW_CHARS = 60;

const REPORT_SUBJECTS: Readonly<Record<FeedbackReportType, string>> = {
  bug: 'Bug Report',
  feature: 'Feature Request',
  general: 'General Feedback',
};

const OS_NAMES: Readonly<Record<string, string>> = { ios: 'iOS', android: 'Android' };

export function feedbackMailtoUrl(type: FeedbackReportType, message: string): string {
  const subject = encodeURIComponent(REPORT_SUBJECTS[type]);
  return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${encodeURIComponent(message)}`;
}

function feedbackClient(component: string | undefined): FeedbackClient {
  const { appVersion, appBuild, platform, deviceModel } = feedbackClientContext('cloud');
  return {
    ...(appVersion ? { appVersion } : {}),
    ...(appBuild ? { appBuild } : {}),
    os: platform,
    osVersion: readOsVersion(),
    ...(deviceModel ? { deviceModel } : {}),
    ...(component ? { component } : {}),
  };
}

/** The app build, system and hardware every report carries, as the screen names them. */
export function attachedFacts(): string {
  const { appVersion, appBuild, platform, deviceModel } = feedbackClientContext('cloud');
  const app = [appVersion, appBuild ? `(${appBuild})` : null].filter(Boolean).join(' ');
  return [app, `${OS_NAMES[platform] ?? platform} ${readOsVersion()}`, deviceModel]
    .filter(Boolean)
    .join(', ');
}

export interface FeedbackDraftInput {
  identity: ReportIdentity;
  ownerId: string;
  type: FeedbackReportType;
  message: string;
  includeDiagnostics: boolean;
  component?: string;
  /** Set only when the person chose to send the ID of this conversation. */
  conversationId?: string;
  refusal?: { messageId: string; finishReason?: string; conversationId?: string };
  picture?: QueuedFeedback['picture'];
}

function refusalMetadata(
  refusal: NonNullable<FeedbackDraftInput['refusal']>,
): SafetyRefusalMetadata {
  return {
    feedback_context: 'safety_refusal',
    message_id: refusal.messageId,
    finish_reason: refusal.finishReason === 'content_filter' ? 'content_filter' : 'refusal',
  };
}

export function queuedFeedback(input: FeedbackDraftInput): QueuedFeedback {
  const message = input.message.trim();
  const client = feedbackClient(input.component);
  const preview = message.replace(/\s+/g, ' ').slice(0, SUBJECT_PREVIEW_CHARS);
  const conversationId = input.refusal?.conversationId ?? input.conversationId;
  const body = feedbackReportBody({
    ...input.identity,
    source: 'mobile',
    type: input.type,
    subject: input.refusal
      ? 'Incorrect safety refusal · Mobile chat'
      : `${REPORT_SUBJECTS[input.type]}: ${preview}`,
    message,
    platform: client.os ?? 'mobile',
    version: client.appVersion ?? 'unknown',
    userAgent: [client.os, client.osVersion, client.deviceModel].filter(Boolean).join(' '),
    client,
    ...(conversationId ? { conversationId } : {}),
    ...(input.includeDiagnostics
      ? { diagnostics: collectMobileDiagnostics({ screen: 'feedback' }) }
      : {}),
  });
  const queuedBody: QueuedFeedbackBody = input.refusal
    ? { ...body, metadata: { ...body.metadata, ...refusalMetadata(input.refusal) } }
    : body;
  return {
    ownerId: input.ownerId,
    body: queuedBody,
    ...(input.picture ? { picture: input.picture } : {}),
  };
}
