import {
  deviceArchitecture,
  deviceOperatingSystem,
  feedbackReportBody,
  type FeedbackClient,
  type FeedbackReportBody,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';
import type { ReportIdentity } from '@agiworkforce/utils/draft-identity';

import type { ExtensionDiagnosticsBundle } from '../diagnostics';

const SUBJECT_PREVIEW_CHARS = 60;

const REPORT_SUBJECTS: Readonly<Record<FeedbackReportType, string>> = {
  bug: 'Bug report',
  feature: 'Feature request',
  general: 'Feedback',
};

async function extensionClient(version: string): Promise<FeedbackClient> {
  const platform = await chrome.runtime.getPlatformInfo().catch(() => null);
  return {
    appVersion: version,
    ...(platform
      ? { os: deviceOperatingSystem(platform.os), arch: deviceArchitecture(platform.arch) }
      : {}),
  };
}

export async function extensionReportBody(input: {
  identity: ReportIdentity;
  type: FeedbackReportType;
  message: string;
  diagnostics?: ExtensionDiagnosticsBundle;
}): Promise<FeedbackReportBody> {
  const { version } = chrome.runtime.getManifest();
  const preview = input.message.replace(/\s+/gu, ' ').slice(0, SUBJECT_PREVIEW_CHARS);
  return feedbackReportBody({
    ...input.identity,
    source: 'chrome',
    type: input.type,
    subject: `${REPORT_SUBJECTS[input.type]}: ${preview}`,
    message: input.message,
    platform: `Chrome extension ${version}`,
    version,
    userAgent: navigator.userAgent,
    client: await extensionClient(version),
    ...(input.diagnostics ? { diagnostics: input.diagnostics } : {}),
  });
}
