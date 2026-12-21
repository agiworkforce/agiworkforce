import type { ConversationMenuAction } from '@/src/features/conversation-actions/useConversationActions';
import { FEEDBACK_SCREEN_TITLE } from '@/src/features/feedback/presentation';
import { PRIVACY_POLICY_LABEL, TERMS_OF_SERVICE_LABEL } from './screenTitles';

export const SETTINGS_INFO_MENU_TITLE = 'Help and information';

export const HELP_CENTER_LABEL = 'Help Center';
export const PRIVACY_CENTER_LABEL = 'Privacy Center';
export const EXPORT_DIAGNOSTICS_LABEL = 'Export diagnostics';
export const ABOUT_LABEL = 'About';

export const HELP_CENTER_PATH = '/help';
export const TERMS_OF_SERVICE_PATH = '/terms';
export const PRIVACY_POLICY_PATH = '/privacy';

export interface SettingsInfoMenuHandlers {
  helpCenter: () => void;
  privacyCenter: () => void;
  termsOfService: () => void;
  privacyPolicy: () => void;
  reportProblem: () => void;
  exportDiagnostics: () => void;
  about: () => void;
}

/** The header info menu: help, privacy and legal links, then About with the version last. */
export function settingsInfoMenuActions(
  handlers: SettingsInfoMenuHandlers,
  version: string,
): ConversationMenuAction[] {
  return [
    { key: 'help-center', label: HELP_CENTER_LABEL, run: handlers.helpCenter },
    { key: 'privacy-center', label: PRIVACY_CENTER_LABEL, run: handlers.privacyCenter },
    { key: 'terms-of-service', label: TERMS_OF_SERVICE_LABEL, run: handlers.termsOfService },
    { key: 'privacy-policy', label: PRIVACY_POLICY_LABEL, run: handlers.privacyPolicy },
    { key: 'report-problem', label: FEEDBACK_SCREEN_TITLE, run: handlers.reportProblem },
    { key: 'export-diagnostics', label: EXPORT_DIAGNOSTICS_LABEL, run: handlers.exportDiagnostics },
    { key: 'about', label: ABOUT_LABEL, detail: `v${version}`, run: handlers.about },
  ];
}
